import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, truncateSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { addFixed, copyIn, deleteScene, listFiles, lostEdits, moveScene, openUndoList, readDrop, saveEdit, takeStep, trashPage, undoNames } from './project-files'
import { MAX_LISTED } from '../renderer/files/kind'
import { ownCopy, ownLanded, ownWrite } from './owned-writes'

const temp = (name: string) => mkdtempSync(join(tmpdir(), `kapecut-${name}-`))
const PROJECT = { name: 'P', size: { w: 200, h: 200 }, fps: 30, scenes: ['a.html'], extra: { kept: true } }
function project(json: unknown = PROJECT) {
  const dir = temp('media')
  writeFileSync(join(dir, 'project.json'), JSON.stringify(json))
  return dir
}
const read = (dir: string) => JSON.parse(readFileSync(join(dir, 'project.json'), 'utf8'))
const writeAudio = (dir: string, audio: unknown) => saveEdit(dir, { name: 'Move sound', to: { audio } })
const writePlatforms = (dir: string, platforms: unknown) => saveEdit(dir, { name: 'Change platforms', to: { platforms } })

describe('copyIn', () => {
  it('copies any file into the Project; a name clash gets a suffix and never overwrites', async () => {
    const dir = project()
    const src = join(temp('src'), 'Tone.WAV')
    writeFileSync(src, 'new')
    writeFileSync(join(dir, 'Tone-2.WAV'), 'mine')
    const name = async (src: string) => (await copyIn(dir, src)).name
    expect(await copyIn(dir, src)).toEqual({ name: 'Tone.WAV', copied: true })
    expect(await name(src)).toBe('Tone-3.WAV')
    expect(readFileSync(join(dir, 'Tone-2.WAV'), 'utf8')).toBe('mine')
    expect(readFileSync(join(dir, 'Tone-3.WAV'), 'utf8')).toBe('new')
    const other = join(temp('src'), 'README')
    writeFileSync(other, 'x')
    expect(await name(other)).toBe('README')
    expect(await name(other)).toBe('README-2') // no extension: the suffix goes at the end
  })

  it('a file already in the Project folder is not copied again: its path there comes back', async () => {
    const dir = project()
    mkdirSync(join(dir, 'img'))
    writeFileSync(join(dir, 'img', 'logo.png'), 'x')
    expect(await copyIn(dir, join(dir, 'img', 'logo.png'))).toEqual({ name: 'img/logo.png', copied: false })
    expect(readdirSync(dir).sort()).toEqual(['img', 'project.json'])
  })

  it('a copy is known as the app\'s own, under the name it got; the file that had the name is not', async () => {
    const dir = project()
    const src = join(temp('src'), 'logo.png')
    writeFileSync(src, 'new')
    writeFileSync(join(dir, 'logo.png'), 'mine')
    await copyIn(dir, src)
    expect(ownCopy(join(dir, 'logo-2.png'))).toBe(true)
    expect(ownCopy(join(dir, 'logo-2.png'))).toBe(true) // a long copy sends more than one event
    expect(ownCopy(join(dir, 'logo.png'))).toBe(false)
  })

  it('a name taken by a folder gets a suffix too', async () => {
    const dir = project()
    mkdirSync(join(dir, 'notes'))
    const src = join(temp('src'), 'notes')
    writeFileSync(src, 'x')
    expect(await copyIn(dir, src)).toEqual({ name: 'notes-2', copied: true })
  })

  it('refuses a file over 1 GB', async () => {
    const src = join(temp('src'), 'huge.wav')
    truncateSync((writeFileSync(src, ''), src), 2 ** 30 + 1) // sparse on NTFS and ext4: no GB is written
    try {
      await expect(copyIn(project(), src)).rejects.toThrow('huge.wav is over 1 GB')
    } finally {
      rmSync(src)
    }
  })

  it('refuses a folder and a missing file', async () => {
    const dir = project()
    const src = temp('src')
    mkdirSync(join(src, 'loop.wav'))
    await expect(copyIn(dir, join(src, 'loop.wav'))).rejects.toThrow('loop.wav is a folder')
    await expect(copyIn(dir, join(src, 'gone.ogg'))).rejects.toThrow('gone.ogg is not a file')
    expect(readdirSync(dir)).toEqual(['project.json'])
  })
})

describe('readDrop', () => {
  it('one folder opens as a Project; files, or a folder among them, are copied (copyIn then refuses the folder)', () => {
    const dir = project()
    const file = join(dir, 'project.json')
    expect(readDrop([dir])).toEqual({ open: dir })
    expect(readDrop([file])).toEqual({ copy: [file] })
    expect(readDrop([dir, file])).toEqual({ copy: [dir, file] })
    for (const bad of [[], [''], 'C:/x', [1]]) expect(() => readDrop(bad)).toThrow('Drop files or a Project folder from disk')
  })
})

describe('listFiles', () => {
  it("lists every file in the Project but the app's own, hidden folders and anything behind a link", async () => {
    const dir = project()
    for (const d of ['img', 'notes', '.git', 'node_modules']) mkdirSync(join(dir, d))
    for (const f of ['a.html', 'click.wav', 'img/logo.png', 'notes.json', 'notes/note-1.png', '.git/HEAD', 'node_modules/x.js', '.swp', 'project.json.12-3.tmp', 'notes.json.12-4.tmp', 'edits.json', 'edits.json.12-5.tmp'])
      writeFileSync(join(dir, f), 'x')
    const out = temp('outside')
    writeFileSync(join(out, 'secret.txt'), 'x')
    symlinkSync(out, join(dir, 'link'), 'junction')
    expect(await listFiles(dir)).toEqual(['a.html', 'click.wav', 'img/logo.png'])
  })

  it('stops one past MAX_LISTED, so the panel can say the list was cut', async () => {
    const dir = project()
    for (let i = 0; i < MAX_LISTED + 5; i++) writeFileSync(join(dir, `f${i}.txt`), '')
    expect(await listFiles(dir)).toHaveLength(MAX_LISTED + 1)
  }, 30_000) // 2005 files on Windows passed the 5 s default under a full parallel run (1 in 3, #82)
})

