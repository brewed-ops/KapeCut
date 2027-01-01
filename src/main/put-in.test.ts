import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { ownPage, withAddress } from './own-page'
import { openUndoList, putIn, swapClip, takeStep } from './project-files'

const HELPER = resolve('skills/kapecut/kc-parts.js')
const NONE = new Map<string, string>()
const START = { size: { w: 1080, h: 1920 }, fps: 30, platforms: ['tiktok'], scenes: [] }
const FILM = { size: { w: 1080, h: 1920 }, fps: 30, scenes: ['a.html', { file: 'b.html', join: { kind: 'fade', length: 0.4 } }], audio: [{ file: 'song.mp3', start: 1.5, volume: 1 }], extra: 1 }
function project(json: unknown) {
  const dir = mkdtempSync(join(tmpdir(), 'kapecut-put-'))
  writeFileSync(join(dir, 'project.json'), JSON.stringify(json))
  for (const f of ['beach.mp4', 'cat.jpg']) writeFileSync(join(dir, f), 'x')
  return dir
}
const read = (dir: string) => JSON.parse(readFileSync(join(dir, 'project.json'), 'utf8'))
const beach = { file: 'beach.mp4', width: 1920, height: 1080, seconds: 6 }
const cat = { file: 'cat.jpg', width: 800, height: 600, seconds: 0 }

describe('putIn', () => {
  it('makes the film of a begun Project: a page for each, a photo for 4 s, the voice tied to its clip', async () => {
    const dir = project(START)
    expect(await putIn(dir, { mine: [beach, cat], index: 0, at: 0 }, new Map([['beach.mp4', 'beach.voice.flac']]), HELPER)).toEqual({ first: 0, count: 2 })
    expect(read(dir)).toEqual({ ...START, scenes: ['beach.html', { file: 'cat.html', to: 4 }], audio: [{ file: 'beach.voice.flac', scene: 'beach.html', part: 'clip', start: 0, volume: 1, soft: true }] })
    expect(readFileSync(join(dir, 'kc-parts.js'), 'utf8')).toBe(readFileSync(HELPER, 'utf8'))
    expect(readFileSync(join(dir, 'beach.html'), 'utf8')).toContain('window.TOTAL = 6')
  })

  it('goes between two others in the order given, in one step for Undo, which leaves the pages', async () => {
    const dir = project(FILM)
    openUndoList(dir, () => {})
    expect(await putIn(dir, { mine: [cat, beach], index: 1, at: 1 }, NONE, HELPER)).toEqual({ first: 1, count: 2 })
    const { scenes, audio, extra } = read(dir)
    expect(scenes.map((s: string | { file: string }) => (typeof s === 'string' ? s : s.file))).toEqual(['a.html', 'cat.html', 'beach.html', 'b.html'])
    expect([audio, extra]).toEqual([FILM.audio, 1])
    await takeStep(dir, 'undo')
    expect(read(dir)).toEqual(FILM)
    expect(existsSync(join(dir, 'cat.html'))).toBe(true)
  })

  it('moves the sounds after it along only when they follow', async () => {
    const dir = project({ ...FILM, soundFollows: true })
    await putIn(dir, { mine: [cat], index: 1, at: 1 }, NONE, HELPER)
    expect(read(dir).audio[0].start).toBe(5.5)
  })

  it('the same clip twice gets a second page, and never writes over one that is there', async () => {
    const dir = project(START)
    writeFileSync(join(dir, 'beach.html'), 'mine')
    await putIn(dir, { mine: [beach, beach], index: 0, at: 0 }, NONE, HELPER)
    expect(read(dir).scenes).toEqual(['beach-2.html', 'beach-3.html'])
    expect(readFileSync(join(dir, 'beach.html'), 'utf8')).toBe('mine')
  })

  it('refuses a file that is not in the Project and what makes no sense, and leaves nothing', async () => {
    const dir = project(FILM)
    const had = readdirSync(dir).sort()
    await expect(putIn(dir, { mine: [{ ...beach, file: '../beach.mp4' }], index: 0, at: 0 }, NONE, HELPER)).rejects.toThrow('not in the Project folder')
    await expect(putIn(dir, { mine: [{ ...beach, file: 'gone.mp4' }], index: 0, at: 0 }, NONE, HELPER)).rejects.toThrow('gone.mp4 is not in the Project folder any more')
    await expect(putIn(dir, { mine: [], index: 0, at: 0 }, NONE, HELPER)).rejects.toThrow('not an edit')
    writeFileSync(join(dir, 'project.json'), '{')
    await expect(putIn(dir, { mine: [cat], index: 0, at: 0 }, NONE, HELPER)).rejects.toThrow('project.json has an error')
    expect(readdirSync(dir).sort()).toEqual(had)
  })

  // Windows takes no such name.
  it.skipIf(process.platform === 'win32')('a name with markup in it cannot leave its place in the page', async () => {
    const dir = project(START)
    const file = 'a</script><b>.jpg'.replace('/', '')
    writeFileSync(join(dir, file), 'x')
    await putIn(dir, { mine: [{ ...cat, file }], index: 0, at: 0 }, NONE, HELPER)
    const page = readFileSync(join(dir, 'a<script><b>.html'), 'utf8')
    expect(page).not.toContain('<b>')
  })
})

