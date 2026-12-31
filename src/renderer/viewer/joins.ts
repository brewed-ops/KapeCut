// @ts-expect-error plain JS: it ships in the skill's folder, where the final check draws a join the same way
import * as rules from '../../../skills/kapecut/joins.mjs'
// @ts-expect-error the same
import * as mixer from '../../../skills/kapecut/mixer.mjs'
import { colours, EFFECTS, type OverFilm } from './effects'
import type { Size } from './project'
import type { Dressed, Drawn, SceneLayout } from './scene-layout'
import type { Join, Strip } from './strips'

// The one place where pictures are mixed (#107, ADR 0013 and 0032): the joins between Strips, the effects and the colour. sceneLayout's drawnAt says
// what a Frame is made of; this draws it, for the Stage, for Play, for the Export and for the check of the film alike (createPicture).

type Moment = { scene: number; file: string; sceneTime: number }
/** Two moments at once. p: how far from `out`, the Strip that ends, to `in`, the one that begins: over 0, under 1. step: how far it goes in one Frame. */
export type Mix = { join: Join; p: number; step: number; out: Moment; in: Moment }
/** x, y, clip: parts of the width and height. (joins.mjs says what each is.) */
export type JoinStep = { side: 'out' | 'in'; x?: number; y?: number; clip?: { x: number; y: number; w: number; h: number }; alpha?: number; cover?: { color: string; alpha: number } }
export const joinSteps: (join: Join, p: number) => JoinStep[] = rules.joinSteps
const paintStep: (g: CanvasRenderingContext2D, w: number, h: number, picture: CanvasImageSource, step: JoinStep) => void = rules.paintStep

type Drawable = { canvas: HTMLCanvasElement | ImageBitmap; renderAt: (t: number) => unknown }
type Painter = {
  canvas: HTMLCanvasElement
  take(side: 'out' | 'in', picture: TexImageSource): void
  paint(drawn: Drawn, size: { w: number; h: number; film: Size }): void
  prepare(joins: string[], effects: string[], colour: boolean): void
  close(): void
}
/** null: this computer has no graphics card for it. alpha: for what lies over the film, with clear edges (ADR 0032). */
export const createPainter: (options?: { alpha?: boolean }) => Painter | null = mixer.createPainter

/** Those that are drawn on a plain canvas, as they always were, so a film with nothing else on it stays the same to the pixel. */
const PLAIN: readonly string[] = ['fade', 'dip', 'push', 'wipe']
const isPlain = ({ mix, pictures: { out, in: into }, over }: Drawn) => !!mix && PLAIN.includes(mix.join.kind) && !over.length && ![out!, into].some((d) => d.color || d.effects.length)
/** The Scenes that draw for it, in the order the mixer asks for them. */
export function sidesOf(drawn: Drawn): Dressed[] {
  const { mix, pictures: { out, in: into } } = drawn
  return mix && isPlain(drawn) ? joinSteps(mix.join, mix.p).map(({ side }) => (side === 'in' ? into : out!)) : [...(out ? [out] : []), into]
}
/** The picture is not where its Scene draws it, so nothing can be picked on it. */
export const movesPicture = (drawn?: Drawn) =>
  !!drawn && ((!!drawn.mix && !['fade', 'dip', 'wipe', 'blur', 'flash', 'ink', 'burn'].includes(drawn.mix.join.kind)) || [...Object.values(drawn.pictures).flatMap((d) => d.effects), ...drawn.over].some((e) => EFFECTS[e.kind].moves))
/** What a film has that only a graphics card draws. Nothing: null. */
export function needsCard(scenes: readonly Strip[], over: readonly OverFilm[] = []) {
  const on = scenes.filter((s) => !s.off)
  const joins = [...new Set(on.flatMap((s) => (s.join ? [s.join.kind] : [])))]
  const effects = [...new Set([...on.flatMap((s) => s.effects ?? []), ...over].map((e) => e.kind))]
  const colour = on.some((s) => colours(s.color))
  return effects.length || colour || joins.some((k) => !PLAIN.includes(k)) ? { joins, effects, colour } : null
}
export const NO_CARD = 'This computer has no graphics card that KapeCut can draw effects, colour and the newer transitions with'

/**
 * Draws a Frame that is more than one Scene's own picture, on a canvas the next one draws over: joins, effects, colour. page: the one page of a
 * Scene. Both moments of a join may be of one page, and a WebGL canvas is empty once its page is put on screen (ADR 0001), so each is copied in the
 * task that drew it, before the other draws. One at a time: wait for the last before asking for the next. size: of the picture, else that of the
 * Scenes' own. film: the Design size. missing: there is no graphics card for it; it then shows what a plain canvas can, unless missing throws.
 */
