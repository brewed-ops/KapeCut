import { clamp } from '../crew/motion'
import type { PartLane } from '../viewer/parts'
import type { Size } from '../viewer/project'
import type { Pictures } from './pictures'
import type { Plan, Show } from './replay'

/**
 * The Stage of a Replay build (#79): the pieces fly in over a soft picture of their Scene, then the true Frame. All of it
 * comes from pictures.ts and is placed by replay.ts, whose numbers the cursors go by too.
 */
export function wireStage(layer: HTMLElement, chips: HTMLElement, plan: Plan, size: Size) {
  const film = layer.querySelector<HTMLCanvasElement>('.film')!
  const g = film.getContext('2d')
  if (!g) throw new Error('No 2D canvas for the Stage')
  let drawn = ''
  let named = ''

  /** The Scene of the show, as far as it is built. */
  function draw(show: Show, pictures: Pictures) {
    const [w, h] = [film.width, film.height]
    g!.setTransform(1, 0, 0, 1, 0, 0)
    g!.globalAlpha = 1
    if (show.step === 'back' && show.stage === 0) return void (pictures.first && g!.drawImage(pictures.first, 0, 0, w, h))
    const picture = pictures.scenes[show.scene]
    if (!picture) return
    if (show.whole < 1) {
      g!.drawImage(picture.soft, 0, 0, w, h)
      const [kx, ky] = [w / size.w, h / size.h]
      for (const [i, p] of show.pieces.entries()) {
        if (p.k <= 0) continue
        const [box, cut] = [plan.film.parts[p.part].box!, picture.cuts[i]]
        const live = p.k < 1 ? clamp((p.grow - 1) / 0.06) : 0 // 1 far out, 0 in its place
        g!.setTransform(kx, 0, 0, ky, (box.x + box.w / 2 + p.dx) * kx, (box.y + box.h / 2 + p.dy) * ky)
        g!.rotate(p.tilt)
        g!.scale(p.grow, p.grow)
        g!.globalAlpha = plan.still ? p.k : clamp(p.k * 6)
        if (live > 0.02) {
          const px = Math.max(w, h) / 1280
          g!.shadowColor = 'rgb(0 0 0 / 0.4)'
          g!.shadowBlur = 30 * live * px
          g!.shadowOffsetY = 14 * live * px
        }
        g!.drawImage(cut.from, cut.x, cut.y, cut.w, cut.h, -box.w / 2, -box.h / 2, box.w, box.h)
        g!.shadowColor = 'transparent'
      }
      g!.setTransform(1, 0, 0, 1, 0, 0)
    }
    if (show.whole > 0) {
      g!.globalAlpha = show.whole
      g!.drawImage(picture.whole, 0, 0, w, h)
    }
  }

  /** Whether the pictures cover the Stage, so the film behind them need not draw. A Scene without one plays there itself. */
  const covers = (show: Show, pictures: Pictures | null) =>
    show.step === 'press' || (show.step === 'build' && !!pictures?.scenes[show.scene]) || (show.step === 'back' && show.stage > 0 && !!pictures?.scenes[show.scene])

  return {
    covers,
    /** wide, tall: the Stage in screen pixels. */
    paint(show: Show, pictures: Pictures | null, wide: number, tall: number) {
      const there = !!pictures && show.step !== 'press' && show.step !== 'play' && (show.step === 'back' && show.stage === 0 ? !!pictures.first : !!pictures.scenes[show.scene])
      film.hidden = !there
      if (there) {
        const now = [show.step === 'back' && show.stage === 0, show.scene, show.whole, wide, tall, ...show.pieces.map((p) => p.k)].join()
        if (now !== drawn) {
          drawn = now
          if (film.width !== wide || film.height !== tall) Object.assign(film, { width: wide, height: tall })
          draw(show, pictures)
        }
      }
      // What is being placed: the Scene, and the last two pieces of it
      const names = show.step === 'build' ? [['scenes', plan.film.scenes[show.scene].file], ...show.pieces.filter((p) => p.k > 0).slice(-2).map((p) => [plan.film.parts[p.part].lane, plan.film.parts[p.part].label])] : []
      const text = names.join('\n')
      if (text === named) return
      named = text
      chips.replaceChildren(
        ...names.map(([member, label]) => {
          const chip = document.createElement('span')
          chip.append(Object.assign(document.createElement('i'), { textContent: `${member} ` }))
          chip.className = 'dotted'
          chip.style.setProperty('--lane', `var(--crew-${member})`)
          chip.append(Object.assign(document.createElement('b'), { textContent: label })) // a Scene's own words: text, never markup
          return chip
        }),
      )
    },
    /** The box round each piece on its way, over the window and under the cursors. at: the Stage in window px, k: its scale. */
    outline(over: CanvasRenderingContext2D, show: Show, at: { x: number; y: number; w: number; h: number }, k: number, colourOf: Record<string, string>, ring: string) {
      const live = show.step === 'build' ? show.pieces.filter((p) => p.k > 0 && p.fade > 0) : []
      if (!live.length) return
      over.save()
      over.beginPath()
      over.rect(at.x, at.y, at.w, at.h)
      over.clip()
      for (const p of live) {
        const part = plan.film.parts[p.part]
        const box = part.box!
        const [w, h] = [box.w * k * p.grow, box.h * k * p.grow]
        over.save()
        over.translate(at.x + (box.x + box.w / 2 + p.dx) * k, at.y + (box.y + box.h / 2 + p.dy) * k)
        over.rotate(p.tilt)
        over.globalAlpha = p.fade * clamp(p.k * 6)
        const colour = colourOf[part.lane as PartLane]
        for (const [stroke, wide] of [[ring, 3], [colour, 1.4]] as const) {
          over.strokeStyle = stroke
          over.lineWidth = wide
          over.strokeRect(-w / 2, -h / 2, w, h)
        }
        over.fillStyle = 'white'
        over.lineWidth = 1.3
        for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
          over.fillRect((a * w) / 2 - 3, (b * h) / 2 - 3, 6, 6)
          over.strokeRect((a * w) / 2 - 3, (b * h) / 2 - 3, 6, 6)
        }
        over.restore()
      }
      over.restore()
    },
    clear() {
      film.hidden = true
      drawn = named = ''
      film.width = film.height = 0
      chips.replaceChildren()
    },
  }
}
