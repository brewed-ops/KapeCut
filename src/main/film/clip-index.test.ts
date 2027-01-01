import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type { Clip } from '../../renderer/footage/footage'
import { groupsOf, layGroup, linesOf, textOf, type Line } from './clip-index'
import { lookAtClips, motion, stretchesOf, type Looked } from './clip-looks'
import { dropMoments, momentsFile, putMoments, readMoments } from './moments'

vi.setConfig({ testTimeout: 60_000 })
let dir: string
beforeEach(() => void ((dir = mkdtempSync(join(tmpdir(), 'kapecut-index-'))), mkdirSync(join(dir, 'footage'))))
afterEach(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5 }))
const never = new AbortController().signal
const clip = (name: string, seconds: number, more: Partial<Clip> = {}): Clip => ({ file: `footage/${name}.mp4`, voice: null, name, seconds, width: 320, height: 180, ...more })
const make = (name: string, source: string, seconds: number, filter = 'null') =>
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-t', String(seconds), '-i', source, '-vf', filter, '-g', '30', '-pix_fmt', 'yuv420p', '-metadata', 'creation_time=2026-07-10T09:05:00Z', join(dir, `footage/${name}.mp4`)], { timeout: 30_000 })
const marks = (l?: Looked | null) => l?.stretches.map((s) => s.marks)
const sign = Buffer.alloc(144, 90).toString('base64')

