import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeEach, expect, test } from 'vitest'
import { loudnessOf } from './loudness'

let dir: string
const make = (file: string, sound: string) => execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', sound, '-sample_fmt', 's16', join(dir, file)])
const kept = () => join(dir, '.kapecut/film/loudness.json')
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'kapecut-loudness-'))
  mkdirSync(join(dir, 'footage'))
})

test('the same sound 20 dB softer is 20 LUFS softer, and the silence around it does not count', async () => {
  make('footage/loud.flac', "aevalsrc='0.4*sin(2*PI*1000*t)':d=4:s=48000")
  make('footage/soft.flac', "aevalsrc='0.04*sin(2*PI*1000*t)*between(t,3,7)':d=12:s=48000")
  const found = await loudnessOf(dir, ['footage/loud.flac', 'footage/soft.flac'])
  expect(found.get('footage/loud.flac')! - found.get('footage/soft.flac')!).toBeGreaterThan(19)
  expect(found.get('footage/loud.flac')! - found.get('footage/soft.flac')!).toBeLessThan(22)
})
test('measured once, and again when the file is another', async () => {
  make('footage/a.flac', "aevalsrc='0.4*sin(2*PI*1000*t)':d=3:s=48000")
  const [first] = [...(await loudnessOf(dir, ['footage/a.flac'])).values()]
  const marked = JSON.parse(readFileSync(kept(), 'utf8'))
  marked.sounds['footage/a.flac'].loud = -1
  writeFileSync(kept(), JSON.stringify(marked))
  expect([...(await loudnessOf(dir, ['footage/a.flac'])).values()]).toEqual([-1])
  make('footage/a.flac', "aevalsrc='0.4*sin(2*PI*1000*t)':d=5:s=48000")
  expect((await loudnessOf(dir, ['footage/a.flac'])).get('footage/a.flac')).toBeCloseTo(first, 0)
})
test('silence, no sound at all, a file that is gone and one outside the film are not known', async () => {
  make('footage/hush.flac', 'anullsrc=d=3')
  writeFileSync(join(dir, 'footage/no.mp3'), 'x')
  expect(await loudnessOf(dir, ['footage/hush.flac', 'footage/no.mp3', 'footage/gone.mp3', '../away.mp3'])).toEqual(new Map())
  expect(existsSync(kept())).toBe(true)
})
