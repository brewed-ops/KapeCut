import { readFileSync } from 'node:fs'
import { describe, expect, test } from 'vitest'
import { agentArgs, agentEnv, claudeSettings, launchLine, logLine, meaning, reader, scrub, type AgentName, type Heard } from './agents'

const PROJECT = '/films/Coffee & "Tea"'
/** What a recorded stream comes to. The recordings are real runs with every name, id and path taken out. */
const hear = (agent: AgentName, name: string) => {
  const read = reader(agent, PROJECT)
  return readFileSync(new URL(`./agent-streams/${name}.jsonl`, import.meta.url), 'utf8').split('\n').filter(Boolean).flatMap((l) => read(JSON.parse(l)))
}

describe('what a real run says, as our own events', () => {
  test('Claude', () => {
    expect(hear('claude', 'claude-done')).toEqual<Heard[]>([
      { kind: 'started' },
      { kind: 'does', what: 'writes', file: 'hello.txt' },
      { kind: 'does', what: 'runs', file: null },
      { kind: 'says', text: 'Done.' },
      { kind: 'done' },
    ])
  })
  test('ChatGPT', () => {
    expect(hear('codex', 'codex-done')).toEqual<Heard[]>([
      { kind: 'started' },
      { kind: 'says', text: 'I’ll write `hello.txt`, then run `ls`.' },
      { kind: 'does', what: 'runs', file: null },
      { kind: 'says', text: 'done' },
      { kind: 'done' },
    ])
  })
  test('Claude without a sign-in, whose words are the program’s and not the Agent’s', () => {
    expect(hear('claude', 'claude-no-sign-in')).toEqual([{ kind: 'started' }, expect.objectContaining({ kind: 'needs-sign-in' })])
  })
})

const claude = (...lines: object[]) => {
  const read = reader('claude', PROJECT)
  return lines.flatMap((l) => read(l))
}
const codex = (...lines: object[]) => {
  const read = reader('codex', PROJECT)
  return lines.flatMap((l) => read(l))
}

test('a used-up plan says when it is back, when the program knows', () => {
  expect(
    claude(
      { type: 'rate_limit_event', rate_limit_info: { status: 'rejected', resetsAt: 1798830000 } },
      { type: 'result', subtype: 'success', is_error: true, result: "You've hit your session limit · resets 3:45pm" },
    ),
  ).toEqual([expect.objectContaining({ kind: 'plan-used-up', resets: '2027-01-01T19:00:00.000Z' })])
  expect(codex({ type: 'turn.failed', error: { message: 'You’ve hit your usage limit. Try again later.' } })).toEqual([expect.objectContaining({ kind: 'plan-used-up' })])
})
test('a limit the Agent got past is no end', () => {
  expect(claude({ type: 'rate_limit_event', rate_limit_info: { status: 'rejected' } }, { type: 'result', subtype: 'success', is_error: false, result: 'ok' })).toEqual([{ kind: 'done' }])
  expect(codex({ type: 'error', message: 'Reconnecting... 2/5' }, { type: 'turn.completed' })).toEqual([{ kind: 'done' }])
})
test('each file ChatGPT changes is one event; a file outside the Project is never named', () => {
  const changes = [{ path: `${PROJECT}/a/scene-1.html`, kind: 'add' }, { path: '/Users/someone/.zshrc', kind: 'update' }]
  expect(codex({ type: 'item.completed', item: { type: 'file_change', changes } })).toEqual([
    { kind: 'does', what: 'writes', file: 'a/scene-1.html' },
    { kind: 'does', what: 'writes', file: null },
  ])
})
test('lines of a shape nobody knows say nothing and break nothing', () => {
  const odd = [null, 4, 'x', [], {}, { type: 'assistant' }, { type: 'assistant', message: { content: [null, { type: 'text' }, { type: 'tool_use' }] } }, { type: 'item.completed' }, { type: 'item.completed', item: { type: 'file_change', changes: 'x' } }, { type: 'system' }]
  for (const agent of ['claude', 'codex'] as const) for (const line of odd) expect(reader(agent, PROJECT)(line), JSON.stringify(line)).toEqual([])
})

