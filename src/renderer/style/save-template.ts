import type { FilmLook, Media } from '../../main/save-template'
import { kapecut } from '../bridge'
import { $, errorText, toast } from '../dom'
import { onSaved } from '../files/saves'
import { exportVideo } from '../export/export-video'
import { isOurs, onOurs } from '../agent/ours'
import { menusChanged, provide } from '../menus/commands'
import { scaleSize, type Size } from '../viewer/project'
import { toolsWait } from '../video-tools/video-tools-ui'
import { sceneLayout } from '../viewer/scene-layout'
import { MAX_LINE, MAX_NAME } from './template'

const MANY = 6 // Scenes: more than this make a long clip, so only the first ones start picked
const SHORT_SIDE = 540 // of the clip: sharp at 2x on a tile
const CLIP_BITS = 8 * 2 ** 20 * 8 * 0.7 // what the reader takes (8 MB), with room for an encoder that overshoots
const MAX_BITRATE = 3_000_000

const PAGE = `<dialog class="confirm" id="save-template" aria-labelledby="save-template-title" closedby="any">
  <h2 class="eyebrow" id="save-template-title">Save as Template</h2>
  <div id="save-template-lack" hidden>
    <p id="save-template-lacks"></p>
    <p class="detail">A Template needs a written guide and a motion helper, so your AI can make other Scenes in this look. Your AI can write both from this film. <span id="save-template-how"></span>This window goes on by itself once they are there.</p>
  </div>
  <form id="save-template-form" hidden>
    <fieldset>
      <label for="save-template-name">Name</label><input id="save-template-name" required maxlength="${MAX_NAME}" spellcheck="false" autocomplete="off" />
      <label for="save-template-line">In one line</label><input id="save-template-line" maxlength="${MAX_LINE}" autocomplete="off" />
      <div class="head" id="save-template-pick">Scenes that show the look</div>
      <ul id="save-template-scenes" aria-labelledby="save-template-pick"></ul>
      <div id="save-template-media" hidden><div class="head" id="save-template-ask">Take these pictures and videos along?</div><ul aria-labelledby="save-template-ask"></ul></div>
      <p class="detail" id="save-template-along"></p>
      <p class="detail">The words in these Scenes go with them. Notes and sound never do. This Project stays as it is.</p>
    </fieldset>
  </form>
  <p id="save-template-status" role="status"></p>
  <div id="save-template-bar" hidden><i></i></div>
  <div class="row"><button type="button" id="save-template-cancel">Cancel</button><button class="primary" type="button" id="save-template-prompt" hidden>Copy prompt</button><button class="primary" id="save-template-ok" form="save-template-form">Save</button></div>
</dialog>`

/** A Scene of the open film. error: it did not open. loaded: the Project files its page has loaded. colors: of its light Parts. */
export type FilmScene = { file: string; thumb?: string; error?: string; loaded: string[]; colors: string[] }
type Drawn = { canvas: HTMLCanvasElement; renderAt: (t: number) => unknown; total: number }
type Options = {
  size: Size
  fps: number
  scenes(): FilmScene[]
  /** Not while an Export runs or waits. */
  free(): boolean
  /** Opens pages out of sight at the Design size, as an Export does, by page. A failure starts with the page's name and a colon. */
  open(pages: string[], url: (page: string) => string, signal: AbortSignal): Promise<{ scenes: Map<string, Drawn>; close(): void }>
  /** A save runs: nothing else may Export or change the Project. */
  busy(on: boolean): void
  /** Has the user's AI write what is missing: asks it, or copies the prompt for it. */
  write(missing: string[]): unknown
  saved(): unknown
}

