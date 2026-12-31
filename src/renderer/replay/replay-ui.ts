import { colour, type Kind } from '../code/colour'
import type { PartEdit } from '../viewer/edits'
import { crew } from '../crew/crew-ui'
import type { Look } from '../crew/draw'
import { inView } from '../crew/reveal'
import { wireReveal } from '../crew/reveal-ui'
import type { Sounds } from '../crew/sound-ui'
import { $ } from '../dom'
import { onSaved } from '../files/saves'
import { askFirst, menusChanged, provide } from '../menus/commands'
import { partOf, secondsOf, type PlacedLane } from '../viewer/audio'
import { playSound } from '../viewer/sounds'
import { PART_LANES, type FilmPart } from '../viewer/parts'
import type { Size } from '../viewer/project'
import type { createTransport } from '../viewer/transport'
import { createLight, type Pic } from './light'
import { gather, type Ask } from './pictures'
import { clamp, clipAt, CODE_LEFT, codeUp, cardAt, cuesIn, doesAt, handAt, handsThere, LINE, markAt, out3, panOf, PLAY_AT, planReplay, replayAt, writtenAt, type Film, type Plan, type Rect, type Room, type Show } from './replay'
import type { Story } from './story'

type Wiring = {
  tr: ReturnType<typeof createTransport>
  size: Size
  fps: number
  film(): Pick<Film, 'duration' | 'scenes' | 'parts' | 'joins' | 'beats'>
  /** A Part's values: its Scene's own with the hand edits over them. */
  values(part: FilmPart): PartEdit | undefined
  /** How the film was made, as far as that is known. */
  story(): Story | null
  /** The Audio files as the Timeline has them, a row each. */
  lanes(): PlacedLane[]
  /** Where a Part's clip is in the window, as high as its row of the Lane. */
  clip(part: FilmPart): Pick<DOMRect, 'top' | 'bottom'> | undefined
  /** False while an Export runs or project.json is broken. */
  ready(): boolean
  /** Resolves once the Scenes that load are there, and drawn. */
  loaded(): Promise<unknown>
  showAll(): (seek: () => void, whole: boolean) => void
  /** Brings every panel the arrows work at in sight; what it returns puts back what was there. */
  allOut(): () => void
  urlOf(file: string): string
  /** One moment of the film, drawn where it is in nobody's way. */
  picture: Ask
  /** Another number each time the Stage has a new picture of the film itself. */
  drawn(): number
  sounds: Sounds
}

const LANES = ['scenes', ...PART_LANES] as const
const LOG_ROWS = 14
/** What the first arrows wait at, beside the Stage's corners. */
const HOMES = ['#rail [data-tab="media"]', '#rail [data-tab="words"]', '#zoom-fit', '#rail [data-tab="effect"]', '#code .title', '#snap', '#motion .title']
const READ = 40 // Scenes whose code is written: with more, each is there too short to notice
const DEEP = 120_000 // characters: colouring reads a file from its start, so code further in stays plain
const EARLY = 6 // Frames a sound is given to the sound card before it is due
const FADE = 0.14 // s in which the sounds go before the film's own comes in
const HOME = 360 // ms, --dur-s and a Frame: the film is back in its panel
/** Commands that change nothing of what a replay shows. */
const CALM = ['mute', 'loop', 'live-cursors', 'crew-sounds', 'connect', 'guide', 'settings', 'fix-prompt', 'parts-prompt', 'editable-prompt', 'restyle-prompt', 'copy', 'select-all', 'replay-build']
/** As it is written on the keyboard. */
const KEY = document.documentElement.dataset.platform === 'darwin' ? 'return' : 'Enter'
/** What takes no click or key until the film plays. */
const ASIDE = '.side, #note-tools, #ask-bar, #connect-bar, #tl-steps, #tl-tools, #transport, #zoom, #tl-body, #code, #motion, #parts, #crew-log, #notes'
const WORDS = { empty: 'Replay', press: 'Replay, crew building', build: 'Replay, crew building', back: 'Replay, back to the start', burst: 'Replay, playing', play: 'Replay, playing' }

