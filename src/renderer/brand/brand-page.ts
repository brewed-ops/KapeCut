import { kapecut } from '../bridge'
import { LOOKS, readStyle } from '../captions/captions'
import { NAMES as LOOK_NAMES } from '../captions/captions-tab'
import { $, errorText, lockConfirm } from '../dom'
import { icon } from '../icons'
import { FAMILIES, loadHere } from '../over/fonts'
import { drawCaption } from '../viewer/edits'
import { captionsOf, coloursIn, hardToRead, hexOf, LIMITS, logoOn, mainColours, MOST_COLOURS, USES, type Brand, type BrandChange, type BrandFont, type Brands, type FontRole, type Ground, type Use } from './brand'

const MAC = document.documentElement.dataset.platform === 'darwin'
const TRASH = MAC ? 'Trash' : 'Recycle Bin'
const USE_NAMES: Record<Use, string> = { ground: 'Ground', words: 'Words', accent: 'Accent' }
const MOST_PIXELS = 50e6 // a logo is drawn in every Frame, so it is in memory whole
const SAYS = ['Come', 'by', 'and', 'say', 'hi']

const well = (ground: Ground, name: string) => `
  <div class="brand-logo" data-ground="${ground}">
    <button class="brand-well" aria-describedby="brand-logo-hint brand-${ground}-note"></button>
    <div><span>${name}</span><button class="brand-quiet" data-act="remove" aria-label="Remove the logo ${name.toLowerCase()}">Remove</button></div>
    <p id="brand-${ground}-note"></p>
  </div>`
const fontRow = (role: FontRole, name: string) => `
  <div class="brand-field"><label for="brand-${role}">${name}</label><select id="brand-${role}"></select><button class="brand-button" data-font="${role}" aria-label="Use a font file for ${name.toLowerCase()}">Use a file</button></div>`
const PAGE = `
  <div id="brand-none">
    <h2>Your brand</h2>
    <p>Your logo, colours, fonts and caption look, kept in one place for every new film. Make one for each client if you have several.</p>
    <button class="primary" data-act="make">${icon('add')}Make a brand</button>
  </div>
  <div id="brand-some">
    <h2 id="brand-list-title">Your brands</h2>
    <div id="brand-list" role="group" aria-labelledby="brand-list-title"></div>
    <div id="brand-edit">
      <div class="brand-fields">
        <div class="card">
          <div class="brand-field"><label for="brand-name">Name</label><input id="brand-name" type="text" maxlength="60" /></div>
          <div class="brand-field"><span id="brand-used-label">Use for new films</span><button id="brand-used" role="switch" aria-labelledby="brand-used-label"><i aria-hidden="true"></i></button></div>
        </div>
        <h2>Logo</h2>
        <div class="card brand-pad">
          <div class="brand-logos">${well('dark', 'On dark')}${well('light', 'On light')}</div>
          <p id="brand-logo-hint">Drop, click or paste. PNG, SVG, WebP or JPG.</p>
        </div>
        <h2>Colours</h2>
        <div class="card brand-pad">
          <ul id="brand-colours" aria-label="Colours"></ul>
          <button class="brand-button" id="brand-add-colour">${icon('add')}Add a colour</button>
          <div id="brand-offers" role="group" aria-labelledby="brand-offers-label"><span id="brand-offers-label">From your logo</span></div>
        </div>
        <h2>Fonts</h2>
        <div class="card">
          ${fontRow('headline', 'Headlines')}${fontRow('text', 'Text')}
          <p class="brand-note">Use a font file only if you have the right to use it in your videos.</p>
        </div>
        <h2>Captions</h2>
        <div class="card"><div class="brand-field"><label for="brand-captions">Look</label><select id="brand-captions"></select></div></div>
        <div class="brand-acts"><button class="brand-button" data-act="copy">${icon('copy')}Copy this brand</button><button class="brand-button" data-act="delete">${icon('delete')}Delete</button></div>
      </div>
      <div class="brand-side">
        <div id="brand-sample" role="img"><img alt="" /><b></b><i></i><span></span><canvas width="380" height="150"></canvas></div>
        <p id="brand-warning" role="status"></p>
      </div>
    </div>
  </div>
  <div id="brand-broken"><h2>Cannot be used</h2><div class="card"></div></div>
  <input type="file" id="brand-file" hidden />`
