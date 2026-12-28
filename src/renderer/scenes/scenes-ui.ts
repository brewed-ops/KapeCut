import { kapecut } from '../bridge'
import { $, errorText, lockConfirm } from '../dom'
import { icon } from '../icons'
import { menusChanged, provide } from '../menus/commands'
import type { wireNotes } from '../notes/notes-ui'
import { LAST_SCENE } from '../viewer/project'
import { frameCount } from '../viewer/project-time'

type Options = {
  fps: number
  /** The Scenes in order, as laid out now. thumb: a picture of its middle Frame. */
  rows(): { file: string; start: number; len: number; error?: unknown; thumb?: string }[]
  /** project.json's Scenes, which a row about to redraw may be behind. */
  order(): string[]
  /** Which Scene the playhead is in. */
  current(): number
  seek(t: number): void
  /** True while an Export runs. */
  paused(): boolean
  /** True while project.json has an error: main would refuse to write it. */
  broken(): boolean
  notes: ReturnType<typeof wireNotes>
  /** project.json was written, or its write failed: read it again. */
  changed(): void
}

/** The Scenes of the Project, under the Library: click one to go to its first Frame, delete one with its trash. */
export function wireScenes(o: Options) {
  const sceneList = $('scene-list')
  // The list's one highlight (scenes.css #scene-list::before) slides to the current row, so it survives the list's rebuild.
  const placeHighlight = () => {
    const row = sceneList.querySelector('[aria-current]')?.parentElement
    if (!row) return
    sceneList.style.setProperty('--current-y', `${row.offsetTop}px`)
    sceneList.style.setProperty('--current-h', `${row.offsetHeight}px`)
  }
  // A row that changes size after (a thumbnail landing, fonts, zoom) moves the rows under it: render observes each.
  const rowSizes = new ResizeObserver(placeHighlight)

  /** A Scene row's trash, of `scenes` rows: off, saying why, for the last Scene and while an Export runs (main refuses both too). */
  const setTrash = (b: HTMLButtonElement, scenes: number) => {
    b.disabled = o.paused() || scenes < 2
    b.title = scenes < 2 ? LAST_SCENE : o.paused() ? 'Delete Scenes once the Export is done' : 'Delete Scene (Delete)'
  }

  // Rebuilt after every reload; mark() then marks the current Scene. Clicking a Scene seeks to its first Frame.
  // The rebuild marks the playhead's Scene itself, so the highlight never drops out (and stays right if a reload threw
  // and mark() does not follow); a changed row slides there.
  const render = () => {
    const current = o.current()
    const rows = o.rows()
    sceneList.replaceChildren(
      ...rows.map(({ file, start, len, error, thumb }, i) => {
        const item = document.createElement('li')
        item.innerHTML =
          '<button><img alt=""><span class="text"><span class="name"></span><span class="eyebrow"></span><span class="badge" hidden>' + icon('error-circle') + 'Scene error</span></span></button>'
        const button = item.firstElementChild as HTMLButtonElement
        if (thumb) button.querySelector('img')!.src = thumb
        button.querySelector('.name')!.textContent = `${String(i + 1).padStart(2, '0')}  ${file}`
        button.querySelector('.eyebrow')!.textContent = `${len.toFixed(2)}s · ${frameCount(len, o.fps)} F`
        button.querySelector<HTMLElement>('.badge')!.hidden = !error
        button.addEventListener('click', () => o.seek(start))
        if (i === current) button.setAttribute('aria-current', 'true')
        // Shown on the row's hover or focus (scenes.css). Off for the last Scene and while an Export runs (lock).
        const del = item.appendChild(Object.assign(document.createElement('button'), { className: 'del', innerHTML: icon('delete') }))
        del.setAttribute('aria-label', `Delete Scene ${file}`)
        del.setAttribute('aria-keyshortcuts', 'Delete Backspace')
        setTrash(del, rows.length)
        del.addEventListener('click', () => askDelete(i, file))
        return item
      }),
    )
    placeHighlight() // rows may have changed height (a Scene error badge)
    rowSizes.disconnect()
    for (const li of sceneList.children) rowSizes.observe(li, { box: 'border-box' }) // the row's whole height, padding too
  }

  // Deleting a Scene (#17): main takes it out of project.json and trashes its page, then the page re-reads project.json
  // and drops the Scene's Notes. Both writes are the app's own, so neither is Claude activity.
  const confirmDelete = $('delete-scene') as HTMLDialogElement
  const deleteStatus = $('delete-scene-status')
  const [okDelete, cancelDelete] = ['delete-scene-ok', 'delete-scene-cancel'].map($) as HTMLButtonElement[]
  let deleting: { index: number; file: string } | undefined
  // file: the row's own, so a list about to redraw after Claude's re-order never names another Scene.
  const askDelete = (index: number, file: string) => {
    if (document.querySelector('dialog[open]')) return // a Delete key pressed while a confirm is open (focus on body as main works) retargets nothing
    if (o.order()[index] !== file) return // the list redraws in a moment
    const n = o.notes.onScene(index, o.order()).length
    deleting = { index, file }
    $('delete-scene-text').textContent = `Delete ${file}${n ? ` and its ${n} Note${n === 1 ? '' : 's'}` : ''}?`
    // Refused up front when it could not finish: main would refuse a broken project.json, and Notes that cannot be
    // written could not go with their Scene.
    const why = o.broken() ? 'project.json has an error. Fix it, save, then try again' : o.notes.writable() ? '' : 'notes.json could not be read, so its Notes could not go with it. Fix notes.json first'
    deleteStatus.textContent = why
    confirmDelete.showModal()
    okDelete.disabled = !!why
  }
  cancelDelete.addEventListener('click', () => confirmDelete.close())
  okDelete.addEventListener('click', async () => {
    const d = deleting
    if (!d) return
    let order: string[]
    lockConfirm(confirmDelete, true) // so its answer lands in it, for the Scene it names
    try {
      order = await kapecut.project.deleteScene(d.index, d.file)
    } catch (e) {
      deleteStatus.textContent = errorText(e) // still open: Delete can be tried again
      o.changed() // the list as main left it, whatever went wrong
      return
    } finally {
      lockConfirm(confirmDelete, false)
    }
    deleting = undefined
    confirmDelete.close()
    o.changed()
    void o.notes.dropScene(d.index, order) // the order main checked, so a Claude re-order meanwhile picks no other Scene's Notes
  })
  // The current Scene, or by key (Delete, Backspace on a Mac keyboard) a focused Scene row. Its trash button opens the
  // confirm, so a disabled one (the last Scene, an Export) does nothing.
  const focusedRow = (e: KeyboardEvent) => (e.target as Element).closest?.('#scene-list > li')
  provide({
    'delete-scene': {
      run: (_row, e) => ((e && focusedRow(e)) ?? sceneList.querySelector('[aria-current]')?.parentElement)?.querySelector<HTMLButtonElement>('.del')?.click(),
      enabled: () => !o.paused() && o.order().length > 1,
      takesKey: (e) => !e.shiftKey && (e.target === document.body || !!focusedRow(e)),
    },
  })

  return {
    render,
    /** Scene `scene` is on screen. */
    mark(scene: number) {
      const item = sceneList.children[scene]?.firstElementChild
      if (!item || item.hasAttribute('aria-current')) return
      sceneList.querySelector('[aria-current]')?.removeAttribute('aria-current')
      item.setAttribute('aria-current', 'true')
      placeHighlight()
      menusChanged() // Previous and Next Scene
    },
    /** An Export started or ended: the trash buttons follow. */
    lock() {
      for (const b of sceneList.querySelectorAll<HTMLButtonElement>('.del')) setTrash(b, sceneList.children.length)
    },
  }
}
