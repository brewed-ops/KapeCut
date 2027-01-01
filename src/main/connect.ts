import { execFile, spawn, type ChildProcess, type SpawnOptions } from 'node:child_process'
import { mkdtempSync, readdirSync, rmSync, statSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join, win32 } from 'node:path'
import type { Os } from '../renderer/setup/setup'
import { endAll, endSignIn } from './agent-run'
import { agyKeepsOwnSignIn, agyOwnSignIn, itsEnv, launchLine, OFFLINE, readsLimited, RUNNABLE, type AccountAgent, type AgentName, type ProgramName } from './agents'
import { findProgram, makersFirst } from './setup-checks'
import { HOST } from './terminal'

// Connect your AI (#112, ADR 0016): installs an Agent with its maker's own installer and runs its own sign-in, both without a
// window. What they print is only looked through for why they failed: it may hold a sign-in link, so it is never kept or shown.

/**
 * The makers' one-line installers, unchanged. Both put the program in the user's own folders and ask for no administrator.
 * Read on 2026-12-31: https://code.claude.com/docs/en/setup, https://learn.chatgpt.com/docs/codex/cli and https://antigravity.google/docs/install
 */
export const INSTALLERS: Record<ProgramName, { sh: string; ps1: string }> = {
  claude: { sh: 'curl -fsSL https://claude.ai/install.sh | bash', ps1: 'irm https://claude.ai/install.ps1 | iex' },
  codex: { sh: 'curl -fsSL https://chatgpt.com/codex/install.sh | sh', ps1: 'irm https://chatgpt.com/codex/install.ps1 | iex' },
  agy: { sh: 'curl -fsSL https://antigravity.google/cli/install.sh | bash', ps1: 'irm https://antigravity.google/cli/install.ps1 | iex' },
}
const LOGOUT: Record<AccountAgent, string[]> = { claude: ['auth', 'logout'], codex: ['logout'] }
const LOGIN: Record<ProgramName, string[]> = { claude: ['auth', 'login'], codex: ['login'], agy: ['login'] }
export const STATUS: Record<ProgramName, string[]> = { claude: ['auth', 'status'], codex: ['login', 'status'], agy: ['login', '--status'] }

/** not-here: KapeCut does not start it on this system. unknown: it did not answer in time. */
export type State = 'missing' | 'signed-out' | 'wrong-plan' | 'ready' | 'not-here' | 'unknown'
/** Google's program was tried on a Mac and on Windows alone (ADR 0028). */
export const offered = (agent: ProgramName, os: Os = HOST) => agent !== 'agy' || os !== 'linux'
/** Why it is not connected. same-account: the browser signed in one that KapeCut has already. blocked: this computer or network does not allow the install. full: no room on the disk. unknown: whether it is signed in could not be found out. not-kept: the sign-in ended well, and the program does not know of it. */
export type Problem = 'unknown' | 'offline' | 'blocked' | 'full' | 'install' | 'sign-in' | 'wrong-plan' | 'same-account' | 'not-kept'
/** mb: what the installer has loaded so far, counted from its files. */
export type Progress = { kind: 'downloading'; mb: number } | { kind: 'setting-up' } | { kind: 'signing-in' }

const PATIENCE = 10 * 60_000 // ms a sign-in page may take
const QUIET = 10 * 60_000 // ms an installer may load nothing and say nothing
const LOOK = 1000 // ms between looks at the download and the connection

export type Env = Record<string, string | undefined>
type Line = { file: string; args: string[]; options: SpawnOptions }