const DELETE = `<dialog class="confirm" id="delete-brand" aria-labelledby="delete-brand-title" aria-describedby="delete-brand-text" closedby="any">
  <h2 class="eyebrow" id="delete-brand-title">Delete the brand</h2>
  <p id="delete-brand-text"></p>
  <p class="detail">Its logo and fonts move to the ${TRASH}. Films made with it keep their own copy and stay as they are.</p>
  <p id="delete-brand-status" role="status"></p>
  <div class="row"><button id="delete-brand-cancel">Cancel</button><button class="primary" id="delete-brand-ok">${icon('delete')}Delete</button></div>
</dialog>`

type Seen = { clear: boolean; colours: string[] }
/** Decodes a logo as a picture, in which nothing runs, and looks at its pixels. */
async function lookAt(src: string): Promise<Seen> {
  const img = new Image()
  img.src = src
  await img.decode().catch(() => Promise.reject(new Error('That picture is broken, or it is no PNG, SVG, WebP or JPG')))
  const [w, h] = [img.naturalWidth, img.naturalHeight]
  if (w * h > MOST_PIXELS) throw new Error('That logo is too large to draw. Save a smaller one')
  const by = Math.min(1, 256 / Math.max(w, h, 1))
  const canvas = Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(w * by)), height: Math.max(1, Math.round(h * by)) })
  const g = canvas.getContext('2d', { willReadFrequently: true })!
  g.drawImage(img, 0, 0, canvas.width, canvas.height)
  const { data } = g.getImageData(0, 0, canvas.width, canvas.height)
  let clear = false
  for (let i = 3; i < data.length && !clear; i += 4) clear = data[i] < 250
  return { clear, colours: coloursIn(data) }
}