test.each([
  ['Error: Not logged in. Run `codex login` or set CODEX_API_KEY.', 'needs-sign-in'],
  ['Failed to authenticate: OAuth session expired and could not be refreshed', 'needs-sign-in'],
  ['Your access token could not be refreshed. Please log out and sign in again.', 'needs-sign-in'],
  ['Credit balance is too low', 'plan-used-up'],
  ["You've hit your org's monthly spend limit", 'plan-used-up'],
  ['Your workspace is out of credits. Add credits to continue.', 'plan-used-up'],
  ['API Error: Server is temporarily limiting requests (not your usage limit)', 'crashed'],
  ['Error loading config.toml: invalid type: string', 'settings'],
  ['SessionStart hook failed with exit code 2', 'settings'],
  ['Error: sandbox required but unavailable', 'settings'],
  ["error: unknown option '--setting-sources'", 'old'],
  ["error: unexpected argument '--ignore-user-config' found", 'old'],
  ['API Error: Unable to connect to API (ENOTFOUND)', 'offline'],
  ['Segmentation fault', 'crashed'],
])('%s is %s', (words, is) => {
  const m = meaning('codex', words)
  expect(m.kind === 'failed' ? m.reason : m.kind).toBe(is)
})
test('a warning Claude gives on every run explains no failure', () => {
  expect(meaning('claude', '⚠ Sandboxed commands can’t read your SSH credentials by default. To allow one, add its path to the --settings file.')).toMatchObject({ reason: 'crashed', detail: undefined })
})
test('a message has plain words, the program’s own are the detail', () => {
  expect(meaning('claude', 'PreToolUse hook blocked it')).toEqual({ kind: 'failed', reason: 'settings', message: expect.stringMatching(/^Claude .*the way it is set up on this computer/), detail: 'PreToolUse hook blocked it' })
  expect(meaning('codex', 'x')).toMatchObject({ message: expect.stringContaining('ChatGPT') })
})

describe('no credential', () => {
  const secrets = ['sk-ant-oat01-AbCdEf123456', 'Bearer abc.def.ghi', 'eyJhbGciOi.eyJzdWIiOi.c2ln', 'someone@example.com', 'ghp_A1b2C3d4E5f6G7h8I9j0', 'a1B2c3D4e5F6a1B2c3D4e5F6a1B2c3D4']
  test.each(secrets)('%s is taken out of what is shown', (s) => {
    expect(scrub(`before ${s} after`)).not.toContain(s.split(' ').pop())
    expect(scrub(`before ${s} after`)).toMatch(/^before .* after$/)
  })
  test('plain words and file names stay', () => {
    const words = 'Scene 3 (scene-3.html) now starts at 1.25 s. See skills/kapecut/check-scenes.mjs'
    expect(scrub(words)).toBe(words)
  })
  test('the log on disk has only our own words: no text, file, detail or project', () => {
    for (const s of secrets) {
      expect(logLine('claude', { kind: 'says', text: s }, 0)).toBe('{"at":"1970-01-01T00:00:00.000Z","agent":"claude","kind":"says"}\n')
      expect(logLine('claude', { kind: 'does', what: 'writes', file: s }, 0)).toBe('{"at":"1970-01-01T00:00:00.000Z","agent":"claude","kind":"does","what":"writes"}\n')
      expect(logLine('codex', { kind: 'failed', reason: 'crashed', message: s, detail: s }, 0)).toBe('{"at":"1970-01-01T00:00:00.000Z","agent":"codex","kind":"failed","reason":"crashed"}\n')
    }
  })
})

