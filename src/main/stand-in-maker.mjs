#!/usr/bin/env node
// A stand-in for the sign-in side of Claude Code, Codex and Google's program in the tests (#112): no account, no network, no browser. The folder
// STAND_IN_HOME holds its state: signed-in.txt (the plan) once signed in, and how-login.txt says how its sign-in goes.
import { spawn } from 'node:child_process'
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'

const home = process.env.STAND_IN_HOME
const [agent, ...args] = process.argv.slice(2)
const signed = join(home, `${agent}-signed-in.txt`)
const read = (file) => (existsSync(file) ? readFileSync(file, 'utf8').trim() : '')
if (args.at(-1) === '--version') {
  console.log(agent === 'codex' ? `codex-cli ${read(join(home, 'codex-version.txt')) || '0.178.0'}` : '2.1.358 (Claude Code)')
  process.exit(0)
}
appendFileSync(join(home, 'calls.txt'), `${[basename(agent), ...args].join(' ')}\n`)

if (/^(--)?status$/.test(args.at(-1))) {
  const plan = read(signed)
  if (agent === 'claude') console.log(JSON.stringify(plan ? { loggedIn: true, authMethod: 'claude.ai', email: 'someone@example.com', subscriptionType: plan === 'none' ? null : plan } : { loggedIn: false, authMethod: 'none' }))
  else console.error(plan ? 'Logged in using ChatGPT' : 'Not logged in')
  process.exit(plan ? 0 : 1)
}
const how = read(join(home, 'how-login.txt')) || 'wait'
if (how === 'offline') {
  console.error('Error logging in: error sending request for url')
  process.exit(1)
}
if (how === 'refused') process.exit(1)
if (how === 'browser') {
  // One it started that must live on when the sign-in is ended, as the user's browser does. detached: on Windows a child of node goes with it.
  const [file, args] = process.platform === 'win32' ? [join(process.env.SystemRoot, 'System32', 'ping.exe'), ['-n', '60', '127.0.0.1']] : ['/bin/sleep', ['60']]
  const browser = spawn(file, args, { stdio: 'ignore', windowsHide: true, detached: true })
  writeFileSync(join(home, 'pids.json'), JSON.stringify({ own: process.pid, browser: browser.pid }))
}
console.log('If your browser did not open, navigate to this URL to authenticate: https://example.com/secret-looking-part')
// The page in the browser: done when the test writes page-done.txt, with the plan in it.
setInterval(() => {
  const plan = read(join(home, 'page-done.txt'))
  if (plan) (writeFileSync(signed, plan), process.exit(0))
}, 50)