export function createMixer(film: Size, missing: () => void, size?: Size) {
  const canvas = document.createElement('canvas')
  const g = canvas.getContext('2d', { alpha: false })
  let painter: Painter | null | undefined
  const plain = async (drawn: Drawn, page: (file: string) => Drawable) => {
    if (!g) throw new Error('No 2D canvas for a join')
    const { mix, pictures } = drawn
    const steps: JoinStep[] = !mix ? [{ side: 'in' }] : joinSteps(PLAIN.includes(mix.join.kind) ? mix.join : { kind: 'fade', length: 1 }, mix.p)
    for (const [i, step] of steps.entries()) {
      const { file, sceneTime } = pictures[step.side]!
      const scene = page(file)
      await scene.renderAt(sceneTime)
      const { width: w, height: h } = scene.canvas
      if (canvas.width !== w || canvas.height !== h) Object.assign(canvas, { width: w, height: h })
      else if (!i) g.clearRect(0, 0, w, h) // a Scene may leave some of its canvas clear
      paintStep(g, w, h, scene.canvas, step)
    }
    return canvas
  }
  const mix = async (drawn: Drawn, page: (file: string) => Drawable) => {
    if (isPlain(drawn)) return plain(drawn, page)
    for (let tries = 0; ; tries++) {
      painter ??= createPainter()
      if (!painter && (!tries || tries > 4)) return missing(), plain(drawn, page)
      try {
        if (!painter) throw new mixer.CardGone() // it was there a moment ago
        let of: Size = film
        for (const side of ['out', 'in'] as const) {
          const what = drawn.pictures[side]
          if (!what) continue
          const scene = page(what.file)
          await scene.renderAt(what.sceneTime)
          painter.take(side, scene.canvas)
          of = { w: scene.canvas.width, h: scene.canvas.height }
        }
        painter.paint(drawn, { ...(size ?? of), film })
        return painter.canvas
      } catch (e) {
        if (!(e instanceof mixer.CardGone) || tries > 4) throw e
        painter = undefined // the system took the card away for a moment: another one, and the same Frame again
        await new Promise((r) => setTimeout(r, 100 * 2 ** tries))
      }
    }
  }
  return Object.assign(mix, {
    /** Has what this film needs made now, so the first Frame of it is in time. */
    prepare(scenes: readonly Strip[], over: readonly OverFilm[] = []) {
      const needs = needsCard(scenes, over)
      if (!needs) return
      painter ??= createPainter()
      try {
        painter?.prepare(needs.joins, needs.effects, needs.colour)
      } catch (e) {
        if (!(e instanceof mixer.CardGone)) throw e
        painter = undefined // the first Frame makes another
      }
    },
    close: () => (painter?.close(), (painter = undefined)),
  })
}

/** Lays what is over the film (ADR 0031) on a picture of it, both on g's canvas, which takes the picture's size. */
export function layOver(g: CanvasRenderingContext2D, picture: HTMLCanvasElement, over: HTMLCanvasElement) {
  const { width, height } = picture
  if (g.canvas.width !== width || g.canvas.height !== height) Object.assign(g.canvas, { width, height })
  else g.clearRect(0, 0, width, height) // a Scene may leave some of its canvas clear
  g.drawImage(picture, 0, 0)
  g.drawImage(over, 0, 0, width, height)
  return g.canvas
}

/** A Scene's page to draw from. */
export type Page = { canvas: HTMLCanvasElement; renderAt: (t: number) => unknown }
/**
 * The whole picture of the film at a Project time, as it is exported: the Scene that shows, or the join of two, with colour and effects, and what lies
 * over the film last. page: the one page of a Scene. over: the page of what lies over the film, if anything does. size: what the graphics card paints is this large, else as the Scenes are. The picture is there until the next
 * task only, as a WebGL canvas keeps its Frame no longer (ADR 0001). The Stage has the same from the same pieces: drawnAt, a mixer, and that page over it, where a hand can pick things.
 */
export function createPicture(o: { film: Size; layout(): SceneLayout; page(file: string): Page; over?(): Page | undefined; missing(): void; size?: Size }) {
  const mixer = createMixer(o.film, o.missing, o.size)
  const both = document.createElement('canvas').getContext('2d', { alpha: false })!
  return {
    async at(t: number): Promise<HTMLCanvasElement> {
      const over = o.over?.()
      await over?.renderAt(t) // first, as the picture of a Scene may be gone after a wait
      const drawn = o.layout().drawnAt(t)
      let picture: HTMLCanvasElement
      if (drawn) picture = await mixer(drawn, o.page)
      else {
        const { file, sceneTime } = o.layout().locate(t)
        const scene = o.page(file)
        await scene.renderAt(sceneTime)
        picture = scene.canvas
      }
      return over ? layOver(both, picture, over.canvas) : picture
    },
    close: () => mixer.close(),
  }
}
