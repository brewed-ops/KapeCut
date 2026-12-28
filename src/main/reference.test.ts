import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeAll, describe, expect, test } from 'vitest'
import { listFiles } from './project-files'
import { ownCopy } from './owned-writes'
import { MAX_STILLS, pickSamples, readReference, removeReference, takeReference, useReference } from './reference'
import { readStyle } from './templates'

const temp = (name: string) => mkdtempSync(join(tmpdir(), `kapecut-${name}-`))
const trash = (bin: string) => async (path: string) => void execFileSync(process.execPath, ['-e', 'require("fs").renameSync(process.argv[1], process.argv[2])', path, join(bin, `${Date.now()}`)])

describe('which moments become stills', () => {
  const still = (n: number) => new Array(n).fill(0)

  test('the first and the last are always in, in order, once each, never over the limit', () => {
    for (const changes of [[0], still(2), still(37), new Array(6000).fill(90), still(6000)]) {
      const at = pickSamples(changes)
      expect(at[0]).toBe(0)
      expect(at.at(-1)).toBe(changes.length - 1)
      expect(at).toEqual([...new Set(at)].sort((a, b) => a - b))
      expect(at.length).toBeLessThanOrEqual(MAX_STILLS)
    }
  })

  test('a long video where nothing happens is still covered from end to end', () => {
    const at = pickSamples(still(6000))
    expect(Math.max(...at.slice(1).map((n, i) => n - at[i]))).toBeLessThan(400) // 40 s of 10 minutes
  })

  test('a change gets the moment before it and several after; the quiet rest gets few', () => {
    const changes = still(600) // a minute
    for (const n of [300, 301, 302, 303]) changes[n] = 12 // something comes in for 0.4 s
    const at = pickSamples(changes)
    expect(at).toEqual(expect.arrayContaining([299, 300, 301, 302, 303]))
    const near = at.filter((n) => n >= 295 && n < 310).length
    const quiet = at.filter((n) => n >= 100 && n < 115).length
    expect(near).toBeGreaterThan(quiet * 3)
  })

  test('a change late in a video full of others is not lost, and the noise of a compressed picture is no change', () => {
    const busy = still(600).map((_, n) => (n % 30 === 0 && n ? 80 : 0.3))
    const at = pickSamples(busy)
    for (let cut = 30; cut < 600; cut += 30) expect(at.some((n) => n >= cut && n < cut + 5), `cut at ${cut}`).toBe(true)
    expect(pickSamples(new Array(100).fill(0.4))).toEqual(pickSamples(still(100)))
  })
})