describe('saveEdit, a sound', () => {
  it("writes only project.json's audio list, keeping every other key", async () => {
    const dir = project()
    await writeAudio(dir, [{ file: 'a.wav', start: 1.5, volume: 1, junk: 1 }])
    expect(read(dir)).toEqual({ ...PROJECT, audio: [{ file: 'a.wav', start: 1.5, volume: 1 }] })
    expect(readdirSync(dir)).toEqual(['project.json']) // no temp file left
  })

  it('refuses a list parseProject refuses or one naming a file outside the Project; the file is untouched', async () => {
    const dir = project()
    const before = readFileSync(join(dir, 'project.json'), 'utf8')
    await expect(writeAudio(dir, [{ file: 'a.wav', start: -1, volume: 1 }])).rejects.toThrow('audio[0].start')
    await expect(writeAudio(dir, [{ file: '../a.wav', start: 0, volume: 1 }])).rejects.toThrow('inside the Project folder')
    await expect(writeAudio(dir, 'all of them')).rejects.toThrow('"audio" must be a list')
    const out = temp('outside')
    writeFileSync(join(out, 'a.wav'), 'x')
    symlinkSync(out, join(dir, 'link'), 'junction')
    await expect(writeAudio(dir, [{ file: 'link/a.wav', start: 0, volume: 1 }])).rejects.toThrow('link/a.wav is outside the Project')
    expect(readFileSync(join(dir, 'project.json'), 'utf8')).toBe(before)
  })

  it('never writes over a project.json that is broken now', async () => {
    const dir = project({ size: { w: 3, h: 200 }, scenes: ['a.html'] })
    await expect(writeAudio(dir, [])).rejects.toThrow('project.json has an error')
    writeFileSync(join(dir, 'project.json'), '{ nope')
    await expect(writeAudio(dir, [])).rejects.toThrow('project.json has an error')
    expect(readFileSync(join(dir, 'project.json'), 'utf8')).toBe('{ nope')
  })

  it('says to re-read when project.json changed since its own last write; its own writes are marked', async () => {
    const dir = project()
    const file = join(dir, 'project.json')
    expect(await writeAudio(dir, [])).toBe(true) // first write: the page's copy may be older than the disk
    expect(ownWrite(file)).toBe(true)
    expect(await writeAudio(dir, [{ file: 'a.wav', start: 0, volume: 1 }])).toBe(false)
    writeFileSync(file, JSON.stringify({ ...PROJECT, scenes: ['a.html', 'b.html'] })) // Claude adds a Scene
    expect(ownWrite(file)).toBe(false)
    expect(await writeAudio(dir, [])).toBe(true)
    expect(read(dir).scenes).toEqual(['a.html', 'b.html']) // merged with the disk, not the page's copy
  })

  it('writes one after another: the last call wins', async () => {
    const dir = project()
    await Promise.all([1, 2, 3, 4].map((s) => writeAudio(dir, [{ file: 'a.wav', start: s, volume: 1 }])))
    expect(read(dir).audio[0].start).toBe(4)
  })
})

describe('saveEdit, the platforms', () => {
  it("writes only project.json's platforms, keeping every other key, and says to re-read a file that changed", async () => {
    const dir = project()
    expect(await writePlatforms(dir, ['youtube-shorts', 'tiktok'])).toBe(true)
    expect(read(dir)).toEqual({ ...PROJECT, platforms: ['tiktok', 'youtube-shorts'] })
    expect(ownWrite(join(dir, 'project.json'))).toBe(true)
    expect(await writePlatforms(dir, [])).toBe(false)
    expect(read(dir)).toEqual({ ...PROJECT, platforms: [] })
  })

  it('refuses a platform it does not know; the file is untouched', async () => {
    const dir = project()
    await expect(writePlatforms(dir, ['myspace'])).rejects.toThrow('"platforms" must be a list of')
    await expect(writePlatforms(dir, undefined)).rejects.toThrow('"platforms" must be a list of')
    expect(read(dir)).toEqual(PROJECT)
  })
})

