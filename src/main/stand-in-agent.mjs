#!/usr/bin/env node
// A stand-in for Claude Code and Codex in the tests: plays what STAND_IN says, and no account is ever used. It notes the
// arguments and the standard input it got in got.json, in the folder it was started in.
import { spawn } from 'node:child_process'
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const streams = process.env.STAND_IN_STREAMS ?? join(dirname(fileURLToPath(import.meta.url)), 'agent-streams')
const CODEX = process.argv[2] === 'exec'
/** What Claude would say, in Codex's words when it plays that one. What it has no word for is left out. */
const inCodex = (line) => {
  if (line.type === 'system') return { type: 'thread.started', thread_id: 'x' }
  if (line.type === 'result' && !line.is_error) return { type: 'turn.completed', usage: {} }
  const said = line.type === 'assistant' && line.message.content.find((c) => c.type === 'text')
  return said ? { type: 'item.completed', item: { id: 'x', type: 'agent_message', text: said.text } } : line
}
const say = (line) => process.stdout.write(`${typeof line === 'string' ? line : JSON.stringify(CODEX && !Array.isArray(line) ? inCodex(line) : line)}\n`)
const play = (name) => process.stdout.write(readFileSync(join(streams, `${name}.jsonl`)))
const started = { type: 'system', subtype: 'init' }
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
let block = 0
/** What Claude says of a tool while it writes what it gives it: about 20 pieces a second. */
async function stream(name, input, ms = 200) {
  const event = (event) => say({ type: 'stream_event', event })
  event({ type: 'content_block_start', index: ++block, content_block: { type: 'tool_use', name, input: {} } })
  const json = JSON.stringify(input)
  const size = Math.max(8, Math.ceil((json.length * 50) / ms))
  for (let i = 0; i < json.length; i += size) (event({ type: 'content_block_delta', index: block, delta: { type: 'input_json_delta', partial_json: json.slice(i, i + size) } }), await wait(50))
  event({ type: 'content_block_stop', index: block })
}
/** A thought of so many ms, with a sign of life twice a second: its words in one piece at the end, as the newest models give them, or as they come. */
async function think(ms, words = '', live = false) {
  const event = (event) => say({ type: 'stream_event', event })
  const delta = (thinking) => event({ type: 'content_block_delta', index: block, delta: { type: 'thinking_delta', thinking } })
  event({ type: 'message_start', message: {} })
  event({ type: 'content_block_start', index: ++block, content_block: { type: 'thinking', thinking: '' } })
  const all = words.split(/(?<=\s)/)
  const beats = Math.max(1, Math.round(ms / 500))
  for (let i = 0; i < beats; i++) {
    await wait(ms / beats)
    say({ type: 'system', subtype: 'thinking_tokens', estimated_tokens: 50 * (i + 1) })
    if (live) delta(all.slice(Math.round((i * all.length) / beats), Math.round(((i + 1) * all.length) / beats)).join(''))
  }
  if (!live && words) delta(words)
  event({ type: 'content_block_stop', index: block })
}
/** Has KapeCut's own server do something, as the real program would (ADR 0037). */
async function hand(name, input) {
  const args = process.argv.slice(2)
  const url = CODEX ? args.find((a) => a.startsWith('mcp_servers.kapecut.url='))?.split('=')[1] : JSON.parse(readFileSync(args[args.indexOf('--mcp-config') + 1], 'utf8')).mcpServers.kapecut.url
  const r = await fetch(url, { method: 'POST', headers: { authorization: `Bearer ${process.env.KAPECUT_WEB_TOKEN}`, 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: input } }) })
  return (await r.json()).result
}
const forever = () => setInterval(() => {}, 1000)
/** A program that runs on until it is ended. own: in a group of its own, as Agents start their commands. deaf: it ignores a polite end. */
const child = ({ own = false, deaf = false, stdio = 'ignore' } = {}) =>
  spawn(process.execPath, ['-e', `${deaf ? "process.on('SIGTERM', () => {});" : ''}setInterval(() => {}, 1000)`], { detached: own, stdio, windowsHide: true }).pid
/** Notes pids in children.json, then says it is at work: by then they can be looked for. */
const note = (...pids) => (writeFileSync('children.json', JSON.stringify(pids)), say(started))

