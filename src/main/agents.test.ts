import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, test } from 'vitest'
import { agentArgs, agentEnv, claudeSettings, claudeWeb, itsEnv, launchLine, logLine, meaning, reader, readsLimited, realFolders, scrub, signInNames, toolFolders, WEB_TOKEN, type AgentAside, type AgentName, type Heard, type Reach } from './agents'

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
describe('used up for sure (ADR 0042): only in the makers\' own words, where their program says how a run ended', () => {
  const ends = (agent: AgentName, words: string) => {
    const read = reader(agent, PROJECT)
    return read(agent === 'codex' ? { type: 'turn.failed', error: { message: words } } : agent === 'agy' ? { event: 'result', result: { status: 'ERROR', error: words } } : { type: 'result', subtype: 'success', is_error: true, result: words })[0]
  }
  test.each([
    ['claude', "You've hit your session limit · resets 3:45pm"],
    ['claude', "You've hit your Opus limit · resets 3:45pm"],
    ['claude', "You've hit your org's monthly spend limit · visit https://claude.ai/admin-settings/usage to raise it"],
    ['claude', "You've hit your team's shared budget · ask your admin to raise it"],
    ['claude', 'Credit balance is too low'],
    ['claude', 'API Error: spend limit reached · resets Dec 1'],
    ['codex', 'You’ve hit your usage limit. Upgrade to Pro (https://chatgpt.com/explore/pro), or try again later.'],
    ['codex', "You've hit your usage limit."],
    ['codex', 'Your workspace is out of credits. Add credits to continue.'],
    ['codex', 'You hit your spend cap set in your workspace. Increase your spend cap to continue.'],
    ['codex', 'Quota exceeded. Check your plan and billing details.'],
    ['codex', 'Your API key has reached its spend limit.'],
  ] as const)('%s: %s', (agent, words) => expect(ends(agent, words)).toMatchObject({ kind: 'plan-used-up', sure: true }))
  test.each([
    ['claude', 'API Error: Server is temporarily limiting requests (not your usage limit)'],
    ['claude', 'API Error: Request rejected (429) · this may be a temporary capacity issue.'],
    ['claude', 'API Error: Usage credits required for 1M context'],
    ['claude', 'spend limit unavailable'],
    ['claude', 'The page says: quota exceeded'],
    ['codex', 'exceeded retry limit, last status: 429 Too Many Requests'],
    ['codex', 'stream error: a tool said usage limit'],
    ['agy', 'Quota limit reached'],
    ['agy', 'RESOURCE_EXHAUSTED: quota exceeded'],
  ] as const)('not sure, %s: %s', (agent, words) => expect(ends(agent, words)).not.toHaveProperty('sure'))
  test('what a program leaves on its error output is never sure', () => expect(meaning('codex', 'You’ve hit your usage limit.')).not.toHaveProperty('sure'))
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

test('Claude’s search of the web is told, never for what', () => {
  expect(claude({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'WebSearch', input: { query: 'my secret film' } }] } })).toEqual([{ kind: 'does', what: 'searches', file: null }])
})

