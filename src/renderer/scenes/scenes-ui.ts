import { clipName } from '../viewer/clip-name'
import { brokenSays } from '../agent/ours'
import { kapecut } from '../bridge'
import { $, errorText, lockConfirm } from '../dom'
import { icon } from '../icons'
import { menusChanged, provide, type Command } from '../menus/commands'
import type { wireNotes } from '../notes/notes-ui'
import { LAST_SCENE, whyKept, type SceneEntry } from '../viewer/project'
import { frameCount } from '../viewer/project-time'
import { fileOf } from '../viewer/strips'
import type { TimeShift } from '../timeline/strip-edits'

type Options = {
  fps: number
  /** The Strips in order, as laid out now. len: seconds it plays. thumb: a picture of the middle of it. problem: its Scene got shorter than it. */
  rows(): { file: string; start: number; end: number; len: number; off?: boolean; problem?: string; error?: unknown; thumb?: string }[]
  /** project.json's Scenes, which a row about to redraw may be behind. */
  order(): SceneEntry[]
  /** Which Scene the playhead is in. */
  current(): number
  /** Project time on screen. */
  time(): number
  seek(t: number): void
  /** True while an Export runs. */
  paused(): boolean
  /** True while project.json has an error: main would refuse to write it. */
  broken(): boolean
  notes: ReturnType<typeof wireNotes>
  /** project.json was written, or its write failed: read it again. Settles once the page shows it. */
  changed(): Promise<unknown>
  /** Puts a page that is not in the film back in, near the playhead. */
  putIn(file: string): void
  /** Turns Strip i, of this file, on. */
  turnOn(i: number, file: string): void
  /** Such a page went to the trash. */
  trashed(): void
}

const SCENE_TYPE = 'application/x-kapecut-scene' // drag data of a Scene tile, so nothing else takes it for a file

/**
 * The Scenes of the Project, a grid of their pictures under the Library: click one to go to its first Frame, drag it (or
 * Alt and an arrow key) to another place in the order, delete it with its trash. Under it the pages that are not in the film:
 * put one back in, or delete it.
 */
