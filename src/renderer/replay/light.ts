import { ribbon, type Look } from '../crew/draw'
import { MEMBERS } from '../crew/motion'
import { back, cardAt, clamp, clipAt, END, farOf, hash, handAt, handsThere, jerk, LAST, markAt, mix, out3, tapOf, unit, type Plan, type Point, type Room, type Shape, type Show } from './replay'

/**
 * What a Replay build draws over the window (ADR 0026): cards, clips in the air, light, ribbons and arrows, all at one Frame of
 * replay.ts. What is the same each Frame (an arrow, a clip) is a small picture made once; only what is fast is drawn more than once.
 */
export type Pic = ImageBitmap | HTMLCanvasElement | HTMLImageElement
export type Faces = {
  /** The picture view v shows; null for none yet. */
  view(v: number): Pic | null
  /** The Frame that fills the window at the burst. */
  first(): Pic | null
  /** One of the film, for the pieces that burst out. */
  any(n: number): Pic | null
  /** A clip's own small picture and colour. */
  thumb(i: number): Pic | null
  colour(i: number): string
}
type G = CanvasRenderingContext2D
type Sprite = { c: HTMLCanvasElement; x: number; y: number; w: number; h: number }

const { sin, PI, min, max, hypot, atan2 } = Math
const TAIL = 15 // points of a ribbon
const TAIL_STEP = 0.55 // Frames between them