describe('how it is started', () => {
  const web = { address: 'http://127.0.0.1:5/mcp', file: '/data/claude-web.json' }
  test('KapeCut’s own tools and the search go to a film’s Run alone, and the token is on no command line and in no file', () => {
    const args = agentArgs('claude', 'win', '/s.json', 'film', undefined, {}, web)
    expect(args[args.indexOf('--tools') + 1]).toBe('Read,Edit,Write,Glob,Grep,WebSearch,TodoWrite,TaskCreate,TaskUpdate,TaskList')
    expect(args[args.indexOf('--mcp-config') + 1]).toBe('/data/claude-web.json')
    expect(args).toContain('--strict-mcp-config')
    expect(agentArgs('claude', 'win', '/s.json', 'study').join()).not.toMatch(/WebSearch|--mcp-config/)
    expect(JSON.stringify(claudeWeb(web.address))).toContain(`Bearer \${${WEB_TOKEN}}`)
    const can: Reach = { project: '/p', tmp: '/t', reads: [], tools: [] }
    const settings = claudeSettings('mac', can, ['KEY'], true)
    expect(settings.permissions.allow).toEqual(['mcp__kapecut', 'WebSearch'])
    expect(settings.sandbox!.credentials.envVars.map((v) => v.name)).toEqual(['KEY', WEB_TOKEN])
    expect(claudeSettings('mac', can).permissions.allow).toEqual([])
  })
  test('ChatGPT gets KapeCut’s own tools with the token in no argument; one that can read all files gets no live web', () => {
    const web = { address: 'http://127.0.0.1:4321/mcp', file: '' }
    const can: Reach = { project: '/p', tmp: '/t', reads: [], tools: [] }
    const args = agentArgs('codex', 'mac', '', 'film', can, {}, web)
    expect(args).toEqual(expect.arrayContaining(['web_search=live', 'mcp_servers.kapecut.url=http://127.0.0.1:4321/mcp', `mcp_servers.kapecut.bearer_token_env_var=${WEB_TOKEN}`]))
    expect(agentArgs('codex', 'win', '', 'film', undefined, {}, web)).toContain('web_search=cached')
    const study = agentArgs('codex', 'mac', '', 'study', can)
    expect(study).toContain('web_search=disabled')
    expect(study.join()).not.toContain('mcp_servers')
  })
  test('ChatGPT’s own search is told of, without its words', () => {
    const read = reader('codex', PROJECT)
    const line = (type: string, action: object) => read({ type, item: { type: 'web_search', query: 'secret words', action } })
    expect(line('item.started', { type: 'other' })).toEqual([{ kind: 'begins', what: 'searches', file: null }])
    expect(line('item.completed', { type: 'search', query: 'secret words' })).toEqual([{ kind: 'does', what: 'searches', file: null }])
    expect(line('item.started', { type: 'open_page', url: 'https://coffee.test/a?b' })).toEqual([])
    expect(line('item.completed', { type: 'open_page', url: 'https://coffee.test/a?b' })).toEqual([{ kind: 'does', what: 'opens', file: 'coffee.test' }])
    expect(line('item.completed', { type: 'open_page' })).toEqual([{ kind: 'does', what: 'opens', file: null }])
  })
  const all = (['claude', 'codex'] as const).flatMap((a) => (['mac', 'win'] as const).map((os) => [a, os, agentArgs(a, os, '/data/claude-settings.json', 'film', undefined, {}, { address: 'http://127.0.0.1:4321/mcp', file: '/data/web.json' })] as const))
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
  test('the text of a page is told while Claude writes it: beside the events, only of Scene pages in the Project, and no more than fits', () => {
    const told: object[] = []
    const read = reader('claude', PROJECT, (a) => told.push(a))
    let index = 0
    const tool = (name: string, input: object, cut = 9) => {
      const event = (event: object) => read({ type: 'stream_event', event })
      event({ type: 'content_block_start', index: ++index, content_block: { type: 'tool_use', name, input: {} } })
      const json = JSON.stringify(input)
      const heard = Array.from({ length: Math.ceil(json.length / cut) }, (_, i) => event({ type: 'content_block_delta', index, delta: { type: 'input_json_delta', partial_json: json.slice(i * cut, (i + 1) * cut) } })).flat()
      const typed = told.splice(0) as { file: string; text: string; over?: string }[]
      return { heard, files: [...new Set(typed.map((t) => t.file))], text: typed.map((t) => t.text).join(''), overs: typed.map((t) => t.over).filter((o) => o !== undefined), pieces: typed.length }
    }
    const page = '<p class="a">\n\tCaffè</p>'
    const wrote = tool('Write', { file_path: `${PROJECT}/a/pour.html`, content: page })
    expect(wrote).toMatchObject({ heard: [{ kind: 'begins', what: 'writes', file: 'a/pour.html' }], files: ['a/pour.html'], text: page, overs: [] })
    expect(wrote.pieces).toBeGreaterThan(2) // as it comes, not at the end
    expect(tool('Edit', { replace_all: false, file_path: `${PROJECT}/pour.html`, old_string: 'red\n', new_string: 'blue' })).toMatchObject({ text: 'blue', overs: ['red\n'] })
    expect(tool('Write', { content: page, file_path: `${PROJECT}/pour.html` })).toMatchObject({ text: page, files: ['pour.html'] }) // the other way round
    for (const file of ['/etc/hosts.html', `${PROJECT}/project.json`, `${PROJECT}/.kapecut/x.html`, `${PROJECT}/style/a.html`]) expect(tool('Write', { file_path: file, content: page }).pieces, file).toBe(0)
    expect(tool('Read', { file_path: `${PROJECT}/pour.html` }).pieces).toBe(0)
    expect(tool('Write', { file_path: `${PROJECT}/pour.html`, content: 'x'.repeat(900_000) }, 50_000).text).toHaveLength(400_000)
  })
  test('it is told when a command is over and the AI thinks on', () => {
    const told: object[] = []
    reader('claude', PROJECT, (a) => told.push(a))({ type: 'stream_event', event: { type: 'message_start', message: {} } })
    const read = reader('codex', PROJECT, (a) => told.push(a))
    read({ type: 'item.started', item: { type: 'command_execution' } })
    expect(told).toEqual([{ kind: 'thinks' }])
    read({ type: 'item.completed', item: { type: 'command_execution' } })
    expect(told).toHaveLength(2)
  })
  /** What is heard beside the events. */
  const beside = (agent: AgentName, ...lines: object[]) => {
    const told: AgentAside[] = []
    const read = reader(agent, PROJECT, (a) => told.push(a))
    const heard = lines.flatMap((l) => read(l))
    return { told, heard }
  }
  const event = (event: object) => ({ type: 'stream_event', event })
  const thinking = (...pieces: string[]) => [event({ type: 'content_block_start', index: 0, content_block: { type: 'thinking' } }), ...pieces.map((thinking) => event({ type: 'content_block_delta', index: 0, delta: { type: 'thinking_delta', thinking } })), event({ type: 'content_block_stop', index: 0 })]
  test('what Claude tells of its thoughts comes in whole words, all of it so far, without a credential, and no longer than fits', () => {
    const { told, heard } = beside('claude', ...thinking('', 'I check ', 'the ti', 'ming, sk-ant-', 'oat01-AbCdEf123456', ' stays'))
    expect(heard).toEqual([])
    expect(told[0]).toEqual({ kind: 'thinks' })
    const texts = told.flatMap((t) => (t.kind === 'thought' ? [t.text] : []))
    expect(texts[0]).toBe('I check')
    expect(texts.at(-1)).toBe('I check the timing, [hidden] stays')
    expect(texts.join()).not.toMatch(/sk-ant|AbCd/)
    const long = beside('claude', ...thinking('word '.repeat(9000))).told.at(-1)
    expect(long?.kind === 'thought' && long.text.length).toBeLessThanOrEqual(2000)
    expect(beside('claude', ...thinking('', '')).told).toEqual([{ kind: 'thinks' }]) // no words: none are told
  })
  test('a command: that it is being prepared, then what it is for in plain words, or nothing', () => {
    const bash = (description?: string) => ({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Bash', input: { command: 'cat x', description } }] } })
    expect(beside('claude', event({ type: 'content_block_start', index: 1, content_block: { type: 'tool_use', name: 'Bash', input: {} } })).told).toEqual([{ kind: 'readies' }])
    expect(beside('claude', bash('Check the timing')).heard).toEqual([{ kind: 'does', what: 'runs', file: null, why: 'Check the timing' }])
    for (const not of [undefined, '', 'Run /Users/me/x.py', 'cat a.json | jq', 'node check --at=3']) expect(beside('claude', bash(not)).heard, not).toEqual([{ kind: 'does', what: 'runs', file: null }])
    expect(logLine('claude', { kind: 'does', what: 'runs', file: null, why: 'secret' }, 0)).not.toContain('secret')
  })
  test('no internet and a busy service are told while the program tries again by itself', () => {
    const retry = (error_status: number | null, error: string) => beside('claude', { type: 'system', subtype: 'api_retry', attempt: 1, error_status, error }).told
    expect(retry(null, 'unknown')).toEqual([{ kind: 'waits', why: 'offline' }])
    expect(retry(529, 'overloaded')).toEqual([{ kind: 'waits', why: 'busy' }])
    expect(retry(401, 'authentication_failed')).toEqual([])
    expect(beside('codex', { type: 'error', message: 'Reconnecting... 2/5' }).told).toEqual([{ kind: 'waits', why: 'offline' }])
  })
  test('ChatGPT thinks from the start of its turn, and what it tells of that is its own words', () => {
    expect(beside('codex', { type: 'turn.started' }, { type: 'item.completed', item: { type: 'reasoning', text: 'I plan. someone@example.com' } }).told).toEqual([{ kind: 'thinks' }, { kind: 'thought', text: 'I plan. [hidden]' }])
  })
  test('Claude is asked for the summary of its thoughts', () => {
    expect(claudeSettings('mac', can)).toMatchObject({ showThinkingSummaries: true })
    expect(claudeSettings('win', can)).toMatchObject({ showThinkingSummaries: true })
  })
  test('Claude: edits in its folder only, nobody’s settings, servers or commands, and only the tools it needs', () => {
    const args = agentArgs('claude', 'mac', '/data/s.json')
    const after = (flag: string) => args[args.indexOf(flag) + 1]
    expect(after('--permission-mode')).toBe('acceptEdits')
    expect(after('--setting-sources')).toBe('')
    expect(after('--settings')).toBe('/data/s.json')
    expect(after('--tools')).toBe('Read,Edit,Write,Glob,Grep,Bash,TodoWrite,TaskCreate,TaskUpdate,TaskList')
    expect(args).toEqual(expect.arrayContaining(['-p', '--strict-mcp-config', '--disable-slash-commands']))
  })
  test('Claude on Windows gets no shell: nothing there would keep a command in the Project', () => {
    const args = agentArgs('claude', 'win', 'C:\\s.json')
    expect(args[args.indexOf('--tools') + 1]).toBe('Read,Edit,Write,Glob,Grep,TodoWrite,TaskCreate,TaskUpdate,TaskList')
  })
  test('Claude that studies somebody else’s video reads and writes files, and can do nothing else', () => {
    for (const os of ['mac', 'win'] as const) {
      const args = agentArgs('claude', os, '/data/s.json', 'study')
      expect(args[args.indexOf('--tools') + 1]).toBe('Read,Write')
    }
  })
  const can: Reach = { project: '/me/films/Tea', tmp: '/tmp/run', reads: ['/Apps/Kape [1]/skills/kapecut'], tools: ['/me/.nvm'] }
  test('Claude’s settings: commands in the sandbox or not at all, and of the home folder they reach the Project, the instructions, the temp folder and the tools', () => {
    const s = claudeSettings('mac', can, ['ANTHROPIC_API_KEY'])
    expect(s.sandbox).toEqual({
      enabled: true,
      failIfUnavailable: true,
      autoAllowBashIfSandboxed: true,
      allowUnsandboxedCommands: false,
      filesystem: { denyRead: ['~/'], allowRead: ['/me/films/Tea', '/tmp/run', '/Apps/Kape [1]/skills/kapecut', '/me/.nvm'] },
      credentials: { envVars: [{ name: 'ANTHROPIC_API_KEY', mode: 'deny' }] },
    })
    expect(s.permissions).toEqual({ allow: ['Read(//Apps/Kape \\[1\\]/skills/kapecut/**)'], blockWritesOutsideWorkingDirectories: true, disableBypassPermissionsMode: 'disable' })
    expect(s.disableAllHooks).toBe(true)
    const win = claudeSettings('win', { ...can, reads: ['C:\\Kape\\skills'] })
    expect(win.permissions.allow).toEqual(['Read(//c/Kape/skills/**)'])
    expect(win.sandbox).toBeUndefined() // Claude does not start on Windows with a sandbox required
  })
  test('ChatGPT reads only what it is told, in a version that can be told', () => {
    const args = agentArgs('codex', 'mac', '', 'film', can)
    expect(args).not.toContain('--sandbox') // with it the profile is passed over
    expect(args).toEqual(expect.arrayContaining(['default_permissions=kapecut', 'permissions.kapecut.filesystem={":minimal"="read","/Apps/Kape [1]/skills/kapecut"="read","/me/.nvm"="read","/tmp/run"="write",":workspace_roots"={"."="write"}}']))
    const plain = { ...can, reads: ['/Apps/skills'] }
    expect(['codex-cli 0.138.0', 'codex-cli 0.178.0', 'codex 1.0.2'].map((v) => readsLimited('mac', v, plain))).toEqual([true, true, true])
    expect(['codex-cli 0.137.9', '', 'who knows'].map((v) => readsLimited('mac', v, plain))).toEqual([false, false, false])
    expect(readsLimited('win', 'codex-cli 0.178.0', plain)).toBe(false)
    expect(readsLimited('mac', 'codex-cli 0.178.0', can)).toBe(false) // it reads a path with [ ] as a pattern, and would stop
  })
  test('ChatGPT takes no instructions from a file in the Project, and its commands get no keys', () => {
    for (const os of ['mac', 'win'] as const) expect(agentArgs('codex', os, '')).toEqual(expect.arrayContaining(['project_doc_max_bytes=0', 'shell_environment_policy.ignore_default_excludes=false']))
  })
  test('ChatGPT: writes in its folder only, without the owner’s own config', () => {
    const args = agentArgs('codex', 'mac', '')
    expect(args.slice(0, 4)).toEqual(['exec', '--json', '--sandbox', 'workspace-write'])
    expect(args).toEqual(expect.arrayContaining(['--ignore-user-config', '--ignore-rules', 'approval_policy=never', 'sandbox_workspace_write.exclude_slash_tmp=true', 'features.hooks=false', 'features.apps=false']))
    expect(args.at(-1)).toBe('-')
    expect(agentArgs('codex', 'win', '')).toEqual(expect.arrayContaining(['features.prefer_mxc=true', 'windows.sandbox=unelevated']))
  })
  const RUN = { TMPDIR: '/tmp/run', TMP: '/tmp/run', TEMP: '/tmp/run', CLAUDE_CODE_TMPDIR: '/tmp/run', CLAUDE_CODE_DISABLE_BACKGROUND_TASKS: '1', CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1', NoDefaultCurrentDirectoryInExePath: '1' }
  test('its environment is what programs need and its own sign-in, and no other key of the user’s', () => {
    const user = { PATH: '/bin', HOME: '/me', LC_ALL: 'fil_PH', https_proxy: 'p', NODE_EXTRA_CA_CERTS: '/ca.pem', GITHUB_TOKEN: 'x', MY_PASSWORD: 'x', ELECTRON_RUN_AS_NODE: '1', KAPECUT_PROJECT: 'x', CLAUDECODE: '1', CLAUDE_CODE_SESSION_ID: 'x', AWS_SECRET_ACCESS_KEY: 'a', ANTHROPIC_API_KEY: 'c', CLAUDE_CONFIG_DIR: '/c', OPENAI_API_KEY: 'o', CODEX_HOME: '/o' }
    const both = { PATH: '/bin', HOME: '/me', LC_ALL: 'fil_PH', https_proxy: 'p', NODE_EXTRA_CA_CERTS: '/ca.pem', ...RUN }
    expect(agentEnv('claude', user, '/tmp/run')).toEqual({ ...both, ANTHROPIC_API_KEY: 'c', CLAUDE_CONFIG_DIR: '/c' })
    expect(agentEnv('codex', user, '/tmp/run')).toEqual({ ...both, OPENAI_API_KEY: 'o', CODEX_HOME: '/o' })
    expect(agentEnv('codex', user, '/tmp/run', ['/me/node/bin']).PATH).toBe('/me/node/bin:/bin')
  })
  test('on Windows it gets what a program there cannot start without', () => {
    const user = { Path: 'C:\\bin', USERPROFILE: 'C:\\me', APPDATA: 'a', LOCALAPPDATA: 'l', SystemRoot: 'C:\\Windows', ComSpec: 'cmd', PATHEXT: '.EXE', 'ProgramFiles(x86)': 'p', ProgramData: 'd', SystemDrive: 'C:', windir: 'w' }
    expect(itsEnv('claude', { ...user, NPM_TOKEN: 'x' })).toEqual({ ...user, NoDefaultCurrentDirectoryInExePath: '1' })
  })
  test('a company’s cloud account goes along only when Claude is set to use it, and never to a command', () => {
    const user = { AWS_PROFILE: 'work', AWS_SECRET_ACCESS_KEY: 'a', ANTHROPIC_AUTH_TOKEN: 't', ANTHROPIC_BASE_URL: 'u' }
    expect(itsEnv('claude', { ...user, CLAUDE_CODE_USE_BEDROCK: '0' })).not.toHaveProperty('AWS_PROFILE')
    const on = { ...user, CLAUDE_CODE_USE_BEDROCK: '1' }
    expect(itsEnv('claude', on)).toMatchObject(on)
    expect(signInNames('claude', on)).toEqual(['AWS_PROFILE', 'AWS_SECRET_ACCESS_KEY', 'ANTHROPIC_AUTH_TOKEN'])
  })
  test.skipIf(process.platform === 'win32')('programs under the home folder still start: their own folder is named, never one with other things in it', () => {
    const links: Record<string, string> = { '/me/.local/bin/claude': '/me/.local/share/claude/versions/2', '/me/.local/state/fnm/1/bin/node': '/me/.local/share/fnm/v24/bin/node', '/me/.local/share/mise/shims/node': '/me/.local/bin/mise' }
    const folders = (...p: (string | null)[]) => toolFolders(p, '/me', (f) => links[f] ?? f)
    expect(folders('/usr/bin/node', '/opt/homebrew/bin/node', null)).toEqual([])
    expect(folders('/me/.nvm/versions/node/v24/bin/node')).toEqual(['/me/.nvm'])
    expect(folders('/me/.local/state/fnm/1/bin/node')).toEqual(['/me/.local/state/fnm/1', '/me/.local/share/fnm/v24'])
    expect(folders('/me/.local/share/mise/shims/node')).toEqual(['/me/.local/share/mise', '/me/.local/bin'])
    expect(folders('/me/.local/bin/claude')).toEqual(['/me/.local/bin', '/me/.local/share/claude/versions'])
    expect(folders('/me/bin/ffmpeg', '/me/Library/Application Support/kapecut/video-tools/ffprobe')).toEqual(['/me/bin', '/me/Library/Application Support/kapecut/video-tools'])
    expect(folders('/me/node')).toEqual([]) // loose in the home folder: that would open all of it
    expect(realFolders(['/me/.local/state/fnm/1/bin/node', '/usr/bin/x', null], '/me', (f) => links[f] ?? f)).toEqual(['/me/.local/share/fnm/v24/bin'])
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

// cmd.exe looks for a plain name in the folder it works in first, and that is the Project. What an npm install starts there must be the user's own Node.
test.runIf(process.platform === 'win32')('a node.bat that lies in the Project is not run on Windows', () => {
  const root = mkdtempSync(join(tmpdir(), 'kapecut-shim-'))
  try {
    const [project, bin] = ['film', 'npm'].map((d) => (mkdirSync(join(root, d)), join(root, d)))
    writeFileSync(join(project, 'node.bat'), '@echo ran> "%~dp0marker.txt"\r\n')
    writeFileSync(join(bin, 'claude.cmd'), '@ECHO off\r\nnode -e "console.log(1 + 1)"\r\n')
    const start = (env: NodeJS.ProcessEnv) => {
      const { file, args, options } = launchLine(join(bin, 'claude.cmd'), [], 'win', process.env)
      return spawnSync(file, args, { ...options, cwd: project, env, encoding: 'utf8', timeout: 60_000 }).stdout
    }
    expect(start(agentEnv('claude', process.env, root) as NodeJS.ProcessEnv).trim()).toBe('2')
    expect(existsSync(join(project, 'marker.txt'))).toBe(false)
    // Without our environment it would run: so the test proves something.
    const plain = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^NoDefaultCurrentDirectoryInExePath$/i.test(name)))
    start(plain)
    expect(existsSync(join(project, 'marker.txt'))).toBe(true)
  } finally {
    rmSync(root, { recursive: true, force: true, maxRetries: 5 })
  }
})
