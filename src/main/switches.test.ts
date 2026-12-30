import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, expect, it, vi } from 'vitest'

const { app } = vi.hoisted(() => ({ app: { isPackaged: false } }))
vi.mock('electron', () => ({ app }))
afterEach(() => (vi.unstubAllEnvs(), vi.resetModules()))
const all = { KAPECUT_HIDDEN: '1', KAPECUT_PROJECT: '/a', KAPECUT_TRUST: '1', KAPECUT_TEMPLATES: '/b', KAPECUT_GUIDE_SEEN: '1', ELECTRON_RENDERER_URL: 'http://localhost:5173' }
const read = async (isPackaged: boolean) => {
  app.isPackaged = isPackaged
  for (const [name, value] of Object.entries(all)) vi.stubEnv(name, value)
  return (await import('./switches')).switches
}

it('the installed app reads no switch of the tests but the one that hides its window', async () => {
  expect(await read(true)).toEqual({ KAPECUT_HIDDEN: '1' })
})

it('any other build reads them all', async () => expect(await read(false)).toMatchObject(all))

it('nothing in main reads one past it', () => {
  const main = fileURLToPath(new URL('.', import.meta.url))
  const files = readdirSync(main, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts') && f !== 'switches.ts')
  expect(files).toContain('index.ts')
  expect(files.filter((f) => /env\.(KAPECUT_|ELECTRON_RENDERER_URL)/.test(readFileSync(join(main, f), 'utf8')))).toEqual([])
})
