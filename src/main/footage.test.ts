import { execFileSync, spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { ALL_FORMATS, BufferSource, EncodedPacketSink, Input } from 'mediabunny'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeAll, describe, expect, test } from 'vitest'
import { readBrief } from './brief'
import type { Taken } from '../renderer/footage/footage'
import { moveClip, readAssets, readFootage, removeFootage, setVoice, takeFootage, type Clip, type FootageProgress } from './footage'
import { canHold, hold } from '../e2e/hold-file'
import { ownCopy } from './owned-writes'
import { listFiles } from './project-files'

const temp = (name: string) => mkdtempSync(join(tmpdir(), `kapecut-${name}-`))
const skip = !process.env.CI && !!spawnSync('ffmpeg', ['-version'], { windowsHide: true }).error

describe.skipIf(skip)('taking the clips of the user', { timeout: 60_000 }, () => {
  const src = temp('footage-src')
  const at = (f: string) => join(src, f)
  const ff = (...args: string[]) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args], { timeout: 60_000 })
  const h264 = ['-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p']
  /** Black with one white picture, silence with one click, at each whole second. */
  const flashes = (rate: string, seconds: number) => [
    '-f', 'lavfi', '-i', `color=black:s=64x48:r=${rate}:d=${seconds},drawbox=c=white:t=fill:enable='lt(mod(t+0.0001,1),1/30)'`,
    '-f', 'lavfi', '-i', `aevalsrc='if(lt(mod(t,1),0.005),0.8,0)':s=48000:d=${seconds}`,
  ]
  /** When a sound clicks, in seconds of the file by its samples: how the app and the Export both count. */
  const clicks = (file: string) => {
    const pcm = execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-ac', '1', '-ar', '48000', '-f', 's16le', '-'], { maxBuffer: 1 << 28 })
    const found: number[] = []
    for (let i = 0, last = -Infinity; i < pcm.length / 2; i++) {
      if (Math.abs(pcm.readInt16LE(2 * i)) < 3000) continue
      if (i - last > 4800) found.push(i / 48000)
      last = i
    }
    return found
  }
  const run = async (project: string, paths: string[], o: { signal?: AbortSignal; progress?: (p: FootageProgress) => void; check?: Parameters<typeof takeFootage>[2]['check']; room?: () => Promise<number> } = {}) =>
    (await takeFootage(project, paths, { signal: new AbortController().signal, progress: () => {}, check: async () => ({ width: 64, height: 48, seconds: 3 }), ...o })) as Taken & { added: Clip[] }
  const inside = (project: string) => (existsSync(join(project, 'footage')) ? readdirSync(join(project, 'footage')).sort() : [])
  /** What is in the hidden folder but the list and the waves of the voices. */
  const left = (project: string) => (existsSync(join(project, '.kapecut')) ? readdirSync(join(project, '.kapecut')).filter((f) => f !== 'footage.json' && f !== 'waves') : [])

  beforeAll(() => {
    ff(...flashes('30', 3), ...h264, '-c:a', 'aac', at('talk.mp4'))
    ff('-i', at('talk.mp4'), '-an', '-c', 'copy', at('quiet.mp4'))
    ff('-i', at('talk.mp4'), '-vn', '-c', 'copy', at('sound.m4a'))
    ff('-f', 'lavfi', '-i', 'color=red:s=32x32', '-frames:v', '1', at('photo.jpg'))
    ff('-i', at('talk.mp4'), '-c', 'copy', at('stream.ts'))
    // A stream in pieces, as a site sends it: its times are those of the whole stream.
    ff(...flashes('30', 9), ...h264, '-g', '90', '-c:a', 'aac', '-f', 'hls', '-hls_time', '3', '-hls_segment_type', 'fmp4', '-hls_playlist_type', 'vod', at('all.m3u8').replaceAll('\\', '/')) // its pieces go beside it only by a path with these
    writeFileSync(at('text.mp4'), 'only words')
    writeFileSync(at('empty.mov'), '')
    writeFileSync(at('half.mp4'), readFileSync(at('talk.mp4')).subarray(0, 2000))
  })

  test('a clip is copied in with its voice beside it, and the original is not touched', async () => {
    const project = temp('project')
    const before = [statSync(at('talk.mp4')).mtimeMs, readFileSync(at('talk.mp4'))]
    const got = await run(project, [at('talk.mp4')])
    const clip = { file: 'footage/talk.mp4', voice: 'footage/talk.voice.flac', name: 'talk.mp4', seconds: 3, width: 64, height: 48 }
    expect(got).toEqual({ added: [clip], already: [], refused: [], stopped: false })
    expect(await listFiles(project)).toEqual(['footage/talk.mp4', 'footage/talk.voice.flac'])
    expect(readFileSync(join(project, 'footage/talk.mp4'))).toEqual(before[1])
    expect([statSync(at('talk.mp4')).mtimeMs, readFileSync(at('talk.mp4'))]).toEqual(before)
    expect(await readFootage(project)).toEqual([clip])
    expect(left(project)).toEqual([])
    for (const file of [clip.file, clip.voice]) expect(ownCopy(join(project, file)), file).toBe(true) // not the Agent's work
  })

  test('a clip without sound has no voice', async () => {
    const project = temp('project')
    const { added } = await run(project, [at('quiet.mp4')])
    expect(added).toMatchObject([{ file: 'footage/quiet.mp4', voice: null }])
    expect(inside(project)).toEqual(['quiet.mp4'])
  })

  test('second 0 of the voice is second 0 of the picture, whatever times the file has', async () => {
    const project = temp('project')
    ff('-ss', '0.5', '-i', at('talk.mp4'), '-c', 'copy', at('trimmed.mov')) // the first half second is still in the file
    ff('-itsoffset', '0.4', '-i', at('talk.mp4'), '-i', at('talk.mp4'), '-map', '1:v', '-map', '0:a', '-c', 'copy', at('late.mp4'))
    ff('-i', at('talk.mp4'), '-c', 'copy', at('box.mkv'))
    const wanted: Record<string, number[]> = { 'trimmed.mov': [0.5, 1.5], 'late.mp4': [0.4, 1.4, 2.4], 'box.mkv': [0, 1, 2] }
    const { added } = await run(project, Object.keys(wanted).map(at))
    expect(added).toHaveLength(3)
    for (const { name, voice } of added) {
      const heard = clicks(join(project, voice!))
      expect(heard, name).toHaveLength(wanted[name].length)
      heard.forEach((t, i) => expect(Math.abs(t - wanted[name][i]), `${name}: ${heard}`).toBeLessThan(0.005))
    }
  })

  test('a hole in the sound stays a hole, so what comes after it is in step', async () => {
    const project = temp('project')
    // Every sound packet from 1.2 to 1.7 s is gone, as when a phone drops some.
    ff('-i', at('talk.mp4'), '-c', 'copy', '-bsf:a', "noise=drop='between(pts*tb,1.2,1.7)'", at('hole.mkv'))
    const { added } = await run(project, [at('hole.mkv')])
    const heard = clicks(join(project, added[0].voice!))
    expect(Math.abs(heard.at(-1)! - 2), String(heard)).toBeLessThan(0.01)
  })

  test('what cannot be used is named with the reason, and the others go on', async () => {
    const project = temp('project')
    const got = await run(project, [at('text.mp4'), at('empty.mov'), at('half.mp4'), at('gone.mp4'), at('talk.mp4')])
    expect(got.added.map((c) => c.name)).toEqual(['talk.mp4'])
    expect(got.refused).toEqual([
      { name: 'text.mp4', why: 'it is not a video, picture, sound or font' },
      { name: 'empty.mov', why: 'it is empty' },
      { name: 'half.mp4', why: 'it is broken or not complete' },
      { name: 'gone.mp4', why: 'it is not there any more' },
    ])
    // Only a video can be followed.
    for (const [name, why] of [['sound.m4a', 'it has only sound, no picture'], ['photo.jpg', 'it is a picture, not a video']]) expect((await follow(project, at(name))).refused).toEqual([{ name, why }])
    expect(inside(project)).toEqual(['talk.mp4', 'talk.voice.flac'])
    expect(left(project)).toEqual([])
  })

  /** What ffprobe says of the picture in a file, and when each of its pictures starts, read as the app reads it. */
  const picture = async (file: string) => {
    const { streams } = JSON.parse(String(execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=codec_name,pix_fmt,width,height,color_space,color_transfer,color_primaries:stream_side_data=rotation', '-of', 'json', file])))
    const track = await new Input({ source: new BufferSource(readFileSync(file)), formats: ALL_FORMATS }).getPrimaryVideoTrack()
    const times: number[] = []
    for await (const packet of new EncodedPacketSink(track!).packets()) times.push(packet.timestamp)
    return { ...streams[0], times: times.sort((a, b) => a - b) }
  }
  /** An app that plays only what KapeCut made ready. */
  const plays = (asked: string[] = []) => async (file: string) => {
    asked.push(file)
    if (!/ready\.mp4$/.test(file)) throw new Error('KapeCut cannot play this kind of video')
    return { width: 48, height: 64, seconds: 3 }
  }

  test('one the app cannot play is made ready: upright, plain colours, every picture at its own time', async () => {
    const project = temp('project')
    // As a phone writes it: HEVC, 10 bit HLG, turned, uneven times, and a start that is not 0.
    ff(...flashes('30', 3), '-vf', "select='eq(n,0)+eq(mod(n,30),0)+gt(random(1),0.4)',format=yuv420p10le", '-fps_mode', 'vfr', '-c:v', 'libx265', '-x265-params', 'log-level=error:colorprim=bt2020:transfer=arib-std-b67:colormatrix=bt2020nc', '-color_primaries', 'bt2020', '-color_trc', 'arib-std-b67', '-colorspace', 'bt2020nc', '-tag:v', 'hvc1', '-c:a', 'aac', at('flat.mov'))
    ff('-display_rotation', '90', '-i', at('flat.mov'), '-c', 'copy', at('phone.mov'))
    const [asked, says]: [string[], FootageProgress[]] = [[], []]
    const got = await run(project, [at('phone.mov')], { check: plays(asked), progress: (p) => says.push(p) })
    expect(got.refused).toEqual([])
    expect(got.added).toEqual([{ file: 'footage/phone.mp4', voice: 'footage/phone.voice.flac', name: 'phone.mov', seconds: 3, width: 48, height: 64 }])
    const [was, is] = [await picture(at('phone.mov')), await picture(join(project, 'footage/phone.mp4'))]
    expect(is).toMatchObject({ codec_name: 'h264', pix_fmt: 'yuv420p', width: 48, height: 64, color_space: 'bt709', color_transfer: 'bt709', color_primaries: 'bt709' })
    expect(is.side_data_list).toBeUndefined()
    expect(is.times).toHaveLength(was.times.length)
    is.times.forEach((t: number, i: number) => expect(Math.abs(t - was.times[i]), `picture ${i}`).toBeLessThan(0.002))
    expect(clicks(join(project, 'footage/phone.voice.flac')).map((t) => Math.round(t * 100) / 100)).toEqual([0, 1, 2])
    expect(asked).toHaveLength(2)
    expect(says.some((p) => p.making)).toBe(true)
    expect(says.map((p) => p.done)).toEqual(says.map((p) => p.done).sort((a, b) => a - b))
    expect(left(project)).toEqual([])
  })

  test('kinds the app has no reader for are made ready too, picture and voice from the same second 0', async () => {
    const project = temp('project')
    ff('-i', at('talk.mp4'), '-c:v', 'mpeg4', '-c:a', 'pcm_s16le', at('old.avi'))
    ff('-i', at('talk.mp4'), '-c:v', 'wmv2', '-c:a', 'wmav2', at('old.wmv'))
    ff('-i', at('talk.mp4'), '-c:v', 'mpeg2video', '-c:a', 'mp2', at('old.mpg'))
    const names = ['stream.ts', 'old.avi', 'old.wmv', 'old.mpg']
    const got = await run(project, names.map(at), { check: plays() })
    expect(got.refused).toEqual([])
    expect(got.added.map((c) => c.name)).toEqual(names)
    for (const { file, voice, name } of got.added) {
      const { times } = await picture(join(project, file))
      const white = execFileSync('ffmpeg', ['-v', 'error', '-i', join(project, file), '-fps_mode', 'passthrough', '-vf', 'scale=1:1:flags=area,format=gray', '-f', 'rawvideo', '-'])
      const flash = [...white].flatMap((v, i) => (v > 128 && !(white[i - 1] > 128) ? [times[i]] : []))
      const heard = clicks(join(project, voice!))
      expect(flash, name).toHaveLength(3)
      expect(heard.length, name).toBeGreaterThan(1) // some lose the very first moment of their sound
      for (const t of heard) expect(Math.min(...flash.map((f) => Math.abs(f - t))), `${name}: ${flash} and ${heard}`).toBeLessThan(1 / 30) // a stream.ts cannot say that its AAC sound starts 21 ms early
    }
  })

  /** The length of a clip as openVideo (kc-video.ts) reads it. */
  const asOpened = (project: string) => async (file: string) => {
    const track = await new Input({ source: new BufferSource(readFileSync(join(project, file))), formats: ALL_FORMATS }).getPrimaryVideoTrack()
    return { width: await track!.getDisplayWidth(), height: await track!.getDisplayHeight(), seconds: await track!.computeDuration() }
  }

  test('a clip whose sound cannot be read comes in without a voice, and that is said', async () => {
    const project = temp('project')
    const b = readFileSync(at('talk.mp4'))
    const esds = b.indexOf('esds', b.indexOf('soun'))
    const kind = b.indexOf(0x40, esds + 8) // 0x40: AAC
    expect(b[kind - 5]).toBe(4)
    b[kind] = 0xfe // a sound nobody has a decoder for, as an older ffmpeg has none for xHE-AAC
    b.write('zz4a', b.indexOf('mp4a', b.indexOf('soun')))
    writeFileSync(at('odd-sound.mp4'), b)
    const got = await run(project, [at('odd-sound.mp4')])
    expect(got).toMatchObject({ added: [{ file: 'footage/odd-sound.mp4', voice: null }], refused: [], unheard: [{ name: 'odd-sound.mp4', part: false }] })
    expect(inside(project)).toEqual(['odd-sound.mp4'])
    expect(await readFootage(project)).toEqual(got.added)
    // Unless it is the disk that is full by then.
    let asked = 0
    const full = await run(temp('project'), [at('odd-sound.mp4')], { room: async () => (asked++ ? 1000 : 1e12) })
    expect(full).toMatchObject({ added: [], refused: [{ name: 'odd-sound.mp4', why: 'the disk is full. Make some room, then add it again' }] })
  })

  test('of a sound with damage in it what can be read stays, and that is said', async () => {
    const project = temp('project')
    ff('-i', at('quiet.mp4'), '-f', 'lavfi', '-i', 'sine=d=3', '-c:v', 'copy', '-c:a', 'aac', at('hum.mp4'))
    ff('-i', at('hum.mp4'), '-c', 'copy', '-bsf:a', 'noise=amount=20', at('scratched.mp4'))
    const got = await run(project, [at('scratched.mp4')])
    expect(got).toMatchObject({ added: [{ voice: 'footage/scratched.voice.flac' }], refused: [], unheard: [{ name: 'scratched.mp4', part: true }] })
    expect(inside(project)).toEqual(['scratched.mp4', 'scratched.voice.flac'])
  })

  test('a clip whose sound track is empty has no voice', async () => {
    const project = temp('project')
    const b = readFileSync(at('talk.mp4'))
    const soun = b.indexOf('soun')
    for (const box of ['stts', 'stsc', 'stco']) b.writeUInt32BE(0, b.indexOf(box, soun) + 8)
    b.writeUInt32BE(0, b.indexOf('stsz', soun) + 12)
    writeFileSync(at('hollow.mp4'), b)
    const got = await run(project, [at('hollow.mp4')])
    expect(got).toEqual({ added: [expect.objectContaining({ voice: null })], already: [], refused: [], stopped: false }) // nothing was lost, so nothing is said
    expect(inside(project)).toEqual(['hollow.mp4'])
  })

  test('a clip cut out of a long recording is as long as what plays, its sound in step', async () => {
    const project = temp('project')
    const late = ['-c', 'copy', '-output_ts_offset']
    ff('-i', at('talk.mp4'), ...late, '10800', at('live.mp4'))
    ff('-i', at('talk.mp4'), ...late, '60', at('live.mkv'))
    writeFileSync(at('piece.mp4'), Buffer.concat(['init.mp4', 'all2.m4s'].map((f) => readFileSync(at(f)))))
    const got = await run(project, ['live.mp4', 'live.mkv', 'piece.mp4'].map(at), { check: asOpened(project) })
    expect(got.refused).toEqual([])
    for (const { name, file, voice, seconds } of got.added) {
      expect(Math.abs(seconds - 3), `${name}: ${seconds}`).toBeLessThan(0.05)
      expect((await picture(join(project, file))).times[0], name).toBeLessThan(0.05)
      const heard = clicks(join(project, voice!)).map((t) => t % 1).map((t) => Math.min(t, 1 - t))
      expect(heard.length, name).toBeGreaterThan(1)
      for (const t of heard) expect(t, `${name}: ${heard}`).toBeLessThan(0.03)
    }
  })

  test('a video by any name its first bytes may have is one: hev1 is no photo, and a piece of a stream begins its own way', async () => {
    const names = ['hev1.mp4', 'styp.mp4']
    for (const [name, at4, word] of [[names[0], 8, 'hev1'], [names[1], 4, 'styp']] as const) {
      const b = readFileSync(at('talk.mp4'))
      b.write(word, at4)
      writeFileSync(at(name), b)
    }
    writeFileSync(at('bare.mp4'), readFileSync(at('all2.m4s'))) // without the head that says what is in it
    const got = await run(temp('project'), [...names, 'bare.mp4'].map(at))
    expect(got.added.map((c) => c.name)).toEqual(names)
    expect(got.refused).toEqual([{ name: 'bare.mp4', why: 'it is broken or not complete' }])
  })

  test('one that does not play even then is refused with what the app says, and leaves nothing', async () => {
    const project = temp('project')
    const asked: string[] = []
    const check = async (file: string) => {
      asked.push(file)
      if (asked.length < 3) throw new Error('KapeCut cannot play this kind of video')
      return { width: 48, height: 64, seconds: 2.5 }
    }
    const got = await run(project, [at('quiet.mp4'), at('talk.mp4')], { check })
    expect(got.refused).toEqual([{ name: 'quiet.mp4', why: 'KapeCut cannot play this kind of video' }])
    expect(got.added).toMatchObject([{ name: 'talk.mp4', width: 48, height: 64, seconds: 2.5 }]) // as the app sees it: upright
    expect(asked.every((f) => f.startsWith('.kapecut/'))).toBe(true) // before it is in the Library
    expect(inside(project)).toEqual(['talk.mp4', 'talk.voice.flac'])
  })

  test('stopped while a clip is made ready: nothing is left', async () => {
    const project = temp('project')
    ff('-f', 'lavfi', '-i', 'testsrc2=s=1280x720:r=30:d=20', ...h264, at('long.mp4'))
    const stop = new AbortController()
    const got = await run(project, [at('long.mp4')], { signal: stop.signal, check: plays(), progress: (p) => p.making && p.done > 0.45 && stop.abort() })
    expect(got).toMatchObject({ added: [], refused: [], stopped: true })
    expect(readdirSync(project)).toEqual([])
  })

  test('no room for the copy that is made ready is said too, and leaves nothing', async () => {
    const project = temp('project')
    let asked = 0
    const got = await run(project, [at('quiet.mp4')], { check: plays(), room: async () => (asked++ ? 1000 : 1e12) })
    expect(got.refused).toEqual([{ name: 'quiet.mp4', why: 'the disk is full. Make some room, then add it again' }])
    expect(readdirSync(project)).toEqual([])
  })

  test('a clip with more than one sound track: all are heard, in time and never too loud; of several languages the first', async () => {
    const sine = (f: number, from: number, to: number) => ['-f', 'lavfi', '-i', `aevalsrc='if(between(t,${from},${to}),0.9*sin(2*PI*${f}*t),0)':s=48000:d=3`]
    const tracks = (name: string, ...more: string[]) => ff('-i', at('quiet.mp4'), '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=mono:d=3', ...sine(300, 1, 2), ...sine(310, 1.5, 2.5), '-map', '0:v', '-map', '1', '-map', '2', '-map', '3', '-c:v', 'copy', '-c:a', 'aac', ...more, at(name))
    tracks('tracks.mp4')
    tracks('tongues.mp4', '-metadata:s:a:0', 'language=eng', '-metadata:s:a:1', 'language=spa', '-metadata:s:a:2', 'language=fra')
    /** The loudest sample of each half second, 0 to 1. */
    const loud = (file: string) => {
      const pcm = execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-ac', '1', '-ar', '48000', '-f', 's16le', '-'], { maxBuffer: 1 << 28 })
      return Array.from({ length: 6 }, (_, k) => Math.max(...Array.from({ length: 20_000 }, (_, i) => Math.abs(pcm.readInt16LE(2 * (k * 24_000 + 2000 + i))) / 32768)))
    }
    const project = temp('project')
    const got = await run(project, [at('tracks.mp4'), at('tongues.mp4')])
    const [mixed, first] = got.added.map((c) => loud(join(project, (c as Clip).voice!)))
    expect(mixed.map((v) => v > 0.2)).toEqual([false, false, true, true, true, false])
    expect(Math.max(...mixed)).toBeGreaterThan(0.9)
    expect(Math.max(...mixed)).toBeLessThan(0.995)
    expect(Math.max(...first)).toBeLessThan(0.01)
  })

  test('a clip that is in the Project but does not play here, as after a move to another computer, is taken again and made ready', async () => {
    const project = temp('project')
    await run(project, [at('quiet.mp4')])
    const got = await run(project, [at('quiet.mp4')], { check: plays() })
    expect(got).toMatchObject({ already: [], added: [{ file: 'footage/quiet-2.mp4' }] })
    expect((await run(project, [at('quiet.mp4')], { check: async (f) => (f === 'footage/quiet-2.mp4' ? { width: 1, height: 1, seconds: 1 } : plays()(f)) })).already).toMatchObject([{ file: 'footage/quiet-2.mp4' }])
  })

  test('a folder gives its videos, also from folders in it; other files in it are passed over', async () => {
    const [project, folder] = [temp('project'), temp('clips')]
    mkdirSync(join(folder, 'day 2'))
    writeFileSync(join(folder, 'b.mp4'), readFileSync(at('quiet.mp4')))
    writeFileSync(join(folder, 'day 2', 'a.mp4'), readFileSync(at('talk.mp4')))
    writeFileSync(join(folder, 'notes.txt'), 'words')
    writeFileSync(join(folder, '.hidden.mp4'), readFileSync(at('talk.mp4')))
    symlinkSync(src, join(folder, 'link'), 'junction')
    const got = await run(project, [folder])
    expect(got.added.map((c) => c.name)).toEqual(['b.mp4', 'a.mp4'])
    expect(got.refused).toEqual([])
    const none = temp('none')
    expect((await run(project, [none])).refused).toEqual([{ name: none.split(/[\\/]/).pop(), why: 'there is no video, picture, sound or font in this folder' }])
  })

  test('names a Scene can use, never over a file that is there', async () => {
    const [project, other] = [temp('project'), temp('other')]
    writeFileSync(join(other, 'talk.mp4'), readFileSync(at('quiet.mp4')))
    writeFileSync(join(other, 'my #1 clip 100%.MP4'), readFileSync(at('quiet.mp4')))
    mkdirSync(join(project, 'footage'))
    writeFileSync(join(project, 'footage', 'talk.voice.flac'), 'mine')
    const got = await run(project, [at('talk.mp4'), join(other, 'talk.mp4'), join(other, 'my #1 clip 100%.MP4')])
    expect(got.added.map((c) => c.file)).toEqual(['footage/talk-2.mp4', 'footage/talk-3.mp4', 'footage/my-1-clip-100.mp4'])
    expect(readFileSync(join(project, 'footage', 'talk.voice.flac'), 'utf8')).toBe('mine')
  })

  test('the same clip again is not copied twice; one taken out of the folder is', async () => {
    const project = temp('project')
    const first = await run(project, [at('quiet.mp4')])
    const again = await run(project, [at('quiet.mp4')])
    expect(again).toMatchObject({ added: [], already: first.added })
    execFileSync(process.execPath, ['-e', 'require("fs").renameSync(process.argv[1], process.argv[2])', join(project, 'footage/quiet.mp4'), join(project, 'moved.mp4')])
    expect(await readFootage(project)).toEqual([])
    expect((await run(project, [at('quiet.mp4')])).added).toHaveLength(1)
  })

  test('progress goes up over all clips and says which one', async () => {
    const seen: FootageProgress[] = []
    await run(temp('project'), [at('talk.mp4'), at('quiet.mp4')], { progress: (p) => seen.push(p) })
    expect(seen.map((p) => p.done)).toEqual(seen.map((p) => p.done).sort((a, b) => a - b))
    expect(seen.at(-1)!.done).toBe(1)
    expect([...new Set(seen.map((p) => `${p.at} of ${p.of}: ${p.name}`))]).toEqual(['1 of 2: talk.mp4', '2 of 2: quiet.mp4'])
  })

  test('stopped: the clips that were done stay, nothing half is left', async () => {
    const project = temp('project')
    writeFileSync(at('big.mp4'), Buffer.concat([readFileSync(at('talk.mp4')), Buffer.alloc(64 * 2 ** 20)])) // junk at its end is no harm
    const stop = new AbortController()
    let halfWay = false
    const got = await run(project, [at('quiet.mp4'), at('big.mp4')], {
      signal: stop.signal,
      progress: (p) => p.at === 2 && p.done > 0.3 && !halfWay && ((halfWay = true), stop.abort()),
    })
    expect(halfWay).toBe(true)
    expect(got).toMatchObject({ added: [{ name: 'quiet.mp4' }], refused: [], stopped: true })
    expect(inside(project)).toEqual(['quiet.mp4'])
    expect(left(project)).toEqual([])
  })

  test('stopped while the app looks at a clip, and before anything was copied', async () => {
    const project = temp('project')
    const stop = new AbortController()
    const got = await run(project, [at('quiet.mp4')], { signal: stop.signal, check: () => (stop.abort(), new Promise(() => {})) })
    expect(got).toMatchObject({ added: [], stopped: true })
    expect(existsSync(join(project, '.kapecut'))).toBe(false)
    expect(existsSync(join(project, 'footage'))).toBe(false)
  })

  test('no room on the disk is said before the copy, and stops there', async () => {
    const project = temp('project')
    const got = await run(project, [at('quiet.mp4'), at('talk.mp4')], { room: async () => 1000 })
    expect(got.added).toEqual([])
    expect(got.refused.map((r) => r.why)).toEqual(['the disk is full. Make some room, then add it again', 'the disk is full. Make some room, then add it again'])
    expect(readdirSync(project)).toEqual([])
  })

  test('what a killed KapeCut left half way is gone at the next clip', async () => {
    const project = temp('project')
    mkdirSync(join(project, '.kapecut', 'footage-new-1-1'), { recursive: true })
    writeFileSync(join(project, '.kapecut', 'footage-new-1-1', 'x.mp4'), 'half')
    await run(project, [at('quiet.mp4')])
    expect(left(project)).toEqual([])
  })

  test('a clip taken out goes to the trash with its voice, and only one that is on the list', async () => {
    const project = temp('project')
    await run(project, [at('talk.mp4'), at('quiet.mp4')])
    writeFileSync(join(project, 'mine.mp4'), 'mine')
    const binned: string[] = []
    const trash = async (path: string) => void binned.push(path)
    await expect(removeFootage(project, 'mine.mp4', trash)).rejects.toThrow('not one of your clips')
    await removeFootage(project, 'footage/talk.mp4', trash)
    expect(binned).toEqual([join(project, 'footage/talk.mp4'), join(project, 'footage/talk.voice.flac')])
    expect((await readFootage(project)).map((c) => c.name)).toEqual(['quiet.mp4'])
  })

  test('a list anyone wrote names no file outside footage/', async () => {
    const project = temp('project')
    mkdirSync(join(project, '.kapecut'))
    writeFileSync(join(project, 'secret.mp4'), 'x')
    const clip = { voice: null, name: 'x', seconds: 1, width: 1, height: 1 }
    writeFileSync(join(project, '.kapecut', 'footage.json'), JSON.stringify({ version: 1, clips: [{ ...clip, file: 'footage/../secret.mp4' }, { ...clip, file: 'secret.mp4' }, null] }))
    expect(await readFootage(project)).toEqual([])
    writeFileSync(join(project, '.kapecut', 'footage.json'), 'broken')
    expect(await readFootage(project)).toEqual([])
  })

  // The video to follow (#115): the same copy, in the hidden folder.
  const follow = (project: string, path: string, more: object = {}) => run(project, [path], { into: 'follow', trash: async (p: string) => rmSync(p), ...more } as object)
  const followed = async (project: string) => (await readBrief(project))?.follow ?? null
  const hidden = (project: string) => (existsSync(join(project, '.kapecut', 'follow')) ? readdirSync(join(project, '.kapecut', 'follow')).sort() : [])

  test('the video to follow is kept out of the Library, and nothing in the Project says what it was called', async () => {
    const project = temp('project')
    const got = await follow(project, at('talk.mp4'))
    expect(got).toMatchObject({ refused: [], stopped: false })
    expect(await followed(project)).toEqual({ file: '.kapecut/follow/video.mp4', voice: '.kapecut/follow/video.voice.flac', seconds: 3, width: 64, height: 48 })
    expect(hidden(project)).toEqual(['video.mp4', 'video.voice.flac'])
    expect(await listFiles(project)).toEqual([])
    expect(await readFootage(project)).toEqual([])
    expect(readFileSync(join(project, '.kapecut', 'brief.json'), 'utf8')).not.toContain('talk')
  })

  test('another video to follow takes the place of the first once it is there; one that cannot be used leaves the first', async () => {
    const project = temp('project')
    await follow(project, at('talk.mp4'))
    expect((await follow(project, at('text.mp4'))).refused).toEqual([{ name: 'text.mp4', why: 'it is not a video' }])
    expect(hidden(project)).toEqual(['video.mp4', 'video.voice.flac'])
    await follow(project, at('quiet.mp4'))
    expect(await followed(project)).toMatchObject({ file: '.kapecut/follow/video-2.mp4', voice: null })
    expect(hidden(project)).toEqual(['video-2.mp4'])
  })

  test('one video is followed, of 10 minutes at most', async () => {
    const project = temp('project')
    await expect(run(project, [at('talk.mp4'), at('quiet.mp4')], { into: 'follow' } as object)).rejects.toThrow('one video')
    const day = temp('day')
    writeFileSync(join(day, 'a.mp4'), readFileSync(at('talk.mp4')))
    expect((await follow(project, day)).refused).toMatchObject([{ why: 'it is a folder. Pick one video' }])
    expect((await follow(project, at('talk.mp4'), { check: async () => ({ width: 64, height: 48, seconds: 700 }) })).refused).toMatchObject([{ why: 'it is over 10 minutes. Use a shorter video' }])
    expect(existsSync(join(project, '.kapecut'))).toBe(false)
  })

  test('a clip in the wrong box moves over with its voice: the same file, not a new copy, and its name comes back', async () => {
    const project = temp('project')
    await run(project, [at('talk.mp4'), at('quiet.mp4')])
    const inode = statSync(join(project, 'footage/talk.mp4')).ino
    await moveClip(project, 'footage/talk.mp4')
    expect(await followed(project)).toEqual({ file: '.kapecut/follow/video.mp4', voice: '.kapecut/follow/video.voice.flac', seconds: 3, width: 64, height: 48 })
    expect(statSync(join(project, '.kapecut/follow/video.mp4')).ino).toBe(inode)
    expect(inside(project)).toEqual(['quiet.mp4'])
    await moveClip(project, '.kapecut/follow/video.mp4')
    expect(await followed(project)).toBeNull()
    expect((await readFootage(project)).map((c) => [c.file, c.name])).toEqual([['footage/quiet.mp4', 'quiet.mp4'], ['footage/talk.mp4', 'talk.mp4']])
    expect(statSync(join(project, 'footage/talk.mp4')).ino).toBe(inode)
    expect((await run(project, [at('talk.mp4')])).already).toHaveLength(1) // still known as the same clip
  })

  test('both in the wrong box: one move changes them over', async () => {
    const project = temp('project')
    await follow(project, at('talk.mp4'))
    await run(project, [at('quiet.mp4')])
    await moveClip(project, 'footage/quiet.mp4')
    expect(await followed(project)).toMatchObject({ voice: null })
    expect(hidden(project)).toHaveLength(1)
    expect(await readFootage(project)).toMatchObject([{ file: 'footage/talk.mp4', voice: 'footage/talk.voice.flac', name: 'talk.mp4' }])
  })

  test('a clip too long to follow stays where it is, and so does one that is not there', async () => {
    const project = temp('project')
    await run(project, [at('talk.mp4')], { check: async () => ({ width: 64, height: 48, seconds: 700 }) })
    await expect(moveClip(project, 'footage/talk.mp4')).rejects.toThrow('talk.mp4 is over 10 minutes')
    await expect(moveClip(project, 'footage/gone.mp4')).rejects.toThrow('not there any more')
    expect(inside(project)).toEqual(['talk.mp4', 'talk.voice.flac'])
  })

  test('a clip can be taken out or moved while others are still coming in', async () => {
    const project = temp('project')
    await run(project, [at('talk.mp4')])
    let first = true
    const check = async (file: string) => {
      if (first && file.includes('footage-new-')) (first = false), await moveClip(project, 'footage/talk.mp4')
      return { width: 64, height: 48, seconds: 3 }
    }
    await run(project, [at('quiet.mp4')], { check })
    expect((await readFootage(project)).map((c) => c.name)).toEqual(['quiet.mp4'])
    expect(await followed(project)).not.toBeNull()
  })

  test.skipIf(process.platform === 'win32')('a clip or a voice that is a link to a file outside the Project is not one of its clips', async () => {
    const project = temp('project')
    await run(project, [at('talk.mp4'), at('quiet.mp4')])
    const other = temp('elsewhere')
    writeFileSync(join(other, 'private.mp4'), 'x')
    rmSync(join(project, 'footage/quiet.mp4'))
    symlinkSync(join(other, 'private.mp4'), join(project, 'footage/quiet.mp4'))
    expect((await readFootage(project)).map((c) => c.name)).toEqual(['talk.mp4'])
    rmSync(join(project, 'footage/talk.voice.flac'))
    symlinkSync(join(other, 'private.mp4'), join(project, 'footage/talk.voice.flac'))
    expect(await readFootage(project)).toEqual([])
  })
})

