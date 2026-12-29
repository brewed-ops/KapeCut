import { POINTED, valuesAt, type MovingName, type PartEdit, type Point, type PointEase, type Points } from '../viewer/edits'
import { frameCount } from '../viewer/project-time'

// What an edit does to the points of a Part (#106, ADR 0015). Pure: values in, the values that change out. Times are seconds from
// the Part's own start, as edits.json has them.

/** What a point can be for, and the values it then holds. Those that a Part has of one kind get their points together. */
export const POINT_KINDS = { place: ['x', 'y'], size: ['w', 'h', 'size'], turn: ['turn'], opacity: ['opacity'] } as const satisfies Record<string, readonly MovingName[]>
export type PointKind = keyof typeof POINT_KINDS
type Changed = Partial<Record<MovingName, number | Points>>

const SAME = 1e-6 // s: times this near are one, as they are saved to a millionth
const round = (t: number) => Math.round(t * 1e6) / 1e6
const NAMES = Object.keys(POINTED) as MovingName[]
const isPointed = (v: PartEdit[MovingName]): v is Points => typeof v === 'object'
const pointedOf = (values: PartEdit, names: readonly MovingName[] = NAMES) => names.filter((n) => isPointed(values[n]))
const pointsOf = (values: PartEdit, name: MovingName) => (values[name] as Points).points
const givenOf = (values: PartEdit, kind: PointKind) => (POINT_KINDS[kind] as readonly MovingName[]).filter((n) => values[n] !== undefined)

/** Every time some value has a point at, in order, one that several share once. kind: only what that kind holds. */
export function pointTimes(values: PartEdit, kind?: PointKind): number[] {
  const all = pointedOf(values, kind && POINT_KINDS[kind]).flatMap((n) => pointsOf(values, n).map(([t]) => t)).sort((a, b) => a - b)
  return all.filter((t, i) => !i || t - all[i - 1] > SAME)
}
/** The time of the point nearest to s, no further than `near`. */
export const pointNear = (values: PartEdit, s: number, near: number, kind?: PointKind) =>
  pointTimes(values, kind).filter((t) => Math.abs(t - s) <= near + SAME).sort((a, b) => Math.abs(a - s) - Math.abs(b - s))[0]
/** The kinds this Part gives a value of. */
export const kindsOf = (values: PartEdit) => (Object.keys(POINT_KINDS) as PointKind[]).filter((kind) => givenOf(values, kind).length > 0)

/** These points with `value` at t: the one there changes, or a new one is got to as the next one was. */
const withPoint = (points: readonly Point[], t: number, value: number): Points => {
  const at = points.findIndex((p) => Math.abs(p[0] - t) <= SAME)
  if (at >= 0) return { points: points.map((p, i) => (i === at ? ([p[0], value, ...p.slice(2)] as Point) : p)) }
  const next = points.findIndex((p) => p[0] > t)
  const point: Point = [round(t), value, (next > 0 ? points[next][2] ?? 'even' : 'smooth')]
  return { points: next < 0 ? [...points, point] : [...points.slice(0, next), point, ...points.slice(next)] }
}

/**
 * Numbers the user changed while the Part is s seconds in. A kind without points takes them as they are, for all of the Part. One with
 * points keeps them for this moment: the point there, or a new one. A plain value beside one with points gets points at the
 * same times first, so that nothing changes at any other point. near: how far off a point still is the one here.
 */
