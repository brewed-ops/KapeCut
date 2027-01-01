import { stat } from 'node:fs/promises'
import { join } from 'node:path'
import { outside } from '../../renderer/viewer/project'
import { fieldsOf, filmPath, putJson, readJson } from '../film/files'
import { kindOf } from '../footage-kinds'
import { run } from '../study/ffmpeg'

// How loud a sound is to the ear, in LUFS: silence in it does not count.

const KEPT = 'loudness.json'
const LEAST = -60 // LUFS: below this it is too soft or too short to measure
const LONG = 120_000 // ms: then it counts as not known

/** input: ffmpeg's arguments up to the file. loud: undefined when there is too little of it. peak: in dB. */
export async function measure(input: string[], how: { stop: AbortSignal; behind?: boolean }) {
  let said = ''
  await run('ffmpeg', [...input, '-af', 'ebur128=peak=true:metadata=1,ametadata=mode=print:file=-', '-f', 'null', '-'], { ...how, each: (d) => (said = (said + d).slice(-4000)) })
  const last = (name: string) => Number([...said.matchAll(new RegExp(`${name}=(-?[\\d.]+)`, 'g'))].at(-1)?.[1])
  const loud = last('lavfi.r128.I')
  return { loud: loud > LEAST ? loud : undefined, peak: 20 * Math.log10(Math.max(last('lavfi.r128.true_peaks_ch0'), 1e-6)) }
}

/** By file, those that are known. Each is measured once, and again when its size is another. What cannot be measured is left out, and asked again the next time. */
export async function loudnessOf(project: string, files: Iterable<string>): Promise<Map<string, number>> {
  const kept = fieldsOf(fieldsOf(await readJson(filmPath(project, KEPT))).sounds)
  const found = new Map<string, number>()
  let more = false
  for (const file of new Set(files)) {
    if (outside(file)) continue
    try {
      const path = join(project, file)
      const { size } = await stat(path)
      const had = fieldsOf(kept[file])
      if (had.bytes !== size) {
        const kind = await kindOf(path)
        if (!kind || !('reader' in kind)) continue
        const { loud } = await measure(['-v', 'error', '-nostdin', '-protocol_whitelist', 'file', '-f', kind.reader, '-i', path, '-vn'], { stop: AbortSignal.timeout(LONG), behind: true })
        kept[file] = { bytes: size, loud: loud ?? null }
        more = true
      }
      const { loud } = fieldsOf(kept[file])
      if (typeof loud === 'number' && Number.isFinite(loud)) found.set(file, loud)
    } catch (e) {
      console.error(`[kapecut] How loud ${file} is could not be measured:`, e)
    }
  }
  if (more) await putJson(project, KEPT, { version: 1, sounds: kept })
  return found
}
