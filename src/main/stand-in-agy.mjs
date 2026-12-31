#!/usr/bin/env node
// A stand-in for Google's program in the tests: signed in, new enough, and no account is ever used. stand-in-agy.txt in the Project says how it ends: used-up, else done, with a film of one Scene.
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createInterface } from 'node:readline'

const last = process.argv.at(-1)
const say = (line) => process.stdout.write(`${JSON.stringify(line)}\n`)
if (last === '--status') process.exit(0)
if (last === '--version') (process.stdout.write('1.6.6\n'), process.exit(0))
if (last === 'models') process.exit(1)
for await (const line of createInterface({ input: process.stdin })) {
  const project = /^You work on the files of one folder: (.*)$/m.exec(JSON.parse(line).message.content)[1]
  const at = (file) => join(project, file)
  appendFileSync(at('started.txt'), 'agy\n')
  say({ event: 'init' })
  if (existsSync(at('stand-in-agy.txt')) && readFileSync(at('stand-in-agy.txt'), 'utf8') === 'used-up') say({ event: 'result', result: { status: 'ERROR', error: 'Quota limit reached' } })
  else {
    if (!existsSync(at('first-pour.html'))) {
      writeFileSync(at('first-pour.html'), '<canvas id="c"></canvas>')
      writeFileSync(at('project.json'), JSON.stringify({ ...JSON.parse(readFileSync(at('project.json'), 'utf8')), scenes: ['first-pour.html'] }))
    }
    say({ event: 'result', result: { status: 'SUCCESS', response: 'Done' } })
  }
  break
}
