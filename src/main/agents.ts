import type { SpawnOptions } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, posix, relative, sep, win32 } from 'node:path'
import type { Os } from '../renderer/setup/setup'
import { inside } from './file-under'
import { jsonStrings } from './json-strings'
import { HOST } from './terminal'

// The Agents KapeCut can start itself (ADR 0016): how each is started, and what its stream of JSON lines says as the few
// events of our own. Nothing here runs anything; agent-run.ts does.

/** Those with a program of their maker. agy: Google's Antigravity CLI, not on Linux (ADR 0028). */
export const PROGRAMS = ['claude', 'codex', 'agy'] as const
export type ProgramName = (typeof PROGRAMS)[number]
/** key: KapeCut's own small agent, for a service the user has an API key of (ADR 0028). */
export const RUNNABLE = [...PROGRAMS, 'key'] as const
export type AgentName = (typeof RUNNABLE)[number]

/**
 * What a run says. why: what a command is for, in the Agent's own words, when it gave any that are plain. file: '/'-separated in the Project, null when it is no file of it. resets: an ISO time. message: a plain
 * sentence for the user. detail: the program's own words, without anything that looks like a credential.
 */
export type AgentEvent =
  | { kind: 'started' }
  | { kind: 'says'; text: string }
  | { kind: 'does'; what: 'reads' | 'writes' | 'runs'; file: string | null; why?: string }
  /** It has begun to write this file; `does` follows once all of it is there. Only Claude tells. */
  | { kind: 'begins'; what: 'writes'; file: string }
  | { kind: 'does' | 'begins'; what: 'opens' | 'searches' | 'gets' | 'sees' | 'cuts'; file: string | null } // on the web: a page's host, nothing (never for what), a file's name; a Scene it looks at (ADR 0037) or cuts the pauses of (ADR 0040)
  | { kind: 'needs-sign-in'; message: string }
  /** sure: its maker's own words for it, so the next AI may go on (ADR 0042). */
  | { kind: 'plan-used-up'; message: string; resets?: string; sure?: true }
  | { kind: 'done' }
  | { kind: 'failed'; reason: Failure; message: string; detail?: string }
/**
 * What is heard beside the events, for the page alone: it is in no log. types: more of the text of a Scene page while the Agent writes it, only Claude
 * tells. over: on the first piece of an Edit, the words of the file it takes the place of. thinks: what it had in hand is done, and it thinks on.
 * thought: its own summary of the thought at hand, all of it so far, only its last MOST_THOUGHT characters. Some models give it in one piece at the end. readies: it writes a command.
 * waits: its maker's service does not answer, and it tries again by itself.
 */
export type AgentAside = { kind: 'types'; file: string; text: string; over?: string } | { kind: 'thinks' } | { kind: 'thought'; text: string } | { kind: 'readies' } | { kind: 'waits'; why: 'offline' | 'busy' }
/** stopped: by the user, a closed Project or quitting. settings: the user's or their company's own hooks or settings. old:
 *  the program does not know what KapeCut asks of it. silent: nothing came for too long. wrong-plan: the account's plan does
 *  not have this program. model: the account does not have the one that was picked. voice: the film's voice could not be made (ADR 0030). */
type Failure = 'voice' | 'model' | 'wrong-plan' | 'stopped' | 'not-installed' | 'settings' | 'old' | 'offline' | 'silent' | 'crashed'
export type Heard = AgentEvent
/** What the user picked for one account (ADR 0036): a model, by its maker's own name for it, and how hard it thinks. */
export type Choice = { model?: string; effort?: string }
export type End = Extract<AgentEvent, { kind: 'needs-sign-in' | 'plan-used-up' | 'done' | 'failed' }>

/** The names the user knows them by. */
export const CALLED: Record<AgentName, string> = { claude: 'Claude', codex: 'ChatGPT', agy: 'Google Antigravity', key: 'Your AI' }

export const failed = (agent: AgentName, reason: Exclude<Failure, 'voice'>, detail?: string): End => {
  const name = CALLED[agent]
  const message = {
    stopped: `${name} was stopped. What it finished is kept.`,
    'not-installed': `${name} is not installed on this computer.`,
    settings: `${name} cannot work with the way it is set up on this computer. Use another AI, or ask the person who looks after this computer.`,
    old: `This version of ${name} is too old for KapeCut. Get the new one, or use another AI.`,
    offline: `${name} could not reach the internet. Check your connection, then press Go on.`,
    silent: `${name} said nothing for a long time, so KapeCut stopped it. Press Go on to go on where it was.`,
    crashed: `${name} stopped before it was done. Press Go on to go on where it was.`,
    model: `Your ${name} account cannot use the model that was picked. Pick another one under Your AI, then press Go on.`,
    'wrong-plan': `Your ${name} account’s plan does not work here. Use another account or another AI.`,
  }[reason]
  return { kind: 'failed', reason, message, detail }
}

