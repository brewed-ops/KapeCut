import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { afterEach, beforeEach, expect, onTestFinished, test, vi } from 'vitest'
import { agyLives, readsLimited, type ProgramName } from './agents'
import { codexReadsAll, connectAgent, INSTALLERS, installLine, offered, readStatus, signOut, stateOf, versionOf, whyNot, type Connecting, type Progress } from './connect'
import { findOnPath, findProgram, makersFirst } from './setup-checks'
import { standInComputer } from './stand-in-connect'

// Every program and installer here is a stand-in: no account, no network.
vi.setConfig({ testTimeout: 60_000, hookTimeout: 30_000 })
const MAC = process.platform !== 'win32'
let root: string
let pc: ReturnType<typeof standInComputer>
let env: Record<string, string | undefined>
let jobs: Connecting[]
beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'kapecut-connect-')))
  pc = standInComputer(root)
  agyLives(join(root, 'google'))
  jobs = []
  const system = MAC ? '/usr/bin:/bin' : process.env.PATH
  env = { ...process.env, HOME: pc.home, USERPROFILE: pc.home, STAND_IN_HOME: pc.home, PATH: [pc.bin, join(pc.home, '.local', 'bin'), system].join(delimiter), Path: undefined }
  // PSModulePath: tests started from PowerShell 7 hand on its folders, which the older one of an installer cannot load from.
  if (!MAC) env = Object.fromEntries(Object.entries(env).filter(([k]) => !/^(Path|PSModulePath)$/.test(k)))
})
afterEach(async () => {
  await Promise.all(jobs.map((j) => j.stop()))
  rmSync(root, { recursive: true, force: true, maxRetries: 10 })
})
function begin(agent: ProgramName, o: { again?: boolean; renew?: boolean; online?: () => boolean; quiet?: number; patience?: number } = {}) {
  const heard: Progress[] = []
  const job = connectAgent({ agent, again: false, online: () => true, refresh: async () => {}, on: (p) => heard.push(p), env, ...o })
  jobs.push(job)
  return { job, heard, until: (kind: Progress['kind']) => vi.waitFor(() => expect(heard.map((h) => h.kind)).toContain(kind), 40_000) }
}
/** The maker's installer is a stand-in from now on. Gives what the maker's line fetches it with. */
function standInInstaller(agent: ProgramName) {
  const real = INSTALLERS[agent]
  if (MAC) return `curl ${real.sh.split(' ')[2]}`
  INSTALLERS[agent] = { ...real, ps1: pc.web + real.ps1 }
  onTestFinished(() => void (INSTALLERS[agent] = real))
  return real.ps1.split(' |')[0]
}
const calls = () => (existsSync(join(pc.home, 'calls.txt')) ? readFileSync(join(pc.home, 'calls.txt'), 'utf8').trim().split('\n') : [])

test('the makers’ own one-line installers, as their pages give them, with no administrator', () => {
  expect(INSTALLERS).toEqual({
    claude: { sh: 'curl -fsSL https://claude.ai/install.sh | bash', ps1: 'irm https://claude.ai/install.ps1 | iex' },
    codex: { sh: 'curl -fsSL https://chatgpt.com/codex/install.sh | sh', ps1: 'irm https://chatgpt.com/codex/install.ps1 | iex' },
    agy: { sh: 'curl -fsSL https://antigravity.google/cli/install.sh | bash', ps1: 'irm https://antigravity.google/cli/install.ps1 | iex' },
  })
  for (const agent of ['claude', 'codex', 'agy'] as const) {
    const mac = installLine(agent, 'mac', {})
    expect([mac.file, mac.args]).toEqual(['/bin/bash', ['-c', `set -o pipefail; ${INSTALLERS[agent].sh}`]])
    const win = installLine(agent, 'win', { SystemRoot: 'D:\\Win' })
    expect(win.file).toBe('D:\\Win\\System32\\WindowsPowerShell\\v1.0\\powershell.exe')
    expect(win.args).toEqual(['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', INSTALLERS[agent].ps1])
    expect(win.options).toMatchObject({ windowsHide: true, detached: false })
    expect(JSON.stringify([mac, win])).not.toMatch(/sudo|runas/i)
  }
})

