// What is done to a mask after the model made it (ADR 0033): how see-through each pixel is, 0 to 255, one byte each. Plain sums on numbers, so a test can run them.

/** See-through, w pixels wide. */
export type Mask = { a: Uint8Array | Uint8ClampedArray; w: number; h: number }

const FAINT = 26 // a pixel under this is as good as nothing: it joins no two pieces
const FULL = 230 // one from here on is the person
const PIECE = 0.01 // of the largest piece: a hand whose wrist the model lost is 3 to 6%, and stays
const HOLE = 0.002 // of the largest piece: more is a real gap, as between an arm and the body

/** The pieces of the pixels `is` says yes to, each touching the next by a side: which piece a pixel is of (0: none), and for each its pixels and whether it meets the border. */
function pieces({ w, h }: Mask, is: (i: number) => boolean) {
  const of = new Int32Array(w * h)
  const found: { size: number; edge: boolean }[] = [{ size: 0, edge: false }]
  const next = new Int32Array(w * h)
  for (let from = 0; from < of.length; from++) {
    if (of[from] || !is(from)) continue
    const piece = { size: 0, edge: false }
    const id = found.push(piece) - 1
    let end = 1
    next[0] = from
    of[from] = id
    while (end) {
      const i = next[--end]
      const x = i % w
      piece.size++
      if (x === 0 || x === w - 1 || i < w || i >= of.length - w) piece.edge = true
      const add = (j: number) => { if (!of[j] && is(j)) (of[j] = id), (next[end++] = j) }
      if (x > 0) add(i - 1)
      if (x < w - 1) add(i + 1)
      if (i >= w) add(i - w)
      if (i < of.length - w) add(i + w)
    }
  }
  return { of, found }
}

/**
 * Takes loose scraps off a mask and fills small holes in the person, in place. A pixel too faint to be of any piece stays as it is: it is the soft edge of hair.
 * scraps, holes: how much of the picture was changed, as a share of the person.
 */
export function tidy(mask: Mask): { scraps: number; holes: number; person: number } {
  const { a } = mask
  const parts = pieces(mask, (i) => a[i] >= FAINT)
  const person = Math.max(...parts.found.map((p) => p.size))
  if (!person) return { scraps: 0, holes: 0, person: 0 }
  let [scraps, holes] = [0, 0]
  for (let i = 0; i < a.length; i++) if (parts.of[i] && parts.found[parts.of[i]].size < person * PIECE) (scraps += a[i]), (a[i] = 0)
  const gaps = pieces(mask, (i) => a[i] < FULL)
  for (let i = 0; i < a.length; i++) {
    const gap = gaps.found[gaps.of[i]]
    if (gaps.of[i] && !gap.edge && gap.size < person * HOLE) (holes += 255 - a[i]), (a[i] = 255)
  }
  return { scraps: scraps / 255 / person, holes: holes / 255 / person, person: person / a.length }
}

/** What tidy() saw of one Frame. */
export type Seen = ReturnType<typeof tidy>
const LEAST = 0.02 // of the picture: less is no speaker
const LOOSE = 0.5 // of the person: the model caught at this and that
export const isPerson = ({ person, scraps }: Seen) => person >= LEAST && scraps < LOOSE

/** How the edge of the cut-out holds still: near, pixels at the edge where the picture did not change, and how many of them jumped all the same. */
export type Edge = { near: number; jumps: number }
const STILL = 3 // of 255, in the light of a pixel
const JUMP = 26
const AT = 2 // pixels from a soft one: at the edge
/** From one Frame to the next. light, before: how light each pixel of the picture is, at the size of the mask. */
export function jumped(last: Mask, before: Uint8Array, { a, w, h }: Mask, light: Uint8Array): Edge {
  // Noise is no change: each is the mean of nine pixels.
  const [change, soft] = [new Float32Array(a.length), new Float32Array(a.length)]
  for (let i = 0; i < a.length; i++) {
    change[i] = light[i] - before[i]
    if (a[i] > 13 && a[i] < 242) soft[i] = 1
  }
  blur(change, w, h, 1)
  blur(soft, w, h, AT)
  let [near, jumps] = [0, 0]
  for (let i = 0; i < a.length; i++) {
    if (soft[i] < 1e-3 || Math.abs(change[i]) >= STILL) continue
    near++
    if (Math.abs(a[i] - last.a[i]) >= JUMP) jumps++
  }
  return { near, jumps }
}
const ROUGH = 0.3 // measured: calm scenes 5 to 24%, bad ones from 34%
/** The edge jumps so much that anybody sees it. */
export const isRough = ({ near, jumps }: Edge) => near > 0 && jumps / near > ROUGH