describe('deleteScene', () => {
  const three = () => {
    const dir = project({ ...PROJECT, scenes: ['a.html', 'b.html', 'c.html'] })
    for (const f of ['a.html', 'b.html', 'c.html']) writeFileSync(join(dir, f), f)
    return dir
  }
  const trashed: string[] = []
  const trash = async (path: string) => void (trashed.push(path), rmSync(path))

  it('takes the Scene out of project.json, keeping every other key, and trashes its page as an app-owned change', async () => {
    const dir = three()
    trashed.length = 0
    expect(await deleteScene(dir, 1, 'b.html', trash)).toEqual(['a.html', 'b.html', 'c.html']) // the order it checked
    expect(read(dir)).toEqual({ ...PROJECT, scenes: ['a.html', 'c.html'] })
    expect(trashed).toEqual([join(dir, 'b.html')])
    expect(ownWrite(join(dir, 'project.json'))).toBe(true)
    expect(ownLanded(join(dir, 'b.html'))).toBe(true) // its watcher event is the app's own, not Claude activity
  })

  it('takes the sounds and markers after it along when sound follows the Scenes, and gives them back when the page would not go', async () => {
    const film = (soundFollows?: boolean) => {
      const dir = three()
      const json = { ...PROJECT, scenes: ['a.html', 'b.html', 'c.html'], audio: [{ file: 'a.wav', start: 0 }, { file: 'b.wav', start: 2.5, mine: 1 }], markers: [{ time: 1.5 }, { time: 4, name: 'end' }], ...(soundFollows && { soundFollows }) }
      writeFileSync(join(dir, 'project.json'), JSON.stringify(json))
      return { dir, json }
    }
    const cut = { at: 1, by: -1 }
    const on = film(true)
    await deleteScene(on.dir, 1, 'b.html', trash, cut)
    expect(read(on.dir)).toEqual({ ...on.json, scenes: ['a.html', 'c.html'], audio: [{ file: 'a.wav', start: 0 }, { file: 'b.wav', start: 1.5, mine: 1 }], markers: [{ time: 1 }, { time: 3, name: 'end' }] })
    const off = film()
    await deleteScene(off.dir, 1, 'b.html', trash, cut)
    expect(read(off.dir)).toEqual({ ...off.json, scenes: ['a.html', 'c.html'] })
    // A locked sound stays (#100).
    const locked = film(true)
    writeFileSync(join(locked.dir, 'project.json'), JSON.stringify({ ...locked.json, audio: [{ file: 'a.wav', start: 3, locked: true }, { file: 'b.wav', start: 3 }] }))
    await deleteScene(locked.dir, 1, 'b.html', trash, cut)
    expect(read(locked.dir).audio).toEqual([{ file: 'a.wav', start: 3, locked: true }, { file: 'b.wav', start: 2 }])
    const stuck = film(true)
    await expect(deleteScene(stuck.dir, 1, 'b.html', async () => Promise.reject(new Error('busy')), cut)).rejects.toThrow('busy')
    expect(read(stuck.dir)).toEqual(stuck.json)
    for (const bad of [{ at: 'x', by: 1 }, { at: 0, by: NaN }, 7]) await expect(deleteScene(stuck.dir, 1, 'b.html', trash, bad)).rejects.toThrow('not an edit')
  })

  it('refuses the last Scene, a Scene the list no longer has at that place, and a broken project.json; nothing changes', async () => {
    const dir = project()
    writeFileSync(join(dir, 'a.html'), 'a')
    trashed.length = 0
    await expect(deleteScene(dir, 0, 'a.html', trash)).rejects.toThrow('The last Scene of a Project cannot be deleted')
    const more = three()
    const before = readFileSync(join(more, 'project.json'), 'utf8')
    await expect(deleteScene(more, 0, 'b.html', trash)).rejects.toThrow('The Scene list changed')
    await expect(deleteScene(more, 7, 'b.html', trash)).rejects.toThrow('The Scene list changed')
    await expect(deleteScene(more, '1', 'b.html', trash)).rejects.toThrow('The Scene list changed')
    expect(readFileSync(join(more, 'project.json'), 'utf8')).toBe(before)
    writeFileSync(join(more, 'project.json'), '{ nope')
    await expect(deleteScene(more, 1, 'b.html', trash)).rejects.toThrow('project.json has an error')
    expect(trashed).toEqual([])
    expect(readFileSync(join(dir, 'project.json'), 'utf8')).toBe(JSON.stringify(PROJECT))
  })

  it('refuses the last Scene that is on, whatever is off beside it; one that is off goes', async () => {
    const dir = three()
    writeFileSync(join(dir, 'project.json'), JSON.stringify({ ...PROJECT, scenes: [{ file: 'a.html', off: true }, 'b.html', { file: 'c.html', off: true }] }))
    trashed.length = 0
    await expect(deleteScene(dir, 1, 'b.html', trash)).rejects.toThrow('A film needs at least one Scene that is on')
    expect(trashed).toEqual([])
    await deleteScene(dir, 0, 'a.html', trash)
    expect(read(dir).scenes).toEqual(['b.html', { file: 'c.html', off: true }])
  })

  it('leaves a clip\'s voice at its Scene time when the sound after a removed Scene follows (ADR 0017)', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'kapecut-voice-'))
    for (const f of ['a.html', 'b.html', 'me.flac', 'b.wav']) writeFileSync(join(dir, f), 'x')
    writeFileSync(join(dir, 'project.json'), JSON.stringify({ ...PROJECT, scenes: ['a.html', 'b.html'], audio: [{ file: 'me.flac', scene: 'b.html', start: 1.5 }, { file: 'b.wav', start: 1.5 }], soundFollows: true }))
    await deleteScene(dir, 0, 'a.html', async () => {}, { at: 0, by: -1 })
    expect(JSON.parse(readFileSync(join(dir, 'project.json'), 'utf8')).audio).toEqual([{ file: 'me.flac', scene: 'b.html', start: 1.5 }, { file: 'b.wav', start: 0.5 }])
  })

  it('a failed move puts the Scene back after the Scene it followed, keeping an edit Claude made meanwhile; a page another entry names as ./a.html or A.html stays', async () => {
    const dir = three()
    // While the trash works, Claude drops a.html and adds d.html: [a, b] is left of the delete, so [b, d] on disk.
    const claudeEdits = async () => {
      writeFileSync(join(dir, 'project.json'), JSON.stringify({ ...read(dir), scenes: ['b.html', 'd.html'] }))
      throw new Error('The trash is busy')
    }
    await expect(deleteScene(dir, 2, 'c.html', claudeEdits)).rejects.toThrow('busy')
    expect(read(dir)).toEqual({ ...PROJECT, scenes: ['b.html', 'c.html', 'd.html'] })
    expect(ownLanded(join(dir, 'c.html'))).toBe(false)
    writeFileSync(join(dir, 'project.json'), JSON.stringify({ ...PROJECT, scenes: ['a.html', './a.html', ...(process.platform === 'linux' ? [] : ['A.html'])] }))
    trashed.length = 0
    await deleteScene(dir, 1, './a.html', trash)
    if (process.platform !== 'linux') await deleteScene(dir, 1, 'A.html', trash)
    expect(read(dir).scenes).toEqual(['a.html'])
    expect(trashed).toEqual([])
  })

  it.skipIf(process.platform === 'linux')('marks the page by its name on disk, as the watcher reports it', async () => {
    const dir = project({ ...PROJECT, scenes: ['a.html', 'B.html'] })
    writeFileSync(join(dir, 'b.html'), 'b')
    trashed.length = 0
    await deleteScene(dir, 1, 'B.html', trash)
    expect(trashed).toHaveLength(1)
    expect(ownLanded(join(dir, 'b.html'))).toBe(true)
  })

  it('moves only a plain .html page: an entry naming notes.json, a folder or a link loses only the entry', async () => {
    const dir = project({ ...PROJECT, scenes: ['a.html', 'notes.json', 'img', 'link.html'] })
    writeFileSync(join(dir, 'notes.json'), '{}')
    mkdirSync(join(dir, 'img'))
    writeFileSync(join(dir, 'a.html'), 'a')
    symlinkSync(join(dir, 'img'), join(dir, 'link.html'), 'junction') // a file link needs admin on Windows
    trashed.length = 0
    for (const f of ['link.html', 'img', 'notes.json']) await deleteScene(dir, read(dir).scenes.indexOf(f), f, trash)
    expect(read(dir).scenes).toEqual(['a.html'])
    expect(trashed).toEqual([])
    expect(readdirSync(dir).sort()).toEqual(['a.html', 'img', 'link.html', 'notes.json', 'project.json'])
  })

  it('keeps a page still listed elsewhere or missing, and refuses one that links outside the Project', async () => {
    const dir = project({ ...PROJECT, scenes: ['a.html', 'b.html', 'a.html', 'gone.html'] })
    writeFileSync(join(dir, 'a.html'), 'a')
    trashed.length = 0
    await deleteScene(dir, 2, 'a.html', trash)
    await deleteScene(dir, 2, 'gone.html', trash)
    expect(read(dir).scenes).toEqual(['a.html', 'b.html'])
    expect(trashed).toEqual([])
    const out = temp('outside')
    writeFileSync(join(out, 'x.html'), 'x')
    symlinkSync(out, join(dir, 'link'), 'junction')
    writeFileSync(join(dir, 'project.json'), JSON.stringify({ ...PROJECT, scenes: ['a.html', 'link/x.html'] }))
    await expect(deleteScene(dir, 1, 'link/x.html', trash)).rejects.toThrow('outside the Project')
    expect(read(dir).scenes).toEqual(['a.html', 'link/x.html'])
    expect(trashed).toEqual([])
  })
})

