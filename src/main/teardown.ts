import { createHash } from 'node:crypto'
import { lstat, mkdir, open, rm } from 'node:fs/promises'
import { join } from 'node:path'
import type { Facts, Moment, Part, Teardown } from './study/shape'
import { PARTS } from './study/shape'
import { FOLLOW, hiddenHome } from './brief'
import { staysUnder } from './file-under'
import { forgetCopied, markCopied, readText, writeAtomic } from './owned-writes'
import { factsOf } from './study/moments'
import { asSaid, momentOf } from './study/said'
import type { Measured } from './study/study'

// The study's two files beside the video to follow (#117, ADR 0019). measured.json: what was measured, for KapeCut itself, so a study that was
// cut short does not measure again. teardown.json: the moments described so far, for the Agent that makes the film. Both name the
// video they are of by its key, so what was found in one is never taken for another.
export const TEARDOWN = 'teardown.json'
const MEASURED = 'measured.json'
const MOST = 8 * 2 ** 20

function pathOf(project: string, file: string) {
  hiddenHome(project)
  const path = join(project, FOLLOW, file)
  if (!staysUnder(project, path)) throw new Error(`${FOLLOW} links outside the Project`)
  return path
}
/** null: none yet, or broken. Throws while another program holds it, as the study would begin anew over what was found. */
async function read(project: string, file: string): Promise<Record<string, unknown> | null> {
  const path = pathOf(project, file)
  if ((await lstat(path).catch(() => null))?.size! > MOST) return null
  const text = await readText(path)
  try {
    const json = JSON.parse(text)
    return json?.version === 1 && typeof json.key === 'string' ? json : null
  } catch {
    return null
  }
}
async function write(project: string, file: string, data: object, space?: number) {
  const path = pathOf(project, file)
  await mkdir(join(project, FOLLOW), { recursive: true })
  markCopied(path) // the app's work, not the Agent's
  await writeAtomic(path, JSON.stringify(data, null, space) + '\n').finally(() => forgetCopied(path))
}

/** The same for the same video, whatever it is called: its size, and what is in it at five places. */
export async function keyOf(file: string) {
  const handle = await open(file, 'r')
  try {
    const { size } = await handle.stat()
    const hash = createHash('sha256').update(String(size))
    const part = Buffer.alloc(2 ** 20)
    for (const at of [0, 0.25, 0.5, 0.75, 1]) {
      const { bytesRead } = await handle.read(part, 0, part.length, Math.max(0, Math.floor((size - part.length) * at)))
      hash.update(part.subarray(0, bytesRead))
    }
    return hash.digest('hex').slice(0, 32)
  } finally {
    await handle.close()
  }
}

export async function readMeasured(project: string, key: string): Promise<Measured | null> {
  const kept = await read(project, MEASURED)
  return kept?.key === key && kept.measured ? (kept.measured as Measured) : null
}
/** Keeps what was measured. What was found in the video before goes: from here on it is about this one. */
export async function putMeasured(project: string, key: string, measured: Measured) {
  await rm(pathOf(project, TEARDOWN), { force: true })
  await write(project, MEASURED, { version: 1, key, measured: { ...measured, moves: measured.moves.map((m) => ({ ...m, progress: [] })) } })
}

export function teardownOf(key: string, m: Measured, facts: Facts[], moments: Moment[]): Teardown {
  const { cutsPerMinute, shortest, middle, longest } = m.pace
  return {
    version: 1,
    key,
    video: { seconds: m.seconds, width: m.width, height: m.height, fps: Number(m.fps.toFixed(3)), sound: m.sound },
    cuts: m.cuts.map((c) => c.time),
    pace: { cutsPerMinute, shortest, middle, longest },
    of: facts.length,
    done: moments.length === facts.length,
    moments: [...moments].sort((a, b) => a.n - b.n),
  }
}
export const putTeardown = (project: string, teardown: Teardown) => write(project, TEARDOWN, teardown, 2)

/** The moments of this very video that were described before. Anyone can write there: only their words are taken, the numbers are the measured ones. */
export async function readMoments(project: string, key: string, facts: Facts[]): Promise<Moment[]> {
  const kept = await read(project, TEARDOWN)
  if (kept?.key !== key || !Array.isArray(kept.moments)) return []
  const found = new Map<number, Moment>()
  for (const raw of kept.moments as Partial<Moment>[]) {
    const f = facts.find((x) => x.n === raw?.n && x.from === raw.from && x.to === raw.to)
    if (!f) continue
    const unsure = PARTS.filter((p): p is Part => Array.isArray(raw.unsure) && raw.unsure.includes(p))
    const says = (raw.transition as { says?: unknown } | undefined)?.says
    const said = asSaid({ ...raw, things: raw.moves, transition: says })
    if (said || unsure.includes('all')) found.set(f.n, momentOf(f, said, unsure))
  }
  return [...found.values()].sort((a, b) => a.n - b.n)
}

/** How a study stands on the disk, for the video at file: null when none was begun, or it was of another. */
export async function readTeardown(project: string, file: string): Promise<Teardown | null> {
  const key = await keyOf(file).catch(() => '')
  try {
    const measured = key && (await readMeasured(project, key))
    if (!measured) return null
    const facts = factsOf(measured)
    return teardownOf(key, measured, facts, await readMoments(project, key, facts))
  } catch {
    return null // held, or somebody else's hand was in the file: measured again
  }
}
