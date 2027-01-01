import type { Beat } from './events'
import type { Mix } from './joins'
import type { OverFilm } from './effects'
import type { Part } from './parts'
import type { SceneEntry } from './project'
import { sceneLayout, type Drawn, type SceneState } from './scene-layout'
import { fileOf, stripOf } from './strips'

/** A Scene's page as it is needed here (scene-frame.ts has the real one). It says itself why something in it failed. */
export type ScenePage = {
  /** Loads the file as it is now, and draws Scene time t with the hand edits as they are now. */
  open(t: number): Promise<{ total: number; beats: Beat[] }>
  /** Hands it the hand edits and captions as they are now; its Parts with those, and what it skipped. */
  give(total: number): { parts: Part[]; skipped: string[] }
  /** Draws Scene time t; a promise when the picture comes later. */
  draw(t: number): unknown
  /** Gives back what it holds to draw, if it knows how to, until its next draw. */
  rest?(): void
  close(): void
}

/**
 * A Scene, one however many Strips it has. total: unknown until it first opens. error: it failed to open. drawError: its renderAt threw, kept until a draw
 * passes. v: another number each time its page is opened.
 */
export type Scene<P extends ScenePage = ScenePage> = { file: string; page: P; v: number; total?: number; error?: string; drawError?: string; parts?: Part[]; beats?: Beat[]; skipped?: string[] }
/** A moment of a Scene, in Strip `scene`. */
type Moment = { scene: number; file: string; sceneTime: number }
/** What the Stage is to show: Project time t, or the moment of `peek`. */
export type Shown<P extends ScenePage> = { t: number; slot: Scene<P>; scene: number; sceneTime: number }
/** What lies over the page on the Stage: a picture made of the Scenes' own (a join, effects), or one that was drawn ahead. */
type Over = 'mixed' | 'ahead' | undefined

/** What the pages need of the transport: it holds the playhead, and stands still while they load. */
type Playhead = { readonly time: number; readonly playing: boolean; readonly reloading: boolean; reload(open: (t: number) => Promise<{ total: number }>): Promise<void> }

type Options<P extends ScenePage, Picture> = {
  tr: () => Playhead
  fps: number
  scenes: SceneEntry[]
  /** A page for this file, with nothing in it yet. */
  page: (file: string) => P
  /** All a Scene is drawn from besides its file, in one text: hand edits and captions. */
  given: (file: string) => string
  /** The effects over stretches of the film as they are now. */
  over?: () => readonly OverFilm[]
  /** Draws a Frame that is more than one Scene's own picture from the pages; of its life only the task it resolves in is sure. */
  mix: (drawn: Drawn, page: (file: string) => { page: P; renderAt: (t: number) => Promise<void> }) => Promise<Picture>
  /** Puts this page on the Stage, with the picture over it if there is one. */
  stage: (page: P, picture?: Picture) => void
  /** The Stage is not the film's now: nothing is drawn. */
  taken: () => boolean
  /** Shows a picture drawn ahead in the Scene's place, now or soon, through `put`. False: the Scene is to draw. */
  ahead: (on: Shown<P>, put: (picture: Picture) => boolean) => boolean
  /** Takes in all files that were saved since it last did. Says itself what went wrong. */
  take: (files: string[]) => Promise<void>
}

const MIX_LIMIT = 15_000 // ms, as for a Scene to open: one that never answers must not keep the Stage

/** A Scene's renderAt threw. Who listens to `trouble` was told. */
export class SceneThrew extends Error {}

/**
 * The pages of the film's Scenes: in which order they load and draw, what the Stage shows, and whether the picture is there. One thing at a time holds the
 * pages; what asks for them meanwhile waits for its turn. No DOM in here.
 */