describe('trashPage', () => {
  it('moves a page that is not in the film to the trash as an app-owned change, and says undo cannot bring it back', async () => {
    const dir = project()
    openUndoList(dir)
    const before = readFileSync(join(dir, 'project.json'), 'utf8')
    writeFileSync(join(dir, 'spare.html'), 'x')
    const trashed: string[] = []
    await trashPage(dir, 'spare.html', async (p) => void (trashed.push(p), rmSync(p)))
    expect(trashed).toEqual([join(dir, 'spare.html')])
    expect(ownLanded(join(dir, 'spare.html'))).toBe(true)
    expect(undoNames(dir).undo).toMatchObject({ name: 'Delete Scene', cannot: expect.stringContaining('trash') })
    expect(readFileSync(join(dir, 'project.json'), 'utf8')).toBe(before)
  })

  it('refuses a page the film shows, whatever its case, and anything that is no page inside the Project; nothing is trashed', async () => {
    const dir = project({ ...PROJECT, scenes: [{ file: 'a.html', off: true }] })
    for (const f of ['a.html', 'b.txt']) writeFileSync(join(dir, f), 'x')
    mkdirSync(join(dir, 'folder.html'))
    symlinkSync(temp('outside'), join(dir, 'link'), 'junction')
    const trash = async () => Promise.reject(new Error('trashed'))
    for (const f of ['a.html', './a.html', ...(process.platform === 'linux' ? [] : ['A.html'])]) await expect(trashPage(dir, f, trash)).rejects.toThrow('is in the film')
    for (const f of ['b.txt', 'gone.html', 'folder.html', '../x.html', 'link/x.html', '', 7]) await expect(trashPage(dir, f, trash)).rejects.toThrow('is not a Scene page of this Project')
    writeFileSync(join(dir, 'spare.html'), 'x')
    openUndoList(dir)
    await expect(trashPage(dir, 'spare.html', trash)).rejects.toThrow('trashed')
    expect([undoNames(dir), ownLanded(join(dir, 'spare.html'))]).toEqual([{}, false])
  })
})

describe('moveScene', () => {
  const four = () => project({ ...PROJECT, scenes: ['a.html', 'b.html', 'c.html', 'd.html'], mine: 'kept' })
  const at = (index: unknown, file: unknown) => ({ index, file })

  it('puts a Scene in the place of another, later or earlier, keeping every other key, as an app-owned write', async () => {
    const dir = four()
    await moveScene(dir, at(0, 'a.html'), at(2, 'c.html'))
    expect(read(dir)).toEqual({ ...PROJECT, scenes: ['b.html', 'c.html', 'a.html', 'd.html'], mine: 'kept' })
    await moveScene(dir, at(3, 'd.html'), at(0, 'b.html'))
    expect(read(dir).scenes).toEqual(['d.html', 'b.html', 'c.html', 'a.html'])
    expect(ownWrite(join(dir, 'project.json'))).toBe(true)
  })

  it("keeps an Agent's edit made meanwhile, and refuses when it moved either Scene", async () => {
    const dir = four()
    const edit = (scenes: string[]) => writeFileSync(join(dir, 'project.json'), JSON.stringify({ ...PROJECT, scenes }))
    edit(['a.html', 'b.html', 'c.html', 'd.html', 'new.html'])
    await moveScene(dir, at(0, 'a.html'), at(1, 'b.html'))
    expect(read(dir).scenes).toEqual(['b.html', 'a.html', 'c.html', 'd.html', 'new.html'])
    edit(['new.html', 'a.html', 'b.html', 'c.html'])
    const before = readFileSync(join(dir, 'project.json'), 'utf8')
    await expect(moveScene(dir, at(0, 'a.html'), at(1, 'b.html'))).rejects.toThrow('The Scene order changed')
    await expect(moveScene(dir, at(1, 'a.html'), at(3, 'd.html'))).rejects.toThrow('The Scene order changed')
    for (const bad of [at('1', 'a.html'), at(1.5, undefined), at(9, undefined), at('length', 4), null])
      await expect(moveScene(dir, bad, at(3, 'c.html'))).rejects.toThrow('The Scene order changed')
    expect(readFileSync(join(dir, 'project.json'), 'utf8')).toBe(before)
  })

  it('refuses a broken project.json, and runs one after another with the other edits', async () => {
    const dir = four()
    await Promise.all([moveScene(dir, at(0, 'a.html'), at(3, 'd.html')), writeAudio(dir, [{ file: 'a.wav', start: 2, volume: 1 }]), moveScene(dir, at(0, 'b.html'), at(1, 'c.html'))])
    expect(read(dir).scenes).toEqual(['c.html', 'b.html', 'd.html', 'a.html'])
    expect(read(dir).audio).toHaveLength(1)
    writeFileSync(join(dir, 'project.json'), '{ nope')
    await expect(moveScene(dir, at(0, 'c.html'), at(1, 'b.html'))).rejects.toThrow('project.json has an error')
  })
})