const rectOf = (el: Element | null | undefined): Rect | null => {
  const r = el?.checkVisibility({ visibilityProperty: false }) ? el.getBoundingClientRect() : null
  return r && r.width && r.height ? { x: r.x, y: r.y, w: r.width, h: r.height } : null
}
const middle = (r: Rect, across = 0.5, down = 0.5) => ({ x: r.x + r.w * across, y: r.y + r.h * down })

/** A Scene's code as it is written: the lines about what is built, in the Code panel's own look. */
type Typed = { block: HTMLElement; rows: HTMLElement[]; shown: string[] }

/**
 * Replay build (#78): empties the window, waits for one key, and has the Crew put the finished film together again. What is
 * on screen when is replay.ts; here it is drawn, on the Crew's clock. It changes no file, and whatever ends it early (Escape,
 * a save, an Export, a command) puts the film back as it was: time, zoom, scroll, tabs, focus.
 */
export function wireReplay(o: Wiring) {
  const { tr } = o
  const [main, stage, button, state, track, scroll] = ['main', 'stage', 'replay', 'replay-state', 'tl-track', 'tl-scroll'].map($)
  const layer = Object.assign(document.createElement('div'), { id: 'replay-stage', hidden: true })
  layer.innerHTML = `<canvas class="film" aria-hidden="true" hidden></canvas><div class="cover"><span class="eyebrow">Empty Stage</span><button class="key" aria-label="${KEY}: replay the build">${KEY} \u21b5</button><p class="offer">to replay the build</p></div>`
  stage.append(layer)
  const rows = wireReveal(() => false, crew.still) // only which are in view: a replay never scrolls
  // That this is a replay: in the row under the picture, never over the picture
  const now = Object.assign(document.createElement('div'), { id: 'replay-now' })
  now.innerHTML = '<span class="badge">Replay<span>, crew building</span></span>'
  $('note-tools').parentElement!.append(now)
  // Round the film once it fills the window: its own colours, far out of focus
  const ground = Object.assign(document.createElement('canvas'), { id: 'replay-ground', width: 32, height: 18, ariaHidden: 'true', popover: 'manual' })
  document.body.append(ground)
  const [cover, key] = ['.cover', '.key'].map((s) => layer.querySelector<HTMLElement>(s)!)
  const screen = layer.querySelector<HTMLCanvasElement>('.film')!
  const over = $('crew-layer')
  const codeBox = Object.assign(document.createElement('div'), { className: 'replay-code', ariaHidden: 'true', hidden: true })
  const logBox = Object.assign(document.createElement('ol'), { className: 'replay-log', ariaHidden: 'true', hidden: true })
  $('code').append(codeBox)
  $('crew-log').append(logBox)

  let run: ReturnType<typeof begin> | null = null
  let planned: Plan | null = null
  let running = false // from before begin() draws its first moment
  let opening = false // the film itself draws its first Frame, under the cover
  let lands: (() => void) | null = null // while the film is on its way back to its panel: puts it there at once

  // The pages of the film as text, read again each time it is laid out anew: a replay has them at its start
  let pages = new Map<string, string>()
  let reading = 0
  const readPages = async () => {
    const mine = ++reading
    pages = new Map()
    for (const file of [...new Set(o.film().scenes.map((s) => s.file))].slice(0, READ)) {
      const text = await fetch(o.urlOf(file), { cache: 'no-store' }).then((r) => (r.ok ? r.text() : ''), () => '')
      if (mine !== reading) return
      pages.set(file, text)
    }
  }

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
      const pieces = all.filter((l) => l.entry === row).map((l) => ({ start: l.start, end: l.start + playSound(l, secondsOf(l) ?? 0).len }))
      return [{ row, pieces, sound: { name: file, start, end: start + len, volume: lane.volume } }]
    })
    // What it all goes back to
    const before = { time: tr.time, focus: document.activeElement as HTMLElement | null, file: $('code-file').textContent }
    const tabsBack = o.allOut()
    const viewBack = o.showAll()
    // A row that is out of view gets no arrow, by the rule of the live Crew: on the way through a build its clip is just in its place (ADR 0022)
    const view = rows.view(0)
    const under = (r: Rect | null | undefined) => !!r && !inView({ t: r.y, b: r.y + r.h }, view)
    const clipRow = (p: FilmPart): Rect | null => {
      const own = o.clip(p)
      return own ? { x: 0, y: own.top, w: 0, h: own.bottom - own.top } : rectOf(track.querySelector(`[data-lane="${p.lane}"]`))
    }
    const [list, library] = [$('part-list'), $('scene-list')]
    const [listRow, tileView] = [rectOf(list.firstElementChild), rectOf(library)]
    const unseen = {
      clips: [...film.scenes.map(() => false), ...film.parts.map((p) => under(clipRow(p)))],
      moves: under(rectOf($('moves'))),
      sounds: heard.map(({ row }) => under(rectOf($('lanes').children[row]))),
      rows: listRow ? Math.floor((list.clientHeight + 2) / listRow.h) : 0,
      panels: (['code', 'motion', 'light'] as const).filter((id) => !rectOf($(id)) || $(id).classList.contains('behind')),
      tiles: [...library.children].map((el) => {
        const r = rectOf(el)
        return !!r && !!tileView && (r.x < tileView.x - 2 || r.x + r.w > tileView.x + tileView.w + 2 || r.y < tileView.y - 2 || r.y + r.h > tileView.y + tileView.h + 2)
      }),
    }
    const plan: Plan = planReplay({ ...film, unseen, size: o.size, sounds: heard.map((h) => h.sound), values: film.parts.map((p) => o.values(p)), code: film.scenes.map((s) => pages.get(s.file)), story: o.story() }, calm)
    planned = plan
    const aside = [...main.querySelectorAll<HTMLElement>(ASIDE)].filter((el) => !el.inert)

    let f: number | null = null // Frames since the key, null before it
    let waited = 0 // Frames since the window was emptied
    type Step = Show['step'] | 'empty'
    let step: Step = 'empty'
    let show = replayAt(plan, 0)
    const light = createLight(plan)
    // A Scene's small picture on its strip stands in until a better one is there
    const small = film.scenes.map((_, i) => {
      const url = /url\("?(.*?)"?\)/.exec(($('strips').children[i] as HTMLElement | undefined)?.style.backgroundImage ?? '')?.[1]
      return url ? Object.assign(new Image(), { src: url }) : null
    })
    const thumb = (i: number): Pic | null => (small[i]?.complete && small[i].naturalWidth ? small[i] : null)
    const pictures = gather(plan, o.picture, thumb)

    /* The Timeline: its own clips, shown as far as they are built */
    let clips: HTMLElement[] = []
    let painted: (string | undefined)[] = []
    let dots: { el: HTMLElement; at: number; on?: boolean }[] = []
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
      dots = ([...$('moves').children] as HTMLElement[]).map((el, i) => ({ el, at: plan.dots[i] ?? 0 }))
      sounds = heard.map(({ row }) => $('lanes').children[row] as HTMLElement)
      blocks = heard.flatMap(({ pieces }, i) => [...(sounds[i]?.querySelectorAll<HTMLElement>('.lane') ?? [])].flatMap((el, n) => (pieces[n] ? [{ el, ...pieces[n] }] : [])))
      soundTo = -1
      geo = null
      light.fresh()
    }

    // How wide letters are: the code's, and those on a clip as light.ts draws them
    const pen = document.createElement('canvas').getContext('2d')!
    pen.font = getComputedStyle(codeBox).font
    const letter = pen.measureText('0').width
    pen.font = `600 11px ${getComputedStyle(document.documentElement).getPropertyValue('--sans').trim()}`
    const widths = new Map<string, number>()
    const wide = (text: string) => widths.get(text) ?? (widths.set(text, pen.measureText(text).width), widths.get(text)!)
    /** Where the first arrows wait for the key: at tabs and buttons, and at two corners of the Stage. */
    const homes = (picture: Rect) => [
      { x: picture.x + 1, y: picture.y + picture.h - 1 },
      { x: picture.x + picture.w - 1, y: picture.y + 1 },
      ...HOMES.flatMap((s) => rectOf(main.querySelector(s)) ?? []).map((r) => middle(r, 0.6, 0.6)),
    ]

    /* Where everything is, read once per layout: no Frame of a replay asks the page to lay out */
    type Geometry = ReturnType<typeof measure>
    let geo: Geometry | null = null
    function measure() {
      const t = track.getBoundingClientRect()
      const view = { w: innerWidth, h: innerHeight }
      const timeline = rectOf(scroll) ?? { x: 0, y: view.h * 0.7, w: view.w, h: view.h * 0.3 }
      const picture = rectOf(stage) ?? { x: view.w * 0.3, y: view.h * 0.1, w: view.w * 0.4, h: view.h * 0.4 }
      const px = t.width / (film.duration || 1)
      const lanes = Object.fromEntries(LANES.map((name) => [name, rectOf(track.querySelector(`[data-lane="${name}"]`))]))
      const boxes = plan.clips.map(({ lane, start, end }, i): Rect | null => {
        const own = i < film.scenes.length ? undefined : o.clip(film.parts[i - film.scenes.length])
        const row = own ? { y: own.top, h: own.bottom - own.top } : lanes[lane]
        // A Lane of many rows goes on under the fold: what lands there is not seen
        if (!row || row.y + row.h / 2 > timeline.y + timeline.h || row.y + row.h / 2 < timeline.y) return null
        const inset = lane === 'scenes' ? 2 : 0
        return { x: t.x + start * px + inset, y: row.y, w: Math.max(3, (end - start) * px - 2 - inset), h: row.h }
      })
      const dock = rectOf($('crew-dock')) ?? { x: view.w / 2, y: 0, w: 0, h: 40 }
      const tiles = rectOf($('scene-list'))
      const inFront = (panel: string, el: Element) => rectOf($(panel).classList.contains('behind') ? null : el)
      const list = inFront('parts', $('part-list'))
      const [swatches, tileBoxes] = ['swatches', 'scene-list'].map((id) => [...$(id).children].map((el) => rectOf(el)))
      const motion = inFront('motion', $('motion'))
      const [dotRow, soundRows] = [rectOf($('moves')), sounds.map((el) => rectOf(el))]
      const right = rectOf($('code')) ?? motion ?? picture
      const room: Room = { view, stage: picture, timeline, homes: homes(picture), letter, wide, from: [middle(tiles && tiles.h > 30 ? tiles : picture), middle(timeline), middle(right)], dock: middle(dock), clip: (i) => boxes[i],
        code: inFront('code', codeBox), motion: inFront('motion', motion && !$('motion-curve').hidden ? $('motion-curve') : $('motion')), swatch: (k) => swatches[k] ?? null, tile: (i) => tileBoxes[i] ?? null,
        parts: list && { ...list, row: rectOf($('part-list').firstElementChild)?.h ?? 20 },
        lane: (lane, row) => {
          const r = lane === 'moves' ? dotRow : (soundRows[row] ?? null)
          return r && r.y < timeline.y + timeline.h - 4 && r.y + r.h > timeline.y ? { x: t.x, y: r.y, w: t.width, h: r.h } : null
        },
      }
      return { room, px, key: rectOf(key) }
    }
    const where = () => (geo ??= measure())

    /** A clip in the air is drawn over the window, and its own element waits: it is there as soon as it lies still. */
    const paintClips = () => {
      const { room } = where()
      for (const i of plan.clips.keys()) {
        const el = clips[i]
        const c = f === null ? null : clipAt(plan, room, i, f)
        const now = !c || c.moves ? 'hidden' : c.shown < 1 ? c.shown.toFixed(2) : ''
        if (!el || now === painted[i]) continue
        painted[i] = now
        el.style.visibility = now === 'hidden' ? now : ''
        el.style.opacity = now === 'hidden' ? '' : now
      }
      for (const d of dots) {
        const on = f !== null && d.at <= f
        if (d.on !== on) d.el.style.visibility = (d.on = on) ? '' : 'hidden'
      }
      const to = f === null ? 0 : show.heard * film.duration
      if (to === soundTo) return
      soundTo = to
      for (const { el, start, end } of blocks) {
        el.style.visibility = to > start ? '' : 'hidden'
        // Fades in whole with reduced motion; else its wave is drawn out
        if (calm) el.style.opacity = to >= film.duration ? '' : String(clamp((to - start) / (0.2 * film.duration)))
        else el.style.clipPath = to >= Math.min(end, film.duration) ? '' : `inset(0 ${(end - to) * where().px}px 0 0)`
      }
    }

    /* Panels */
    const waits = (list: string, there: number) => {
      for (const [i, el] of [...$(list).children].entries()) el.classList.toggle('replay-waits', i >= there)
    }
    const partRows = plan.film.parts.map((p, i) => ({ scene: p.scene, at: plan.steps.find((s) => s.what === `part ${i} listed`)?.a ?? plan.clips[film.scenes.length + i].land }))
    let tiles = ''
    const paintTiles = () => {
      const empty = step === 'empty' || step === 'press'
      const files = empty ? 0 : Math.ceil(show.filesIn * $('file-list').children.length)
      const lights = empty ? 0 : plan.colours.filter((at) => at <= show.f).length
      // The list of Parts is that of the Scene on the Stage, in the order of the film
      const rows = [...$('part-list').children] as HTMLElement[]
      const scene = film.scenes.findIndex((s) => show.time >= s.start && show.time < s.end)
      const waiting = empty ? '' : partRows.flatMap((p) => (p.scene === scene ? [step === 'build' && p.at > show.f ? 'w' : '.'] : [])).join('')
      const now = [show.scenesIn, files, lights, rows.length, scene, waiting].join()
      if (now === tiles) return
      tiles = now
      waits('scene-list', empty ? 0 : show.scenesIn)
      waits('file-list', files)
      waits('swatches', lights)
      rows.forEach((el, i) => el.classList.toggle('replay-waits', waiting[i] === 'w'))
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

    const typed = new Map<number, Typed>()
    const ranges: [Highlight, StaticRange][] = []
    let ended = false
    /** The rows of a Scene's code, each hidden until it is written. */
    const prepare = (scene: number) => {
      const was = typed.get(scene)
      if (was) return was
      const lines = plan.code.get(scene) ?? []
      const block = Object.assign(document.createElement('div'), { hidden: true })
      const rows = lines.map(({ code: { line, text } }) => {
        const row = Object.assign(document.createElement('div'), { className: 'ln', textContent: text })
        row.dataset.n = String(line + 1)
        row.style.visibility = 'hidden'
        return row
      })
      block.append(...rows)
      codeBox.append(block)
      const now = { block, rows, shown: [] }
      typed.set(scene, now)
      const page = pages.get(film.scenes[scene].file) ?? ''
      if (page.length > DEEP) return now
      const starts = [0]
      for (let at = page.indexOf('\n'); at >= 0; at = page.indexOf('\n', at + 1)) starts.push(at + 1)
      const at = lines.map(({ code }) => ({ start: starts[code.line], end: starts[code.line] + code.text.length }))
      const order = [...at.keys()].sort((a, b) => at[a].start - at[b].start)
      let next = 0
      for (const p of colour(page)) {
        while (next < order.length && at[order[next]].end <= p.from) next++
        for (let k = next; k < order.length && at[order[k]].start < p.to; k++) {
          const { start, end } = at[order[k]]
          const node = rows[order[k]].firstChild
          const [a, b] = [Math.max(p.from, start), Math.min(p.to, end)]
          if (a >= b || !node) continue
          const range = new StaticRange({ startContainer: node, startOffset: a - start, endContainer: node, endOffset: b - start })
          const paint = CSS.highlights.get(`code-${p.kind satisfies Kind}`)
          paint?.add(range)
          if (paint) ranges.push([paint, range])
        }
      }
      return now
    }
    let coded = -1 // the Scene whose code shows
    const paintCode = () => {
      if (show.code === null || step === 'empty') return
      const now = prepare(show.code)
      if (coded !== show.code) {
        for (const t of typed.values()) t.block.hidden = t !== now
        coded = show.code
        $('code-file').textContent = film.scenes[coded].file
      }
      plan.code.get(coded)?.forEach((line, i) => {
        const { a, code: { text } } = line
        const n = Math.round(writtenAt(line, show.f))
        const style = show.f < a ? 'none' : n < text.length ? `inset(0 calc(100% - ${CODE_LEFT}px - ${n}ch) 0 0)` : ''
        if (now.shown[i] === style) return
        now.shown[i] = style
        now.rows[i].style.visibility = style === 'none' ? 'hidden' : ''
        now.rows[i].style.clipPath = style === 'none' ? '' : style
      })
      const up = codeUp(plan, coded, show.f, where().room.code?.h ?? 200)
      now.block.style.transform = up ? `translateY(${(-up * LINE).toFixed(1)}px)` : ''
    }

    /* The Stage: one picture of the film under the cards, another when they have come together */
    const css = getComputedStyle(document.documentElement)
    const colourOf = Object.fromEntries(LANES.map((lane) => [lane, css.getPropertyValue(`--crew-${lane}`).trim()]))
    const faces = { view: pictures.view, first: pictures.first, any: pictures.any, thumb, colour: (i: number) => colourOf[plan.clips[i].lane] }
    let laid: unknown[] = []
    const paintStage = () => {
      if (step === 'empty' || step === 'press' || step === 'play') return void (step !== 'play' && (screen.hidden = true))
      const building = step === 'build'
      const below = step === 'burst' ? pictures.first() : building ? pictures.view(show.view - (show.apart || show.over ? 1 : 0)) : show.picture === null ? null : pictures.picture(show.picture)
      const above = !show.over ? null : building ? pictures.view(show.view) : pictures.picture(show.over.picture)
      const { stage: at } = where().room
      const sharp = Math.min(2, devicePixelRatio || 1)
      const wide = step === 'burst' && below ? Math.max(at.w * sharp, 'naturalWidth' in below ? below.naturalWidth : below.width) : at.w * sharp
      const size = [Math.round(wide), Math.round((wide * at.h) / at.w)]
      const next = [below, above, above ? show.over!.k : 0, ...size]
      if (next.every((x, i) => x === laid[i])) return
      laid = next
      screen.hidden = !below && !above
      if (screen.width !== size[0] || screen.height !== size[1]) Object.assign(screen, { width: size[0], height: size[1] })
      const g = screen.getContext('2d')
      if (!g) return
      g.imageSmoothingQuality = 'high'
      g.globalAlpha = 1
      if (below) g.drawImage(below, 0, 0, size[0], size[1])
      else g.clearRect(0, 0, size[0], size[1])
      g.globalAlpha = above ? show.over!.k : 0
      if (above) g.drawImage(above, 0, 0, size[0], size[1])
    }

    /* The film leaves its panel and has the whole window. Nothing is taken out of its place in the page for it, so no Scene opens again. */
    let burst = false
    const leave = () => {
      if (burst || calm) return
      burst = true
      lands?.()
      const first = pictures.first()
      const g = ground.getContext('2d')
      if (first && g) {
        g.filter = 'blur(2px) brightness(0.62)'
        g.drawImage(first, -3, -2, ground.width + 6, ground.height + 4)
      }
      stage.popover = 'manual'
      over.popover = 'manual'
      ground.showPopover()
      stage.showPopover()
      over.showPopover()
    }
    const fill = () => {
      if (!burst) return
      const { stage: at, view } = where().room
      const k = Math.min(view.w / at.w, view.h / at.h)
      stage.style.transform = `translate(-50%, -50%) scale(${(k * (1.07 - 0.07 * out3(show.burst))).toFixed(5)})`
    }
    /** Back in its panel: at once, or in one short move. */
    const comeHome = (soft: boolean) => {
      lands?.()
      if (!burst) return
      burst = false
      const drop = () => {
        lands = null
        for (const el of [over, stage, ground]) (el.hidePopover(), el.classList.remove('homing'), el !== ground && el.removeAttribute('popover'))
        stage.style.removeProperty('transform') // its size is the fit's own (main.ts)
      }
      if (!soft) return drop()
      const { stage: at, view } = where().room
      for (const el of [stage, ground]) el.classList.add('homing') // replay.css has the way
      stage.style.transform = `translate(calc(-50% + ${at.x + at.w / 2 - view.w / 2}px), calc(-50% + ${at.y + at.h / 2 - view.h / 2}px))`
      lands = drop
      setTimeout(() => lands === drop && drop(), HOME)
    }

    const paint = (g: CanvasRenderingContext2D, look: Look) => {
      if (!calm) light.paint(g, where().room, f ?? -1, waited, show, faces, look, where().key)
    }

    const setStep = (next: Step) => {
      step = next
    }
    // What a new step changes in the page: only from draw(), or the Crew's own text waits for the new styles
    let posed: Step | null = null
    const pose = () => {
      const next = (posed = step)
      main.dataset.replay = next
      state.replaceChildren(Object.assign(document.createElement('span'), { textContent: WORDS[next] }))
      key.classList.toggle('down', next !== 'empty')
      for (const el of aside) el.inert = next !== 'play'
      if (next === 'burst') leave()
      if (next !== 'play') return
      tr.seek(0)
      const was = o.drawn()
      const since = performance.now()
      // The first Frame's picture stays until the film has drawn it
      const wait = () => {
        if (ended || step !== 'play') return
        if (o.drawn() !== was || performance.now() - since > 1500) screen.hidden = true
        else requestAnimationFrame(wait)
      }
      requestAnimationFrame(wait)
      tr.play()
    }
    const draw = () => {
      if (posed !== step) pose()
      // The film's own clock draws it once it plays
      if (step !== 'play' && Math.abs(tr.time - show.time) > 1e-9) tr.seek(show.time)
      cover.style.opacity = String(show.cover)
      cover.style.visibility = show.cover ? '' : 'hidden'
      paintStage()
      if (step === 'burst') fill()
      paintClips()
      paintTiles()
      paintLog()
      paintCode()
    }

    let cued = 0 // up to which Frame the sounds are on their way
    const cast = {
      step(seconds: number) {
        waited += seconds * 60
        if (f === null) return {}
        if (step === 'play') {
          if (!tr.playing) finish(false) // it is over, or the user took the film: it stays where it is now
          return {}
        }
        f += seconds * 60
        show = replayAt(plan, f)
        const to = Math.min(f + EARLY, (PLAY_AT - FADE) * 60)
        if (to > cued) {
          for (const c of cuesIn(plan, cued, to)) o.sounds.replay(c.sfx, { gain: c.gain, rate: c.rate, pan: panOf(plan, where().room, c), late: (c.at - f) / 60 })
          cued = to
        }
        if (f >= (PLAY_AT - FADE) * 60 && cued < Infinity) {
          cued = Infinity
          o.sounds.stop(FADE)
        }
        if (step !== show.step) setStep(show.step)
        return {}
      },
      paint,
      bare: () => step === 'play' || calm,
      draw,
    }

    // A relayout (a new window size) makes the clips anew: they show as they were, before the next paint
    const relaid = () => (collect(), draw())
    const seen = new MutationObserver(relaid)
    seen.observe($('strips'), { childList: true })
    const resized = () => (light.fresh(), burst ? finish(false) : (geo = null))
    const moves = () => (geo = null)
    addEventListener('resize', resized)
    const moved = new ResizeObserver(moves)
    for (const el of [stage, codeBox, $('scene-list')]) moved.observe(el)

    const restart = () => {
      if (tr.playing) tr.pause()
      // The first Frame is what the Stage shows until the first piece is there
      opening = true
      tr.seek(0)
      opening = false
      f = null
      ;[waited, cued] = [0, 0]
      o.sounds.stop()
      comeHome(false)
      show = replayAt(plan, 0)
      pictures.again()
      setStep('empty')
      crew.home() // the live ones: they wait
      collect()
      draw()
      if (!document.activeElement?.closest('[role="menu"], [role="menubar"], dialog')) key.focus({ preventScroll: true })
    }
    // The sounds and the code while nobody waits for them: a Scene at a time
    const getReady = async () => {
      await o.sounds.ready()
      for (const i of film.scenes.keys()) {
        if (ended) return
        if (!plan.code.has(i)) continue
        prepare(i)
        await new Promise((r) => setTimeout(r, 30))
      }
    }
    for (const el of [layer, codeBox, logBox]) el.hidden = false
    $('agent-status').toggleAttribute('data-replay', true)
    restart()
    void getReady()
    crew.cast(cast)

    /** For the tests: each arrow, what it is at, and what of that is drawn over the window, by the layout as it is now. */
    const arrows = () => {
      const [at, { room }] = [f ?? -1, measure()]
      return handsThere(plan, at).map((h) => {
        const does = doesAt(h, at)
        const { on } = does
        const drawn = on.on === 'clip' ? clipAt(plan, room, on.i, at) : on.on === 'card' ? cardAt(plan, room, on.v, on.i, at) : on.on === 'mark' ? markAt(room, o.size, plan.marks.find((m) => m.what === on.what)!, at) : null
        return { who: h.who, k: h.k, ...does, tip: handAt(plan, where().room, h, at), drawn }
      })
    }

    return {
      restart,
      arrows,
      moment: () => ({ f, waited, time: show.time }),
      get step() {
        return step
      },
      press() {
        if (step !== 'empty') return
        f = 0
        setStep('press')
      },
      /** The Stage shows pictures over the film, so that need not draw. */
      covers: () => step !== 'play',
      full: () => burst,
      /** Takes everything of it off the window again. */
      clear(soft: boolean) {
        ended = true
        o.sounds.stop()
        comeHome(soft)
        screen.hidden = true
        screen.width = screen.height = 0
        pictures.free()
        light.fresh()
        crew.cast(null)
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
    const soft = !whole && run.full() && tr.time >= tr.end - 1e-6 // it came to its end by itself
    tr.pause()
    clear(soft)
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

  const can = () => o.ready() && o.film().duration > 0
  let waits = false // pressed while Scenes load
  const refresh = () => ((button as HTMLButtonElement).disabled = !run && !can())
  const start = () => {
    if (run) return run.restart()
    if (!can()) return
    if (tr.reloading) {
      if (!waits) void o.loaded().then(() => waits && ((waits = false), start()))
      return void (waits = true)
    }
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
  // A press anywhere ends it, before it does what else it does. While it waits for the key only Export does.
  addEventListener('pointerdown', (e) => {
    const at = e.target as Element
    if (!run || run.step === 'empty' || at.closest?.('#replay, .key')) return
    if (run.step !== 'play') stop()
    else if (run.full()) finish(false)
  }, true)
  addEventListener('click', (e) => (e.target as Element).closest?.('#export') && stop(), true)
  // The Agent, or the user in another app, saved something: the real Crew has the window again.
  onSaved('replay', ({ by, hidden }) => by !== 'kapecut' && !hidden && stop())
  // What can() answers changes with a load (the strips are drawn anew) and an Export (Play is off meanwhile)
  const watch = new MutationObserver(() => queueMicrotask(refresh))
  new MutationObserver(() => queueMicrotask(() => run || void readPages())).observe($('strips'), { childList: true })
  watch.observe($('strips'), { childList: true })
  watch.observe($('play'), { attributeFilter: ['disabled'] })

  // What the tests and shots read: what each arrow does, and why, and what it is at now
  Object.assign(window, { kapecutReplay: () => planned, kapecutArrows: () => run && { ...run.moment(), arrows: run.arrows() } })

  return {
    running: () => running,
    /** The Stage shows pictures over the film: its pages need not draw. */
    covers: () => running && !opening && (run?.covers() ?? true),
    /** Ends it at once, with the film as it was. */
    stop,
  }
}
