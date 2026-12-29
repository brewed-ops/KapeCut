import type { SpawnOptions } from 'node:child_process'
import { posix, win32 } from 'node:path'
import type { Os } from '../renderer/setup/setup'

// The Agents KapeCut can start itself (ADR 0016): how each is started, and what its stream of JSON lines says as the few
// events of our own. Nothing here runs anything; agent-run.ts does.

export const RUNNABLE = ['claude', 'codex'] as const
export type AgentName = (typeof RUNNABLE)[number]

/**
 * What a run says. file: '/'-separated in the Project, null when it is no file of it. resets: an ISO time. message: a plain
 * sentence for the user. detail: the program's own words, without anything that looks like a credential.
 */
export type AgentEvent =
  | { kind: 'started' }
  | { kind: 'says'; text: string }
  | { kind: 'does'; what: 'reads' | 'writes' | 'runs'; file: string | null }
  /** It has begun to write this file; `does` follows once all of it is there. Only Claude tells. */
  | { kind: 'begins'; what: 'writes'; file: string }
  | { kind: 'needs-sign-in'; message: string }
  | { kind: 'plan-used-up'; message: string; resets?: string }
  | { kind: 'done' }
  | { kind: 'failed'; reason: Failure; message: string; detail?: string }
/** stopped: by the user, a closed Project or quitting. settings: the user's or their company's own hooks or settings. old:
 *  the program does not know what KapeCut asks of it. silent: nothing came for too long. wrong-plan: the account's plan does
 *  not have this program. */
export type Failure = 'wrong-plan' | 'stopped' | 'not-installed' | 'settings' | 'old' | 'offline' | 'silent' | 'crashed'
export type Heard = AgentEvent
export type End = Extract<AgentEvent, { kind: 'needs-sign-in' | 'plan-used-up' | 'done' | 'failed' }>

/** The names the user knows them by. */
export const CALLED: Record<AgentName, string> = { claude: 'Claude', codex: 'ChatGPT' }

export const failed = (agent: AgentName, reason: Failure, detail?: string): End => {
  const name = CALLED[agent]
  const message = {
    stopped: `${name} was stopped. What it finished is kept.`,
    'not-installed': `${name} is not installed on this computer.`,
    settings: `${name} cannot work with the way it is set up on this computer. Use another AI, or ask the person who looks after this computer.`,
    old: `This version of ${name} is too old for KapeCut. Get the new one, or use another AI.`,
    offline: `${name} could not reach the internet. Check your connection, then press Go on.`,
    silent: `${name} said nothing for a long time, so KapeCut stopped it. Press Go on to go on where it was.`,
    crashed: `${name} stopped before it was done. Press Go on to go on where it was.`,
    'wrong-plan': `Your ${name} account’s plan does not work here. Use another account or another AI.`,
  }[reason]
  return { kind: 'failed', reason, message, detail }
}

const SIGN_IN = /not logged in|\/login\b|(log|sign) ?in again|login (has )?expired|failed to authenticate|authentication_failed|invalid (api key|authentication)|\b401\b|oauth (token|session)/i
const PLAN = /hit your .*(limit|cap|budget)|(?<!not your )usage limit|out of credits|credit balance|quota exceeded|spend (limit|cap)|exceeds your group.s budget/i
const WRONG_PLAN = /to use codex with your chatgpt plan|upgrade to (plus|pro)\b|not have access to claude|claude code access has not been granted/i
const OLD = /unknown option|unexpected argument|unrecognized (option|subcommand)|invalid value .* for '--/i
const SETTINGS = /\bhooks?\b|\b(error|invalid|failed|cannot|can.t|could not|required|denied|blocked|refused)\b.*\b(settings|config(uration)?|managed|policy|requirements|sandbox)\b/i
export const OFFLINE = /unable to connect|ENOTFOUND|ECONNREFUSED|ETIMEDOUT|EAI_AGAIN|error sending request|stream disconnected|waiting for network|network is unreachable/i

