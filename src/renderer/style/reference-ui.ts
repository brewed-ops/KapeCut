import { kapecut } from '../bridge'
import { $, errorText, toast } from '../dom'
import { icon } from '../icons'
import { onTools, toolsWait } from '../video-tools/video-tools-ui'
import { openScene, type SceneWindow } from '../viewer/scene'
import { projectUrl, scaleSize } from '../viewer/project'
import { REFERENCE, type Reference, type Sample } from './reference'
import type { Style } from './template'
import { replaceStyle } from './use-template'

/**
 * The user's own video or picture as the look of the film (#84), on the style screen and in the Templates tab: one entry in
 * each (offerReference) and one dialog. It takes the file, hands over the prompt, shows the Agent's sample Scene and, on the
 * user's yes, makes that Style the Project's. Which of these it shows follows from what is on the disk.
 */
const PAGE = `
  <h2 id="own-title"></h2>
  <p id="own-text"></p>
  <div id="own-stills" tabindex="0" role="group" aria-label="The stills"></div>
  <div id="own-sample"></div>
  <progress id="own-progress" max="1" aria-label="Making stills"></progress>
  <p class="detail" id="own-detail"></p>
  <p id="own-status" role="status"></p>
  <div class="row">
    <button id="own-remove">Remove the stills</button><i></i>
    <button id="own-close"></button><button id="own-other"></button><button class="primary" id="own-main"></button>
  </div>`

type View = 'empty' | 'working' | 'stills' | 'sample' | 'used'
type Entry = { button: HTMLButtonElement; used: (style: Style | null) => unknown }
const entries: Entry[] = []
let dialog: HTMLDialogElement
let copyPrompt: (reference: Reference) => Promise<unknown> = async () => {}
let now: Reference | null = null
let view: View = 'empty'
let failed = '' // what went wrong last, until something else happens
let stopped = false // the last work, by the user

const count = (n: number) => `${n} still${n === 1 ? '' : 's'}`
const SAY: Record<View, (r: Reference | null) => { title: string; text: string; detail?: string; main?: string; other?: string; close: string }> = {
  empty: () => ({
    title: 'Use a look you like.',
    text: 'Drop a video or picture here. KapeCut makes still pictures of it, and your Agent writes a Style from those: the look and the way it moves, never its logos, people or words.',
    detail: 'Only the stills go into the Project, in a hidden folder. Your file is not copied, moved or changed. A video can be up to 10 minutes long.',
    main: 'Choose a file',
    close: 'Cancel',
  }),
  working: () => ({ title: 'Making stills.', text: toolsWait() || 'More of them where the picture changes.', close: 'Cancel' }),
  stills: (r) => ({
    title: r!.kind === 'video' ? `${count(r!.stills.length)}, ready for your Agent.` : 'The picture is ready for your Agent.',
    text: 'Copy the prompt and paste it into your Agent. It makes one sample Scene, which you see here, and waits for your yes before it makes more.',
    detail: `${r!.kind === 'picture' ? 'A picture does not move, so your Agent chooses the motion and tells you what it chose. ' : ''}The stills stay in the Project, hidden from the Library, until you remove them. A Style you have now stays until you say yes to the sample.`,
    main: 'Copy the prompt',
    other: 'Use another file',
    close: 'Close',
  }),
  sample: () => ({
    title: 'Your Agent\'s sample.',
    text: 'If this is the look, use it, then tell your Agent yes. If not, tell your Agent what to change: the sample here follows.',
    main: 'Use this Style',
    other: 'Copy the prompt again',
    close: 'Not yet',
  }),
  used: () => ({ title: 'This is the Style now.', text: 'Tell your Agent: yes, go on. It makes the rest of the video in this look.', close: 'Done' }),
}

/** The entries say where things stand, so the user finds the sample again. */
const ENTRY: Record<'empty' | 'stills' | 'sample', [string, string]> = {
  empty: ['Your own look', 'Drop a video or picture, or click'],
  stills: ['Your reference', 'Its stills wait for your Agent'],
  sample: ['See the sample', 'Your Agent made one Scene in it'],
}
const stateOf = (r: Reference | null) => (r?.sample ? 'sample' : r ? 'stills' : 'empty')

function draw() {
  for (const { button } of entries) {
    const [name, about] = ENTRY[stateOf(now)]
    button.querySelector('b')!.textContent = name
    button.querySelector('span')!.textContent = button.title = about // the tab has room for the name only
    button.classList.toggle('ready', stateOf(now) === 'sample')
  }
  const say = SAY[view](now)
  for (const [id, text] of Object.entries({ title: say.title, text: say.text, detail: say.detail, close: say.close, other: say.other, main: say.main })) {
    $(`own-${id}`).textContent = text ?? ''
    $(`own-${id}`).hidden = !text
  }
  const wrong = view === 'sample' ? now!.sample!.problems : []
  $('own-status').textContent = failed || (wrong.length ? `Not whole yet: ${wrong.join('; ')}. Your Agent may still be at work.` : '')
  ;($('own-main') as HTMLButtonElement).disabled = wrong.length > 0
  $('own-remove').hidden = view !== 'stills' && view !== 'sample'
  $('own-progress').hidden = view !== 'working'
  drawStills()
  void drawSample()
}