export function wireScenes(o: Options) {
  const sceneList = $('scene-list')
  const status = $('scenes-status')
  // The grid's one outline (scenes.css #scene-list::before) slides to the current tile, so it survives the grid's rebuild.
  const placeHighlight = () => {
    const tile = sceneList.querySelector('[aria-current]')?.parentElement
    if (!tile) return
    for (const [name, px] of [['x', tile.offsetLeft], ['y', tile.offsetTop], ['w', tile.offsetWidth], ['h', tile.offsetHeight]]) sceneList.style.setProperty(`--current-${name}`, `${px}px`)
  }
  // A tile that changes size after (the window, a scrollbar) moves the ones after it: render observes each.
  const tileSizes = new ResizeObserver(placeHighlight)
  const tiles = () => [...sceneList.children] as HTMLElement[]
  const tileOf = (el: EventTarget | null) => (el instanceof Element ? el.closest<HTMLElement>('#scene-list > li') : null)

  /** The trash of tile i: off, saying why, for the last Scene, the last that is on, and while an Export runs (main refuses them too). */
  const setTrash = (b: HTMLButtonElement, rows: { off?: boolean }[], i: number) => {
    const kept = whyKept(rows, i)
    b.disabled = o.paused() || !!kept
    b.title = kept ?? (o.paused() ? 'Delete clips once the Export is done' : 'Delete clip (Delete)')
  }

  let keptSaid = '' // why the last delete was refused, until the list changes
  let landing: number | undefined // where the focused tile is after the next rebuild, once it was moved
  // Rebuilt after every reload; mark() then marks the current Scene. Clicking a Scene seeks to its first Frame.
  // The rebuild marks the playhead's Scene itself, so the outline never drops out (and stays right if a reload threw
  // and mark() does not follow); a moved tile's slides there. The focus stays with its Scene.
  const render = () => {
    const current = o.current()
    const rows = o.rows()
    const focused = tileOf(document.activeElement)
    const was = focused ? tiles().indexOf(focused) : -1
    sceneList.replaceChildren(
      ...rows.map(({ file, start, end, len, off, problem, error, thumb }, i) => {
        const item = document.createElement('li')
        item.dataset.file = file
        item.classList.toggle('off', !!off)
        item.classList.toggle('short', !!problem && !error)
        item.innerHTML =
          '<button><img alt="" draggable="false"><span class="text"><span class="name"></span><span class="eyebrow"></span></span><span class="badge" hidden>' + icon('error-circle') + '<span>Scene error</span></span></button>'
        const button = item.firstElementChild as HTMLButtonElement
        if (thumb) button.querySelector('img')!.src = thumb
        const long = `${len.toFixed(2)}s · ${off ? 'Off' : `${frameCount(end - start, o.fps)} F`}`
        button.querySelector<HTMLElement>('.text')!.dataset.n = String(i + 1)
        button.querySelector('.name')!.textContent = `${String(i + 1).padStart(2, '0')}  ${clipName(file)}`
        button.querySelector('.eyebrow')!.textContent = long
        const badge = button.querySelector<HTMLElement>('.badge')!
        badge.hidden = !error && !problem
        if (!error && problem) badge.lastElementChild!.textContent = 'Too short'
        button.title = error ? `Scene error: ${error}` : `${i + 1}  ${clipName(file)}\n${file}\n${long}${problem ? `\n${problem}` : ''}`
        button.addEventListener('click', () => o.seek(start))
        if (i === current) button.setAttribute('aria-current', 'true')
        item.draggable = !o.paused()
        item.addEventListener('dragstart', (e) => {
          e.dataTransfer!.setData(SCENE_TYPE, file)
          e.dataTransfer!.effectAllowed = 'move'
          dragged = { index: i, file }
          item.classList.add('dragging')
        })
        // Shown on the tile's hover or focus (scenes.css). Off for the last Scene and while an Export runs (lock).
        const del = item.appendChild(Object.assign(document.createElement('button'), { className: 'del', innerHTML: icon('delete') }))
        del.setAttribute('aria-label', `Delete clip ${clipName(file)}`)
        del.setAttribute('aria-keyshortcuts', 'Delete Backspace')
        setTrash(del, rows, i)
        del.addEventListener('click', () => askDelete(i, file))
        if (off) {
          const on = item.appendChild(Object.assign(document.createElement('button'), { className: 'on', innerHTML: icon('eye-off'), title: o.paused() ? 'Once the Export is done' : 'Turned off, so it is not in the film. Click to turn it on', disabled: o.paused() }))
          on.setAttribute('aria-label', `Turn on ${clipName(file)}`)
          on.addEventListener('click', () => o.turnOn(i, file))
        }
        return item
      }),
    )
    if (focused) {
      const same = (i: number) => rows[i]?.file === focused.dataset.file
      const at = [landing ?? was, rows.findIndex((_, i) => same(i))].find(same)
      if (at !== undefined) tiles()[at].querySelector('button')!.focus()
    }
    landing = undefined
    if (keptSaid && status.textContent === keptSaid) status.textContent = keptSaid = ''
    placeHighlight()
    tileSizes.disconnect()
    for (const li of sceneList.children) tileSizes.observe(li, { box: 'border-box' })
  }

  // Moving a Scene (#69): main writes the order into project.json, then the page re-reads it. One at a time, each once
  // the page shows the one before, so quick key presses all count. `find` says from where to where, asked at its turn.
  let moves: Promise<unknown> = Promise.resolve()
  const move = (find: () => { from: number; to: number; file?: string }) => {
    moves = moves.then(async () => {
      const order = o.order()
      const { from, to, file } = find()
      if (from === to || !order[from] || !order[to] || o.paused()) return
      status.textContent = ''
      // What is on screen stays on screen, wherever its Scene goes.
      const [time, on] = [o.time(), o.current()]
      const into = time - o.rows()[on].start
      const places = order.map((_, i) => i)
      places.splice(to, 0, ...places.splice(from, 1))
      try {
        await kapecut.project.moveScene({ index: from, file: file ?? fileOf(order[from]) }, { index: to, file: fileOf(order[to]) })
      } catch (e) {
        status.textContent = errorText(e)
        return void (await o.changed()) // the order as it is on disk
      }
      if (tiles().indexOf(tileOf(document.activeElement)!) === from) landing = to
      await o.changed()
      tiles()[to]?.scrollIntoView({ block: 'nearest' })
      const now = o.rows()[places.indexOf(on)]
      if (o.time() === time && now?.file === fileOf(order[on])) o.seek(now.start + into)
    }).catch((e) => void (status.textContent = errorText(e)))
  }
  // The keys move the focused Scene, the menu the one on screen, which is also what greys its items.
  const step = (by: 1 | -1): Command => {
    const go = (byKey: boolean) =>
      move(() => {
        const focused = byKey ? tiles().indexOf(tileOf(document.activeElement)!) : -1
        const from = focused >= 0 ? focused : o.current()
        return { from, to: from + by }
      })
    return {
      run: (_row, e) => go(!!e),
      refused: () => go(true), // greyed for the Scene on screen, but the focused one may still move
      enabled: () => !o.paused() && !!o.order()[o.current() + by],
    }
  }

  let dragged: { index: number; file: string } | undefined
  const panel = sceneList.parentElement!
  /** The tile nearest the pointer, whether the Scene would land after it, and its place in the order then. */
  const landAt = ({ clientX: x, clientY: y }: DragEvent) => {
    const far = tiles().map((li) => {
      const r = li.getBoundingClientRect()
      return { r, d: Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom)) }
    })
    const near = far.reduce((best, { d }, i) => (d < far[best].d ? i : best), 0)
    const after = x > (far[near].r.left + far[near].r.right) / 2
    const gap = near + (after ? 1 : 0) // counted with the Scene still in its old place
    return { near, after, to: gap > dragged!.index ? gap - 1 : gap }
  }
  const clearDrop = () => sceneList.querySelectorAll('.drop-before, .drop-after').forEach((li) => li.classList.remove('drop-before', 'drop-after'))
  panel.addEventListener('dragover', (e) => {
    if (!dragged || !e.dataTransfer?.types.includes(SCENE_TYPE)) return
    e.preventDefault()
    e.dataTransfer.dropEffect = 'move'
    clearDrop()
    const { near, after, to } = landAt(e)
    if (to !== dragged.index) tiles()[near].classList.add(after ? 'drop-after' : 'drop-before')
  })
  panel.addEventListener('dragleave', (e) => !panel.contains(e.relatedTarget as Node | null) && clearDrop())
  panel.addEventListener('drop', (e) => {
    if (!dragged || !e.dataTransfer?.types.includes(SCENE_TYPE)) return
    e.preventDefault()
    const { index: from, file } = dragged
    const { to } = landAt(e)
    move(() => ({ from, file, to }))
  })
  // Dropped anywhere, or Esc. The next drag starts clean even when a rebuild took the dragged tile away mid-drag.
  document.addEventListener('dragend', () => {
    dragged = undefined
    clearDrop()
    sceneList.querySelector('.dragging')?.classList.remove('dragging')
  })

  // Deleting a Scene (#17): main takes it out of project.json and trashes its page, then the page re-reads project.json
  // and drops the Scene's Notes. Both writes are the app's own, so neither is Claude activity.
  const confirmDelete = $('delete-scene') as HTMLDialogElement
  const deleteStatus = $('delete-scene-status')
  const [okDelete, cancelDelete] = ['delete-scene-ok', 'delete-scene-cancel'].map($) as HTMLButtonElement[]
  const detail = confirmDelete.querySelector('.detail')!
  let deleting: { index: number; file: string; cut: TimeShift } | undefined
  /** A Scene's place in the order, and that order: one that is not in the film counts as if it came last, so all its Notes are its own. */
  const within = (index: number, file: string, order: SceneEntry[]): [number, SceneEntry[]] => (index < 0 ? [order.length, [...order, file]] : [index, order])
  // index: -1 for a page that is not in the film. file: the tile's own, so a grid about to redraw after an Agent's re-order never names another Scene.
  const askDelete = (index: number, file: string) => {
    if (document.querySelector('dialog[open]')) return // a Delete key pressed while a confirm is open (focus on body as main works) retargets nothing
    const inFilm = o.order().map(fileOf)
    const spare = index < 0
    if (spare ? inFilm.includes(file) : inFilm[index] !== file) return // the list redraws in a moment
    // Another place in the film shows this page too: only this one goes, which can be undone, so the Notes stay.
    const shared = inFilm.filter((f) => f === file).length > 1
    const n = shared ? 0 : o.notes.onScene(...within(index, file, o.order())).length
    const row = o.rows()[index]
    deleting = { index, file, cut: row ? { at: row.start, by: row.start - row.end } : { at: 0, by: 0 } }
    $('delete-scene-text').textContent = shared ? `Take ${clipName(file)} out of the film here?` : `Delete ${clipName(file)}${n ? ` and its ${n} Note${n === 1 ? '' : 's'}` : ''}?`
    detail.textContent = shared ? 'Its page and its Notes stay, as the film shows this clip in another place too. Undo brings it back.' : 'Its page moves to the trash.'
    // Refused up front when it could not finish: main would refuse a broken project.json, and Notes that cannot be
    // written could not go with their Scene.
    const why = o.broken() ? brokenSays('try again') : o.notes.writable() ? '' : 'notes.json could not be read, so its Notes could not go with it. Fix notes.json first'
    deleteStatus.textContent = why
    confirmDelete.showModal()
    okDelete.disabled = !!why
  }
  cancelDelete.addEventListener('click', () => confirmDelete.close())
  okDelete.addEventListener('click', async () => {
    const d = deleting
    if (!d) return
    let order: SceneEntry[]
    lockConfirm(confirmDelete, true) // so its answer lands in it, for the Scene it names
    try {
      if (d.index < 0) (await kapecut.project.trashPage(d.file), (order = o.order()))
      else order = await kapecut.project.deleteScene(d.index, d.file, d.cut)
    } catch (e) {
      deleteStatus.textContent = errorText(e) // still open: Delete can be tried again
      void o.changed() // the list as main left it, whatever went wrong
      return
    } finally {
      lockConfirm(confirmDelete, false)
    }
    deleting = undefined
    confirmDelete.close()
    if (d.index < 0) o.trashed()
    else void o.changed()
    // The order main checked, so a Claude re-order meanwhile picks no other Scene's Notes.
    if (order.filter((e) => fileOf(e) === d.file).length < 2) void o.notes.dropScene(...within(d.index, d.file, order))
  })
  // The current Scene, or by key (Delete, Backspace on a Mac keyboard) a focused Scene tile. Its trash button opens the
  // confirm; a disabled one (the last Scene, the last that is on) says why.
  const pressTrash = (e?: KeyboardEvent) => {
    const del = ((e && tileOf(e.target)) ?? sceneList.querySelector('[aria-current]')?.parentElement)?.querySelector<HTMLButtonElement>('.del')
    if (del?.disabled) status.textContent = keptSaid = del.title
    else del?.click()
  }
  provide({
    'move-earlier': step(-1),
    'move-later': step(1),
    'delete-scene': {
      run: (_row, e) => pressTrash(e),
      refused: () => o.order().length < 2 && (status.textContent = keptSaid = LAST_SCENE),
      enabled: () => !o.paused() && o.order().length > 1,
      takesKey: (e) => !e.shiftKey && (e.target === document.body || !!tileOf(e.target)),
    },
  })

  // The pages that are not in the film. Rows and not tiles: a name says more than a picture that may be missing.
  const [spareBox, spareList] = [$('spare-scenes'), $('spare-list')]
  let spares: { file: string; thumb?: string }[] = []
  provide({ 'put-back': { run: (file) => file && o.putIn(file), items: () => spares.map(({ file }) => ({ arg: file, label: clipName(file), enabled: !o.paused() })) } })
  const drawSpares = () => {
    const focused = [...spareList.querySelectorAll('button')].indexOf(document.activeElement as HTMLButtonElement)
    spareBox.hidden = !spares.length
    spareList.replaceChildren(
      ...spares.map(({ file, thumb }) => {
        const item = document.createElement('li')
        item.dataset.file = file
        item.title = `${file}\nNot in the film`
        const img = Object.assign(document.createElement('img'), { alt: '', draggable: false })
        if (thumb) img.src = thumb
        const button = (name: 'add' | 'delete', label: string, title: string, run: () => void) => {
          const b = Object.assign(document.createElement('button'), { innerHTML: icon(name), title: o.paused() ? 'Once the Export is done' : title, disabled: o.paused() })
          b.setAttribute('aria-label', label)
          b.addEventListener('click', run)
          return b
        }
        item.append(
          img,
          Object.assign(document.createElement('span'), { className: 'name', textContent: clipName(file) }),
          button('add', `Put ${clipName(file)} back in the film`, 'Put it back in the film, at the cut nearest to the playhead', () => o.putIn(file)),
          button('delete', `Delete clip ${clipName(file)}`, 'Delete clip: its page moves to the trash', () => askDelete(-1, file)),
        )
        return item
      }),
    )
    if (focused >= 0) spareList.querySelectorAll('button')[focused]?.focus()
  }

  return {
    render,
    /** The pictures of the Scenes in the list, as they come in. */
    thumbs(all: (string | undefined)[]) {
      all.forEach((thumb, i) => thumb && sceneList.children[i]?.querySelector('img')?.setAttribute('src', thumb))
    },
    /** The Scene pages of the folder that are not in the film. */
    spare(list: { file: string; thumb?: string }[]) {
      if (JSON.stringify(list) !== JSON.stringify(spares)) ((spares = list), drawSpares(), menusChanged())
    },
    /** Runs a job in turn with the Scene moves asked for, so an undo never overtakes one. */
    inTurn: (job: () => Promise<unknown>) => (moves = moves.then(job).catch((e) => void (status.textContent = errorText(e)))),
    /** Scene `scene` is on screen. */
    mark(scene: number) {
      const item = sceneList.children[scene]?.firstElementChild
      if (!item || item.hasAttribute('aria-current')) return
      sceneList.querySelector('[aria-current]')?.removeAttribute('aria-current')
      item.setAttribute('aria-current', 'true')
      placeHighlight()
      menusChanged() // Previous and Next Scene
    },
    /** An Export started or ended: the trash buttons and dragging follow. */
    lock() {
      for (const li of tiles()) li.draggable = !o.paused()
      const rows = o.rows()
      sceneList.querySelectorAll<HTMLButtonElement>('.del').forEach((b, i) => setTrash(b, rows, i))
      for (const b of sceneList.querySelectorAll<HTMLButtonElement>('.on')) b.disabled = o.paused()
      drawSpares()
    },
  }
}