/** Settings > Brand (ADR 0041): the user's Brands, one of them open to be changed. Each change is saved at once, as the rest of Settings is. */
export function wireBrandPage() {
  const page = $('brand-page')
  page.innerHTML = PAGE
  document.body.insertAdjacentHTML('beforeend', DELETE)
  const [name, picker] = ['brand-name', 'brand-file'].map($) as HTMLInputElement[]
  const [headline, text, captions] = ['brand-headline', 'brand-text', 'brand-captions'].map($) as HTMLSelectElement[]
  const used = $('brand-used')
  const list = $('brand-colours')
  const wells = [...page.querySelectorAll<HTMLElement>('.brand-logo')].map((el) => ({ el, ground: el.dataset.ground as Ground, button: el.querySelector<HTMLButtonElement>('.brand-well')!, note: el.querySelector('p')!, remove: el.querySelector<HTMLButtonElement>('[data-act="remove"]')! }))
  const act = (what: string) => page.querySelectorAll<HTMLButtonElement>(`[data-act="${what}"]`)
  const say = (words: string) => ($('settings-status').textContent = words)
  captions.append(...LOOK_NAMES.map(([look, label]) => new Option(label, look)))

  let all: Brands = { all: [], broken: [], used: null }
  let open: string | null = null // the one that is shown
  const now = () => all.all.find((b) => b.id === open)
  const urlOf = (file: string) => `/brands/${open}/${file}`

  // A press saves the field it leaves. The page is drawn anew once the button is up, or what was pressed would be gone before its click.
  let released = Promise.resolve()
  page.addEventListener('pointerdown', () => {
    released = new Promise((done) => ['pointerup', 'pointercancel'].forEach((type) => window.addEventListener(type, () => setTimeout(done), { capture: true, once: true })))
  })
  let last: Promise<unknown> = Promise.resolve()
  /** Does it once the change before it is saved, then shows what is saved now: also after a refusal, so a field never says what is not so. */
  function save(job: () => Promise<unknown>) {
    const mine = last.then(async () => {
      const wrong = await job().then(() => '', errorText)
      await refresh()
      say(wrong)
      return !wrong
    })
    last = mine.catch(() => {})
    return mine
  }
  async function refresh() {
    try {
      all = await kapecut.brands.list()
    } catch (e) {
      return void say(`Your brands could not be read: ${errorText(e)}`)
    }
    await released
    if (!now()) open = all.used ?? all.all[0]?.id ?? null
    draw()
  }
  /** to: what it becomes, made from the Brand as saved by then. */
  const change = (to: BrandChange | ((brand: Brand) => BrandChange)) => {
    const id = open!
    return save(async () => {
      const brand = all.all.find((b) => b.id === id)
      if (brand) await kapecut.brands.change(id, typeof to === 'function' ? to(brand) : to)
    })
  }

  // ---- logos

  async function takeLogo(files: File[], ground?: Ground) {
    const brand = now()
    if (!brand) return void say('Make a brand first, then add its logo')
    if (files.length !== 1) return void say('Add one logo at a time')
    const [file] = files
    const into = ground ?? (brand.logos.dark && !brand.logos.light ? 'light' : 'dark')
    await save(async () => {
      if (file.size > LIMITS.logo) throw new Error(`That logo is over ${LIMITS.logo / 2 ** 20} MB. Save a smaller one`)
      const data = new Uint8Array(await file.arrayBuffer())
      const drawn = /^(\xef\xbb\xbf)?\s*</.test(String.fromCharCode(...data.subarray(0, 40))) // by its bytes: a name says nothing
      const src = URL.createObjectURL(new Blob([data], { type: drawn ? 'image/svg+xml' : '' }))
      const { clear } = await lookAt(src).finally(() => URL.revokeObjectURL(src))
      await kapecut.brands.logo(brand.id, into, data, clear)
    })
  }
  const pick = (accept: string, then: (file: File) => unknown) => {
    picker.accept = accept
    picker.value = '' // the same file once more is a change too
    picker.onchange = () => picker.files?.[0] && void then(picker.files[0])
    picker.click()
  }
  for (const { ground, button, remove } of wells) {
    button.addEventListener('click', () => pick('.png,.svg,.webp,.jpg,.jpeg', (file) => takeLogo([file], ground)))
    remove.addEventListener('click', () => {
      const id = open!
      void save(() => kapecut.brands.logo(id, ground, null, false)).then(() => button.focus())
    })
  }
  const shows = () => page.checkVisibility() && !dialog.open
  const wellAt = (target: EventTarget | null) => wells.find((w) => target instanceof Node && w.el.contains(target))
  const aim = (at?: { el: HTMLElement }) => wells.forEach((w) => w.el.classList.toggle('aim', w === at))
  const heard = (e: Event) => (e.preventDefault(), e.stopImmediatePropagation())
  // While this page shows, a dropped file is for the Brand and never for the film behind it.
  window.addEventListener('dragover', (e) => shows() && e.dataTransfer?.types.includes('Files') && (heard(e), aim(wellAt(e.target))), true)
  window.addEventListener('dragleave', (e) => !e.relatedTarget && aim(), true)
  window.addEventListener('drop', (e) => {
    aim()
    const files = [...(e.dataTransfer?.files ?? [])]
    if (!files.length || !shows()) return
    heard(e)
    void takeLogo(files, wellAt(e.target)?.ground)
  }, true)
  window.addEventListener('paste', (e) => {
    const files = [...(e.clipboardData?.files ?? [])]
    if (!files.length || !shows()) return
    heard(e)
    void takeLogo(files, wellAt(document.activeElement)?.ground)
  }, true)
  // Paste is there for fields of text only: anywhere else on this page its key is asked for here.
  page.addEventListener('keydown', (e) => {
    if (e.key.toLowerCase() !== 'v' || !(MAC ? e.metaKey : e.ctrlKey) || e.altKey || e.shiftKey || (e.target as Element).matches('input')) return
    e.preventDefault()
    void kapecut.menu.edit('paste')
  })

  // ---- colours

  const looked = new Map<string, Promise<Seen>>() // by address: a file never changes under its name
  const looksOf = (file: string) => {
    const src = urlOf(file)
    return looked.get(src) ?? looked.set(src, lookAt(src)).get(src)!
  }
  const nextUse = (brand: Brand, order: Use[]) => order.find((u) => !brand.colours.some((c) => c.use === u)) ?? 'accent'
  const add = async (hex: string, use: Use) => (await change(({ colours }) => ({ colours: [...colours, { hex, use }] }))) && list.lastElementChild?.querySelector<HTMLInputElement>('[type="text"]')?.focus()
  $('brand-add-colour').addEventListener('click', () => {
    const use = nextUse(now()!, [...USES])
    void add(mainColours(now()!)[use], use)
  })
  async function drawOffers(brand: Brand) {
    const files = [...new Set([brand.logos.dark?.file, brand.logos.light?.file].filter((f) => f !== undefined))]
    const seen = await Promise.all(files.map((f) => looksOf(f).catch(() => null)))
    if (now() !== brand) return // another one meanwhile
    const found = [...new Set(seen.flatMap((s) => s?.colours ?? []))].filter((c) => !brand.colours.some((own) => own.hex === c)).slice(0, MOST_COLOURS)
    const box = $('brand-offers')
    box.hidden = !found.length || brand.colours.length >= MOST_COLOURS
    for (const old of box.querySelectorAll('button')) old.remove()
    box.append(...found.map((hex) => {
      const button = Object.assign(document.createElement('button'), { className: 'brand-offer', textContent: hex, title: `Add ${hex}` })
      button.setAttribute('aria-label', `Add ${hex}`)
      button.style.setProperty('--it', hex)
      button.addEventListener('click', () => void add(hex, nextUse(brand, ['accent', 'words', 'ground'])))
      return button
    }))
  }
  function drawColours(brand: Brand) {
    // The focus stays in the row and on the control it was on.
    const at = [...list.children].findIndex((li) => li.contains(document.activeElement))
    const which = at < 0 ? -1 : [...list.children[at].children].indexOf(document.activeElement!)
    list.replaceChildren(...brand.colours.map(({ hex, use }, i) => {
      const li = document.createElement('li')
      const swatch = Object.assign(document.createElement('input'), { type: 'color', value: hex, ariaLabel: `Colour ${i + 1}` })
      const typed = Object.assign(document.createElement('input'), { type: 'text', value: hex, ariaLabel: `Colour ${i + 1} as hex`, maxLength: 9 })
      const role = Object.assign(document.createElement('select'), { ariaLabel: `What colour ${i + 1} is for` })
      role.append(...USES.map((u) => new Option(USE_NAMES[u], u, false, u === use)))
      const remove = Object.assign(document.createElement('button'), { className: 'brand-quiet', innerHTML: icon('dismiss'), title: 'Remove', ariaLabel: `Remove colour ${i + 1}, ${hex}` })
      const put = (to: { hex?: string; use?: Use }) => change(({ colours }) => ({ colours: colours.map((c, k) => (k === i ? { ...c, ...to } : c)) }))
      swatch.addEventListener('change', () => void put({ hex: swatch.value }))
      typed.addEventListener('change', () => void put({ hex: hexOf(typed.value) ?? typed.value }))
      role.addEventListener('change', () => void put({ use: role.value as Use }))
      remove.addEventListener('click', () => void change(({ colours }) => ({ colours: colours.filter((_, k) => k !== i) })))
      li.append(swatch, typed, role, remove)
      return li
    }))
    if (at < 0) return
    const row = list.children[Math.min(at, list.children.length - 1)]
    ;((row?.children[which] as HTMLElement | undefined) ?? $('brand-add-colour')).focus()
  }

  // ---- fonts and captions

  for (const [role, el] of [['headline', headline], ['text', text]] as const) {
    el.addEventListener('change', () => el.value && void change({ [role]: el.value }))
    page.querySelector(`[data-font="${role}"]`)!.addEventListener('click', () => {
      const id = open!
      pick('.ttf,.otf,.woff,.woff2', (file) =>
        save(async () => {
          if (file.size > LIMITS.font) throw new Error(`That font is over ${LIMITS.font / 2 ** 20} MB. Use a smaller one`)
          const data = new Uint8Array(await file.arrayBuffer())
          await new FontFace('KapeCut looks', data.buffer).load().catch(() => Promise.reject(new Error('That font is broken, or it is no TTF, OTF, WOFF or WOFF2 file')))
          await kapecut.brands.font(id, role, data, file.name)
        }),
      )
    })
  }
  captions.addEventListener('change', () => void change({ captions: captions.value as Brand['captions'] }))
  function drawFont(el: HTMLSelectElement, { family, file }: BrandFont) {
    const own = file || !FAMILIES.includes(family)
    el.replaceChildren(...(own ? [new Option(file ? `${family} (your file)` : family, '')] : []), ...FAMILIES.map((f) => new Option(f, f)))
    el.value = own ? '' : family
  }
  /** The Brand with the names its own fonts have on this page, as one of the user's may be called like one of KapeCut's. */
  const loaded = new Map<string, FontFace>()
  function onPage(brand: Brand): Brand {
    const face = (font: BrandFont): BrandFont => {
      if (!font.file) return font
      const family = `Brand ${font.file.slice(5, 17)}`
      if (!loaded.has(family)) {
        const it = new FontFace(family, `url("${urlOf(font.file)}")`)
        loaded.set(family, it)
        document.fonts.add(it)
      }
      return { ...font, family }
    }
    return { ...brand, fonts: { headline: face(brand.fonts.headline), text: face(brand.fonts.text) } }
  }

  // ---- the sample

  const sample = $('brand-sample')
  const [logo, title, line, canvas] = [sample.querySelector('img')!, sample.querySelector('b')!, sample.querySelector('span')!, sample.querySelector('canvas')!]
  title.textContent = 'Fresh every morning'
  line.textContent = 'Open from seven, all week.'
  async function drawSample(brand: Brand) {
    const [shown, colours] = [onPage(brand), mainColours(brand)]
    for (const [key, value] of Object.entries(colours)) sample.style.setProperty(`--brand-${key}`, value)
    title.style.fontFamily = `"${shown.fonts.headline.family}"`
    line.style.fontFamily = `"${shown.fonts.text.family}"`
    const its = logoOn(brand, colours.ground)
    logo.hidden = !its
    if (its) logo.src = urlOf(its.file)
    const look = LOOK_NAMES.find(([l]) => l === brand.captions)![1]
    sample.setAttribute('aria-label', `Sample${its ? ' with your logo' : ''}: a headline in ${brand.fonts.headline.family}, text in ${brand.fonts.text.family}, captions in the look ${look}, words in ${colours.words} on ${colours.ground}`)
    const [warning, hard] = [$('brand-warning'), hardToRead(brand).map((w) => `${w}.`).join(' ')]
    if (warning.textContent !== hard) warning.replaceChildren(...(hard ? [Object.assign(document.createElement('span'), { textContent: hard })] : [])) // said once, not at each change
    if (hard && !warning.querySelector('svg')) warning.insertAdjacentHTML('afterbegin', icon('error-circle'))
    const style = readStyle(captionsOf(shown))!
    const drawn = () => {
      const g = canvas.getContext('2d')!
      g.resetTransform()
      g.clearRect(0, 0, canvas.width, canvas.height)
      const { color, ground, accent, font, weight } = style
      const words = SAYS.map((_, i) => [i * 0.3, i * 0.3 + 0.3])
      drawCaption(g, 1, { ...(brand.captions && { look: brand.captions, weight }), text: SAYS.join(' '), from: 0, to: 2, words, x: 10, y: 5, w: 360, h: 140, size: 40 * (brand.captions ? LOOKS[brand.captions].size : 1), turn: 0, opacity: 1, color, ground, accent, font }, 1.3)
    }
    drawn()
    await document.fonts.load(`${style.weight ?? 700} 40px ${/[,"']/.test(style.font) ? style.font : `"${style.font}"`}`).catch(() => {})
    if (now() === brand) drawn()
  }

  // ---- the list, and one of them

  function drawList() {
    const had = (document.activeElement as HTMLElement | null)?.closest<HTMLElement>('#brand-list [data-id]')?.dataset.id
    const box = $('brand-list')
    box.replaceChildren(...all.all.map((b) => {
      const chip = Object.assign(document.createElement('button'), { className: 'brand-chip' })
      chip.dataset.id = b.id
      chip.setAttribute('aria-pressed', String(b.id === open))
      const dots = Object.assign(document.createElement('span'), { className: 'dots', ariaHidden: 'true' })
      dots.append(...b.colours.map(({ hex }) => {
        const dot = document.createElement('i')
        dot.style.setProperty('--it', hex)
        return dot
      }))
      chip.append(Object.assign(document.createElement('span'), { className: 'name', textContent: b.name }), dots)
      if (b.id === all.used) (chip.insertAdjacentHTML('beforeend', icon('checkmark')), (chip.title = 'Used for new films'), chip.setAttribute('aria-label', `${b.name}, used for new films`))
      chip.addEventListener('click', () => ((open = b.id), say(''), draw()))
      return chip
    }), Object.assign(document.createElement('button'), { className: 'brand-chip', innerHTML: `${icon('add')}New brand`, onclick: make }))
    if (had) (box.querySelector<HTMLElement>(`[data-id="${had}"]`) ?? (box.firstElementChild as HTMLElement)).focus()
  }
  function draw() {
    const brand = now()
    $('brand-none').hidden = !!brand
    $('brand-some').hidden = !brand
    $('brand-broken').hidden = !all.broken.length
    $('brand-broken').querySelector('.card')!.replaceChildren(...all.broken.map((b) => {
      const row = Object.assign(document.createElement('div'), { className: 'row' })
      const says = document.createElement('div')
      says.append(Object.assign(document.createElement('span'), { textContent: b.name }), Object.assign(document.createElement('p'), { textContent: `${b.why}. Your other brands still work.` }))
      const acts = Object.assign(document.createElement('div'), { className: 'brand-two' })
      const button = (label: string, run: () => unknown) => {
        const el = Object.assign(document.createElement('button'), { className: 'brand-button', textContent: label, ariaLabel: `${label}: ${b.name}` })
        el.addEventListener('click', run)
        return el
      }
      acts.append(button('Show its folder', () => kapecut.brands.show(b.id).catch((e) => say(errorText(e)))), button('Delete', () => askDelete(b)))
      row.append(says, acts)
      return row
    }))
    if (!brand) return
    loadHere()
    drawList()
    if (document.activeElement !== name || name.value.trim() !== brand.name) name.value = brand.name
    used.setAttribute('aria-checked', String(all.used === brand.id))
    for (const { ground, button, note, remove } of wells) {
      const its = brand.logos[ground]
      const where = ground === 'dark' ? 'on dark' : 'on light'
      button.replaceChildren(...(its ? [Object.assign(new Image(), { src: urlOf(its.file), alt: '', draggable: false })] : [Object.assign(document.createElement('span'), { innerHTML: `${icon('add')}Add` })]))
      button.setAttribute('aria-label', its ? `Change the logo ${where}` : `Add a logo ${where}`)
      remove.hidden = !its
      note.textContent = its && !its.clear ? 'No clear ground: it shows as a box.' : ''
    }
    drawColours(brand)
    $('brand-add-colour').hidden = brand.colours.length >= MOST_COLOURS
    void drawOffers(brand)
    drawFont(headline, brand.fonts.headline)
    drawFont(text, brand.fonts.text)
    captions.value = brand.captions
    void drawSample(brand)
  }

  const openNew = async (job: () => Promise<string>) => {
    const done = await save(async () => void (open = await job()))
    if (done) (name.focus(), name.select())
  }
  function make() {
    void openNew(kapecut.brands.make)
  }
  act('make').forEach((b) => b.addEventListener('click', make))
  act('copy').forEach((b) => b.addEventListener('click', () => void openNew(() => kapecut.brands.copy(open!))))
  act('delete').forEach((b) => b.addEventListener('click', () => askDelete(now()!)))
  name.addEventListener('change', () => void change({ name: name.value }))
  used.addEventListener('click', () => {
    const to = all.used === open ? null : open
    void save(() => kapecut.brands.use(to))
  })

  // ---- the question before one goes

  const dialog = $('delete-brand') as HTMLDialogElement
  const [says, wrong, ok] = ['delete-brand-text', 'delete-brand-status', 'delete-brand-ok'].map($)
  $('delete-brand-cancel').addEventListener('click', () => dialog.close())
  // Escape closes the question alone: Settings, which hears it next, stays.
  window.addEventListener('keydown', (e) => e.key === 'Escape' && dialog.open && e.stopPropagation(), true)
  function askDelete({ id, name: called }: { id: string; name: string }) {
    says.textContent = `Delete “${called}”?`
    wrong.textContent = ''
    ok.onclick = async () => {
      lockConfirm(dialog, true)
      try {
        await kapecut.brands.delete(id)
      } catch (e) {
        return void (wrong.textContent = errorText(e))
      } finally {
        lockConfirm(dialog, false)
      }
      dialog.close()
      await refresh()
      say(`${called} is in the ${TRASH}`)
      ;(page.querySelector<HTMLElement>('.brand-chip[aria-pressed="true"]') ?? act('make')[0]).focus()
    }
    dialog.showModal()
  }

  document.querySelector('#settings-panel nav [data-section="brand"]')!.addEventListener('click', () => void refresh())
}
