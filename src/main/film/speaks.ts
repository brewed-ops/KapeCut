import { kindOf } from '../footage-kinds'
import { run } from '../study/ffmpeg'

const SHORTEST = 0.25 // seconds somebody must speak to count

/** When it is not silent, in seconds. */
export async function speaksIn(file: string, seconds: number, stop: AbortSignal) {
  let said = ''
  const kind = await kindOf(file)
  if (!kind || !('reader' in kind)) throw new Error('This is no sound')
  await run('ffmpeg', ['-v', 'error', '-nostdin', '-protocol_whitelist', 'file', '-f', kind.reader, '-i', file, '-af', 'silencedetect=noise=-38dB:d=0.35,ametadata=mode=print:file=-', '-f', 'null', '-'], { stop, behind: true, each: (d) => (said += d) })
  const quiet: [number, number][] = []
  for (const [, which, at] of said.matchAll(/silence_(start|end)=(-?[\d.]+)/g)) which === 'start' ? quiet.push([Math.max(0, Number(at)), seconds]) : quiet.length && (quiet.at(-1)![1] = Number(at))
  const loud: number[][] = []
  let at = 0
  for (const [from, to] of [...quiet, [seconds, seconds]]) {
    if (from - at >= SHORTEST) loud.push([at, from].map((t) => Math.round(t * 100) / 100))
    at = Math.max(at, to)
  }
  return loud
}
