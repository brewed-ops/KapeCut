// How two pictures become one at a join between two Strips (ADR 0013). KapeCut's Stage, its Export and check-scenes.mjs all
// draw a join with this file, so they show the same pixels. Where a join lies, and which moments it shows, is in strips.mjs.
// No imports here, and every function stands alone but for the ones it names: check-scenes.mjs runs them in a page. Types: src/renderer/viewer/joins.ts.

const ease = (p) => (p < 0.5 ? 2 * p * p : 1 - 2 * (1 - p) * (1 - p)) // a push and a wipe start and stop softly

/**
 * What to draw, in order, for a join that is `p` of the way (over 0, under 1). side: whose picture, 'out' the Strip that ends,
 * 'in' the one that begins. x, y: moved by that much of the width and height. clip: only that part of the Frame. alpha: how
 * much it covers. cover: a colour over it. A Scene that would not show is not in the list, so it need not draw.
 */
export function joinSteps({ kind, color = '#000000', side = 'right' }, p) {
  if (kind === 'fade') return [{ side: 'out' }, { side: 'in', alpha: p }]
  if (kind === 'dip') return [{ side: p < 0.5 ? 'out' : 'in', cover: { color, alpha: 1 - Math.abs(1 - 2 * p) } }]
  const k = ease(p)
  const [dx, dy] = { right: [1, 0], left: [-1, 0], bottom: [0, 1], top: [0, -1] }[side]
  if (kind === 'push') return [{ side: 'out', x: 0 - dx * k, y: 0 - dy * k }, { side: 'in', x: dx * (1 - k), y: dy * (1 - k) }]
  const clip = { x: dx > 0 ? 1 - k : 0, y: dy > 0 ? 1 - k : 0, w: dx ? k : 1, h: dy ? k : 1 }
  return [{ side: 'out' }, { side: 'in', clip }]
}

/** Draws one step of a join onto a 2D canvas `w` x `h`. picture: its Scene's canvas, as large. Edges are on whole pixels, so no line shows between the two. */
export function paintStep(g, w, h, picture, { x = 0, y = 0, clip, alpha = 1, cover }) {
  const px = Math.round
  g.save()
  if (clip) {
    const [left, top] = [px(clip.x * w), px(clip.y * h)]
    g.beginPath()
    g.rect(left, top, px((clip.x + clip.w) * w) - left, px((clip.y + clip.h) * h) - top)
    g.clip()
  }
  g.globalAlpha = alpha
  g.drawImage(picture, px(x * w), px(y * h), w, h)
  if (cover) {
    g.globalAlpha = cover.alpha
    g.fillStyle = cover.color
    g.fillRect(0, 0, w, h)
  }
  g.restore()
}