describe('a film with Strips (ADR 0013)', () => {
  const cut = { file: 'b.html', from: 0.4, to: 2.1, speed: 1.5, join: { kind: 'fade', length: 0.4 } }
  const held = { file: 'b.html', hold: 2.1, length: 1 }
  const off = { file: 'c.html', off: true }
  const strips = () => {
    const dir = project({ ...PROJECT, scenes: ['a.html', cut, held, off], mine: 'kept' })
    for (const f of ['a.html', 'b.html', 'c.html']) writeFileSync(join(dir, f), f)
    return dir
  }
  const at = (index: number, file: string) => ({ index, file })

  it('every edit keeps each entry whole', async () => {
    const dir = strips()
    await writeAudio(dir, [{ file: 'a.wav', start: 2, volume: 1 }])
    expect(read(dir).scenes).toEqual(['a.html', cut, held, off])
    await moveScene(dir, at(1, 'b.html'), at(3, 'c.html'))
    expect(read(dir).scenes).toEqual(['a.html', held, off, cut])
    await expect(moveScene(dir, at(1, 'c.html'), at(3, 'b.html'))).rejects.toThrow('The Scene order changed')
  })

  it('an entry that says nothing more than its file is written as a plain name', async () => {
    const dir = project({ ...PROJECT, scenes: [{ file: 'a.html', off: false }, { file: 'b.html', speed: 1 }, off] })
    await writeAudio(dir, [])
    expect(read(dir).scenes).toEqual(['a.html', 'b.html', off])
  })

  it('a join goes with the Scene before it, and comes back with it when the trash refuses the page', async () => {
    const dir = strips()
    const busy = async () => Promise.reject(new Error('The trash is busy'))
    await expect(deleteScene(dir, 0, 'a.html', busy)).rejects.toThrow('busy')
    expect(read(dir).scenes).toEqual(['a.html', cut, held, off])
    await deleteScene(dir, 0, 'a.html', async () => {})
    const { join: _, ...hard } = cut
    expect(read(dir).scenes).toEqual([hard, held, off])
  })

  it('deleting a Strip keeps its page while another one shows it, and a failed move puts the whole entry back', async () => {
    const dir = strips()
    const trashed: string[] = []
    const trash = async (path: string) => void (trashed.push(path), rmSync(path))
    expect(await deleteScene(dir, 1, 'b.html', trash)).toEqual(['a.html', cut, held, off])
    expect([read(dir).scenes, trashed]).toEqual([['a.html', held, off], []])
    const busy = async () => Promise.reject(new Error('The trash is busy'))
    await expect(deleteScene(dir, 1, 'b.html', busy)).rejects.toThrow('busy')
    await expect(deleteScene(dir, 2, 'c.html', busy)).rejects.toThrow('busy')
    expect(read(dir).scenes).toEqual(['a.html', held, off])
    await deleteScene(dir, 1, 'b.html', trash)
    expect([read(dir).scenes, trashed]).toEqual([['a.html', off], [join(dir, 'b.html')]])
  })
})

describe('saveEdit, the name', () => {
  it('gives the Project another name, also one that had none; Undo puts it back and the folder keeps its own', async () => {
    const { name: _, ...nameless } = PROJECT as typeof PROJECT & { name?: string }
    for (const was of [{ ...nameless, name: 'Untitled' }, nameless]) {
      const dir = project(was)
      openUndoList(dir)
      await saveEdit(dir, { name: 'Rename Project', from: {}, to: { name: 'Kape Tuesday' } })
      expect(read(dir)).toEqual({ ...was, name: 'Kape Tuesday' })
      expect(undoNames(dir)).toEqual({ undo: { name: 'Rename Project' } })
      await takeStep(dir, 'undo')
      expect(read(dir)).toEqual(was)
      await expect(saveEdit(dir, { name: 'Rename Project', from: {}, to: { name: ' ' } })).rejects.toThrow('"name" must be non-empty')
    }
  })
})

