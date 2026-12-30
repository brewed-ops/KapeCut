import { crossedApart, noteStrips, onceEach, type Note, type Range } from '../notes/notes'
import { frameCount, onFrame, projectTime } from './project-time'
import type { Mix } from './joins'
import { intoStrip, joinFrames, joinProgress, momentAt, momentPast, playStrip, showsMoment, type Play, type Strip } from './strips'

// A broken Scene keeps its last good length, so later Scenes do not move. shortcut: one that never opened holds 1 s so its
// error shows in place; revisit if the Timeline needs to mark that length as unknown.
export const BROKEN_LENGTH = 1

/** A Strip as the viewer knows it: its entry, and its Scene's length once that opened (`total`), or why it failed. */
export type SceneState = Strip & { total?: number; error?: string }
type Moment = Pick<Note, 'scene' | 'scenes' | 'sceneTime'> & Partial<Pick<Note, 'time'>>

/** The Scene times of the first and the last Frame a Strip shows, in the film or not in it yet. */
export function endMoments(strip: Strip, total: number, fps: number) {
  const play = playStrip(strip, total, fps)
  return [play.from, momentAt(play, Math.max(0, play.frames - 1) / fps, fps)] as const
}

/**
 * Where each Strip sits in Project time and which moment of its Scene each Frame shows, given the lengths the Scenes
 * report (project.json order). The one place that knows (ADR 0013): the Stage, the Export, Notes, Parts, beats and
 * thumbnails all ask it. A Strip is named by its place in project.json's `scenes`: `scene` in what locate returns, `i` below.
 */