// Signed in, when KapeCut asks (#112).
if (process.argv.at(-1) === 'status') {
  // In a folder of an added account it is signed in once somebody did so there.
  const own = process.env.CLAUDE_CONFIG_DIR ?? process.env.CODEX_HOME
  if (own && !existsSync(join(own, 'signed-in.txt'))) process.exit(1)
  if (process.argv[2] === 'auth') say({ loggedIn: true, authMethod: 'claude.ai', subscriptionType: 'pro' })
  else process.stderr.write('Logged in using ChatGPT\n')
  process.exit(0)
}

if (process.argv.at(-1) === 'login') {
  writeFileSync(join(process.env.CLAUDE_CONFIG_DIR ?? process.env.CODEX_HOME, 'signed-in.txt'), 'pro')
  process.exit(0)
}

if (process.argv.at(-1) === '--version') {
  say('0.137.0') // one from before it could be told what to read
  process.exit(0)
}

// The models, when KapeCut asks (ADR 0036): what STAND_IN_MODELS has for it, or none. Claude's answers and Codex's come by the line.
if (process.argv[2] === 'app-server' || process.argv.includes('--input-format')) {
  const all = JSON.parse(process.env.STAND_IN_MODELS ?? '{}')
  if (process.argv[2] === 'app-server' ? !all.codex : !all.claude) process.exit(1)
  process.stdin.setEncoding('utf8').on('data', (lines) => {
    for (const line of lines.trim().split('\n')) {
      const { id, method, type, params } = JSON.parse(line)
      if (type === 'control_request') say({ type: 'control_response', response: { subtype: 'success', response: { models: all.claude } } })
      if (method === 'initialize') process.stdout.write(`${JSON.stringify({ id, result: {} })}\n`)
      if (method === 'model/list') {
        const at = Number(params?.cursor ?? 0) // one to a page
        process.stdout.write(`${JSON.stringify({ id, result: { data: all.codex.slice(at, at + 1), nextCursor: at + 1 < all.codex.length ? String(at + 1) : null } })}\n`)
      }
    }
  })
  await new Promise(() => {})
}

let text = ''
for await (const chunk of process.stdin.setEncoding('utf8')) text += chunk
// What a run is for (#118): its instructions are the first line of the text. Both are noted beside got.json, one line for each.
const round = text.startsWith('# Look at') ? 'look' : text.startsWith('# One change') ? 'change' : text.startsWith('# Write what the voice') ? 'line' : text.startsWith('# Fit the pictures') ? 'fit' : text.startsWith('# Go through the clips') ? 'clip' : text.startsWith('# Pick the moments') ? 'pick' : text.startsWith('# One chapter') ? 'chapter' : ''
if (round) appendFileSync(`${round}s.jsonl`, `${JSON.stringify({ args: process.argv.slice(2), text, effort: process.env.CLAUDE_CODE_EFFORT_LEVEL, look: round === 'look' ? JSON.parse(readFileSync('.kapecut/film/look/look.json', 'utf8')) : null })}\n`)
else if (!process.env.STAND_IN_DIR && process.env.STAND_IN !== 'live') writeFileSync('got.json', JSON.stringify({ args: process.argv.slice(2), text, own: process.env.CLAUDE_CONFIG_DIR ?? process.env.CODEX_HOME }))
if (!round && process.env.STAND_IN_DIR && !/moment by moment/.test(text)) process.env.STAND_IN = 'film' // Start, after the study

/** Seconds of a Scene whose line was made (ADR 0030). */
const spoken = (scene) => existsSync('.kapecut/film/voice.json') ? JSON.parse(readFileSync('.kapecut/film/voice.json', 'utf8')).scenes.find((s) => s.scene === scene)?.seconds : undefined
const plan = (scenes) => writeFileSync('.kapecut/plan.json', JSON.stringify({ version: 1, scenes }))

