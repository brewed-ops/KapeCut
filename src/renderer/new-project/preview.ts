import type { PlatformId } from '../zone/zone'
import { freeOutline } from '../zone/zone'
import { shapeOf, type Choice } from './choice'

// The little film on the first screen of a new Project (#113), drawn in the shape that is picked. It redraws itself for each
// shape as a Scene would, so nothing is stretched while the frame springs from one to the next.

type Paint = Record<'red' | 'cream' | 'gold' | 'green' | 'ink', string>
const LENGTH = 7.2 // seconds, over and over
const STILL = 1.4 // the moment that stands when nothing should move

const clamp = (v: number) => Math.max(0, Math.min(1, v))
const out = (p: number) => 1 - (1 - clamp(p)) ** 4
/** Goes a little past 1 and settles there. */
const spring = (p: number) => (p <= 0 ? 0 : 1 - Math.exp(-6 * p) * Math.cos(9 * p))

/** The film at `t` seconds, in a box of w x h from 0, 0. */
function drawFilm(g: CanvasRenderingContext2D, w: number, h: number, t: number, c: Paint) {
  const s = Math.min(w, h)
  const tall = h > w
  const fill = (color: string, x: number, y: number, bw: number, bh: number) => ((g.fillStyle = color), g.fillRect(x, y, bw, bh))
  const disc = (color: string, x: number, y: number, r: number) => ((g.fillStyle = color), g.beginPath(), g.arc(x, y, r, 0, 2 * Math.PI), g.fill())
  /** Lines of big type around a middle, each coming in after the one before, at most `room` of the frame wide. */
  const type = (lines: string[], y: number, color: string, since: number, room = 0.86) => {
    const size = Math.min(s * 0.17, (w * room) / (Math.max(...lines.map((l) => l.length)) * 0.78))
    g.font = `${size}px 'Archivo Black', sans-serif`
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillStyle = color
    lines.forEach((line, i) => {
      const k = spring((since - 0.2 - i * 0.2) / 0.8)
      if (k <= 0) return
      g.save()
      g.translate(w / 2, y + i * size * 1.02)
      g.scale(k, k)
      g.fillText(line, 0, 0)
      g.restore()
    })
  }
  const cup = (x: number, y: number, r: number) => {
    g.fillStyle = c.cream
    g.beginPath()
    g.moveTo(x - r, y - r * 0.8)
    g.lineTo(x + r, y - r * 0.8)
    g.lineTo(x + r * 0.72, y + r)
    g.lineTo(x - r * 0.72, y + r)
    g.fill()
    g.strokeStyle = c.cream
    g.lineWidth = r * 0.2
    g.beginPath()
    g.arc(x + r, y, r * 0.45, -1.4, 1.5)
    g.stroke()
    g.fillStyle = c.gold
    g.beginPath()
    g.ellipse(x, y - r * 0.8, r, r * 0.2, 0, 0, 2 * Math.PI)
    g.fill()
  }

  if (t < 2.6) {
    // A slow push in on a cup.
    fill(c.red, 0, 0, w, h)
    const k = 1 + 0.14 * out(t / 2.6)
    g.save()
    g.translate(w / 2, h * 0.7)
    g.scale(k, k)
    fill(c.green, -w, s * 0.18, 2 * w, h)
    cup(-s * 0.04, tall ? 0 : s * 0.06, s * (tall ? 0.27 : 0.2))
    g.restore()
    type(tall ? ['WAIT', 'FOR', 'IT'] : ['WAIT', 'FOR IT'], h * (tall ? 0.2 : 0.15), c.cream, t)
  } else if (t < 4.8) {
    // The pour, from above: it slides in.
    const u = t - 2.6
    fill(c.green, 0, 0, w, h)
    const x = w / 2 + (1 - out(u / 0.7)) * w
    const y = h * (tall ? 0.35 : 0.4)
    const r = s * (tall ? 0.27 : 0.29)
    disc(c.cream, x, y, r)
    disc(c.gold, x, y, r * 0.8)
    fill(c.cream, x - s * 0.03, 0, s * 0.06, y)
    type(['POUR'], h * (tall ? 0.58 : 0.86), c.cream, u, tall ? 0.42 : undefined) // in a tall film all words stay in the zone of every app
  } else {
    // Three bars, then the words.
    const u = t - 4.8
    fill(c.cream, 0, 0, w, h)
    ;[c.red, c.gold, c.green].forEach((color, i) => {
      const k = spring((u - i * 0.14) / 0.8)
      const bar = h * (0.6 - 0.09 * i) * k
      fill(color, (i * w) / 3, h - bar, w / 3 + 1, bar + 1)
    })
    type(tall ? ['COME', 'BY'] : ['COME BY'], h * (tall ? 0.2 : 0.17), c.ink, u)
  }
}

