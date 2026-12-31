import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { placedSounds } from '../renderer/viewer/sounds'
import { audioInputs, filterFromFile, readRange, remuxArgs, type AudioInput } from './mix'
import { ffmpegVersion } from './setup-checks'

// Real ffmpeg, as Export runs it. CI installs it before Vitest; a machine without it skips these, CI never does.
const skip = !process.env.CI && !!spawnSync('ffmpeg', ['-version'], { windowsHide: true }).error
// The timeout turns a mix that never ends (no -shortest after apad) into a failure, not a hung run.
const ff = (args: string[]) => execFileSync('ffmpeg', args, { windowsHide: true, stdio: 'pipe', timeout: 20_000 })
const codecs = (file: string) =>
  (JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-of', 'json', file], { encoding: 'utf8' })).streams as { codec_name: string }[]).map(
    (s) => s.codec_name,
  )
const duration = (file: string, stream: string) =>
  Number(execFileSync('ffprobe', ['-v', 'error', '-select_streams', stream, '-show_entries', 'stream=duration', '-of', 'csv=p=0', file], { encoding: 'utf8' }))
// Loudest sample in dBFS between from and to seconds of file's audio; -Infinity for digital silence.
function peak(file: string, from: number, to: number) {
  const { stderr } = spawnSync('ffmpeg', ['-hide_banner', '-i', file, '-map', '0:a', '-af', `atrim=${from}:${to},volumedetect`, '-f', 'null', '-'], {
    encoding: 'utf8',
    windowsHide: true,
  })
  const db = /max_volume: (\S+) dB/.exec(stderr)?.[1]
  if (!db) throw new Error(`no volumedetect output: ${stderr.slice(-300)}`)
  return db === '-inf' ? -Infinity : Number(db)
}