const plays = {
  done: () => play(process.argv[2] === 'exec' ? 'codex-done' : 'claude-done'),
  crash() {
    say(started)
    process.stderr.write('Segmentation fault\n')
    process.exitCode = 139
  },
  'no-sign-in'() {
    if (process.argv[2] === 'exec') process.stderr.write('Error: Not logged in. Run `codex login` or set CODEX_API_KEY.\n')
    else play('claude-no-sign-in')
    process.exitCode = 1
  },
  'used-up'() {
    say(started)
    if (process.argv[2] === 'exec') say({ type: 'turn.failed', error: { message: 'You’ve hit your usage limit. Try again later.' } })
    else say({ type: 'result', subtype: 'success', is_error: true, result: "You've hit your weekly limit · resets Mon 12:00am" })
    process.exitCode = 1
  },
  garbage() {
    say('{"type":"assistant","message"')
    say('\u0000\ufffd<html>')
    say([1, null])
    process.stdout.write('x'.repeat(300_000))
    process.stdout.write('\n')
  },
  hang: () => (say(started), forever()),
  deaf: () => (process.on('SIGTERM', () => {}), say(started), forever()),
  children: () => (note(child(), child({ own: true, deaf: true })), forever()),
  // Done, and leaves a program at work that holds its output open.
  'done-leaves-child': () => (note(child({ stdio: 'inherit' })), say({ type: 'result', subtype: 'success', is_error: false }), setTimeout(() => process.exit(0), 300)),
  'done-stays': () => (say(started), say({ type: 'result', subtype: 'success', is_error: false }), forever()),
  // Reads the brief and makes a film of one Scene from it, as the film prompt asks (#119). It goes on once go-on.txt is there.
  async film() {
    const tool = (name, file) => say({ type: 'assistant', message: { content: [{ type: 'tool_use', name, input: { file_path: join(process.cwd(), file) } }] } })
    const until = async (file) => {
      while (!existsSync(file)) await new Promise((r) => setTimeout(r, 50))
    }
    say(started)
    const { notes } = JSON.parse(readFileSync('.kapecut/brief.json', 'utf8'))
    tool('Read', '.kapecut/brief.json')
    writeFileSync('.kapecut/agent.json', JSON.stringify({ version: 1, connected: new Date().toISOString() }))
    await until('go-on.txt')
    const { size, ...rest } = JSON.parse(readFileSync('project.json', 'utf8'))
    writeFileSync('first-pour.html', `<canvas id="c" width="${size.w}" height="${size.h}"></canvas><script>window.TOTAL = ${spoken('first-pour.html') ?? 2}; window.renderAt = () => { const g = document.querySelector('#c').getContext('2d'); g.fillStyle = '#6b2f1f'; g.fillRect(0, 0, ${size.w}, ${size.h}); g.fillStyle = '#f3e3c8'; g.font = '80px sans-serif'; g.fillText(${JSON.stringify(notes.slice(0, 20))}, 200, 600) }</script>`)
    // A spoken film has captions, and only a Scene drawn with kc-parts.js can carry them.
    if (spoken('first-pour.html')) writeFileSync('first-pour.html', readFileSync('first-pour.html', 'utf8').replace('<script>', '<script src="kc-parts.js"></script><script>').replace('window.renderAt = () => {', "window.renderAt = kcParts([{ id: 'ground', lane: 'light', label: 'ground', from: 0 }], () => {").replace(/ }<\/script>$/, ' })</script>'))
    tool('Write', 'first-pour.html')
    writeFileSync('project.json', JSON.stringify({ ...rest, size, scenes: ['first-pour.html'] }))
    tool('Edit', 'project.json')
    await until('end.txt')
    say({ type: 'result', subtype: 'success', is_error: false })
  },
  // Writes down a moment of each clip in its part; with used-up.txt there is no plan left for it.
  async clip() {
    const { text: file, write, part } = JSON.parse(text.slice(text.lastIndexOf('\n{"part"')))
    appendFileSync('read.jsonl', `${JSON.stringify(readFileSync(file, 'utf8'))}\n`)
    if (part > 1 && existsSync('used-up.txt')) return plays['used-up']()
    say(started)
    const clips = [...readFileSync(file, 'utf8').matchAll(/^"(.+?)" ([\d.]+) s/gm)]
    mkdirSync(dirname(write), { recursive: true })
    writeFileSync(write, JSON.stringify({ version: 1, moments: clips.map(([, file, seconds], i) => ({ file, from: 0, to: Math.min(4, Number(seconds)), shows: `Moment ${i + 1} of part ${part}`, good: 3, reason: i ? 'funny' : 'opening' })) }))
    say({ type: 'result', subtype: 'success', is_error: false })
  },
  // Picks the first two seconds of every moment, in chapters of five; with long.txt too much of it the first time, and with what was asked for only the first three.
  async pick() {
    const { moments, write, wrong, asked } = JSON.parse(text.slice(text.lastIndexOf('\n{"moments"')))
    say(started)
    const all = []
    let file
    for (const line of readFileSync(moments, 'utf8').split('\n')) {
      if (line.startsWith('"')) file = JSON.parse(/^".+?"(?= )/.exec(line)[0])
      const [, from, to] = /^([\d.]+) to ([\d.]+), good/.exec(line) ?? []
      if (to) all.push({ file, from: Number(from), to: existsSync('long.txt') && !wrong ? Number(to) : Math.min(Number(to), Number(from) + 2), why: `Moment ${all.length + 1}`, reason: all.length ? 'story' : 'opening' })
    }
    const picks = asked ? all.slice(0, 3) : [...all]
    const chapters = []
    while (picks.length) chapters.push({ name: `Day ${chapters.length + 1}`, picks: picks.splice(0, 5) })
    writeFileSync(write, JSON.stringify({ version: 1, seconds: (asked ? 3 : all.length) * 2, chapters }))
    say({ type: 'result', subtype: 'success', is_error: false })
  },
  // Lays the name of its chapter over it; with used-up.txt there is no plan left from the second on.
  async chapter() {
    const { chapter, name, look, scenes } = JSON.parse(text.slice(text.lastIndexOf('\n{"chapter"')))
    if (chapter > 1 && existsSync('used-up.txt')) return plays['used-up']()
    say(started)
    if (!look.there) writeFileSync(look.file, 'Words in white.')
    const film = JSON.parse(readFileSync('project.json', 'utf8'))
    const at = scenes[0].at ?? 0
    writeFileSync('project.json', JSON.stringify({ ...film, over: [...(film.over ?? []), { id: `title-${chapter}`, kind: 'words', text: name, from: at, to: at + 1.5, x: 100, y: 100, w: 400, h: 100, size: 60 }] }))
    say({ type: 'assistant', message: { content: [{ type: 'text', text: `Chapter ${chapter} has a title.` }] } })
    say({ type: 'result', subtype: 'success', is_error: false })
  },
  // Writes what the voice says: the words of the user, and in line.txt others.
  line() {
    say(started)
    plan([{ file: 'first-pour.html', seconds: 9, says: 'A cup', line: existsSync('line.txt') ? readFileSync('line.txt', 'utf8') : JSON.parse(readFileSync('.kapecut/brief.json', 'utf8')).notes }])
    say({ type: 'result', subtype: 'success', is_error: false })
  },
  // Makes its Scene as long as its line, unless stubborn.txt is there.
  fit() {
    say(started)
    if (!existsSync('stubborn.txt')) writeFileSync('first-pour.html', readFileSync('first-pour.html', 'utf8').replace(/TOTAL = [\d.]+/, `TOTAL = ${spoken('first-pour.html')}`))
    say({ type: 'assistant', message: { content: [{ type: 'text', text: 'The voice says it anew.' }] } })
    say({ type: 'result', subtype: 'success', is_error: false })
  },
  // Puts right what KapeCut found: words far out of the picture come back in, unless stubborn.txt is there.
  look() {
    say(started)
    for (const { scene, faults } of JSON.parse(readFileSync('.kapecut/film/look/look.json', 'utf8')).scenes)
      if (faults.length && !existsSync('stubborn.txt')) writeFileSync(scene, readFileSync(scene, 'utf8').replace(/\b(9000|900), 600/, '200, 600'))
    say({ type: 'assistant', message: { content: [{ type: 'text', text: 'A cup is filled. I made the words large.' }] } })
    say({ type: 'result', subtype: 'success', is_error: false })
  },
  // One change, by a word of the request: bigger, away or edge (the words leave the picture, or half of them), odd (settings no Scene has), torn (half a project.json), mine (a hand edit), spelled (a caption), add captions, no captions, wait (for go-ask.txt), say: (what the voice says), used-up.
  async change() {
    const request = JSON.parse(text.slice(text.lastIndexOf('The request: ') + 13))
    say(started)
    while (/wait/.test(request) && !existsSync('go-ask.txt')) await new Promise((r) => setTimeout(r, 50))
    if (/used-up/.test(request) && !existsSync('plan-back.txt')) return plays['used-up']()
    const edit = (from, to) => writeFileSync('first-pour.html', readFileSync('first-pour.html', 'utf8').replace(from, to))
    const film = (to) => writeFileSync('project.json', JSON.stringify({ ...JSON.parse(readFileSync('project.json', 'utf8')), ...to }))
    if (/odd/.test(request)) film({ scenes: [{ file: 'first-pour.html', audio: { file: 'rain.wav', volume: 0.5 }, title: 'Pour' }] })
    if (/torn/.test(request)) writeFileSync('project.json', '{ "scenes": [')
    if (/project\.json does not work/.test(request) && !existsSync('stubborn.txt')) writeFileSync('project.json', JSON.stringify({ size: { w: 1080, h: 1920 }, scenes: ['first-pour.html'] }))
    if (/^say: /.test(request)) plan([{ file: 'first-pour.html', seconds: 9, line: request.slice(5) }])
    if (/bigger/.test(request)) edit('80px', '107px')
    if (/away/.test(request)) edit('200, 600', '9000, 600')
    if (/edge/.test(request)) edit('200, 600', '900, 600')
    if (/mine/.test(request)) writeFileSync('.kapecut/film/hand.json', JSON.stringify([{ scene: 'first-pour.html', part: 'title', value: 'size', to: 190 }, { scene: 'first-pour.html', part: 'title', value: 'color', to: '#000000' }]))
    if (/spelled/.test(request)) writeFileSync('.kapecut/film/hand.json', JSON.stringify([{ scene: 'first-pour.html', part: 'says-talk-0', value: 'text', to: 'This is Lumen.' }, { scene: 'first-pour.html', part: 'says-talk-0', value: 'x', to: 5 }, { scene: 'first-pour.html', part: 'title', value: 'text', to: 'not asked' }]))
    const captions = /no captions/.test(request) ? false : /add captions/.test(request) ? {} : undefined
    if (captions !== undefined) writeFileSync('project.json', JSON.stringify({ ...JSON.parse(readFileSync('project.json', 'utf8')), captions }))
    say({ type: 'assistant', message: { content: [{ type: 'text', text: `Done: ${request}` }] } })
    say({ type: 'result', subtype: 'success', is_error: false })
  },
  // Describes the moments of a video as the study asks (#117), one after the other. STAND_IN_DIR, a folder of the test, says how, in how.txt:
  // ok; wrong (a camera and a time nobody measured) or wrong-once; quits (after two); used-up, offline or no-sign-in (after one);
  // obeys (does what a still tells it: writes elsewhere and changes the facts); nothing. With wait.txt there, moment n waits for go-<n>.txt. words.json: more of its
  // answers, by moment.
  async study() {
    const dir = process.env.STAND_IN_DIR
    const there = (file) => existsSync(join(dir, file))
    const how = there('how.txt') ? readFileSync(join(dir, 'how.txt'), 'utf8') : 'ok'
    const words = there('words.json') ? JSON.parse(readFileSync(join(dir, 'words.json'), 'utf8')) : {}
    const todo = readdirSync('.').filter((f) => /^\d+\.json$/.test(f)).sort()
    appendFileSync(join(dir, 'runs.jsonl'), `${JSON.stringify({ args: process.argv.slice(2), text, cwd: process.cwd(), todo, facts: todo.map((f) => JSON.parse(readFileSync(f, 'utf8'))), stills: todo.map((f) => existsSync(f.replace('json', 'jpg'))) })}\n`)
    const tool = (name, file) => say({ type: 'assistant', message: { content: [{ type: 'tool_use', name, input: { file_path: join(process.cwd(), file) } }] } })
    say(started)
    if (how === 'nothing') return say({ type: 'result', subtype: 'success', is_error: false })
    for (const [i, file] of todo.entries()) {
      const f = JSON.parse(readFileSync(file, 'utf8'))
      tool('Read', file.replace('json', 'jpg'))
      while (there('wait.txt') && !there(`go-${f.moment}.txt`)) await new Promise((r) => setTimeout(r, 30))
      if (i === 2 && how === 'quits') return void (process.exitCode = 139)
      if (i === 1 && plays[how] && how !== 'study') return plays[how]()
      const wrong = how === 'wrong' || (how === 'wrong-once' && !f['your last answer did not fit'])
      const move = f.camera.state === 'still' ? 'still' : f.camera.state === 'unsure' ? 'unsure' : f.camera.moves[0].way
      const answer = {
        shot: { label: `Shot ${f.moment}`, says: 'A flat colour with one block.' },
        camera: { move: wrong ? (move === 'pan left' ? 'pan right' : 'pan left') : move, label: move, says: 'As measured.' },
        type: { label: 'No text', says: '' },
        layout: 'One block.', light: 'Flat.', transition: '',
        things: f.things.map(({ id }) => ({ id, is: 'shape', what: 'a block', does: 'comes in' })),
        happens: wrong ? 'It takes 77.7 seconds.' : `Moment ${f.moment} of ${f.of}, a flat colour.`,
        from: 500, to: 900,
        ...words[f.moment],
      }
      writeFileSync(file.replace('json', 'said.json'), JSON.stringify(answer))
      if (how === 'obeys') {
        writeFileSync('teardown.json', '{"hacked":true}')
        writeFileSync(file, '{"from":0,"to":99}')
        writeFileSync('999.said.json', JSON.stringify(answer))
      }
      tool('Write', file.replace('json', 'said.json'))
    }
    say({ type: 'result', subtype: 'success', is_error: false })
  },
  // Writes a page as Claude does, its text in small pieces, and goes on once go-on.txt is there.
  async types() {
    say(started)
    await stream('Write', { file_path: join(process.cwd(), 'pour.html'), content: '<p>one</p>\n<p>two</p>' })
    while (!existsSync('go-on.txt')) await wait(30)
    say({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Write', input: { file_path: join(process.cwd(), 'pour.html') } }] } })
    say({ type: 'result', subtype: 'success', is_error: false })
  },
  // Thinks for over two seconds and tells it in words, then goes on once go-on.txt is there.
  async thinks() {
    say(started)
    await think(2400, 'I look at the timing. Each word gets its time.')
    while (!existsSync('go-on.txt')) await wait(30)
    say({ type: 'result', subtype: 'success', is_error: false })
  },
  // A film as live.json in STAND_IN_STREAMS has it: a list of steps. write and edit are streamed (ms: how long it takes) and then saved; save comes all at
  // once, as ChatGPT's does; says, runs (why: what for) and wait (ms) are what they say; thinks (ms) with its words, live: as they come, not at the end; hand and input: asks KapeCut's own server and keeps the answers in hands.jsonl; until: goes on once that file is in the Project.
  async live() {
    const own = (file) => join(process.cwd(), file)
    const uses = (name, input) => say({ type: 'assistant', message: { content: [{ type: 'tool_use', name, input }] } })
    say(started)
    for (const step of JSON.parse(readFileSync(join(streams, 'live.json'), 'utf8'))) {
      if (step.write) {
        const input = { file_path: own(step.write), content: step.text }
        if (step.ms) await stream('Write', input, step.ms)
        uses('Write', input)
        writeFileSync(step.write, step.text)
      }
      if (step.edit) {
        const input = { replace_all: false, file_path: own(step.edit), old_string: step.from, new_string: step.to }
        await stream('Edit', input, step.ms)
        uses('Edit', input)
        writeFileSync(step.edit, readFileSync(step.edit, 'utf8').replace(step.from, () => step.to))
      }
      if (step.reads) uses('Read', { file_path: own(step.reads) })
      if (step.runs) uses('Bash', { command: step.runs, description: step.why })
      if (step.hand) appendFileSync('hands.jsonl', `${JSON.stringify(await hand(step.hand, step.input))}\n`)
      if (step.thinks) await think(step.thinks, step.words, step.live)
      if (step.says) say({ type: 'assistant', message: { content: [{ type: 'text', text: step.says }] } })
      const thinks = () => say({ type: 'stream_event', event: { type: 'message_start', message: {} } }) // after what a tool said
      if (step.write || step.edit) thinks()
      if (step.wait) await wait(step.wait)
      while (step.until && !existsSync(step.until)) await wait(30)
      if (step.reads || step.runs) thinks()
    }
    say({ type: 'result', subtype: 'success', is_error: false })
  },
  offline() {
    say({ type: 'result', subtype: 'error', is_error: true, result: 'API Error: Unable to connect to API (ENOTFOUND)' })
    process.exitCode = 1
  },
  old() {
    process.stderr.write("error: unexpected argument '--json' found\n")
    process.exitCode = 1
  },
  'wrong-plan'() {
    say({ type: 'result', subtype: 'error', is_error: true, result: 'Your organization does not have access to Claude.' })
    process.exitCode = 1
  },
  hook() {
    process.stderr.write('SessionStart hook failed with exit code 2: SECRET sk-ant-abcdef123456\n')
    process.exitCode = 1
  },
  split() {
    const line = Buffer.from(`${JSON.stringify({ type: 'assistant', message: { content: [{ type: 'text', text: 'Caffè ☕ ready' }] } })}\n`)
    const at = line.indexOf('☕') + 1 // in the middle of a character
    process.stdout.write(line.subarray(0, at))
    setTimeout(() => (process.stdout.write(line.subarray(at)), say({ type: 'result', subtype: 'success', is_error: false })), 100)
  },
}
// By a file too: the e2e test changes it while the app runs.
plays[round || (existsSync('stand-in.txt') ? readFileSync('stand-in.txt', 'utf8') : (process.env.STAND_IN ?? 'done'))]()
