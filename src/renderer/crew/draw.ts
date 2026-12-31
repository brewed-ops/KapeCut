import type { Box } from './load'
import { clamp, MARK, MEMBERS, smooth, TAG_H, tagBox, type Crew, type Cursor, type CursorId, type World } from './motion'

/** The colours and font the Crew is drawn in, as the theme has them now (tokens.css). */
export type Look = { colours: readonly string[]; ink: string; font: string; accent: string; bright: string; ring: string; dark: boolean }
/** What some cursors say they do, beside their name (#118). */
export type Words = Partial<Record<CursorId, string>>

const DOT = 5.6
const TAG_PAD = 6.5
const TAG_GAP = 6 // between a name and what it does
const settle = (k: number) => 1 - (1 - clamp(k)) ** 4

/** How wide each member's name tag is in this font. */
export function tagWidths(g: CanvasRenderingContext2D, look: Look) {
  g.font = look.font
  return MEMBERS.map((m) => g.measureText(m).width + 2 * TAG_PAD)
}

const lighter = (font: string) => font.replace(/^\d+/, '500')
/** How wide the tags of those that say something are. */
export function wordWidths(g: CanvasRenderingContext2D, words: Words, tags: World['tags'], member: (id: CursorId) => number, look: Look) {
  g.font = lighter(look.font)
  return Object.fromEntries(Object.entries(words).map(([id, text]) => [id, tags[member(id as CursorId)] + TAG_GAP + g.measureText(text).width])) as Partial<Record<CursorId, number>>
}

/** The dock: each member's seat, a ring, and its dot while someone is home. seats are in this canvas's own px. */
export function drawDock(g: CanvasRenderingContext2D, crew: Crew, seats: World['seats'], look: Look) {
  crew.dock.forEach((d, i) => {
    const seat = seats[i]
    g.strokeStyle = g.fillStyle = look.colours[i]
    g.globalAlpha = 0.3 + 0.4 * d.warm
    g.lineWidth = 1.2
    g.beginPath()
    g.arc(seat.x, seat.y, 5, 0, 7)
    g.stroke()
    if (d.size <= 0.03) return
    const speed = clamp(Math.hypot(d.vx, d.vy) / 900, 0, 0.3)
    const breath = crew.still ? 1 : 1 + 0.055 * Math.sin(crew.time * 1.7 - i * 0.6)
    g.save()
    g.translate(seat.x + d.x, seat.y + d.y)
    g.rotate(Math.atan2(d.vy, d.vx))
    g.scale(1 + speed, 1 - speed * 0.7)
    g.globalAlpha = 0.62 + 0.38 * d.warm
    g.beginPath()
    g.arc(0, 0, DOT * Math.min(1.5, d.size) * breath, 0, 7)
    g.fill()
    g.restore()
  })
  g.globalAlpha = 1
}

/** The cursors out of the dock, with their trails, tags, rings and sparks. */
/** The outline round a Part in the picture, with its corners, in window px. on: the Stage, which it does not leave. */
export function drawFrame(g: CanvasRenderingContext2D, b: Box, on: Box, lift: number, turn: number, member: number, look: Look) {
  if (lift < 0.02) return
  const [w, h] = [Math.max(2, b.r - b.l), Math.max(2, b.b - b.t)]
  g.save()
  g.beginPath()
  g.rect(on.l, on.t, on.r - on.l, on.b - on.t)
  g.clip()
  g.translate((b.l + b.r) / 2, (b.t + b.b) / 2)
  g.rotate(turn)
  g.globalAlpha = lift
  for (const [stroke, wide] of [[look.ring, 3], [look.colours[member], 1.5]] as const) {
    g.strokeStyle = stroke
    g.lineWidth = wide
    g.strokeRect(-w / 2, -h / 2, w, h)
  }
  g.fillStyle = 'white'
  g.lineWidth = 1.3
  for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    g.fillRect((x * w) / 2 - 3, (y * h) / 2 - 3, 6, 6)
    g.strokeRect((x * w) / 2 - 3, (y * h) / 2 - 3, 6, 6)
  }
  g.restore()
}

export function drawCursors(g: CanvasRenderingContext2D, crew: Crew, view: World['view'], tags: World['tags'], look: Look, words: Words = {}) {
  for (const r of crew.rings) {
    const k = settle(r.t / MARK)
    g.globalAlpha = (1 - r.t / MARK) * 0.8
    g.strokeStyle = look.colours[r.member]
    g.lineWidth = 2 * (1 - k) + 0.5
    g.beginPath()
    g.arc(r.x, r.y, 3 + r.r * k, 0, 7)
    g.stroke()
  }
  g.lineCap = 'round'
  g.lineWidth = 1.7
  for (const b of crew.sparks) {
    g.globalAlpha = 1 - b.t / MARK
    g.strokeStyle = look.colours[b.member]
    g.beginPath()
    g.moveTo(b.x, b.y)
    g.lineTo(b.x - b.vx * 0.022, b.y - b.vy * 0.022)
    g.stroke()
  }
  const out = crew.cursors.filter((c) => !c.docked)
  for (const c of out) drawTrail(g, c, crew.rest, look.colours[c.member], look.dark)
  g.font = look.font
  g.textBaseline = 'middle'
  for (const c of out) drawCursor(g, c, crew.rest, view, tags[c.member], look, words[c.id])
  g.globalAlpha = 1
}

