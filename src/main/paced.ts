import { mkdir, rename, rm, stat, utimes } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { pacedFile } from '../renderer/viewer/sounds'
import { hiddenHome } from './brief'
import { staysUnder } from './file-under'
import { kindOf } from './footage-kinds'
import { run } from './study/ffmpeg'

// A clip's voice at another speed, as high as before (ADR 0031): made once by ffmpeg, kept beside the other things KapeCut works out, and
// then a sound file like any other (with a little silence after it, as the filter leaves out the last moment), so the app and the Export play the very same one.

/** ffmpeg's own filter for it, which does at least half and is best up to double: more in several steps. */
export function tempo(speed: number) {
  const steps: number[] = []
  let left = speed
  for (; left < 0.5; left /= 0.5) steps.push(0.5)
  for (; left > 2; left /= 2) steps.push(2)
  return [...steps, left].map((s) => `atempo=${+s.toFixed(6)}`).join(',')
}

const making = new Map<string, Promise<string>>()
/** Resolves to the file, from the Project folder. It is made anew when the voice is another one by now. */
export function pacedVoice(project: string, file: unknown, speed: unknown): Promise<string> {
  if (typeof file !== 'string' || typeof speed !== 'number' || !(speed >= 0.05 && speed <= 32) || !staysUnder(project, join(project, file))) return Promise.reject(new Error('That is no sound of this Project'))
  const name = pacedFile(file, speed)
  const [from, to] = [join(project, file), join(hiddenHome(project), 'paced', basename(name))]
  const known = making.get(to)
  if (known) return known
  const make = async () => {
    if (!staysUnder(project, to)) throw new Error('.kapecut/paced links outside the Project')
    const [source, had] = [await stat(from).catch(() => null), await stat(to).catch(() => null)]
    if (!source) throw new Error(`its file ${file} is not in the Project folder any more. Put it back, then try again`)
    if (had?.size && Math.abs(had.mtimeMs - source.mtimeMs) < 2) return name
    const kind = await kindOf(from)
    if (!kind || !('reader' in kind)) throw new Error(`its file ${file} is no sound KapeCut can play`)
    await mkdir(join(hiddenHome(project), 'paced'), { recursive: true })
    const half = `${to}.${randomUUID()}.tmp`
    try {
      await run('ffmpeg', ['-v', 'error', '-nostdin', '-protocol_whitelist', 'file', '-f', kind.reader, '-i', from, '-vn', '-af', `apad=pad_dur=1,${tempo(speed)}`, '-sample_fmt', 's16', '-f', 'flac', half], { stop: new AbortController().signal, each: () => {} })
      await utimes(half, source.atime, source.mtime) // says which voice it is of
      await rename(half, to)
    } finally {
      await rm(half, { force: true, maxRetries: 5 })
    }
    return name
  }
  const mine = make().finally(() => making.delete(to))
  making.set(to, mine)
  return mine
}
