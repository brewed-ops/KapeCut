import { rm, stat } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { WAVE_PER_SECOND, type VoiceWave } from '../renderer/viewer/voices'
import { hiddenHome } from './brief'
import { staysUnder } from './file-under'
import { fieldsOf, putFile, readJson } from './film/files'
import { readFlac } from './flac-part'
import { run } from './study/ffmpeg'

// How long the voice of a clip is and how its wave looks (ADR 0017), worked out once and kept, so the page need not decode all of a long
// voice for the few seconds a film uses.

/** Where they are kept, one file for each voice. */
export const WAVES = '.kapecut/waves'
const VOICE = /^(footage|\.kapecut\/paced)\/[^/\\]+\.voice\.flac$/ // the second: at another speed (paced.ts)

const keptIn = (project: string, file: string) => {
  const path = join(hiddenHome(project), 'waves', `${basename(file)}.json`)
  if (!staysUnder(project, path)) throw new Error(`${WAVES} links outside the Project`)
  return path
}

/** The loudest sample of each bucket, as peaks() in audio.ts has it, from sound that comes piece by piece. null: it is not as long as its head says. */
async function measure(path: string, samples: number, rate: number) {
  const n = Math.min(samples, Math.ceil((samples / rate) * WAVE_PER_SECOND))
  const peaks: number[] = []
  let [at, top] = [0, 0] // samples of one channel read, and the loudest of this bucket
  let end = Math.floor(samples / n)
  let rest: Buffer = Buffer.alloc(0)
  await run('ffmpeg', ['-v', 'error', '-nostdin', '-xerror', '-protocol_whitelist', 'file', '-f', 'flac', '-i', path, '-ac', '2', '-f', 's16le', 'pipe:1'], {
    stop: new AbortController().signal,
    each: (d) => {
      const data = rest.length ? Buffer.concat([rest, d]) : d
      const whole = data.length & ~3
      for (let i = 0; i < whole; i += 4) {
        top = Math.max(top, Math.abs(data.readInt16LE(i)), Math.abs(data.readInt16LE(i + 2)))
        if (++at !== end) continue
        peaks.push(top)
        top = 0
        end = Math.floor(((peaks.length + 1) * samples) / n)
      }
      rest = data.subarray(whole)
    },
  })
  return at === samples ? peaks : null
}

const working = new Map<string, Promise<VoiceWave | null>>()
let line: Promise<unknown> = Promise.resolve()

/**
 * The length and the wave of a clip's voice: as kept, else worked out now when `tools` says that there is an ffmpeg, one voice after the
 * other. null: the page decodes the whole file, as for any other sound. So it is for one that is damaged or not KapeCut's.
 */
export function voiceWave(project: string, file: unknown, tools: boolean): Promise<VoiceWave | null> {
  if (typeof file !== 'string' || !VOICE.test(file) || !staysUnder(project, join(project, file))) return Promise.resolve(null)
  const path = join(project, file)
  const known = working.get(path)
  if (known) return known
  const look = async () => {
    const [found, flac] = [await stat(path), await readFlac(path)]
    if (!found.isFile() || !flac) return null
    const { samples, rate } = flac
    const of = { version: 1, bytes: found.size, when: found.mtimeMs, samples, rate }
    const kept = fieldsOf(await readJson(keptIn(project, file)))
    const fits = (p: unknown) => Array.isArray(p) && p.length === Math.min(samples, Math.ceil((samples / rate) * WAVE_PER_SECOND)) && p.every((v) => Number.isInteger(v) && v >= 0 && v <= 32768)
    if (Object.entries(of).every(([k, v]) => kept[k] === v) && fits(kept.peaks)) return { samples, rate, peaks: kept.peaks as number[] }
    if (!tools) return null
    const mine = line.then(() => measure(path, samples, rate))
    line = mine.catch(() => {})
    const peaks = await mine
    if (!peaks) return null
    await putFile(keptIn(project, file), JSON.stringify({ ...of, peaks })).catch((e) => console.error('[kapecut] The wave of a voice could not be kept:', e))
    return { samples, rate, peaks }
  }
  const mine = look().catch(() => null).finally(() => working.delete(path))
  working.set(path, mine)
  return mine
}

/** Its clip was taken out of the Project. */
export const dropWave = (project: string, file: string) => rm(keptIn(project, file), { force: true, maxRetries: 5 })
