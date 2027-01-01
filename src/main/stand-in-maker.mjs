#!/usr/bin/env node
// A stand-in for the sign-in side of Claude Code, Codex and Google's program in the tests (#112): no account, no network, no browser. The folder
// STAND_IN_HOME holds its state: signed-in.txt (the plan) once signed in, and how-login.txt says how its sign-in goes.
import { spawn } from 'node:child_process'
import { appendFileSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { createInterface } from 'node:readline'

const home = process.env.STAND_IN_HOME
const [agent, ...args] = process.argv.slice(2)
const read = (file) => (existsSync(file) ? readFileSync(file, 'utf8').trim() : '')
// file: Google's keeps the sign-in in the home it was started with, as the system has no place for it (#149).
const inHome = agent === 'agy' && read(join(home, 'how-login.txt')) === 'file' && (process.env.USERPROFILE || process.env.HOME)
const own = inHome || process.env[agent === 'claude' ? 'CLAUDE_CONFIG_DIR' : 'CODEX_HOME'] || home // another account has a folder of its own
const signed = join(own, `${agent}-signed-in.txt`)
const mail = join(own, `${agent}-email.txt`)
if (args.at(-1) === '--version') {
  console.log(agent === 'codex' ? `codex-cli ${read(join(home, 'codex-version.txt')) || '0.178.0'}` : '2.1.358 (Claude Code)')
  process.exit(0)
}
appendFileSync(join(home, 'calls.txt'), `${[basename(agent), ...args].join(' ')}\n`)

if (args[0] === 'app-server') {
  // Codex's: a line of JSON for each message, and it stays until it is ended. An old one does not know it.
  if (read(join(home, 'codex-version.txt')) === '0.10.0') process.exit(2)
  createInterface({ input: process.stdin }).on('line', (line) => {
    const { id, method } = JSON.parse(line)
    if (method === 'initialize') console.log(JSON.stringify({ id, result: {} }))
    if (method === 'account/read') console.log(JSON.stringify({ id, result: { account: read(signed) ? { type: 'chatgpt', email: read(mail) || 'someone@example.com', planType: read(signed) } : null, requiresOpenaiAuth: true } }))
  })
  await new Promise(() => {})
}
if (/^(--)?status$/.test(args.at(-1))) {
  const plan = read(signed)
  if (agent === 'claude') console.log(JSON.stringify(plan ? { loggedIn: true, authMethod: 'claude.ai', email: read(mail) || 'someone@example.com', subscriptionType: plan === 'none' ? null : plan } : { loggedIn: false, authMethod: 'none' }))
  else console.error(plan ? 'Logged in using ChatGPT' : 'Not logged in')
  process.exit(plan ? 0 : 1)
}
if (args.at(-1) === 'logout') {
  rmSync(signed, { force: true })
  process.exit(0)
}
if (args[0] === '-p') process.exit(1) // asked which models it has (ADR 0036): it does not say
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
  if (plan) (writeFileSync(mail, read(join(home, 'page-email.txt'))), writeFileSync(signed, plan), process.exit(0))
}, 50)
