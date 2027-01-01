import { clickAt, showActs } from '../menus/act-menu'
import { kapecut } from '../bridge'
import { $, errorText, HOLD } from '../dom'
import type { FilmLogo } from '../brand/in-film'
import { icon, type IconName } from '../icons'
import { isPicture, OWN_FILES_TYPE } from '../by-hand/put-in'
import { menusChanged, provide, runCommand } from '../menus/commands'
import { teller } from '../messages/messages-ui'
import { loadLanes, peaks, wavePath } from '../viewer/audio'
import { projectUrl } from '../viewer/project'
import { openVideo } from '../video/kc-video'
import { fileKind, MAX_LISTED, type Kind } from './kind'

/** Drag data of an audio file in the Library: its path in the Project. */
export const AUDIO_FILE_TYPE = 'application/x-kapecut-audio'

// Every Kind, so a new one in kind.ts fails typecheck here until it has an icon.
const KIND_ICON: Record<Kind, IconName> = { audio: 'music-note-2', video: 'video', image: 'image', font: 'document', other: 'document' }
const ALT = document.documentElement.dataset.platform === 'darwin' ? 'Option' : 'Alt'
const STYLE = 'style' // the Style's one tile
/** The icon over a file's name: its kind, or code for a page that is not a Scene. */
const kindIcon = (file: string, kind: Kind) => icon(file === STYLE ? 'folder-open' : /\.html?$/i.test(file) ? 'code' : KIND_ICON[kind], 'kind-icon')

const WAVE_BUCKETS = 48 // of a tile's wave, about one per pixel

/** An audio file's whole wave, its loudest sample as tall as the tile, so a quiet file shows one too. */
async function waveOf(file: string) {
  const voice = await kapecut.footage.wave(file).catch(() => null)
  // Its own low rate, a third of the samples: this is only looked at. shortcut: decodes the whole file, as the Timeline does.
  const [{ buffer, error }] = voice ? [{ buffer: undefined, error: undefined }] : await loadLanes(new OfflineAudioContext(1, 1, 16_000), [{ file, start: 0, volume: 1 }], projectUrl)
  if (!voice && !buffer) throw new Error(error)
  const p = peaks(voice ? [Float32Array.from(voice.peaks)] : Array.from({ length: buffer!.numberOfChannels }, (_, c) => buffer!.getChannelData(c)), WAVE_BUCKETS)
  const top = Math.max(...p) || 1
  const wave = { d: wavePath(p.map((v) => v / top)), n: p.length }
  return `<svg viewBox="0 -1 ${wave.n} 2" preserveAspectRatio="none" aria-hidden="true"><path d="${wave.d}" /></svg>`
}

/** A small picture from a video file: a second in, past a fade from black, or the middle of a shorter one. side: its shorter one, in pixels. */
export async function stillOf(file: string, side = 96) {
  const video = openVideo(new URL(projectUrl(file), location.href).href)
  try {
    await video.ready
    const from = await video.frameAt(Math.min(1, video.duration / 2))
    const k = Math.min(1, side / Math.min(from.width, from.height)) // sharp at 2x and more in its tile
    const still = Object.assign(document.createElement('canvas'), { width: Math.round(from.width * k), height: Math.round(from.height * k) })
    still.getContext('2d')!.drawImage(from, 0, 0, still.width, still.height)
    return still
  } finally {
    video.close()
  }
}

