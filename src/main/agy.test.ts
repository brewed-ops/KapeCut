import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { runAgent } from './agent-run'
import { agentArgs, agyGoesOn, agyLives, agyOld, agySays, agyWall, agyWeb, itsEnv, meaning, reader, type AgentAside, type AgentEvent } from './agents'
import { HANDS } from './hands/hands'

// Google's program (ADR 0028). Its lines are as version 1.6.6 wrote them; what it may reach is tried with the real one by scripts/check-ai-reads.mjs.
let root: string
beforeEach(() => (root = realpathSync(mkdtempSync(join(tmpdir(), 'kapecut-agy-')))))
afterEach(() => rmSync(root, { recursive: true, force: true }))

const step = (step_index: number, state: string, step_type: string, more: object = {}) => ({ event: 'step_update', step_update: { conversation_id: 'x', step_index, state, step_type, ...more } })
const tool = (i: number, state: string, name: string, Path: string) => step(i, state, 'tool', { tool_name: name, tool_info: { name, parameters: { Path } } })
const result = (more: object) => ({ event: 'result', result: { conversation_id: 'x', status: 'SUCCESS', response: '', num_turns: 1, ...more } })
const denied = result({ denied_actions: [{ action: 'read_file', display_name: 'ReadFile' }] })

test('its lines say what every other AI’s do', () => {
  const asides: AgentAside[] = []
  const read = reader('agy', '/films/one', (a) => asides.push(a))
  const lines = [
    { event: 'init', init: { cwd: '/tmp/x', tools: ['write_file'], permission_mode: 'accept-edits' } },
    step(0, 'DONE', 'user_input'),
    tool(2, 'ACTIVE', 'read_file', '/films/one/brief.json'), tool(2, 'DONE', 'read_file', '/films/one/brief.json'),
    tool(4, 'ACTIVE', 'write_file', '/films/one/scene-1.html'), tool(4, 'DONE', 'write_file', '/films/one/scene-1.html'),
    tool(6, 'ACTIVE', 'edit_file', '/films/two/x.html'), tool(6, 'ERROR', 'edit_file', '/films/two/x.html'),
    step(7, 'ACTIVE', 'agent_response', { text_delta: 'Your film ' }), step(7, 'DONE', 'agent_response', { text_delta: 'is there.\n' }),
    step(8, 'DONE', 'checkpoint'), step(9, 'DONE', 'tool', { tool_name: 'constructor' }), { event: 'new' }, null,
    result({ response: 'Your film is there.\n' }),
  ]
  expect(lines.flatMap(read)).toEqual([
    { kind: 'started' }, { kind: 'does', what: 'reads', file: 'brief.json' }, { kind: 'begins', what: 'writes', file: 'scene-1.html' }, { kind: 'does', what: 'writes', file: 'scene-1.html' },
    { kind: 'says', text: 'Your film is there.' }, { kind: 'done' },
  ] satisfies AgentEvent[])
  expect(asides[0]).toEqual({ kind: 'thinks' })
})
test('why it stopped, by its own words', () => {
  expect(reader('agy', '/x')(result({ status: 'ERROR', error: 'authentication failed or timed out' }))).toMatchObject([{ kind: 'needs-sign-in', message: 'Sign in to Google Antigravity to go on.' }])
  for (const words of ['Quota limit reached', 'RESOURCE_EXHAUSTED: quota exceeded']) expect(meaning('agy', words).kind).toBe('plan-used-up')
})
test('it may write in the Project and read the instructions, runs nothing, and its own mode is never used', () => {
  const args = agentArgs('agy', 'mac', '', 'film', { project: '/films/one', tmp: '/tmp/x', reads: ['/app/skill'], tools: [] })
  expect(args).toContain('--mode=accept-edits')
  expect(args.join(' ')).not.toMatch(/dangerously|--add-dir/)
  const { permissions } = JSON.parse(args[args.indexOf('--settings') + 1])
  expect(permissions.allow).toEqual(['write_file(/films/one)', 'read_file(/app/skill)'])
  expect(permissions.deny).toEqual(expect.arrayContaining(['command(*)', 'mcp(*)', 'read_url(*)', 'write_file(/app/skill)', 'write_file(/tmp/x)', 'write_file(/films/one/.git)', 'write_file(/films/one/.GIT)']))
})
test('it lives in a home of KapeCut’s own, with nothing of the owner’s, and has tools for files there and no other', () => {
  const home = join(root, 'google')
  agyLives(home)
  const args = agentArgs('agy', 'mac', '', 'film', { project: '/films/one', tmp: root, reads: [], tools: [] })
  const name = args[args.indexOf('--agent') + 1]
  expect(readFileSync(join(home, '.gemini/config/agents', `${name}.md`), 'utf8')).toContain(`---\nname: ${name}\ndescription: Works on the files of one folder.\ntools:\n  - read_file\n  - write_file\n  - edit_file\n---\n`)
  const env = { Path: '/bin', HOME: '/h', UserProfile: '/h', XDG_CONFIG_HOME: '/h/c', ANTIGRAVITY_X: 'x', GEMINI_API_KEY: 'x', GOOGLE_APPLICATION_CREDENTIALS: 'x' }
  expect(itsEnv('agy', env)).toEqual({ Path: '/bin', HOME: home, USERPROFILE: home, AGY_CLI_DISABLE_AUTO_UPDATE: 'true', ...(process.platform !== 'win32' && { AGY_CLI_FORCE_FILE_TOKEN_STORAGE: '1' }), NoDefaultCurrentDirectoryInExePath: '1' })
  if (process.platform !== 'win32') expect(statSync(home).mode & 0o777).toBe(0o700)
})
test('for a Run with the web it gets its search and KapeCut’s own tools: of no other server, and the file with the token goes', () => {
  const home = join(root, 'google')
  const file = join(home, '.gemini/config/mcp_config.json')
  agyLives(home)
  const args = agentArgs('agy', 'mac', '', 'film', { project: '/films/one', tmp: root, reads: [], tools: [] }, {}, { address: 'http://127.0.0.1:1/mcp', file: '' })
  expect(readFileSync(join(home, '.gemini/config/agents', `${args[args.indexOf('--agent') + 1]}.md`), 'utf8')).toContain('  - edit_file\n  - search_web\n---')
  const { permissions } = JSON.parse(args[args.indexOf('--settings') + 1])
  expect(permissions.allow.filter((rule: string) => rule.startsWith('mcp'))).toEqual(['mcp(kapecut/*)'])
  expect(permissions.deny).toEqual(expect.arrayContaining(['command(*)', 'read_url(*)', 'execute_url(*)']))
  agyWeb({ address: 'http://127.0.0.1:1/mcp', token: 'the-token' })
  const { kapecut } = JSON.parse(readFileSync(file, 'utf8')).mcpServers
  expect(kapecut).toMatchObject({ serverUrl: 'http://127.0.0.1:1/mcp', headers: { Authorization: 'Bearer the-token' } })
  expect(Object.keys(kapecut.tools)).toEqual(HANDS.map((h) => h.name))
  expect(args.join()).not.toContain('the-token')
  if (process.platform !== 'win32') expect(statSync(file).mode & 0o777).toBe(0o600)
  agyWeb(null)
  expect(existsSync(file)).toBe(false)
  expect(reader('agy', '/films/one')(step(2, 'ACTIVE', 'tool', { tool_name: 'search_web', tool_info: { parameters: { query: 'secret words' } } }))).toEqual([{ kind: 'does', what: 'searches', file: null }])
})
test('one older than the one that was tried is not started', () => {
  expect(['1.6.6', '1.6.7', '1.10.0', '2.0.0'].map(agyOld)).toEqual([false, false, false, false])
  expect(['1.6.5', '1.5.30', '0.9.9', ''].map(agyOld)).toEqual([true, true, true, true])
  expect(meaning('agy', 'flags provided but not defined: -agent')).toMatchObject({ reason: 'old' })
})
test.runIf(process.platform === 'darwin')('the wall lets it run and nothing it would start', () => {
  const wall = agyWall('/bin/sh', '/bin/sh')
  const run = (line: string) => execFileSync('/usr/bin/sandbox-exec', ['-p', wall, '/bin/bash', '-c', line], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
  expect(() => run('echo hi')).toThrow() // another program
  const sh = (line: string) => execFileSync('/usr/bin/sandbox-exec', ['-p', agyWall('/bin/bash', '/bin/bash'), '/bin/bash', '-c', line], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
  expect(sh('echo hi')).toBe('hi\n')
  expect(() => sh(`/usr/bin/touch '${join(root, 'ran')}'`)).toThrow()
  expect(existsSync(join(root, 'ran'))).toBe(false)
})
test('a closed file ends its turn without a word: it is told to go on, and what it says last is the end', async () => {
  const project = join(root, 'film')
  mkdirSync(project)
  const program = join(root, 'agy.mjs')
  writeFileSync(program, `import { createInterface } from 'node:readline'
import { appendFileSync } from 'node:fs'
const say = (l) => console.log(JSON.stringify(l))
let n = 0
say({ event: 'init' })
for await (const line of createInterface({ input: process.stdin })) {
  appendFileSync('told.jsonl', line + '\\n')
  say(n++ ? ${JSON.stringify({ ...denied, result: { ...denied.result, response: 'All done' } })} : ${JSON.stringify(denied)})
}`)
  const heard: AgentEvent[] = []
  const run = runAgent({ agent: 'agy', program: process.execPath, args: [program], env: process.env, project, cwd: root, text: agySays('Make\na film'), more: (l) => agyGoesOn(l, project), on: (e) => heard.push(e) })
  expect(await run.ended).toEqual({ kind: 'done' })
  expect(heard).toEqual([{ kind: 'started' }, { kind: 'done' }])
  const told = readFileSync(join(root, 'told.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l).message.content)
  expect(told).toEqual(['Make\na film', expect.stringContaining(`files in ${project} only`)])
})
