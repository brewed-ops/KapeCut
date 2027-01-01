import { existsSync } from 'node:fs'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { MAX_NOTES, WAYS, type Brief, type Followed } from '../renderer/new-project/brief'
import { readVoice } from '../renderer/voice/voice'
import { staysUnder } from './file-under'
import { forgetCopied, markCopied, readToChange, writeAtomic } from './owned-writes'

// What the user told a new Project (#115, ADR 0018), in one file the app writes and an Agent reads.
const HOME = '.kapecut'
const FILE = 'brief.json'
/** Where the video to follow is. Not reference/: that folder goes to the trash whole with each new reference. */
export const FOLLOW = `${HOME}/follow`

/** The Project's hidden folder. Throws when it leads out of the Project. */
export function hiddenHome(project: string) {
  const dir = join(project, HOME)
  if (!staysUnder(project, dir)) throw new Error(`${HOME} links outside the Project`)
  return dir
}

let line: Promise<unknown> = Promise.resolve()
/** Runs jobs one after the other: each reads the brief or the list of clips, changes it and writes it back. */
export function inLine<T>(job: () => Promise<T>): Promise<T> {
  const mine = line.then(job)
  line = mine.catch(() => {})
  return mine
}
/** Resolves once all that was told is on the disk. */
export async function saved() {
  for (let seen; seen !== line; ) await (seen = line)
}

const isOwn = (path: unknown) => typeof path === 'string' && /^\.kapecut\/follow\/[^/\\]+$/.test(path) && !/\/\.+$/.test(path)
function asFollowed(project: string, f: Followed | null | undefined): Followed | null {
  if (!f || !isOwn(f.file) || !(f.voice === null || isOwn(f.voice)) || ![f.seconds, f.width, f.height].every(Number.isFinite)) return null
  if (![f.file, f.voice].every((path) => path === null || (staysUnder(project, join(project, path)) && existsSync(join(project, path))))) return null
  return { file: f.file, voice: f.voice, seconds: f.seconds, width: f.width, height: f.height }
}
const clean = (project: string, b: Partial<Brief>): Brief => {
  const follow = asFollowed(project, b.follow)
  const voice = readVoice(b.voice)
  return {
    way: WAYS.find((w) => w === b.way) ?? null,
    notes: typeof b.notes === 'string' ? b.notes.slice(0, MAX_NOTES) : '',
    ...(typeof b.captions === 'boolean' && { captions: b.captions }),
    ...(voice && { voice }),
    ...(typeof b.sounds === 'boolean' && { sounds: b.sounds }),
    ...(b.music === true && { music: true as const }),
    ...(b.brand === false && { brand: false as const }),
    follow,
    ...(follow && b.studied === true && { studied: true }),
  }
}

/** The brief, to be changed; null without one. Throws when it cannot be read. Anyone can write there: checked. */
export async function briefToChange(project: string): Promise<Brief | null> {
  const json = await readToChange(join(hiddenHome(project), FILE), 64 * 1024)
  return json && clean(project, json)
}
/** The brief to be shown or followed, null also when it cannot be read. */
export const readBrief = (project: string): Promise<Brief | null> => briefToChange(project).catch(() => null)

/** changeBrief for a job that is in line already. */
export async function putBrief(project: string, change: Partial<Brief>) {
  const dir = hiddenHome(project)
  await mkdir(dir, { recursive: true })
  const file = join(dir, FILE)
  const next = clean(project, { ...(await briefToChange(project)), ...change })
  markCopied(file) // the app's work, not the Agent's
  await writeAtomic(file, JSON.stringify({ version: 1, ...next }, null, 2) + '\n').finally(() => forgetCopied(file))
}
/** Keeps what the user told, and the rest of the brief as it is. */
export const changeBrief = (project: string, change: Partial<Brief>) => inLine(() => putBrief(project, change))
