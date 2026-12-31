import { placeEffects, type EffectKind } from '../viewer/effects'
import { createPainter } from '../viewer/joins'
import type { Dressed } from '../viewer/scene-layout'
import type { JoinKind } from '../viewer/strips'

/** What a tile of the Effects tab shows: a join, an effect or a look; neither: the picture as it is. */
export type Shows = { join?: JoinKind; effect?: EffectKind; look?: string }

export const TILE = { w: 128, h: 96 }
const FILM = { w: 480, h: 360 } // the film a tile is a picture of, in its pixels: small, so that grain and lines show
const RATE = 20 // pictures a second
const [REST, WAY] = [0.35, 0.9] // s: a join waits, goes, and waits
const APART = 0.37 // s from one tile to the next, so they do not all go at once
const ROUND = 2 * REST + WAY
const STILL = { join: 0.5, effect: 1.03 } // how far a join is on a tile that stands still, and how many seconds in an effect

const canvasOf = (w: number, h: number) => Object.assign(document.createElement('canvas'), { width: w, height: h })
/** For a film without pictures yet: two little ones in the colours of a film (tokens.css). */
function example(which: 0 | 1) {
  const c = canvasOf(FILM.w, FILM.h)
  const g = c.getContext('2d')!
  const token = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(`--film-${name}`).trim() || '#888888'
  const [back, sun, ground] = which ? ['green', 'cream', 'ink'] : ['red', 'gold', 'cream']
  const shape = (colour: string, draw: () => void) => ((g.fillStyle = token(colour)), g.beginPath(), draw(), g.fill())
  shape(back, () => g.rect(0, 0, FILM.w, FILM.h))
  shape(sun, () => g.arc(which ? 330 : 170, 150, 82, 0, 7))
  shape(ground, () => (g.moveTo(0, 290), g.quadraticCurveTo(240, which ? 180 : 250, FILM.w, 300), g.lineTo(FILM.w, FILM.h), g.lineTo(0, FILM.h)))
  return c
}

/**
 * The moving tiles of the Effects tab: made of the user's own film, by the painter the film itself is drawn with. One painter for all. moving: whether they
 * may move now; they do so only while they are in view, and stand still with Reduce motion. missing: this computer has no graphics card for it.
 */
export function createPreviews(o: { moving(): boolean; missing(): void }) {
  let painter: ReturnType<typeof createPainter> | undefined
  let pictures: { out: HTMLCanvasElement; in: HTMLCanvasElement } | undefined
  let asked = ''
  const tiles = new Map<HTMLCanvasElement, Shows>()
  const seen = new Set<HTMLCanvasElement>()
  const calm = matchMedia('(prefers-reduced-motion: reduce)')
  const view = new IntersectionObserver((list) => {
    for (const { target, isIntersecting } of list) isIntersecting ? seen.add(target as HTMLCanvasElement) : seen.delete(target as HTMLCanvasElement)
    if (list.some((e) => e.isIntersecting)) stand()
  })

  const draw = (canvas: HTMLCanvasElement, { join, effect, look }: Shows, t: number, still: boolean) => {
    const g = canvas.getContext('2d')
    if (!g || !pictures) return
    const at = still ? STILL.effect : t % 2.4
    const p = still ? STILL.join : ((t % ROUND) - REST) / WAY
    const side = (d: Partial<Dressed> = {}): Dressed => ({ scene: 0, file: '', sceneTime: 0, effects: [], ...d })
    const plain = (picture: HTMLCanvasElement) => void g.drawImage(picture, 0, 0, canvas.width, canvas.height)
    if (join && (p <= 0 || p >= 1)) return plain(p <= 0 ? pictures.out : pictures.in)
    if (!painter || !(join || effect || look)) return plain(pictures.in)
    try {
      if (join) painter.take('out', pictures.out)
      painter.take('in', pictures.in)
      const effects = effect ? placeEffects([{ kind: effect }], { now: at, start: 0, end: 2.4, speed: 1 }) : []
      const into = side({ effects, ...(look && { color: { look, strength: 1 } }) })
      painter.paint({ ...(join && { mix: { join: { kind: join, length: WAY }, p, step: 1 / (WAY * RATE), out: side(), in: side() } }), pictures: { ...(join && { out: side() }), in: into }, over: [] }, { ...TILE, film: FILM })
      g.drawImage(painter.canvas, 0, 0, canvas.width, canvas.height)
    } catch (e) {
      console.warn('[kapecut] A tile was not drawn:', e)
      painter = undefined // the graphics card went away; the next look makes another
      plain(pictures.in)
    }
  }
  /** Every tile in view, standing still. */
  const stand = () => {
    if (!tiles.size) return
    if (painter === undefined && (painter = createPainter()) === null) o.missing()
    pictures ??= { out: example(0), in: example(1) }
    for (const c of seen) if (tiles.has(c)) draw(c, tiles.get(c)!, 0, true)
  }

  let going = false
  const go = () => {
    if (going || calm.matches || !o.moving()) return
    going = true
    let [began, last] = [performance.now(), 0]
    const step = (now: number) => {
      if (calm.matches || !o.moving()) return (going = false), stand()
      requestAnimationFrame(step)
      if (now - last < 1000 / RATE - 2) return
      last = now
      let i = 0
      for (const [c, shows] of tiles) {
        i++
        if (seen.has(c) && !shows.look) draw(c, shows, (now - began) / 1000 + i * APART, false)
      }
    }
    requestAnimationFrame(step)
  }

  const load = async (url: string) => {
    const picture = Object.assign(new Image(), { src: url })
    await picture.decode()
    const c = canvasOf(FILM.w, FILM.h)
    const size = Math.max(FILM.w / picture.naturalWidth, FILM.h / picture.naturalHeight)
    // What it is about is a little over the middle, as in most films taller than wide.
    c.getContext('2d')!.drawImage(picture, (FILM.w - picture.naturalWidth * size) / 2, (FILM.h - picture.naturalHeight * size) * 0.38, picture.naturalWidth * size, picture.naturalHeight * size)
    return c
  }
  return {
    /** These are the tiles now. */
    show(list: readonly (readonly [HTMLCanvasElement, Shows])[]) {
      view.disconnect()
      seen.clear()
      tiles.clear()
      for (const [c, what] of list) (tiles.set(c, what), view.observe(c))
    },
    /** The film's own pictures: the one before the cut and the one after it, or the one an effect is for. */
    async of(out: string | undefined, into: string | undefined) {
      const key = `${out}\n${into}`
      if (key === asked) return
      asked = key
      const made = await Promise.all([out ? load(out) : example(0), into ? load(into) : example(1)]).catch(() => undefined)
      if (!made || key !== asked) return
      pictures = { out: made[0], in: made[1] }
      stand()
    },
    go,
    stand,
  }
}