test('a clip is looked at once: dark, blurred, still and empty are told, and a file that is another one is looked at again', async () => {
  make('plain', 'testsrc2=s=320x180:r=30', 6)
  make('dark', 'testsrc2=s=320x180:r=30', 6, 'colorchannelmixer=.25:0:0:0:0:.25:0:0:0:0:.25')
  make('soft', 'testsrc2=s=320x180:r=30', 6, 'gblur=sigma=9')
  make('still', 'testsrc2=s=320x180:r=30', 6, 'trim=end_frame=1,loop=-1:1,setpts=N/30/TB,trim=duration=6')
  make('black', 'color=black:s=320x180:r=30', 6)
  const clips = ['plain', 'dark', 'soft', 'still', 'black', 'gone'].map((n) => clip(n, 6))
  const done: number[] = []
  const looked = await lookAtClips(dir, clips, never, (n) => done.push(n))
  expect(done).toEqual([0, 1, 2, 3, 4, 5, 6])
  const [plain, dark, soft, still, black, gone] = clips.map((c) => looked.get(c.file))
  expect(plain).toMatchObject({ filmed: '2026-07-10 09:05', stretches: [{ from: 0, to: 6 }] })
  expect(marks(plain)).toEqual([[]])
  expect(marks(dark)![0]).toContain('dark')
  expect(marks(soft)![0]).toContain('blurred')
  expect(marks(still)![0]).toContain('still')
  expect(marks(black)![0]).toContain('empty')
  expect(gone).toBeNull()
  const kept = join(dir, '.kapecut/looked/plain.mp4.jpg')
  const was = statSync(kept).mtimeMs
  expect(await lookAtClips(dir, clips, never)).toEqual(looked)
  expect(statSync(kept).mtimeMs).toBe(was)
  utimesSync(join(dir, 'footage/plain.mp4'), 1, 1)
  await lookAtClips(dir, clips.slice(0, 1), never)
  expect(statSync(kept).mtimeMs).not.toBe(was)
  expect(existsSync(join(dir, '.kapecut/looked/dark.mp4.jpg'))).toBe(false) // the clip is not in the film any more
})
test('a clip with whole pictures only now and then is looked at too', async () => {
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-t', '40', '-i', 'testsrc2=s=320x180:r=10', '-c:v', 'libx264', '-preset', 'ultrafast', '-g', '85', '-keyint_min', '85', '-sc_threshold', '0', '-pix_fmt', 'yuv420p', join(dir, 'footage/rare.mp4')], { timeout: 30_000 })
  const looked = (await lookAtClips(dir, [clip('rare', 40)], never)).get('footage/rare.mp4')
  expect(looked!.stretches.at(-1)!.to).toBe(40)
})
test('stopped in the middle, what was looked at is kept', async () => {
  for (const n of ['a', 'b']) make(n, 'testsrc2=s=320x180:r=30', 4)
  const stop = new AbortController()
  await expect(lookAtClips(dir, [clip('a', 4), clip('b', 4)], stop.signal, (n) => void (n === 1 && stop.abort()))).rejects.toThrow()
  expect([existsSync(join(dir, '.kapecut/looked/a.mp4.json')), existsSync(join(dir, '.kapecut/looked/b.mp4.json'))]).toEqual([true, false])
})
test('a long clip has more stretches, cut where its picture changes, and none is longer than 20 seconds', () => {
  expect(stretchesOf([0, 1, 1, 50, 1, 1, 1, 1], 3)).toEqual([[0, 3], [3, 8]])
  const many = stretchesOf(Array(40).fill(1), 3)
  expect(Math.max(...many.map(([a, b]) => (b - a) * 3))).toBeLessThanOrEqual(20)
  expect([many[0][0], many.at(-1)![1]]).toEqual([0, 40])
})
test('a camera that shakes is told from one that moves evenly', () => {
  const [w, h] = [192, 108]
  const at = (dx: number) => Uint8Array.from({ length: w * h }, (_, i) => 128 + 100 * Math.sin(((i % w) + dx) / 7) * Math.cos(Math.floor(i / w) / 9))
  expect(motion([0, 2, 4, 6, 8].map(at), w, h).shakes).toBeLessThan(0.004)
  expect(motion([0, 5, 1, 6, 0].map(at), w, h).shakes).toBeGreaterThan(0.02)
})
test('the text has every word that is said, each clip by its file, and what looks alike by its number', () => {
  const clips = [clip('a', 40, { voice: 'footage/a.flac' }), clip('b', 10)]
  const other = Buffer.from(Array.from({ length: 144 }, (_, i) => i)).toString('base64')
  const looked = new Map<string, Looked>([
    [clips[0].file, { filmed: '2026-07-10 09:05', speaks: [[0, 39]], stretches: [{ from: 0, to: 20, at: 1, marks: [], sign: other }, { from: 20, to: 40, at: 21, marks: ['shaky'], sign }] }],
    [clips[1].file, { stretches: [{ from: 0, to: 10, at: 1, marks: [], sign: other }] }],
  ])
  const said = Array.from({ length: 300 }, (_, i): [string, number, number] => [`word${i}`, i * 0.13, i * 0.13 + 0.1])
  const [group] = groupsOf(clips, linesOf(clips, looked))
  const text = textOf(clips, looked, { 'footage/a.flac': said }, group)
  expect(text).toContain('"footage/a.mp4" 40 s, wide, filmed 2026-07-10 09:05\n1: 0 to 20, "word0 word1')
  expect(text).toMatch(/\n2: 20 to 40, shaky, "word\d+/)
  expect(text).toContain('\n3: 0 to 10, looks like 1')
  expect([...text.matchAll(/word\d+/g)]).toHaveLength(300)
  expect(textOf(clips, looked, {}, group)).toContain('1: 0 to 20, sound for 20 s')
})
test('groups are of up to 120 stretches, none a small rest, and another one only once a clip in it is', () => {
  const clips = [clip('a', 3000), clip('b', 10)]
  const lines = Array.from({ length: 250 }, (_, i): Line => ({ from: i, to: i + 1, at: i, marks: [], sign, n: i + 1, clip: i < 249 ? 0 : 1, tile: i }))
  const groups = groupsOf(clips, lines)
  expect(groups.map((g) => g.lines.length)).toEqual([83, 84, 83])
  const later = groupsOf([clips[0], clip('c', 10)], lines)
  expect(groups.map((g, i) => g.key === later[i].key)).toEqual([true, true, false])
})
test('a group is laid ready with its sheets, wide and upright apart; what the AI wrote down is read with care, and put together as text', async () => {
  make('wide', 'testsrc2=s=320x180:r=30', 4)
  make('tall', 'testsrc2=s=180x320:r=30', 4)
  const clips = [clip('wide', 4), clip('tall', 4, { width: 180, height: 320 })]
  const looked = await lookAtClips(dir, clips, never)
  const [group] = groupsOf(clips, linesOf(clips, looked))
  const { text, sheets } = await layGroup(dir, clips, looked, {}, group, never)
  expect(readFileSync(join(dir, text), 'utf8')).toContain('"footage/tall.mp4" 4 s, upright')
  expect(sheets).toMatchObject([{ from: 1, to: 1 }, { from: 2, to: 2 }])
  for (const s of sheets) expect(readFileSync(join(dir, s.picture)).subarray(0, 2)).toEqual(Buffer.from([255, 216]))
  expect(await readMoments(dir, clips, group)).toBeNull()
  mkdirSync(join(dir, '.kapecut/moments'))
  const write = (json: unknown) => writeFileSync(join(dir, momentsFile(group)), JSON.stringify(json))
  write({ moments: [
    { file: 'footage/wide.mp4', from: 1, to: 99, shows: 'A\nboat', good: 3, reason: 'funny' },
    { file: 'footage/tall.mp4', from: -1, to: 2, shows: 5, good: 9, reason: '__proto__' },
    { file: 'footage/none.mp4', from: 0, to: 2 }, { file: 'footage/wide.mp4', from: 3, to: 3.2 }, { file: 'footage/wide.mp4', from: 'x', to: 3 }, null,
  ] })
  const moments = (await readMoments(dir, clips, group))!
  expect(moments).toEqual([{ file: 'footage/wide.mp4', from: 1, to: 4, shows: 'A boat', good: 3, reason: 'funny' }, { file: 'footage/tall.mp4', from: 0, to: 2, shows: '', good: 2, reason: 'story' }])
  const all = await putMoments(dir, clips, moments, {}, () => undefined)
  expect(readFileSync(join(dir, all), 'utf8')).toContain('"footage/wide.mp4" 4 s, wide\n1 to 4, good 3, funny: A boat')
  await dropMoments(dir, [])
  expect(await readMoments(dir, clips, group)).toBeNull()
})