let stillsOf = ''
function drawStills() {
  const box = $('own-stills')
  box.hidden = view !== 'stills'
  const key = view === 'stills' ? JSON.stringify(now!.stills) : ''
  if (key === stillsOf) return
  stillsOf = key
  box.classList.toggle('one', now?.kind === 'picture')
  box.replaceChildren(
    ...(key ? now!.stills : []).map(({ file, time }) => {
      const tile = document.createElement('figure')
      // ?v=: another reference may have a still of the same name.
      tile.append(Object.assign(new Image(), { src: `${projectUrl(`${REFERENCE}/${file}`)}?v=${Date.now()}`, alt: '', draggable: false }))
      if (now!.kind === 'video') tile.append(Object.assign(document.createElement('figcaption'), { textContent: `${time.toFixed(1)} s` }))
      return tile
    }),
  )
}

const divisor = (a: number, b: number): number => (b ? divisor(b, a % b) : a)
let plays = 0 // the last one drawn wins
let playing: Sample | undefined
/** Plays the sample over and over, small: the page itself, as the Stage plays a Scene. again: its files changed. */
async function drawSample(again = false) {
  const box = $('own-sample')
  const sample = dialog.open && view === 'sample' ? now!.sample! : undefined
  box.hidden = !sample
  if (!again && sample?.scene === playing?.scene && JSON.stringify(sample?.size) === JSON.stringify(playing?.size)) return
  playing = sample
  const me = ++plays
  box.replaceChildren()
  if (!sample?.scene || !sample.size) return
  const most = Math.min(1, 560 / sample.size.w, Math.max(160, Math.min(400, innerHeight - 290)) / sample.size.h) // its buttons stay in the smallest window
  // To a size where both sides come out whole and even: else the Scene leaves a line of its last pixel open.
  const step = (2 * sample.size.w) / divisor(sample.size.w, sample.size.h)
  const steps = Math.floor((sample.size.w * most) / step) // none for an odd shape: then as close as it gets
  const scale = steps ? (steps * step) / sample.size.w : most
  const { w, h } = scaleSize(sample.size, scale)
  const frame = Object.assign(document.createElement('iframe'), { width: String(w), height: String(h), title: 'The sample Scene', tabIndex: -1 })
  try {
    const loaded = new Promise((r) => frame.addEventListener('load', r, { once: true }))
    frame.src = `${projectUrl(sample.scene)}?scale=${scale}&v=${Date.now()}`
    box.append(frame)
    await loaded
    if (me !== plays) return
    frame.contentDocument?.head.insertAdjacentHTML('beforeend', '<style>html,body{margin:0!important;overflow:hidden!important}#c{display:block}</style>')
    const page = frame.contentWindow as unknown as SceneWindow
    const { total } = await openScene(page, sample.size, 0, scale)
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return void (await page.renderAt!(total / 2))
    const start = performance.now()
    for (;;) {
      const at = await new Promise<number>(requestAnimationFrame)
      if (me !== plays) return
      await page.renderAt!((Math.max(0, at - start) / 1000) % (total || 1))
    }
  } catch (e) {
    if (me === plays) box.replaceChildren(Object.assign(document.createElement('p'), { textContent: `The sample does not draw: ${errorText(e)}` })) // the page's own text, never markup
  }
}

let reads = 0
/** Reads the disk again. to: what to show then, unless it is what the disk says. */
async function refresh(to?: View) {
  const me = ++reads
  const read = await kapecut.reference.get().catch(() => null)
  if (me !== reads) return
  now = read
  if (to || (view !== 'working' && view !== 'used')) view = to ?? stateOf(now)
  draw()
}

/** Takes a file: job makes its stills, false when the user picked none. */
async function take(job: () => Promise<unknown>) {
  if (view === 'working') return
  failed = ''
  view = 'working'
  ;($('own-progress') as HTMLProgressElement).value = 0
  draw()
  if (!dialog.open) dialog.showModal()
  stopped = false
  await job().catch((e) => ((stopped = errorText(e) === 'Cancelled'), (failed = stopped ? '' : errorText(e))))
  await refresh(undefined).then(() => ((view = stateOf(now)), draw()))
}
const takeFiles = (files: File[]) => take(() => (files.length === 1 ? kapecut.reference.take(files[0]) : Promise.reject(new Error('Drop one video or picture'))))

/**
 * The stills of the video to follow (#115), with this dialog over its screen; made already: only shows where things stand. False: the
 * user stopped it. Throws in plain words when the video cannot be read, with the dialog shut: the screen says it.
 */
export async function study(made: boolean) {
  if (made) return dialog.showModal(), await refresh(), true
  if (view === 'working') return false
  await take(kapecut.reference.study)
  const [why, done] = [failed, view === 'stills' || view === 'sample']
  if (!stopped && !why && done) return true
  dialog.close()
  if (why) throw new Error(why)
  return false
}

