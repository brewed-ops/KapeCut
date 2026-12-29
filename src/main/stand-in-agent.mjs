#!/usr/bin/env node
// A stand-in for Claude Code and Codex in the tests: plays what STAND_IN says, and no account is ever used. It notes the
// arguments and the standard input it got in got.json, in the folder it was started in.
import { spawn } from 'node:child_process'
import { appendFileSync, existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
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
const forever = () => setInterval(() => {}, 1000)
/** A program that runs on until it is ended. own: in a group of its own, as Agents start their commands. deaf: it ignores a polite end. */
const child = ({ own = false, deaf = false, stdio = 'ignore' } = {}) =>
  spawn(process.execPath, ['-e', `${deaf ? "process.on('SIGTERM', () => {});" : ''}setInterval(() => {}, 1000)`], { detached: own, stdio, windowsHide: true }).pid
/** Notes pids in children.json, then says it is at work: by then they can be looked for. */
const note = (...pids) => (writeFileSync('children.json', JSON.stringify(pids)), say(started))

// Signed in, when KapeCut asks (#112).
if (process.argv.at(-1) === 'status') {
  if (process.argv[2] === 'auth') say({ loggedIn: true, authMethod: 'claude.ai', subscriptionType: 'pro' })
  else process.stderr.write('Logged in using ChatGPT\n')
  process.exit(0)
}

if (process.argv.at(-1) === '--version') process.exit(0) // it says nothing, and does not wait for a job

let text = ''
for await (const chunk of process.stdin.setEncoding('utf8')) text += chunk
// What a run is for (#118): its instructions are the first line of the text. Both are noted beside got.json, one line for each.
const round = text.startsWith('# Look at') ? 'look' : text.startsWith('# One change') ? 'change' : ''
if (round) appendFileSync(`${round}s.jsonl`, `${JSON.stringify({ args: process.argv.slice(2), text, effort: process.env.CLAUDE_CODE_EFFORT_LEVEL, look: round === 'look' ? JSON.parse(readFileSync('.kapecut/film/look/look.json', 'utf8')) : null })}\n`)
else if (!process.env.STAND_IN_DIR) writeFileSync('got.json', JSON.stringify({ args: process.argv.slice(2), text }))
if (!round && process.env.STAND_IN_DIR && !/moment by moment/.test(text)) process.env.STAND_IN = 'film' // Start, after the study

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
    writeFileSync('first-pour.html', `<canvas id="c" width="${size.w}" height="${size.h}"></canvas><script>window.TOTAL = 2; window.renderAt = () => { const g = document.querySelector('#c').getContext('2d'); g.fillStyle = '#6b2f1f'; g.fillRect(0, 0, ${size.w}, ${size.h}); g.fillStyle = '#f3e3c8'; g.font = '80px sans-serif'; g.fillText(${JSON.stringify(notes.slice(0, 20))}, 200, 600) }</script>`)
    tool('Write', 'first-pour.html')
    writeFileSync('project.json', JSON.stringify({ ...rest, size, scenes: ['first-pour.html'] }))
    tool('Edit', 'project.json')
    await until('end.txt')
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
  // One change, by a word of the request: bigger, away or edge (the words leave the picture, or half of them), mine (a hand edit), spelled (a caption), add captions, no captions, wait (for go-ask.txt), used-up.
  async change() {
    const request = JSON.parse(text.slice(text.lastIndexOf('The request: ') + 13))
    say(started)
    while (/wait/.test(request) && !existsSync('go-ask.txt')) await new Promise((r) => setTimeout(r, 50))
    if (/used-up/.test(request) && !existsSync('plan-back.txt')) return plays['used-up']()
    const edit = (from, to) => writeFileSync('first-pour.html', readFileSync('first-pour.html', 'utf8').replace(from, to))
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
