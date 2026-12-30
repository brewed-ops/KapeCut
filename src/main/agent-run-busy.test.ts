import { chmodSync, copyFileSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test, vi } from 'vitest'

// ps gives no answer in time, as on a computer busy with an Export (seen at a load of 300).
vi.mock('node:child_process', async (real) => ({ ...(await real<object>()), execFile: (_f: string, _a: string[], _o: object, cb: (e: Error, out: string) => void) => setTimeout(cb, 20, new Error('timed out'), '') }))
import { runAgent } from './agent-run'

test.skipIf(process.platform === 'win32')('Stop ends the program when nothing is known of what else is at work', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'kapecut-busy-'))
  const program = join(dir, 'agent.mjs')
  copyFileSync(fileURLToPath(new URL('stand-in-agent.mjs', import.meta.url)), program)
  chmodSync(program, 0o755)
  const run = runAgent({ agent: 'claude', program, args: [], env: { ...process.env, STAND_IN: 'deaf' }, project: dir, text: 'x', on: () => {} })
  await run.stop()
  expect(await run.ended).toMatchObject({ reason: 'stopped' })
  rmSync(dir, { recursive: true, force: true, maxRetries: 5 })
}, 30_000)