/** The user's yes. */
async function use() {
  failed = ''
  const main = $('own-main') as HTMLButtonElement
  main.disabled = true
  try {
    if (!(await replaceStyle(now?.sample?.name ?? 'the new one', (sure) => kapecut.reference.use(sure)))) return draw()
    await refresh('used')
    const style = await kapecut.templates.style().catch(() => null)
    for (const e of entries) await e.used(style)
  } catch (e) {
    failed = errorText(e)
    draw()
  }
}

/** Once, when a Project is open. copy: copies the prompt for this reference. */
export function wireReference(copy: typeof copyPrompt) {
  copyPrompt = copy
  dialog = Object.assign(document.createElement('dialog'), { className: 'confirm own', id: 'own', innerHTML: PAGE })
  dialog.setAttribute('aria-labelledby', 'own-title')
  document.body.append(dialog)
  const act = (id: string, run: () => unknown) => $(id).addEventListener('click', () => void run())
  const prompt = async () => now && (await copyPrompt(now))
  act('own-main', () => (view === 'empty' ? take(kapecut.reference.choose) : view === 'stills' ? prompt() : use()))
  act('own-other', () => (view === 'stills' ? take(kapecut.reference.choose) : prompt()))
  act('own-close', () => (view === 'working' ? kapecut.reference.cancel() : dialog.close()))
  act('own-remove', async () => {
    failed = ''
    await kapecut.reference.remove().then(() => toast('The stills are in the trash'), (e) => (failed = errorText(e)))
    await refresh()
  })
  dialog.addEventListener('cancel', (e) => {
    if (view !== 'working') return
    e.preventDefault() // Escape stops the work; the dialog then says where things stand
    void kapecut.reference.cancel()
  })
  onTools(() => view === 'working' && draw())
  dialog.addEventListener('close', () => {
    failed = ''
    if (view === 'used') view = stateOf(now)
    draw()
  })
  dialog.addEventListener('keydown', (e) => e.stopPropagation()) // not the transport's, the Notes' or the wall's
  kapecut.reference.onProgress((done) => void (($('own-progress') as HTMLProgressElement).value = done))
  let resized: ReturnType<typeof setTimeout> | undefined
  window.addEventListener('resize', () => (clearTimeout(resized), (resized = setTimeout(() => void drawSample(true), 200)))) // it is drawn to fit the window
  let soon: ReturnType<typeof setTimeout> | undefined
  kapecut.onFileSaved((file) => {
    if (!file.startsWith(`${REFERENCE}/`) || view === 'working') return
    clearTimeout(soon) // an Agent saves several files at once
    soon = setTimeout(() => void refresh().then(() => file.startsWith(`${REFERENCE}/style/`) && drawSample(true)), 300)
  })

  // A file from disk over an entry's zone, or anywhere while the dialog is open, is a reference: seen here first, so the
  // window neither shows its "copy them in" overlay nor copies the file into the Library.
  const zones = () => (dialog.open ? [dialog] : [...document.querySelectorAll<HTMLElement>('[data-own-zone]')])
  const over = (e: DragEvent) =>
    e.dataTransfer?.types.includes('Files')
      ? zones().find((z) => {
          if (z === dialog) return true
          const { left, right, top, bottom } = z.getBoundingClientRect()
          return z.checkVisibility({ visibilityProperty: true }) && e.clientX >= left && e.clientX < right && e.clientY >= top && e.clientY < bottom
        })
      : undefined
  const mark = (zone?: HTMLElement) => {
    for (const z of [dialog, ...document.querySelectorAll('[data-own-zone]')]) z.classList.toggle('own-over', z === zone)
  }
  window.addEventListener(
    'dragover',
    (e) => {
      const zone = over(e)
      mark(zone)
      if (!zone) return
      e.preventDefault()
      e.stopImmediatePropagation()
      $('files').classList.remove('dropping')
    },
    true,
  )
  window.addEventListener('dragleave', (e) => !e.relatedTarget && mark(), true)
  window.addEventListener(
    'drop',
    (e) => {
      const zone = over(e)
      mark()
      if (!zone) return
      e.preventDefault()
      e.stopImmediatePropagation()
      $('files').classList.remove('dropping')
      void takeFiles([...(e.dataTransfer?.files ?? [])])
    },
    true,
  )
  void refresh()
}

/** Puts the entry in host. zone: where a dropped file is a reference. used: the user said yes, the Project has this Style now. */
export function offerReference(host: HTMLElement, zone: HTMLElement | null, used: Entry['used']) {
  const button = Object.assign(document.createElement('button'), { className: 'own-entry', innerHTML: `${icon('video')}<b></b><span></span>` })
  const target = zone ?? button
  target.dataset.ownZone = ''
  button.addEventListener('click', () => (dialog.showModal(), void refresh()))
  host.append(button)
  entries.push({ button, used })
  draw()
}
