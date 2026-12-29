#!/usr/bin/env node
// Changes one value the user set by hand, when they asked for it (ADR 0015):
//   node change-hand-edit.mjs <project folder> <Scene file> <Part id> <value name> <new value>
//   node change-hand-edit.mjs <project folder> <Scene file> <Part id> <value name> --take-out
// Only a value that is in edits.json, checked by the rules a Scene reads it with. All else in the file stays, and it is
// written whole: a temp file, then a rename. KapeCut takes it as a save from outside, which the user can undo.
// shortcut: an edit KapeCut saves between this read and the rename is overwritten (a few ms), as in mark-done.mjs.
import { readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import './kc-parts.js'

const { VALUES, readEdits } = globalThis.kcParts
const fail = (message, code = 1) => {
  console.error(message)
  process.exit(code)
}

const [dir, scene, id, name, given, ...rest] = process.argv.slice(2)
if (given === undefined || rest.length) fail('Usage: node change-hand-edit.mjs <project folder> <Scene file> <Part id> <value name> <new value, or --take-out>', 2)

const file = join(dir, 'edits.json')
let text
try {
  text = readFileSync(file, 'utf8')
} catch (e) {
  fail(`Cannot read ${file}: ${e.message}; nothing written`)
}
const { problems } = readEdits(text)
if (!text || problems.length) fail(`${problems[0] ?? 'edits.json is empty'}; nothing written`)
const edits = JSON.parse(text)

const has = (o, key) => typeof o === 'object' && o !== null && Object.hasOwn(o, key)
const at = scene.split('/').filter((p) => p && p !== '.').join('/') // as KapeCut names it
const parts = has(edits.scenes, at) && edits.scenes[at]
const part = has(parts, id) && parts[id]
if (!has(part, name)) fail(`The user did not set ${name} of "${id}" in ${at} by hand: change it in the Scene. Nothing written`)
const was = JSON.stringify(part[name])

if (given === '--take-out') {
  delete part[name]
  if (!Object.keys(part).length) delete parts[id]
  if (!Object.keys(parts).length) delete edits.scenes[at]
} else {
  const [test, needs] = VALUES.get(name) ?? []
  if (!test) fail(`"${name}" is no value this KapeCut knows; nothing written`)
  let value = given // words as they are; a number, or whatever else is no text, as JSON
  if (!test(value)) {
    try {
      value = JSON.parse(given)
    } catch {}
  }
  if (!test(value)) fail(`${name} must be ${needs}; nothing written`)
  part[name] = value
  if (typeof part.from === 'number' && typeof part.to === 'number' && part.from >= part.to) fail('A Part must end after it starts; nothing written')
}

const tmp = `${file}.${process.pid}.tmp`
try {
  writeFileSync(tmp, JSON.stringify(edits, null, 2) + '\n')
  // Same retry as in mark-done.mjs: Windows refuses the rename while KapeCut has the file open.
  for (let i = 0; ; i++) {
    try {
      renameSync(tmp, file)
      break
    } catch (e) {
      if (i >= 40 || !['EPERM', 'EBUSY', 'EACCES'].includes(e.code)) throw e
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25)
    }
  }
} catch (e) {
  rmSync(tmp, { force: true })
  fail(`Cannot write ${file}: ${e.message}; nothing written`)
}
console.log(`${id} in ${at}: ${name} is ${given === '--take-out' ? "the Scene's own again" : `${JSON.stringify(part[name])} now`}, was ${was}`)