/** Where files go: at the playhead, at the end, or over the film (ADR 0031). */
export type Where = 'here' | 'end' | 'over'
const whereOf = (e: { shiftKey: boolean; altKey: boolean }): Where => (e.altKey ? 'over' : e.shiftKey ? 'end' : 'here')
/**
 * The Library: every file in the Project folder but project.json, the Notes and the Scene pages (`scenes`), plus the
 * Audio files project.json names (`audio`), as tiles: images and videos as their picture, audio as its wave over its
 * name, the rest (and one that cannot be drawn) as the icon of its kind over its name. A tile copies its path (what a
 * Scene or project.json names it by); an audio tile drags onto the Timeline, or its + button (the keyboard's way)
 * places it at the playhead.
 * Files dropped on the window are copied in by main; the watcher's events call refresh.
 * logos: those of the film's Brand (ADR 0041), which stand first; a press puts one over the film with putLogo.
 * put: clips, photos and sounds go into the film (ADR 0031): a click puts one in at the playhead. Several are picked by a click with Shift or Mod, and go in together, in the order they were picked.
 * `dir`, the Project folder, shows under the title. spare: which of these files are Scene pages that are not in the film: the
 * Scenes grid lists those too. changed: the file just saved. It hears of every new list.
 */
export function wireFiles(opts: { logos?: () => FilmLogo[]; putLogo?: (file: string) => void; dir: string; scenes: () => string[]; audio: () => string[]; place: (file: string) => void; put?: (files: string[], where: Where) => void; spare?: { find(files: string[]): Promise<string[]>; show(files: string[]): void } }) {
  const [panel, list, empty, path] = ['files', 'file-list', 'files-empty', 'files-path'].map($)
  const everything = $('files-all')
  panel.hidden = false
  path.textContent = path.title = opts.dir
  // Media has what can go into the film; the rest of the folder, and where that is, on a click (library.css)
  const showAll = (on: boolean) => (panel.toggleAttribute('data-all', on), everything.setAttribute('aria-pressed', String(on)), (empty.hidden = on || [...(listed ?? [])].some(goesIn)))
  const logoOf = (file: string) => opts.logos?.().find((l) => l.file === file)
  const goesIn = (file: string) => !['font', 'other'].includes(fileKind(file))
  everything.addEventListener('click', () => showAll(!panel.hasAttribute('data-all')))
  const say = teller()
  let refreshes = 0 // a later refresh wins, so two quick saves never list out of order
  let listed: Set<string> | undefined // undefined until the first list, which shows at once
  // The user's own sounds: a voice, whose words can be captions, or music. KapeCut guessed, and they can say otherwise.
  let sounds = new Map<string, boolean>()
  const showSounds = () => {
    for (const li of list.querySelectorAll<HTMLElement>(':scope > li')) {
      const voice = sounds.get(li.dataset.file!)
      const has = li.querySelector<HTMLButtonElement>('.is')
      if (voice === undefined) has?.remove()
      else {
        const is = has ?? li.insertBefore(Object.assign(document.createElement('button'), { className: 'is' }), li.firstChild)
        is.textContent = voice ? 'My voice' : 'Music'
        is.title = voice ? 'Your voice, for captions. Click if it is music' : 'Music. Click if it is your voice'
        is.setAttribute('aria-label', `${li.dataset.file}: ${voice ? 'your voice. Make it music' : 'music. Make it your voice'}`)
        is.onclick = () => kapecut.footage.voice(li.dataset.file!, !voice).then(readSounds, (e) => say(errorText(e)))
      }
    }
  }
  const readSounds = async () => {
    const own = await kapecut.footage.files().catch(() => null)
    if (!own) return
    sounds = new Map(own.flatMap((o) => (o.kind === 'sound' ? [[o.file, !!o.voice]] : [])))
    showSounds()
  }
  // Pictures are drawn as their tile first scrolls into view. Waves and stills one at a time: each reads its whole file.
  const seen = new IntersectionObserver(
    (all) => {
      for (const { isIntersecting, target } of all) if (isIntersecting) (seen.unobserve(target), draw(target as HTMLElement))
    },
    { root: list },
  )
  /** Draws a tile's picture (again), once it is in view. */
  const look = (li: HTMLElement) => (seen.unobserve(li), seen.observe(li))
  const drawn = new WeakMap<Element, number>() // a tile's latest draw: a file saved again while it was read wins
  let reading: Promise<unknown> = Promise.resolve()
  const draw = (li: HTMLElement) => {
    const file = li.dataset.file!
    const kind = fileKind(file)
    if (kind !== 'image' && kind !== 'video' && kind !== 'audio') return
    const me = (drawn.get(li) ?? 0) + 1
    drawn.set(li, me)
    const latest = () => li.isConnected && drawn.get(li) === me
    const pic = li.querySelector('.pic')!
    const read = async () => {
      if (!latest()) return
      let look: Node | string
      try {
        if (kind === 'audio') look = await waveOf(file)
        else if (kind === 'video') look = await stillOf(file)
        else {
          // draggable false: a dragged picture counts as a file from disk, and the window would copy it in.
          look = Object.assign(new Image(), { src: `${projectUrl(file)}?v=${Date.now()}`, alt: '', draggable: false })
          await (look as HTMLImageElement).decode()
        }
      } catch {
        look = kindIcon(file, kind) // empty, half written or not a kind this app can draw
      }
      if (!latest()) return
      li.classList.toggle('picture', typeof look !== 'string')
      if (typeof look === 'string') pic.innerHTML = look
      else pic.replaceChildren(look)
    }
    if (kind === 'image') void read()
    else reading = reading.then(read)
  }
  /** changed: a file just saved, whose picture may be another now. */
  const refresh = async (changed?: string) => {
    const me = ++refreshes
    const old = changed && [...list.querySelectorAll<HTMLElement>(':scope > li')].find((li) => li.dataset.file === changed)
    if (old) look(old)
    const read = await kapecut.files.list().catch((e) => void say(errorText(e)))
    if (me !== refreshes) return
    const inFolder = read ?? []
    if (inFolder.length > MAX_LISTED) say(`The Project folder holds more files than the Library lists (${MAX_LISTED})`)
    const spare = (await opts.spare?.find(inFolder.slice(0, MAX_LISTED))) ?? []
    if (me !== refreshes) return
    if (read) opts.spare?.show(spare)
    const scenes = new Set(opts.scenes())
    // The Style (ADR 0011) is one item, its guide says it is one; a folder of the user's own by that name lists its files.
    const shown = inFolder.slice(0, MAX_LISTED)
    const folded = shown.includes('style/style.md') ? [STYLE, ...shown.filter((f) => !f.startsWith('style/'))] : shown
    const all = [...new Set([...folded, ...opts.audio()])].filter((f) => !scenes.has(f)).sort((a, b) => Number(!logoOf(a)) - Number(!logoOf(b)) || (a < b ? -1 : 1))
    // Tiles already listed stay in place (moving a node would restart its entry motion); a file the last list lacked
    // enters with motion (library.css #file-list li.new).
    const had = listed
    if (read) listed = new Set(all) // a failed read keeps the last list, so the next good one does not mark every file new
    const rows = new Map([...list.querySelectorAll<HTMLElement>(':scope > li')].map((li) => [li.dataset.file, li]))
    for (const [file, li] of rows) if (!all.includes(file!) || li.dataset.says !== logoOf(file!)?.says) (seen.unobserve(li), li.remove(), rows.delete(file))
    let prev: Element | null = null
    for (const f of all) {
      const li = rows.get(f) ?? row(f)
      if (!rows.has(f)) (li.classList.toggle('new', !!had && !had.has(f)), look(li))
      if (li.previousElementSibling !== prev || !li.isConnected) (prev ? prev.after(li) : list.prepend(li))
      prev = li
    }
    empty.hidden = panel.hasAttribute('data-all') || all.some(goesIn)
    pick(picked.filter((f) => all.includes(f)))
    void readSounds()
    menusChanged() // Sound lists the audio files
  }
  // Those picked to go into the film together, in that order.
  let picked: string[] = []
  const goes = (file: string) => isPicture(file) || fileKind(file) === 'audio'
  const pick = (files: string[]) => {
    picked = files
    for (const li of list.querySelectorAll<HTMLElement>(':scope > li')) {
      const n = picked.indexOf(li.dataset.file!)
      li.toggleAttribute('data-picked', n >= 0)
      if (li.tabIndex === 0) li.ariaLabel = `${nameOf(li.dataset.file!)}${n < 0 ? '' : picked.length > 1 ? `, picked, ${n + 1} of ${picked.length}` : ', picked'}`
    }
  }
  /** What a press on this one means: all that are picked when it is one of them, else it alone. */
  const meant = (file: string) => (picked.includes(file) ? picked : [file])
  const putIn = (file: string, where: Where) => {
    const files = meant(file)
    pick([])
    if (where === 'here' && files.length === 1 && logoOf(file)) return opts.putLogo!(file)
    opts.put!(files, where)
  }
  /** What it is called where it is read out. */
  const nameOf = (file: string) => logoOf(file)?.says ?? file
  const wirePick = (item: HTMLElement, file: string) => {
    item.tabIndex = 0
    item.role = 'group'
    item.ariaLabel = nameOf(file)
    item.addEventListener('click', (e) => {
      if ((e.target as Element).closest('button')) return
      const all = [...list.querySelectorAll<HTMLElement>(':scope > li[tabindex]')].map((li) => li.dataset.file!)
      const last = all.indexOf(picked.at(-1) ?? '')
      if (e.shiftKey && last >= 0) {
        const at = all.indexOf(file)
        const run = at < last ? all.slice(at, last).reverse() : all.slice(last + 1, at + 1)
        pick([...picked, ...run.filter((f) => !picked.includes(f))])
      } else if (e.metaKey || e.ctrlKey) pick(picked.includes(file) ? picked.filter((f) => f !== file) : [...picked, file])
      else putIn(file, whereOf(e))
    })
    item.addEventListener('keydown', (e) => {
      if (e.target !== item) return
      if (e.key === 'Enter') putIn(file, whereOf(e))
      else if (e.key === ' ') pick(picked.includes(file) ? picked.filter((f) => f !== file) : [...picked, file])
      else if (e.key === 'Escape' && picked.length) pick([])
      else return
      e.preventDefault()
      e.stopPropagation() // no key here is the Timeline's
    })
  }
  const row = (file: string) => {
    const kind = fileKind(file)
    const opens = !!opts.put && goes(file) // its menu has the path; a file that goes nowhere has the path alone
    const item = document.createElement('li')
    item.dataset.file = file
    const logo = logoOf(file)
    if (logo) Object.assign(item.dataset, { logo: logo.on, says: logo.says })
    item.dataset.kind = kind // the Sound tab has only those (panels.css)
    item.title = file
    // A picture's tile is a square with no room for a name, from the start, so it does not change size as it loads.
    item.classList.toggle('picture', kind === 'image' || kind === 'video')
    item.innerHTML = `<span class="pic">${kindIcon(file, kind)}</span><span class="name"><span class="folder"></span></span><span class="kind">${kind}</span><button class="copy">${icon(opens ? 'more' : 'copy')}</button>`
    // The folder is only for screen readers and the tooltip: the tile has room for the file's own name.
    const own = file.lastIndexOf('/') + 1
    item.querySelector('.folder')!.textContent = file.slice(0, own)
    // Its end always shows: sound-10.wav and sound-11.wav differ only there.
    const cut = Math.max(own, file.length - 6)
    for (const part of [file.slice(own, cut), file.slice(cut)]) item.querySelector('.name')!.append(Object.assign(document.createElement('span'), { className: 'part', textContent: part }))
    const copy = item.querySelector('button')!
    copy.setAttribute('aria-label', opens ? `What to do with ${file}` : `Copy the path ${file}`)
    copy.title = opens ? 'More' : 'Copy the path, for a Scene to use'
    let copied: ReturnType<typeof setTimeout> | undefined // the check shows for HOLD, then the copy icon is back
    const copiedNow = () => {
      say(`Copied ${file}`)
      if (opens) return
      copy.innerHTML = icon('copy-checkmark')
      clearTimeout(copied)
      copied = setTimeout(() => (copy.innerHTML = icon('copy')), HOLD)
    }
    const copyPath = () => kapecut.clipboard.write(file).then(copiedNow, (e) => say(errorText(e)))
    if (opens) {
      wirePick(item, file)
      copy.setAttribute('aria-haspopup', 'menu')
      const show = (from: HTMLElement, at?: { x: number; y: number }) =>
        showActs(file, [
          logo ? { label: 'Put it on the film', run: () => putIn(file, 'here'), keys: 'Enter' } : { label: 'Add at the playhead', run: () => putIn(file, 'here'), keys: 'Enter' },
          { label: 'Add at the end', run: () => putIn(file, 'end'), keys: 'Shift Enter' },
          ...(kind === 'audio' || logo ? [] : [{ label: 'Add on top of the film', run: () => putIn(file, 'over'), keys: 'Alt Enter' }]),
          { label: 'Copy the path', run: copyPath },
        ], from, at)
      copy.addEventListener('click', () => show(copy))
      item.addEventListener('contextmenu', (e) => (e.preventDefault(), show(item, clickAt(e))))
    } else copy.addEventListener('click', copyPath)
    if (kind === 'audio' || opens) {
      const place = item.appendChild(Object.assign(document.createElement('button'), { className: 'place', innerHTML: icon('add'), title: opts.put ? kind === 'audio' ? 'Put into the film at the playhead. With Shift: at the end' : `Put into the film at the playhead. With Shift: at the end. With ${ALT}: over the film` : 'Add at the playhead' }))
      place.setAttribute('aria-label', `Add ${file} to the Timeline at the playhead`)
      if (logo) (place.title = 'Put it on the film, inside the safe zone'), place.setAttribute('aria-label', `Put on the film: ${logo.says}`)
      place.addEventListener('click', (e) => (opts.put ? putIn(file, whereOf(e)) : opts.place(file)))
      item.draggable = true
      item.title = opens ? `${file}\nClick to add it at the playhead, or drag it onto the Timeline` : `Drag ${file} onto the Timeline`
      if (logo) item.title = `${logo.says} of your Brand\nClick to put it on the film, or drag it to its place`
      item.addEventListener('dragstart', (e) => {
        const files = meant(file)
        if (files.length > 1 || kind !== 'audio') e.dataTransfer?.setData(OWN_FILES_TYPE, JSON.stringify(files))
        else e.dataTransfer?.setData(AUDIO_FILE_TYPE, file)
        if (e.dataTransfer) e.dataTransfer.effectAllowed = 'copy'
      })
    }
    return item
  }
  const choose = () => kapecut.files.choose().then((m) => (m && say(m), refresh()), (e) => say(errorText(e)))
  for (const id of ['files-add', 'files-first', 'sound-add']) $(id).addEventListener('click', choose)
  $('sound-voice').addEventListener('click', () => runCommand('voice'))
  provide({ 'add-files': { run: choose } })

  // Files from disk dropped anywhere land here, so the Library shows the drop state while they are over the window.
  const fromDisk = (e: DragEvent) => !!e.dataTransfer?.types.includes('Files')
  window.addEventListener('dragover', (e) => fromDisk(e) && panel.classList.add('dropping'))
  window.addEventListener('dragleave', (e) => !e.relatedTarget && panel.classList.remove('dropping')) // left the window
  window.addEventListener('drop', () => panel.classList.remove('dropping'), true) // first: the Timeline keeps its own drops to itself
  void refresh()
  /** The files listed now. */
  const files = () => [...(listed ?? [])]
  return { refresh, files }
}