const SIGN_IN = /not logged in|\/login\b|(log|sign) ?in again|login (has )?expired|failed to authenticate|authentication_failed|authentication (required|failed)|invalid (api key|authentication)|\b401\b|oauth (token|session)/i
const PLAN = /hit your .*(limit|cap|budget)|(?<!not your )usage limit|out of credits|credit balance|quota (limit )?(exceeded|reached|exhausted)|out of quota|RESOURCE_EXHAUSTED|spend (limit|cap)|exceeds your group.s budget/i
const WRONG_PLAN = /to use codex with your chatgpt plan|upgrade to (plus|pro)\b|not have access to claude|claude code access has not been granted/i
const MODEL = /issue with the selected model|\b(unknown|invalid|unsupported) model\b|\bmodel\b.{0,80}\b(is not supported|not supported when|does not exist|not (be )?found|not available|no access|not have access)/i
const OLD = /unknown option|unknown agent|flags? provided but not defined|unexpected argument|unrecognized (option|subcommand)|invalid value .* for '--/i
const SETTINGS = /\bhooks?\b|\b(error|invalid|failed|cannot|can.t|could not|required|denied|blocked|refused)\b.*\b(settings|config(uration)?|managed|policy|requirements|sandbox)\b/i
export const OFFLINE = /unable to connect|ENOTFOUND|ECONNREFUSED|ETIMEDOUT|EAI_AGAIN|error sending request|stream disconnected|waiting for network|network is unreachable/i

// That it is used up and nothing else, at the beginning of a line: Claude's by code.claude.com/docs/en/errors, Codex's by its source (protocol/src/error.rs), read on 2027-01-01.
// Google's program documents no words for it (ADR 0042).
const USED_UP: Partial<Record<AgentName, RegExp>> = {
  claude: /^(API Error: )?(You.ve hit your .{0,40}\b(limit|budget)\b|Credit balance (is )?too low|spend limit reached|This request exceeds your group.s budget)/im,
  codex: /^(You.ve hit your usage limit|You hit your spend cap|Your workspace is out of credits|Quota exceeded\. Check your plan|Your API (key|project|organization) has reached its spend limit)/im,
}
/** How a run ended by the line its program ends it with. */
const endLine = (agent: AgentName, words: string): End => {
  const end = meaning(agent, words)
  return end.kind === 'plan-used-up' && USED_UP[agent]?.test(words) ? { ...end, sure: true } : end
}

/** Why a run ended without being done, from the program's own error words (never the Agent's answers). */
export function meaning(agent: AgentName, words: string): End {
  // Claude warns about its sandbox on every run: that explains nothing.
  const lines = words.split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('⚠'))
  const text = lines.join('\n')
  if (PLAN.test(text)) return { kind: 'plan-used-up', message: `Your ${CALLED[agent]} plan is used up for now. Go on when it is back, or use another AI.` }
  if (WRONG_PLAN.test(text)) return failed(agent, 'wrong-plan') // before sign-in: Claude's words for it name /login too
  if (SIGN_IN.test(text)) return { kind: 'needs-sign-in', message: `Sign in to ${CALLED[agent]} to go on.` }
  if (MODEL.test(text)) return failed(agent, 'model')
  const why = OLD.test(text) ? 'old' : SETTINGS.test(text) ? 'settings' : OFFLINE.test(text) ? 'offline' : 'crashed'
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
export function logLine(agent: AgentName, e: AgentEvent | { kind: 'takes-over'; from: AgentName }, now = Date.now()) {
  const more = e.kind === 'does' ? { what: e.what } : e.kind === 'failed' ? { reason: e.reason } : e.kind === 'takes-over' ? { from: e.from } : {}
  return `${JSON.stringify({ at: new Date(now).toISOString(), agent, kind: e.kind, ...more })}\n`
}

type Any = Record<string, any>
const obj = (v: unknown): Any => (v && typeof v === 'object' ? v : {})
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
const str = (v: unknown) => (typeof v === 'string' ? v : '')

const TOOLS: Record<string, 'reads' | 'writes' | 'runs' | 'searches'> = { Read: 'reads', Glob: 'reads', Grep: 'reads', Write: 'writes', Edit: 'writes', NotebookEdit: 'writes', Bash: 'runs', PowerShell: 'runs', WebSearch: 'searches' }

const AGY_TOOLS: typeof TOOLS = { read_file: 'reads', write_file: 'writes', edit_file: 'writes', search_web: 'searches' }