const skip = !process.env.CI && !!spawnSync('ffmpeg', ['-version'], { windowsHide: true }).error
describe.skipIf(skip)('taking the stills with ffmpeg', { timeout: 30_000 }, () => {
  const src = temp('ref-src')
  const at = (f: string) => join(src, f)
  const ff = (...args: string[]) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args], { timeout: 60_000 })
  const colour = (c: string, d: number, size = '320x180') => ['-f', 'lavfi', '-i', `color=${c}:s=${size}:r=30:d=${d}`]
  const probe = (file: string) => execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', file], { encoding: 'utf8', timeout: 20_000 }).trim()
  /** The middle pixel of a still, as [r, g, b]. */
  const middle = (file: string) => [...execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-vf', 'crop=2:2,scale=1:1,format=rgb24', '-f', 'rawvideo', '-'], { timeout: 20_000 })]
  const h264 = ['-c:v', 'libx264', '-pix_fmt', 'yuv420p']
  const run = (project: string, file: string, o: { signal?: AbortSignal; progress?: (done: number) => void } = {}) =>
    takeReference(project, file, { signal: o.signal ?? new AbortController().signal, progress: o.progress ?? (() => {}), trash: trash(temp('bin')) })
  const stillsIn = (project: string) => join(project, '.kapecut', 'reference')

  beforeAll(() => {
    // Red for 2 s, then blue for 2 s, with sound.
    ff(...colour('red', 2), ...colour('blue', 2), '-f', 'lavfi', '-i', 'sine=d=4', '-filter_complex', '[0][1]concat=n=2:v=1[v]', '-map', '[v]', '-map', '2:a', ...h264, at('two.mp4'))
    ff('-i', at('two.mp4'), '-vn', '-c:a', 'aac', at('sound.mp4'))
    ff('-display_rotation', '90', '-i', at('two.mp4'), '-c', 'copy', at('phone.mov'))
    ff('-f', 'lavfi', '-i', 'color=green@0.5:s=2400x100,format=rgba', '-frames:v', '1', at('wide.png'))
    writeFileSync(at('100%d wide.png'), readFileSync(at('wide.png')))
    ff(...colour('green', 1, '91x33'), '-frames:v', '1', at('photo.jpg'))
  })

  test('a video becomes stills named with their times, over its whole length, and nothing of it shows in the Project', async () => {
    const project = temp('project')
    const seen: number[] = []
    const got = await run(project, at('two.mp4'), { progress: (n) => seen.push(n) })
    expect(got.kind).toBe('video')
    const files = readdirSync(stillsIn(project)).filter((f) => f.endsWith('.jpg'))
    expect(files).toEqual(got.stills.map((s) => s.file))
    expect(files[0]).toBe('still-01-at-0.0s.jpg')
    expect(got.stills.at(-1)!.time).toBeGreaterThan(3.7)
    expect(got.stills.map((s) => s.time)).toEqual(expect.arrayContaining([1.9, 2, 2.1])) // around the change
    for (const { file, time } of got.stills) {
      expect(file).toContain(`-at-${time.toFixed(1)}s.jpg`)
      const [r, , b] = middle(join(stillsIn(project), file))
      expect(r > b, file).toBe(time < 2)
    }
    const told = JSON.parse(readFileSync(join(stillsIn(project), 'reference.json'), 'utf8'))
    expect(told).toEqual({ version: 1, kind: 'video', width: 320, height: 180, seconds: 4, stills: got.stills })
    expect(JSON.stringify(told)).not.toContain('two') // the file's name may hold somebody's
    expect(seen.at(-1)).toBe(1)
    // Never a file of the film, nor the Agent's work; the video itself is not in there.
    expect(await listFiles(project)).toEqual([])
    expect(ownCopy(join(stillsIn(project), files[0]))).toBe(true)
    expect(readdirSync(join(project, '.kapecut'))).toEqual(['reference'])
    expect(await readReference(project)).toMatchObject({ kind: 'video', stills: got.stills, sample: null })
  })

  test('a phone video on its side comes out upright', async () => {
    const project = temp('project')
    const got = await run(project, at('phone.mov'))
    expect(got).toMatchObject({ width: 180, height: 320 })
    expect(probe(join(stillsIn(project), got.stills[0].file))).toBe('180,320')
  })

  test('a picture is one still, whatever its size, shape or name', async () => {
    const [wide, small] = [temp('project'), temp('project')]
    const got = await run(wide, at('100%d wide.png'))
    expect(got).toMatchObject({ kind: 'picture', width: 2400, height: 100, seconds: 0, stills: [{ file: 'still-01.png', time: 0 }] })
    expect(probe(join(stillsIn(wide), 'still-01.png'))).toBe('1600,67')
    await run(small, at('photo.jpg'))
    expect(probe(join(stillsIn(small), 'still-01.png'))).toBe('91,33')
  })

  test('what a file is comes from what is in it, not from its name', async () => {
    const project = temp('project')
    writeFileSync(at('really-a-picture.mp4'), readFileSync(at('photo.jpg')))
    writeFileSync(at('really-a-video.png'), readFileSync(at('two.mp4')))
    expect((await run(project, at('really-a-picture.mp4'))).kind).toBe('picture')
    expect((await run(project, at('really-a-video.png'))).kind).toBe('video')
  })

  test('a wrong or broken file says so plainly and leaves nothing behind', async () => {
    const secret = join(src, 'secret.ts')
    writeFileSync(secret, 'secret')
    writeFileSync(at('notes.mp4'), 'just some text, no video at all')
    writeFileSync(at('list.mp4'), `#EXTM3U\n#EXTINF:1,\nfile://${secret}\n`) // a playlist would make ffmpeg open other files
    writeFileSync(at('empty.mp4'), '')
    writeFileSync(at('cut.mp4'), readFileSync(at('two.mp4')).subarray(0, 300))
    writeFileSync(at('cut.jpg'), readFileSync(at('photo.jpg')).subarray(0, 30))
    writeFileSync(at('phone.heic'), Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypheic0000mif1heic')]))
    mkdirSync(at('folder'))
    const wrong: [string, RegExp][] = [
      ['notes.mp4', /notes\.mp4 is not a video or picture KapeCut can read/],
      ['list.mp4', /not a video or picture/],
      ['empty.mp4', /is empty/],
      ['cut.mp4', /cut\.mp4 is broken/],
      ['cut.jpg', /cut\.jpg is broken/],
      ['sound.mp4', /has no picture in it, only sound/],
      ['phone.heic', /HEIC.*JPG/],
      ['folder', /is a folder/],
      ['gone.mp4', /not there/],
    ]
    for (const [file, why] of wrong) {
      const project = temp('project')
      await expect(run(project, at(file)), file).rejects.toThrow(why)
      expect(readdirSync(project), file).toEqual([])
    }
  })

  test('a video over ten minutes is refused before any work', async () => {
    ff('-f', 'lavfi', '-i', 'color=red:s=16x16:r=1:d=620', ...h264, at('long.mp4'))
    const project = temp('project')
    await expect(run(project, at('long.mp4'))).rejects.toThrow(/over 10 minutes/)
    expect(readdirSync(project)).toEqual([])
  })

  test('cancelled, it stops and leaves what was there', async () => {
    const project = temp('project')
    await run(project, at('photo.jpg'))
    const before = readdirSync(stillsIn(project))
    const stop = new AbortController()
    await expect(run(project, at('two.mp4'), { signal: stop.signal, progress: () => stop.abort() })).rejects.toThrow('Cancelled')
    expect(readdirSync(stillsIn(project))).toEqual(before)
    expect(readdirSync(join(project, '.kapecut'))).toEqual(['reference'])
  })

  test('the next reference replaces the last one, whose Style draft goes to the trash with it', async () => {
    const [project, bin] = [temp('project'), temp('bin')]
    await run(project, at('two.mp4'))
    mkdirSync(join(stillsIn(project), 'style'))
    writeFileSync(join(stillsIn(project), 'style', 'style.md'), '# mine')
    await takeReference(project, at('photo.jpg'), { signal: new AbortController().signal, progress: () => {}, trash: trash(bin) })
    expect(readdirSync(stillsIn(project)).sort()).toEqual(['reference.json', 'still-01.png'])
    expect(readFileSync(join(bin, readdirSync(bin)[0], 'style', 'style.md'), 'utf8')).toBe('# mine')
    // A trash that refuses: the old one stays, whole.
    await expect(takeReference(project, at('two.mp4'), { signal: new AbortController().signal, progress: () => {}, trash: () => Promise.reject(new Error('No trash here')) })).rejects.toThrow('No trash here')
    expect((await readReference(project))?.kind).toBe('picture')
    expect(readdirSync(join(project, '.kapecut'))).toEqual(['reference'])
  })

  test.skipIf(process.platform === 'win32')('a .kapecut that links out of the Project is never written through', async () => {
    const [project, outside] = [temp('project'), temp('outside')]
    symlinkSync(outside, join(project, '.kapecut'))
    await expect(run(project, at('photo.jpg'))).rejects.toThrow('outside the Project')
    expect(readdirSync(outside)).toEqual([])
  })

  test('a still has the colours of the video, also of an HD one that does not say how its colours are written', async () => {
    const drawn = [15, 61, 46]
    const hd = ['-f', 'lavfi', '-i', 'color=0x0f3d2e:s=1280x720:r=30:d=0.5,format=rgb24', '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p', '-c:v', 'libx264']
    ff(...hd, '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', at('says.mp4'))
    ff(...hd, '-bsf:v', 'h264_metadata=matrix_coefficients=2:colour_primaries=2:transfer_characteristics=2', at('silent.mp4'))
    for (const file of ['says.mp4', 'silent.mp4']) {
      const project = temp('project')
      const got = await run(project, at(file))
      const seen = middle(join(stillsIn(project), got.stills[0].file))
      for (const [i, v] of drawn.entries()) expect(Math.abs(seen[i] - v), `${file} ${seen}`).toBeLessThanOrEqual(2)
    }
  })

  test('stills are small files', async () => {
    const project = temp('project')
    ff('-f', 'lavfi', '-i', 'testsrc2=s=1920x1080:r=30:d=3', ...h264, at('big.mp4'))
    const got = await run(project, at('big.mp4'))
    expect(probe(join(stillsIn(project), got.stills[0].file))).toBe('960,540')
    for (const s of got.stills) expect(statSync(join(stillsIn(project), s.file)).size).toBeLessThan(400_000)
    expect(existsSync(join(project, 'big.mp4'))).toBe(false)
  })
})