describe('saveEdit, from what the page showed', () => {
  const sound = (file: string, start: number, more = {}) => ({ file, start, volume: 1, ...more })

  it('changes only what the edit changed: a save the page has not seen is kept, and the page told to read again', async () => {
    const dir = project({ ...PROJECT, audio: [{ file: 'a.wav', start: 0, mine: 1 }, { file: 'b.wav', start: 1 }] })
    const from = { audio: [sound('a.wav', 0), sound('b.wav', 1)] }
    await writePlatforms(dir, []) // from here on only another's save makes the file newer than the page
    writeFileSync(join(dir, 'project.json'), JSON.stringify({ ...PROJECT, audio: [{ file: 'a.wav', start: 0, mine: 1 }, { file: 'b.wav', start: 1, volume: 0.2 }, { file: 'c.wav', start: 4 }] }))
    expect(await saveEdit(dir, { name: 'Move sound', from, to: { audio: [sound('a.wav', 2), sound('b.wav', 1)] } })).toBe(true)
    expect(read(dir)).toEqual({ ...PROJECT, audio: [{ file: 'a.wav', start: 2, volume: 1, mine: 1 }, { file: 'b.wav', start: 1, volume: 0.2 }, { file: 'c.wav', start: 4, volume: 1 }] })
    // The page still has its old list: the write is the app's own, but not all the page shows is so.
    expect(await saveEdit(dir, { name: 'Remove sound', from: { audio: [sound('a.wav', 2), sound('b.wav', 1)] }, to: { audio: [sound('a.wav', 2)] } }).catch((e) => e.message)).toMatch('changed the same thing')
    expect(await saveEdit(dir, { name: 'Move sound', from: { audio: [sound('a.wav', 2)] }, to: { audio: [sound('a.wav', 3)] } })).toBe(true)
    expect(read(dir).audio.map((a: { start: number }) => a.start)).toEqual([3, 1, 4])
  })

  it('refuses when that very value was changed meanwhile; the file and the list of edits stay as they are', async () => {
    const dir = project({ ...PROJECT, audio: [sound('a.wav', 5)] })
    const before = readFileSync(join(dir, 'project.json'), 'utf8')
    await expect(saveEdit(dir, { name: 'Move sound', from: { audio: [sound('a.wav', 0)] }, to: { audio: [sound('a.wav', 1)] } })).rejects.toThrow('changed the same thing')
    expect(readFileSync(join(dir, 'project.json'), 'utf8')).toBe(before)
    expect(undoNames(dir)).toEqual({})
  })

  it('takes only the keys the app may write, and a name', async () => {
    const dir = project()
    for (const bad of [{ name: 'x', to: { size: { w: 2, h: 2 } } }, { name: 'x', to: {} }, { name: '', to: { audio: [] } }, { name: 'x' }, null]) await expect(saveEdit(dir, bad)).rejects.toThrow('not an edit')
    expect(read(dir)).toEqual(PROJECT)
  })
})