test('what each program says about the sign-in', () => {
  const claude = (o: object) => readStatus('claude', { code: 0, out: JSON.stringify({ loggedIn: true, authMethod: 'claude.ai', ...o }) })
  expect(claude({ subscriptionType: 'pro' })).toBe('ready')
  expect(claude({ subscriptionType: null })).toBe('wrong-plan')
  expect(claude({ subscriptionType: 'free' })).toBe('wrong-plan')
  expect(claude({ subscriptionType: null, planTier: 'max_20x' })).toBe('ready')
  expect(claude({})).toBe('ready') // an older version says no plan
  expect(claude({ authMethod: 'api_key', subscriptionType: null })).toBe('ready')
  expect(claude({ loggedIn: false })).toBe('signed-out')
  expect(readStatus('claude', { code: 1, out: 'unknown command' })).toBe('signed-out')
  expect(readStatus('codex', { code: 0, out: '' })).toBe('ready')
  expect(readStatus('codex', { code: 1, out: '' })).toBe('signed-out')
  expect(readStatus('codex', { code: null, out: '' })).toBe('unknown') // ended while it was asked
})

test('why an install or a sign-in failed, from the program’s own words', () => {
  for (const words of ['curl: (6) Could not resolve host: claude.ai', 'curl: (28) Operation timed out', "Failed to get latest version: The remote name could not be resolved: 'downloads.claude.ai'", 'Unable to connect to the remote server', 'Error logging in: error sending request for url'])
    expect(whyNot('install', words), words).toBe('offline')
  for (const words of ['mkdir: /Users/x/.local: Permission denied', "Access to the path 'C:\\x' is denied.", 'This program is blocked by group policy.', 'curl: (22) The requested URL returned error: 403', 'Claude Code does not support 32-bit Windows.', 'running scripts is disabled on this system'])
    expect(whyNot('install', words), words).toBe('blocked')
  expect(whyNot('install', 'tar: write error: No space left on device')).toBe('full')
  expect(whyNot('install', 'There is not enough space on the disk.')).toBe('full')
  expect(whyNot('install', 'Checksum verification failed')).toBe('install')
  expect(whyNot('sign-in', '')).toBe('sign-in')
})

test.skipIf(process.platform === 'linux')('Google’s: installed, signed in on the page without a terminal, and known by its own status', async () => {
  const fetched = standInInstaller('agy')
  pc.set('how-install', 'slow')
  const { job, heard, until } = begin('agy')
  await vi.waitFor(() => expect(heard).toContainEqual({ kind: 'downloading', mb: 3 }), 30_000)
  pc.set('go-on', '')
  await until('signing-in')
  expect(await stateOf('agy', env)).toBe('signed-out')
  pc.set('page-done', 'yes')
  expect(await job.ended).toBe('ready')
  expect(calls().filter((c) => !c.endsWith('--status'))).toEqual([fetched, 'agy login'])
})
test('it is offered where it was tried', () => {
  expect((['mac', 'win', 'linux'] as const).map((os) => offered('agy', os))).toEqual([true, true, false])
  expect(offered('codex', 'linux')).toBe(true)
})

test('there and signed in: ready at once, and nothing is installed or opened', async () => {
  pc.has('codex')
  pc.signedIn('codex')
  const { job, heard } = begin('codex')
  expect(await job.ended).toBe('ready')
  expect(heard).toEqual([])
  expect(calls()).toEqual(['codex login status'])
})

test.each([['codex', 'login'], ['claude', 'auth login']] as const)('%s, there but signed out: its own sign-in runs, and it is ready once the page is done', async (agent, login) => {
  pc.has(agent)
  const { job, until, heard } = begin(agent)
  await until('signing-in')
  await vi.waitFor(() => expect(calls()).toContain(`${agent} ${login}`), 20_000)
  pc.set('page-done', 'pro')
  expect(await job.ended).toBe('ready')
  expect(heard).toEqual([{ kind: 'signing-in' }]) // nothing of what the program printed
})