/** Runs the preview on this canvas; what stands under it (`under`) goes up and down with the film's foot. show: the choice it stands for; play: whether it moves, off while its screen is hidden. */
export function wirePreview(canvas: HTMLCanvasElement, under: HTMLElement) {
  const g = canvas.getContext('2d')!
  const still = matchMedia('(prefers-reduced-motion: reduce)')
  const styles = getComputedStyle(document.documentElement)
  const token = (name: string) => styles.getPropertyValue(name).trim()
  let choice: Choice = { platforms: [], shape: 'tall' }
  let playing = false
  let frame = 0
  let last = 0
  let time = 0
  const at = { w: 0, h: 0, vw: 0, vh: 0, zone: 0 } // the frame now, how fast it changes, and how much the zone shows
  let outlined: readonly PlatformId[] = []

  /** As large as fits with 1 px around it. */
  const goal = () => {
    const { size } = shapeOf(choice.shape)
    const k = Math.min((canvas.clientWidth - 2) / size.w, (canvas.clientHeight - 2) / size.h)
    return { w: size.w * k, h: size.h * k }
  }
  const draw = () => {
    const [cw, ch, dpr] = [canvas.clientWidth, canvas.clientHeight, devicePixelRatio]
    if (!cw || !ch) return
    const [pw, ph] = [Math.round(cw * dpr), Math.round(ch * dpr)]
    if (canvas.width !== pw || canvas.height !== ph) Object.assign(canvas, { width: pw, height: ph })
    under.style.transform = `translateY(${Math.round((at.h - ch) / 2)}px)`
    g.setTransform(dpr, 0, 0, dpr, 0, 0)
    g.clearRect(0, 0, cw, ch)
    g.save()
    g.translate((cw - at.w) / 2, (ch - at.h) / 2)
    g.beginPath()
    g.roundRect(0, 0, at.w, at.h, 12)
    g.clip()
    drawFilm(g, at.w, at.h, still.matches ? STILL : time, { red: token('--film-red'), cream: token('--film-cream'), gold: token('--film-gold'), green: token('--film-green'), ink: token('--film-ink') })
    const { size } = shapeOf('tall')
    const points = at.zone > 0.01 ? freeOutline(outlined, size) : []
    if (points.length) {
      const path = new Path2D()
      points.forEach(([x, y], i) => (i ? path.lineTo((x / size.w) * at.w, (y / size.h) * at.h) : path.moveTo((x / size.w) * at.w, (y / size.h) * at.h)))
      path.closePath()
      const shade = new Path2D()
      shade.rect(0, 0, at.w, at.h)
      shade.addPath(path)
      g.globalAlpha = at.zone * 0.6 // lighter than on the Stage: the film is what counts here
      g.fillStyle = token('--zone-shade')
      g.fill(shade, 'evenodd')
      g.globalAlpha = at.zone
      g.setLineDash([6, 5])
      g.lineWidth = 1.5
      g.strokeStyle = token('--zone-edge')
      g.stroke(path)
    }
    g.restore()
  }
  const settle = () => Object.assign(at, goal(), { vw: 0, vh: 0, zone: zoned() ? 1 : 0 })
  const zoned = () => choice.shape === 'tall' && freeOutline(choice.platforms, shapeOf('tall').size).length > 0
  const tick = (now: number) => {
    frame = 0
    if (!playing || still.matches) return
    const dt = Math.min(0.032, (now - last) / 1000)
    last = now
    time = (time + dt) % LENGTH
    const to = goal()
    for (let i = 0; i < 4; i++) {
      const h = dt / 4
      at.vw += ((to.w - at.w) * 170 - at.vw * 21) * h
      at.vh += ((to.h - at.h) * 170 - at.vh * 21) * h
      at.w = Math.max(1, at.w + at.vw * h)
      at.h = Math.max(1, at.h + at.vh * h)
    }
    // The zone waits for the frame to be its shape.
    const near = Math.abs(to.w - at.w) + Math.abs(to.h - at.h) < 6
    at.zone = zoned() ? clamp(at.zone + (near ? dt / 0.25 : 0)) : clamp(at.zone - dt / 0.12)
    draw()
    frame = requestAnimationFrame(tick)
  }
  const go = () => {
    if (still.matches) return settle(), draw()
    if (!frame && playing) (last = performance.now()), (frame = requestAnimationFrame(tick))
  }
  new ResizeObserver(() => playing && (settle(), draw())).observe(canvas)
  still.addEventListener('change', go)
  void document.fonts.load("20px 'Archivo Black'").then(() => playing && draw(), () => {})

  return {
    show(next: Choice) {
      choice = next
      canvas.dataset.shape = next.shape
      if (zoned()) outlined = next.platforms // one that goes fades out as it was
      if (playing) go()
    },
    play(on: boolean) {
      playing = on
      if (on) settle(), draw(), go()
    },
  }
}
