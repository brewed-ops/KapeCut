#!/usr/bin/env node
// Says whether a Style an Agent wrote has the shape of a Template: node check-style.mjs <style folder>
// The rules are KapeCut's own (read-template.mjs), so what passes here is what KapeCut takes. It looks at the card and the
// files, not at the Scenes: check-scenes.mjs does those. Exits 0 when whole, 1 when not, 2 on a usage error.
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { MADE, readTemplate } from './read-template.mjs'

const [folder] = process.argv.slice(2)
const dir = resolve(folder ?? '')
if (!folder || !statSync(dir, { throwIfNoEntry: false })?.isDirectory()) {
  console.error(folder ? `${dir} is not a folder` : 'Usage: node check-style.mjs <style folder>')
  process.exit(2)
}

const files = {}
const walk = (at) => {
  for (const d of readdirSync(join(dir, at), { withFileTypes: true })) {
    if (d.name.startsWith('.')) continue
    if (d.isDirectory()) walk(`${at}${d.name}/`)
    else if (d.isFile()) files[at + d.name] = statSync(join(dir, at + d.name)).size
  }
}
walk('')

const problems = []
const json = (file) => {
  try {
    return JSON.parse(readFileSync(join(dir, file), 'utf8'))
  } catch (e) {
    problems.push(e.code === 'ENOENT' ? `${file} is missing` : `${file} is not valid JSON (${e.message})`)
  }
}
const card = json('template.json')
if (card !== undefined) problems.push(...readTemplate(card, { ...files, ...Object.fromEntries(MADE.map((f) => [f, 1])) }).problems)
const scenes = json('project.json')?.scenes
if (Array.isArray(scenes) && scenes.length) for (const s of scenes) Object.hasOwn(files, s) || problems.push(`project.json names ${s}, which is not there`)
else if (Object.hasOwn(files, 'project.json')) problems.push('project.json must list the examples in scenes')

for (const p of new Set(problems)) console.log(`FAIL ${p}`)
if (!problems.length) console.log(`PASS ${dir}`)
process.exitCode = problems.length ? 1 : 0
