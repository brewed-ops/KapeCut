import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from 'vitest'

test('no session is in memory only: its settings would be written over the app\'s own', () => {
  const files = readdirSync('src/main', { recursive: true, encoding: 'utf8' }).filter((f) => /(?<!\.test)\.ts$/.test(f))
  const made = files.flatMap((f) => [...readFileSync(join('src/main', f), 'utf8').matchAll(/fromPartition\((.{9})/g)].map((m) => m[1]))
  expect(made).toEqual(['`persist:'])
})
