import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { agyLives, itsEnv } from './agents'
import { connectAgent, stateOf, type Progress } from './connect'
import { standInComputer } from './stand-in-connect'

// Google's sign-in as it goes on Windows (#149, ADR 0028), on every system: the program is a stand-in.
vi.mock('./terminal', async (real) => ({ ...(await real<typeof import('./terminal')>()), HOST: 'win' }))
vi.setConfig({ testTimeout: 60_000 })

let root: string
let pc: ReturnType<typeof standInComputer>
let env: Record<string, string | undefined>
beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'kapecut-connect-')))
  pc = standInComputer(root)
  agyLives(join(root, 'google'))
  env = { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^path$/i.test(k))), HOME: pc.home, USERPROFILE: pc.home, STAND_IN_HOME: pc.home, PATH: [pc.bin, process.env.PATH].join(delimiter) }
  pc.has('agy')
  pc.set('page-done', 'yes') // the user signs in on the page each time
})
afterEach(() => rmSync(root, { recursive: true, force: true, maxRetries: 10 }))
const connect = (on: (p: Progress) => void = () => {}) => connectAgent({ agent: 'agy', again: false, online: () => true, refresh: async () => {}, on, env }).ended

test('kept in the store of Windows, one sign-in is enough, in the user’s own browser', async () => {
  expect(await connect()).toBe('ready')
  expect(itsEnv('agy', env)).not.toHaveProperty('AGY_CLI_FORCE_FILE_TOKEN_STORAGE')
})

test('kept in a file in the user’s home, KapeCut says it cannot use it, and the next sign-in is kept in its own home', async () => {
  pc.set('how-login', 'file')
  expect(await connect()).toBe('not-kept') // the user did finish
  expect(await connect()).toBe('ready')
  agyLives(join(root, 'google')) // KapeCut was opened again
  expect(itsEnv('agy', env)).toMatchObject({ HOME: join(root, 'google'), AGY_CLI_FORCE_FILE_TOKEN_STORAGE: '1' })
  expect(await stateOf('agy', env)).toBe('ready')
  expect(existsSync(join(pc.home, '.gemini'))).toBe(false)
  expect(readFileSync(join(pc.home, 'agy-signed-in.txt'), 'utf8')).toBe('yes') // what is in the user's home stays as it is
})

test('a sign-in that did not go through is still one that was not finished', async () => {
  pc.set('how-login', 'refused')
  expect(await connect()).toBe('sign-in')
  expect(itsEnv('agy', env)).not.toHaveProperty('AGY_CLI_FORCE_FILE_TOKEN_STORAGE')
})