describe('takeStep', () => {
  const START = { ...PROJECT, scenes: ['a.html', 'b.html', 'c.html'], audio: [{ file: 'a.wav', start: 0, volume: 1 }] }
  const sound = (file: string, start: number) => ({ file, start, volume: 1 })
  const film = () => {
    const dir = project(START)
    openUndoList(dir)
    return dir
  }
  const at = (index: number, file: string) => ({ index, file })
  const EDITS: Record<string, (dir: string) => Promise<unknown>> = {
    'Move sound': (dir) => writeAudio(dir, [sound('a.wav', 2)]),
    'Add sound': (dir) => writeAudio(dir, [sound('a.wav', 0), sound('b.wav', 1)]),
    'Remove sound': (dir) => writeAudio(dir, []),
    'Move Scene': (dir) => moveScene(dir, at(0, 'a.html'), at(2, 'c.html')),
    'Change platforms': (dir) => writePlatforms(dir, ['tiktok']),
    'Remove 2 things': (dir) => saveEdit(dir, { name: 'Remove 2 things', to: { scenes: read(dir).scenes.slice(1), audio: [] } }),
    'Duplicate Scene': (dir) => saveEdit(dir, { name: 'Duplicate Scene', to: { scenes: read(dir).scenes.flatMap((s: unknown) => [s, s]) } }),
    'Split Scene': (dir) => saveEdit(dir, { name: 'Split Scene', to: { scenes: read(dir).scenes.flatMap((s: unknown, i: number) => (i === 1 ? [{ file: s, to: 0.5 }, { file: s, from: 0.5 }] : [s])) } }),
    'Trim Scene': (dir) => saveEdit(dir, { name: 'Trim Scene', to: { scenes: [...read(dir).scenes.slice(0, -1), { file: read(dir).scenes.at(-1), from: 0.2 }], audio: [sound('a.wav', 3)] } }),
    'Sound follows': (dir) => saveEdit(dir, { name: 'Sound follows', from: {}, to: { soundFollows: true } }),
    'Add marker': (dir) => saveEdit(dir, { name: 'Add marker', from: {}, to: { markers: [{ id: 'm1', time: 1 }] } }),
  }

  it.each(Object.entries(EDITS))('%s: undo gives the file back what it held, redo what the edit made', async (_name, edit) => {
    const dir = film()
    await edit(dir)
    const made = read(dir)
    expect(made).not.toEqual(START)
    expect(await takeStep(dir, 'undo')).toMatchObject({ kept: 'none' })
    expect(read(dir)).toEqual(START)
    expect(ownWrite(join(dir, 'project.json'))).toBe(true)
    await takeStep(dir, 'redo')
    expect(read(dir)).toEqual(made)
  })

  it('all of them, back to the start and forward again', async () => {
    const dir = film()
    const states = [read(dir)]
    for (const edit of Object.values(EDITS)) states.push((await edit(dir), read(dir)))
    for (const s of states.slice(0, -1).reverse()) expect((await takeStep(dir, 'undo'), read(dir))).toEqual(s)
    expect(await takeStep(dir, 'undo')).toBeNull()
    for (const s of states.slice(1)) expect((await takeStep(dir, 'redo'), read(dir))).toEqual(s)
    expect(await takeStep(dir, 'redo')).toBeNull()
  })

  it('waits for a write on its way, and two at once take two steps', async () => {
    const dir = film()
    const all = [writeAudio(dir, [sound('a.wav', 1)]), writeAudio(dir, [sound('a.wav', 2)]), takeStep(dir, 'undo'), takeStep(dir, 'undo')]
    await Promise.all(all)
    expect(read(dir)).toEqual(START)
    expect(undoNames(dir)).toEqual({ redo: { name: 'Move sound' } })
  })

  it('leaves alone what was changed outside since, says how much, and keeps the rest that was written there', async () => {
    const dir = film()
    await writePlatforms(dir, ['tiktok'])
    await writeAudio(dir, [sound('a.wav', 2)])
    const now = { ...read(dir), name: 'New name', audio: [sound('a.wav', 7), sound('b.wav', 1)] }
    writeFileSync(join(dir, 'project.json'), JSON.stringify(now))
    expect(await takeStep(dir, 'undo')).toEqual({ name: 'Move sound', kept: 'all' })
    expect(read(dir)).toEqual(now)
    expect(await takeStep(dir, 'undo')).toEqual({ name: 'Change platforms', kept: 'none' })
    const { platforms: _, ...rest } = now
    expect(read(dir)).toEqual(rest)
  })

  it('a marker the user moved keeps the name the Agent gave it meanwhile, and what else the Agent wrote in it', async () => {
    const dir = project({ ...START, markers: [{ id: 'm1', time: 1, why: 'chorus' }, { time: 3, name: 'end' }] })
    openUndoList(dir)
    const move = (from: number, to: number) => saveEdit(dir, { name: 'Move marker', from: { markers: [{ id: 'm1', time: from }, { time: 3, name: 'end' }] }, to: { markers: [{ id: 'm1', time: to }, { time: 3, name: 'end' }] } })
    await move(1, 2)
    const moved = { ...read(dir), markers: [{ id: 'm1', time: 2, why: 'chorus' }, { time: 3, name: 'end' }] }
    expect(read(dir)).toEqual(moved)
    writeFileSync(join(dir, 'project.json'), JSON.stringify({ ...moved, markers: [{ ...moved.markers[0], name: 'drop' }, moved.markers[1]] }))
    expect(await move(2, 2.5)).toBe(true) // the name: read it again
    expect(read(dir).markers[0]).toEqual({ id: 'm1', time: 2.5, why: 'chorus', name: 'drop' })
    await takeStep(dir, 'undo')
    expect(await takeStep(dir, 'undo')).toEqual({ name: 'Move marker', kept: 'none' })
    expect(read(dir).markers[0]).toEqual({ id: 'm1', time: 1, why: 'chorus', name: 'drop' })
  })

  it('a volume the list left out is filled in by the first edit and is no part of it', async () => {
    const dir = project({ ...START, audio: [{ file: 'a.wav', start: 0 }, { file: 'b.wav', start: 1 }] })
    openUndoList(dir)
    await writeAudio(dir, [sound('a.wav', 2), sound('b.wav', 1)])
    writeFileSync(join(dir, 'project.json'), JSON.stringify({ ...read(dir), audio: [sound('a.wav', 2), { ...sound('b.wav', 1), volume: 0.4 }] }))
    expect(await takeStep(dir, 'undo')).toEqual({ name: 'Move sound', kept: 'none' })
    expect(read(dir).audio).toEqual([sound('a.wav', 0), { ...sound('b.wav', 1), volume: 0.4 }])
  })

  it('a step that would leave a film the app cannot open is not taken', async () => {
    const dir = film()
    writeFileSync(join(dir, 'project.json'), JSON.stringify({ ...START, audio: [] }))
    await writeAudio(dir, [sound('a.wav', 0)])
    await writeAudio(dir, [])
    symlinkSync(temp('outside'), join(dir, 'a.wav'), 'junction') // the sound now leads out of the Project
    expect(await takeStep(dir, 'undo')).toEqual({ name: 'Move sound', kept: 'all' })
    expect(read(dir).audio).toEqual([])
  })

  it('a failed write leaves the step on the list, and a failed edit adds none', async () => {
    const dir = film()
    await writeAudio(dir, [sound('a.wav', 2)])
    const good = readFileSync(join(dir, 'project.json'), 'utf8')
    writeFileSync(join(dir, 'project.json'), '{ nope')
    await expect(takeStep(dir, 'undo')).rejects.toThrow('project.json has an error')
    await expect(writeAudio(dir, [])).rejects.toThrow('project.json has an error')
    expect(undoNames(dir)).toEqual({ undo: { name: 'Move sound' } })
    writeFileSync(join(dir, 'project.json'), good)
    await takeStep(dir, 'undo')
    expect(read(dir)).toEqual(START)
  })

  it('a deleted Scene cannot be undone and says so; one whose move to the trash failed is no step', async () => {
    const dir = film()
    writeFileSync(join(dir, 'b.html'), 'b')
    await writeAudio(dir, [sound('a.wav', 2)])
    await deleteScene(dir, 1, 'b.html', () => Promise.reject(new Error('busy'))).catch(() => {})
    expect(undoNames(dir)).toEqual({ undo: { name: 'Move sound' } })
    await deleteScene(dir, 1, 'b.html', async (p) => rmSync(p))
    expect(undoNames(dir).undo).toMatchObject({ name: 'Delete Scene', cannot: expect.stringContaining('trash') })
    expect(await takeStep(dir, 'undo')).toMatchObject({ name: 'Delete Scene', cannot: expect.stringContaining('trash') })
    expect(read(dir).scenes).toEqual(['a.html', 'c.html'])
    await takeStep(dir, 'undo')
    expect(read(dir)).toEqual({ ...START, scenes: ['a.html', 'c.html'] })
  })

  it('an edit whose Scene was deleted since says what came after it, and nobody else is named', async () => {
    const dir = film()
    writeFileSync(join(dir, 'b.html'), 'b')
    await writePlatforms(dir, ['tiktok'])
    await saveEdit(dir, { name: 'Trim Scene', to: { scenes: ['a.html', { file: 'b.html', from: 0.2 }, 'c.html'] } })
    await deleteScene(dir, 1, 'b.html', async (p) => rmSync(p))
    await takeStep(dir, 'undo')
    expect(await takeStep(dir, 'undo')).toEqual({ name: 'Trim Scene', kept: 'all', under: 'Delete Scene' })
    expect(await takeStep(dir, 'undo')).toEqual({ name: 'Change platforms', kept: 'none' }) // not touched by it
    expect(read(dir)).toEqual({ ...START, scenes: ['a.html', 'c.html'] })
  })

  it('a Scene taken out whose page went to the trash after is not put back without it', async () => {
    const dir = film()
    writeFileSync(join(dir, 'b.html'), 'b')
    await writePlatforms(dir, ['tiktok'])
    await saveEdit(dir, { name: 'Remove Scene', to: { scenes: ['a.html', 'c.html'] } })
    await trashPage(dir, 'b.html', async (p) => rmSync(p))
    expect(await takeStep(dir, 'undo')).toMatchObject({ name: 'Delete Scene', cannot: expect.stringContaining('trash') })
    expect(await takeStep(dir, 'undo')).toMatchObject({ name: 'Remove Scene', cannot: expect.stringContaining('trash') })
    expect(read(dir).scenes).toEqual(['a.html', 'c.html'])
    expect(await takeStep(dir, 'undo')).toEqual({ name: 'Change platforms', kept: 'none' }) // on to the one before
    // Taken out of the trash again by the user, it comes back as ever.
    await saveEdit(dir, { name: 'Remove Scene', to: { scenes: ['c.html'] } })
    writeFileSync(join(dir, 'a.html'), 'a')
    await trashPage(dir, 'a.html', async (p) => rmSync(p))
    writeFileSync(join(dir, 'a.html'), 'a')
    await takeStep(dir, 'undo')
    expect(await takeStep(dir, 'undo')).toEqual({ name: 'Remove Scene', kept: 'none' })
    expect(read(dir).scenes).toEqual(['a.html', 'c.html'])
  })

  it('a Scene deleted while another Strip keeps its page is one step like any other, and so is an entry with no page to trash', async () => {
    const dir = project({ ...START, scenes: ['a.html', { file: 'b.html', from: 1 }, 'b.html', 'gone.html'] })
    openUndoList(dir)
    writeFileSync(join(dir, 'b.html'), 'b')
    const before = read(dir)
    const trashed: string[] = []
    const trash = async (p: string) => void trashed.push(p)
    await deleteScene(dir, 1, 'b.html', trash)
    await deleteScene(dir, 2, 'gone.html', trash)
    expect([read(dir).scenes, trashed]).toEqual([['a.html', 'b.html'], []])
    expect(undoNames(dir)).toEqual({ undo: { name: 'Remove Scene' } })
    await takeStep(dir, 'undo')
    await takeStep(dir, 'undo')
    expect(read(dir)).toEqual(before)
  })

  it('opening a Project, the same one too, starts a new list; an edit still on its way joins neither', async () => {
    const dir = film()
    const late = writeAudio(dir, [sound('a.wav', 2)])
    const seen: unknown[] = []
    openUndoList(dir, (names) => seen.push(names))
    await late
    expect(undoNames(dir)).toEqual({})
    expect(seen).toEqual([])
    addFixed(dir, 'Change Style', 'why')
    expect(seen).toEqual([{ undo: { name: 'Change Style', cannot: 'why' } }])
    expect(undoNames(temp('other'))).toEqual({})
  })
})