describe('how it is started', () => {
  const all = (['claude', 'codex'] as const).flatMap((a) => (['mac', 'win'] as const).map((os) => [a, os, agentArgs(a, os, '/data/claude-settings.json')] as const))
  test.each(all)('%s on %s: no mode that skips the permission checks, and the job comes on standard input', (_a, _os, args) => {
    expect(args.join(' ')).not.toMatch(/dangerously|bypass|danger-full-access|yolo|full-auto/i)
    expect(args.join('')).not.toMatch(/["\r\n]/) // what a .cmd cannot be given safely
  })
  test('Claude says which file it is about to write as soon as it knows, and once', () => {
    const read = reader('claude', PROJECT)
    const event = (event: object) => read({ type: 'stream_event', event })
    const part = (partial_json: string) => event({ type: 'content_block_delta', index: 1, delta: { type: 'input_json_delta', partial_json } })
    expect(event({ type: 'content_block_start', index: 1, content_block: { type: 'tool_use', name: 'Write', input: {} } })).toEqual([])
    expect(part('{"file_path": "/films/Coffee & \\"Te')).toEqual([])
    expect(part('a\\"/last-sip.html", "content": "<p>')).toEqual([{ kind: 'begins', what: 'writes', file: 'last-sip.html' }])
    expect(part('{\\"file_path\\": \\"x\\"}')).toEqual([])
    expect(event({ type: 'content_block_stop', index: 1 })).toEqual([])
    expect(event({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'Hello' } })).toEqual([])
    event({ type: 'content_block_start', index: 2, content_block: { type: 'tool_use', name: 'Write', input: {} } })
    expect(event({ type: 'content_block_delta', index: 2, delta: { type: 'input_json_delta', partial_json: '{"file_path":"/etc/hosts",' } })).toEqual([]) // no file of the Project
    for (const [job, on] of [['film', true], ['ask', true], ['look', true], ['study', false]] as const) expect(agentArgs('claude', 'mac', '/s.json', job).includes('--include-partial-messages')).toBe(on)
  })
  test('Claude: edits in its folder only, nobody’s settings, servers or commands, and only the tools it needs', () => {
    const args = agentArgs('claude', 'mac', '/data/s.json')
    const after = (flag: string) => args[args.indexOf(flag) + 1]
    expect(after('--permission-mode')).toBe('acceptEdits')
    expect(after('--setting-sources')).toBe('')
    expect(after('--settings')).toBe('/data/s.json')
    expect(after('--tools')).toBe('Read,Edit,Write,Glob,Grep,Bash')
    expect(args).toEqual(expect.arrayContaining(['-p', '--strict-mcp-config', '--disable-slash-commands']))
  })
  test('Claude on Windows gets no shell: nothing there would keep a command in the Project', () => {
    const args = agentArgs('claude', 'win', 'C:\\s.json')
    expect(args[args.indexOf('--tools') + 1]).toBe('Read,Edit,Write,Glob,Grep')
  })
  test('Claude that studies somebody else’s video reads and writes files, and can do nothing else', () => {
    for (const os of ['mac', 'win'] as const) {
      const args = agentArgs('claude', os, '/data/s.json', 'study')
      expect(args[args.indexOf('--tools') + 1]).toBe('Read,Write')
    }
  })
  test('Claude’s settings: commands in the sandbox or not at all; it may read the instructions', () => {
    const s = claudeSettings('mac', ['/Apps/Kape [1]/skills/kapecut', '/data/session.json'], (p) => p.endsWith('kapecut'))
    expect(s.sandbox).toEqual({ enabled: true, failIfUnavailable: true, autoAllowBashIfSandboxed: true, allowUnsandboxedCommands: false })
    expect(s.permissions).toEqual({ allow: ['Read(//Apps/Kape \\[1\\]/skills/kapecut/**)', 'Read(//data/session.json)'], blockWritesOutsideWorkingDirectories: true, disableBypassPermissionsMode: 'disable' })
    expect(s.disableAllHooks).toBe(true)
    const win = claudeSettings('win', ['C:\\Kape\\skills'], () => true)
    expect(win.permissions.allow).toEqual(['Read(//c/Kape/skills/**)'])
    expect(win.sandbox).toBeUndefined() // Claude does not start on Windows with a sandbox required
  })
  test('ChatGPT: writes in its folder only, without the owner’s own config', () => {
    const args = agentArgs('codex', 'mac', '')
    expect(args.slice(0, 4)).toEqual(['exec', '--json', '--sandbox', 'workspace-write'])
    expect(args).toEqual(expect.arrayContaining(['--ignore-user-config', '--ignore-rules', 'approval_policy=never', 'sandbox_workspace_write.exclude_slash_tmp=true', 'features.hooks=false', 'features.apps=false']))
    expect(args.at(-1)).toBe('-')
    expect(agentArgs('codex', 'win', '')).toEqual(expect.arrayContaining(['features.prefer_mxc=true', 'windows.sandbox=unelevated']))
  })
  test('its environment is the user’s, without KapeCut’s own and that of a Claude KapeCut was started from', () => {
    const env = agentEnv({ PATH: '/bin', HTTPS_PROXY: 'p', ELECTRON_RUN_AS_NODE: '1', KAPECUT_PROJECT: 'x', CLAUDECODE: '1', CLAUDE_CODE_SESSION_ID: 'x', CLAUDE_CODE_USE_BEDROCK: '1' }, '/tmp/run')
    expect(env).toEqual({ PATH: '/bin', HTTPS_PROXY: 'p', CLAUDE_CODE_USE_BEDROCK: '1', TMPDIR: '/tmp/run', TMP: '/tmp/run', TEMP: '/tmp/run', CLAUDE_CODE_TMPDIR: '/tmp/run', CLAUDE_CODE_DISABLE_BACKGROUND_TASKS: '1', CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1' })
  })
})

describe('the command line', () => {
  test('a program is started by its path, with its arguments as they are and no window', () => {
    for (const [path, os] of [['/opt/bin/claude', 'mac'], ['C:\\bin\\claude.exe', 'win']] as const)
      expect(launchLine(path, ['-p', 'a & b'], os, {})).toEqual({ file: path, args: ['-p', 'a & b'], options: { windowsHide: true, detached: os === 'mac' } })
  })
  test('a .cmd goes through cmd.exe by path, every special character escaped', () => {
    const line = launchLine('C:\\Users\\Tom & Jo\\npm\\codex.cmd', ['exec', '', 'C:\\100%PATH%\\a (1)^\\'], 'win', { SystemRoot: 'D:\\Win' })
    expect(line.file).toBe('D:\\Win\\System32\\cmd.exe')
    expect(line.args).toEqual([
      '/d',
      '/v:off',
      '/s',
      '/c',
      '"^"C:\\Users\\Tom^ ^&^ Jo\\npm\\codex.cmd^" ^"exec^" ^"^" ^"C:\\100^%PATH^%\\a^ ^(1^)^^\\\\^""',
    ])
    expect(line.options).toEqual({ windowsHide: true, detached: false, windowsVerbatimArguments: true })
  })
  test('a .cmd is never given a quote or a line break', () => {
    for (const bad of ['a"b', 'a\nb', 'a\rb']) expect(() => launchLine('C:\\codex.cmd', [bad], 'win', {})).toThrow()
  })
})

test('an account whose plan does not have the program is told apart from no sign-in and a used-up plan', () => {
  for (const [agent, words] of [['codex', 'To use Codex with your ChatGPT plan, upgrade to Plus: https://chatgpt.com/explore/plus.'], ['claude', 'Your account does not have access to Claude Code. Please run /login'], ['claude', 'Claude Code access has not been granted for this account. Contact your administrator.']] as const)
    expect(meaning(agent, words)).toMatchObject({ kind: 'failed', reason: 'wrong-plan' })
  expect(meaning('codex', 'You’ve hit your usage limit. Upgrade to Pro, or try again later.').kind).toBe('plan-used-up')
})
