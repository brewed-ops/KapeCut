import type { CameraMove as Told, CameraWord, Facts, Hit, Thing } from './shape'
import type { CameraMove, Measured, Move } from './measure'

// Takes what was measured of a video apart into moments: what the Agent describes one by one, and what the user sees as rows (#117).

/** The most there are: each costs the user's plan about the same, however long the video is. */
export const MOST = 120
const LONG = 6 // seconds a moment lasts at most, in a video of up to 6 minutes
const THINGS = 10 // of one moment, the largest: an Agent names each
const HAIR = 0.01 // of the picture: a thing that moves by less is not named, nobody sees it

const round = (n: number, d = 1000) => Math.round(n * d) / d
const CURVE = (curve: string | null) => (curve === 'none' ? null : curve)

const WAY: Record<string, CameraWord> = { 'zoom in': 'push in', 'zoom out': 'pull back', 'pan left': 'pan left', 'pan right': 'pan right', 'tilt up': 'tilt up', 'tilt down': 'tilt down' }
function cameraMove({ kind, way, start, long, size, curve }: CameraMove, fps: number): Told {
  const part = round(size * 100, 10)
  const said = {
    zoom: size >= 1 ? `${round(size, 100)} times closer` : `${round(1 / size, 100)} times further away`,
    pan: `${part}% of the picture's width`,
    tilt: `${part}% of the picture's height`,
    turn: `${round(size, 10)} degrees ${way}`,
  }[kind]
  const small = kind === 'zoom' ? Math.max(size, 1 / size) < 1.03 : kind === 'turn' ? size < 1.5 : size < 0.03
  return { way: WAY[`${kind} ${way}`] ?? 'turn', from: round(Math.max(0, start / fps)), to: round((start + long) / fps), size: said, small, curve }
}

function thing(m: Move, id: number, { width, height, fps }: Measured): Thing {
  const by = Object.fromEntries(Object.entries(m.by).map(([key, v]) => [key, round(v / (key === 'x' || key === 'w' ? width : height))]))
  const atOnce = m.how === 'at once'
  return { id, way: m.way, how: m.how, from: round((atOnce ? m.first : Math.max(0, m.start)) / fps), seconds: atOnce ? 0 : round(m.long / fps), curve: CURVE(m.curve), box: [m.box.x / width, m.box.y / height, m.box.w / width, m.box.h / height].map((v) => round(v)), by }
}

const seen = ({ way, by }: Move, { width, height }: Measured) => {
  const far = Object.entries(by).map(([key, v]) => Math.abs(v) / (key === 'x' || key === 'w' ? width : height))
  return way !== 'moves' || !far.length || Math.max(...far) >= HAIR
}

/** The Frames where a moment begins: every cut, and in a long shot where the most begins to move. */
function startsOf({ scenes, moves, frames, fps }: Measured) {
  const most = Math.round(Math.max(LONG, frames / fps / (MOST / 2)) * fps)
  const starts: number[] = []
  for (const { from, to } of scenes) {
    starts.push(from)
    for (let at = from; to - at > most; ) {
      // Not so near to either end that a sliver is left.
      const [low, high] = [at + Math.round(most / 4), Math.min(at + most, to - Math.round(most / 5))]
      const near = moves.filter((m) => m.first >= low && m.first <= high)
      const score = (f: number) => near.reduce((sum, m) => sum + (m.first >= f && m.first - f < 0.25 * fps ? Math.sqrt(m.box.w * m.box.h) * (m.way === 'moves' ? 0.5 : 1) : 0), 0)
      const best = near.map((m) => ({ f: m.first, s: score(m.first) })).sort((a, b) => b.s - a.s || a.f - b.f)[0]
      at = best?.f ?? Math.min(high, at + Math.ceil((to - at) / Math.ceil((to - at) / most)))
      starts.push(at)
    }
  }
  // Too many: the shortest goes together with the shorter one beside it. Its cut is still named.
  while (starts.length > MOST) {
    const long = (i: number) => (i < 0 || i >= starts.length ? Infinity : (starts[i + 1] ?? frames) - starts[i])
    let least = 0
    for (let i = 1; i < starts.length; i++) if (long(i) < long(least)) least = i
    starts.splice(long(least - 1) < long(least + 1) ? least : least + 1, 1)
  }
  return starts
}

const JOINS = { hard: 'cut', jump: 'jump cut', dissolve: 'dissolve', fade: 'fade', flash: 'flash' } as const

export function factsOf(m: Measured): Facts[] {
  const { fps, frames } = m
  const time = (f: number) => round(f / fps)
  const starts = startsOf(m)
  return starts.map((from, i) => {
    const to = starts[i + 1] ?? frames
    const inside = (f: number) => f >= from && f < to
    const cut = m.cuts.find((c) => c.frame === from)
    const scenes = m.scenes.filter((s) => s.from < to && s.to > from)
    const overlap = (a: number, b: number) => Math.min(b, to) - Math.max(a, from)
    const moves = scenes.flatMap((s) => s.camera.moves).filter((c) => overlap(c.start, c.start + c.long) > Math.min(0.2 * fps, c.long / 2))
    const doubt = scenes.some((s) => s.camera.state === 'unsure') || scenes.flatMap((s) => s.camera.doubts).reduce((sum, d) => sum + Math.max(0, overlap(d.from, d.to)), 0) > (to - from) / 2
    const shake = scenes.find((s) => s.camera.shake)?.camera.shake
    const things = m.moves.filter((t) => inside(t.first) && seen(t, m)).sort((a, b) => b.box.w * b.box.h - a.box.w * a.box.h).slice(0, THINGS).sort((a, b) => a.first - b.first)
    const hits: Hit[] = m.sounds.filter((s) => inside(Math.min(s.frame, frames - 1))).map((s) => ({ at: round(s.time), db: s.db }))
    return {
      n: i + 1,
      from: time(from),
      to: time(to),
      begins: !i ? (m.opens ? { how: 'fade in', seconds: time(m.opens.to - m.opens.from) } : { how: 'start', seconds: 0 }) : cut ? { how: JOINS[cut.how], seconds: time(cut.to - cut.from) } : { how: 'goes on', seconds: 0 },
      cuts: m.cuts.filter((c) => c.frame > from && c.frame < to).map((c) => time(c.frame)),
      camera: { state: doubt ? 'unsure' : moves.length ? 'moves' : 'still', moves: moves.map((c) => cameraMove(c, fps)), shake: shake ? `${round(shake.size * 100, 10)}% of the picture, ${shake.perSecond} times a second` : null },
      things: things.map((t, at) => thing(t, at + 1, m)),
      rests: scenes.flatMap((s) => s.rests).map((r) => ({ from: Math.max(r.from, from), to: Math.min(r.to, to) })).filter((r) => r.to - r.from >= 0.2 * fps).map((r) => ({ from: time(r.from), to: time(r.to) })),
      colors: scenes.at(-1)!.colors,
      hits: m.sound ? hits : null,
    }
  })
}
