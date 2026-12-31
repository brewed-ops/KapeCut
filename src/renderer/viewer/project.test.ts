import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { parseProject, parseStart } from './project'

describe('parseProject', () => {
  it('reads Design size, fps and Scenes', () => {
    expect(parseProject({ size: { w: 1080, h: 1920 }, fps: 30, scenes: ['scene-1.html'] })).toEqual({
      size: { w: 1080, h: 1920 },
      fps: 30,
      scenes: ['scene-1.html'],
      audio: [],
    })
  })

  it('defaults fps to 30', () => {
    expect(parseProject({ size: { w: 1080, h: 1920 }, scenes: ['a.html'] }).fps).toBe(30)
  })

  it('refuses a film of a newer KapeCut in words, and takes every other', () => {
    const film = { size: { w: 1080, h: 1920 }, scenes: ['a.html'] }
    const says = 'This film was made with a newer KapeCut. Update KapeCut, then open it again. Nothing in the film was changed'
    expect(() => parseProject({ ...film, format: 2 })).toThrow(says)
    expect(() => parseProject({ format: 2, scenes: 'told in another way' })).toThrow(says)
    expect(() => parseStart({ ...film, format: 2, scenes: [] })).toThrow(says)
    for (const format of [undefined, 1, '9:16']) expect(parseProject({ ...film, format }).scenes).toEqual(['a.html'])
  })

  it('rejects an odd Design size', () => {
    expect(() => parseProject({ size: { w: 1081, h: 1920 }, scenes: ['a.html'] })).toThrow(/even/)
  })

  it('rejects fps other than 30 or 60', () => {
    expect(() => parseProject({ size: { w: 1080, h: 1920 }, fps: 24, scenes: ['a.html'] })).toThrow(/fps/)
  })

  it('rejects Scenes that are not file names', () => {
    expect(() => parseProject({ size: { w: 1080, h: 1920 }, scenes: [{ page: 'a.html' }] })).toThrow(/Scene/)
    expect(() => parseProject({ size: { w: 1080, h: 1920 }, scenes: [''] })).toThrow(/Scene/)
  })

  it('rejects Scenes outside the Project folder', () => {
    for (const bad of ['../index.html', '/index.html', 'a/../../x.html', 'a\\b.html'])
      expect(() => parseProject({ size: { w: 1080, h: 1920 }, scenes: [bad] }), bad).toThrow(/inside the Project/)
    expect(parseProject({ size: { w: 1080, h: 1920 }, scenes: ['scenes/intro.html'] }).scenes).toEqual(['scenes/intro.html'])
  })

  it('reads an optional name', () => {
    expect(parseProject({ name: 'Launch reel', size: { w: 1080, h: 1920 }, scenes: ['a.html'] }).name).toBe('Launch reel')
    expect(parseProject({ size: { w: 1080, h: 1920 }, scenes: ['a.html'] }).name).toBeUndefined()
    expect(() => parseProject({ name: 7, size: { w: 1080, h: 1920 }, scenes: ['a.html'] })).toThrow(/name/)
  })

  it('reads whether sound follows the Scenes; an older Project does not say', () => {
    const film = { size: { w: 1080, h: 1920 }, scenes: ['a.html'] }
    expect(parseProject(film).soundFollows).toBeUndefined()
    expect([true, false].map((soundFollows) => parseProject({ ...film, soundFollows }).soundFollows)).toEqual([true, false])
    expect(() => parseProject({ ...film, soundFollows: 'yes' })).toThrow('project.json: "soundFollows" must be true or false')
  })

  it('reads the optional platforms it will be posted on; an older Project has none', () => {
    const film = { size: { w: 1080, h: 1920 }, scenes: ['a.html'] }
    expect(parseProject({ ...film, platforms: ['youtube-shorts', 'tiktok'] }).platforms).toEqual(['tiktok', 'youtube-shorts'])
    expect(parseProject({ ...film, platforms: [] }).platforms).toEqual([])
    expect(parseProject(film).platforms).toBeUndefined()
    expect(() => parseProject({ ...film, platforms: ['myspace'] })).toThrow(/"platforms" must be a list of tiktok/)
  })

  it('reads optional markers in the order they are listed, without filling anything in; an older Project has none', () => {
    const film = { size: { w: 1080, h: 1920 }, scenes: ['a.html'] }
    const markers = [{ id: 'm2', time: 4.5, name: 'drop' }, { time: 0 }]
    expect(parseProject({ ...film, markers }).markers).toEqual(markers)
    expect(parseProject({ ...film, markers: [] }).markers).toEqual([])
    expect(parseProject(film).markers).toBeUndefined()
    const bad: [unknown, RegExp][] = [
      [null, /"markers" must be a list of/],
      [{ time: 1 }, /"markers" must be a list of/],
      [[3], /markers\[0\] must be/],
      [[{ time: 1 }, { name: 'drop' }], /markers\[1\]\.time/],
      [[{ time: -1 }], /markers\[0\]\.time/],
      [[{ time: 1, name: '' }], /markers\[0\]\.name/],
      [[{ time: 1, id: 7 }], /markers\[0\]\.id/],
    ]
    for (const [markers, msg] of bad) expect(() => parseProject({ ...film, markers }), JSON.stringify(markers)).toThrow(msg)
  })

  it('rejects a Project with no Scenes', () => {
    expect(() => parseProject({ size: { w: 1080, h: 1920 }, scenes: [] })).toThrow(/Scene/)
  })

  it('reads an optional audio list, start in Project time, volume defaulting to 1', () => {
    const audio = [{ file: 'music.mp3', start: 0 }, { file: 'sfx/hit.wav', start: 2.5, volume: 0.4 }]
    expect(parseProject({ size: { w: 1080, h: 1920 }, scenes: ['a.html'], audio }).audio).toEqual([
      { file: 'music.mp3', start: 0, volume: 1 },
      { file: 'sfx/hit.wav', start: 2.5, volume: 0.4 },
    ])
    expect(parseProject({ size: { w: 1080, h: 1920 }, scenes: ['a.html'] }).audio).toEqual([])
  })

  it('reads the cut and the fades of a sound, only those it has, and names a bad one', () => {
    const read = (more: object) => parseProject({ size: { w: 1080, h: 1920 }, scenes: ['a.html'], audio: [{ file: 'a.mp3', start: 0, ...more }] }).audio[0]
    expect(read({ from: 1, to: 2.5, fadeIn: 0.2, fadeOut: 0.4 })).toEqual({ file: 'a.mp3', start: 0, volume: 1, from: 1, to: 2.5, fadeIn: 0.2, fadeOut: 0.4 })
    expect(Object.keys(read({ from: 1 }))).toEqual(['file', 'start', 'volume', 'from'])
    expect(() => read({ from: 2, to: 1 })).toThrow('project.json: audio[0].to must be seconds into the sound file, after "from"')
  })

  it('rejects invalid audio, naming the key', () => {
    const bad: [unknown, RegExp][] = [
      [{ file: 'a.mp3' }, /audio\[0\]\.start/],
      [{ file: 'a.mp3', start: -1 }, /audio\[0\]\.start/],
      [{ file: 'a.mp3', start: '1' }, /audio\[0\]\.start/],
      [{ file: 'a.mp3', start: 0, volume: 3.5 }, /audio\[0\]\.volume/],
      [{ file: 'a.mp3', start: 0, volume: -0.1 }, /audio\[0\]\.volume/],
      [{ file: 'a.mp3', start: 0, volume: Number.NaN }, /audio\[0\]\.volume/],
      [{ start: 0 }, /audio\[0\]\.file/],
      [{ file: '../a.mp3', start: 0 }, /audio\[0\]\.file.*inside the Project/],
      [{ file: 'C:\\a.mp3', start: 0 }, /audio\[0\]\.file.*inside the Project/],
      ['a.mp3', /audio\[0\]/],
    ]
    for (const [item, msg] of bad)
      expect(() => parseProject({ size: { w: 1080, h: 1920 }, scenes: ['a.html'], audio: [item] }), JSON.stringify(item)).toThrow(msg)
    expect(() => parseProject({ size: { w: 1080, h: 1920 }, scenes: ['a.html'], audio: 'a.mp3' })).toThrow(/"audio"/)
  })

  it('a Project before its first Scene has a size and maybe Platforms; one with Scenes is no start, a bad one says why', () => {
    const size = { w: 1920, h: 1080 }
    expect(parseStart({ size, fps: 30, platforms: ['youtube'], scenes: [] })).toEqual({ size, platforms: ['youtube'] })
    expect(parseStart({ name: 'Bakery', size, scenes: [] })).toEqual({ name: 'Bakery', size })
    for (const json of [{ size, scenes: ['a.html'] }, { size }, null, 7]) expect(parseStart(json), JSON.stringify(json)).toBeNull()
    expect(() => parseStart({ size: { w: 1, h: 2 }, scenes: [] })).toThrow(/size/)
    expect(() => parseStart({ size, platforms: ['myspace'], scenes: [] })).toThrow(/platforms/)
  })

  it('still accepts examples/hello unchanged', () => {
    const json = JSON.parse(readFileSync(resolve(__dirname, '../../../examples/hello/project.json'), 'utf8'))
    expect(parseProject(json)).toEqual({ size: { w: 1080, h: 1920 }, fps: 30, scenes: ['hello.html'], audio: [] })
  })
})
