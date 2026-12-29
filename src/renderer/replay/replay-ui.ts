import { kapecut } from '../bridge'
import { colour, type Kind } from '../code/colour'
import { crew } from '../crew/crew-ui'
import { clamp, type CursorId, type Goal, type World } from '../crew/motion'
import { $ } from '../dom'
import { askFirst, menusChanged, provide } from '../menus/commands'
import { partOf, peaks, secondsOf, type PlacedLane } from '../viewer/audio'
import { playSound } from '../viewer/sounds'
import { fullColour, PART_LANES, type FilmPart } from '../viewer/parts'
import type { Size } from '../viewer/project'
import type { createTransport } from '../viewer/transport'
import { makePictures, type Pictures } from './pictures'
import { planReplay, PLAY_AT, replayAt, tapsIn, type ClipShow, type Film, type Plan, type Show, type Spot } from './replay'
import { wireStage } from './stage'

type Wiring = {
  tr: ReturnType<typeof createTransport>
  size: Size
  fps: number
  film(): Pick<Film, 'duration' | 'scenes' | 'parts'>
  /** The Audio files as the Timeline has them, a row each. */
  lanes(): PlacedLane[]
  /** Where a Part's clip is in the window, as high as its row of the Lane. */
  clip(part: FilmPart): Pick<DOMRect, 'top' | 'bottom'> | undefined
  /** False while an Export runs or project.json is broken. */
  ready(): boolean
  showAll(): (seek: () => void, whole: boolean) => void
  keepTabs(): () => void
  /** Brings a panel to the front, by its id. */
  front(id: string): void
  urlOf(file: string): string
  /** The Scene time on the Stage at a Project time. */
  moment(time: number): number
  /** Draws a Scene's own page at a Scene time and gives its canvas. Throws when it cannot. */
  frame(file: string, t: number): Promise<HTMLCanvasElement>
  /** When the page the viewer draws has drawn its last. */
  drawn(): Promise<unknown>
}

const LANES = ['scenes', ...PART_LANES] as const
const LINE = 17 // px, the height of a .ln in code.css
const CODE_LEFT = 44 // px, where its text starts
const LOG_ROWS = 14
const AHEAD = 4 // Scenes whose code is made ready before they come
const FIRST = 40 // and before the key: with more, each is there too short to notice
const CUT = 200 // characters of a line: more never fits the panel
const DEEP = 300_000 // characters: colouring reads a file from its start, so code further in stays plain
const PEAKS_PER_SECOND = 20
/** Commands that change nothing of what a replay shows. */
const CALM = ['mute', 'loop', 'live-cursors', 'connect', 'guide', 'settings', 'fix-prompt', 'parts-prompt', 'editable-prompt', 'restyle-prompt', 'copy', 'select-all', 'replay-build']
/** What takes no click or key until the film plays. */
const ASIDE = '.side, #note-tools, #connect-bar, #transport, #zoom, #tl-body, #code, #motion, #parts, #crew-log, #notes'
const WORDS = { empty: 'Replay', press: 'Replay, crew building', build: 'Replay, crew building', back: 'Replay, back to the start', play: 'Replay, playing' }

type Rect = { x: number; y: number; w: number; h: number }
const rectOf = (el: Element | null | undefined): Rect | null => {
  const r = el?.checkVisibility({ visibilityProperty: false }) ? el.getBoundingClientRect() : null
  return r && r.width && r.height ? { x: r.x, y: r.y, w: r.width, h: r.height } : null
}
const middle = (r: Rect, across = 0.5, down = 0.5) => ({ x: r.x + r.w * across, y: r.y + r.h * down })

/** A Scene's code as it is typed: rows of the file from its Parts on, in the Code panel's own look. */
type Typed = { rows: HTMLElement[]; chars: number[]; total: number; at: number }

/**
 * Replay build (#78): empties the window, waits for one key, and has the Crew put the finished film together again. What is
 * on screen when is replay.ts; here it is drawn, on the Crew's clock. It changes no file, and whatever ends it early (Escape,
 * a save, an Export, a command) puts the film back as it was: time, zoom, scroll, tabs, focus.
 */