describe('the page of a clip or a photo', () => {
  it('is, without a cut-out, the very page KapeCut 0.2.2 wrote', () => {
    const hash = (mine: object) => createHash('sha256').update(ownPage({ ...beach, ...mine }, 'x', START.size)).digest('hex').slice(0, 16)
    expect([hash({}), hash(cat)]).toEqual(['485d1da3463c1d00', 'f450eb5f8052074a'])
  })

  /** The addresses a page asks for its file at. */
  const asked = (page: string) => {
    const lines = page.match(/^ *const (FILE|AT) = .*$/gm)!.join('\n')
    const uses = [...page.matchAll(/(?:kcVideo\(|fetch\(|photo\.src = )(FILE|AT)/g)].map(([, name]) => name)
    return uses.map((name) => decodeURIComponent(new URL(new Function(`${lines}\nreturn ${name}`)(), 'kapecut://app/project/x.html').pathname))
  }
  const names = ['Clip #1.mp4', 'what?.mp4', '100%25 me.mp4', 'footage/50% off.mp4', 'it\'s "me".mp4', 'Café ☕ 🎬.mp4']

  it.each(names)('asks for %s and no other file', (file) => {
    expect(asked(ownPage({ ...beach, file }, 'x', START.size))).toEqual([`/project/${file}`, `/project/${file}`])
    expect(asked(ownPage({ ...cat, file }, 'x', START.size))).toEqual([`/project/${file}`])
  })

  it('does so too when an earlier KapeCut made it; any other page is given out as it is', () => {
    for (const mine of [beach, cat]) {
      const now = ownPage({ ...mine, file: names[0] }, 'x', START.size)
      const before = now.replace(/^ *const AT = .*\n/m, '').replaceAll('(AT', '(FILE').replace('src = AT', 'src = FILE')
      expect(asked(before)[0]).toBe('/project/Clip ')
      expect(String(withAddress(Buffer.from(before)))).toBe(now)
      expect(String(withAddress(Buffer.from(now)))).toBe(now)
    }
    const other = Buffer.from('<script>const FILE = "a"\nkcVideo(FILE)</script>\xff', 'latin1')
    expect(withAddress(other)).toBe(other)
  })
})

it('shows a clip without what is behind its speaker, and with it again: its voice and every hand edit stay', async () => {
  const dir = project(START)
  await putIn(dir, { mine: [beach], index: 0, at: 0 }, new Map([['beach.mp4', 'beach.voice.flac']]), HELPER)
  const film = read(dir)
  film.scenes = [{ file: 'beach.html', from: 1.1, to: 3.3, speed: 1.5, join: { kind: 'fade', length: 0.4 }, effects: [{ kind: 'tape', from: 1.2, to: 3 }] }]
  film.audio[0] = { ...film.audio[0], volume: 0.4, muted: true, paced: true }
  writeFileSync(join(dir, 'project.json'), JSON.stringify(film))
  const edits = { version: 1, scenes: { 'beach.html': { clip: { zoom: 2, x: 10 }, ground: { opacity: 0 } } } }
  writeFileSync(join(dir, 'edits.json'), JSON.stringify(edits))
  openUndoList(dir)

  mkdirSync(join(dir, 'footage'))
  writeFileSync(join(dir, 'footage/beach.cut-out.webm'), 'x')
  const cut = { file: 'footage/beach.cut-out.webm', from: 0.5, to: 4.5 }
  const swap = (page: string, mine: object, same: string) => swapClip(dir, { mine, index: 0, page, was: { w: 1920, h: 1080, seconds: 6, photo: false }, at: 2, same }, NONE)
  await swap('beach.html', { ...beach, cut }, 'Cut out the speaker')
  const now = read(dir)
  const page = now.scenes[0].file
  expect(page).toBe('beach.cut-out.html')
  expect(readFileSync(join(dir, page), 'utf8')).toContain('"label":"beach"') // its name on the Timeline and in the panel
  expect(now).toEqual({ ...film, scenes: [{ ...film.scenes[0], file: page }], audio: [{ ...film.audio[0], scene: page }] })
  expect(JSON.parse(readFileSync(join(dir, 'edits.json'), 'utf8')).scenes[page]).toEqual(edits.scenes['beach.html'])
  expect(readFileSync(join(dir, page), 'utf8')).toContain(`window.CLIP.cut = { file: "${cut.file}", from: 0.5, to: 4.5 }`)
  expect(readFileSync(join(dir, 'beach.html'), 'utf8')).not.toContain('CLIP.cut')

  // Cut out once more, for more of its seconds: what an AI put behind the speaker stays.
  writeFileSync(join(dir, page), readFileSync(join(dir, page), 'utf8').replace('const parts = [', "const parts = [{ id: 'words', text: 'NEW MENU' },"))
  await swap(page, { ...beach, cut: { ...cut, from: 0, to: 6, fps: 14.985 } }, 'Cut out the speaker')
  const again = readFileSync(join(dir, 'beach.cut-out-2.html'), 'utf8')
  expect(again).toBe(readFileSync(join(dir, page), 'utf8').replace('from: 0.5, to: 4.5', 'from: 0, to: 6, fps: 14.985'))
  expect(again).toContain('NEW MENU')

  await swap('beach.cut-out-2.html', { ...beach, cut }, 'Cut out the speaker')
  expect(readFileSync(join(dir, 'beach.cut-out-3.html'), 'utf8')).toContain('from: 0.5, to: 4.5 }')
  await swap('beach.cut-out-3.html', beach, 'Put the background back')
  const back = read(dir)
  expect(back.scenes).toEqual([{ ...film.scenes[0], file: 'beach.with-background.html' }])
  expect(readFileSync(join(dir, back.scenes[0].file), 'utf8')).not.toContain('CLIP.cut')
  expect(back.audio).toEqual([{ ...film.audio[0], scene: back.scenes[0].file }])
})

it('several Strips of one clip lose their background in one step: they share one new page, the others keep theirs', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'kapecut-pieces-'))
  mkdirSync(join(dir, 'footage'), { recursive: true })
  for (const f of ['talk.mp4', 'talk.cut-out.webm']) writeFileSync(join(dir, 'footage', f), 'x')
  const talk = { file: 'footage/talk.mp4', width: 1920, height: 1080, seconds: 12 }
  const at = (from: number, to: number) => ({ file: 'talk.html', from, to })
  const film = { size: { w: 1080, h: 1920 }, fps: 30, scenes: [at(0.7, 3.3), at(4.7, 7.3), at(8.2, 11.3), at(11.3, 12)], audio: [{ file: 'footage/talk.voice.flac', scene: 'talk.html', part: 'clip', start: 0, volume: 1 }] }
  writeFileSync(join(dir, 'talk.html'), '<!doctype html>')
  writeFileSync(join(dir, 'project.json'), JSON.stringify(film))
  openUndoList(dir)
  const cut = { file: 'footage/talk.cut-out.webm', from: 0, to: 12 }
  const swap = (also: unknown) => swapClip(dir, { mine: { ...talk, cut }, index: 1, also, page: 'talk.html', was: { w: 1920, h: 1080, seconds: 12, photo: false }, at: 5, same: 'Cut out the speaker' }, NONE)
  for (const wrong of [[9], ['0'], 'x']) await expect(swap(wrong), String(wrong)).rejects.toThrow()
  await swap([0, 2])
  expect(read(dir).scenes.map((s: { file: string }) => s.file)).toEqual(['talk.cut-out.html', 'talk.cut-out.html', 'talk.cut-out.html', 'talk.html'])
  expect(read(dir).scenes.map(({ from, to }: { from: number; to: number }) => [from, to])).toEqual(film.scenes.map(({ from, to }) => [from, to]))
  expect(read(dir).audio.map((a: { scene: string }) => a.scene)).toEqual(['talk.html', 'talk.cut-out.html'])
  await takeStep(dir, 'undo')
  expect(read(dir)).toEqual(film)
})
