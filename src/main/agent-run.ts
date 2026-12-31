import { execFile, spawn, type ChildProcess } from 'node:child_process'
import { win32 } from 'node:path'
import { StringDecoder } from 'node:string_decoder'
import { failed, launchLine, meaning, reader, type AgentAside, type AgentEvent, type AgentName, type End, type ProgramName } from './agents'
import { HOST } from './terminal'

const SILENCE = 15 * 60_000 // ms: writing one long Scene, or a command it waits for, can take minutes without a word
const SETTLE = 5000 // ms a program that said how it ended gets to go by itself
const GRACE = 1500 // ms between asking it to end and ending it: Claude ends its own commands meanwhile
const LOOK = 2000 // ms between looks at what it started
const MOST_TOLD = 20 // times it is told to go on
const MAX_LINE = 32 * 2 ** 20 // characters: a picture it read is in its line

type Row = { pid: number; parent: number; group: number }
/** Every process there is, null when ps gave no answer in time. By numbers only: a command line may hold a secret. */
const processes = () =>
  new Promise<Row[] | null>((done) =>
    execFile('/bin/ps', ['-A', '-o', 'pid=,ppid=,pgid='], { maxBuffer: 2 ** 24, timeout: 3000 }, (e, out) =>
      done(e ? null : String(out).split('\n').map((l) => l.trim().split(/\s+/).map(Number)).filter((r) => r.length === 3).map(([pid, parent, group]) => ({ pid, parent, group }))),
    ),
  )
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
const signal = (pid: number, name: NodeJS.Signals) => {
  try {
    process.kill(pid, name)
  } catch {} // gone already
}

/**
 * Knows a program and all it started, off Windows. A command an Agent runs is often in a process group of its own, and one
 * whose parent ended has no parent to find it by: so look() is called again and again, and a group seen once stays known
 * while anything is in it.
 */
function family(p: ChildProcess) {
  const root = p.pid!
  const groups = new Set([root])
  /** The pids of all that is left, null when that is not known. */
  const look = async () => {
    const all = await processes()
    if (!all) return null
    const mine = new Set([root])
    for (let grew = true; grew; ) {
      grew = false
      for (const p of all)
        if (!mine.has(p.pid) && p.pid !== process.pid && (mine.has(p.parent) || groups.has(p.group))) grew = !!mine.add(p.pid)
    }
    const ours = all.find((p) => p.pid === process.pid)?.group
    const found = all.filter((p) => mine.has(p.pid))
    groups.clear() // one with nobody left in it may be someone else's number later
    for (const p of found) if (p.group !== ours) groups.add(p.group)
    return found.map((p) => p.pid)
  }
  const ask = () => (signal(-root, 'SIGTERM'), p.kill('SIGTERM'))
  // Until a look finds nobody. Without an answer from ps (a very busy computer) it goes on with what it knows, for a while.
  const kill = async () => {
    for (let round = 0; round < 20; round++) {
      const pids = await look()
      if (pids && !pids.length) return
      p.kill('SIGKILL') // by itself too: a program just started may not have its group yet
      for (const group of groups) signal(-group, 'SIGKILL')
      for (const pid of pids ?? []) signal(pid, 'SIGKILL')
      await wait(50)
    }
  }
  return { look, ask, kill }
}

const endTree = (p: ChildProcess) =>
  new Promise<void>((done) => {
    const taskkill = win32.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'taskkill.exe')
    execFile(taskkill, ['/pid', String(p.pid), '/t', '/f'], { windowsHide: true, timeout: 5000 }, (e) => (e && p.kill('SIGKILL'), done()))
  })

/** Ends a program that is not a Run and all it started, an installer say. */
export async function endAll(p: ChildProcess | undefined) {
  if (p?.pid === undefined || p.exitCode !== null || p.signalCode) return
  if (process.platform === 'win32') return endTree(p)
  const gone = new Promise((done) => p.once('exit', done))
  const all = family(p)
  await all.look()
  all.ask()
  await Promise.race([gone, wait(GRACE)])
  await all.kill()
}

/** Every process on Windows, [] when there is no answer in time. since: when it began, as a number was perhaps another's before. */
const windowsProcesses = () =>
  new Promise<{ pid: number; parent: number; since: number; name: string }[]>((done) => {
    const powershell = win32.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
    const ask = 'Get-CimInstance Win32_Process | ForEach-Object { "$($_.ProcessId) $($_.ParentProcessId) $(if ($_.CreationDate) { $_.CreationDate.Ticks } else { 0 }) $($_.Name)" }'
    execFile(powershell, ['-NoProfile', '-NonInteractive', '-Command', ask], { windowsHide: true, timeout: 10_000, maxBuffer: 2 ** 24 }, (e, out) =>
      done(e ? [] : String(out).split('\n').flatMap((l) => {
        const [, pid, parent, since, name] = /^(\d+) (\d+) (\d+) (.+?)\s*$/.exec(l) ?? []
        return name ? [{ pid: +pid, parent: +parent, since: +since, name: name.toLowerCase() }] : []
      })),
    )
  })

/**
 * Ends a sign-in on Windows: the program, and what an npm install puts between it and us (cmd, then node), which taskkill alone
 * would do too, but with it the user's browser, when the sign-in opened that. So only programs of these names.
 */
export async function endSignIn(p: ChildProcess, agent: ProgramName) {
  const all = await windowsProcesses()
  const own = [p.pid!]
  for (const pid of own) {
    const since = all.find((r) => r.pid === pid)?.since ?? 0
    own.push(...all.filter((r) => r.parent === pid && r.since >= since && !own.includes(r.pid) && ['cmd.exe', 'node.exe', `${agent}.exe`].includes(r.name)).map((r) => r.pid))
  }
  p.kill('SIGKILL')
  for (const pid of own.slice(1)) signal(pid, 'SIGKILL')
}