describe('the Style the Agent writes from the stills', () => {
  const CARD = { version: 1, name: 'Mine', line: 'Big words.', kinds: ['own'], goodFor: 'Tips', bring: 'Words', colors: ['#fff'], formats: ['9:16'] }
  const FILM = { size: { w: 1080, h: 1920 }, fps: 30, scenes: ['examples/scene-1.html'] }
  /** A Project with a reference, and the draft of a Style in it with these files changed (null: left out). */
  function drafted(change: Record<string, string | null> = {}) {
    const [project, bin, root] = [temp('project'), temp('bin'), temp('templates')]
    const ref = join(project, '.kapecut', 'reference')
    mkdirSync(join(ref, 'style', 'examples'), { recursive: true })
    writeFileSync(join(ref, 'reference.json'), JSON.stringify({ version: 1, kind: 'picture', width: 10, height: 20, seconds: 0, stills: [{ file: 'still-01.png', time: 0 }] }))
    const files = { 'style.md': '# New', 'motion.js': 'const motion = {}', 'template.json': JSON.stringify(CARD), 'project.json': JSON.stringify(FILM), 'examples/scene-1.html': '<canvas>', ...change }
    for (const [f, text] of Object.entries(files)) if (text !== null) writeFileSync(join(ref, 'style', f), text)
    return { project, bin, root, ref }
  }

  test('its sample is found, and becomes the Style only when the user says so', async () => {
    const { project, bin, root, ref } = drafted()
    expect((await readReference(project))?.sample).toEqual({ name: 'Mine', scene: '.kapecut/reference/style/examples/scene-1.html', size: { w: 1080, h: 1920 }, problems: [] })
    expect(await readStyle(project)).toBeNull()
    expect(await listFiles(project)).toEqual([])
    expect(await useReference(project, [root], trash(bin), false)).toBe('done')
    expect(await readStyle(project)).toEqual({ name: 'Mine' })
    expect(readFileSync(join(project, 'style', 'style.md'), 'utf8')).toBe('# New')
    expect(existsSync(join(ref, 'style'))).toBe(false) // moved, so nothing asks again
    expect((await readReference(project))?.sample).toBeNull()
    expect(ownCopy(join(project, 'style', 'style.md'))).toBe(true)
  })

  test('the Style the Project has is asked about first, then goes to the trash', async () => {
    const { project, bin, root } = drafted()
    mkdirSync(join(project, 'style'))
    writeFileSync(join(project, 'style', 'style.md'), '# Old')
    expect(await useReference(project, [root], trash(bin), false)).toBe('edited')
    expect(readFileSync(join(project, 'style', 'style.md'), 'utf8')).toBe('# Old')
    expect((await readReference(project))?.sample).not.toBeNull()
    expect(await useReference(project, [root], trash(bin), true)).toBe('done')
    expect(readFileSync(join(project, 'style', 'style.md'), 'utf8')).toBe('# New')
    expect(readFileSync(join(bin, readdirSync(bin)[0], 'style.md'), 'utf8')).toBe('# Old')
  })

  test('a Style that is a Template of the user\'s own, unedited, is not asked about (#85)', async () => {
    const { project, bin, root } = drafted()
    const own = temp('own')
    for (const dir of [join(own, 'mine'), join(project, 'style')]) {
      mkdirSync(dir)
      writeFileSync(join(dir, 'style.md'), '# Mine')
    }
    expect(await useReference(project, [root], trash(bin), false)).toBe('edited')
    expect(await useReference(project, [root, own], trash(bin), false)).toBe('done')
    expect(readFileSync(join(own, 'mine', 'style.md'), 'utf8')).toBe('# Mine')
  })

  test('one that lacks what a Template has is refused, and says what is missing', async () => {
    const lacking: [Record<string, string | null>, RegExp][] = [
      [{ 'style.md': null }, /style\.md is missing/],
      [{ 'motion.js': '' }, /motion\.js is empty/],
      [{ 'template.json': null }, /template\.json is missing/],
      [{ 'template.json': JSON.stringify({ ...CARD, colors: ['red'] }) }, /colors must be/],
      [{ 'project.json': JSON.stringify({ ...FILM, scenes: ['scene-1.html'] }) }, /names scene-1\.html, which is not there/],
      [{ 'project.json': 'nope' }, /project\.json/],
    ]
    for (const [change, why] of lacking) {
      const { project, bin, root } = drafted(change)
      expect((await readReference(project))?.sample?.problems.join('; ')).toMatch(why)
      await expect(useReference(project, [root], trash(bin), true)).rejects.toThrow(why)
      expect(existsSync(join(project, 'style'))).toBe(false)
    }
    const { project, bin, root } = drafted({ 'examples/scene-1.html': null })
    expect((await readReference(project))?.sample).toBeNull()
    await expect(useReference(project, [root], trash(bin), true)).rejects.toThrow('not made the sample Scene yet')
  })

  test('the checker an Agent runs says the same, with Node alone', () => {
    const check = (dir: string) => spawnSync(process.execPath, ['skills/kapecut/check-style.mjs', dir], { encoding: 'utf8', timeout: 20_000 })
    const good = check(join(drafted().ref, 'style'))
    expect([good.stdout.slice(0, 5), good.status]).toEqual(['PASS ', 0])
    const bad = check(join(drafted({ 'motion.js': null, 'template.json': JSON.stringify({ ...CARD, name: '' }), 'project.json': JSON.stringify({ ...FILM, scenes: ['x.html'] }) }).ref, 'style'))
    expect(bad.status).toBe(1)
    expect(bad.stdout.trim().split('\n')).toEqual(['FAIL name must be text', 'FAIL motion.js is missing', 'FAIL project.json names x.html, which is not there'])
    expect(check('nowhere').status).toBe(2)
  })

  test('removed, the reference goes to the trash and the Style stays', async () => {
    const { project, bin, root, ref } = drafted()
    await useReference(project, [root], trash(bin), false)
    await removeReference(project, trash(bin))
    expect(existsSync(ref)).toBe(false)
    expect(readdirSync(join(project, '.kapecut'))).toEqual([])
    expect(await readReference(project)).toBeNull()
    expect(await readStyle(project)).toEqual({ name: 'Mine' })
  })

  test('a list written by hand names no file outside the stills', async () => {
    const { project, ref } = drafted()
    for (const file of ['../../secret.png', 'still-01.svg', 7]) {
      writeFileSync(join(ref, 'reference.json'), JSON.stringify({ version: 1, kind: 'picture', width: 10, height: 20, seconds: 0, stills: [{ file, time: 0 }] }))
      expect(await readReference(project)).toBeNull()
    }
  })
})