test.each(['codex', 'claude'] as const)('%s, not there: installed in the home folder, then signed in, without a restart', async (agent) => {
  const fetched = standInInstaller(agent)
  pc.set('page-done', 'pro')
  pc.set('how-install', 'slow')
  expect(await stateOf(agent, env)).toBe('missing')
  const { job, heard } = begin(agent)
  await vi.waitFor(() => expect(heard).toContainEqual({ kind: 'downloading', mb: 3 }), 30_000) // counted from the files, not made up
  pc.set('go-on', '')
  expect(await job.ended).toBe('ready')
  expect(heard.map((h) => h.kind).filter((k, i, all) => k !== all[i - 1])).toEqual(['downloading', 'setting-up', 'signing-in'])
  expect(findOnPath(agent, env)).toBe(join(pc.home, '.local', 'bin', MAC ? agent : `${agent}.cmd`))
  expect(readFileSync(join(pc.home, 'quiet.txt'), 'utf8').trim()).toBe('1') // it asks nothing in a terminal nobody sees
  expect(calls()[0]).toBe(fetched)
})

test.each([['offline', 'offline'], ['blocked', 'blocked'], ['broken', 'install']] as const)('an install that is %s says so, and no sign-in opens', async (how, why) => {
  standInInstaller('codex')
  pc.set('how-install', how)
  const { job, heard } = begin('codex')
  expect(await job.ended).toBe(why)
  expect(heard.some((h) => h.kind === 'signing-in')).toBe(false)
})

test.skipIf(!MAC)('the new one is used, also when an old one from elsewhere stands before it on PATH, and after KapeCut was opened again', async () => {
  pc.has('claude')
  pc.signedIn('claude')
  makersFirst([])
  try {
    expect(findProgram('claude', env)).toBe(join(pc.bin, 'claude'))
    pc.set('how-install', 'blocked')
    expect(await begin('claude', { renew: true }).job.ended).toBe('blocked')
    expect(findProgram('claude', env)).toBe(join(pc.bin, 'claude'))
    pc.set('how-install', '')
    expect(await begin('claude', { renew: true }).job.ended).toBe('ready')
    const fresh = join(pc.home, '.local', 'bin', 'claude')
    expect(findProgram('claude', env)).toBe(fresh)
    const kept = makersFirst()
    expect(kept).toEqual(['claude'])
    makersFirst([]), makersFirst(kept)
    expect(findProgram('claude', env)).toBe(fresh)
    rmSync(fresh)
    expect(findProgram('claude', env)).toBe(join(pc.bin, 'claude')) // taken off again
  } finally {
    makersFirst([])
  }
})

test('no internet: nothing is started, and a sign-in that waits ends', async () => {
  pc.has('codex')
  expect(await begin('codex', { online: () => false }).job.ended).toBe('offline')
  expect(calls()).not.toContain('codex login')
  let online = true
  const { job, until } = begin('codex', { online: () => online })
  await until('signing-in')
  online = false
  expect(await job.ended).toBe('offline')
})

test('a sign-in that is refused, cannot reach its maker or is never finished', async () => {
  pc.has('claude')
  expect(await begin('claude', { patience: 1500 }).job.ended).toBe('sign-in')
  pc.set('how-login', 'refused')
  expect(await begin('claude').job.ended).toBe('sign-in')
  pc.set('how-login', 'offline')
  expect(await begin('claude').job.ended).toBe('offline')
})

test('a free Claude account: wrong plan, and picking it again signs in again', async () => {
  pc.has('claude')
  pc.set('page-done', 'none')
  expect(await begin('claude').job.ended).toBe('wrong-plan')
  pc.set('page-done', 'max')
  expect(await begin('claude').job.ended).toBe('ready')
})

test('again: a new sign-in though the program says it is signed in', async () => {
  pc.has('codex')
  pc.signedIn('codex')
  pc.set('how-login', 'refused')
  expect(await begin('codex', { again: true }).job.ended).toBe('sign-in') // the old one does not count
  pc.set('how-login', 'wait')
  pc.set('page-done', 'plus')
  expect(await begin('codex', { again: true }).job.ended).toBe('ready')
})

test.skipIf(!MAC)('renew: the maker’s installer runs though the program is there, and the sign-in is kept', async () => {
  pc.has('codex')
  pc.signedIn('codex')
  const { job, heard } = begin('codex', { renew: true })
  expect(await job.ended).toBe('ready')
  expect(calls()).toContain(`curl ${INSTALLERS.codex.sh.split(' ')[2]}`)
  expect(heard.some((h) => h.kind === 'signing-in')).toBe(false)
})