const mb = (bytes: number) => (bytes < 2 ** 20 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 2 ** 20).toFixed(1)} MB`)
const named = (files: string[]) => files.map((f) => f.split('/').pop()).join(', ')

/** File > Save as Template (#85): the film's Style and the Scenes the user picks, as a Template of their own. */
export function wireSaveTemplate(o: Options) {
  document.body.insertAdjacentHTML('beforeend', PAGE)
  const at = (id: string) => $(`save-template-${id}`)
  const dialog = $('save-template') as HTMLDialogElement
  const [form, status, bar] = [at('form') as HTMLFormElement, at('status'), at('bar')]
  const [name, line, save] = [at('name') as HTMLInputElement, at('line') as HTMLInputElement, at('ok') as HTMLButtonElement]
  const fields = form.querySelector('fieldset')!
  const mediaList = at('media').querySelector('ul')!
  let film: FilmScene[] = []
  let look: FilmLook | undefined
  let saving: AbortController | undefined
  const loaded = () => Object.fromEntries(film.map((s) => [s.file, s.loaded]))
  const ticked = (list: Element) => [...list.querySelectorAll<HTMLInputElement>('input:checked')].map((i) => i.value)

  const row = (value: string, checked: boolean) => {
    const li = document.createElement('li')
    const label = document.createElement('label')
    const input = Object.assign(document.createElement('input'), { type: 'checkbox', value, checked })
    label.append(input)
    li.append(label)
    return { li, label, input }
  }
  const text = (className: string, textContent: string) => Object.assign(document.createElement('span'), { className, textContent })
  const sceneRow = (s: FilmScene, i: number) => {
    const { li, label, input } = row(s.file, !s.error && i < MANY)
    input.disabled = !!s.error
    if (s.error) label.title = s.error
    const pic = s.thumb ? Object.assign(new Image(), { src: s.thumb, alt: '' }) : text('pic', '')
    label.append(pic, text('name', s.file), ...(s.error ? [text('why', 'does not open')] : []))
    return li
  }
  const mediaRow = (m: Media, checked: boolean) => {
    const { li, label } = row(m.file, checked)
    const why = m.style ? 'Part of the look.' : ''
    const use = m.scenes.length ? `${m.scenes.join(', ')} may not draw without it.` : ''
    label.append(text('name', m.file), text('why', `${mb(m.size)}${m.video ? ' video' : ''}. ${why} ${use}`.replace(/\s+/g, ' ').trim()))
    return li
  }
  const said = new Map<string, boolean>() // what the user answered per picture, kept while the Scenes change
  /** The pictures the picked Scenes and the Style use, and what else goes along. */
  const follow = () => {
    const scenes = ticked(at('scenes'))
    const media = look!.media.map((m) => ({ ...m, scenes: m.scenes.filter((s) => scenes.includes(s)) })).filter((m) => m.style || m.scenes.length)
    // A picture of the Style is part of the look, so it starts ticked. Footage and the user's own pictures never do.
    mediaList.replaceChildren(...media.map((m) => mediaRow(m, said.get(m.file) ?? (m.style && !m.video))))
    at('media').hidden = !media.length
    const along = [...new Set(scenes.flatMap((s) => look!.along[s] ?? []))]
    at('along').textContent = `Goes along: the look${along.length ? `, ${named(along)}` : ''}.`
    save.disabled = !scenes.length
  }

  /** Fills the window for the film as it is on disk now. again: it is open already, so what was typed stays. */
  const fill = async (again = false) => {
    film = o.scenes().filter((s, i, all) => all.findIndex((x) => x.file === s.file) === i)
    look = await kapecut.saveTemplate.look(loaded())
    const lacks = look.missing
    if (again && !form.hidden && !lacks.length) return
    at('lack').hidden = at('prompt').hidden = !lacks.length
    form.hidden = save.hidden = !!lacks.length
    if (lacks.length === 2) at('lacks').textContent = 'The look of this film is not written down yet.'
    else if (lacks.length) at('lacks').textContent = `One half of the look is not written down yet: ${lacks[0] === 'style/style.md' ? 'how it looks (style/style.md)' : 'how it moves (style/motion.js)'}.`
    if (lacks.length) return
    said.clear()
    name.value = ''
    line.value = look.line
    at('scenes').replaceChildren(...film.map(sceneRow))
    follow()
    if (again) name.focus()
  }

  const show = async () => {
    if (document.querySelector('dialog[open]')) return
    status.textContent = ''
    bar.hidden = true
    try {
      await fill()
    } catch (e) {
      at('lack').hidden = form.hidden = at('prompt').hidden = save.hidden = true
      status.textContent = errorText(e)
    }
    if (document.querySelector('dialog[open]')) return
    dialog.showModal()
    ;(form.hidden ? at('cancel') : name).focus()
  }

  const progress = (textNow: string, done = 0) => {
    status.textContent = textNow
    ;(bar.firstElementChild as HTMLElement).style.transform = `scaleX(${done})`
  }
  const setSaving = (ctl: AbortController | undefined) => {
    saving = ctl
    fields.disabled = save.disabled = !!ctl
    at('cancel').textContent = ctl ? 'Stop' : 'Cancel'
    bar.hidden = !ctl
    dialog.setAttribute('closedby', ctl ? 'closerequest' : 'any') // Escape stops a save, a click beside the window does not
    if (ctl) at('cancel').focus() // the button pressed is off now
    o.busy(!!ctl)
  }

  /** Draws the staged Scenes, from the Template's own folder, into the clip; the length in seconds to take the still at. */
  const makeClip = async (scenes: { file: string; page: string }[], signal: AbortSignal) => {
    progress('Opening the Scenes from the Template')
    const pages = await o.open(scenes.map((s) => s.page), (page) => `/saving/${page.split('/').map(encodeURIComponent).join('/')}`, signal)
    try {
      const k = Math.min(1, SHORT_SIDE / Math.min(o.size.w, o.size.h))
      const { w, h } = scaleSize(o.size, k)
      const small = Object.assign(document.createElement('canvas'), { width: w, height: h })
      const g = small.getContext('2d')!
      g.imageSmoothingQuality = 'high'
      // Whole Scenes, whatever part of them the film plays.
      const layout = sceneLayout([...pages.scenes].map(([file, { total }]) => ({ file, total })), o.fps)
      const total = layout.duration
      await exportVideo({
        // Drawn at the Design size and made small here, so a Scene that knows no ?scale= does as well.
        layout,
        page: (page) => ({
          canvas: small,
          renderAt: async (t) => {
            const s = pages.scenes.get(page)!
            try {
              await s.renderAt(t)
            } catch (e) {
              throw new Error(`${page}: ${errorText(e)}`)
            }
            g.drawImage(s.canvas, 0, 0, w, h)
          },
        }),
        fps: o.fps,
        sink: kapecut.saveTemplate,
        signal,
        onProgress: (done) => progress(`Making the clip ${Math.floor(done * 100)}%`, done),
        bitrate: Math.min(MAX_BITRATE, Math.floor(CLIP_BITS / total)),
      })
      // The middle of the Scene at the middle of the film, as its picture in the Scenes grid: never a cut or an empty start.
      const mid = layout.rows().find((r) => r.end >= total / 2)
      return mid ? (mid.start + mid.end) / 2 : total / 2
    } finally {
      pages.close()
    }
  }

  const run = async () => {
    const scenes = ticked(at('scenes'))
    if (saving || !look || !scenes.length) return
    const colors = film.filter((s) => scenes.includes(s.file)).flatMap((s) => s.colors)
    const ctl = new AbortController()
    let staged: Awaited<ReturnType<typeof kapecut.saveTemplate.begin>> | undefined
    setSaving(ctl)
    progress('Copying the look and the Scenes')
    let done = false
    try {
      staged = await kapecut.saveTemplate.begin({ name: name.value, line: line.value, scenes, take: ticked(mediaList), colors }, loaded())
      ctl.signal.throwIfAborted()
      const stillAt = await makeClip(staged.scenes, ctl.signal)
      ctl.signal.throwIfAborted()
      progress(toolsWait() || 'Finishing', 1)
      await kapecut.saveTemplate.finish(stillAt)
      done = true
    } catch (e) {
      const lost = await kapecut.saveTemplate.abort().catch(() => [])
      status.textContent = ctl.signal.aborted ? 'Stopped. Nothing was saved.' : why(errorText(e), staged, lost)
    } finally {
      setSaving(undefined)
    }
    if (!done) return
    dialog.close()
    toast(`${name.value.trim()} is on the wall of Templates`)
    await o.saved()
  }
  /** What went wrong, for the user: a Scene that broke is named as the film names it, with what it was not given. */
  const why = (error: string, staged: { scenes: { file: string; page: string }[]; left: Record<string, string[]> } | undefined, lost: string[]) => {
    const broke = staged?.scenes.find((s) => error.startsWith(`${s.page}: `))
    if (!broke) return error
    const left = staged!.left[broke.file]
    if (left) requestAnimationFrame(() => at('media').scrollIntoView({ block: 'nearest' })) // once the text below has made the form shorter
    if (left) return `${broke.file} does not draw without ${left.join(', ')}. Tick it to take it along, or leave that Scene out.`
    const reason = lost.length ? `it loads ${lost.join(', ')} in a way KapeCut cannot follow. Have your AI write each path out whole in the Scene, then save again.` : error.slice(broke.page.length + 2)
    return `${broke.file} does not draw away from this Project: ${reason}`
  }

  at('scenes').addEventListener('change', follow)
  mediaList.addEventListener('change', (e) => {
    const box = e.target as HTMLInputElement
    said.set(box.value, box.checked)
  })
  form.addEventListener('submit', (e) => {
    e.preventDefault()
    void run()
  })
  const cancel = () => {
    if (!saving) return dialog.close()
    saving.abort()
    void kapecut.saveTemplate.abort().catch(() => {}) // also stops ffmpeg; run's own catch reports
  }
  at('cancel').addEventListener('click', cancel)
  dialog.addEventListener('cancel', (e) => saving && (e.preventDefault(), cancel())) // Escape
  dialog.addEventListener('close', () => saving && cancel()) // a second Escape in a row closes without asking
  at('prompt').addEventListener('click', () => look && o.write(look.missing))
  onOurs(() => {
    at('how').textContent = isOurs() ? '' : 'Paste the prompt into it. '
    at('prompt').textContent = isOurs() ? 'Ask your AI' : 'Copy prompt'
  })
  // The Agent writes what was missing while the window waits.
  onSaved('style', ({ what }) => {
    if (dialog.open && !saving && !at('lack').hidden && what === 'style') void fill(true).catch((e) => (status.textContent = errorText(e)))
  })
  provide({ 'save-template': { run: show, enabled: () => o.free() && !saving && o.scenes().length > 0 } })
  menusChanged()
}