export function wireReplay(o: Wiring) {
  const { tr } = o
  const [main, stage, button, state, track, scroll, playhead] = ['main', 'stage', 'replay', 'replay-state', 'tl-track', 'tl-scroll', 'playhead'].map($)
  const layer = Object.assign(document.createElement('div'), { id: 'replay-stage', hidden: true })
  layer.innerHTML = `<canvas class="film" aria-hidden="true" hidden></canvas><div class="cover"><span class="eyebrow">Empty Stage</span><p class="wait" role="status"></p><p class="done" aria-hidden="true"></p><button class="key" aria-label="Return: replay the build">return \u21b5</button><p class="offer">to replay the build</p></div>`
  stage.append(layer)
  // Which piece is being placed, and that this is a replay: in the Stage's title row, never over the picture
  const now = Object.assign(document.createElement('div'), { id: 'replay-now' })
  now.innerHTML = '<div class="chips" aria-hidden="true"></div><span class="badge">Replay<span>, crew building</span></span>'
  $('note-tools').parentElement!.append(now)
  const [cover, key, wait, done, offer] = ['.cover', '.key', '.wait', '.done', '.offer'].map((s) => layer.querySelector<HTMLElement>(s)!)
  const codeBox = Object.assign(document.createElement('div'), { className: 'replay-code', ariaHidden: 'true', hidden: true })
  const logBox = Object.assign(document.createElement('ol'), { className: 'replay-log', ariaHidden: 'true', hidden: true })
  $('code').append(codeBox)
  $('crew-log').append(logBox)

  let run: ReturnType<typeof begin> | null = null
  let running = false // from before begin() draws its first moment
  let making: Promise<unknown> = Promise.resolve() // a Scene's page may still be drawing a picture after its replay ended

  /** Everything of one replay, from the empty window to the end. */
  function begin() {
    const film = o.film()
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
    // The rows of the Audio files that are heard; a file that failed or starts after the end has none
    // A clip's voice is one row however often it is cut: it comes in with its first piece.
    const all = o.lanes()
    const heard = all.filter((lane, i) => all.findIndex((l) => l.entry === lane.entry) === i).flatMap((lane) => {
      const row = lane.entry!
      const { file, start } = lane
      const { from, len } = playSound(lane, secondsOf(lane) ?? 0)
      const part = partOf(lane, { from, len })
      if (!part || !len || start >= film.duration) return []
      const { buffer } = part
      const at = (t: number) => Math.round((t - part.at) * buffer.sampleRate)
      const channels = Array.from({ length: buffer.numberOfChannels }, (_, c) => buffer.getChannelData(c).subarray(at(from), at(from + len)))
      const pieces = all.filter((l) => l.entry === row).map((l) => ({ start: l.start, end: l.start + playSound(l, secondsOf(l) ?? 0).len }))
      return [{ row, pieces, sound: { name: file, start, end: start + len, peaks: peaks(channels, Math.ceil(len * PEAKS_PER_SECOND)) } }]
    })
    const plan: Plan = planReplay({ ...film, size: o.size, sounds: heard.map((h) => h.sound) }, calm)

    // What it all goes back to
    const before = { time: tr.time, focus: document.activeElement as HTMLElement | null, file: $('code-file').textContent }
    const tabsBack = o.keepTabs()
    const viewBack = o.showAll()
    const aside = [...main.querySelectorAll<HTMLElement>(ASIDE)].filter((el) => !el.inert)

    let s: number | null = null // seconds since the key, null before it
    type Step = Show['step'] | 'empty'
    let step: Step = 'empty'
    let show = replayAt(plan, 0)
    let pictures: Pictures | null = null // null until they are made: no key before that
    const scenery = wireStage(layer, now.querySelector<HTMLElement>('.chips')!, plan, o.size)

    /* The Timeline: its own clips, shown as far as they are built */
    let clips: HTMLElement[] = []
    let painted: (ClipShow | null | undefined)[] = []
    let dots: { el: HTMLElement; time: number; on?: boolean }[] = []
    let sounds: HTMLElement[] = []
    let blocks: { el: HTMLElement; start: number; end: number }[] = [] // of those rows: a clip's voice has one for each of its pieces
    let soundTo = -1
    const collect = () => {
      const rows = new Map([...$('part-lanes').children].map((row) => [(row as HTMLElement).dataset.lane, [...row.children] as HTMLElement[]]))
      const strips = [...$('strips').children] as HTMLElement[]
      const nth: Record<string, number> = {}
      clips = plan.clips.map(({ lane }) => {
        const n = (nth[lane] = (nth[lane] ?? -1) + 1)
        return (lane === 'scenes' ? strips : (rows.get(lane) ?? []))[n]
      })
      painted = []
      dots = ([...$('moves').children] as HTMLElement[]).map((el) => ({ el, time: (parseFloat(el.style.left) / track.clientWidth) * film.duration }))
      sounds = heard.map(({ row }) => $('lanes').children[row] as HTMLElement)
      blocks = heard.flatMap(({ pieces }, i) => [...(sounds[i]?.querySelectorAll<HTMLElement>('.lane') ?? [])].flatMap((el, n) => (pieces[n] ? [{ el, ...pieces[n] }] : [])))
      soundTo = -1
      geo = null
    }

    /* Where everything is, read once per layout: no Frame of a replay asks the page to lay out */
    type Geometry = ReturnType<typeof measure>
    let geo: Geometry | null = null
    function measure() {
      const t = track.getBoundingClientRect()
      const picture = rectOf(stage)
      const probe = codeBox.querySelector('.probe') ?? codeBox.appendChild(Object.assign(document.createElement('span'), { className: 'probe', textContent: '0'.repeat(100) }))
      const code = rectOf($('code').classList.contains('behind') ? null : codeBox)
      const lane = (el: Element | null) => (el ? rectOf(el) : null)
      return {
        track: { x: t.x, y: t.y, w: t.width, h: t.height } as Rect,
        px: t.width / (film.duration || 1),
        view: rectOf(scroll),
        lanes: Object.fromEntries(LANES.map((name) => [name, lane(track.querySelector(`[data-lane="${name}"]`))])),
        rows: film.parts.map(o.clip), // of each Part, as a Lane may have several
        sounds: sounds.map(lane),
        picture,
        k: picture ? picture.w / o.size.w : 1,
        key: rectOf(key),
        code,
        ch: probe.getBoundingClientRect().width / 100,
        log: rectOf($('crew-log').classList.contains('behind') ? null : logBox),
        tiles: [...$('scene-list').children].map((el) => rectOf(el)),
        tileBox: rectOf($('scene-list')),
        swatches: new Map(([...$('swatches').children] as HTMLElement[]).map((el) => [el.title.split(', ').at(-1)!, rectOf(el)])),
      }
    }
    const where = () => (geo ??= measure())
    /** The row clip i of the plan is in: the Scenes', or its Part's own. */
    const rowOf = (i: number) => {
      const g = where()
      const own = g.rows[i - film.scenes.length]
      return own ? { y: own.top, h: own.bottom - own.top } : g.lanes[plan.clips[i].lane]
    }

    const paintClips = () => {
      const { px } = where()
      for (const [i, c] of show.clips.entries()) {
        const el = clips[i]
        if (!el || c === painted[i]) continue
        painted[i] = c
        const { start, end, lane } = plan.clips[i]
        if (!c) el.style.visibility = 'hidden'
        else if (c === plan.atRest[i]) for (const p of ['visibility', 'clip-path', 'transform', 'opacity', '--lit']) el.style.removeProperty(p)
        else {
          const hidden = lane === 'scenes' ? 4 : 2
          el.style.visibility = 'visible'
          el.style.clipPath = c.to < end ? `inset(0 ${Math.max(0, (end - Math.max(c.to, start)) * px - hidden)}px 0 0 round 4px)` : ''
          el.style.transform = c.open === 1 ? '' : `scaleY(${c.open.toFixed(4)})`
          el.style.setProperty('--lit', c.lit.toFixed(3))
          el.style.opacity = c.shown === 1 ? '' : String(c.shown)
        }
      }
      const to = step === 'empty' || step === 'press' ? 0 : step === 'build' ? show.time : film.duration
      if (to === soundTo) return
      soundTo = to
      for (const d of dots) {
        const on = step !== 'empty' && step !== 'press' && d.time <= to + 1e-6
        if (d.on !== on) d.el.style.visibility = (d.on = on) ? '' : 'hidden'
      }
      for (const { el, start, end } of blocks) {
        el.style.visibility = to > start ? '' : 'hidden'
        // Fades in whole with reduced motion; else its wave is drawn out as the playhead goes
        if (calm) el.style.opacity = to >= film.duration ? '' : String(clamp((to - start) / (0.04 * film.duration)))
        else el.style.clipPath = to >= Math.min(end, film.duration) ? '' : `inset(0 ${(end - to) * px}px 0 0)`
      }
    }

    /* Panels */
    const waits = (list: string, there: number) => {
      for (const [i, el] of [...$(list).children].entries()) el.classList.toggle('replay-waits', i >= there)
    }
    const colours = plan.film.parts.flatMap((p) => (p.lane === 'light' && p.color ? [{ start: p.start, color: fullColour(p.color) }] : []))
    let tiles = ''
    const paintTiles = () => {
      const empty = step === 'empty' || step === 'press'
      const files = empty ? 0 : Math.ceil(show.filesIn * $('file-list').children.length)
      const lights = empty ? 0 : new Set(colours.filter((c) => step !== 'build' || c.start <= show.time).map((c) => c.color)).size
      const now = [show.scenesIn, files, lights].join()
      if (now === tiles) return
      tiles = now
      waits('scene-list', empty ? 0 : show.scenesIn)
      waits('file-list', files)
      waits('swatches', lights)
    }
    let logged = -1
    const paintLog = () => {
      const n = step === 'empty' ? 0 : show.log
      if (n === logged) return
      if (n < logged) logBox.replaceChildren()
      const from = Math.max(0, n - LOG_ROWS, logged < n ? logged : 0)
      logged = n
      logBox.append(
        ...plan.lines.slice(from, n).map(({ member, did }) => {
          const row = document.createElement('li')
          const [dot, who, what] = ['i', 'b', 'span'].map((tag) => row.appendChild(document.createElement(tag)))
          dot.style.background = `var(--crew-${member})`
          ;[who.textContent, what.textContent] = [member, did] // a Scene's own words: text, never markup
          return row
        }),
      )
      while (logBox.children.length > LOG_ROWS) logBox.firstElementChild!.remove()
    }

    const typed = new Map<number, Typed | null>() // null while its file is read
    const ranges: [Highlight, StaticRange][] = []
    let over = false
    const prepare = async (scene: number) => {
      if (typed.has(scene) || !film.scenes[scene]) return
      typed.set(scene, null)
      const { file } = film.scenes[scene]
      const text = await fetch(o.urlOf(file), { cache: 'no-store' }).then((r) => (r.ok ? r.text() : ''), () => '')
      if (over) return
      const found = text.search(/\bPARTS\s*=/)
      const from = text.lastIndexOf('\n', Math.max(0, found >= 0 ? found : text.search(/\brenderAt\s*=/))) + 1
      const first = text.slice(0, from).split('\n').length
      const count = Math.max(4, Math.floor((where().code?.h ?? 200) / LINE))
      const block = Object.assign(document.createElement('div'), { hidden: true })
      let at = from
      const lines = text.slice(from, from + 40_000).split('\n', count).map((line) => {
        const start = at
        at += line.length + 1
        return { start, text: line.replace(/\r$/, '').slice(0, CUT) }
      })
      const rows = lines.map((line, i) => {
        const row = Object.assign(document.createElement('div'), { className: 'ln', textContent: line.text })
        row.dataset.n = String(first + i)
        row.style.visibility = 'hidden'
        return row
      })
      block.append(...rows)
      codeBox.append(block)
      typed.set(scene, { rows, chars: lines.map((l) => l.text.length + 1), total: lines.reduce((sum, l) => sum + l.text.length + 1, 0), at: -1 })
      if (from > DEEP) return
      for (const p of colour(text)) {
        if (p.from >= at) break
        for (const [i, l] of lines.entries()) {
          const [a, b] = [Math.max(p.from, l.start), Math.min(p.to, l.start + l.text.length)]
          const node = rows[i].firstChild
          if (a >= b || !node) continue
          const range = new StaticRange({ startContainer: node, startOffset: a - l.start, endContainer: node, endOffset: b - l.start })
          const paint = CSS.highlights.get(`code-${p.kind satisfies Kind}`)
          paint?.add(range)
          if (paint) ranges.push([paint, range])
        }
      }
    }
    let coded = -1 // the Scene whose code shows
    let caret = { x: CODE_LEFT, y: LINE / 2 } // from the panel's corner
    const paintCode = () => {
      if (step === 'empty' || step === 'press') return
      const scene = show.scene
      for (let i = scene; i <= scene + AHEAD; i++) void prepare(i)
      const now = typed.get(scene)
      if (!now) return
      if (coded !== scene) {
        for (const el of codeBox.querySelectorAll<HTMLElement>(':scope > div')) el.hidden = el !== now.rows[0]?.parentElement
        coded = scene
        $('code-file').textContent = film.scenes[scene].file
      }
      let left = Math.floor((show.code?.typed ?? 1) * now.total)
      if (left === now.at) return
      now.at = left
      for (const [i, row] of now.rows.entries()) {
        const n = Math.min(left, now.chars[i])
        row.style.visibility = left > 0 ? '' : 'hidden'
        row.style.clipPath = n > 0 && n < now.chars[i] ? `inset(0 calc(100% - ${CODE_LEFT}px - ${n}ch) 0 0)` : ''
        if (n > 0) caret = { x: CODE_LEFT + n * where().ch, y: (i + 0.6) * LINE }
        left -= n
      }
    }

    /* From what a cursor works on to window px */
    const placeOf = (spot: Spot): Goal | null => {
      const g = where()
      const tile = () => {
        const [t, box] = [g.tiles[show.scene], g.tileBox]
        if (!t || !box) return g.picture && middle(g.picture, 0.9, 0.9)
        const at = middle(t, 0.6, 0.6)
        return { x: at.x, y: clamp(at.y, box.y + 6, box.y + box.h - 6) }
      }
      if (spot.on === 'key') return g.key && { x: g.key.x + g.key.w / 2 + 230 * Math.cos(spot.turn), y: g.key.y + g.key.h / 2 + 135 * Math.sin(spot.turn) }
      if (spot.on === 'lane') {
        const row = spot.clip === null ? g.lanes[spot.lane] : rowOf(Number(spot.clip))
        const y = row && row.y + row.h / 2
        return y === null ? null : { x: g.track.x + spot.time * g.px, y: g.view ? clamp(y, g.view.y + 8, g.view.y + g.view.h - 8) : y, clip: spot.clip } // a Lane of many rows goes on under the fold
      }
      if (spot.on === 'sound') {
        const row = g.sounds[spot.sound]
        if (!row) return null
        const view = g.view!
        const at = { x: g.track.x + spot.time * g.px + 6, y: row.y + row.h / 2 + 5 - Math.min(24, row.h * 0.5) * Math.min(1, spot.height * 1.15) }
        return { ...at, y: Math.min(at.y, view.y + view.h - 8) } // many Audio files: the row may be under the fold
      }
      if (spot.on === 'stage') return g.picture && { x: clamp(g.picture.x + spot.x * g.k, g.picture.x + 8, g.picture.x + g.picture.w - 4), y: clamp(g.picture.y + spot.y * g.k, g.picture.y + 8, g.picture.y + g.picture.h - 14) }
      if (spot.on === 'swatch') {
        const swatch = g.swatches.get(spot.color)
        return swatch ? middle(swatch, 0.6, 0.6) : tile()
      }
      if (spot.on === 'code') return g.code ? { x: Math.min(g.code.x + caret.x, g.code.x + g.code.w - 24), y: clamp(g.code.y + caret.y, g.code.y + 8, g.code.y + g.code.h - 12) } : tile()
      return g.log ? middle(g.log, spot.x, spot.y) : tile()
    }
    const goalsOf = () => Object.fromEntries(Object.entries(show.goals).map(([id, spot]) => [id, placeOf(spot)])) as World['goals']

    /* Over the window: the key's rings, the light on a finished clip, a clip's end drawn out to its cursor */
    const css = getComputedStyle(document.documentElement)
    const [accent, ...lanes] = ['--accent', ...LANES.map((lane) => `--crew-${lane}`)].map((name) => css.getPropertyValue(name).trim())
    const colourOf = Object.fromEntries(LANES.map((lane, i) => [lane, lanes[i]]))
    const ring = css.getPropertyValue('--zone-ring').trim()
    const paint = (g: CanvasRenderingContext2D) => {
      if (s === null || calm || step === 'play') return
      const at = where()
      if (at.picture && pictures?.scenes[show.scene]) scenery.outline(g, show, at.picture, at.k, colourOf, ring)
      if (at.key && s < 0.8) {
        g.strokeStyle = accent
        g.lineWidth = 1.5
        for (let i = 0; i < 5; i++) {
          const q = (s - 0.035 * i) / 0.5
          if (q <= 0 || q >= 1) continue
          const d = (1 - (1 - q) ** 4) * (24 + 24 * i)
          g.globalAlpha = 0.8 * (1 - q)
          g.beginPath()
          g.roundRect(at.key.x - d, at.key.y - d, at.key.w + 2 * d, at.key.h + 2 * d, 8 + d * 0.6)
          g.stroke()
        }
      }
      if (!at.view) return
      g.save()
      g.beginPath()
      g.rect(at.view.x, at.view.y, at.view.w, at.view.h)
      g.clip()
      const box = (i: number) => {
        const { lane, start } = plan.clips[i]
        const row = rowOf(i)
        const inset = lane === 'scenes' ? 2 : 0
        const x = at.track.x + start * at.px + inset
        return row && { x, y: row.y, w: Math.max(3, (show.clips[i]!.to - start) * at.px - 2 - inset), h: row.h }
      }
      for (const [i, c] of show.clips.entries()) {
        const b = c && c.glint !== null && box(i)
        if (!b) continue
        const q = b.x + b.w + 20 - (b.w + 60) * (1 - (1 - c.glint!) ** 4)
        const light = g.createLinearGradient(q - 22, 0, q + 22, 0)
        light.addColorStop(0, 'rgb(255 255 255 / 0)')
        light.addColorStop(0.5, `rgb(255 255 255 / ${0.6 * (1 - c.glint!)})`)
        light.addColorStop(1, 'rgb(255 255 255 / 0)')
        g.save()
        g.globalAlpha = 1
        g.beginPath()
        g.roundRect(b.x, b.y + 1, b.w, b.h - 2, 4)
        g.clip()
        g.fillStyle = light
        g.fillRect(b.x, b.y, b.w, b.h)
        g.restore()
      }
      for (const [id, spot] of Object.entries(show.goals)) {
        if (spot.on !== 'lane' || spot.clip === null) continue
        const i = Number(spot.clip)
        const [c, hand] = [show.clips[i], crew.at(id as CursorId)]
        const b = c && hand && c.to < plan.clips[i].end && box(i)
        if (!b) continue
        const end = b.x + b.w
        const pull = clamp(hand!.x - end + 1, 0, Math.min(30, b.w * 1.5)) // one just grabbed has little to give
        if (pull < 1.5) continue
        const m = clamp(hand!.y, b.y + 4, b.y + b.h - 4)
        const half = (b.h / 2 - 3) * Math.min(1, c.open)
        const mid = b.y + b.h / 2
        g.globalAlpha = 1
        g.beginPath()
        g.moveTo(end - 3, mid - half)
        g.quadraticCurveTo(end + pull * 0.35, m - 3, end + pull, m)
        g.quadraticCurveTo(end + pull * 0.35, m + 3, end - 3, mid + half)
        g.fillStyle = colourOf[spot.lane]
        g.fill()
        g.globalAlpha = c.lit
        g.fillStyle = 'white'
        g.fill()
      }
      g.restore()
      g.globalAlpha = 1
    }

    const setStep = (next: Step) => {
      step = next
      if (next === 'press' || next === 'build') crew.setPace(next)
      if (next === 'play') crew.setPace('live')
    }
    // What a new step changes in the page: only from draw(), or the Crew's own text waits for the new styles
    let posed: Step | null = null
    const pose = () => {
      const next = (posed = step)
      main.dataset.replay = next
      state.replaceChildren(Object.assign(document.createElement('span'), { textContent: WORDS[next] }))
      key.classList.toggle('down', next !== 'empty')
      for (const el of aside) el.inert = next !== 'play'
      if (next !== 'play') return
      tr.seek(0)
      void o.drawn().then(() => over || step !== 'play' || scenery.clear()) // the first Frame's picture stays until the film has drawn it
      tr.play()
    }
    const draw = () => {
      if (posed !== step) pose()
      // The film's own clock draws it once it plays
      if (step !== 'play' && Math.abs(tr.time - show.stage) > 1e-9 && !(show.stage >= tr.end && tr.time === tr.end)) tr.seek(show.stage)
      cover.style.opacity = String(show.cover)
      cover.style.visibility = show.cover ? '' : 'hidden'
      if (step === 'back') playhead.style.left = `${show.time * where().px}px` // the Stage has let go of it
      playhead.style.clipPath = show.line === 1 ? '' : `inset(0 -6px calc((100% - 10px) * ${1 - show.line}) -6px)`
      const { picture } = where()
      const sharp = Math.min(2, devicePixelRatio || 1)
      if (picture && step !== 'play') scenery.paint(show, pictures, Math.round(picture.w * sharp), Math.round(picture.h * sharp))
      paintClips()
      paintTiles()
      paintLog()
      paintCode()
    }

    const cast = {
      step(seconds: number): World['goals'] {
        if (step === 'empty') return {}
        const last = s!
        if (step !== 'play') s = last + seconds
        const next = replayAt(plan, step === 'play' ? PLAY_AT + tr.time : s!)
        if (step !== 'play' && next.step === 'play') {
          show = replayAt(plan, PLAY_AT)
          setStep('play')
          return goalsOf()
        }
        if (step === 'play' && !tr.playing) {
          finish(false) // it is over, or the user took the film: it stays where it is now
          return {}
        }
        show = next
        if (step !== show.step) setStep(show.step)
        for (const t of tapsIn(plan, last, s!)) crew.tap(t.id, t.power, t.mark)
        return goalsOf()
      },
      paint,
      draw,
    }

    // A relayout (a new window size) makes the clips anew: they show as they were, before the next paint
    const relaid = () => (collect(), draw())
    const seen = new MutationObserver(relaid)
    seen.observe($('strips'), { childList: true })
    const resized = () => (geo = null)
    addEventListener('resize', resized)
    const moved = new ResizeObserver(resized)
    for (const el of [stage, codeBox, logBox, $('scene-list'), $('swatches')]) moved.observe(el)

    const restart = () => {
      if (tr.playing) tr.pause()
      s = null
      show = replayAt(plan, 0)
      for (const t of typed.values()) if (t) t.at = -1
      setStep('empty')
      crew.home() // the live ones: they wait
      collect()
      draw()
      if (pictures) key.focus({ preventScroll: true })
    }
    // The pictures, then the key. One replay's at a time: a Scene has one canvas
    const getReady = async () => {
      if (over) return
      const wide = (where().picture?.w ?? o.size.w) * Math.min(2, devicePixelRatio || 1)
      await o.drawn()
      const made = await makePictures(film, o.size, o.fps, wide, o.moment, o.frame, (n, total) => {
        if (!over) done.textContent = `${n} of ${total} Scenes`
        return !over
      })
      for (let i = 0; i < Math.min(FIRST, film.scenes.length) && !over; i++) await prepare(i)
      if (over) return made?.free()
      pictures = made
      offerKey(true)
      geo = null // the key has a place now
      if (!document.activeElement?.closest('[role="menu"], [role="menubar"], dialog')) key.focus({ preventScroll: true })
    }
    const offerKey = (on: boolean) => {
      key.hidden = offer.hidden = !on
      wait.hidden = done.hidden = on
      wait.textContent = on ? '' : 'Getting your film ready. Press Escape to leave.'
      done.textContent = ''
    }
    for (const el of [layer, codeBox, logBox]) el.hidden = false
    $('agent-status').toggleAttribute('data-replay', true)
    o.front('crew-log')
    if (matchMedia('(width < 1200px)').matches) o.front('code') // one column there: the code moves the most
    offerKey(false)
    restart()
    making = making.then(getReady).catch((e) => {
      console.error('[kapecut] The pictures of a replay could not be made:', e)
      if (!over) finish(true)
    })
    crew.cast(cast)

    return {
      restart,
      get step() {
        return step
      },
      press() {
        if (step !== 'empty' || !pictures) return
        s = 0
        setStep('press')
      },
      /** Whether the Stage hides the film, so it need not draw. */
      covers: () => step === 'empty' || scenery.covers(show, pictures),
      ready: () => !!pictures,
      /** Takes everything of it off the window again. */
      clear() {
        over = true
        scenery.clear()
        pictures?.free()
        crew.cast(null)
        crew.setPace('live')
        seen.disconnect()
        moved.disconnect()
        removeEventListener('resize', resized)
        for (const [paint, range] of ranges) paint.delete(range)
        for (const el of [layer, codeBox, logBox]) el.hidden = true
        codeBox.replaceChildren()
        logBox.replaceChildren()
        for (const el of aside) el.inert = false
        for (const el of main.querySelectorAll('.replay-waits')) el.classList.remove('replay-waits')
        for (const el of [...clips, ...dots.map((d) => d.el), ...blocks.map((b) => b.el)]) for (const p of ['visibility', 'clip-path', 'transform', 'opacity', '--lit']) el?.style.removeProperty(p)
        playhead.style.clipPath = ''
        $('agent-status').removeAttribute('data-replay')
        $('code-file').textContent = before.file
        state.textContent = ''
        delete main.dataset.replay
      },
      before,
      tabsBack,
      viewBack,
    }
  }

  /** Ends it. whole: the film as it was before; else it stays at the time it is at, with the user's own zoom and tabs. */
  function finish(whole: boolean) {
    if (!run) return
    const { clear, before, tabsBack, viewBack } = run
    const time = whole ? before.time : tr.time
    // A picture still on its way is drawn over the Frame below: once it is done, that Frame again
    if (!run.ready()) void making.then(() => run || tr.seek(tr.time))
    tr.pause()
    clear()
    run = null
    running = false // before the seek, which draws the Code panel again
    tabsBack()
    viewBack(() => tr.seek(time), whole)
    const lost = !document.activeElement || document.activeElement === document.body || layer.contains(document.activeElement)
    if (whole || lost) {
      ;(document.activeElement as HTMLElement | null)?.blur()
      if (before.focus?.isConnected) before.focus.focus({ preventScroll: true })
    }
    refresh()
    menusChanged()
  }
  const stop = () => finish(true)

  const can = () => o.ready() && !tr.reloading && o.film().duration > 0
  const refresh = () => ((button as HTMLButtonElement).disabled = !run && !can())
  const start = () => {
    if (run) return run.ready() ? run.restart() : undefined
    if (!can()) return
    if (!$('note-pop').hidden) return $('note-pop').querySelector('textarea')!.focus() // a Note half typed is not thrown away
    if ($('marks').classList.contains('adding')) for (const id of ['note', 'pen']) if ($(id).getAttribute('aria-pressed') === 'true') $(id).click()
    tr.pause()
    running = true
    run = begin()
  }
  button.addEventListener('click', start)
  key.addEventListener('click', () => run?.press())
  provide({ 'replay-build': { run: start, enabled: can } })

  askFirst((id) => {
    if (!run || CALM.includes(id)) return true
    // Space, and the Frame steps, are the film's own once it plays: the replay sees it stop. Before that Space is the key.
    if (run.step === 'play' && ['play', 'stop', 'previous-frame', 'next-frame'].includes(id)) return true
    if (id === 'play') return run.press(), false
    stop()
    return true
  })
  addEventListener('keydown', (e) => {
    if (!run || e.defaultPrevented || document.querySelector('dialog[open]')) return
    if (e.key === 'Escape') (e.preventDefault(), stop())
    else if (e.key === 'Enter' && run.step === 'empty' && e.target === document.body) (e.preventDefault(), run.press())
  })
  // Before the click reaches the Export button's own handler
  addEventListener('click', (e) => (e.target as Element).closest?.('#export') && stop(), true)
  // The Agent, or the user in another app, saved something: the real Crew has the window again. A dotfile is not a save.
  kapecut.onFileSaved((file, own) => void (own || /(^|\/)(\.|node_modules\/)/.test(file) || stop()))
  // What can() answers changes with a load (the strips are drawn anew) and an Export (Play is off meanwhile)
  const watch = new MutationObserver(() => queueMicrotask(refresh))
  watch.observe($('strips'), { childList: true })
  watch.observe($('play'), { attributeFilter: ['disabled'] })

  return {
    running: () => running,
    /** The Stage shows pictures over the film: its pages need not draw. */
    covers: () => running && (run?.covers() ?? true),
    /** When no Scene's page draws for a replay any more. */
    settled: () => making,
    /** Ends it at once, with the film as it was. */
    stop,
  }
}
