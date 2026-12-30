import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test } from 'vitest'

// A launch only gets past the Setup window with the env scripts/ready-env.mjs sets up; one that drops it waits there and times out with
// no clear error (#96). These two have it right, so everything else goes through them.
const root = fileURLToPath(new URL('../../', import.meta.url))

test('only the two launchers start Electron', () => {
  const files = ['src/e2e', 'scripts'].flatMap((dir) => readdirSync(join(root, dir), { recursive: true, encoding: 'utf8' }).filter((f) => /\.[cm]?[jt]s$/.test(f) && f !== 'launch-env.test.ts').map((f) => `${dir}/${f.replaceAll('\\', '/')}`))
  expect(files.filter((f) => /\b_electron\b/.test(readFileSync(join(root, f), 'utf8'))).sort()).toEqual(['scripts/launch.mjs', 'src/e2e/launch.ts'])
})
