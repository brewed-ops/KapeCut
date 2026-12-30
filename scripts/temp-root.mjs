// One temp folder for all that a run of tests or a script makes, removed when the run ends: tmpdir() reads these variables, here, in
// what this process starts, and in the app. Vitest runs it as globalSetup (its return is the teardown), ready-env.mjs calls it.
import { lstatSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const DAY = 24 * 3600_000

// Something still holds a file (Windows), or another run was first: the sweep of a later run takes what is left.
const drop = (dir) => {
  try {
    rmSync(dir, { recursive: true, force: true, maxRetries: 10 })
  } catch {}
}

export default function tempRoot() {
  const all = tmpdir()
  // What a run that was killed left behind. This name and no other: the folder is the whole computer's.
  for (const name of readdirSync(all).filter((n) => /^kapecut-tests-[A-Za-z0-9]{6}$/.test(n))) {
    const { mtimeMs } = lstatSync(join(all, name), { throwIfNoEntry: false }) ?? {}
    if (mtimeMs < Date.now() - DAY) drop(join(all, name))
  }
  const root = mkdtempSync(join(all, 'kapecut-tests-'))
  process.env.TMPDIR = process.env.TEMP = process.env.TMP = root
  return () => drop(root)
}