const CELL = 4 // pixels a side: the colours around a pixel need no more
/** The mean over a box of 2 * r + 1 cells, in place; the last cell at a border counts for those outside. Down it goes row by row, as the memory lies. */
function blur(v: Float32Array, w: number, h: number, r: number) {
  const n = 2 * r + 1
  const mid = new Float32Array(v.length)
  for (let y = 0; y < h; y++) {
    const from = y * w
    let sum = 0
    for (let i = -r; i <= r; i++) sum += v[from + Math.min(w - 1, Math.max(0, i))]
    for (let x = 0; x < w; x++) {
      mid[from + x] = sum / n
      sum += v[from + (x + r + 1 < w ? x + r + 1 : w - 1)] - v[from + (x > r ? x - r : 0)]
    }
  }
  const sums = new Float64Array(w)
  for (let i = -r; i <= r; i++) for (let x = 0, from = Math.min(h - 1, Math.max(0, i)) * w; x < w; x++) sums[x] += mid[from + x]
  for (let y = 0; y < h; y++) {
    const row = y * w
    const add = (y + r + 1 < h ? y + r + 1 : h - 1) * w
    const gone = (y > r ? y - r : 0) * w
    for (let x = 0; x < w; x++) {
      v[row + x] = sums[x] / n
      sums[x] += mid[add + x] - mid[gone + x]
    }
  }
}

/**
 * Gives a picture its mask, in place: a pixel at the edge is part person and part old background, and only the person's own colour stays, worked out from the
 * colours of both around it ("blur fusion"). px: RGBA, as large as the mask.
 */
export function ownColours(px: Uint8ClampedArray, { a, w, h }: Mask) {
  const [cw, ch] = [Math.ceil(w / CELL), Math.ceil(h / CELL)]
  const n = cw * ch
  const field = () => new Float32Array(n)
  const [cover, count] = [field(), field()]
  const [mine, old, all] = [0, 1, 2].map(() => [field(), field(), field()])
  const [[mr, mg, mb], [or, og, ob]] = [mine, old]
  for (let y = 0, i = 0; y < h; y++) {
    const down = ((y / CELL) | 0) * cw
    for (let x = 0; x < w; x++, i++) {
      const c = down + ((x / CELL) | 0)
      const k = a[i] / 255
      const r = px[i * 4]
      const g = px[i * 4 + 1]
      const b = px[i * 4 + 2]
      count[c]++
      if (k) {
        cover[c] += k
        mr[c] += r * k
        mg[c] += g * k
        mb[c] += b * k
      }
      if (k < 1) {
        or[c] += r * (1 - k)
        og[c] += g * (1 - k)
        ob[c] += b * (1 - k)
      }
    }
  }
  for (let c = 0; c < n; c++) {
    cover[c] /= count[c]
    for (let j = 0; j < 3; j++) (mine[j][c] /= count[c]), (old[j][c] /= count[c]), (all[j][c] = mine[j][c] + old[j][c])
  }
  const least = 1e-3
  /** The colour of each side around a cell, by how much of it is there. */
  const around = (r: number) => {
    const wide = cover.slice()
    blur(wide, cw, ch, r)
    for (let j = 0; j < 3; j++) {
      blur(mine[j], cw, ch, r)
      blur(old[j], cw, ch, r)
      for (let c = 0; c < n; c++) (mine[j][c] = wide[c] > least ? mine[j][c] / wide[c] : 0), (old[j][c] = wide[c] < 1 - least ? old[j][c] / (1 - wide[c]) : 0)
    }
  }
  const short = Math.min(w, h)
  around(Math.max(2, Math.round(short / 144)))
  for (let j = 0; j < 3; j++)
    for (let c = 0; c < n; c++) {
      const [k, f, b] = [cover[c], mine[j][c], old[j][c]]
      mine[j][c] = Math.min(255, Math.max(0, f + k * (all[j][c] - k * f - (1 - k) * b))) * k
      old[j][c] = b * (1 - k)
    }
  around(Math.max(1, Math.round(short / 720)))
  for (let y = 0, i = 0; y < h; y++)
    for (let x = 0; x < w; x++, i++) {
      const o = i * 4
      const v = a[i]
      px[o + 3] = v
      if (v === 255) continue
      if (!v) {
        px[o] = px[o + 1] = px[o + 2] = 0 // nothing of the room stays in the file
        continue
      }
      const [fx, fy] = [Math.max(0, (x + 0.5) / CELL - 0.5), Math.max(0, (y + 0.5) / CELL - 0.5)]
      const [x0, y0] = [fx | 0, fy | 0]
      const [x1, y1] = [Math.min(cw - 1, x0 + 1), Math.min(ch - 1, y0 + 1)]
      const [u, t] = [fx - x0, fy - y0]
      const between = (f: Float32Array) => (f[y0 * cw + x0] * (1 - u) + f[y0 * cw + x1] * u) * (1 - t) + (f[y1 * cw + x0] * (1 - u) + f[y1 * cw + x1] * u) * t
      const k = v / 255
      for (let j = 0; j < 3; j++) {
        const [f, b] = [between(mine[j]), between(old[j])]
        px[o + j] = f + k * (px[o + j] - k * f - (1 - k) * b)
      }
    }
}
