import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, expect, test, vi } from 'vitest'
import { measureVideo, type Progress } from './study'

const dir = mkdtempSync(join(tmpdir(), 'kapecut-study-'))
afterAll(() => rmSync(dir, { recursive: true, force: true }))
const at = (name: string) => join(dir, name)
const make = (name: string, ...args: string[]) => execFileSync('ffmpeg', ['-v', 'error', ...args, at(name)])
const never = new AbortController().signal

beforeAll(() => {
  make('film.mp4', '-f', 'lavfi', '-i', 'testsrc2=s=540x960:r=30:d=8', '-pix_fmt', 'yuv420p', '-preset', 'ultrafast')
  make('long.mp4', '-f', 'lavfi', '-i', 'color=s=64x64:r=1:d=640', '-pix_fmt', 'yuv420p')
}, 60_000)

test('counts every Frame, never back, and right from the start', { timeout: 60_000 }, async () => {
  const news: Progress[] = []
  const m = await measureVideo(at('film.mp4'), { signal: never, progress: (p) => news.push(p) })
  expect(m).toMatchObject({ width: 540, height: 960, fps: 30, frames: 240, seconds: 8, sound: false })
  const frames = news.filter((p) => p.doing === 'frames')
  expect(frames.length).toBeGreaterThan(2)
  expect(new Set(frames.map((p) => p.of))).toEqual(new Set([240]))
  frames.forEach((p, i) => i && expect(p.done).toBeGreaterThanOrEqual(frames[i - 1].done))
  expect(frames.at(-1)!.done).toBe(240)
})

test('a stop ends it at once and leaves no program and no file behind', { timeout: 60_000 }, async () => {
  const stop = new AbortController()
  const before = readdirSync(dir)
  let stopped = 0
  let late = 0
  const run = measureVideo(at('film.mp4'), {
    signal: stop.signal,
    progress: (p) => {
      if (stopped) late++
      else if (p.done > 10) {
        stopped = performance.now()
        stop.abort()
      }
    },
  })
  await expect(run).rejects.toThrow('Cancelled')
  expect(performance.now() - stopped).toBeLessThan(1500)
  expect(late).toBe(0)
  expect(readdirSync(dir)).toEqual(before)
  // Its ffmpeg names the film on its command line.
  if (process.platform !== 'win32') expect(execFileSync('ps', ['-axo', 'command'], { encoding: 'utf8', maxBuffer: 2 ** 26 })).not.toContain(at('film.mp4'))
  await expect(measureVideo(at('film.mp4'), { signal: stop.signal })).rejects.toThrow('Cancelled')
})

test('a video whose first seconds are damaged is measured from what can be seen', { timeout: 60_000 }, async () => {
  make('whole.mp4', '-f', 'lavfi', '-i', 'testsrc2=s=180x320:r=30:d=6', '-c:v', 'libx264', '-g', '150', '-pix_fmt', 'yuv420p')
  const bytes = readFileSync(at('whole.mp4'))
  const from = bytes.indexOf('mdat') + 4
  bytes.fill(0, from, from + Math.round((bytes.length - from) * 0.7))
  writeFileSync(at('hurt.mp4'), bytes)
  expect((await measureVideo(at('hurt.mp4'), { signal: never })).frames).toBeGreaterThan(10)
})

test('what cannot be measured is told in plain words', { timeout: 60_000 }, async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const says = (name: string) => measureVideo(at(name), { signal: never }).then(() => '', (e: Error) => e.message)
  mkdirSync(at('folder.mp4'))
  writeFileSync(at('empty.mp4'), '')
  writeFileSync(at('words.mp4'), 'ffconcat version 1.0\nfile film.mp4\n')
  writeFileSync(at('broken.mp4'), Buffer.concat([Buffer.from('\0\0\0\x18ftypmp42', 'latin1'), Buffer.alloc(4000, 7)]))
  make('still.jpg', '-f', 'lavfi', '-i', 'testsrc2=s=64x64:d=1', '-frames:v', '1')
  expect(await says('gone.mp4')).toBe('gone.mp4 is not there any more')
  expect(await says('folder.mp4')).toBe('folder.mp4 is not a file')
  expect(await says('empty.mp4')).toBe('empty.mp4 is empty')
  expect(await says('words.mp4')).toBe('words.mp4 cannot be read. Use an MP4, MOV or WebM')
  expect(await says('still.jpg')).toBe('still.jpg is a picture, not a video')
  expect(await says('broken.mp4')).toMatch(/^broken\.mp4 could not be studied\. Use another one, or send us this reason: (?!\[).{5,}$/)
  expect(await says('broken.mp4')).not.toContain(dir)
  expect(await says('long.mp4')).toBe('long.mp4 is over 10 minutes. Cut out the part you like and use that')
})