let dir: string
let video: string // 3 s of H.264 at 30 fps, no audio: what the renderer hands main
const mixInto = (name: string, audio: Omit<AudioInput, 'path'>[]) => {
  const out = join(dir, name)
  ff(remuxArgs(video, audio.map((a): AudioInput => ({ path: join(dir, a.file), ...a })), out))
  return out
}
beforeAll(() => {
  if (skip) return
  dir = mkdtempSync(join(tmpdir(), 'kapecut-mix-'))
  video = join(dir, 'encoded.mp4')
  ff(['-v', 'error', '-f', 'lavfi', '-i', 'color=c=black:s=64x64:r=30:d=3', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', video])
  // lavfi's sine peaks at 1/8 of full scale: -18 dBFS.
  ff(['-v', 'error', '-f', 'lavfi', '-i', 'sine=frequency=1000:duration=0.5', join(dir, 'tone.wav')])
  ff(['-v', 'error', '-f', 'lavfi', '-i', 'sine=frequency=500:duration=10:sample_rate=22050', join(dir, 'long.wav')])
  ff(['-v', 'error', '-f', 'lavfi', '-i', 'sine=frequency=1000:duration=0.5,pan=stereo|c0=c0|c1=c0', join(dir, 'stereo.wav')])
  ff(['-v', 'error', '-f', 'lavfi', '-i', "sine=frequency=1000:duration=3,volume='if(between(t,1,2),0,1)':eval=frame", join(dir, 'gap.wav')])
  // 5.1 with sound only in the back left channel.
  ff(['-v', 'error', '-f', 'lavfi', '-i', 'sine=frequency=1000:duration=0.5,pan=5.1|c4=c0', join(dir, 'surround.wav')])
}, 30_000)
afterAll(() => dir && rmSync(dir, { recursive: true, force: true }))

describe.skipIf(skip)('remuxArgs', () => {
  it('with no audio writes video only, as before', () => {
    const out = join(dir, 'silent.mp4')
    ff(remuxArgs(video, [], out))
    expect(codecs(out)).toEqual(['h264'])
  })

  it('places a file at its start and volume in one AAC track as long as the video', () => {
    const out = mixInto('one.mp4', [{ file: 'tone.wav', start: 1, volume: 0.5 }])
    expect(codecs(out)).toEqual(['h264', 'aac'])
    expect(duration(out, 'a:0')).toBeCloseTo(duration(out, 'v:0'), 1)
    expect(peak(out, 0, 0.9)).toBeLessThan(-60) // silent before its start
    expect(peak(out, 1.05, 1.45)).toBeCloseTo(-18 - 6, 0) // volume 0.5 = -6 dB
    expect(peak(out, 1.6, 3)).toBeLessThan(-60) // and after it ends
  }, 30_000)

  it('plays only the piece a file is cut to, at its start, and what was cut off is silent', () => {
    // 1 s of tone, 1 s of silence, 1 s of tone: cut to 0.5-2.5 the silence is in the middle.
    const out = mixInto('cut.mp4', [{ file: 'gap.wav', start: 0.5, volume: 1, from: 0.5, to: 2.5 }])
    expect(peak(out, 0, 0.45)).toBeLessThan(-60)
    expect(peak(out, 0.55, 0.95)).toBeCloseTo(-18, 0)
    expect(peak(out, 1.05, 1.95)).toBeLessThan(-50)
    expect(peak(out, 2.05, 2.45)).toBeCloseTo(-18, 0)
    expect(peak(out, 2.55, 3)).toBeLessThan(-60)
  }, 30_000)

  it('fades in a straight line, to the end of the piece that plays; the file\'s length says where that is', () => {
    const out = mixInto('fade.mp4', [{ file: 'long.wav', start: 0, volume: 1, from: 8, fadeIn: 1, fadeOut: 1, length: 10 }])
    expect(peak(out, 0, 0.02)).toBeLessThan(-18 - 30)
    expect(peak(out, 0.49, 0.51)).toBeCloseTo(-18 - 6, 0)
    expect(peak(out, 0.98, 1.02)).toBeCloseTo(-18, 0)
    expect(peak(out, 1.49, 1.51)).toBeCloseTo(-18 - 6, 0)
    expect(peak(out, 1.74, 1.76)).toBeCloseTo(-18 - 12, 0)
    expect(peak(out, 2.05, 3)).toBeLessThan(-60)
  }, 30_000)

  it('follows the volume points, 200 of them too, and a muted sound is silent', () => {
    // Loud and near silent by turns every 0.05 s, each for the two middle quarters of its turn.
    const points = Array.from({ length: 200 }, (_, i) => ({ time: i * 0.025 + 0.006 * (i % 2 ? 1 : 0), volume: Math.floor((i + 1) / 2) % 2 ? 0.1 : 1 }))
    const out = mixInto('points.mp4', [{ file: 'long.wav', start: 0, volume: 0.3, points, length: 10 }, { file: 'tone.wav', start: 0, volume: 1, muted: true }])
    for (const at of [0, 60, 100]) {
      const turn = at * 0.025
      expect(peak(out, turn + 0.002, turn + 0.022)).toBeGreaterThan(-20)
      expect(peak(out, turn + 0.035, turn + 0.045)).toBeLessThan(-28)
    }
    const slope = mixInto('slope.mp4', [{ file: 'long.wav', start: 0, volume: 1, points: [{ time: 0.5, volume: 1 }, { time: 2.5, volume: 0 }], length: 10 }])
    expect(peak(slope, 1.49, 1.51)).toBeCloseTo(-18 - 6, 0)
    expect(peak(slope, 2.6, 3)).toBeLessThan(-60)
    // Windows takes 32767 characters in all.
    expect(remuxArgs('a.mp4', [{ file: 'long.wav', path: 'long.wav', start: 0, volume: 1, points, length: 10 }], 'b.mp4').join(' ').length).toBeLessThan(16_000)
    expect(peak(mixInto('muted.mp4', [{ file: 'tone.wav', start: 0, volume: 1, muted: true }]), 0, 3)).toBeLessThan(-60)
  }, 30_000)

  it('a mix longer than Windows takes on a command line comes from a file, and sounds as it did', () => {
    // Four sounds of 200 points: loud for the first second, then near silent, as each has it.
    const points = Array.from({ length: 200 }, (_, i) => ({ time: i * 0.0151234, volume: i * 0.0151234 < 1 ? 0.25 + (i % 7) * 0.000123 : 0.01 + (i % 7) * 0.000123 }))
    const audio = Array.from({ length: 4 }, (): AudioInput => ({ file: 'long.wav', path: join(dir, 'long.wav'), start: 0, volume: 1, points, length: 10 }))
    const args = remuxArgs(video, audio, join(dir, 'file.mp4'))
    expect(args.join(' ').length).toBeGreaterThan(32_767)
    const file = join(dir, 'filter.txt')
    const long = filterFromFile(args, ffmpegVersion(ff(['-version']).toString())!, file)
    expect(long.args.join(' ').length).toBeLessThan(2_000)
    writeFileSync(file, long.filter!)
    ff(long.args)
    expect(peak(join(dir, 'file.mp4'), 0.1, 0.9)).toBeCloseTo(-18, 0) // four at a quarter
    expect(peak(join(dir, 'file.mp4'), 1.2, 2.8)).toBeLessThan(-40)
  }, 30_000)

  it('the two halves of a split are the whole again, to the sample', () => {
    const at = 1.2345678
    const pcm = (file: string) => execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-f', 's16le', '-'], { maxBuffer: 1 << 24 })
    const whole = pcm(mixInto('whole.mp4', [{ file: 'long.wav', start: 0.1, volume: 1 }]))
    const halves = pcm(mixInto('halves.mp4', [{ file: 'long.wav', start: 0.1, volume: 1, to: at }, { file: 'long.wav', start: 0.1 + at, volume: 1, from: at }]))
    let most = 0
    for (let i = 0; i < whole.length; i += 2) most = Math.max(most, Math.abs(whole.readInt16LE(i) - halves.readInt16LE(i)))
    expect(most).toBeLessThan(400) // of 4096: a sample out of place at most, a click would be all of it
  }, 30_000)

  it('a cut past the end of its file plays nothing, and the others still play', () => {
    const none = { file: 'tone.wav', start: 0, volume: 1, from: 2, length: 0.5 }
    expect(peak(mixInto('none.mp4', [none, { file: 'tone.wav', start: 1, volume: 1 }]), 1.05, 1.45)).toBeCloseTo(-18, 0)
    expect(peak(mixInto('nothing.mp4', [none]), 0, 3)).toBeLessThan(-60)
  }, 30_000)

  it('mixes several files, mono or stereo, each at its own volume', () => {
    const out = mixInto('three.mp4', [
      { file: 'tone.wav', start: 0, volume: 1 },
      { file: 'stereo.wav', start: 1, volume: 1 },
      { file: 'tone.wav', start: 2, volume: 0.25 },
    ])
    expect(codecs(out)).toEqual(['h264', 'aac'])
    expect(peak(out, 0.05, 0.45)).toBeCloseTo(-18, 0) // mono at full level, as the editor plays it
    expect(peak(out, 1.05, 1.45)).toBeCloseTo(-18, 0)
    expect(peak(out, 2.05, 2.45)).toBeCloseTo(-18 - 12, 0)
  }, 30_000)

  it('folds a surround channel into its side at 0.707 (-3 dB), as WebAudio does', () => {
    const out = mixInto('surround.mp4', [{ file: 'surround.wav', start: 0, volume: 1 }])
    const left = spawnSync('ffmpeg', ['-hide_banner', '-i', out, '-af', 'atrim=0.05:0.45,pan=mono|c0=c0,volumedetect', '-f', 'null', '-'], { encoding: 'utf8' }).stderr
    expect(Number(/max_volume: (\S+) dB/.exec(left)?.[1])).toBeCloseTo(-18 - 3, 0)
    expect(peak(out, 0.05, 0.45)).toBeCloseTo(-21, 0) // and nothing louder on the right
  }, 30_000)

  it('cuts a file that outlasts the video at the video end', () => {
    const out = mixInto('long.mp4', [{ file: 'long.wav', start: 0, volume: 1 }])
    expect(duration(out, 'a:0')).toBeCloseTo(3, 1)
  }, 30_000)

  it('cuts the sound to a range of the film, on the sample its first Frame starts at', () => {
    // The video is the range's own 3 s; in the film the tone is on from 2 to 2.5 s, so 0.5 to 1 s into a range from 1.5 s.
    const out = join(dir, 'range.mp4')
    ff(remuxArgs(video, [{ file: 'tone.wav', path: join(dir, 'tone.wav'), start: 2, volume: 1 }], out, { start: 1.5, end: 4.5 }))
    expect(duration(out, 'a:0')).toBeCloseTo(3, 1)
    expect(peak(out, 0, 0.47)).toBeLessThan(-60)
    expect(peak(out, 0.5, 0.53)).toBeCloseTo(-18, 0)
    expect(peak(out, 0.9, 0.98)).toBeCloseTo(-18, 0)
    expect(peak(out, 1.05, 3)).toBeLessThan(-60)
    // One that began before the range is on from its first sample.
    ff(remuxArgs(video, [{ file: 'long.wav', path: join(dir, 'long.wav'), start: 0, volume: 1 }], out, { start: 1.5, end: 4.5 }))
    expect(peak(out, 0, 0.03)).toBeCloseTo(-18, 0)
  }, 30_000)

  it('gives a silent track as long as the video when the only file starts after the video ends', () => {
    for (const start of [5, 1e18]) {
      const out = mixInto('late.mp4', [{ file: 'tone.wav', start, volume: 1 }])
      expect(duration(out, 'a:0')).toBeCloseTo(3, 1)
      expect(peak(out, 0, 3)).toBeLessThan(-60)
    }
  }, 30_000)
})

it('takes a range of plain numbers in order, or none', () => {
  expect(readRange(undefined)).toBeUndefined()
  expect(readRange({ start: 1, end: 2 })).toEqual({ start: 1, end: 2 })
  for (const bad of [null, {}, { start: '0,amovie=x', end: 2 }, { start: 2, end: 2 }, { start: -1, end: 2 }, { start: 0, end: Infinity }]) expect(() => readRange(bad)).toThrow('The range to export')
})

describe.skipIf(skip)('audioInputs', () => {
  it('resolves each file inside the Project folder', async () => {
    expect(await audioInputs(dir, [{ file: 'tone.wav', start: 0.5, volume: 0.6 }])).toEqual([{ file: 'tone.wav', path: join(dir, 'tone.wav'), start: 0.5, volume: 0.6 }])
  })

  it('stops at a missing file and names it', async () => {
    await expect(audioInputs(dir, [{ file: 'tone.wav', start: 0, volume: 1 }, { file: 'gone.wav', start: 1, volume: 1 }])).rejects.toThrow(
      'Audio file gone.wav is missing from the Project',
    )
  })

  it('names the clip of the user when its copy at another speed is gone, never a file KapeCut made itself', async () => {
    const [piece] = placedSounds([{ file: 'footage/holiday.voice.flac', scene: 'a.html', start: 0, volume: 1, paced: true }], [{ file: 'a.html', start: 0, play: { from: 0, end: 2, speed: 2, len: 1, frames: 30, toEnd: true } }])
    const why = await audioInputs(dir, [piece]).then(() => '', (e: Error) => e.message)
    expect(why).toContain('The sound of holiday at another speed')
    expect(why).not.toContain('.kapecut')
  })

  it('refuses a file outside the Project folder', async () => {
    for (const file of ['../tone.wav', '.', 'a\\..\\..\\tone.wav'])
      await expect(audioInputs(dir, [{ file, start: 0, volume: 1 }])).rejects.toThrow('must be inside the Project folder')
  })

  it("refuses a clip's voice that was not given its place in the film (ADR 0017)", async () => {
    await expect(audioInputs(dir, [{ file: 'tone.wav', scene: 'a.html', start: 0, volume: 1 }])).rejects.toThrow('Audio file tone.wav has no place in the film yet')
  })

  it('refuses anything but numbers for start and volume, which go into the filter string', async () => {
    for (const bad of [{ start: '0,amovie=x', volume: 1 }, { start: 0, volume: '1[x]' }, { start: -1, volume: 1 }, { start: 0, volume: 4 }, { start: NaN, volume: 1 }])
      await expect(audioInputs(dir, [{ file: 'tone.wav', ...bad }])).rejects.toThrow('bad start or volume')
    for (const bad of [{ from: '0,x' }, { from: 1, to: 1 }, { fadeOut: -1 }, { length: '1' }, { length: Infinity }])
      await expect(audioInputs(dir, [{ file: 'tone.wav', start: 0, volume: 1, ...bad }])).rejects.toThrow('Audio file tone.wav')
    await expect(audioInputs(dir, 'tone.wav')).rejects.toThrow()
    await expect(audioInputs(dir, [{ start: 0, volume: 1 }])).rejects.toThrow('Audio must list {file, start, volume}')
  })
})

describe('filterFromFile', () => {
  const args = (filter: string) => ['-i', 'a.mp4', '-filter_complex', filter, 'b.mp4']
  const long = 'x'.repeat(20_000)
  const option = (version: string) => filterFromFile(args(long), version, 'f.txt').args[2]

  it('asks for the file as that ffmpeg takes it: a new way from 7 on, and the old way is gone by 9', () => {
    for (const v of ['7.0', '7.1.1-full_build-www.gyan.dev', 'n7.0.2', '8.0', '9.1', '10.0', 'unknown']) expect([v, option(v)]).toEqual([v, '-/filter_complex'])
    for (const v of ['4.4', '4.4.2-0ubuntu0.22.04.1', '5.1', '6.1.1-3ubuntu5', 'n6.1']) expect([v, option(v)]).toEqual([v, '-filter_complex_script'])
    // Builds of a day, by their date or their count of changes.
    for (const v of ['2025-03-01-git-1234567-full_build', 'N-118000-gabcdef']) expect([v, option(v)]).toEqual([v, '-/filter_complex'])
    for (const v of ['2023-01-05-git-1234567', 'N-109000-gabcdef']) expect([v, option(v)]).toEqual([v, '-filter_complex_script'])
  })

  it('leaves a short filter, and a video with no sound, on the command line', () => {
    expect(filterFromFile(args('[0:a]anull'), '9.1', 'f.txt')).toEqual({ args: args('[0:a]anull') })
    expect(filterFromFile(['-i', 'a.mp4', 'b.mp4'], '9.1', 'f.txt')).toEqual({ args: ['-i', 'a.mp4', 'b.mp4'] })
    expect(filterFromFile(args(long), '9.1', 'f.txt')).toEqual({ args: ['-i', 'a.mp4', '-/filter_complex', 'f.txt', 'b.mp4'], filter: long })
  })
})