/** Why a run ended without being done, from the program's own error words (never the Agent's answers). */
export function meaning(agent: AgentName, words: string): End {
  // Claude warns about its sandbox on every run: that explains nothing.
  const lines = words.split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('⚠'))
  const text = lines.join('\n')
  if (PLAN.test(text)) return { kind: 'plan-used-up', message: `Your ${CALLED[agent]} plan is used up for now. Go on when it is back, or use another AI.` }
  if (WRONG_PLAN.test(text)) return failed(agent, 'wrong-plan') // before sign-in: Claude's words for it name /login too
  if (SIGN_IN.test(text)) return { kind: 'needs-sign-in', message: `Sign in to ${CALLED[agent]} to go on.` }
  const why: Failure = OLD.test(text) ? 'old' : SETTINGS.test(text) ? 'settings' : OFFLINE.test(text) ? 'offline' : 'crashed'
  const test = { old: OLD, settings: SETTINGS, offline: OFFLINE, crashed: /(?:)/ }[why]
  const line = lines.filter((l) => test.test(l)).pop()
  return failed(agent, why, line && scrub(line).slice(0, 300))
}

/** Words without what looks like a credential or an email address. */
export const scrub = (words: string) =>
  words
    .replace(/\bBearer\s+\S+/gi, '[hidden]')
    .replace(/\b(sk|sess|rk|pk|ghp|gho|ghs|github_pat|xox[a-z])[-_][\w-]{6,}/gi, '[hidden]')
    .replace(/\beyJ[\w-]*(\.[\w-]*)*/g, '[hidden]')
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '[hidden]')
    .replace(/[A-Za-z0-9_+=-]{28,}/g, (s) => (/\d/.test(s) && /[a-z]/i.test(s) ? '[hidden]' : s))

/** One line of the log on disk. Field by field: the Agent's words, files and errors may hold a secret, so none is in it. */
export function logLine(agent: AgentName, e: AgentEvent, now = Date.now()) {
  const more = e.kind === 'does' ? { what: e.what } : e.kind === 'failed' ? { reason: e.reason } : {}
  return `${JSON.stringify({ at: new Date(now).toISOString(), agent, kind: e.kind, ...more })}\n`
}

type Any = Record<string, any>
const obj = (v: unknown): Any => (v && typeof v === 'object' ? v : {})
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
const str = (v: unknown) => (typeof v === 'string' ? v : '')

const TOOLS: Record<string, 'reads' | 'writes' | 'runs'> = { Read: 'reads', Glob: 'reads', Grep: 'reads', Write: 'writes', Edit: 'writes', NotebookEdit: 'writes', Bash: 'runs', PowerShell: 'runs' }