export function createScenePages<P extends ScenePage, Picture>({ tr, fps, scenes, page, given, over: stretches = () => [], mix: drawMixed, stage, taken, ahead, take }: Options<P, Picture>) {
  // Every Scene page stays open, which costs next to nothing; the clips and photos far from the playhead give back what they draw with, some 25 MB each (ADR 0045).
  // shortcut: a Scene an AI wrote keeps all of it; have those rest too if films with a hundred of them come up.
  const slots = new Map<string, Scene<P>>()
  let laid = scenes
  let layout = sceneLayout([], fps)
  let opens = 0
  let held: Moment | null = null

  let queue: Promise<unknown> = Promise.resolve()
  let loaded: Promise<unknown> = Promise.resolve() // the last load, with the Frame it ends with
  const saved = new Set<string>()
  let taking: Promise<unknown> = queue // the turn those are taken in

  let on: Scene<P> | undefined // the one on the Stage
  let over: Over
  let draws = 0 // one for each time asked for, so a slow draw never shows its page over a later one
  let stood = 0 // the newest of those that came onto the Stage
  let own = 0 // of those, the ones a Scene draws itself: a picture drawn ahead that comes after is not wanted any more
  let fresh = false // the next draw is the one a load ends with
  let drawing: Promise<unknown> = Promise.resolve() // the last picture asked for, there or not
  let alone: Promise<unknown> = Promise.resolve() // the last one of a single Scene
  let mixing: { since: number } | undefined // the join that is being drawn
  let bare = false // the Stage shows the film without effects and colour
  let next: number | undefined // the time asked for meanwhile, the newest
  // What a page's canvas shows, unless that is not known; and which draw was its last
  const canvases = new WeakMap<Scene<P>, { at?: number; given?: string; asked?: object }>()
  const handed = new WeakMap<Scene<P>, string>() // the edits and captions a page has: new ones are known a moment before it gets them
  const awake = new Set<Scene<P>>() // drawn in since they last rested

  const inFilm = (slot: Scene<P>) => slots.get(slot.file) === slot
  const hears = { show: [] as ((on: Shown<P>) => void)[], drawn: [] as ((on: { t: number; mix?: Mix }) => void)[], trouble: [] as ((slot: Scene<P>) => void)[] }
  const tell = <T>(list: ((what: T) => void)[], what: T) => list.forEach((hear) => hear(what))

  const states = (scenes: SceneEntry[] = laid): SceneState[] => scenes.map((entry) => ({ ...stripOf(entry), total: slots.get(fileOf(entry))?.total, error: slots.get(fileOf(entry))?.error }))
  const retime = () => (layout = sceneLayout(states(), fps, stretches()))
  const at = (t: number) => {
    const { scene, file, sceneTime } = layout.locate(t)
    return { scene, sceneTime, slot: slots.get(file!)! }
  }

  /** What draw `me` made is for the Stage: the newest one. In Play one that is late is too, unless a newer one is there: else a Scene slower than its Frames never came. */
  const lands = (me: number) => me === draws || (tr().playing && me > stood)
  const stand = (slot: Scene<P>, picture?: Picture, by?: Over) => {
    stage(slot.page, picture)
    on = slot
    over = by
  }
  /** A page that is neither on the Stage nor beside it in the film rests, unless somebody draws in it. */
  const rest = (slot: Scene<P>, scene = layout.locate(tr().time).scene) => {
    const canvas = canvases.get(slot)
    const plays = (entry: SceneEntry) => !stripOf(entry).off
    const near = [laid.slice(0, scene).reverse().find(plays), laid[scene], laid.slice(scene + 1).find(plays)]
    if (slot === on || (canvas && canvas.at === undefined) || near.some((entry) => entry && fileOf(entry) === slot.file)) return
    awake.delete(slot)
    canvases.delete(slot)
    slot.page.rest?.()
  }
  const draw = (slot: Scene<P>, t: number): unknown => {
    awake.add(slot)
    const mine = {}
    const is = { at: t, given: handed.get(slot), asked: mine }
    canvases.set(slot, { asked: mine })
    const later = slot.page.draw(t)
    if (!later) canvases.set(slot, is)
    else void Promise.resolve(later).then(() => canvases.get(slot)?.asked === mine && canvases.set(slot, is), () => {}) // unless it was asked for something else meanwhile
    return later
  }
  const give = (slot: Scene<P>) => {
    if (slot.error || slot.total === undefined) return
    Object.assign(slot, slot.page.give(slot.total))
    handed.set(slot, given(slot.file))
  }
  /** A failure stays with that Scene. */
  const open = async (slot: Scene<P>, t: number) => {
    try {
      const before = { given: given(slot.file) } // it asks for them as it opens
      handed.set(slot, before.given)
      canvases.delete(slot)
      slot.v = ++opens // what was drawn of it before is old from here
      awake.add(slot)
      const { total, beats } = await slot.page.open(t)
      if (!canvases.has(slot)) canvases.set(slot, { at: Math.min(t, total), ...before })
      Object.assign(slot, { total, beats, error: undefined, drawError: undefined })
    } catch (e) {
      Object.assign(slot, { error: `${slot.file}: ${e instanceof Error ? e.message : e}`, parts: undefined, beats: undefined, skipped: undefined }) // nothing the Scene no longer draws
    }
  }

  const failed = (slot: Scene<P>, t: number, e: unknown) => {
    slot.drawError = `${slot.file}: renderAt(${t.toFixed(2)}) failed: ${e instanceof Error ? e.message : e}`
    tell(hears.trouble, slot)
    if (inFilm(slot)) stand(slot) // the error over its own Scene, not the one before
  }
  const passed = (t: number, slots: Scene<P>[], mix?: Mix) => {
    const well = slots.filter((s) => s.drawError)
    for (const slot of well) slot.drawError = undefined
    if (well.length) tell(hears.trouble, well[0])
    tell(hears.drawn, { t, mix })
  }
  /** What is being drawn is of no use any more: its pages are replaced, or it never ends. */
  const dropMix = () => {
    mixing = next = undefined
    alone = Promise.resolve()
  }
  /** Draws a join, or a Scene with effects, as one picture, one at a time: a time asked for meanwhile is drawn once this one is done. */
  const drawMix = async (drawn: Drawn, t: number, me: number, under: Scene<P>): Promise<unknown> => {
    let last = { slot: under, at: 0 }
    const mine = (mixing = { since: performance.now() })
    const going = () => {
      if (mixing !== mine) throw new Error('dropped')
    }
    try {
      await alone // an async Scene may still draw what it was asked for before
      const picture = await drawMixed(drawn, (file) => {
        going()
        const slot = slots.get(file)!
        last = { slot, at: 0 }
        return { page: slot.page, renderAt: async (at) => (await draw(slot, (last.at = at)), going()) }
      })
      mixing = undefined
      // One that is late still shows while the next is on its way, or a slow Scene would show nothing of its join.
      if ((lands(me) || next !== undefined) && inFilm(under) && !taken()) {
        stood = me
        stand(under, picture, 'mixed')
        passed(t, Object.values(drawn.pictures).flatMap(({ file }) => slots.get(file) ?? []), drawn.mix)
      }
    } catch (e) {
      if (mixing !== mine) return
      mixing = undefined
      if (lands(me) && next === undefined && inFilm(last.slot)) {
        failed(last.slot, last.at, e)
        throw new SceneThrew()
      }
    }
    const later = next
    next = undefined
    if (later !== undefined) return render(later)
  }
  // At a cut the next Scene page shows only once it has drawn, so no blank Frame shows.
  const render = (t: number): unknown => {
    const slot = held && slots.get(held.file)
    const now = { t, ...(slot ? { slot, scene: held!.scene, sceneTime: held!.sceneTime } : at(t)) }
    const me = ++draws
    const ends = fresh
    fresh = false
    for (const slot of awake) rest(slot, now.scene)
    tell(hears.show, now)
    tell(hears.trouble, now.slot)
    if (now.slot.error) return (stood = me), stand(now.slot)
    if (taken()) return void (stood = me)
    const was = own
    if (ahead(now, (picture) => {
      if (was !== own || !inFilm(now.slot)) return false
      stood = me
      stand(now.slot, picture, 'ahead')
      return true
    })) return
    own++
    return drawOwn(now, me, ends)
  }
  /** The Frame without effects and colour: a join still is one. */
  const plainly = (t: number): Drawn | undefined => {
    const drawn = layout.drawnAt(t)
    const own = ({ scene, file, sceneTime }: Drawn['pictures']['in']) => ({ scene, file, sceneTime, effects: [] })
    return drawn?.mix && { mix: drawn.mix, pictures: { out: own(drawn.pictures.out!), in: own(drawn.pictures.in) }, over: [] }
  }
  const drawOwn = ({ t, slot, sceneTime }: Shown<P>, me: number, ends: boolean): unknown => {
    if (mixing && performance.now() - mixing.since < MIX_LIMIT) return void (next = t)
    if (mixing) dropMix()
    const drawn = held && slots.has(held.file) ? undefined : bare ? plainly(t) : layout.drawnAt(t)
    if (drawn) return drawMix(drawn, t, me, slot)
    // Only the newest draw decides whether there is a Scene error: an older one landing late says nothing about the Frame on screen.
    const threw = (e: unknown) => {
      if (lands(me)) failed(slot, sceneTime, e)
      throw new SceneThrew()
    }
    let later: unknown
    try {
      // A load ends with a draw of the Frame on screen. A Scene can take the graphics card half a second for it, which stops every window: never for the same picture.
      const has = canvases.get(slot)
      later = ends && slot === on && has?.at === sceneTime && has.given === given(slot.file) ? undefined : draw(slot, sceneTime)
    } catch (e) {
      threw(e)
    }
    const done = Promise.resolve(later).then(() => {
      if (!lands(me) || !inFilm(slot)) return
      stood = me
      stand(slot)
      passed(t, [slot])
    }, threw)
    alone = done.catch(() => {})
    return done
  }

  const pages = {
    /** The Scenes of the film, by file. */
    slots: slots as ReadonlyMap<string, Scene<P>>,
    /** Where each Strip lies, by the lengths its Scene has now. Another object after each change. */
    get layout() {
      return layout
    },
    /** The Strips as they are laid out: project.json's, but for the moment between an edit of them and its turn. */
    get laid() {
      return laid
    },
    states,
    files: () => [...new Set(laid.map(fileOf))],
    at,
    /** The Scene on the Stage, and what lies over its page. */
    get on() {
      return on
    },
    get over() {
      return over
    },

    /** Pages are being replaced, so nothing can be asked of them. */
    get loading() {
      return tr().reloading
    },
    /** Resolves once no page loads and the picture last asked for is there, or its Scene threw. Also to be asked within a turn. */
    async there() {
      do await loaded.then(() => drawing)
      while (pages.loading) // another save came right after
    },
    /** Does the job once all that was asked for before is done, however that ended. No page is replaced meanwhile. */
    turn<T>(job: () => T | Promise<T>): Promise<T> {
      const mine = queue.catch(() => {}).then(job)
      queue = mine
      return mine
    },
    /** This file was saved. All that are saved before their turn comes are taken in at once. */
    changed(file: string): Promise<unknown> {
      if (!saved.size) taking = pages.turn(() => {
        const files = [...saved]
        saved.clear()
        return take(files)
      })
      saved.add(file)
      return taking
    },
    /** Nothing waits for its turn any more. */
    async settled() {
      for (let was; was !== queue; ) await (was = queue).catch(() => {})
    },

    /** Within a turn: lays the film out by these Strips. Pages no Strip shows any more go; the Scenes that are new, to be loaded, come back. */
    lay(scenes: SceneEntry[]): Scene<P>[] {
      laid = scenes
      const files = pages.files()
      for (const [file, slot] of slots) if (!files.includes(file)) (slot.page.close(), slots.delete(file), awake.delete(slot))
      if (on && !inFilm(on)) on = undefined
      const added = files.filter((f) => !slots.has(f)).map((file) => ({ file, page: page(file), v: ++opens }) as Scene<P>)
      for (const slot of added) slots.set(slot.file, slot)
      retime()
      return added
    },
    /**
     * Within a turn: loads the pages of these Scenes, then draws the Frame at the playhead, which stays. then: with all of them there, before that Frame;
     * a throw of it is the load's.
     */
    load(list: Scene<P>[], then: (t: number) => unknown): Promise<void> {
      const mine = tr().reload(async (t) => {
        dropMix()
        const { slot, sceneTime } = at(t)
        await Promise.all(list.map((s) => open(s, s === slot ? sceneTime : 0)))
        retime()
        for (const slot of slots.values()) give(slot) // all: a drag may have gone on, and what a voice says in a Scene hangs on where that lies now
        await then(t)
        fresh = true
        return { total: layout.duration }
      })
      loaded = mine.catch(() => {})
      return mine
    },
    /** Hands an open Scene its hand edits and captions as they are now. */
    give,

    /** Draws Project time t. The promise is for the picture; it rejects with SceneThrew when the Scene did. */
    show(t: number): unknown {
      const later = render(t)
      if (later) drawing = Promise.resolve(later).catch(() => {})
      return later
    },
    /** Draws the Frame on the Stage anew, unless a load is about to. What a Scene threw is told to `trouble`. */
    async again() {
      if (pages.loading) return
      try {
        await pages.show(tr().time)
      } catch {}
    },
    /** Lays the film out with these entries, which differ in their effects and colours only, for as long as the user tries them: nothing is loaded. */
    dress(scenes: SceneEntry[]) {
      laid = scenes
      retime()
      return pages.again()
    },
    /** The film without effects and colour, for as long as the user holds the button. */
    bare(on: boolean) {
      bare = on
      return pages.again()
    },
    /** What the Stage shows in place of the playhead's Frame, from the next draw on; null: that again. */
    peek: (moment: Moment | null) => void (held = moment),
    get peeking() {
      return held
    },
    /** Draws a moment in the Scene's own page, for a copy of it. The Stage may show that page: `again` puts it right. */
    draw,
    /** What this page holds to draw is not needed any more, unless the playhead is near. */
    rest: (slot: Scene<P>) => rest(slot),
    /** Somebody else draws in this page from here. */
    lend: (slot: Scene<P>) => (awake.add(slot), void canvases.set(slot, { asked: {} })),
    /** Nobody does any more. */
    back: () => slots.forEach((slot) => canvases.get(slot)?.at === undefined && canvases.delete(slot)),
    /** The Scene time its canvas shows, undefined when that is not known. */
    showing: (slot: Scene<P>) => canvases.get(slot)?.at,

    /** Each time the Stage is to show something, before that is drawn; also when nothing is, as the Stage is taken. */
    onShow: (hear: (on: Shown<P>) => void) => void hears.show.push(hear),
    /** The Scenes drew what the Stage shows now: a join, or a moment of one. Not for a picture drawn ahead. */
    onDrawn: (hear: (on: { t: number; mix?: Mix }) => void) => void hears.drawn.push(hear),
    /** The Scene the Stage is to show, whose errors may be others now: at each onShow, and when it threw or draws again. */
    onTrouble: (hear: (slot: Scene<P>) => void) => void hears.trouble.push(hear),
  }
  return pages
}