export function createLight(plan: Plan) {
  const sharp = min(2, devicePixelRatio || 1)
  const made = new Map<string, Sprite>()
  /** w, h: its size; x, y: where its own nought lies in it. */
  const sprite = (key: string, w: number, h: number, x: number, y: number, draw: (g: G) => void) => {
    const was = made.get(key)
    if (was) return was
    const c = Object.assign(document.createElement('canvas'), { width: Math.ceil(w * sharp), height: Math.ceil(h * sharp) })
    const g = c.getContext('2d')
    if (!g) throw new Error('No 2D canvas for the Crew')
    g.setTransform(sharp, 0, 0, sharp, x * sharp, y * sharp)
    draw(g)
    const one = { c, x, y, w: c.width / sharp, h: c.height / sharp }
    made.set(key, one)
    return one
  }
  const put = (g: G, s: Sprite, x: number, y: number, turn = 0, size = 1) => {
    if (!turn && size === 1) return g.drawImage(s.c, x - s.x, y - s.y, s.w, s.h)
    g.save()
    g.translate(x, y)
    g.rotate(turn)
    g.scale(size, size)
    g.drawImage(s.c, -s.x, -s.y, s.w, s.h)
    g.restore()
  }
  /** Once if it is slow; else as often as it takes to look like one smear, the oldest first and all but gone. far: px it went meanwhile. */
  const smear = (g: G, far: number, shutter: number, most: number, draw: (ago: number) => void) => {
    const n = far < 5 ? 1 : max(3, min(most, Math.ceil(far / 5)))
    const each = n === 1 ? 1 : 1 - 0.05 ** (1 / n)
    for (let i = n - 1; i >= 0; i--) {
      g.globalAlpha = each
      draw((i / n) * shutter)
    }
    g.globalAlpha = 1
  }

  const film = plan.film.size
  const paths: Record<Shape, Path2D> = {
    ring: new Path2D('M1 0A1 1 0 1 1-1 0A1 1 0 1 1 1 0Z'),
    drop: new Path2D('M0-1.12C.2-.62 .74-.2 .74 .32A.74 .74 0 0 1-.74 .32C-.74-.2-.2-.62 0-1.12Z'),
    mark: new Path2D('M-.72-1V1M.78-1L-.18 0L.78 1'),
    frame: new Path2D(),
  }
  const long = max(film.w, film.h)
  paths.frame.roundRect(-film.w / long, -film.h / long, (2 * film.w) / long, (2 * film.h) / long, 0.12)

  /** A line of light. On a light window it cannot add up to more than white: there its colour is what shows, round a pale core. */
  const neon = (g: G, path: Path2D, x: number, y: number, size: number, turn: number, color: string, wide: number, a: number, look: Look) => {
    if (a <= 0.01 || size <= 0) return
    g.save()
    g.translate(x, y)
    g.rotate(turn)
    g.scale(size, size)
    g.lineCap = g.lineJoin = 'round'
    if (look.dark) g.globalCompositeOperation = 'lighter'
    const strokes: [string, number, number][] = look.dark ? [[color, 6.4, 0.05], [color, 4, 0.08], [color, 2.4, 0.16], [color, 1.5, 0.3], [color, 1, 0.7], ['#ffffff', 0.42, 0.75]] : [[color, 5, 0.07], [color, 3, 0.13], [color, 1.8, 0.3], [color, 1, 0.9], ['#ffffff', 0.36, 0.9]]
    for (const [c, w, alpha] of strokes) {
      g.strokeStyle = c
      g.globalAlpha = min(1, alpha * a)
      g.lineWidth = (wide * w) / size
      g.stroke(path)
    }
    g.restore()
  }

  const drawLights = (g: G, room: Room, f: number, look: Look) => {
    const u = unit(room)
    const { view, stage } = room
    for (const [n, l] of plan.lights.entries()) {
      if (f < l.a || f > l.b) continue
      const k = (f - l.a) / (l.b - l.a)
      const on = l.on === 'stage'
      const size = mix(l.from, l.to, out3(k) * 0.6 + k * 0.4) * (on ? min(stage.w, stage.h) * 1.5 : view.w)
      g.save()
      if (on) (g.beginPath(), g.rect(stage.x, stage.y, stage.w, stage.h), g.clip())
      const [x, y] = on ? [stage.x + stage.w / 2, stage.y + stage.h / 2] : [stage.x + stage.w / 2, view.h * 0.46]
      neon(g, paths[l.shape], x, y, size, l.shape === 'ring' ? 0 : (hash(n) - 0.5) * 0.5 * (1 - k), l.color ?? (look.dark ? '#ffcf87' : look.accent), l.wide * u * (1 + k * 0.6), sin(min(1, k * 5) * (PI / 2)) * (1 - jerk((k - 0.55) / 0.45)), look)
      g.restore()
    }
    // A ring on each Scene that lands
    for (const [i, c] of plan.clips.entries()) {
      if (c.lane !== 'scenes') break
      if (!c.flies || f < c.land || f > c.land + 26) continue
      const at = room.clip(i)
      const k = (f - c.land) / 26
      if (at) neon(g, paths.ring, at.x + min(at.w / 2, 90 * u), at.y + at.h / 2, mix(24, 170, out3(k)) * u, 0, look.dark ? '#ffcf87' : look.colours[0], 5 * u * (1 - k * 0.5), 0.8 * (1 - k) ** 1.2, look)
    }
  }

  /** Each card has the colour of the one that brings it. */
  const drawCards = (g: G, room: Room, f: number, show: Show, faces: Faces, look: Look) => {
    if (!show.apart || show.view < 0) return
    const pic = faces.view(show.view)
    const u = unit(room)
    const { of, cards } = plan.views[show.view]
    cards.forEach((_, i) => {
      const ink = look.colours[of[i] === null ? 0 : MEMBERS.indexOf(plan.film.parts[of[i]!].lane)]
      const now = cardAt(plan, room, show.view, i, f)
      if (!now) return
      const was = cardAt(plan, room, show.view, i, f - 0.65)
      smear(g, was ? farOf(now, was) : 0, 0.65, 18, (ago) => {
        const c = ago ? (cardAt(plan, room, show.view, i, f - ago) ?? now) : now
        g.save()
        g.translate(c.x, c.y)
        g.rotate(c.turn)
        g.scale(c.size, c.size)
        if (pic) {
          const [w, h] = 'naturalWidth' in pic ? [pic.naturalWidth, pic.naturalHeight] : [pic.width, pic.height]
          g.drawImage(pic, c.of[0] * w, c.of[1] * h, c.of[2] * w, c.of[3] * h, -c.w / 2, -c.h / 2, c.w, c.h)
        } else {
          g.fillStyle = ink
          g.fillRect(-c.w / 2, -c.h / 2, c.w, c.h)
        }
        const edge = clamp(1.7 - (c.k - 1) / 0.35)
        if (edge > 0 && !ago) {
          g.globalAlpha = edge
          g.lineWidth = 2.5 * u
          g.strokeStyle = ink
          g.strokeRect(-c.w / 2, -c.h / 2, c.w, c.h)
          // it catches the light as it snaps in
          const lit = c.k < 0.7 ? 0 : 0.16 * (1 - clamp((c.k - 0.72) / 0.35))
          if (lit > 0.01) ((g.globalAlpha = lit), (g.fillStyle = 'white'), g.fillRect(-c.w / 2, -c.h / 2, c.w, c.h))
        }
        g.restore()
      })
    })
  }

  /** The clips that are not at rest: their own look on the Timeline, in one small picture each. */
  const drawClips = (g: G, room: Room, f: number, faces: Faces, look: Look) => {
    const u = unit(room)
    for (const [i, c] of plan.clips.entries()) {
      if (!c.flies || f < c.land - 17 || f > c.work.reduce((last, w) => max(last, w.b), c.land) + 40) continue
      const [now, at] = [clipAt(plan, room, i, f), room.clip(i)]
      if (!now || !at || (!now.moves && now.white < 0.02)) continue
      const wide = Math.round(at.w)
      const s = sprite(`clip ${i} ${wide} ${Math.round(at.h)} ${faces.thumb(i) ? 1 : 0} ${now.label === undefined ? 1 : 0}`, wide + 2, at.h + 2, 1, 1, (h) => {
        h.beginPath()
        h.roundRect(0, 0, wide, at.h, 4)
        h.fillStyle = faces.colour(i)
        h.fill()
        h.clip()
        let left = 6
        const thumb = c.lane === 'scenes' && wide > 40 ? faces.thumb(i) : null
        if (thumb) {
          const w = min((at.h - 6) * (film.w / film.h), wide * 0.36)
          const [tw, th] = 'naturalWidth' in thumb ? [thumb.naturalWidth, thumb.naturalHeight] : [thumb.width, thumb.height]
          h.drawImage(thumb, 0, 0, min(tw, (w / (at.h - 6)) * th), th, 3, 3, w, at.h - 6)
          left = w + 11
        }
        if (now.label !== undefined) return // it is typed on it below
        h.fillStyle = look.ink
        h.font = look.font
        h.textBaseline = 'middle'
        if (wide > 24) h.fillText(c.label, left, at.h / 2 + 0.5)
      })
      const was = clipAt(plan, room, i, f - 0.7) ?? now
      smear(g, now.moves ? hypot(now.dx - was.dx, now.dy - was.dy) : 0, 0.7, 14, (ago) => {
        const b = ago ? (clipAt(plan, room, i, f - ago) ?? now) : now
        g.save()
        g.translate(at.x + b.dx + at.w / 2, at.y + b.dy + at.h / 2)
        g.rotate(b.turn)
        g.scale(b.size, b.size)
        const [x, w] = [-at.w / 2 + at.w * b.left, max(3, at.w * (b.part - b.left))]
        if (now.moves) {
          if (!ago && now.up > 0.05) ((g.fillStyle = `rgb(0 0 0 / ${0.28 * now.up})`), g.beginPath(), g.roundRect(x + 2, -at.h / 2 + 7 * now.up * u, w, at.h, 4), g.fill())
          // Longer than it will be, where a correction still has to come: then the colour alone
          if (b.part > 1 || b.left < 0) ((g.fillStyle = faces.colour(i)), g.beginPath(), g.roundRect(x, -at.h / 2, w, at.h, 4), g.fill())
          if (b.part - b.left < 1) (g.beginPath(), g.roundRect(x, -at.h / 2, w, at.h, 4), g.clip())
          g.drawImage(s.c, -at.w / 2 - 1, -at.h / 2 - 1, s.w, s.h)
          if (b.label && w > 24) ((g.fillStyle = look.ink), (g.font = look.font), (g.textBaseline = 'middle'), g.fillText(b.label, x + 6, 0.5))
        }
        if (!ago && now.white > 0.02) {
          g.globalAlpha = now.white * 0.85
          g.fillStyle = 'white'
          g.beginPath()
          g.roundRect(x, -at.h / 2, w, at.h, 4)
          g.fill()
        }
        g.restore()
      })
    }
  }

  /** What an arrow gives a Part on the Stage: its sides, its corners, the lines it stands on, or all round it. */
  const drawMarks = (g: G, room: Room, f: number, look: Look) => {
    const u = unit(room)
    const { stage } = room
    for (const m of plan.marks) {
      const at = markAt(room, film, m, f)
      if (!at || at.a < 0.02) continue
      const [w, h] = [at.w / 2, at.h / 2]
      const { draws, color, says } = m.mark
      const ink = color ?? look.colours[MEMBERS.indexOf(m.who)]
      const line = new Path2D()
      if (draws === 'lines') (line.moveTo(stage.x - at.x, -h), line.lineTo(stage.x + stage.w - at.x, -h), line.moveTo(-w, stage.y - at.y), line.lineTo(-w, stage.y + stage.h - at.y))
      else if (draws === 'wide') for (const x of [-w, w]) (line.moveTo(x, -h), line.lineTo(x, h))
      else if (draws === 'high') for (const y of [-h, h]) (line.moveTo(-w, y), line.lineTo(w, y))
      else if (draws === 'corners') {
        const d = min(12 * u, w, h)
        for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) (line.moveTo(x * w, y * (h - d)), line.lineTo(x * w, y * h), line.lineTo(x * (w - d), y * h))
      } else line.roundRect(-w, -h, 2 * w, 2 * h, 4 * u)
      g.save()
      g.beginPath()
      g.rect(stage.x, stage.y, stage.w, stage.h)
      g.clip()
      g.translate(at.x, at.y)
      g.rotate(at.turn)
      g.globalAlpha = at.a * (draws === 'lines' ? 0.6 : 0.95)
      g.lineCap = 'round'
      g.strokeStyle = look.ink
      g.lineWidth = 3.4 * u
      g.stroke(line)
      g.strokeStyle = ink
      g.lineWidth = (draws === 'lines' ? 1.2 : 2) * u
      g.stroke(line)
      if (says) {
        g.font = look.font
        const wide = g.measureText(says).width + 12
        const [x, y] = [clamp(-wide / 2, stage.x - at.x + 2, stage.x + stage.w - at.x - wide - 2), min(h + 5, stage.y + stage.h - at.y - 19)]
        g.fillStyle = ink
        g.beginPath()
        g.roundRect(x, y, wide, 16, 5)
        g.fill()
        g.fillStyle = look.ink
        g.textBaseline = 'middle'
        g.fillText(says, x + 6, y + 8.5)
      }
      g.restore()
    }
  }

  const arrow = (look: Look, who: number) =>
    sprite(`arrow ${who} ${look.colours[who]}`, 18, 24, 3, 3, (g) => {
      g.beginPath()
      g.moveTo(0, 0)
      g.lineTo(0, 17)
      g.lineTo(4.6, 13)
      g.lineTo(12, 12.4)
      g.closePath()
      g.fillStyle = look.colours[who]
      g.fill()
      g.globalAlpha = 0.45
      g.fillStyle = 'white'
      g.fill()
      g.globalAlpha = 1
      g.strokeStyle = look.ink
      g.lineWidth = 1.4
      g.lineJoin = 'round'
      g.stroke()
    })
  let pen: G | null = null
  const tag = (look: Look, who: number) => {
    pen ??= document.createElement('canvas').getContext('2d')!
    pen.font = look.font
    const w = made.get(`tag ${who} ${look.colours[who]}`)?.w ?? pen.measureText(MEMBERS[who]).width + 15
    return sprite(`tag ${who} ${look.colours[who]}`, w, 20, 1, 1, (g) => {
      g.fillStyle = look.colours[who]
      g.beginPath()
      g.roundRect(0, 0, w - 2, 17, 5)
      g.fill()
      g.fillStyle = look.ink
      g.font = look.font
      g.textBaseline = 'middle'
      g.fillText(MEMBERS[who], 6.5, 9)
    })
  }

  /** waited: Frames since the window was emptied. The first ones come out of the dock then. */
  const drawHands = (g: G, room: Room, f: number, waited: number, look: Look) => {
    const u = unit(room)
    const hands = handsThere(plan, f).map((h) => {
      const at = (ago: number): Point => {
        const p = handAt(plan, room, h, max(f - ago, h.from))
        if (h.from >= 0 || waited > 80) return p
        const k = back(jerk((waited - ago - h.k * 2.2) / 24))
        return { x: mix(room.dock.x, p.x, k), y: mix(room.dock.y, p.y, k) }
      }
      const now = at(0)
      const before = at(1)
      return { h, at, now, before, fast: farOf(now, before) }
    })
    for (const { h, at, now, fast } of hands) {
      if (fast < 6 * u) continue
      const line: [number, number][] = [[now.x, now.y]]
      for (let i = 1; i < TAIL; i++) {
        const p = at(i * TAIL_STEP)
        line.push([p.x, p.y])
      }
      ribbon(g, line, (h.big ? 6 : 4.4) * u, look.colours[h.who], clamp((fast - 6 * u) / (20 * u)), look.dark)
    }
        for (const { h, at, now, before, fast } of hands) {
      const size = (h.big ? 1.7 : 1.28) * u * clamp((h.from < 0 ? waited - h.k * 2.2 : f - h.from) / 5) * clamp((h.until - f) / 5)
      if (size <= 0.02) continue
      const tapped = tapOf(h, f)
      if (tapped !== undefined) {
        const k = tapped / 14
        g.globalAlpha = (1 - k) * 0.9
        g.strokeStyle = look.colours[h.who]
        g.lineWidth = (2.4 * (1 - k) + 0.5) * u
        g.beginPath()
        g.arc(now.x, now.y, mix(4, h.big ? 34 : 22, out3(k)) * u, 0, 7)
        g.stroke()
        g.globalAlpha = 1
      }
      const press = tapped !== undefined && tapped < 5 ? 1 - 0.22 * sin((tapped / 5) * PI) : 1
      const lean = clamp((now.x - before.x) / (60 * u), -0.5, 0.5)
      const drag = clamp(fast / (40 * u)) * 7 * u
      const head = atan2(now.y - before.y, now.x - before.x)
      const [a, t] = [arrow(look, h.who), tag(look, h.who)]
      smear(g, fast * 0.7, 0.7, 12, (ago) => {
        const p: Point = ago ? at(ago) : now
        put(g, a, p.x, p.y, lean, size * press)
        put(g, t, p.x + 12 * size - drag * Math.cos(head), p.y + 16 * size - drag * sin(head), lean * 0.7, size * 0.95)
      })
    }
  }

  /** The film leaves the editor: rays from the middle, and pieces of it that fly past. */
  const drawBurst = (g: G, room: Room, f: number, faces: Faces, look: Look) => {
    const k = (f - END + 2.5) / 22.5 // it is well out in its first Frame
    if (k >= 1) return
    const { w, h } = room.view
    const [x, y, far] = [w / 2, h / 2, hypot(w, h) / 2]
    g.save()
    g.lineCap = 'round'
    g.globalCompositeOperation = 'lighter'
    // The picture itself rushes out for a few Frames
    const first = faces.first()
    const rush = (1 - clamp(k / 0.5)) ** 2
    if (first && rush > 0.02) {
      const s = min(w / film.w, h / film.h)
      g.globalCompositeOperation = 'source-over'
      for (let i = 1; i <= 10; i++) {
        const q = s * (1 + i * 0.05 * (0.4 + rush))
        g.globalAlpha = 0.2 * rush * (1 - i / 12)
        g.drawImage(first, x - (film.w * q) / 2, y - (film.h * q) / 2, film.w * q, film.h * q)
      }
    }
    const inks = [look.accent, '#ffcf87', ...plan.lights.flatMap((l) => l.color ?? []), look.colours[4], look.colours[7], look.colours[0], '#fff3dc']
    g.globalCompositeOperation = 'lighter'
    for (let i = 0; i < 110; i++) {
      const turn = (i / 110) * 2 * PI + (hash(i) - 0.5) * 0.16
      const go = out3(clamp(k * (0.6 + 0.8 * hash(i + 9))))
      const [a, b] = [far * (0.03 + 1.1 * go ** 3), far * (0.1 + 0.2 * hash(i + 60) + 1.5 * go)]
      const [c, s] = [Math.cos(turn), sin(turn)]
      const wide = (i % 5 ? 1 : 2.6) * (0.5 + hash(i + 4)) * unit(room)
      for (const [w, alpha, ink] of [[7, 0.14, inks[i % inks.length]], [2.6, 0.75, inks[i % inks.length]], [0.9, 0.75, '#ffffff']] as const) {
        g.globalAlpha = alpha * (1 - k) ** 1.1
        g.strokeStyle = ink
        g.lineWidth = w * wide
        g.beginPath()
        g.moveTo(x + c * a, y + s * a)
        g.lineTo(x + c * b, y + s * b)
        g.stroke()
      }
    }
    g.globalCompositeOperation = 'source-over'
    // Bits of the Crew's light, slower than the rays
    for (let i = 0; i < 70; i++) {
      const turn = hash(i + 200) * 2 * PI
      const go = far * (0.12 + (0.3 + 0.8 * hash(i + 300)) * out3(clamp(k * 1.1)))
      const [tilt, long] = [turn + (hash(i + 400) - 0.5) * 2 * (0.3 + k), (6 + 12 * hash(i + 500)) * unit(room)]
      const [px, py, c, s] = [x + Math.cos(turn) * go, y + sin(turn) * go, Math.cos(tilt) * long, sin(tilt) * long]
      g.globalAlpha = min(1, (1 - k) * 2.2)
      g.strokeStyle = inks[i % inks.length]
      g.lineWidth = (2 + 3 * hash(i + 600)) * unit(room)
      g.beginPath()
      g.moveTo(px - c, py - s)
      g.lineTo(px + c, py + s)
      g.stroke()
    }
    for (let i = 0; i < 14; i++) {
      const pic = faces.any(i)
      const q = clamp(k * 1.25 - hash(i + 30) * 0.15)
      if (!pic || q <= 0 || q >= 1) continue
      const turn = (i / 14) * 2 * PI + hash(i + 2)
      const go = far * (0.15 + 1.35 * out3(q))
      const size = (60 + 110 * hash(i + 5)) * unit(room) * (0.6 + 1.1 * q)
      const [pw, ph] = film.w > film.h ? [size, (size * film.h) / film.w] : [(size * film.w) / film.h, size]
      g.save()
      g.translate(x + Math.cos(turn) * go, y + sin(turn) * go)
      g.rotate((hash(i + 7) - 0.5) * 4 * q + (hash(i) - 0.5))
      g.globalAlpha = min(1, (1 - q) * 3)
      g.drawImage(pic, -pw / 2, -ph / 2, pw, ph)
      g.restore()
    }
    g.restore()
  }

  return {
    /** Everything over the window at Frame f. key: where the key is, for its rings. */
    paint(g: G, room: Room, f: number, waited: number, show: Show, faces: Faces, look: Look, key: { x: number; y: number; w: number; h: number } | null) {
      if (show.step === 'burst') return drawBurst(g, room, f, faces, look)
      if (show.step === 'play') return
      drawCards(g, room, f, show, faces, look)
      if (key && f > 0 && f < 34) {
        for (let i = 0; i < 4; i++) {
          const q = (f - 2 * i) / 26
          if (q <= 0 || q >= 1) continue
          const d = out3(q) * (26 + 30 * i) * unit(room)
          const ring = new Path2D()
          ring.roundRect(-key.w / 2 - d, -key.h / 2 - d, key.w + 2 * d, key.h + 2 * d, 8 + d * 0.6)
          neon(g, ring, key.x + key.w / 2, key.y + key.h / 2, 1, 0, look.accent, 1.8, 0.9 * (1 - q), look)
        }
      }
      drawMarks(g, room, f, look)
      drawClips(g, room, f, faces, look)
      if (f < LAST + 30) drawLights(g, room, f, look)
      drawHands(g, room, f, waited, look)
    },
    /** A window of another size: the clips are, too. */
    fresh: () => made.clear(),
  }
}