/** Reads one run's lines, each already parsed. A line of an unknown shape says nothing. project: as the Agent knows it. */
export function reader(agent: AgentName, project: string): (line: unknown) => Heard[] {
  const path = /^[a-z]:\\/i.test(project) ? win32 : posix
  const inProject = (file: unknown) => {
    if (!str(file)) return null
    const rel = path.relative(project, path.resolve(project, str(file)))
    return !rel || rel.split(path.sep)[0] === '..' || path.isAbsolute(rel) ? null : rel.replaceAll('\\', '/')
  }
  const says = (text: unknown): Heard[] => (str(text).trim() ? [{ kind: 'says', text: scrub(str(text).trim()) }] : [])

  let resets: string | undefined
  let writing: { index: unknown; json: string } | undefined // what a tool that writes was given so far, until its file is known
  const begins = (event: Any): Heard[] => {
    if (event.type === 'content_block_start') {
      const { type, name } = obj(event.content_block)
      writing = type === 'tool_use' && Object.hasOwn(TOOLS, str(name)) && TOOLS[name] === 'writes' ? { index: event.index, json: '' } : undefined
    }
    if (!writing || event.type !== 'content_block_delta' || event.index !== writing.index) return []
    writing.json += str(obj(event.delta).partial_json)
    const path = /^\s*\{\s*"(?:file|notebook)_path"\s*:\s*("(?:[^"\\]|\\.)*")/.exec(writing.json)
    if (!path && writing.json.length < 4000) return []
    writing = undefined // one look at the start of it: the rest is the file itself
    const file = path && inProject(JSON.parse(path[1]))
    return file ? [{ kind: 'begins', what: 'writes', file }] : []
  }
  const claude = (line: Any): Heard[] => {
    if (line.type === 'system' && line.subtype === 'init') return [{ kind: 'started' }]
    if (line.type === 'stream_event') return begins(obj(line.event))
    if (line.type === 'rate_limit_event') {
      const { status, resetsAt } = obj(line.rate_limit_info)
      const at = status === 'rejected' && Number.isFinite(resetsAt) ? new Date(resetsAt * 1000) : null
      resets = at && Number.isFinite(at.getTime()) ? at.toISOString() : undefined
    }
    // An error answer is the program's words, not Claude's; the result line says it again.
    if (line.type === 'assistant' && !line.error)
      return list(obj(line.message).content).flatMap((c): Heard[] => {
        const { type, text, name, input } = obj(c)
        if (type === 'text') return says(text)
        const what = type === 'tool_use' && Object.hasOwn(TOOLS, str(name)) && TOOLS[name]
        return what ? [{ kind: 'does', what, file: inProject(obj(input).file_path ?? obj(input).notebook_path) }] : []
      })
    if (line.type === 'result') {
      if (line.subtype === 'success' && !line.is_error) return [{ kind: 'done' }]
      const end = meaning('claude', [str(line.result), ...list(line.errors).map(str)].join('\n'))
      return [end.kind === 'plan-used-up' && resets ? { ...end, resets } : end]
    }
    return []
  }
  const codex = (line: Any): Heard[] => {
    if (line.type === 'thread.started') return [{ kind: 'started' }]
    if (line.type === 'turn.completed') return [{ kind: 'done' }]
    if (line.type === 'turn.failed') return [meaning('codex', str(obj(line.error).message))]
    const item = obj(line.item)
    if (line.type === 'item.started' && item.type === 'command_execution') return [{ kind: 'does', what: 'runs', file: null }]
    if (line.type !== 'item.completed') return [] // an 'error' line too: Codex tries again by itself, and says turn.failed when it gives up
    if (item.type === 'agent_message') return says(item.text)
    if (item.type === 'file_change') return list(item.changes).map((c) => ({ kind: 'does', what: 'writes', file: inProject(obj(c).path) }))
    return []
  }
  const read = { claude, codex }[agent]
  return (line) => read(obj(line))
}

/**
 * The flags. All fixed but settings, a file of KapeCut's own: the job itself goes in on standard input. Nothing of the owner's
 * settings is loaded: their lists of extra folders, allowed commands and servers would add to ours and let a run write
 * elsewhere. Their sign-in stays. job 'study' (#117): it looks at pictures of somebody else's video and writes what it sees, so it gets
 * what that takes and no more.
 */
export function agentArgs(agent: AgentName, os: Os, settings: string, job: 'film' | 'look' | 'ask' | 'study' = 'film'): string[] {
  if (agent === 'claude') {
    // Claude has no sandbox on Windows, so no command there could be kept in the Project: file tools only.
    const tools = job === 'study' ? 'Read,Write' : `Read,Edit,Write,Glob,Grep${os === 'win' ? '' : ',Bash'}`
    return ['-p', '--output-format', 'stream-json', '--verbose', ...(job === 'study' ? [] : ['--include-partial-messages']), '--permission-mode', 'acceptEdits', '--tools', tools, '--setting-sources', '', '--settings', settings, '--strict-mcp-config', '--disable-slash-commands', '--no-chrome']
  }
  const config = [
    'approval_policy=never', // what the sandbox refuses stays refused: nobody is there to say yes
    'sandbox_workspace_write.exclude_slash_tmp=true', // it has a temp folder of its own (agentEnv)
    // These work outside the sandbox. By -c, as an unknown name there is no error in an older version.
    ...['hooks', 'apps', 'plugins', 'browser_use', 'computer_use'].map((f) => `features.${f}=false`),
    // The sandbox that asks for no administrator: the newest where Windows has it.
    ...(os === 'win' ? ['features.prefer_mxc=true', 'windows.sandbox=unelevated'] : []),
    ...(job === 'ask' ? ['model_reasoning_effort=low'] : []), // a small change needs no long thought
  ]
  return ['exec', '--json', '--sandbox', 'workspace-write', '--skip-git-repo-check', '--ignore-user-config', '--ignore-rules', '--color', 'never', ...config.flatMap((c) => ['-c', c]), '-']
}

