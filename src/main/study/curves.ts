export const CURVES = {
  linear: (x: number) => x,
  'out-2': (x: number) => 1 - (1 - x) ** 2,
  'out-3': (x: number) => 1 - (1 - x) ** 3,
  'out-4': (x: number) => 1 - (1 - x) ** 4,
  'out-5': (x: number) => 1 - (1 - x) ** 5,
  'in-2': (x: number) => x ** 2,
  'in-3': (x: number) => x ** 3,
  'in-out-2': (x: number) => (x < 0.5 ? 2 * x ** 2 : 1 - (2 - 2 * x) ** 2 / 2),
  'in-out-3': (x: number) => (x < 0.5 ? 4 * x ** 3 : 1 - (2 - 2 * x) ** 3 / 2),
  back: (x: number) => 1 + 2.70158 * (x - 1) ** 3 + 1.70158 * (x - 1) ** 2,
}
export type Curve = keyof typeof CURVES
export type Point = { f: number; v: number; weight: number }
/** v = a + b * curve, from Frame start, long Frames. off: how far the points lie from it, 0 to 1. */
export type Fit = { curve: Curve; start: number; long: number; off: number; a: number; b: number }

/**
 * The curve that lies closest to points: where it starts, how long it is, and how far off it stays (0 to 1). An ease-out has
 * stopped to the eye well before its end, so the last Frame that changed is not its length.
 */
export function fit(points: Point[], first: number, last: number): Fit | null {
  const seen = last - first + 1
  // A long move needs no finer steps than a 60th of itself, nor every Frame.
  const step = 0.25 * Math.max(1, seen / 60)
  const skip = Math.ceil(points.length / 90)
  const some = points.filter((_, i) => i % skip === 0 || i === points.length - 1)
  const total = some.reduce((s, p) => s + p.weight, 0)
  let best: Fit | null = null
  const spread = Math.max(...some.map((p) => p.v)) - Math.min(...some.map((p) => p.v))
  const xs = new Float64Array(some.length)
  for (const [curve, ease] of Object.entries(CURVES) as [Curve, (x: number) => number][])
    // A curve that starts fast shows in the next Frame, so it began within one Frame of the first change. (An ease-out
    // begun earlier is the same curve from another place, so the points alone cannot tell.) A slow start shows later.
    for (let start = first - (curve.startsWith('in') ? 16 * step : 4 * step); start < first; start += step)
      for (let long = Math.max(1, seen * 0.8); long <= seen * 2.2 + 2; long += step) {
        // Where it comes from and goes to follow from the points: least squares on v = a + b * ease.
        let [sx, sy, sxx, sxy] = [0, 0, 0, 0]
        for (let i = 0; i < some.length; i++) {
          const p = some[i]
          const x = (xs[i] = ease(Math.min(1, Math.max(0, (p.f - start) / long))))
          sx += p.weight * x
          sy += p.weight * p.v
          sxx += p.weight * x * x
          sxy += p.weight * x * p.v
        }
        const det = total * sxx - sx * sx
        if (det < 1e-9) continue
        const b = (total * sxy - sx * sy) / det
        const a = (sy - b * sx) / total
        let sum = 0
        for (let i = 0; i < some.length; i++) sum += some[i].weight * (a + b * xs[i] - some[i].v) ** 2
        const off = Math.sqrt(sum / total) / (spread || 1)
        if (!best || off < best.off - 1e-6) best = { curve, start, long, off, a, b }
      }
  return best
}