test('Not now ends the sign-in and what an npm install puts around it, but not the browser it opened', async () => {
  pc.has('codex')
  pc.set('how-login', 'browser')
  const { job, until } = begin('codex')
  await until('signing-in')
  const file = join(pc.home, 'pids.json')
  await vi.waitFor(() => expect(JSON.parse(readFileSync(file, 'utf8'))).toHaveProperty('browser'), 20_000)
  const { own, browser } = JSON.parse(readFileSync(file, 'utf8'))
  try {
    await job.stop()
    await vi.waitFor(() => expect(() => process.kill(own, 0)).toThrow(), 5000)
    expect(() => process.kill(browser, 0)).not.toThrow()
  } finally {
    try {
      process.kill(browser, 'SIGKILL')
    } catch {} // gone: said above
  }
})

test('Not now ends what runs, and says stopped', async () => {
  pc.has('codex')
  const signing = begin('codex')
  await signing.until('signing-in')
  await signing.job.stop()
  expect(await signing.job.ended).toBe('stopped')
  if (!MAC) return
  pc.set('how-install', 'slow')
  const installing = begin('claude')
  await installing.until('downloading')
  await installing.job.stop()
  expect(await installing.job.ended).toBe('stopped')
  pc.set('go-on', '')
  await new Promise((r) => setTimeout(r, 1500))
  expect(findOnPath('claude', env)).toBeNull() // the installer is gone: it did not go on by itself
})
test.skipIf(!MAC)('an installer that says nothing and loads nothing for too long is ended', async () => {
  pc.set('how-install', 'slow')
  expect(await begin('codex', { quiet: 3000 }).job.ended).toBe('install')
})

test('it knows where ChatGPT can read all the user can: on Windows, or a version from before 0.138', async () => {
  if (!MAC) return void expect(await codexReadsAll(env)).toBe('windows')
  const says = async (version: string) => (pc.set('codex-version', version), pc.has('codex'), utimesSync(join(pc.bin, 'codex'), 1, version.length + Number(version.split('.')[1])), codexReadsAll(env))
  expect(await says('0.137.0')).toBe('old')
  expect(await says('0.138.0')).toBeNull()
})
/** A program of the user's that does this. */
const program = (name: string, does: string) => (mkdirSync(pc.bin, { recursive: true }), writeFileSync(join(pc.bin, name), `#!/bin/sh\n${does}\n`, { mode: 0o755 }), join(pc.bin, name))
test.skipIf(!MAC)('a program that is too slow to say whether it is signed in could not be checked: no sign-in opens for it, and an added account is not taken for signed out', async () => {
  program('codex', `echo "$@" >> "${pc.home}/calls.txt"; exec sleep 60`)
  expect(await stateOf('codex', env, undefined, 300)).toBe('unknown')
  program('codex', `echo "$@" >> "${pc.home}/calls.txt"; kill -9 $$`)
  const { job, heard } = begin('codex')
  expect(await job.ended).toBe('unknown')
  expect(heard).toEqual([])
  expect(await signOut('codex', join(root, 'added'), env)).toBe(false)
  expect(calls()).not.toContain('login')
})
test.skipIf(!MAC)('a program that did not say its version once, on a busy computer, is asked again before it counts as an old one, and nothing of that is kept', async () => {
  const codex = program('codex', `echo x >> "${root}/asked"; [ $(wc -l < "${root}/asked") -gt "$(cat "${root}/fails")" ] && echo codex-cli 0.178.0`)
  const can = { project: '/p', tmp: '/t', reads: [], tools: [] }
  writeFileSync(join(root, 'fails'), '3')
  expect(await codexReadsAll(env)).toBeNull() // nobody knows, and it is not started so
  expect(await versionOf('codex', codex, env)).toContain('0.178.0')
  expect(readsLimited('mac', await versionOf('codex', codex, env), can)).toBe(true)
  expect(readFileSync(join(root, 'asked'), 'utf8').trim().split('\n')).toHaveLength(4)
})