export function sceneLayout(reported: SceneState[], fps: number) {
  const scenes = reported.map((s) => ({ ...s })) // a copy: the layout never changes under its reader
  const plays = scenes.map((s): Play | undefined => {
    if (s.total === undefined && !s.error) return // loading: no Frames yet
    return playStrip(s, s.total ?? Math.max(s.to ?? 0, (s.from ?? s.hold ?? 0) + BROKEN_LENGTH), fps)
  })
  const pt = projectTime(plays.map((p, i) => (p && !scenes[i].off ? p.frames / fps : 0)), fps)
  const order = scenes.map((s) => (s.off ? null : s.file)) // what Notes go by
  const settled = scenes.every((s) => s.total !== undefined || !!s.error)
  /** How Strip i plays, undefined when it has no Frames in the film. */
  const inFilm = (i: number) => (pt.sceneEnd(i) > pt.sceneStart(i) ? plays[i] : undefined)
  const shows = (i: number, t: number) => !!inFilm(i) && showsMoment(plays[i]!, t, fps)

  // Every cut between two Strips: into Strip `scene` from the one before it in the film, in whole-video Frames. frames: what
  // the join there has on each side, none when it has no join or no room for one.
  const cuts = scenes.flatMap(({ join }, i) => {
    const before = inFilm(i) ? plays.slice(0, i).reduce((last, _, j) => (inFilm(j) ? j : last), -1) : -1
    if (before < 0) return []
    return [{ scene: i, before, join, frames: joinFrames(join?.length ?? 0, plays[before]!.frames, plays[i]!.frames, fps), cut: pt.frameAt(pt.sceneStart(i)) }]
  })

  /** The Strip a Note is on: the first that shows its moment, else the one that comes nearest to it. -1: none has Frames. */
  const stripFor = (note: Moment) => {
    const strips = noteStrips(note, order).filter(inFilm)
    const far = (i: number) => Math.max(plays[i]!.from - note.sceneTime, note.sceneTime - plays[i]!.end)
    return strips.find((i) => shows(i, note.sceneTime)) ?? strips.sort((a, b) => far(a) - far(b))[0] ?? -1
  }
  /**
   * A Note's Project time in today's film (a span's start); NaN when its Scene is not in it. When its moment is not
   * shown it is the nearest Frame of its Scene, never one of another's. On a hold it is where it was drawn, while that
   * is still in the hold.
   */
  const noteTime = (note: Moment) => {
    const i = stripFor(note)
    if (i < 0) return NaN
    const [start, last] = [pt.sceneStart(i), pt.sceneEnd(i) - pt.timeOf(1)]
    if (!plays[i]!.speed) return note.time !== undefined && note.time >= start && note.time < pt.sceneEnd(i) ? note.time : start
    return Math.min(start + Math.max(0, intoStrip(plays[i]!, note.sceneTime)), last)
  }

  return {
    duration: pt.duration,
    frames: pt.frames,
    frameAt: pt.frameAt,
    sceneStart: pt.sceneStart,
    sceneEnd: pt.sceneEnd,
    /** Every Scene opened or failed. */
    settled,
    /** The Strip showing at Project time t (clamped to the video), its file, and the Scene time in it. For whole-video Frame f, t is f / fps. */
    locate(t: number) {
      const { scene, sceneTime: into } = pt.locate(t)
      return { scene, file: scenes[scene]?.file, sceneTime: plays[scene] ? momentAt(plays[scene], into, fps) : into }
    },
    /**
     * The two moments a join shows at Project time t and how far it is; undefined where one Scene shows by itself, which
     * locate names. The Stage and the Export both draw this (joins.ts). None beside a Scene that is not open: its error shows.
     */
    mixAt(t: number): Mix | undefined {
      t = Math.min(Math.max(t, 0), pt.timeOf(pt.lastFrame))
      const f = pt.frameAt(t)
      const on = cuts.find((c) => c.cut - c.frames.before <= f && f < c.cut + c.frames.after)
      if (!on?.join) return
      const [a, b] = [scenes[on.before], scenes[on.scene]]
      if (a.error || b.error || a.total === undefined || b.total === undefined) return
      const side = (i: number) => ({ scene: i, file: scenes[i].file, sceneTime: momentPast(plays[i]!, scenes[i].total!, t - pt.sceneStart(i), fps) })
      return { join: on.join, p: joinProgress(on.frames, t - pt.timeOf(on.cut), fps), out: side(on.before), in: side(on.scene) }
    },
    /**
     * The cuts in the film, in Project time: into Strip `scene` from Strip `before`. start, end: of the join there, both the cut
     * when nothing is drawn. most: the Frames a join could have; one that asks for more is shorter than its entry says.
     */
    cuts: () => cuts.map(({ scene, before, join, frames, cut }) => ({ scene, before, join, cut: pt.timeOf(cut), start: pt.timeOf(cut - frames.before), end: pt.timeOf(cut + frames.after), most: frames.most })),
    /**
     * One row per Strip, in order: where it sits and the seconds it plays (len; one that is off keeps the len it would
     * have, and sits nowhere). problem: what the user should know when its Scene got shorter than the Strip.
     */
    rows: () =>
      scenes.map(({ file, error, off, speed, hold }, i) => ({
        file, start: pt.sceneStart(i), end: pt.sceneEnd(i), len: plays[i]?.len ?? 0, error,
        off, speed, hold, problem: error ? undefined : plays[i]?.problem,
      })),
    /** Each Strip with how it plays, none for one without Frames in the film: where a clip's voice goes (sounds.ts). */
    strips: () => scenes.map(({ file }, i) => ({ file, start: pt.sceneStart(i), play: inFilm(i) })),
    /** The Project time Strip i shows Scene time t at; undefined when it does not. A hold is no moment passing, so never in one. */
    timeIn(i: number, t: number) {
      const play = inFilm(i)
      if (!play?.speed || !(shows(i, t) || (play.toEnd && t === play.end))) return
      return pt.sceneStart(i) + Math.max(0, intoStrip(play, t))
    },
    /**
     * Where Strip i shows the stretch from a to b of its Scene, in Project time; undefined when it shows nothing of it.
     * begins: a itself is shown, so the thing starts here and not before the Strip does.
     */
    spanIn(i: number, a: number, b: number): { start: number; end: number; begins: boolean } | undefined {
      const play = inFilm(i)
      if (!play) return
      const start = pt.sceneStart(i)
      if (!play.speed) return a <= play.from && play.from < b ? { start, end: pt.sceneEnd(i), begins: false } : undefined
      const [from, to] = [Math.max(a, play.from), Math.min(b, play.end)]
      const dust = 1e-6 // two that meet do not overlap
      if (to <= from || (to - from < dust && b - a >= dust)) return
      return { start: start + intoStrip(play, from), end: Math.min(start + intoStrip(play, to), pt.sceneEnd(i)), begins: a > play.from - dust }
    },
    /**
     * How time passes in Strip i, to move something in it: start, end: its place in the film. until: the Scene time it plays to.
     * at: the Scene time at a Project time; of: the other way. Both go on past its ends. undefined when it has no Frames or
     * holds one moment, where no time passes.
     */
    clock(i: number) {
      const play = inFilm(i)
      if (!play?.speed) return
      const [start, end] = [pt.sceneStart(i), pt.sceneEnd(i)]
      const at = (t: number) => play.from + onFrame(t - start, fps, 1e-6) * play.speed // on a Frame, the very number momentAt gives
      return { start, end, until: play.end, speed: play.speed, at, of: (t: number) => start + intoStrip(play, t) }
    },
    /** The Scene time in the middle of what Strip i shows, for its picture; also when it is off. */
    middle: (i: number) => (plays[i] ? (plays[i].from + plays[i].end) / 2 : 0),
    /**
     * The Scenes Project time span r covers, in order, one that is split once. Only Scenes with Frames: one with none
     * (loading, off, TOTAL 0) was never on screen, so its leaving splits nothing.
     */
    scenesIn: (r: Range) =>
      onceEach(
        scenes
          .map(({ file }, i) => [file, i] as const)
          .slice(pt.locate(r.start).scene, pt.locate(r.end - 1 / fps).scene + 1)
          .filter(([, i]) => pt.sceneEnd(i) > pt.sceneStart(i))
          .map(([file]) => file),
      ),
    noteTime,
    /** Whether a Note's Mark shows on whole-video Frame f: its own Frame, or all of a hold on its moment. */
    noteOn(note: Moment, f: number) {
      const i = stripFor(note)
      if (i >= 0 && !plays[i]!.speed && shows(i, note.sceneTime)) return pt.frameAt(pt.sceneStart(i)) <= f && f < pt.frameAt(pt.sceneEnd(i))
      return pt.frameAt(noteTime(note)) === f
    },
    /**
     * Why the Note cannot be fixed where it points ('' when it can): its Scene is gone or off, the Scenes it crossed are no
     * longer neighbours, its moment is past its Scene's end or cut out, or (a span, `span` being where it is today) it runs
     * past the Project end.
     */
    flag(note: Moment, span?: Range) {
      const own = scenes.filter((s) => s.file === note.scene)
      if (!own.length) return 'Scene not in the Project'
      if (own.every((s) => s.off)) return 'its Scene is turned off'
      if (crossedApart(note, order)) return 'Scenes around this span changed'
      // Only a Scene that opened has a length to be past; a broken or still loading one flags nothing.
      const { total, error } = own[0]
      if (!error && total !== undefined) {
        if (pt.frameAt(note.sceneTime) >= frameCount(total, fps)) return 'past its Scene end'
        if (!shows(stripFor(note), note.sceneTime)) return 'this moment is cut out'
      }
      if (!span) return ''
      // A span is past the end once it runs beyond the last Frame. Only judged once settled, so a Project still loading
      // never flags one.
      return settled && pt.frameAt(span.end) > pt.frames ? 'past the Project end' : ''
    },
  }
}

export type SceneCut = ReturnType<SceneLayout['cuts']>[number]
export type SceneLayout = ReturnType<typeof sceneLayout>
