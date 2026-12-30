import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { beforeAll, describe, expect, test } from 'vitest'
import type { Look } from '../renderer/footage/footage'
import { guessOlder, readAssets, readFootage, readVoices, removeFootage, setVoice, takeFootage } from './footage'
import { TALK } from './stand-in-speech'

// Pictures, sound and fonts beside the clips (ADR 0017). The page draws a picture and a font; here it is a stand-in.
const temp = (name: string) => mkdtempSync(join(tmpdir(), `kapecut-${name}-`))
const skip = !process.env.CI && !!spawnSync('ffmpeg', ['-version'], { windowsHide: true }).error
const small = Buffer.from('small')
const seen: Look = { seconds: 0, width: 40, height: 20, clear: true, small }
const SVG = (inner: string) => `<?xml version="1.0"?>\n<!-- made by hand -->\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 20">${inner}</svg>`

describe.skipIf(skip)('taking pictures, sound and fonts', { timeout: 60_000 }, () => {
  const src = temp('kinds')
  const at = (f: string) => join(src, f)
  const ff = (...args: string[]) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args], { timeout: 60_000 })
  const run = (project: string, files: string[], check: Parameters<typeof takeFootage>[2]['check'] = async () => seen) =>
    takeFootage(project, files.map((f) => resolve(src, f)), { signal: new AbortController().signal, progress: () => {}, check })
  const inside = (project: string) => (existsSync(join(project, 'footage')) ? readdirSync(join(project, 'footage')).sort() : [])
  beforeAll(() => {
    for (const [name, more] of [['photo.jpg', []], ['photo.png', []], ['photo.gif', []]] as const) ff('-f', 'lavfi', '-i', 'color=red:s=40x20', '-frames:v', '1', ...more, at(name))
    writeFileSync(at('photo.webp'), Buffer.from('UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA', 'base64')) // not every ffmpeg can write one
    for (const name of ['song.mp3', 'song.wav', 'song.flac', 'song.m4a']) ff('-f', 'lavfi', '-i', 'sine=d=2.5', at(name))
    ff('-f', 'lavfi', '-i', 'sine=d=1', '-c:a', 'adpcm_ms', at('old.wav'))
    ff('-f', 'lavfi', '-i', 'sine=d=1', at('only-sound.mp4'))
    writeFileSync(at('My Logo.svg'), SVG('<rect width="9" height="9"/>'))
    writeFileSync(at('words.txt'), 'words')
    writeFileSync(at('prices.pdf'), '%PDF-1.4')
    writeFileSync(at('all.zip'), 'PK\x03\x04')
    writeFileSync(at('brand.woff2'), readFileSync('src/renderer/styles/fonts/geist-latin.woff2'))
  })

  test('each kind is copied into footage/ as it is and listed with what the AI has to know of it', async () => {
    const project = temp('project')
    const asked: string[] = []
    const got = await run(project, ['photo.jpg', 'photo.png', 'photo.webp', 'photo.gif', 'song.mp3', 'song.wav', 'song.flac', 'song.m4a', 'brand.woff2'], async (_f, _s, kind) => (asked.push(kind), seen))
    expect(got.refused).toEqual([])
    expect(asked).toEqual(['image', 'image', 'image', 'image', 'font']) // a sound is heard by ffmpeg
    expect(await readFootage(project)).toEqual([])
    const files = await readAssets(project)
    expect(got.added).toEqual(files)
    expect(files[0]).toEqual({ kind: 'image', file: 'footage/photo.jpg', name: 'photo.jpg', width: 40, height: 20, clear: true, small: '.kapecut/small/photo.jpg.jpg' })
    expect(files.slice(4, 8)).toEqual(['mp3', 'wav', 'flac', 'm4a'].map((ext, i) => ({ kind: 'sound', file: `footage/song.${ext}`, name: `song.${ext}`, seconds: expect.closeTo(2.5, 0) })))
    expect(files[8]).toMatchObject({ kind: 'font', file: 'footage/brand.woff2', family: 'brand' })
    expect(readFileSync(join(project, 'footage/photo.webp'))).toEqual(readFileSync(at('photo.webp')))
    expect(readFileSync(join(project, files[0].kind === 'image' ? files[0].small! : ''))).toEqual(small)
    expect(JSON.parse(readFileSync(join(project, '.kapecut/footage.json'), 'utf8')).files).toHaveLength(9)
    expect((await run(project, ['photo.png'])).already).toMatchObject([{ file: 'footage/photo.png' }])
  })

  test('an SVG never comes in: a picture of it does; one that needs another file is refused, and so is one with nothing to see', async () => {
    const project = temp('project')
    const made = Buffer.from(readFileSync(at('photo.png')))
    const got = await run(project, ['My Logo.svg'], async () => ({ ...seen, made }))
    expect(got.added).toMatchObject([{ kind: 'image', file: 'footage/My-Logo.png', name: 'My Logo.svg', logo: true }])
    expect(inside(project)).toEqual(['My-Logo.png'])
    for (const [inner, ok] of [
      ['<image href="https://example.com/a.png"/>', false],
      ['<image\n xlink:href="photo.jpg"/>', false],
      ['<use href="other.svg#a"/>', false],
      ['<style>@import url(https://example.com/a.css)</style>', false],
      ['<rect fill="url(#a)"/><use href="#a"/><image href="data:image/png;base64,AA"/><a href="https://example.com"/>', true],
    ] as const) {
      writeFileSync(at('x.svg'), SVG(inner))
      const { refused } = await run(temp('project'), ['x.svg'], async () => ({ ...seen, made }))
      expect(refused, inner).toEqual(ok ? [] : [{ name: 'x.svg', why: 'a part of it is in another file. Save it as a PNG, then add that' }])
    }
    // Whatever the page says it made has to be a picture.
    expect((await run(temp('project'), ['My Logo.svg'], async () => seen)).refused).toHaveLength(1)
    expect((await run(temp('project'), ['My Logo.svg'], async () => ({ ...seen, made: Buffer.from('<svg') }))).refused).toHaveLength(1)
  })

  test('a sound comes in as a voice or as music; the user\'s word on it stands, and one from an older KapeCut is looked at once', async () => {
    const project = temp('project')
    ff('-f', 'lavfi', '-i', TALK, at('talk.m4a'))
    const got = await run(project, ['talk.m4a', 'song.mp3'])
    expect(got.added).toMatchObject([{ file: 'footage/talk.m4a', voice: true }, { file: 'footage/song.mp3' }])
    expect(got.added[1]).not.toHaveProperty('voice')
    const list = () => JSON.parse(readFileSync(join(project, '.kapecut/footage.json'), 'utf8'))
    expect(list().files.map((f: { voice: boolean }) => f.voice)).toEqual([true, false]) // the AI reads it there
    expect(await readVoices(project)).toMatchObject([{ file: 'footage/talk.m4a', clip: false }])

    await setVoice(project, 'footage/talk.m4a', false)
    await setVoice(project, 'footage/song.mp3', true)
    const never = new AbortController().signal
    expect(await guessOlder(project, never)).toBe(false)
    expect((await readVoices(project)).map((v) => v.file)).toEqual(['footage/song.mp3'])
    await expect(setVoice(project, 'footage/none.mp3', true)).rejects.toThrow('not there any more')

    const older = list()
    for (const f of older.files) delete f.voice
    writeFileSync(join(project, '.kapecut/footage.json'), JSON.stringify(older))
    expect(await guessOlder(project, never)).toBe(true)
    expect((await readVoices(project)).map((v) => v.file)).toEqual(['footage/talk.m4a'])
  })

  test('sound the app cannot play is made into one it can; a video file with sound only is a sound', async () => {
    const project = temp('project')
    const got = await run(project, ['old.wav', 'only-sound.mp4'])
    expect(got.added).toMatchObject([{ kind: 'sound', file: 'footage/old.flac' }, { kind: 'sound', file: 'footage/only-sound.m4a' }])
  })

  test('what KapeCut cannot use is named with what it can, also design files in a folder', async () => {
    const none = 'it is not a video, picture, sound or font'
    const got = await run(temp('project'), ['words.txt', 'prices.pdf', 'all.zip'])
    expect(got.refused).toEqual([{ name: 'words.txt', why: none }, { name: 'prices.pdf', why: `${none}. Save it as a PNG or JPG, then add that` }, { name: 'all.zip', why: 'it is a zip file. Open it first, then add what is in it' }])
    const folder = temp('brand')
    mkdirSync(join(folder, 'in'))
    for (const f of ['photo.jpg', 'words.txt', 'prices.pdf']) writeFileSync(join(folder, 'in', f), readFileSync(at(f)))
    const all = await run(temp('project'), [folder])
    expect([all.added.map((a) => a.name), all.refused.map((r) => r.name)]).toEqual([['photo.jpg'], ['prices.pdf']])
  })

  test('a broken picture says what the page says, leaves nothing, and one taken out goes to the trash with its small one', async () => {
    const project = temp('project')
    const got = await run(project, ['photo.png'], async () => Promise.reject(new Error('it is broken or not complete')))
    expect(got.refused).toEqual([{ name: 'photo.png', why: 'it is broken or not complete' }])
    expect(readdirSync(project)).toEqual([])
    await run(project, ['photo.png'])
    const binned: string[] = []
    await removeFootage(project, 'footage/photo.png', async (p) => void binned.push(p))
    expect(binned).toEqual([join(project, 'footage/photo.png')])
    expect(await readAssets(project)).toEqual([])
    expect(readdirSync(join(project, '.kapecut/small'))).toEqual([])
  })

  test('a list anyone wrote names no file outside footage/, and no small picture that is not there', async () => {
    const project = temp('project')
    mkdirSync(join(project, '.kapecut'))
    mkdirSync(join(project, 'footage'))
    for (const f of ['secret.png', 'footage/a.png']) writeFileSync(join(project, f), 'x')
    const a = { kind: 'image', name: 'a', width: 1, height: 1, clear: false }
    writeFileSync(join(project, '.kapecut/footage.json'), JSON.stringify({ version: 1, clips: [], files: [{ ...a, file: 'footage/../secret.png' }, { ...a, file: 'footage/a.png', small: '../x.jpg' }, { ...a, kind: 'page', file: 'footage/a.png' }, null] }))
    expect(await readAssets(project)).toEqual([{ ...a, file: 'footage/a.png' }])
  })

  test.runIf(process.platform === 'darwin')('a HEIC photo becomes a JPG where the computer can do that', async () => {
    execFileSync('/usr/bin/sips', ['-s', 'format', 'heic', at('photo.png'), '--out', at('phone.heic')], { timeout: 30_000 })
    const project = temp('project')
    expect((await run(project, ['phone.heic'])).added).toMatchObject([{ file: 'footage/phone.jpg', name: 'phone.heic' }])
    expect(readFileSync(join(project, 'footage/phone.jpg')).subarray(0, 3).toString('hex')).toBe('ffd8ff')
  })
})