export function installLine(agent: ProgramName, os: Os, env: Env): Line {
  if (os === 'win') {
    const powershell = win32.join(env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe') // by path: PATH may be what is broken
    return { file: powershell, args: ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', INSTALLERS[agent].ps1], options: { windowsHide: true, detached: false } }
  }
  // pipefail: without it a download that failed gives an empty script, which "works". detached: no terminal to ask in, and one group to end.
  return { file: '/bin/bash', args: ['-c', `set -o pipefail; ${INSTALLERS[agent].sh}`], options: { detached: true } }
}

const FULL = /no space left|not enough space|disk (is )?full/i
const NO_NET = /could ?n.t resolve|could not resolve|failed to connect|could ?n.t connect|timed out|connection (was )?(refused|reset|closed)|remote name could not be resolved|unable to connect|curl: \((5|6|7|28|35|52|56)\)/i
const BLOCKED = /permission denied|not permitted|access .*denied|unauthorizedaccess|administrator|group policy|blocked|scripts is disabled|\b403\b|(not|un) ?support/i

export function whyNot(step: 'install' | 'sign-in', words: string): Problem {
  if (FULL.test(words)) return 'full'
  if (NO_NET.test(words) || OFFLINE.test(words)) return 'offline'
  return step === 'install' && BLOCKED.test(words) ? 'blocked' : step
}

/** From the status command. Of Claude's answer only the plan is looked at: it has the account's address too. */
export function readStatus(agent: ProgramName, { code, out }: { code: number | null; out: string }): State {
  if (code === null) return 'unknown' // ended before it said anything
  if (code !== 0) return 'signed-out'
  if (agent !== 'claude') return 'ready' // they do not say the plan: a run does (agents.ts)
  try {
    const { loggedIn, authMethod, subscriptionType, planTier } = JSON.parse(out)
    if (loggedIn !== true) return 'signed-out'
    const none = (subscriptionType === null && !planTier) || subscriptionType === 'free'
    return authMethod === 'claude.ai' && none ? 'wrong-plan' : 'ready'
  } catch {
    return 'ready' // it answered yes, in words this KapeCut does not know
  }
}

/** Runs one of the lines above. code: null when it could not start or was ended. words: the last it said, out: all of its answer. */
export function run(line: Line, env: Env, stdin: 'ignore' | 'pipe', on?: (text: string) => void) {
  let p: ChildProcess | undefined
  let words = ''
  let out = ''
  const ended = new Promise<{ code: number | null; words: string; out: string; started: boolean }>((done) => {
    const over = (code: number | null, started = true) => done({ code, words, out, started })
    try {
      p = spawn(line.file, line.args, { ...line.options, cwd: homedir(), env: env as NodeJS.ProcessEnv, stdio: [stdin, 'pipe', 'pipe'] })
    } catch (e) {
      return (words = String(e)), over(null, false)
    }
    p.on('error', (e) => ((words += e.message), over(null, p!.pid !== undefined)))
    p.stdin?.on('error', () => {})
    const hear = (data: Buffer) => ((words = (words + data).slice(-4000)), on?.(String(data)))
    p.stdout!.on('data', (data: Buffer) => ((out = (out + data).slice(0, 64_000)), hear(data)))
    p.stderr!.on('data', hear)
    p.on('close', (code) => over(code))
    // What it started may hold its output open: the browser, for a sign-in.
    p.on('exit', (code) => setTimeout(() => (p!.stdout!.destroy(), p!.stderr!.destroy(), over(code)), 1000))
  })
  return { ended, child: () => p }
}

/** What an Agent on this computer is ready for. Only its status command runs, and that changes nothing. folder: of which account, the one in use when not given. patience: ms. */
export async function stateOf(agent: ProgramName, env: Env = process.env, folder?: string | null, patience = 30_000): Promise<State> {
  if (!offered(agent)) return 'not-here'
  const program = findProgram(agent, env)
  if (!program) return 'missing'
  const asked = run(launchLine(program, STATUS[agent], HOST, env), itsEnv(agent, env, folder), 'ignore')
  const late = setTimeout(() => asked.child()?.kill('SIGKILL'), patience)
  const said = await asked.ended
  clearTimeout(late)
  return said.started ? readStatus(agent, said) : 'missing'
}

/** Ends the sign-in of an added account, by the program itself. False when that did not work. */
export async function signOut(agent: AccountAgent, folder: string, env: Env = process.env) {
  const program = findProgram(agent, env)
  if (!program || (await stateOf(agent, env, folder)) === 'signed-out') return true
  const asked = run(launchLine(program, LOGOUT[agent], HOST, env), itsEnv(agent, env, folder), 'ignore')
  const late = setTimeout(() => asked.child()?.kill('SIGKILL'), 30_000)
  await asked.ended
  clearTimeout(late)
  return (await stateOf(agent, env, folder)) === 'signed-out'
}

const versions = new Map<string, Promise<string>>()
/** What `--version` says, '' when it named none though it was asked twice: a busy computer may be too slow for it, so that is not kept. Else asked once for each program: a new version has a path or a time of its own. */
export function versionOf(agent: ProgramName, program: string, env: Env = process.env) {
  const key = `${program} ${statSync(program, { throwIfNoEntry: false })?.mtimeMs}`
  if (!versions.has(key)) {
    const { file, args, options } = launchLine(program, ['--version'], HOST, env)
    const ask = () => new Promise<string>((done) => execFile(file, args, { ...options, encoding: 'utf8', env: itsEnv(agent, env) as NodeJS.ProcessEnv, timeout: 20_000, killSignal: 'SIGKILL' }, (e, out) => done(e || !/\d+\.\d+\.\d+/.test(out) ? '' : out)))
    const said = ask().then((version) => version || ask())
    versions.set(key, said)
    void said.then((version) => version || versions.delete(key))
  }
  return versions.get(key)!
}
/** Why Codex can read all that the user can here (ADR 0024): it runs on Windows, or it is an old one. null: it cannot, or a new one would be fetched first, or it does not say which one it is, and then it is not started. */
export async function codexReadsAll(env: Env = process.env): Promise<'windows' | 'old' | null> {
  if (HOST === 'win') return 'windows'
  const program = findProgram('codex', env)
  const version = program && (await versionOf('codex', program, env))
  return !version || readsLimited(HOST, version, { project: '', tmp: '', reads: [], tools: [] }) ? null : 'old'
}

/** The user's pick when it is ready; without a pick, the only one that is. Of two that are ready the user picks: never in silence. */
export function usedOf(picked: AgentName | null, states: Record<AgentName, State>): AgentName | null {
  const ready = RUNNABLE.filter((a) => states[a] === 'ready' && (!picked || a === picked))
  return ready.length === 1 ? ready[0] : null
}

/** Bytes in the files under dirs. One that goes meanwhile counts as nothing. */
function bytesIn(dirs: string[]) {
  let sum = 0
  for (const dir of dirs)
    try {
      for (const f of readdirSync(dir, { recursive: true, encoding: 'utf8' })) {
        const s = statSync(join(dir, f), { throwIfNoEntry: false })
        if (s?.isFile()) sum += s.size
      }
    } catch {} // not made yet, or gone
  return sum
}

export type Connecting = {
  /** Never rejects. stopped: by stop(). */
  ended: Promise<'ready' | Problem | 'stopped'>
  /** Ends what runs. Resolves once it is gone. */
  stop: () => Promise<void>
}

/**
 * Makes one Agent ready: its maker's installer when it is not there, then its own sign-in, which opens the maker's page in the
 * browser and hears from that page itself. again: sign in anew though it says it is signed in. renew: get the newest though it is there. refresh: PATH after an install.
 * after: wait for this first (an earlier one that is ending). folder: of the account to sign in to, the one in use when not given.
 */
export function connectAgent(o: { agent: ProgramName; again: boolean; renew?: boolean; online: () => boolean; refresh: () => Promise<void>; on: (p: Progress) => void; env?: Env; after?: Promise<void>; quiet?: number; patience?: number; folder?: string }): Connecting {
  const env = o.env ?? process.env
  let stopped = false
  let end: (() => Promise<void>) | undefined // ends the program at work
  const on = (p: Progress) => stopped || o.on(p)
  const usersHome = { HOME: env.HOME, USERPROFILE: env.USERPROFILE } // Google's program has another one when it works (agyLives)

  const install = async (): Promise<Problem | null> => {
    if (!o.online()) return 'offline'
    const tmp = mkdtempSync(join(tmpdir(), 'kapecut-connect-'))
    try {
      // Where each installer loads to: Codex's in the temp folder it is given, the others' in the home folder.
      const home = env.USERPROFILE && HOST === 'win' ? env.USERPROFILE : (env.HOME ?? homedir())
      const places = [tmp, join(home, '.claude', 'downloads'), join(home, '.cache', 'antigravity', 'staging'), join(env.LOCALAPPDATA ?? join(home, 'AppData', 'Local'), 'antigravity', 'staging')]
      const before = bytesIn(places)
      let most = 0
      let setting = false
      let last = Date.now()
      let gaveUp = false
      on({ kind: 'downloading', mb: 0 })
      const work = run(installLine(o.agent, HOST, env), { ...itsEnv(o.agent, env), ...usersHome, TMPDIR: tmp, TMP: tmp, TEMP: tmp, CODEX_NON_INTERACTIVE: '1' }, 'ignore', (text) => {
        last = Date.now()
        if (!setting && /Setting up Claude|==> Installing standalone|Download complete and checksum|binary placed successfully/.test(text)) (setting = true), on({ kind: 'setting-up' })
      })
      end = () => endAll(work.child())
      const looking = setInterval(() => {
        const now = bytesIn(places) - before
        if (now > most) (most = now), (last = Date.now()), setting || on({ kind: 'downloading', mb: Math.round(now / 1e6) })
        if (Date.now() - last > (o.quiet ?? QUIET) && !gaveUp) (gaveUp = true), void end?.()
      }, LOOK)
      const { code, words } = await work.ended
      clearInterval(looking)
      if (gaveUp) return 'install'
      if (code !== 0) return whyNot('install', words)
      await o.refresh()
      if (o.renew) makersFirst([...new Set([...makersFirst(), o.agent])])
      return findProgram(o.agent, env) ? null : 'install'
    } finally {
      end = undefined
      try {
        rmSync(tmp, { recursive: true, force: true, maxRetries: 5 })
      } catch (e) {
        console.error('[kapecut] an installer’s temp folder stays:', e)
      }
    }
  }

  const signIn = async (): Promise<Problem | null> => {
    if (!o.online()) return 'offline'
    const program = findProgram(o.agent, env)
    if (!program) return 'install'
    on({ kind: 'signing-in' })
    // Its input stays open and empty: it may wait there for a code, which KapeCut never asks for or passes on.
    // On Windows the browser it opens would take the other home for its own, and be one that knows nobody: only when the sign-in cannot be had otherwise.
    const work = run(launchLine(program, LOGIN[o.agent], HOST, env), { ...itsEnv(o.agent, env, o.folder), ...(HOST === 'win' && !(o.agent === 'agy' && agyOwnSignIn()) && usersHome) }, 'pipe')
    // The program alone, never all it started: that may be the user's browser.
    end = async () => {
      const p = work.child()
      if (!p || p.exitCode !== null || p.signalCode) return
      if (HOST === 'win') return void (await endSignIn(p, o.agent), await work.ended)
      p.kill('SIGTERM')
      const late = setTimeout(() => p.kill('SIGKILL'), 1500)
      await work.ended
      clearTimeout(late)
    }
    let why: Problem | undefined
    const from = Date.now()
    const looking = setInterval(() => {
      const now = !o.online() ? 'offline' : Date.now() - from > (o.patience ?? PATIENCE) ? 'sign-in' : undefined
      if (now && !why) (why = now), void end?.()
    }, LOOK)
    const { code, words } = await work.ended
    clearInterval(looking)
    end = undefined
    if (why) return why
    if (code === 0) return null
    return whyNot('sign-in', words)
  }

  const work = async (): Promise<'ready' | Problem | 'stopped'> => {
    await o.after
    let state = await stateOf(o.agent, env, o.folder)
    if (state === 'not-here') return 'blocked'
    if ((state === 'missing' || o.renew) && !stopped) {
      const why = await install()
      if (why) return why
      state = await stateOf(o.agent, env, o.folder)
      if (state === 'missing') return 'install' // there, but it cannot run
    }
    if (stopped || (state === 'ready' && !o.again)) return 'ready'
    if (state === 'unknown' && !o.again) return 'unknown' // it may be signed in
    const why = await signIn()
    state = stopped ? state : await stateOf(o.agent, env, o.folder)
    // Signed in some other way meanwhile counts too, unless the sign-in it says it has is the one that did not work.
    if (why && (o.again || state !== 'ready')) return why
    if (state === 'ready' || state === 'wrong-plan' || state === 'unknown') return state
    if (stopped || why) return 'sign-in'
    // Google's may have kept it in a file in the user's home, where KapeCut does not look (ADR 0028).
    if (o.agent === 'agy') agyKeepsOwnSignIn()
    return 'not-kept'
  }
  const ended = work().then(
    (how) => (stopped ? 'stopped' : how),
    (e) => (console.error('[kapecut] could not connect the Agent:', e), stopped ? 'stopped' : 'install'),
  )
  return { ended, stop: async () => ((stopped = true), await end?.(), void (await ended)) }
}