/** The settings Claude runs with. reads: what it may read outside the Project (the instructions, the Session file). */
export function claudeSettings(os: Os, reads: string[], isFolder: (path: string) => boolean) {
  const rule = (path: string) => {
    const from = os === 'win' ? path.replace(/^([a-z]):/i, (_, d: string) => `/${d.toLowerCase()}`).replaceAll('\\', '/') : path
    return `Read(/${from.replace(/[[\]*?!\\]/g, '\\$&')}${isFolder(path) ? '/**' : ''})`
  }
  return {
    permissions: { allow: reads.map(rule), blockWritesOutsideWorkingDirectories: true, disableBypassPermissionsMode: 'disable' },
    disableAllHooks: true,
    ...(os !== 'win' && { sandbox: { enabled: true, failIfUnavailable: true, autoAllowBashIfSandboxed: true, allowUnsandboxedCommands: false } }),
  }
}

/**
 * How long Claude thinks before it acts. At its own setting it planned a whole film for 142 of the 210 s before the first Scene (#118). In the
 * environment, as an older version passes over a name it does not know there and stops at a flag. The study keeps Claude's own.
 */
export const effortEnv = (job: 'film' | 'look' | 'ask' | 'study') => (job === 'study' ? {} : { CLAUDE_CODE_EFFORT_LEVEL: job === 'ask' ? 'low' : 'medium' })

type Env = Record<string, string | undefined>
// Ours (Electron would start as plain Node), and those of a Claude session KapeCut itself was started from.
const NOT_ITS = /^(ELECTRON_|KAPECUT_|CLAUDECODE$|CLAUDE_PID$|CLAUDE_CODE_(ENTRYPOINT|EXECPATH|SESSION|CHILD|MESSAGING|STARTER))/

export const itsEnv = (env: Env): Env => Object.fromEntries(Object.entries(env).filter(([name]) => !NOT_ITS.test(name)))

/** tmp: a folder of this run alone, so what it needs beside the Project is not the whole temp folder. */
export const agentEnv = (env: Env, tmp: string): Env => ({
  ...itsEnv(env),
  TMPDIR: tmp,
  TMP: tmp,
  TEMP: tmp,
  CLAUDE_CODE_TMPDIR: tmp,
  CLAUDE_CODE_DISABLE_BACKGROUND_TASKS: '1', // done is done
  CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1', // it is kept outside the Project
})

/**
 * What starts the program at path. An npm install on Windows is a .cmd, which only cmd.exe runs, and cmd reads the line by its
 * own rules: so each argument is quoted, and every special character, the quotes too, has a caret. That leaves no way in for
 * an & or a %NAME% of a folder's name. A quote or a line break cannot be made safe, and none of ours has one.
 */
export function launchLine(path: string, args: string[], os: Os, env: Env): { file: string; args: string[]; options: SpawnOptions } {
  if (os !== 'win' || !/\.(cmd|bat)$/i.test(path)) return { file: path, args, options: { windowsHide: true, detached: os !== 'win' } } // detached: a process group of its own, to end as one
  if ([path, ...args].some((a) => /["\r\n]/.test(a))) throw new Error('A quote or line break cannot go to a .cmd')
  const quoted = (a: string) => `"${a.replace(/\\+$/, '$&$&')}"`.replace(/[()[\]%!^"`<>&|;, *?]/g, '^$&')
  const line = [path, ...args].map(quoted).join(' ')
  const cmd = win32.join(env.SystemRoot ?? 'C:\\Windows', 'System32', 'cmd.exe')
  return { file: cmd, args: ['/d', '/v:off', '/s', '/c', `"${line}"`], options: { windowsHide: true, detached: false, windowsVerbatimArguments: true } }
}