describe('what lies over the film, with Sound follows on', () => {
  const words = (from: number, to: number) => ({ id: 'words-1', kind: 'words', text: 'Hi', from, to, x: 0, y: 0, w: 10, h: 10 })
  const film = { size: { w: 200, h: 200 }, fps: 30, soundFollows: true, scenes: ['a.html', 'b.html', 'c.html'], audio: [{ file: 'song.mp3', start: 5, volume: 1 }], over: [words(1, 2)] }
  /** Dragged by hand to 5 s, which is in edits.json. */
  function made() {
    const dir = mkdtempSync(join(tmpdir(), 'kapecut-over-'))
    writeFileSync(join(dir, 'project.json'), JSON.stringify(film))
    writeFileSync(join(dir, 'edits.json'), JSON.stringify({ version: 1, scenes: { over: { 'words-1': { from: 5, to: 7, color: '#fff' } } } }))
    const [read, hand] = [() => JSON.parse(readFileSync(join(dir, 'project.json'), 'utf8')), () => JSON.parse(readFileSync(join(dir, 'edits.json'), 'utf8')).scenes.over['words-1']]
    let told = 0
    openUndoList(dir, undefined, undefined, () => void told++)
    return { dir, read, hand, told: () => told }
  }
  const HAND = { from: 5, to: 7, color: '#fff' }
  const MOVED = { from: 3, to: 5, color: '#fff' }

  it('goes along when a Scene is taken out, in one step of Undo with the sound, and the page hears of it', async () => {
    const { dir, read, hand, told } = made()
    await deleteScene(dir, 0, 'a.html', async () => {}, { at: 0, by: -2 })
    expect([read().audio[0].start, read().over[0], hand(), told()]).toEqual([3, words(0, 0 + 1), MOVED, 1])
    expect(lostEdits(dir)).toEqual([])
    await takeStep(dir, 'undo')
    expect([read(), hand()]).toEqual([film, HAND])
  })

  it('goes along with an edit of the Timeline, by what the page says of it', async () => {
    const { dir, read, hand } = made()
    const to = { scenes: ['b.html', 'c.html'], audio: [{ ...film.audio[0], start: 3 }], over: [words(0, 1)], shifts: [{ at: 0, by: -2 }] }
    expect(await saveEdit(dir, { name: 'Remove', from: { scenes: film.scenes, audio: film.audio, over: film.over, shifts: undefined }, to })).toBe(true)
    expect([read().over[0], hand(), 'shifts' in read()]).toEqual([words(0, 1), MOVED, false])
    await takeStep(dir, 'undo')
    expect([read(), hand()]).toEqual([film, HAND])
    await expect(saveEdit(dir, { name: 'Remove', to: { ...to, shifts: [{ at: 'x', by: 1 }] } })).rejects.toThrow('not an edit')
  })

  it('is as it was when the page of a Scene could not go to the trash', async () => {
    const { dir, read, hand } = made()
    writeFileSync(join(dir, 'a.html'), 'x')
    await expect(deleteScene(dir, 0, 'a.html', async () => { throw new Error('no trash') }, { at: 0, by: -2 })).rejects.toThrow('no trash')
    expect([read(), hand()]).toEqual([film, HAND])
  })

  it('holds up no edit when edits.json is broken, and leaves that file as it is', async () => {
    const { dir, read } = made()
    writeFileSync(join(dir, 'edits.json'), 'broken')
    await deleteScene(dir, 0, 'a.html', async () => {}, { at: 0, by: -2 })
    expect([read().over[0], readFileSync(join(dir, 'edits.json'), 'utf8')]).toEqual([words(0, 1), 'broken'])
  })
})
