import { frameNear } from '../../renderer/viewer/project-time'
import type { Moment, Teardown } from '../study/shape'

// What a film that follows a video is made of (#118): its Scenes and their exact times, worked out from the teardown before any AI is
// asked, so no AI does sums with cuts. Pure.

const MOST = 14 // Scenes: each is a page the AI writes, a minute or so
const SHORT = 1 // seconds: a shot under this shares a page with the next ones
export const NEAR = 2 // Frames a cut of the film may be off

/** from, seconds: in the film. cuts: those inside it, in Scene time. join: how it comes in, as project.json has it (ADR 0013). */
export type Planned = { n: number; from: number; frames: number; seconds: number; moments: number[]; cuts: number[]; join?: { kind: 'fade' | 'dip'; length: number } }

const round = (t: number) => Math.round(t * 1e4) / 1e4
/** Never a hair over whole Frames, which would count as one more. */
const lasts = (frames: number, fps: number) => Math.floor((frames / fps) * 1e4) / 1e4

export function planOf(t: Teardown, fps: number): Planned[] {
  // By shot: a moment that goes on has no cut before it.
  const shots: Moment[][] = []
  for (const m of t.moments) (m.transition.how === 'goes on' && shots.length ? shots.at(-1)! : (shots.push([]), shots.at(-1)!)).push(m)
  const from = (group: Moment[]) => group[0].from
  const long = (group: Moment[]) => group.at(-1)!.to - group[0].from
  const groups: Moment[][] = []
  for (const shot of shots) {
    const last = groups.at(-1)
    if (last && long(last) < SHORT) last.push(...shot)
    else groups.push([...shot])
  }
  if (groups.length > 1 && long(groups.at(-1)!) < SHORT / 2) groups.at(-2)!.push(...groups.pop()!)
  while (groups.length > MOST) {
    const pairs = groups.slice(1).map((g, i) => long(g) + long(groups[i]))
    const i = pairs.indexOf(Math.min(...pairs))
    groups.splice(i, 2, [...groups[i], ...groups[i + 1]])
  }
  const frame = (seconds: number) => frameNear(seconds, fps)
  return groups.map((group, i) => {
    const [a, b] = [frame(from(group)), frame(group.at(-1)!.to)]
    const frames = Math.max(1, b - a)
    const inside = t.cuts.map(frame).filter((c) => c > a && c < b)
    const { how, seconds } = group[0].transition
    const kind = how === 'dissolve' ? 'fade' : how === 'fade' ? 'dip' : undefined
    return { n: i + 1, from: round(a / fps), frames, seconds: lasts(frames, fps), moments: group.map((m) => m.n), cuts: inside.map((c) => round((c - a) / fps)), ...(i && kind && seconds > 0 && { join: { kind, length: round(seconds) } }) }
  })
}

/** The teardown as the AI gets it: one short overview, then a file for each Scene with every time counted from its start. */
export function digestOf(t: Teardown, plan: Planned[]) {
  const scenes = plan.map((s) => {
    const own = (at: number) => round(Math.max(0, at - s.from))
    return {
      scene: s.n,
      total: s.seconds,
      ...(s.join && { join: s.join }),
      cuts: s.cuts,
      moments: t.moments.filter((m) => s.moments.includes(m.n)).map(({ n: _n, sound, camera, moves, rests, cuts: _cuts, transition, unsure, ...m }) => ({
        ...m,
        from: own(m.from),
        to: own(m.to),
        begins: transition,
        camera: { ...camera, moves: camera.moves.map((c) => ({ ...c, from: own(c.from), to: own(c.to) })) },
        things: moves.map((x) => ({ ...x, from: own(x.from) })),
        rests: rests.map((r) => ({ from: own(r.from), to: own(r.to) })),
        sound: { hits: sound.hits.map((h) => ({ at: own(h.at), db: h.db })) },
        ...(unsure.length && { unsure }),
      })),
    }
  })
  const film = {
    seconds: t.video.seconds,
    pace: t.pace,
    scenes: plan.map((s) => {
      const all = t.moments.filter((m) => s.moments.includes(m.n))
      return { scene: s.n, from: s.from, total: s.seconds, shot: all.map((m) => m.shot.label).join('; '), camera: all.map((m) => m.camera.label).join('; '), type: all.map((m) => m.type.label).join('; '), colors: [...new Set(all.flatMap((m) => m.colors.map((c) => c.color)))].slice(0, 5) }
    }),
  }
  return { film, scenes }
}

/** Every cut of the plan, in Frames of the film. */
export const cutsOf = (plan: Planned[], fps: number) => plan.flatMap((s, i) => [...(i ? [frameNear(s.from, fps)] : []), ...s.cuts.map((c) => frameNear(s.from + c, fps))])

/** The cuts a film does not have where the video has them. at: seconds. off: Frames, null when none is anywhere near. */
export function cutsOff(plan: Planned[], film: number[], fps: number): { at: number; off: number | null }[] {
  return cutsOf(plan, fps).flatMap((want) => {
    const off = Math.min(...film.map((c) => Math.abs(c - want)))
    return off <= NEAR ? [] : [{ at: round(want / fps), off: off <= fps ? off : null }]
  })
}