// One read that fails must not empty the list: the next write would keep only what it adds.
describe('a list of files that cannot be read now', () => {
  /** A Project with one clip and one sound on its list. */
  function listed() {
    const project = temp('listed')
    for (const dir of ['.kapecut', 'footage']) mkdirSync(join(project, dir))
    for (const f of ['talk.mp4', 'song.mp3']) writeFileSync(join(project, 'footage', f), 'x')
    writeFileSync(join(project, 'new.png'), Buffer.from('89504e470d0a1a0a', 'hex'))
    const list = join(project, '.kapecut/footage.json')
    writeFileSync(list, JSON.stringify({ version: 1, clips: [{ file: 'footage/talk.mp4', voice: null, name: 'talk.mp4', seconds: 3, width: 64, height: 48 }], files: [{ kind: 'sound', file: 'footage/song.mp3', name: 'song.mp3', seconds: 9 }] }))
    return { project, list, was: readFileSync(list, 'utf8') }
  }
  /** Every way to change the list. Each must say why it did not, and do nothing. */
  async function refuses(project: string, says: string) {
    const gone: string[] = []
    const trash = async (path: string) => void gone.push(path)
    const take = (into: 'footage' | 'follow') => takeFootage(project, [join(project, 'new.png')], { signal: new AbortController().signal, progress: () => {}, check: async () => ({ width: 1, height: 1, seconds: 0 }), into })
    await expect(take('footage')).rejects.toThrow(says)
    await expect(setVoice(project, 'footage/song.mp3', true)).rejects.toThrow(says)
    await expect(removeFootage(project, 'footage/talk.mp4', trash)).rejects.toThrow(says)
    await expect(moveClip(project, 'footage/talk.mp4')).rejects.toThrow(says)
    expect([gone, readdirSync(join(project, 'footage')).sort()]).toEqual([[], ['song.mp3', 'talk.mp4']])
  }

  test('broken, empty or from a newer KapeCut: nothing is written, moved or put in the trash', async () => {
    const { project, list, was } = listed()
    for (const text of [was.slice(0, 60), '', was.replace('"version":1', '"version":2')]) {
      writeFileSync(list, text)
      await refuses(project, 'footage.json cannot be used as it is')
      expect(readFileSync(list, 'utf8')).toBe(text)
    }
  })
  test('the brief is broken: a video to follow is not taken in, and a clip does not become one', async () => {
    const { project, list, was } = listed()
    writeFileSync(join(project, '.kapecut/brief.json'), 'broken')
    await expect(takeFootage(project, [join(project, 'new.png')], { signal: new AbortController().signal, progress: () => {}, check: async () => ({ width: 1, height: 1, seconds: 0 }), into: 'follow' })).rejects.toThrow('brief.json cannot be used')
    await expect(moveClip(project, 'footage/talk.mp4')).rejects.toThrow('brief.json cannot be used')
    expect([readFileSync(list, 'utf8'), existsSync(join(project, 'footage/talk.mp4'))]).toEqual([was, true])
  })
  // As a folder a cloud keeps, for a moment.
  test.skipIf(process.platform === 'win32' || process.getuid?.() === 0)('files that cannot be looked at now stay on it when it is written', async () => {
    const { project, list } = listed()
    chmodSync(join(project, 'footage'), 0o000)
    try {
      await setVoice(project, 'footage/song.mp3', true)
    } finally {
      chmodSync(join(project, 'footage'), 0o755)
    }
    expect(JSON.parse(readFileSync(list, 'utf8')).clips).toHaveLength(1)
    expect((await readFootage(project)).map((c) => c.name)).toEqual(['talk.mp4'])
  })
  test.skipIf(!canHold)('held by another program: a moment is waited for, longer is said', { timeout: 20_000 }, async () => {
    const { project, list, was } = listed()
    const letGo = hold(list)
    await refuses(project, 'footage.json is open in another app or locked')
    letGo()
    expect(readFileSync(list, 'utf8')).toBe(was)
    setTimeout(hold(list), 100)
    await setVoice(project, 'footage/song.mp3', true)
    expect([(await readFootage(project)).length, await readAssets(project)]).toMatchObject([1, [{ file: 'footage/song.mp3', voice: true }]])
  })
})