/** What a fast cursor leaves behind: a ribbon of light, from full width to a point. */
function drawTrail(g: CanvasRenderingContext2D, c: Cursor, rest: number, colour: string, dark: boolean) {
  const strength = smooth(300, 1500, Math.hypot(c.vx, c.vy))
  ribbon(g, [[c.x + c.vx * rest, c.y + c.vy * rest], ...c.trail], 3.4 + 1.4 * c.dot, colour, strength * c.shown, dark)
}

/** One ribbon of light along a line, its head first. Light adds up on a dark window; on a light one that is white on white, so there it is deep colour round a pale core. */
export function ribbon(g: CanvasRenderingContext2D, line: readonly (readonly [number, number])[], wide: number, colour: string, strength: number, dark: boolean) {
  const [[x, y], [endX, endY]] = [line[0], line[line.length - 1]]
  if (line.length < 6 || strength < 0.02 || Math.hypot(endX - x, endY - y) < 6) return
  const path = (wide: number) => {
    const [left, right]: [number, number][][] = [[], []]
    for (const [i, [px, py]] of line.entries()) {
      const [a, b] = [line[Math.max(0, i - 1)], line[Math.min(line.length - 1, i + 1)]]
      const [dx, dy] = [b[0] - a[0], b[1] - a[1]]
      const r = (wide * (1 - i / (line.length - 1)) ** 1.2) / (Math.hypot(dx, dy) || 1)
      left.push([px - dy * r, py + dx * r])
      right.push([px + dy * r, py - dx * r])
    }
    g.beginPath()
    for (const [px, py] of [...left, ...right.reverse()]) g.lineTo(px, py)
    g.closePath()
  }
  const fill = (colour: string, alpha: number) => {
    const to = g.createLinearGradient(x, y, endX, endY)
    to.addColorStop(0, colour)
    to.addColorStop(1, `${colour}00`) // the tokens are six-digit hex
    g.globalAlpha = Math.min(1, alpha * strength)
    g.fillStyle = to
    g.fill()
  }
  path(dark ? wide : wide * 1.35)
  fill(colour, dark ? 0.85 : 1)
  if (dark) {
    g.globalCompositeOperation = 'lighter'
    path(wide * 2.6)
    fill(colour, 0.16)
    path(wide * 0.6)
    fill(colour, 0.7)
    g.globalCompositeOperation = 'source-over'
  } else {
    path(wide * 3)
    fill(colour, 0.16)
    path(wide * 0.34)
    fill('#ffffff', 0.6)
  }
}

function drawCursor(g: CanvasRenderingContext2D, c: Cursor, rest: number, view: World['view'], width: number, look: Look, words?: string) {
  const colour = look.colours[c.member]
  const open = 1 - c.dot
  if (open > 0.3) {
    const w = Math.max(width, c.wide) * open
    const tag = tagBox(c, w, view, rest)
    g.save()
    g.translate(tag.x, tag.y)
    g.rotate(tag.turn)
    g.globalAlpha = open * 0.3 * c.shown
    g.fillStyle = look.ink
    g.beginPath()
    g.roundRect(tag.left, 1, w, TAG_H + 0.5, 5) // a hair of shadow, so it stands off a tag or clip of its own colour
    g.fill()
    g.globalAlpha = open * c.shown
    g.fillStyle = colour
    g.beginPath()
    g.roundRect(tag.left, 0, w, TAG_H, 5)
    g.fill()
    g.clip()
    g.fillStyle = look.ink
    g.fillText(MEMBERS[c.member], tag.left + TAG_PAD, TAG_H / 2 + 0.5)
    if (words && c.wide > width + 1) {
      g.font = lighter(look.font)
      g.fillText(words, tag.left + width - TAG_PAD + TAG_GAP, TAG_H / 2 + 0.5)
      g.font = look.font
    }
    g.restore()
  }
  // Stretched along the way it flies
  const head = Math.atan2(c.vy, c.vx)
  g.save()
  g.translate(c.x + c.vx * rest, c.y + c.vy * rest)
  g.rotate(head)
  g.scale(1 + c.stretch, 1 - c.stretch * 0.45)
  g.rotate(-head)
  g.fillStyle = colour
  if (c.dot > 0.02) {
    g.globalAlpha = c.dot * c.shown
    g.beginPath()
    g.arc(0, 0, DOT, 0, 7)
    g.fill()
  }
  if (open > 0.02) {
    const size = 0.95 * open * (1 - 0.3 * clamp(c.press, -0.5, 1))
    g.rotate(c.turn)
    g.scale(size, size)
    g.beginPath()
    g.moveTo(0, 0)
    g.lineTo(0, 17)
    g.lineTo(4.6, 13)
    g.lineTo(12, 12.4)
    g.closePath()
    g.globalAlpha = open * c.shown
    g.fill()
    g.globalAlpha *= 0.45 // the member's colour, lighter than its tag
    g.fillStyle = 'white'
    g.fill()
    g.globalAlpha = open * c.shown
    g.strokeStyle = look.ink
    g.lineWidth = 1.4
    g.lineJoin = 'round'
    g.stroke()
  }
  g.restore()
}