export function setAt(values: PartEdit, set: Partial<Record<MovingName, number>>, s: number, near: number): Changed {
  const names = NAMES.filter((n) => set[n] !== undefined)
  const touched = (Object.keys(POINT_KINDS) as PointKind[]).filter((kind) => (POINT_KINDS[kind] as readonly MovingName[]).some((n) => names.includes(n)))
  const box: PointKind[] = touched.filter((kind) => kind === 'place' || kind === 'size') // a corner changes both, which only fit together
  const groups = [...(box.length ? [box] : []), ...touched.filter((kind) => !box.includes(kind)).map((kind) => [kind])]
  const changed: Changed = {}
  for (const kinds of groups) {
    const held = kinds.flatMap((kind): readonly MovingName[] => POINT_KINDS[kind])
    const own = pointedOf(values, held)
    const mine = names.filter((n) => held.includes(n))
    if (!own.length) {
      for (const n of mine) changed[n] = set[n]
      continue
    }
    const times = [...new Set(kinds.flatMap((kind) => pointTimes(values, kind)))].sort((a, b) => a - b)
    const t = times.filter((t) => Math.abs(t - s) <= near + SAME).sort((a, b) => Math.abs(a - s) - Math.abs(b - s))[0] ?? s
    const now = valuesAt(values, t)
    for (const n of new Set([...own, ...mine])) {
      const points = isPointed(values[n]) ? pointsOf(values, n) : times.map((t): Point => [t, values[n] as number, 'smooth'])
      changed[n] = withPoint(points, t, set[n] ?? now[n]!)
    }
  }
  return changed
}

/** A point of this kind s seconds in, with the values it has there; undefined when there is one. */
export function pointAdded(values: PartEdit, kind: PointKind, s: number, near: number): Changed | undefined {
  if (pointNear(values, s, near, kind) !== undefined) return
  const now = valuesAt(values, s)
  return Object.fromEntries(givenOf(values, kind).map((n) => [n, withPoint(isPointed(values[n]) ? pointsOf(values, n) : [], s, now[n]!)]))
}

/** Every value with a point at t, with its points as `change` makes them; the last one gone leaves its value for all of the Part. */
const at = (values: PartEdit, t: number, change: (p: Point) => Point | undefined, kind?: PointKind): Changed =>
  Object.fromEntries(
    pointedOf(values, kind && POINT_KINDS[kind]).flatMap((n) => {
      const was = pointsOf(values, n)
      if (!was.some((p) => Math.abs(p[0] - t) <= SAME)) return []
      const points = was.flatMap((p) => (Math.abs(p[0] - t) <= SAME ? [change(p)].filter((q) => q !== undefined) : [p]))
      return [[n, points.length ? { points } : was[0][1]]]
    }),
  )
export const pointRemoved = (values: PartEdit, t: number, kind?: PointKind) => at(values, t, () => undefined, kind)
/** The point at t, with all it holds, at another time. The caller keeps it between its neighbours. */
export const pointMoved = (values: PartEdit, t: number, to: number) => at(values, t, ([, ...rest]) => [round(to), ...rest])
/** How the point at t is got to from the one before. */
export const eased = (values: PartEdit, t: number, ease: PointEase) => at(values, t, ([time, value]) => [time, value, ease])
export const easeAt = (values: PartEdit, t: number) => pointedOf(values).flatMap((n) => pointsOf(values, n).filter((p) => Math.abs(p[0] - t) <= SAME))[0]?.[2] ?? 'even'

/** All points when the Part's start goes `by` seconds later and they stay on their moment. One before the start is kept, for when it is pulled back. */
export const shiftedPoints = (values: PartEdit, by: number): Changed =>
  Object.fromEntries(pointedOf(values).map((n) => [n, { points: pointsOf(values, n).map(([t, ...rest]): Point => [round(t - by), ...rest]) }]))

type Spot = { x: number; y: number }
/** The way the middle of a Part's box goes while it is there, and its points on it; undefined when its place has none. */
export function pathOf(values: PartEdit, fps: number): { line: Spot[]; points: (Spot & { t: number })[] } | undefined {
  if (!pointedOf(values, POINT_KINDS.place).length) return
  const spot = (s: number): Spot => {
    const { x, y, w, h } = valuesAt(values, s)
    return { x: x! + w! / 2, y: y! + h! / 2 }
  }
  const length = values.to! - values.from!
  const steps = Math.min(300, Math.max(1, frameCount(length, fps)))
  const points = pointTimes(values, 'place').filter((t) => t >= -SAME && t <= length + SAME)
  const times = [...Array.from({ length: steps + 1 }, (_, i) => (length * i) / steps), ...points].sort((a, b) => a - b)
  return { line: times.map(spot), points: points.map((t) => ({ t, ...spot(t) })) }
}