const MOST_THOUGHT = 2000
/** What a command is for, when the Agent said so in plain words: nothing with a path, a flag or a piece of code in it. */
const purpose = (words: unknown) => {
  const line = scrub(str(words).replace(/\s+/g, ' ').trim())
  return line && line.length <= 120 && !/[/\\`$|<>{}=]|--|\.\w/.test(line) ? { why: line } : {}
}

const MOST_TYPED = 400_000 // characters of one page that are told while it is written; the saved file has the rest
const isPage = (file: string) => /^[^.].*\.html?$/i.test(file) && !file.startsWith('style/')

/** Reads one run's lines, each already parsed. A line of an unknown shape says nothing. project: as the Agent knows it. aside: hears what is no event. */
export function reader(agent: AgentName, project: string, aside: (a: AgentAside) => void = () => {}): (line: unknown) => Heard[] {
  const path = /^[a-z]:\\/i.test(project) ? win32 : posix
  const inProject = (file: unknown) => {
    if (!str(file)) return null
    const at = path.resolve(project, str(file))
    return inside(project, at, path) ? path.relative(project, at).replaceAll('\\', '/') : null
  }
  const says = (text: unknown): Heard[] => (str(text).trim() ? [{ kind: 'says', text: scrub(str(text).trim()) }] : [])

  let resets: string | undefined
  let writing: { index: unknown; feed: (json: string) => void } | undefined // what a tool that writes is given
  let out: Heard[] = []
  /** Takes in the input of one Write or Edit as it comes. The file is said once its name is whole, its text from then on. */
  const input = () => {
    let [path, over, kept, typed, told] = ['', '', '', 0, false]
    let file: string | null | undefined // undefined: not known yet
    const type = (more: string) => {
      const text = more.slice(0, MOST_TYPED - typed)
      typed += text.length
      if (!text || !file || !isPage(file)) return
      aside({ kind: 'types', file, text, ...(!told && over && { over }) })
      told = true
    }
    return jsonStrings((name, piece, done) => {
      if (name === 'file_path' || name === 'notebook_path') {
        if (path.length < 4000) path += piece
        if (!done || file !== undefined) return
        file = inProject(path)
        if (file) out.push({ kind: 'begins', what: 'writes', file })
        type(kept)
      } else if (name === 'old_string') over = (over + piece).slice(0, MOST_TYPED)
      else if (name !== 'content' && name !== 'new_string') return
      else if (file === undefined) kept = (kept + piece).slice(0, MOST_TYPED) // the text came before the name
      else type(piece)
    })
  }
  let thought = ''
  /** Only up to its last whole word, so that what looks like a credential is seen whole before it is told. */
  const thinks = (more: string, whole = false) => {
    thought = (thought + more).slice(-10 * MOST_THOUGHT)
    const text = scrub(whole ? thought : thought.slice(0, thought.search(/\s\S*$/) + 1)).trim().slice(-MOST_THOUGHT)
    if (text && (whole || /\s/.test(more))) aside({ kind: 'thought', text })
  }
  const begins = (event: Any): Heard[] => {
    if (event.type === 'message_start') aside({ kind: 'thinks' })
    if (event.type === 'content_block_stop' && thought) (thinks('', true), (thought = ''))
    if (event.type === 'content_block_delta' && obj(event.delta).type === 'thinking_delta') thinks(str(event.delta.thinking))
    if (event.type === 'content_block_start') {
      const { type, name } = obj(event.content_block)
      thought = ''
      if (type === 'thinking') aside({ kind: 'thinks' })
      if (type === 'tool_use' && Object.hasOwn(TOOLS, str(name)) && TOOLS[name] === 'runs') aside({ kind: 'readies' })
      writing = type === 'tool_use' && Object.hasOwn(TOOLS, str(name)) && TOOLS[name] === 'writes' ? { index: event.index, feed: input() } : undefined
    }
    out = []
    if (event.type === 'content_block_delta' && event.index === writing?.index) writing?.feed(str(obj(event.delta).partial_json))
    return out
  }
  const claude = (line: Any): Heard[] => {
    if (line.type === 'system' && line.subtype === 'init') return [{ kind: 'started' }]
    if (line.type === 'stream_event') return begins(obj(line.event))
    if (line.type === 'system' && line.subtype === 'api_retry') {
      const status = line.error_status
      if (status === null) aside({ kind: 'waits', why: 'offline' })
      else if (status === 429 || status >= 500) aside({ kind: 'waits', why: 'busy' })
    }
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
        return what ? [{ kind: 'does', what, file: inProject(obj(input).file_path ?? obj(input).notebook_path), ...(what === 'runs' && purpose(obj(input).description)) }] : []
      })
    if (line.type === 'result') {
      if (line.subtype === 'success' && !line.is_error) return [{ kind: 'done' }]
      const end = endLine('claude', [str(line.result), ...list(line.errors).map(str)].join('\n'))
      return [end.kind === 'plan-used-up' && resets ? { ...end, resets } : end]
    }
    return []
  }
  const codex = (line: Any): Heard[] => {
    if (line.type === 'thread.started') return [{ kind: 'started' }]
    if (line.type === 'turn.completed') return [{ kind: 'done' }]
    if (line.type === 'turn.failed') return [endLine('codex', str(obj(line.error).message))]
    if (line.type === 'turn.started') aside({ kind: 'thinks' })
    if (line.type === 'error' && (OFFLINE.test(str(line.message)) || /reconnect/i.test(str(line.message)))) aside({ kind: 'waits', why: 'offline' })
    const item = obj(line.item)
    if (line.type === 'item.started' && item.type === 'command_execution') return [{ kind: 'does', what: 'runs', file: null }]
    if (line.type === 'item.started' && item.type === 'web_search' && !/open|find/.test(str(obj(item.action).type))) return [{ kind: 'begins', what: 'searches', file: null }]
    if (line.type === 'item.completed' && ['command_execution', 'file_change', 'web_search', 'mcp_tool_call'].includes(item.type)) aside({ kind: 'thinks' })
    if (line.type !== 'item.completed') return [] // an 'error' line too: Codex tries again by itself, and says turn.failed when it gives up
    if (item.type === 'agent_message') return says(item.text)
    if (item.type === 'reasoning') thinks(str(item.text), true), (thought = '')
    if (item.type === 'web_search') {
      const { type, url } = obj(item.action) // its search opens pages too, at its maker's
      return [type === 'open_page' || type === 'find_in_page' ? { kind: 'does', what: 'opens', file: URL.parse(str(url))?.hostname || null } : { kind: 'does', what: 'searches', file: null }]
    }
    if (item.type === 'file_change') return list(item.changes).map((c) => ({ kind: 'does', what: 'writes', file: inProject(obj(c).path) }))
    return []
  }
  const saying = new Map<unknown, string>() // an answer comes in pieces, by the number of its step
  const agy = (line: Any): Heard[] => {
    if (line.event === 'init') return [{ kind: 'started' }]
    if (line.event === 'result') {
      const { status, error } = obj(line.result)
      return [status === 'SUCCESS' ? { kind: 'done' } : meaning('agy', str(error))]
    }
    if (line.event !== 'step_update') return []
    const { step_index, state, step_type, tool_name, tool_info, text_delta } = obj(line.step_update)
    if (step_type === 'agent_response') {
      const text = (saying.get(step_index) ?? '') + str(text_delta)
      if (state !== 'DONE') return void saying.set(step_index, text), []
      saying.delete(step_index)
      return says(text)
    }
    if (state !== 'ACTIVE') aside({ kind: 'thinks' }) // what it had in hand is done
    const what = step_type === 'tool' && Object.hasOwn(AGY_TOOLS, str(tool_name)) && AGY_TOOLS[tool_name]
    if (!what) return []
    const file = inProject(obj(obj(tool_info).parameters).Path)
    if (what === 'writes') return state === 'DONE' ? [{ kind: 'does', what, file }] : state === 'ACTIVE' && file ? [{ kind: 'begins', what, file }] : []
    return state === 'ACTIVE' ? [{ kind: 'does', what, file }] : []
  }
  const read = { claude, codex, agy, key: claude }[agent] // ours speaks as Claude does
  return (line) => read(obj(line))
}

/**
 * The flags. All fixed but settings, a file of KapeCut's own: the job itself goes in on standard input. Nothing of the owner's
 * settings is loaded: their lists of extra folders, allowed commands and servers would add to ours and let a run write
 * elsewhere. Their sign-in stays. job 'study' (#117): it looks at pictures of somebody else's video and writes what it sees, so it gets
 * what that takes and no more. limits: what Codex may reach, for a version that can be told (readsLimited).
 * Then the model the user picked, and for Codex and Google how hard it thinks; Claude hears that by effortEnv. web: KapeCut's own tools for this Run (ADR 0037), and with them the program's own search.
 */
export function agentArgs(agent: ProgramName, os: Os, settings: string, job: 'film' | 'look' | 'ask' | 'study' = 'film', limits?: Reach, { model, effort }: Choice = {}, web?: Web): string[] {
  if (agent === 'claude') {
    // Claude has no sandbox on Windows, so no command there could be kept in the Project: file tools only.
    const tools = job === 'study' ? 'Read,Write' : `Read,Edit,Write,Glob,Grep${os === 'win' ? '' : ',Bash'}${web ? ',WebSearch' : ''}${TO_DO}`
    return ['-p', '--output-format', 'stream-json', '--verbose', ...(job === 'study' ? [] : ['--include-partial-messages']), '--permission-mode', 'acceptEdits', '--tools', tools, '--setting-sources', '', '--settings', settings, '--strict-mcp-config', ...(web ? ['--mcp-config', web.file] : []), '--disable-slash-commands', '--no-chrome', ...(model ? ['--model', model] : [])]
  }
  if (agent === 'agy') return [...agyArgs(limits!, os, !!web), ...(model ? [`--model=${effort ? `${model}-${effort}` : model}`] : [])] // its models have it in their name
  const config = [
    'approval_policy=never', // what the sandbox refuses stays refused: nobody is there to say yes
    // It has a temp folder of its own (agentEnv). A profile and --sandbox do not go together: with both, the profile is passed over.
    ...(limits ? ['default_permissions=kapecut', `permissions.kapecut.filesystem=${codexReach(limits)}`] : ['sandbox_workspace_write.exclude_slash_tmp=true']),
    'project_doc_max_bytes=0', // an AGENTS.md in the Project may be a stranger's
    'shell_environment_policy.ignore_default_excludes=false', // its commands do not get names with KEY, SECRET or TOKEN
    // These work outside the sandbox. By -c, as an unknown name there is no error in an older version.
    ...['hooks', 'apps', 'plugins', 'browser_use', 'computer_use'].map((f) => `features.${f}=false`),
    // The sandbox that asks for no administrator: the newest where Windows has it.
    ...(os === 'win' ? ['features.prefer_mxc=true', 'windows.sandbox=unelevated'] : []),
    // An AI that can read all files gets what its maker has kept of the web, not the web: no page of a stranger's then hears an address with a file in it.
    `web_search=${job === 'study' ? 'disabled' : limits ? 'live' : 'cached'}`,
    ...(web ? [`url=${web.address}`, `bearer_token_env_var=${WEB_TOKEN}`, 'default_tools_approval_mode=approve', 'tool_timeout_sec=180'].map((c) => `mcp_servers.kapecut.${c}`) : []),
    ...(effort ? [`model_reasoning_effort=${effort}`] : job === 'ask' ? ['model_reasoning_effort=low'] : []), // a small change needs no long thought
  ]
  return ['exec', '--json', ...(limits ? [] : ['--sandbox', 'workspace-write']), '--skip-git-repo-check', '--ignore-user-config', '--ignore-rules', '--color', 'never', ...(model ? ['--model', model] : []), ...config.flatMap((c) => ['-c', c]), '-']
}

/** Its to-do list, by the names of older and newer versions: it says nothing to the user. Not its helpers: what one writes is not told while it is written, and reads as if Claude had left its own page (ADR 0037). */
const TO_DO = ',TodoWrite,TaskCreate,TaskUpdate,TaskList'
/** KapeCut's own tools, as a program finds them (ADR 0037). file: where Claude reads of them. */
export type Web = { address: string; file: string }
/** The name in its environment that has the token: on no command line and in no file. Its commands do not get it. */
export const WEB_TOKEN = 'KAPECUT_WEB_TOKEN'
/** What Claude reads of our server. alwaysLoad: it need not look for the tools first. timeout: ms, as a few files may wait for each other. */
export const claudeWeb = (address: string) => ({ mcpServers: { kapecut: { type: 'http', url: address, headers: { Authorization: `Bearer \${${WEB_TOKEN}}` }, alwaysLoad: true, timeout: 180_000 } } })

/**
 * Google's program, tried with 1.6.6 (scripts/check-ai-reads.mjs). These settings are for the session: they take the place of the owner's rules, and
 * its file is not touched. What is not named is asked about, and nobody is there to say yes. The mode is named as its own one, on a
 * personal account, reads anywhere. It works in the temp folder of the run and the Project is named only here: a Project it is started in or is given with
 * --add-dir has its own hooks and servers run (.agents/hooks.json), without a question. So nothing is written in the temp folder either.
 */
const GIT = ['.git', '.giT', '.gIt', '.gIT', '.Git', '.GiT', '.GIt', '.GIT'] // its rules mind capitals, the disk does not
function agyArgs({ project, reads, tmp }: Reach, os: Os, web: boolean): string[] {
  const permissions = {
    allow: [`write_file(${project})`, ...reads.map((r) => `read_file(${r})`), ...(web ? ['mcp(kapecut/*)'] : [])],
    // A no goes before a yes, so with ours allowed no other server is named here: what is not named is refused
    deny: ['command(*)', 'unsandboxed(*)', ...(web ? [] : ['mcp(*)']), 'execute_url(*)', 'read_url(*)', ...[tmp, ...reads].map((r) => `write_file(${r})`), ...GIT.map((git) => `write_file(${(os === 'win' ? win32 : posix).join(project, git)})`)],
  }
  return ['--input-format', 'stream-json', '--output-format', 'stream-json', '--mode=accept-edits', '--settings', JSON.stringify({ permissions }), '--agent', web ? AGENT_WEB : AGENT, '--disable-slash-commands', '--no-server']
}
const [AGENT, AGENT_WEB] = ['kapecut-files', 'kapecut-web']
let lives = ''
let ownSignIn = HOST !== 'win' // Google's program keeps the sign-in in a file in that home, and looks nowhere else
const OWN_SIGN_IN = 'own-sign-in'
/**
 * The home folder Google's program gets, set once: a folder of KapeCut's own, so nothing of the owner's is in it: no hooks, servers, rules or settings. Off Windows it keeps
 * the sign-in there too, in a file nobody else opens. In it are the agents it works as: one with the tools for files alone, and one with its web search beside them (ADR 0037); it gets
 * those of our server by itself.
 * No rule takes its web search or its helpers away, so a tool that is not named there is what keeps it from them.
 */
export function agyLives(home: string) {
  const dir = join(home, '.gemini', 'config', 'agents')
  mkdirSync(home, { recursive: true, mode: 0o700 })
  mkdirSync(dir, { recursive: true })
  const files = ['read_file', 'write_file', 'edit_file']
  for (const [name, tools] of [[AGENT, files], [AGENT_WEB, [...files, 'search_web']]] as const) writeFileSync(join(dir, `${name}.md`), `---\nname: ${name}\ndescription: Works on the files of one folder.\ntools:\n${tools.map((t) => `  - ${t}\n`).join('')}---\nYou work on the files of one folder.\n`)
  lives = home
  ownSignIn = HOST !== 'win' || existsSync(join(home, OWN_SIGN_IN))
  agyWeb(null) // of a KapeCut that did not end by itself
}
/** Whether the next sign-in to Google's program is kept in the home it gets here. */
export const agyOwnSignIn = () => ownSignIn
/** On Windows too from now on, also when KapeCut opens again: the one it made in the user's home was not to be had from here (#149). */
export function agyKeepsOwnSignIn() {
  ownSignIn = true
  writeFileSync(join(lives, OWN_SIGN_IN), '')
}
/** eager: it is told of these at once. Otherwise it is to read what they take in a file, which is closed to it. */
const HAND_NAMES = ['open_page', 'save_from_web', 'see_clip', 'cut_silences']
/** Tells Google's program of KapeCut's own tools, for one Run. It takes the token from a file only: in its own home, which its tools do not open. null: there are none. */
export function agyWeb(web: { address: string; token: string } | null) {
  if (!lives) return
  const file = join(lives, '.gemini', 'config', 'mcp_config.json')
  rmSync(file, { force: true })
  if (web) writeFileSync(file, JSON.stringify({ mcpServers: { kapecut: { serverUrl: web.address, headers: { Authorization: `Bearer ${web.token}` }, timeoutSeconds: 180, tools: Object.fromEntries(HAND_NAMES.map((name) => [name, { eager: true }])) } } }), { mode: 0o600 })
}
/** Older than the one that was tried: what it does with these settings nobody knows. */
export const agyOld = (version: string) => {
  const [, ...is] = (/(\d+)\.(\d+)\.(\d+)/.exec(version) ?? []).map(Number)
  const tried = [1, 6, 6]
  const at = tried.findIndex((n, i) => n !== is[i])
  return at >= 0 && !(is[at] > tried[at])
}
/** The second wall round it, a Mac's own: it starts no other program. */
export const agyWall = (program: string, real: string) =>
  `(version 1)(allow default)(deny process-exec*)(allow process-exec* ${[...new Set([program, real])].map((p) => `(literal ${JSON.stringify(p)})`).join(' ')})`
/** One message to it. */
export const agySays = (content: string) => `${JSON.stringify({ event: 'user', message: { content } })}\n`
/** What it is told once it wanted a file that is closed to it: that ends its turn without a word, and it would leave the work there. null: it ended by itself. */
export function agyGoesOn(line: unknown, project: string): string | null {
  const { event, result } = obj(line)
  const { status, response, denied_actions } = obj(result)
  return event === 'result' && status === 'SUCCESS' && !str(response).trim() && list(denied_actions).length ? agySays(`That is closed to you. You can open files in ${project} only, by their full path. Go on with the work without it.`) : null
}

/**
 * What an Agent may reach on the disk (ADR 0024), beside what the system itself needs. writes: the Project and the temp folder of the run.
 * reads: the instructions. tools: where the programs are that it and its commands start (toolFolders).
 */
export type Reach = { project: string; tmp: string; reads: string[]; tools: string[] }

// The Project by its name for the folder it is started in: a path with [ ] or * in it is read as a pattern, and refused.
const codexReach = ({ tmp, reads, tools }: Reach) =>
  `{${[[':minimal', 'read'], ...[...reads, ...tools].map((p) => [p, 'read']), [tmp, 'write']].map((l) => l.map((v) => JSON.stringify(v)).join('=')).join(',')},":workspace_roots"={"."="write"}}`

/** Where these programs really are, when that is in the home folder. */
export const realFolders = (programs: (string | null)[], home: string, real: (path: string) => string = realpathSync) =>
  [...new Set(programs.flatMap((p) => (p ? [dirname(real(p))] : [])))].filter((dir) => inside(home, dir))

/** Homebrew's and MacPorts' programs, which are not of the system. Not all they keep: their `var` has databases, their `etc` settings. */
export function sharedTools(tops = ['/opt/homebrew', '/usr/local', '/home/linuxbrew/.linuxbrew', '/opt/local']): string[] {
  const own = /^(bin|sbin|opt|Cellar|Caskroom|Frameworks|lib|libexec|share)$/
  const within = (dir: string, name: RegExp) => {
    try {
      return readdirSync(dir).filter((d) => name.test(d)).map((d) => join(dir, d))
    } catch {
      return [] // not on this computer
    }
  }
  const system = ['/System/Library/OpenSSL', '/etc/ssl'].filter((d) => existsSync(d)) // without its settings Node does not start
  return [...system, ...tops.flatMap((top) => [...within(top, own), ...within(join(top, 'etc'), /^(openssl|ca-certificates|fonts$)/)])]
}

/** Codex knows permission profiles from 0.138 on. On Windows they are not tried yet, so there it runs as before (ADR 0024). version: what `codex --version` says. */
export function readsLimited(os: Os, version: string, { tmp, reads, tools }: Reach) {
  const [, major, minor] = /(\d+)\.(\d+)\.\d+/.exec(version) ?? []
  return os !== 'win' && (Number(major) > 0 || Number(minor) >= 138) && ![tmp, ...reads, ...tools].some((p) => /[[\]*?]/.test(p))
}

/**
 * The settings Claude runs with. Its file tools ask before they read outside the Project, and nobody is there to say yes, so only the instructions
 * are named. Its commands keep out of the home folder but for `can`; a version that does not know a name here passes over it. own: the names in
 * its environment that no command gets. web: it has KapeCut's own tools and its search. (blockReadsOutsideWorkingDirectories would do for both, but then Claude refuses most commands with node or a variable.)
 */
export function claudeSettings(os: Os, can: Reach, own: string[] = [], web = false) {
  const rule = (path: string) => {
    const from = os === 'win' ? path.replace(/^([a-z]):/i, (_, d: string) => `/${d.toLowerCase()}`).replaceAll('\\', '/') : path
    return `Read(/${from.replace(/[[\]*?!\\]/g, '\\$&')}/**)`
  }
  return {
    permissions: { allow: [...can.reads.map(rule), ...(web ? ['mcp__kapecut', 'WebSearch'] : [])], blockWritesOutsideWorkingDirectories: true, disableBypassPermissionsMode: 'disable' },
    disableAllHooks: true,
    showThinkingSummaries: true, // its thoughts come in plain words, at no cost (ADR 0027)
    ...(os !== 'win' && {
      sandbox: {
        enabled: true,
        failIfUnavailable: true,
        autoAllowBashIfSandboxed: true,
        allowUnsandboxedCommands: false,
        filesystem: { denyRead: ['~/'], allowRead: [can.project, can.tmp, ...can.reads, ...can.tools] },
        credentials: { envVars: [...own, ...(web ? [WEB_TOKEN] : [])].map((name) => ({ name, mode: 'deny' })) },
      },
    }),
  }
}

/**
 * The folders in the home folder that these programs need to start, each a real path. A version manager's hidden folder (.nvm, .volta) counts
 * whole, as its programs are small ones that look for the real one there; else the folder of the program, or the one that holds its `bin`.
 */
export function toolFolders(programs: (string | null)[], home: string, real: (path: string) => string = realpathSync): string[] {
  const found = new Set<string>()
  for (const program of programs)
    for (const path of program ? [program, real(program)] : []) {
      const parts = relative(home, path).split(sep)
      if (!inside(home, path) || parts.length < 2) continue
      const folder = dirname(path)
      const shared = ['.local', '.config', '.cache', '.claude', '.codex'].includes(parts[0])
      const above = dirname(folder)
      if (parts[0].startsWith('.') && !shared) found.add(join(home, parts[0]))
      else found.add(/[\\/](bin|shims)$/.test(folder) && ![home, join(home, '.local')].includes(above) ? above : folder)
    }
  return [...found]
}

/**
 * How long Claude thinks before it acts. At its own setting it planned a whole film for 142 of the 210 s before the first Scene (#118). In the
 * environment, as an older version passes over a name it does not know there and stops at a flag. The study keeps Claude's own. effort: the one the user picked, for all of them.
 */
export const effortEnv = (job: 'film' | 'look' | 'ask' | 'study', effort?: string) => (effort ? { CLAUDE_CODE_EFFORT_LEVEL: effort } : job === 'study' ? {} : { CLAUDE_CODE_EFFORT_LEVEL: job === 'ask' ? 'low' : 'medium' })

type Env = Record<string, string | undefined>
// All an Agent gets of the user's environment (ADR 0024): what programs need to start, find their files and reach the internet. A key or token
// for something else stays here. Windows writes names in any case.
const ITS = new RegExp(
  `^(${[
    'PATH|HOME|USER|LOGNAME|SHELL|TERM|COLORTERM|LANG|LANGUAGE|LC_\\w+|TZ|TMPDIR|TMP|TEMP|PWD|__CF_USER_TEXT_ENCODING|XDG_\\w+',
    'PATHEXT|USERPROFILE|USERNAME|USERDOMAIN|HOMEDRIVE|HOMEPATH|APPDATA|LOCALAPPDATA|PROGRAMDATA|ALLUSERSPROFILE|PUBLIC|PROGRAMFILES(\\(X86\\))?|PROGRAMW6432|COMMONPROGRAMFILES(\\(X86\\))?|COMMONPROGRAMW6432',
    'SYSTEMROOT|SYSTEMDRIVE|WINDIR|COMSPEC|OS|COMPUTERNAME|NUMBER_OF_PROCESSORS|PROCESSOR_\\w+|PSMODULEPATH',
    'DISPLAY|WAYLAND_DISPLAY|DBUS_SESSION_BUS_ADDRESS|BROWSER', // Linux: the sign-in page and where a sign-in is kept
    '(HTTPS?|ALL|NO|FTP)_PROXY|SSL_CERT_(FILE|DIR)|CURL_CA_BUNDLE|REQUESTS_CA_BUNDLE|GIT_SSL_CAINFO|NODE_EXTRA_CA_CERTS|NODE_USE_SYSTEM_CA|NODE_OPTIONS',
    '(NVM|FNM|VOLTA|ASDF|MISE|NODENV|BUN|PNPM|HOMEBREW)_(DIR|BIN|HOME|DATA_DIR|ROOT|INSTALL|PREFIX|MULTISHELL_PATH)', // where a version manager has the programs
    'STAND_IN(_DIR|_STREAMS|_HOME|_MODELS)?', // our tests' own Agent
  ].join('|')})$`,
  'i',
)
// Each Agent's own: a sign-in by key, a company's address, where it keeps its files. A cloud account goes along only when Claude is told to use it.
const OWN: Record<ProgramName, RegExp> = { claude: /^(ANTHROPIC|CLAUDE)_/i, codex: /^(OPENAI|CODEX)_/i, agy: /(?!)/ }
const CLOUD: [flag: string, names: RegExp][] = [
  ['CLAUDE_CODE_USE_BEDROCK', /^AWS_/i],
  ['CLAUDE_CODE_USE_MANTLE', /^AWS_/i],
  ['CLAUDE_CODE_USE_VERTEX', /^(GOOGLE_|GCLOUD_|CLOUDSDK_|CLOUD_ML_|VERTEX_)/i],
  ['CLAUDE_CODE_USE_FOUNDRY', /^AZURE_/i],
]
// Those of a Claude session KapeCut itself was started from.
const NOT_ITS = /^(CLAUDE_PID|CLAUDE_CODE_(ENTRYPOINT|EXECPATH|SESSION\w*|CHILD\w*|MESSAGING\w*|STARTER\w*))$/

const clouds = (agent: ProgramName, env: Env) => (agent === 'claude' ? CLOUD.filter(([flag]) => env[flag] && !/^(0|false)$/i.test(env[flag])).map(([, names]) => names) : [])

/** Those that keep their sign-in in a folder they can be told of, so that two accounts stand side by side (ADR 0035). */
export const HOLDS_ACCOUNT = ['codex', 'claude'] as const
export type AccountAgent = (typeof HOLDS_ACCOUNT)[number]
const FOLDER: Record<AccountAgent, string> = { claude: 'CLAUDE_CONFIG_DIR', codex: 'CODEX_HOME' }
/** A key, another service or an address in the user's environment belongs to the first account, and would win over the sign-in of an added one. */
const FIRST_ONLY = /^(ANTHROPIC_|OPENAI_|CLAUDE_CODE_USE_|CLAUDE_CONFIG_DIR$|CODEX_HOME$)|KEY|TOKEN|SECRET|PASSWORD|HEADERS|CREDENTIAL/i
const inUse: Partial<Record<AccountAgent, string | null>> = {}
/** The folder of the account that is used from now on. null: the one the user's own program has. */
export const accountIn = (agent: AccountAgent, folder: string | null) => void (inUse[agent] = folder)
/** Those that are used now, for a Run to keep: the user may pick another one while it works. */
export const accountsNow = () => ({ ...inUse })
export type InUse = ReturnType<typeof accountsNow>
/** One that cannot go on, with its account: the id in accounts.json, null for the first one or an AI that has one only. */
export type Spent = { agent: AgentName; account: string | null }
export const spentOf = (agent: AgentName, accounts: InUse): Spent => ({ agent, account: agent !== 'agy' && agent !== 'key' && accounts[agent] ? basename(accounts[agent]) : null })
const used = (agent: ProgramName) => (agent === 'agy' ? null : (inUse[agent] ?? null))

const HOMES = /^(HOME|USERPROFILE|HOMEDRIVE|HOMEPATH|XDG_\w+)$/i
/** folder: of the account it works with, the one in use when not given (accountIn). */
export function itsEnv(agent: ProgramName, env: Env, folder: string | null = used(agent)): Env {
  if (folder && agent !== 'agy') env = { ...Object.fromEntries(Object.entries(env).filter(([name]) => !FIRST_ONLY.test(name))), [FOLDER[agent]]: folder }
  const names = [ITS, OWN[agent], ...clouds(agent, env)]
  if (agent === 'agy') {
    if (!lives) throw new Error('Google’s program has no home yet')
    env = { ...Object.fromEntries(Object.entries(env).filter(([name]) => !HOMES.test(name))), HOME: lives, USERPROFILE: lives }
  }
  return {
    ...Object.fromEntries(Object.entries(env).filter(([name]) => !NOT_ITS.test(name) && names.some((n) => n.test(name)))),
    ...(agent === 'agy' && { AGY_CLI_DISABLE_AUTO_UPDATE: 'true', ...(ownSignIn && { AGY_CLI_FORCE_FILE_TOKEN_STORAGE: '1' }) }), // a Mac's keychain is found by the home, Windows' own store is not
    NoDefaultCurrentDirectoryInExePath: '1', // Windows: a plain name is looked for on PATH only, never in the folder it works in, which is the Project
  }
}

/** The names an Agent signs in with, which its commands have no use for. */
export const signInNames = (agent: ProgramName, env: Env, folder?: string | null) =>
  Object.keys(itsEnv(agent, env, folder)).filter((name) => (OWN[agent].test(name) && /KEY|TOKEN|SECRET|PASSWORD|HEADERS|CREDENTIAL/i.test(name)) || clouds(agent, env).some((n) => n.test(name)))

/** tmp: a folder of this run alone, so what it needs beside the Project is not the whole temp folder. first: folders to
 *  look for programs in before the user's own, off Windows: a version manager's folder on PATH may be a link its commands cannot follow. folder: see itsEnv. */
export const agentEnv = (agent: ProgramName, env: Env, tmp: string, first: string[] = [], folder?: string | null): Env => ({
  ...itsEnv(agent, env, folder),
  ...(first.length && { PATH: [...first, env.PATH].join(':') }),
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
