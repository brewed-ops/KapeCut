import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, utimesSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runInNewContext } from 'node:vm'
import { expect, test } from 'vitest'
import { pacedFile, placedSounds } from '../renderer/viewer/sounds'
import { remuxArgs } from './mix'
import { pacedVoice, tempo } from './paced'

const ff = (...args: string[]) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args], { maxBuffer: 1 << 28 })
const pcm = (file: string) => {
  const raw = ff('-i', file, '-af', 'pan=mono|c0=c0', '-ar', '48000', '-f', 'f32le', '-')
  return new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length))
}
/** Hertz, by how often it goes up through zero. */
const pitch = (s: Float32Array) => s.reduce((n, v, i) => n + (i > 0 && s[i - 1] < 0 && v >= 0 ? 1 : 0), 0) / (s.length / 48000)

test('a voice at another speed is that much shorter, as high as before, made once, and anew for another voice', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'kapecut-paced-'))
  mkdirSync(join(dir, 'footage'))
  const voice = join(dir, 'footage/a.voice.flac')
  ff('-f', 'lavfi', '-i', 'sine=f=300:d=4:r=48000', voice)
  for (const speed of [2, 0.25, 3.3]) {
    const file = await pacedVoice(dir, 'footage/a.voice.flac', speed)
    expect(file).toBe(pacedFile('footage/a.voice.flac', speed))
    const sound = pcm(join(dir, file))
    // The tone lasts as long as it should; what comes after is silence.
    expect(sound.reduce((last, v, i) => (Math.abs(v) > 0.02 ? i : last), 0) / 48000).toBeCloseTo(4 / speed, 1)
    expect(Math.abs(pitch(sound.subarray(9600, (4 / speed - 0.2) * 48000)) - 300)).toBeLessThan(6)
  }
  const made = join(dir, pacedFile('footage/a.voice.flac', 2))
  const { ino } = statSync(made)
  await pacedVoice(dir, 'footage/a.voice.flac', 2)
  expect(statSync(made).ino).toBe(ino)
  utimesSync(voice, new Date(), new Date(Date.now() + 60_000))
  await pacedVoice(dir, 'footage/a.voice.flac', 2)
  expect(statSync(made).ino).not.toBe(ino)
  rmSync(made)
  await pacedVoice(dir, 'footage/a.voice.flac', 2)
  expect(statSync(made).size).toBeGreaterThan(0) // gone from the disk, it is made again
  await expect(pacedVoice(dir, 'footage/gone.voice.flac', 2)).rejects.toThrow('its file footage/gone.voice.flac is not in the Project folder any more')
  await expect(pacedVoice(dir, '../a.flac', 2)).rejects.toThrow()
  await expect(pacedVoice(dir, 'footage/a.voice.flac', NaN)).rejects.toThrow()
})
test('more than double is done in steps', () => expect([tempo(4), tempo(0.25), tempo(1.5)]).toEqual(['atempo=2,atempo=2', 'atempo=0.5,atempo=0.5', 'atempo=1.5']))

test('a paced voice goes with its Strip at any speed, words and points in step; one from before stays silent there', () => {
  const play = (from: number, end: number, speed: number) => ({ from, end, speed, len: (end - from) / speed, frames: 0, toEnd: false })
  const strips = [{ file: 'a.html', start: 0, play: play(0, 2, 1) }, { file: 'a.html', start: 2, play: play(2, 6, 2) }]
  const voice = { file: 'footage/a.voice.flac', scene: 'a.html', start: 1, volume: 1, points: [{ time: 3, volume: 0.5 }] }
  expect(placedSounds([voice], strips, () => 10)).toHaveLength(1)
  const [, fast] = placedSounds([{ ...voice, paced: true }], strips, () => 10)
  // Scene second 2 is second 1 of the file, which is 0.5 s into its copy at double speed.
  expect(fast).toMatchObject({ file: pacedFile(voice.file, 2), pace: 2, start: 2, from: 0.5, to: 2.5, points: [{ time: 1.5, volume: 0.5 }] })
})
test('a soft voice comes and goes where it is cut, not where it goes on', () => {
  const play = (from: number, end: number) => ({ from, end, speed: 1, len: end - from, frames: 0, toEnd: false })
  const strips = [{ file: 'a.html', start: 0, play: play(0, 2) }, { file: 'a.html', start: 2, play: play(2, 3) }, { file: 'a.html', start: 3, play: play(5, 6) }]
  const ends = placedSounds([{ file: 'v.flac', scene: 'a.html', start: 0, volume: 1, soft: true }], strips, () => 10).map((p) => [p.fadeIn, p.fadeOut])
  expect(ends).toEqual([[0.01, undefined], [undefined, 0.01], [0.01, 0.01]])
})

/** The limiter of the app over a sound of one channel. */
function limited(sound: Float32Array) {
  let Made: any
  runInNewContext(readFileSync('src/renderer/public/kc-limiter.js', 'utf8'), { sampleRate: 48000, Float32Array, Math, AudioWorkletProcessor: class {}, registerProcessor: (_: string, c: unknown) => (Made = c) })
  const [node, out] = [new Made(), new Float32Array(sound.length)]
  for (let i = 0; i + 128 <= sound.length; i += 128) node.process([[sound.subarray(i, i + 128)]], [[out.subarray(i, i + 128), new Float32Array(128)]])
  return out.subarray(240)
}
test('three times as loud never clips, a quiet part is three times as loud, and the app sounds as the Export', { timeout: 60_000 }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'kapecut-loud-'))
  const [video, wav, out] = ['v.mp4', 'a.wav', 'o.mp4'].map((f) => join(dir, f))
  ff('-f', 'lavfi', '-i', 'color=s=64x64:d=4', '-pix_fmt', 'yuv420p', video)
  ff('-f', 'lavfi', '-i', 'sine=f=300:d=4:r=48000', '-af', "volume='if(lt(t,2),0.8,6.4)':eval=frame", '-c:a', 'pcm_f32le', wav) // 0.1, then 0.8
  const args = remuxArgs(video, [{ file: 'a.wav', path: wav, start: 0, volume: 3 }], out)
  expect(args.join(' ')).toContain('alimiter')
  expect(remuxArgs(video, [{ file: 'a.wav', path: wav, start: 0, volume: 1 }], out).join(' ')).not.toContain('alimiter')
  const mixed = join(dir, 'mix.wav')
  const filter = args[args.indexOf('-filter_complex') + 1]
  ff('-i', video, '-i', wav, '-filter_complex', filter, '-map', '[mix]', '-t', '4', '-c:a', 'pcm_f32le', mixed)
  const [file, app] = [pcm(mixed), limited(pcm(wav).map((v) => v * 3))]
  const top = (s: Float32Array, a: number, b: number) => s.subarray(a * 48000, b * 48000).reduce((m, v) => Math.max(m, Math.abs(v)), 0)
  for (const s of [file, app]) {
    expect(top(s, 0.5, 1.5)).toBeCloseTo(0.3, 1)
    expect(top(s, 0, 3.9)).toBeLessThan(0.97)
    expect(top(s, 2.5, 3.5)).toBeGreaterThan(0.9)
  }
  let off = 0
  for (let i = 24_000; i < 180_000; i++) off = Math.max(off, Math.abs(file[i] - app[i]))
  expect(off).toBeLessThan(0.005)
})
