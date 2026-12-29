#!/usr/bin/env node
// A stand-in for Claude Code and Codex in the tests: plays what STAND_IN says, and no account is ever used. It notes the
// arguments and the standard input it got in got.json, in the folder it was started in.
import { spawn } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const streams = process.env.STAND_IN_STREAMS ?? join(dirname(fileURLToPath(import.meta.url)), 'agent-streams')
const say = (line) => process.stdout.write(`${typeof line === 'string' ? line : JSON.stringify(line)}\n`)
const play = (name) => process.stdout.write(readFileSync(join(streams, `${name}.jsonl`)))
const started = { type: 'system', subtype: 'init' }
const forever = () => setInterval(() => {}, 1000)
/** A program that runs on until it is ended. own: in a group of its own, as Agents start their commands. deaf: it ignores a polite end. */
const child = ({ own = false, deaf = false, stdio = 'ignore' } = {}) =>
  spawn(process.execPath, ['-e', `${deaf ? "process.on('SIGTERM', () => {});" : ''}setInterval(() => {}, 1000)`], { detached: own, stdio, windowsHide: true }).pid
/** Notes pids in children.json, then says it is at work: by then they can be looked for. */
const note = (...pids) => (writeFileSync('children.json', JSON.stringify(pids)), say(started))

let text = ''
for await (const chunk of process.stdin.setEncoding('utf8')) text += chunk
writeFileSync('got.json', JSON.stringify({ args: process.argv.slice(2), text }))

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
plays[existsSync('stand-in.txt') ? readFileSync('stand-in.txt', 'utf8') : (process.env.STAND_IN ?? 'done')]()