export type Run = {
  /** Ends the program and all it started. Resolves once they are gone and the last event is out. */
  stop: () => Promise<void>
  /** The last event. Never rejects. */
  ended: Promise<End>
}

/**
 * Runs an Agent on one job in the Project folder (ADR 0016). on hears each event, exactly one End last; aside what is no event; alive that anything at all came from it. text is the user's
 * and goes in on standard input: no command line has it. cwd: where it is started when that is not the Project. more: what it is told after a line of its own that would end it, a few times at most.
 */
export function runAgent(o: { agent: AgentName; program: string; args: string[]; env: NodeJS.ProcessEnv; project: string; text: string; cwd?: string; more?: (line: unknown) => string | null; on: (e: AgentEvent) => void; aside?: (a: AgentAside) => void; alive?: () => void; silence?: number; settle?: number }): Run {
  let finish!: (end: End) => void
  const ended = new Promise<End>((done) => (finish = done))
  let over = false
  const last = (end: End) => {
    if (over) return
    over = true
    o.on(end)
    finish(end)
  }
  let p: ChildProcess
  try {
    const { file, args, options } = launchLine(o.program, o.args, HOST, process.env)
    p = spawn(file, args, { ...options, cwd: o.cwd ?? o.project, env: o.env, stdio: ['pipe', 'pipe', 'pipe'] })
  } catch (e) {
    last(meaning(o.agent, String(e)))
    return { stop: async () => {}, ended }
  }
  if (p.pid === undefined) {
    p.on('error', (e: NodeJS.ErrnoException) => last(e.code === 'ENOENT' ? failed(o.agent, 'not-installed') : meaning(o.agent, e.message)))
    return { stop: async () => void (await ended), ended }
  }
  p.on('error', () => {})
  const windows = process.platform === 'win32'
  const all = windows ? null : family(p)
  let busy = false // looks do not pile up when ps is slow
  const looking = setInterval(async () => {
    if (busy || !all) return
    busy = true
    await all.look()
    busy = false
  }, LOOK)

  let exited = false
  const gone = new Promise<void>((done) => p.once('exit', () => ((exited = true), done())))
  const closed = new Promise<void>((done) => p.once('close', () => done()))
  let end: End | undefined // how it ended, as it says or as we ended it
  let ending: Promise<void> | undefined
  /** Ends it as `as`, unless it said how it ended before. */
  const stopAs = (as?: End) => {
    end ??= as
    return (ending ??= (async () => {
      if (windows) return exited ? undefined : endTree(p)
      await all!.look()
      all!.ask()
      await Promise.race([gone, wait(GRACE)])
      await all!.kill()
    })())
  }

  let silence: NodeJS.Timeout | undefined
  const heard = () => {
    clearTimeout(silence)
    if (!ending) silence = setTimeout(() => void stopAs(failed(o.agent, 'silent')), o.silence ?? SILENCE)
  }
  heard()

  const typed: AgentAside[] = [] // of one line: it may hold the name of a page and the first of its text, and the name goes first
  const read = reader(o.agent, o.project, (a) => void (ending || over || (a.kind === 'types' ? typed.push(a) : o.aside?.(a))))
  let told = 0
  const line = (text: string) => {
    let json: unknown
    try {
      json = JSON.parse(text)
    } catch {
      return // not one of its events
    }
    const more = !ending && told < MOST_TOLD && o.more?.(json)
    if (more) return void (told++, p.stdin!.write(more))
    for (const e of read(json)) {
      if (ending || over) return // after Stop it has nothing more to say
      if (e.kind === 'done' || e.kind === 'failed' || e.kind === 'needs-sign-in' || e.kind === 'plan-used-up') {
        end = e // the last one counts
        p.stdin!.end()
        setTimeout(() => void (over || stopAs()), o.settle ?? SETTLE).unref()
      } else o.on(e)
    }
    for (const a of typed.splice(0)) o.aside?.(a)
  }
  const decoder = new StringDecoder('utf8')
  let rest = ''
  let skipping = false // in a line too long to be one of its events
  p.stdout!.on('data', (data: Buffer) => {
    heard()
    const parts = decoder.write(data).split('\n')
    for (const [i, part] of parts.entries()) {
      if (!skipping) rest += part
      if (rest.length > MAX_LINE) (skipping = true), (rest = '')
      if (i === parts.length - 1) break
      if (!skipping && rest.trim()) line(rest)
      ;(rest = ''), (skipping = false)
    }
    if (!ending && !over) o.alive?.()
  })
  let errors = ''
  p.stderr!.on('data', (data: Buffer) => (heard(), (errors = (errors + data).slice(-4000))))
  p.stdin!.on('error', () => {}) // it ended before it read all
  p.stdin!.write(o.text)
  if (!o.more) p.stdin!.end()

  void (async () => {
    const [code, by] = await new Promise<[number | null, string | null]>((done) => p.once('exit', (...how) => done(how)))
    clearTimeout(silence)
    clearInterval(looking)
    await (ending ?? all?.kill()) // what it left at work would go on writing, and holds its output open
    await Promise.race([closed, wait(5000)]) // its last words may still be on the way on a busy computer
    if (rest.trim() && !skipping) line(rest + decoder.end())
    p.stdout!.destroy()
    p.stderr!.destroy()
    last(end ?? meaning(o.agent, errors.trim() || `It ended without a word (${code ?? by})`))
  })()

  return { stop: async () => (over || (await stopAs(failed(o.agent, 'stopped'))), void (await ended)), ended }
}
