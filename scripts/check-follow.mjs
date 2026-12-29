// Do the cuts of a finished film fall where the video it follows has them (#118)? Takes the exported MP4 apart as KapeCut did the video:
//   node scripts/check-follow.mjs <film.mp4> <teardown.json>
// One line per cut, exit code 1 when one is missing or more than 2 Frames off.
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { measureVideo } from '../src/main/study/study.ts'

const [film, teardown] = process.argv.slice(2)
if (!film || !teardown) {
  console.error('node scripts/check-follow.mjs <film.mp4> <teardown.json>')
  process.exit(2)
}
const NEAR = 2 // Frames
const want = JSON.parse(readFileSync(teardown, 'utf8')).cuts
const m = await measureVideo(resolve(film), { signal: AbortSignal.timeout(300_000) })
const has = m.cuts.map((c) => c.frame / m.fps)
let wrong = 0
for (const at of want) {
  const near = has.reduce((best, t) => (Math.abs(t - at) < Math.abs(best - at) ? t : best), Infinity)
  const off = Math.round((near - at) * m.fps)
  const ok = Math.abs(off) <= NEAR
  if (!ok) wrong++
  console.log(`${ok ? 'ok   ' : 'WRONG'} ${at.toFixed(3)} s: ${near === Infinity ? 'the film has no cut' : `the film cuts at ${near.toFixed(3)} s, ${off} Frames off`}`)
}
const extra = has.filter((t) => !want.some((at) => Math.abs(t - at) * m.fps <= NEAR))
if (extra.length) console.log(`also cuts at ${extra.map((t) => t.toFixed(3)).join(', ')} s, where the video has none`)
console.log(wrong ? `${wrong} of ${want.length} cuts are off` : `All ${want.length} cuts are within ${NEAR} Frames`)
process.exitCode = wrong ? 1 : 0
