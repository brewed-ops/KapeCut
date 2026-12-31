// The cast: a jointed figure that acts. A person is a Part with `wear` (who it is) and `acts` (what it does and when):
//
//   { id: 'kid', lane: 'layout', label: 'the kid', from: 0, ...at(-0.8), color: '#ff5436', wear: { top: 'scarf' },
//     acts: [['walk', 0, 1.4, { to: 0.2 }], ['wave', 1.6, 2.8], ['happy', 1.6, 4]] }
//
// Times of an act are seconds from the Part's own `from`. A thing is a Part with `thing`, the name of a prop (places.js).
// motion.people(g, t, parts) draws them all, things in the hands that hold them.
//
// How it works: the leg acts (walk, run, jump, sit, trip, climb, push) follow each other and say where the feet stand; a foot that
// stands does not move. The rest lies over them: body angles are added, arms are blended as angles, so a limb never changes its
// length, and a hand that touches something is solved to be exactly there.
;(() => {
  const { clamp, mix, smooth, out, into, noise, spring, ring, hash, lit, blend, stroke, shape, oval, dots, put, spot, INK, PAPER } = motion
  const { sin, cos, PI, abs, sign, hypot, max, min, sqrt, atan2, acos } = Math
  // Parts of the body, in the figure's own height.
  const THIGH = 0.195, SHIN = 0.195, ANKLE = 0.028, FOOT = 0.078, SPINE = 0.225, HEAD = 0.152, UPPER = 0.172, FORE = 0.172
  const LEG = THIGH + SHIN
  const REACH = UPPER + FORE
  const STAND = ANKLE + LEG * 0.972
  const STEP = 0.075 // a foot stands this far from the middle
  // The look of a figure: another look changes these, and the tables FEEL, HAIR and HAT.
  const LOOK = { limb: 0.033, edge: 0.021, head: 0.0265, hand: 0.0255, dim: 0.24, skin: PAPER }

  // ---- feelings: posture first, then very few marks in the face ----
  // e: eyes open, w c o: the mouth's width, curve and opening, b bt: brows seen and tilted (over 0: worried)
  const CALM = { lean: 0, bend: 0.05, nod: 0, hip: 0, e: 1, w: 0.042, c: 0.35, o: 0, b: 0, bt: 0, arms: 0 }
  const FEEL = {
    flat: { c: 0, w: 0.036, e: 0.95 },
    happy: { bend: -0.05, nod: -0.06, e: 1.05, w: 0.07, c: 1.15, o: 0 },
    sad: { lean: 0.06, bend: 0.5, nod: 0.34, hip: -0.012, e: 0.72, w: 0.045, c: -0.9, b: 1, bt: 0.55 },
    scared: { lean: -0.16, bend: 0.16, hip: -0.035, e: 1.45, w: 0.04, c: -0.5, o: 0.5, b: 1, bt: 0.5, arms: 0.7 },
    cross: { lean: 0.1, bend: 0.06, nod: 0.08, e: 0.8, w: 0.05, c: -0.7, b: 1, bt: -0.6 },
    tired: { lean: 0.05, bend: 0.55, nod: 0.3, hip: -0.02, e: 0.35, w: 0.035, c: -0.25 },
    proud: { lean: -0.05, bend: -0.2, nod: -0.14, e: 0.5, w: 0.06, c: 0.9, b: 0.6, bt: 0.1 },
    surprised: { lean: -0.13, bend: -0.04, nod: -0.1, e: 1.5, w: 0.032, c: 0, o: 1.1, b: 1, bt: 0.15 },
  }

  // ---- small sums ----
  const wrap = (a) => (a < -2.2 ? a + 2 * PI : a)
  /** Shoulder to hand: the two angles that put the hand at (fx, fy) from the shoulder, fx forward. Too far away: stretched towards it. */
  const reach = (fx, fy, m, flip = 1) => {
    const [a, b] = [UPPER * m, FORE * m]
    const d = clamp(hypot(fx, fy), abs(a - b) + 0.03 * m, (a + b) * 0.998)
    const f = acos(clamp((d * d - a * a - b * b) / (2 * a * b), -1, 1)) * flip
    return [wrap(atan2(fx, -fy)) - atan2(b * sin(f), a + b * cos(f)), f]
  }
  const mixArm = (a, b, k) => [mix(a[0], b[0], k), mix(a[1], b[1], k)]
  /** In with a small dip the other way first, a little too far, and soft out again. */
  const envelope = (s, long, wind = 0.1) => {
    if (s <= 0 || s >= long) return 0
    const k = s < wind ? -0.09 * sin((PI * s) / wind) : spring(s - wind, 210, 21)
    return k * smooth((long - s) / 0.3)
  }
  const plain = (s, long, fade = 0.28) => smooth(s / fade) * smooth((long - s) / fade)

  // ---- leg acts: each gives { from, to, end, pose(t) } from the state the last one left ----
  // state: x, y (the floor), feet: [far, near] ankles, dir, how: 'stand' | 'ladder' | 'lying'
  const flat = (x, y = 0, p = 0) => ({ x, y, p, down: true })
  const HANG = [[-0.08, 0.14], [0.12, 0.24]] // arms at rest

  const standing = (S, m) => (t) => {
    const s = t - S.at
    const breath = sin((t * 2 * PI) / 3.1 + S.seed)
    const mid = (S.feet[0].x + S.feet[1].x) / 2
    const kick = (S.kick ?? 0) * ring(s, 13, 5)
    return {
      x: mid + 0.008 * m * sin(t * 1.13 + S.seed) + kick * 0.05, y: S.y, hip: STAND - 0.008 - 0.004 * breath - abs(kick) * 0.03,
      lean: kick * 0.5, bend: 0.018 * breath, nod: 0.012 * sin(t * 0.9 + S.seed), feet: S.feet,
      arms: [[HANG[0][0] + 0.02 * breath - kick * 1.3, HANG[0][1]], [HANG[1][0] + 0.02 * breath - kick * 1.6, HANG[1][1] + 0.03 * breath]],
    }
  }

  /** Where the body is at second s of a way of `far` in `long`: it gains speed for `a`, keeps it, loses it for `b`. */
  const way = (far, long, a, b) => {
    const v = far / (long - a / 2 - b / 2)
    const x = (s) => (s <= 0 ? 0 : s < a ? (v * s * s) / (2 * a) : s < long - b ? v * (s - a / 2) : s < long ? far - (v * (long - s) ** 2) / (2 * b) : far)
    const when = (d) => {
      let [lo, hi] = [0, long]
      for (let i = 0; i < 24; i++) x((lo + hi) / 2) < d ? (lo = (lo + hi) / 2) : (hi = (lo + hi) / 2)
      return hi
    }
    return { x, v, when }
  }
  const GAIT = {
    walk: { long: 0.36, ahead: 0.5, over: 0.16, lift: 0.045, hip: 0.396, bob: 0.011, lean: 0.06, swing: 0.5, fold: 0.22 },
    run: { long: 0.66, ahead: 0.3, over: -0.3, lift: 0.17, hip: 0.372, bob: 0.03, lean: 0.3, swing: 1.05, fold: 1.5 },
    push: { long: 0.27, ahead: 0.2, over: 0.2, lift: 0.04, hip: 0.35, bob: 0.008, lean: 0.62, swing: 0, fold: 0.3 },
  }
  /** A way on foot: the places the feet will stand on are laid out first, the body goes over them. */
  const travel = (S, act, m, kind, open) => {
    const { from, to } = act
    const G = GAIT[kind]
    const long = to - from
    const go = sign(act.x - S.x) || S.dir
    const far = abs(act.x - S.x)
    const wind = kind === 'run' && long > 0.8 && !act.rolling ? 0.22 : 0
    const T = long - wind
    const W = way(far, T, min(T * 0.35, kind === 'run' ? 0.35 : 0.3), open ? 0.0001 : min(T * 0.35, kind === 'run' ? 0.42 : 0.32))
    const rear = (S.feet[0].x - S.feet[1].x) * go < 0 ? 0 : 1
    const steps = max(1, Math.round(far / (G.long * m)))
    const long1 = far / steps
    // plants of each foot: [{ x, land, lift }], times from the start of the act
    const plants = [[], []]
    const order = [{ foot: rear, x: S.feet[rear].x, land: -9 }, { foot: 1 - rear, x: S.feet[1 - rear].x, land: 0 }]
    for (let i = 1; i <= steps; i++) {
      const x = S.feet[1 - rear].x + go * long1 * i
      order.push({ foot: i % 2 ? rear : 1 - rear, x, land: W.when(clamp((x - S.x) * go - G.ahead * long1, 0, far)) })
    }
    if (!open) order.push({ foot: (steps + 1) % 2 ? rear : 1 - rear, x: S.feet[rear].x + go * far, land: T })
    for (let i = 2; i < order.length; i++) order[i].land = max(order[i].land, order[i - 1].land + min(0.1, T / order.length))
    if (!open) {
      // the last foot needs its time too: the steps before it are drawn together
      const last = order.at(-2).land
      const free = T - min(kind === 'run' ? 0.2 : 0.3, T * 0.42)
      if (last > free) for (const p of order) if (p.land > 0) p.land *= free / last
      order.at(-1).land = T
    } else for (let i = 1; i < 3; i++) order.push({ foot: 1 - order.at(-1).foot, x: order.at(-1).x + go * long1, land: order.at(-1).land + long1 / W.v }) // it runs on, into what comes next
    order.forEach((p, i) => {
      const [one, two] = [order[i + 1], order[i + 2]]
      p.lift = two ? max(p.land > 0 ? p.land + 0.02 : 0.01, one.land + G.over * (two.land - one.land)) : 99
      // never so long on the ground that the body would have to sink to reach it
      const reach = (p.x - S.x) * go + 0.27 * m
      if (two && reach < far) p.lift = clamp(W.when(reach), max(p.land, 0) + 0.02, p.lift)
      p.next = two
      plants[p.foot].push(p)
    })
    const footAt = (i, s) => {
      const p = plants[i].findLast((q) => q.land <= s) ?? plants[i][0]
      if (s < p.lift) {
        // on the ground: flat after the heel, then the heel comes up
        const tip = p.next ? smooth((s - mix(max(0, p.land), p.lift, 0.55)) / max(0.01, (p.lift - max(0, p.land)) * 0.45)) * (kind === 'run' ? 0.85 : 0.6) : 0
        const heel = p.land > 0 && kind !== 'push' ? -0.28 * (1 - smooth((s - p.land) / 0.07)) : 0
        return { ...flat(p.x, S.y, tip + heel) }
      }
      const q = clamp((s - p.lift) / max(0.01, p.next.land - p.lift))
      const over = q - (sin(2 * PI * q) / (2 * PI)) * 0.9
      const tall = kind === 'run' ? sin(PI * q ** 0.8) ** 1.25 : sin(PI * q) ** 1.3 * (1 - 0.35 * q)
      return { x: mix(p.x, p.next.x, over), y: S.y + G.lift * m * tall * clamp(long1 / (G.long * m), 0.35, 1), p: mix(kind === 'run' ? 0.85 : 0.6, -0.28, smooth(q * 1.15)) + (kind === 'run' ? 0.5 * sin(PI * min(1, q * 1.6)) : 0), down: false, hold: max(smooth((q - 0.45) / 0.55), 1 - smooth(q / 0.35)) }
    }
    const pose = (t) => {
      const s = t - from - wind
      const feet = [footAt(0, s), footAt(1, s)]
      const d = 0.05
      const speed = clamp((W.x(s + d) - W.x(s - d)) / (2 * d) / (W.v || 1))
      const gain = (W.x(s + 2 * d) - 2 * W.x(s) + W.x(s - 2 * d)) / (4 * d * d) / m
      const i = max(0, order.findLastIndex((p) => p.land <= s))
      const [a, b] = [order[i].land < -1 ? 0 : order[i].land, order[i + 1]?.land ?? T]
      const phase = clamp((s - a) / max(0.05, b - a))
      const bell = wind && s < 0 ? sin((PI * (s + wind)) / wind) : 0
      const x = S.x + go * (W.x(s) - 0.045 * m * bell)
      const bob = kind === 'run' ? cos(2 * PI * (phase - 0.86)) : -cos(2 * PI * (phase - 0.12))
      const arms = [0, 1].map((n) => {
        const k = clamp(((feet[n].x - x) * go) / (long1 * 0.5 + 0.03), -1.2, 1.2) * speed
        const swing = -G.swing * k * clamp(long1 / (G.long * m), 0.5, 1)
        return [swing + (kind === 'run' ? 0.05 : 0.06) - bell * 0.5, HANG[n][1] + (G.fold - 0.2) * speed + 0.35 * max(0, swing) + bell * 0.8]
      })
      return { x, y: S.y, hip: mix(STAND - 0.01, G.hip, speed) + G.bob * bob * speed - bell * 0.055, lean: G.lean * speed + clamp(gain * (kind === 'run' ? 0.06 : 0.035), -0.42, 0.3) * (kind === 'push' ? 0 : 1) - bell * 0.16, bend: 0.03 + bell * 0.2, nod: -0.4 * G.lean * speed, feet, arms, speed }
    }
    const last = pose(to)
    return { from, to, pose, end: { ...S, x: S.x + go * far, dir: go, feet: open ? last.feet : last.feet.map((f) => flat(f.x, S.y)), kick: kind === 'run' ? -0.55 : kind === 'walk' ? -0.12 : 0, v: open ? W.v * go : 0 }, order }
  }

  const LEGS = {
    walk: (S, a, m, next) => travel(S, a, m, 'walk', next?.name === 'trip'),
    run: (S, a, m, next) => travel(S, a, m, 'run', next?.name === 'trip' || next?.rolling),
    push: (S, a, m) => {
      const w = travel(S, a, m, 'push')
      return { ...w, pose: (t) => ({ ...w.pose(t), grip: plain(t - a.from, a.to - a.from, 0.2) }) }
    },
    /** Both feet leave the ground and come down on `x`, `y`; high: how far the way bows up. */
    jump: (S, a, m) => {
      const long = a.to - a.from
      const [low, soft] = [min(0.34, long * 0.32), min(0.42, long * 0.34)]
      const air = long - low - soft
      const high = a.high * m
      const go = sign(a.x - S.x)
      const ends = S.feet.map((f) => f.x + a.x - S.x)
      const pose = (t) => {
        const s = t - a.from
        const q = clamp((s - low) / air)
        const x = mix(S.x, a.x, q)
        const y = mix(S.y, a.y, q) + 4 * high * q * (1 - q)
        const land = s - low - air
        const crouch = s < low ? smooth(s / (low * 0.7)) * (1 - into((s - low * 0.7) / (low * 0.3))) : 0
        const give = land > 0 ? (1 - spring(land + 0.02, 150, 17)) * smooth(land / 0.05) : 0
        const fly = s > low && land < 0
        const tuck = fly ? sin(PI * q) : 0
        const feet = [0, 1].map((n) => ({ ...flat(mix(S.feet[n].x, ends[n], q) + (fly ? (n ? -1 : 0.6) * tuck * 0.05 * m * (go || 1) : 0), y + tuck * (0.05 + 0.035 * n) * m, fly ? mix(1, -0.1, smooth(q * 1.4)) : s < low ? 0.9 * into((s - low * 0.72) / (low * 0.28)) : 0), down: !fly }))
        const up = land > 0 ? 1 - smooth(land / 0.36) : smooth((s - low * 0.62) / (low * 0.38 + 0.14))
        return {
          x: x - crouch * go * 0.02, y, hip: STAND - 0.012 - crouch * 0.15 - give * 0.13 + (fly ? 0.01 : 0), lean: crouch * 0.62 + give * 0.5 + (fly ? go * go * 0.12 * (1 - q) : 0), bend: 0.05 + crouch * 0.25 + give * 0.25, nod: -crouch * 0.35 - give * 0.2, feet, sq: fly ? 0.06 * (1 - 2 * q) : -give * 0.1,
          arms: [0, 1].map((n) => mixArm(mixArm(HANG[n], [-1.05, 0.25], smooth(s / (low * 0.7))), [2.2 - 0.9 * q - n * 0.25, 0.45], up)),
        }
      }
      return { from: a.from, to: a.to, pose, end: { ...S, x: a.x, y: a.y, feet: ends.map((x) => flat(x, a.y)), kick: 0 } }
    },
    /** Down on a seat `seat` high, behind the feet; up again at the end, unless the Part ends first. */
    sit: (S, a, m) => {
      const legs = LEG * m
      const back = a.seat < 0.16 ? 0.27 : 0.185
      const pose = (t) => {
        const [s, left] = [t - a.from, a.to - t]
        const k = min(spring(s - 0.04, 90, 17), smooth(left / 0.5) + (left > 0.5 ? 9 : 0))
        const bow = max(sin(PI * clamp(s / 0.5)), sin(PI * clamp(left / 0.55)))
        const breath = sin((t * 2 * PI) / 3.1)
        return {
          x: S.x - S.dir * back * m * k, y: S.y, hip: mix(STAND - 0.01, (a.seat + 0.035 * m) / m, k), lean: 0.62 * bow - 0.04 * k, bend: 0.1 * k + bow * 0.2 + 0.02 * breath, nod: -0.3 * bow, seated: clamp(k),
          feet: S.feet.map((f, n) => ({ ...f, p: 0 })), arms: [[mix(HANG[0][0], 0.42, k) + bow * 0.3, mix(0.2, 0.75, k)], [mix(HANG[1][0], 0.36, k) + bow * 0.3, mix(0.24, 0.85, k)]], legs,
        }
      }
      return { from: a.from, to: a.to, pose, end: { ...S, kick: 0.05 } }
    },
    /** A foot catches, the arms go round, flat on the ground; up again in the last 1.1 s, unless `stay`. */
    trip: (S, a, m) => {
      const long = a.to - a.from
      const go = S.dir
      const x1 = S.x + go * 0.62 * m
      const up = a.stay ? 99 : long - 1.1
      const start = S.feet.map((f) => ({ ...f }))
      const caught = start[0].down === false ? 1 : 0 // the foot on the ground is the one that catches
      const K = (list, s) => {
        let i = 0
        while (i < list.length - 2 && s >= list[i + 1][0]) i++
        const [[t0, v0], [t1, v1, e = smooth]] = [list[i], list[i + 1]]
        return mix(v0, v1, e(clamp((s - t0) / (t1 - t0))))
      }
      const same = (k) => clamp(k)
      const pose = (t) => {
        const s = t - a.from
        const hop = s > 0.5 && s < 0.74 ? sin((PI * (s - 0.5)) / 0.24) : 0
        const r = s - up // getting up
        const x = K([[0, S.x], [0.5, S.x + go * 0.5 * m, same], [0.86, x1, out], [up, x1], [up + 0.45, x1 + go * 0.04 * m], [up + 1.05, x1]], s)
        const hip = K([[0, 0.37], [0.2, 0.39], [0.5, 0.075, into], [0.6, 0.07], [up, 0.07], [up + 0.4, 0.24], [up + 0.62, 0.25], [up + 1.05, STAND - 0.01]], s) + hop * 0.06
        const lean = K([[0, 0.3], [0.2, 0.85], [0.5, 1.56, same], [0.62, 1.5], [up, 1.56], [up + 0.4, 1.12], [up + 0.62, 0.85], [up + 1.05, 0]], s)
        const nod = K([[0, 0], [0.3, -0.5], [0.52, -0.05], [0.66, 0.18], [0.9, 0.12], [up, 0.12], [up + 0.4, 0.1], [up + 1.05, 0]], s)
        // the feet: one stays caught, then both fly up behind, fall, and are drawn under the body
        const feet = start.map((f, n) => {
          const behind = x1 - go * (0.36 + 0.03 * n) * m
          const drag = K([[0, f.x], [n === caught ? 0.24 : 0.1, f.x, same], [0.66, behind, same], [0.8, behind]], s)
          const fly = s > 0.3 && s < 1.02 ? sin((PI * (s - 0.3)) / 0.72) * (0.24 + 0.07 * n) * m : 0
          const y = K([[0, f.y], [0.2, S.y + (n === caught ? 0 : 0.1 * m)], [0.45, S.y, into], [0.6, S.y]], s) + fly
          const home = x1 + (n ? -go : go) * STEP * m
          const k = clamp((r - (n ? 0.02 : 0.26)) / 0.32)
          return { x: mix(drag, home, smooth(k)), y: y + sin(PI * k) * 0.06 * m, p: K([[0, f.p], [0.3, 0.9], [0.8, 1.35], [up, 1.35], [up + 0.3 + (n ? 0 : 0.24), 0.2], [up + 0.75, 0]], s), down: s < 0.2 && n === caught }
        })
        const swirl = [0, 1].map((n) => [1.9 + (n ? 0.7 : -0.5) * sin(s * 21 + n * 2), 0.3])
        const flatout = [[2.95, 0.12], [2.65, 0.3]]
        const press = [[0.62, 0.5], [0.5, 0.62]]
        const k = smooth((s - 0.36) / 0.18)
        const arms = [0, 1].map((n) => mixArm(mixArm(mixArm(HANG[n], swirl[n], smooth(s / 0.26)), flatout[n], k), press[n], smooth(r / 0.3)))
        const done = smooth((r - 0.62) / 0.4)
        return { x, y: S.y, hip, lean, bend: 0.03 + 0.1 * smooth(r / 0.3) * (1 - done), nod, feet, arms: arms.map((v, n) => mixArm(v, HANG[n], done)), sq: -0.1 * ring(s - 0.5, 18, 7), low: true, shock: smooth(s / 0.1) * (1 - smooth((s - 0.9) / 0.4)) }
      }
      const end = pose(a.to)
      return { from: a.from, to: a.to, pose, end: { ...S, x: x1, feet: end.feet.map((f) => (a.stay ? f : flat(f.x, S.y))), kick: 0.1, how: a.stay ? 'lying' : 'stand', lying: a.stay && pose } }
    },
    /** Up or down a ladder or rope at `x`, until the feet are at `y`. Hands and feet hold a rung or move to the next but one. */
    climb: (S, a, m) => {
      const RUNG = 0.14
      const go = S.how === 'ladder' ? S.dir : sign(a.at - S.x) || S.dir
      const [y0, y1] = [S.y, a.y]
      const long = a.to - a.from
      const mount = S.how === 'ladder' ? 0 : min(0.45, long * 0.3)
      const leave = y1 < 0.05 ? min(0.5, long * 0.35) : 0 // the step off, at the foot
      const rungs = max(1, Math.round(abs(y1 - y0) / RUNG))
      const x = a.at - go * 0.15 * m
      const off = y1 < 0.05
      const home = [flat(a.at - go * 0.17 * m), flat(a.at - go * 0.31 * m)]
      const limb = (phase, y, off) => {
        // where a hand or foot is after `phase` rungs of the body: it rests for one, moves two in the next
        const n = phase / 2 + off
        const k = smooth((n - Math.floor(n) - 0.5) / 0.5)
        return { y: y + (Math.floor(n) - off + k) * 2 * RUNG * sign(y1 - y0 || 1), moves: sin(PI * k) }
      }
      const pose = (t) => {
        const s = t - a.from
        const k = mount ? smooth(s / mount) : 1
        const p = clamp((s - mount) / max(0.01, long - mount - leave))
        const phase = rungs * (p - (sin(2 * PI * p) / (2 * PI)) * 0.25)
        const y = y0 + (phase / rungs) * (y1 - y0)
        const base = y0 + 0.07 * m
        const last = smooth((p - 0.86) / 0.14)
        const first = mount ? 1 : smooth(p / 0.14) // from a rest on the ladder
        const feet = [0, 1].map((n) => {
          const f = limb(phase, base, n ? 0 : 0.5)
          const fy = mix(mix(base, f.y, first), base + (y1 - y0), last)
          const from = S.feet[n]
          return { x: mix(from.x, a.at - go * 0.055 * m - go * f.moves * 0.05, k), y: mix(from.y, fy - ANKLE * m, k) + sin(PI * k) * (mount ? 0.05 : 0), p: 0.12 * k, down: true }
        })
        const hands = [0, 1].map((n) => {
          const f = limb(phase, y0 + 0.74 * m, n ? 0.5 : 0)
          return [a.at - go * f.moves * 0.03, mix(mix(y0 + 0.74 * m + (n ? 0.07 : -0.07), f.y, first), y0 + 0.74 * m + (y1 - y0) + (n ? 0.07 : -0.07), last)]
        })
        const o = leave ? smooth((s - (long - leave)) / leave) : 0
        if (o) feet.forEach((f, n) => {
          const q = smooth((s - (long - leave)) / leave * 1.6 - (n ? 0 : 0.6)) // one after the other
          Object.assign(f, { x: mix(f.x, home[n].x, q), y: mix(f.y, 0, q) + sin(PI * q) * 0.04 * m, p: f.p * (1 - q), down: q === 0 || q === 1 })
        })
        const on = k * (1 - o)
        return { x: mix(mix(S.x, x, k), a.at - go * 0.24 * m, o) + 0.012 * sin(phase * PI) * (1 - o), y, hip: STAND - 0.05 * on - 0.012 * on * abs(sin(phase * PI)), lean: 0.1 * on, bend: 0.05, nod: -0.22 * on * sign(y1 - y0 || 1), feet, arms: HANG, rung: hands, grip: k * (1 - smooth(o * 1.4)) }
      }
      return { from: a.from, to: a.to, pose, end: off ? { ...S, x: a.at - go * 0.24 * m, y: 0, dir: go, how: 'stand', feet: home, ladder: undefined } : { ...S, x, y: y1, dir: go, how: 'ladder', feet: pose(a.to).feet, ladder: pose } }
    },
  }

  // ---- acts of the upper body: what they add at s seconds of `long`. near, far: [angle, fold] or { to: [x, y] } ----
  const both = (a, f) => ({ near: [a, f], far: [-a, -f] })
  const UPPER_ACTS = {
    wave: (s) => ({ near: [1.75, 0.85 + 0.32 * sin(s * 2 * PI * 2.4)], lean: -0.05, nod: -0.05, roll: 0.05 * sin(s * 2 * PI * 2.4), happy: 1 }),
    point: (s, l, a, c) => ({ near: { to: c.target, far: true, jab: 1 - 0.1 * (1 - spring(s - 0.1, 300, 16)) }, lean: 0.07 * (c.target[0] - c.x) * c.dir > 0 ? 0.07 : -0.03, look: c.target }),
    think: (s) => ({ near: { to: 'chin' }, far: { to: 'elbow' }, lean: -0.03, nod: -0.1 + 0.03 * sin(s * 2.2), roll: 0.12, eyes: [0.35 + 0.5 * sin(s * 1.7), 0.9], face: { c: -0.05, w: 0.032, b: 0.7, bt: 0.1 } }),
    shrug: (s) => ({ ...both(0.62, 1.62), up: 0.032 + 0.006 * sin(s * 9), roll: 0.17, bend: -0.04, eyes: [0, 0.1], face: { c: -0.45, w: 0.06, b: 1, bt: 0.25, e: 0.9 } }),
    celebrate: (s) => ({ near: [2.2 + 0.12 * sin(s * 2 * PI * 2.2), 0.5], far: [-2.2 + 0.12 * sin(s * 2 * PI * 2.2), -0.5], hop: s * 2.2, bend: -0.12, nod: -0.16, face: { e: 0.12, w: 0.075, c: 1, o: 1 } }),
    clap: (s) => ({ near: { to: 'clap', k: 0.5 + 0.5 * cos(s * 2 * PI * 3.4) }, far: { to: 'clap', k: 0.5 + 0.5 * cos(s * 2 * PI * 3.4) }, nod: -0.05, happy: 1 }),
    talk: (s, l, a, c) => {
      const [p, q] = [noise(s * 1.9, c.seed), noise(s * 1.5, c.seed + 5)]
      return { near: [0.5 + 0.3 * p, 1.25 + 0.55 * q], far: a.big ? [-0.5 + 0.2 * q, -1.1 + 0.4 * p] : null, nod: 0.07 * noise(s * 3.1, c.seed + 2), roll: 0.05 * q, lean: 0.03 * p, look: c.target, talk: abs(noise(s * 8.5, c.seed + 7)) * 1.25 }
    },
    look: (s, l, a, c) => ({ look: c.target, turnHead: true, lean: 0.04 }),
    nod: (s) => ({ nod: 0.2 * sin(s * 2 * PI * 1.9), face: { c: 0.6 } }),
    shake: (s) => ({ eyes: [1.5 * sin(s * 2 * PI * 1.7), 0], roll: 0.05 * sin(s * 2 * PI * 1.7), face: { c: -0.5 } }),
    type: (s, l, a, c) => ({ near: { to: [c.target[0] - c.dir * 0.03, c.target[1] + 0.012 + 0.022 * max(0, sin(s * 41))] }, far: { to: [c.target[0] + c.dir * 0.05, c.target[1] + 0.012 + 0.022 * max(0, sin(s * 41 + 2.4))] }, lean: 0.12, bend: 0.12, nod: 0.12 + 0.015 * sin(s * 5), eyes: [0.8, -0.5] }),
    facepalm: () => ({ near: { to: 'brow' }, lean: 0.05, bend: 0.22, nod: 0.16, face: { e: 0.1, c: -0.6 } }),
    fold: () => ({ near: { to: 'fold' }, far: { to: 'fold2' }, bend: -0.03 }),
    gasp: (s) => ({ ...both(1.15 + 0.06 * sin(s * 30), 1.25), lean: -0.2, bend: -0.05, nod: -0.12, up: 0.02, face: FEEL.surprised }),
    idea: (s) => ({ near: [2.15, 0.62], bend: -0.12, nod: -0.12, up: 0.01, face: { e: 1.35, w: 0.055, c: 1, o: 0.7, b: 1, bt: 0.1 } }),
  }

  // ---- the cast at one moment ----
  const TAKES = { pick: 0.45, take: 0.5, catch: 0.5 } // of the act: when the hands have it
  const LETS = { put: 0.62, throw: 0.5, lose: 0 }
  const SMALL = 0.17 // a thing under this width goes in one hand
  const cache = new Map()

  const compile = (parts) => {
    const key = JSON.stringify(parts.map(({ enter, leave, on, ...v }) => v), (k, v) => (typeof v === 'function' ? String(v) : v))
    if (cache.has(key)) return cache.get(key)
    const world = { people: new Map(), things: new Map() }
    for (const part of parts) {
      if (part.acts) {
        const at = spot(part)
        const acts = part.acts.map(([name, from, to, how = {}]) => ({ ...how, name, go: how.to ?? how.at, from: part.from + from, to: part.from + (to ?? from + 1) })).sort((a, b) => a.from - b.from)
        for (const a of acts) if (!LEGS[a.name] && !UPPER_ACTS[a.name] && !FEEL[a.name] && !TAKES[a.name] && LETS[a.name] === undefined && !['give', 'carry', 'turn'].includes(a.name)) throw new Error(`${part.id}: there is no act "${a.name}". There are: ${motion.ACTS.join(', ')}`)
        world.people.set(part.id, { id: part.id, part, m: at.h, start: at, acts, seed: hash(part.id.length + part.id.charCodeAt(0)) * 9, segs: [], turns: [] })
      } else if (part.thing) world.things.set(part.id, { id: part.id, part, ...spot(part), events: [] })
    }
    for (const p of world.people.values()) {
      for (const a of p.acts) {
        if (!a.thing) continue
        const thing = world.things.get(a.thing)
        if (!thing) throw new Error(`${p.id}: "${a.name}" names the thing "${a.thing}", and no Part has that id and a \`thing\``)
        if (TAKES[a.name]) thing.events.push({ kind: 'has', at: (a.when = mix(a.from, a.to, TAKES[a.name])), who: p, act: a })
        else if (LETS[a.name] !== undefined) thing.events.push({ kind: a.name === 'put' ? 'rest' : 'fly', at: (a.when = mix(a.from, a.to, LETS[a.name])), who: p, act: a })
        else if (a.name === 'carry') thing.events.push({ kind: 'has', at: (a.when = a.from <= p.part.from ? -1e9 : a.from - 1e-4), who: p, act: a, start: true })
      }
    }
    for (const thing of world.things.values()) thing.events.sort((a, b) => a.at - b.at)
    for (const p of world.people.values()) start(p)
    // twice: a way to somebody needs to know where that one stands
    for (let round = 0; round < 2; round++) for (const p of world.people.values()) plan(world, p)
    if (cache.size > 40) cache.clear()
    cache.set(key, world)
    return world
  }

  /** Where something is: [x, y], the id of a thing, of a person (its head), 'id.hand', or 'us' (the one who watches). */
  const place = (world, ref, t) => {
    if (Array.isArray(ref)) return ref
    if (typeof ref === 'number') return [ref, 0.5]
    const [id, part] = String(ref).split('.')
    if (world.things.has(id)) return locate(world, id, t).at
    const who = world.people.get(id)
    if (!who) throw new Error(`Nobody and nothing here has the id "${ref}"`)
    const b = body(world, who, t)
    return part === 'feet' ? [b.x, b.y] : b.head
  }

  /** How p stands before its first act: where its Part is, or where its first act of the legs comes in from (`start`, off the picture). */
  const start = (p) => {
    const m = p.m
    const dir = p.part.facing === 'left' ? -1 : 1
    p.turns = [[-99, dir]]
    const x = p.acts.find((a) => LEGS[a.name])?.start ?? p.start.x
    const S = { x, y: p.start.y, dir, seed: p.seed, at: -9, how: 'stand', kick: 0, feet: [flat(x + STEP * m * dir, p.start.y), flat(x - STEP * m * dir, p.start.y)] }
    p.segs = [{ from: -1e9, to: 1e9, pose: standing(S, m) }]
    return S
  }
  const plan = (world, p) => {
    const m = p.m
    const was = p.segs
    let S = start(p)
    p.segs = was // until the new ones are there, others see the old ones
    const segs = []
    const face = (at, d) => d && p.turns.at(-1)[1] !== d && p.turns.push([at, d])
    const rest = (state, from) => {
      const s = { ...state, at: from }
      const hold = state.ladder ? (t) => ({ ...state.ladder(state.end), hip: STAND - 0.05 - 0.004 * sin(t * 2) }) : state.lying ? (t) => state.lying(min(t, 1e6)) : standing(s, m)
      segs.push({ from, to: 1e9, pose: hold })
    }
    rest(S, -1e9)
    const legs = p.acts.filter((a) => LEGS[a.name])
    legs.forEach((a, i) => (a.rolling = i > 0 && legs[i - 1].name === 'run' && a.name === 'run' && a.from - legs[i - 1].to < 0.05))
    for (const a of p.acts) {
      if (LEGS[a.name]) {
        const next = legs[legs.indexOf(a) + 1]
        const soon = next && next.from - a.to < 0.05 ? next : null
        a.x = ['walk', 'run', 'push', 'jump'].includes(a.name) ? target(world, p, S, a, next) : undefined
        if (a.name === 'jump') [a.y, a.high] = [a.up ?? S.y, a.high ?? 0.28]
        if (a.name === 'sit') a.seat ??= 0.24
        if (a.name === 'climb') {
          a.at = typeof a.on === 'string' ? place(world, a.on, a.from)[0] : a.on ?? S.x + S.dir * 0.17 * m
          a.y = a.up ?? 1
          face(a.from, sign(a.at - S.x) || S.dir)
        } else if (a.name !== 'trip' && a.name !== 'sit' && abs((a.x ?? S.x) - S.x) > 0.02) face(a.from, sign(a.x - S.x))
        S.dir = p.turns.at(-1)[1]
        const seg = LEGS[a.name]({ ...S }, a, m, soon)
        segs.push(seg)
        S = { ...seg.end, end: a.to }
        if (a.name !== 'climb') S.ladder = undefined
        if (!soon) rest(S, a.to)
        else S.at = a.to
      } else if (a.name === 'turn') face(a.from, a.go === 'left' ? -1 : a.go === 'right' ? 1 : sign(place(world, a.go, a.from)[0] - S.x))
      else if (['point', 'give', 'take', 'pick', 'throw', 'put', 'catch', 'talk', 'type'].includes(a.name)) {
        const ref = a.name === 'give' || a.name === 'throw' || a.name === 'talk' || a.name === 'point' || a.name === 'type' ? a.go : a.name === 'put' ? a.go : a.thing
        if (ref === undefined || ref === 'us') continue
        p.segs = segs
        const x = place(world, ref, a.when ? a.when - 1e-3 : a.from)[0]
        const mine = legsAt(p, a.from).x
        if (abs(x - mine) > 0.06) face(a.from, sign(x - mine))
        S.dir = p.turns.at(-1)[1]
      }
    }
    p.segs = segs
  }
  /** Where a way ends: at a number, or as far from a thing or a person as the next act needs. */
  const target = (world, p, S, a, next) => {
    const ref = a.go
    if (typeof ref === 'number') return ref
    if (ref === undefined) return a.start === undefined ? S.x : p.start.x
    const goal = Array.isArray(ref) ? ref : place(world, ref, a.to)
    const thing = world.things.get(ref)
    const wide = thing ? thing.w / 2 : 0
    const gap = a.gap ?? (world.people.has(ref) ? 0.66 : next?.name === 'push' ? wide + 0.4 * p.m : next?.name === 'climb' ? 0.17 * p.m : next?.name === 'sit' ? -0.185 * p.m : wide + 0.17 * p.m)
    return goal[0] - (sign(goal[0] - S.x) || S.dir) * gap
  }

  const mixPose = (a, b, k) => {
    const r = { ...b }
    for (const n of ['hip', 'lean', 'bend', 'nod']) r[n] = mix(a[n], b[n], k)
    r.arms = b.arms.map((v, i) => mixArm(a.arms[i], v, k))
    return r
  }
  /** The leg track at t: the act that plays, over the end of the one before for 0.2 s. The feet are never blended: they join by themselves. */
  const legsAt = (p, t) => {
    const i = max(0, p.segs.findLastIndex((s) => s.from <= t))
    const pose = p.segs[i].pose(t)
    const k = smooth((t - p.segs[i].from) / 0.2)
    if (k >= 1 || !i) return pose
    return mixPose(p.segs[i - 1].pose(p.segs[i].from), pose, k)
  }
  const dirAt = (p, t) => {
    let d = p.turns[0][1]
    for (const [at, to] of p.turns) if (t > at) d = mix(d, to, smooth((t - at) / 0.24))
    return d
  }
  /** What the acts and feelings over the legs add at t, with how much of each. */
  const overs = (world, p, t, c) => {
    const list = []
    for (const a of p.acts) {
      if (t <= a.from || t >= a.to) continue
      const [s, long] = [t - a.from, a.to - a.from]
      if (UPPER_ACTS[a.name]) {
        const ref = a.go
        const goal = ref !== undefined && ref !== 'us' && !(c.blind && world.things.has(ref)) ? (typeof ref === 'string' && world.people.has(ref) ? c.heads(ref) : place(world, ref, t)) : null
        const add = UPPER_ACTS[a.name](s, long, a, { target: goal, x: c.x, dir: c.dir, seed: p.seed })
        list.push({ a, k: envelope(s, long, ['wave', 'point', 'celebrate', 'gasp', 'idea', 'shrug'].includes(a.name) ? 0.1 : 0.0001), add: { ...add, look: ref === 'us' ? 'us' : add.look } })
      } else if (FEEL[a.name]) list.push({ a, k: plain(s, long), add: { ...FEEL[a.name], face: FEEL[a.name], mood: true } })
      else if (['pick', 'take', 'catch', 'put', 'give', 'throw'].includes(a.name)) list.push({ a, k: 1, add: handle(world, p, a, t) })
    }
    return list
  }
  /** What the body does to get at a thing: bows and crouches as far as the arms need, gives way under it. */
  const handle = (world, p, a, t) => {
    const s = t - a.from
    const r = a.when ? t - a.when : 0
    const to = a.when ? a.when - a.from : 0.3
    const bell = r < 0 ? smooth(s / max(0.01, to * 0.85)) : 1 - smooth(r / max(0.01, (a.to - a.when) * 0.9))
    if (a.name === 'throw') {
      const back = smooth(s / (to * 0.62)) * (1 - into((s - to * 0.62) / (to * 0.38)))
      const on = r > -0.08 ? smooth((r + 0.08) / 0.12) * (1 - smooth((r - 0.1) / 0.35)) : 0
      return { lean: -0.32 * back + 0.42 * on, bend: 0.1 * back + 0.15 * on, hip: -0.05 * back, nod: 0.15 * back }
    }
    if (a.name === 'catch') return { lean: r < 0 ? -0.05 * bell : -0.16 * bell, hip: r > 0 ? -0.07 * ring(r, 9, 5) : 0, nod: -0.1 * bell }
    if (a.name === 'give') return { lean: 0.1 * plain(s, a.to - a.from) }
    const c = (a.crouch ??= bowTo(world, p, a))
    const under = r > 0 && a.name === 'pick' ? 0.05 * ring(r - 0.05, 9, 5) : 0
    return { lean: 1.0 * c * bell, bend: 0.62 * c * bell, hip: -0.17 * c * bell - under, nod: -0.25 * c * bell }
  }
  const bowTo = (world, p, a) => {
    const thing = world.things.get(a.thing)
    const goal = a.name === 'put' ? putAt(world, a) : locate(world, a.thing, a.when - 1e-3).at
    const l = legsAt(p, a.when)
    const d = p.turns.findLast(([at]) => at <= a.when)[1]
    const m = p.m
    let best = [9, 0]
    for (let c = 0; c <= (a.name === 'take' ? 0.2 : 1); c += 0.04) { // for a thing out of a hand nobody goes down
      const lean = 1.0 * c
      const [sx, sy] = [l.x + d * sin(lean * 1.15) * SPINE * m, l.y + (l.hip - 0.17 * c + cos(lean * 1.15) * SPINE) * m]
      const low = goal[1] - thing.h * (thing.w < SMALL ? 0 : 0.36)
      const far = hypot(goal[0] - sx, low - sy)
      if (far < REACH * m * 0.93) return c
      if (far < best[0]) best = [far, c]
    }
    return best[1]
  }
  const putAt = (world, a) => {
    const thing = world.things.get(a.thing)
    const [x, y] = typeof a.go === 'number' ? [a.go, 0] : a.go ?? [thing.x, 0]
    return [x, y + thing.h / 2]
  }

  /** The body without its arms: the joints of legs and spine, the head, and what the arms start from. bare: without the acts over the legs. */
  const body = (world, p, t, bare = false, blind = false) => {
    const m = p.m
    const l = legsAt(p, t)
    const dir = dirAt(p, t)
    let { x, y, hip, lean, bend, nod } = l
    let [roll, up, hop] = [0, 0, 0]
    const face = { ...CALM }
    let look = null
    let eyes = [0.55, 0]
    let talk = 0
    if (l.shock) for (const n of ['e', 'w', 'c', 'o', 'b', 'bt']) face[n] = mix(face[n], FEEL.scared[n] ?? 0, l.shock)
    const list = bare ? [] : overs(world, p, t, { x, blind, dir: sign(dir) || 1, heads: (id) => body(world, world.people.get(id), t, true).head })
    // the upper body lags behind the lower one
    const lag = lean - legsAt(p, t - 0.07).lean
    for (const { k, add } of list) {
      lean += (add.lean ?? 0) * k * (l.low ? 0 : 1)
      bend += (add.bend ?? 0) * k * (l.low ? 0.2 : 1)
      nod += (add.nod ?? 0) * k * (l.low ? 0.2 : 1)
      hip += (add.hip ?? 0) * k * (l.seated ? 0 : 1)
      roll += (add.roll ?? 0) * k
      up += (add.up ?? 0) * k
      if (add.hop !== undefined) hop = abs(sin(PI * add.hop)) * clamp(k)
      const f = add.happy ? { ...FEEL.happy, ...add.face } : add.face
      if (f) for (const n of ['e', 'w', 'c', 'o', 'b', 'bt']) if (f[n] !== undefined) face[n] = mix(face[n], f[n], clamp(k))
      if (add.eyes) eyes = eyes.map((v, i) => mix(v, add.eyes[i], clamp(k)))
      if (add.look) look = { to: add.look, k: clamp(k), head: add.turnHead, was: look }
      talk = max(talk, (add.talk ?? 0) * clamp(k))
    }
    let feet = l.feet
    if (hop && !l.seated && !l.rung) {
      const air = max(0, hop - 0.25) * 0.12
      y += air * m
      hip -= (1 - hop) * 0.045 * min(1, hop * 9)
      feet = feet.map((f) => ({ ...f, y: f.y + air * m, p: hop * 0.8 }))
    }
    const d = dir
    const ankles = feet.map((f) => (f.p >= 0 ? [f.x + d * FOOT * m * (1 - cos(f.p)), f.y + (ANKLE + FOOT * sin(f.p)) * m] : [f.x, f.y + ANKLE * m]))
    // the hip comes down until every foot that stands is in reach
    let h = hip * m
    feet.forEach((f, i) => {
      const dx = ankles[i][0] - x
      const most = ankles[i][1] - y + sqrt(max(0, (LEG * m * 0.985) ** 2 - dx * dx))
      if (f.down || f.hold) h = min(h, mix(h, most, f.down ? 1 : f.hold)) // softly for one that is about to land or has just left
    })
    const hipAt = [x, y + h]
    const legs = ankles.map((a, i) => {
      let [dx, dy] = [a[0] - hipAt[0], a[1] - hipAt[1]]
      const full = hypot(dx, dy)
      const q = clamp(full, 0.05 * m, LEG * m * 0.99)
      ;[dx, dy] = [(dx / (full || 1)) * q, (dy / (full || 1)) * q]
      const side = sqrt(max(0, (THIGH * m) ** 2 - (q / 2) ** 2))
      const ankle = [hipAt[0] + dx, hipAt[1] + dy]
      const pitch = feet[i].p
      return { hip: hipAt, knee: [hipAt[0] + dx / 2 - (dy / q) * side * d, hipAt[1] + dy / 2 + (dx / q) * side * d], ankle, toe: [ankle[0] + d * cos(pitch) * FOOT * m, ankle[1] - sin(pitch) * FOOT * m - (pitch >= 0 ? 0.004 * m : 0)] }
    })
    const spine = [hipAt]
    for (let i = 0; i < 6; i++) {
      const a = lean + bend * (i / 5 - 0.1)
      const q = spine[i]
      spine.push([q[0] + (d * sin(a) * SPINE * m) / 6, q[1] + (cos(a) * SPINE * m) / 6])
    }
    const neck = spine[6]
    const tilt = (lean + bend) * 0.5 + nod - lag * 0.9
    const ha = clamp(tilt, -0.9, 1.25)
    const head = [neck[0] + (d * sin(ha) + sin(roll) * 0.6) * HEAD * 1.04 * m, neck[1] + cos(ha) * HEAD * 1.04 * m]
    const shoulder = [spine[5][0], spine[5][1] + up * m]
    const see = (o) => {
      if (!o) return eyes
      if (!o.to) return see(o.was)
      const base = see(o.was)
      if (o.to === 'us') return base.map((v) => mix(v, 0, o.k))
      const [dx, dy] = [(o.to[0] - head[0]) * (sign(d) || 1), o.to[1] - head[1]]
      const n = hypot(dx, dy) || 1
      return [mix(base[0], dx / n, o.k), mix(base[1], dy / n, o.k)]
    }
    const at = see(look)
    // a look up or down takes the head along
    const gaze = look?.to && look.to !== 'us' ? at[1] * 0.28 * look.k * (l.low ? 0 : 1) : 0
    return { x, y, m, dir: d, l, list, legs, spine, neck, shoulder, head: gaze ? [head[0] - d * gaze * 0.1 * m, head[1]] : head, turn: -d * (ha * 0.8 - gaze) - roll, sq: l.sq ?? 0, face, eyes: at, talk, feet, hipAt }
  }

  // ---- things ----
  /** Where a thing is at t: { at: its middle, turn, who holds it }. */
  const locate = (world, id, t) => {
    const thing = world.things.get(id)
    const i = thing.events.findLastIndex((e) => e.at <= t)
    const rest = { at: [thing.x, thing.y + thing.h / 2], turn: 0 }
    if (i < 0) {
      const first = thing.events[0]
      return first && first.kind !== 'has' ? held(world, thing, { who: first.who, act: {}, at: -1e9, start: true }, t, 0) : pushed(world, thing, t, rest)
    }
    const e = thing.events[i]
    if (e.kind === 'has') return held(world, thing, e, t, i)
    if (e.kind === 'rest') return pushed(world, thing, t, { at: putAt(world, e.act), turn: e.act.turn ?? 0 }, e.at)
    const next = thing.events[i + 1]
    const from = (e.start ??= locate(world, id, e.at - 1e-3))
    const lands = next?.kind === 'has' ? next.at : e.at + (e.act.fly ?? 0.7)
    const goal = (e.goal ??= next?.kind === 'has' ? carryAt(world, thing, next.who, next.at, next.act) : putAt(world, { thing: id, go: typeof e.act.go === 'string' ? place(world, `${e.act.go}`, lands) : e.act.go }))
    const q = clamp((t - e.at) / (lands - e.at))
    const high = e.act.high ?? 0.25 + 0.18 * hypot(goal[0] - from.at[0], goal[1] - from.at[1])
    const spin = (e.act.spin ?? 1) * -sign(goal[0] - from.at[0]) * 2 * PI
    const after = t - lands
    const hop = after > 0 && after < 0.26 && next?.kind !== 'has' ? sin((PI * after) / 0.26) * 0.07 : 0
    return { at: [mix(from.at[0], goal[0], q), mix(from.at[1], goal[1], q) + 4 * high * q * (1 - q) + hop], turn: spin * q * (q < 1 ? 1 : 0) }
  }
  /** Moved along the ground by somebody who pushes it. */
  const pushed = (world, thing, t, rest, since = -1e9) => {
    let at = rest.at
    for (const p of world.people.values()) {
      for (const a of p.acts) {
        if (a.name !== 'push' || a.thing !== thing.id || a.from < since || t <= a.from) continue
        const x = legsAt(p, min(t, a.to)).x
        const x0 = legsAt(p, a.from).x
        at = [at[0] + x - x0, at[1]]
      }
    }
    return { ...rest, at }
  }
  /** Where p carries a thing: before the chest, over the head, or by the side. */
  const carryAt = (world, thing, p, t, act) => {
    const b = body(world, p, t, false, true) // whoever looks at the thing it holds would look for it for ever
    const d = sign(b.dir) || 1
    const m = p.m
    const how = act.how ?? (thing.w < SMALL ? 'hand' : 'chest')
    if (how === 'over') return [b.neck[0] + d * 0.03 * m, b.head[1] + HEAD * m + thing.h / 2 + 0.03 * m]
    if (how === 'side') return [b.shoulder[0] + d * 0.06 * m, b.shoulder[1] - REACH * 0.95 * m - thing.h * 0.42]
    if (how === 'hand') return [b.shoulder[0] + b.dir * 0.21 * m, b.shoulder[1] - 0.06 * m]
    return [b.shoulder[0] + b.dir * (0.11 * m + thing.w * 0.42), b.shoulder[1] - 0.13 * m + thing.h * 0.1]
  }
  const held = (world, thing, e, t, i) => {
    const p = e.who
    const carry = carryAt(world, thing, p, t, e.act)
    let at = carry
    let turn = 0
    if (!e.start && e.act.name !== 'catch') {
      const was = (e.was ??= locate(world, thing.id, e.at - 1e-3).at)
      const k = smooth((t - e.at) / max(0.12, (e.act.to - e.at) * 0.95))
      at = [mix(was[0], carry[0], k), mix(was[1], carry[1], k)]
    }
    // on its way out of the hands
    for (const a of p.acts) {
      if (a.thing !== thing.id || t < a.from || a.from < e.at) continue
      if (a.name === 'put') {
        const k = smooth((t - a.from) / (a.when - a.from))
        const goal = putAt(world, a)
        at = [mix(at[0], goal[0], k), mix(at[1], goal[1], k)]
        turn = (a.turn ?? 0) * k
      } else if (a.name === 'throw') {
        const k = clamp((t - a.from) / (a.when - a.from))
        const back = smooth(k / 0.62) * (1 - into((k - 0.62) / 0.38))
        const on = into((k - 0.62) / 0.38)
        const d = sign(dirAt(p, t)) || 1
        at = [at[0] + d * (-0.2 * back + 0.12 * on) * p.m, at[1] + (0.06 * back + 0.24 * on) * p.m]
      } else if (a.name === 'give') {
        const to = world.people.get(a.go)
        const k = plain(t - a.from, a.to - a.from, 0.32)
        const [me, you] = [legsAt(p, t), legsAt(to, t)]
        const goal = [(me.x + you.x) / 2, me.y + 0.53 * p.m]
        at = [mix(at[0], goal[0], k), mix(at[1], goal[1], k)]
      }
    }
    return { at, turn, who: p, carry: e.act.how }
  }
  /** Where the hands of p must be for the things it holds, reaches for or lets go of: [{ far, near, k }]. */
  const grips = (world, p, t) => {
    const list = []
    for (const thing of world.things.values()) {
      const ev = thing.events
      const last = ev.findLastIndex((e) => e.at <= t)
      const cur = ev[last]
      const starts = last < 0 && ev[0] && ev[0].kind !== 'has' && ev[0].who === p
      const mine = starts || (cur?.kind === 'has' && cur.who === p)
      const next = ev.slice(last + 1).find((e) => e.kind === 'has' && e.who === p && t > e.act.from && !e.start)
      let [k, at, act] = [0, null, cur?.act ?? {}]
      if (mine) [k, at] = [1, locate(world, thing.id, t).at]
      else if (next) {
        k = smooth((t - next.act.from) / max(0.05, (next.at - next.act.from) * 0.92))
        at = locate(world, thing.id, next.act.name === 'catch' ? next.at + 1e-3 : t).at
        act = next.act
      } else {
        // just let go of: the hands leave it softly
        const gone = ev.findLast((e, j) => e.at <= t && e.kind !== undefined && (e.who === p || ev[j - 1]?.who === p) && (e.kind !== 'has' || (e.who !== p && ev[j - 1].kind === 'has')))
        if (gone && t - gone.at < 0.3) {
          k = 1 - smooth((t - gone.at) / 0.3)
          at = (gone.left ??= locate(world, thing.id, gone.at - 1e-3).at)
          if (gone.kind === 'fly') {
            const on = smooth((t - gone.at) / 0.12) // the arm goes on after the thing has left it
            at = [at[0] + (sign(dirAt(p, t)) || 1) * 0.1 * on, at[1] - 0.12 * on]
          }
        }
      }
      if (!k) continue
      const d = sign(dirAt(p, t)) || 1
      const { w, h } = thing
      const how = act.how ?? (w < SMALL ? 'hand' : 'chest')
      if (how === 'hand') list.push({ k, near: at })
      else if (how === 'side') list.push({ k, near: [at[0], at[1] + h * 0.42] })
      else list.push({ k, near: [at[0] - d * w * 0.26, at[1] - h * 0.38], far: [at[0] + d * w * 0.3, at[1] - h * 0.38] })
    }
    // hands on what is pushed
    for (const a of p.acts) {
      if (a.name !== 'push' || t < a.from - 0.25 || t > a.to + 0.2) continue
      const thing = world.things.get(a.thing)
      const k = smooth((t - a.from + 0.25) / 0.25) * smooth((a.to + 0.2 - t) / 0.2)
      const at = locate(world, a.thing, t).at
      const d = sign(dirAt(p, t)) || 1
      const x = at[0] - d * (thing.w / 2)
      const y = min(at[1] + thing.h * 0.32, legsAt(p, t).y + 0.52 * p.m)
      list.push({ k, near: [x, y], far: [x, y + 0.07 * p.m] })
    }
    return list
  }

  /** Everything of p at t, arms and all, ready to draw. */
  const solve = (world, p, t) => {
    const b = body(world, p, t)
    const m = p.m
    const s = sign(b.dir) || 1
    const wide = max(0.35, abs(b.dir))
    const from = [[b.shoulder[0] + s * 0.012 * m, b.shoulder[1]], [b.shoulder[0] - s * 0.012 * m, b.shoulder[1]]]
    const solved = (n, [tx, ty], flip = 1) => reach(((tx - from[n][0]) * s) / wide, max(ty, 0.02) - from[n][1], m, flip)
    // the base swing comes a moment late, like a sleeve
    let arms = b.l.arms.map((a, n) => mixArm(a, legsAt(p, t - 0.04).arms[n], 0.6))
    const held = grips(world, p, t)
    const busy = [0, 0]
    for (const g of held) {
      if (g.far) busy[0] = max(busy[0], g.k)
      if (g.near) busy[1] = max(busy[1], g.k)
    }
    if (b.l.rung) arms = arms.map((a, n) => mixArm(a, solved(n, b.l.rung[n]), b.l.grip))
    const joints = (n, [a, f]) => {
      const e = [from[n][0] + b.dir * sin(a) * UPPER * m, from[n][1] - cos(a) * UPPER * m]
      return { shoulder: from[n], elbow: e, hand: [e[0] + b.dir * sin(a + f) * FORE * m, e[1] - cos(a + f) * FORE * m] }
    }
    const inHead = (x, y) => [b.head[0] + (s * x * cos(b.turn) - y * sin(b.turn)) * m, b.head[1] + (s * x * sin(b.turn) + y * cos(b.turn)) * m]
    const spots = {
      chin: () => inHead(0.1, -0.135), brow: () => inHead(0.12, 0.04),
      elbow: () => joints(1, arms[1]).elbow,
      clap: (o, n) => [b.shoulder[0] + s * (0.2 + (n ? -1 : 1) * 0.07 * o.k) * m, b.shoulder[1] - (0.02 + 0.05 * (n ? 1 : -1) * o.k) * m],
      fold: () => [b.shoulder[0] + s * 0.13 * m, b.shoulder[1] - 0.115 * m], fold2: () => [b.shoulder[0] + s * 0.05 * m, b.shoulder[1] - 0.15 * m],
    }
    for (const { k, add } of b.list) {
      if (add.arms) for (const n of [0, 1]) if (!b.l.low) arms[n] = mixArm(arms[n], [n ? 0.5 : 0.75, 1.75], add.arms * k * (1 - busy[n]))
      if (!add.near && !add.far) continue
      if (b.l.low) continue
      const swap = busy[1] > 0.5 && busy[0] < 0.5
      for (const n of [1, 0]) {
        const pose = swap ? (n ? null : add.near) : n ? add.near : add.far
        if (!pose) continue
        let goal = pose
        if (pose.to) {
          let at = typeof pose.to === 'string' ? spots[pose.to](pose, n) : pose.to
          if (pose.far) {
            // a pointing arm: straight at it, not longer than it is
            const [dx, dy] = [at[0] - from[n][0], at[1] - from[n][1]]
            const far = hypot(dx, dy) || 1
            at = [from[n][0] + (dx / far) * REACH * 0.985 * pose.jab * m, from[n][1] + (dy / far) * REACH * 0.985 * pose.jab * m]
          }
          goal = solved(n, at)
        }
        arms[n] = mixArm(arms[n], goal, k * (1 - busy[n]))
      }
    }
    for (const g of held) for (const n of [0, 1]) if (g[n ? 'near' : 'far']) arms[n] = mixArm(arms[n], solved(n, g[n ? 'near' : 'far']), g.k)
    b.arms = arms.map((a, n) => joints(n, a))
    return b
  }

  Object.assign(motion, {
    FEEL, ACTS: [...Object.keys(LEGS), ...Object.keys(UPPER_ACTS), ...Object.keys(TAKES), 'give', ...Object.keys(LETS), 'carry', 'turn', ...Object.keys(FEEL)],
    BODY: { THIGH, SHIN, SPINE, HEAD, UPPER, FORE, STAND },
    world: (parts) => compile(Object.values(parts).filter((p) => p.acts || p.thing)),
    /** The joints of a person at t, for a prop that hangs on it: { head, neck, shoulder, hipAt, arms: [far, near], legs, dir }. */
    joints: (t, parts, id) => {
      const world = motion.world(parts)
      return solve(world, world.people.get(id), t)
    },
    /** Where the camera looks that follows a person's head or a thing: smoothed over half a second. */
    follow: (t, parts, id) => {
      const world = motion.world(parts)
      const p = world.people.get(id)
      const all = [-0.24, -0.12, 0, 0.12, 0.24].map((d) => (p ? body(world, p, t + d, true).head : locate(world, id, t + d).at))
      return [0, 1].map((n) => all.reduce((v, h) => v + h[n], 0) / 5)
    },
    /** From where to where the people of a shot stand, as far as a 16:9 picture shows them: what 9:16 and 1:1 must have in them. */
    span(shot, parts) {
      const world = motion.world(parts)
      const end = min(shot.to ?? 99, shot.from + 4)
      const side = 1.9 / (shot.zoom ?? 1)
      const mid = shot.see?.[0] ?? 0
      const all = [...world.people.values()].flatMap((p) => [0.35, 0.65, 0.95].map((k) => legsAt(p, mix(shot.from, end, k)).x)).filter((x) => abs(x - mid) < side)
      return all.length ? [min(...all) - 0.36, max(...all) + 0.36] : null
    },
    where: (t, parts, id) => locate(motion.world(parts), id, t),
    solve, body, legsAt,
  })

  // ---- how they are drawn ----
  /** The hanging end of a scarf or a plait: each bit points where the neck came from, a little later than the one before. */
  const trail = (world, p, t, start, bits, long, stiff = 0.35) => {
    const pts = [start]
    const neck = (s) => body(world, p, s, true).neck
    let was = neck(t)
    const d = dirAt(p, t)
    for (let i = 1; i <= bits; i++) {
      const then = neck(t - i * 0.045)
      const [vx, vy] = [((was[0] - then[0]) / 0.045 / p.m) * 0.5, ((was[1] - then[1]) / 0.045 / p.m) * 0.5]
      was = then
      const a = clamp(-vx, -1.5, 1.5) - d * stiff * (1 - i / bits) + noise(t * 2.2 - i * 0.5, p.seed) * (0.1 + 0.3 * min(1, hypot(vx, vy)))
      const lift = clamp(-vy * 0.8 - abs(vx) * 0.25, -1, 0.9) // up while falling, never through the ground
      const q = pts[i - 1]
      const len = hypot(a, 1 - max(0, lift) * 1.6)
      pts.push([q[0] + (a / len) * (long / bits), max(0.02, q[1] - ((1 - max(0, lift) * 1.6) / len) * (long / bits))])
    }
    return pts
  }
  const ribbon = (pts, w0, w1) => {
    const [a, b] = [[], []]
    pts.forEach((p, i) => {
      const [q, r] = [pts[max(0, i - 1)], pts[min(pts.length - 1, i + 1)]]
      const [dx, dy] = [r[0] - q[0], r[1] - q[1]]
      const n = hypot(dx, dy) || 1
      const w = mix(w0, w1, i / (pts.length - 1)) / 2
      a.push([p[0] - (dy / n) * w, p[1] + (dx / n) * w])
      b.unshift([p[0] + (dy / n) * w, p[1] - (dx / n) * w])
    })
    return [...a, ...b]
  }
  /** Rounded at the joint, so an elbow is an elbow and not a corner. */
  const limb = (a, j, b) => {
    const q = (p, r, k) => [mix(p[0], r[0], k), mix(p[1], r[1], k)]
    const [p, r] = [q(j, a, 0.22), q(j, b, 0.22)]
    return [a, q(a, j, 0.5), p, [0, 1].map((i) => 0.25 * p[i] + 0.5 * j[i] + 0.25 * r[i]), r, q(j, b, 0.6), b]
  }
  /** Cloth round the spine: w0 wide at the shoulders, w1 at the hem, `down` past the hip. */
  const cloth = (b, w0, w1, down, top = 5) => {
    const m = b.m
    const pts = b.spine.slice(0, top + 1).reverse()
    const [k0, k1] = [b.legs[0].knee, b.legs[1].knee]
    const mid = [(k0[0] + k1[0]) / 2, (k0[1] + k1[1]) / 2]
    const n = hypot(mid[0] - b.hipAt[0], mid[1] - b.hipAt[1]) || 1
    if (down) pts.push([b.hipAt[0] + ((mid[0] - b.hipAt[0]) / n) * down * m, b.hipAt[1] + ((mid[1] - b.hipAt[1]) / n) * down * m])
    return ribbon(pts, w0 * m, (w1 + (down ? min(0.1, abs(k0[0] - k1[0]) / m / 3) : 0)) * m)
  }
  const face = (g, b, p, t, ink, w) => {
    const f = b.face
    const [lx, ly] = b.eyes
    const d = b.dir
    const seed = p.seed * 7
    // blinks: about every 2.6 s, now and then two
    const beat = t / 2.6 + seed
    const at = (beat - Math.floor(beat)) * 2.6 - 0.4 - hash(Math.floor(beat)) * 1.5
    const shut = [0, hash(Math.floor(beat) + 0.5) > 0.7 ? 0.24 : 9].some((o) => at - o > 0 && at - o < 0.1)
    const [cx, cy] = [clamp(lx, -1.2, 1.2) * 0.052 * d, 0.012 + clamp(ly, -1, 1) * 0.042]
    const gap = 0.045 * (1 - 0.18 * min(1, abs(lx)))
    for (const n of [-1, 1]) {
      const x = cx + n * gap
      const e = shut ? 0.08 : f.e
      if (e < 0.2) stroke(g, [[x - 0.018, cy - 0.004], [x, cy + (f.c > 0.6 && f.e < 0.2 ? 0.014 : -0.004)], [x + 0.018, cy - 0.004]], { w: w * 0.72, color: ink, curved: true, seed: seed + n, rough: 0.4 })
      else {
        if (f.e > 1.2) oval(g, x, cy, 0.03, 0.036, { fill: '#ffffff', w: w * 0.5, off: 0, own: 1, seed: seed + n })
        g.fillStyle = ink
        g.beginPath()
        g.ellipse(x + (f.e > 1.2 ? lx * 0.006 * d : 0), cy, 0.0155, 0.0155 + 0.0105 * min(1, e) , 0, 0, 7)
        g.fill()
      }
      if (f.b > 0.05) {
        g.globalAlpha = clamp(f.b * 1.4)
        const y = cy + 0.05 + 0.014 * max(0, f.e - 1)
        // tilted over 0: the inner ends go up, worried; under 0: down, cross
        stroke(g, [[x - 0.024, y + n * f.bt * 0.018], [x + 0.024, y - n * f.bt * 0.018]], { w: w * 0.72, color: ink, seed: seed + n + 4, rough: 0.4 })
        g.globalAlpha = 1
      }
    }
    const open = max(f.o, b.talk > 0.35 ? b.talk : 0)
    const [mx, my] = [cx * 1.12, -0.064 + clamp(ly, -1, 1) * 0.02]
    if (open > 0.3) {
      const h = 0.034 * open
      const pts = Array.from({ length: 12 }, (_, i) => {
        const a = (i / 12) * 2 * PI
        const flat = f.c > 0.5 && sin(a) > 0 ? 0.25 : 1
        return [mx + cos(a) * f.w * (0.62 + 0.3 * clamp(f.c)), my + sin(a) * h * flat]
      })
      shape(g, pts, { fill: '#c22f3a', line: ink, w: w * 0.62, curved: true, off: 0, own: 0.6, seed: seed + 9 })
    } else stroke(g, [[mx - f.w / 1.5, my + f.c * 0.014], [mx, my - f.c * 0.016], [mx + f.w / 1.5, my + f.c * 0.014]], { w: w * 0.72, color: ink, curved: true, seed: seed + 9, rough: 0.4 })
  }
  const HAIR = {
    // each draws in the frame of the head: middle 0, 0, HEAD to its edge; d: which way it faces, 1 to -1
    tuft: (g, d, c, w) => [-0.04, 0.0, 0.045].forEach((x, i) => stroke(g, [[x * d * 0.6, HEAD - 0.01], [x * d + d * 0.012, HEAD + 0.032], [x * d + d * (0.045 + 0.01 * i), HEAD + 0.05 - 0.012 * i]], { w: w * 1.1, color: c, curved: true, seed: 11 + i })),
    bun: (g, d, c, w) => {
      oval(g, -d * 0.085, HEAD + 0.028, 0.056, 0.052, { fill: c, w })
      shape(g, [...Array.from({ length: 9 }, (_, i) => [cos(PI * (i / 8)) * (HEAD + 0.006), sin(PI * (i / 8)) * (HEAD + 0.008) + 0.004]), [-0.09 * (1 + 0.3 * d), 0.07], [d * 0.03, 0.096], [0.1 * (1 - 0.3 * d), 0.066]], { fill: c, w, curved: true, seed: 21 })
    },
    long: (g, d, c, w) => shape(g, [[d * 0.13, 0.066], [d * 0.05, 0.15], [-d * 0.06, HEAD + 0.012], [-d * 0.165, 0.05], [-d * 0.19, -0.1], [-d * 0.15, -0.21], [-d * 0.085, -0.17], [-d * 0.1, -0.02], [-d * 0.03, 0.09]], { fill: c, w, curved: true, seed: 22 }),
    curls: (g, d, c, w) => shape(g, Array.from({ length: 16 }, (_, i) => {
      const a = PI * (-0.12 + (1.24 * i) / 15)
      const r = HEAD + (i % 2 ? 0.055 : 0.01)
      return [cos(a) * r - d * 0.012, sin(a) * r]
    }).concat([[-0.112, 0.055], [-0.05, 0.1], [0.05, 0.1], [0.112, 0.055]]), { fill: c, w, curved: true, seed: 23 }),
    short: (g, d, c, w) => shape(g, [...Array.from({ length: 9 }, (_, i) => [cos(PI * (i / 8)) * (HEAD + 0.008), sin(PI * (i / 8)) * (HEAD + 0.012) + 0.002]), [-0.125, -0.012 * d], [-0.07, 0.078], [d * 0.04, 0.09], [0.125, 0.03 + 0.01 * d]], { fill: c, w, curved: true, seed: 24 }),
  }
  const HAT = {
    beanie: (g, d, c, w, lag) => {
      shape(g, [[-0.15, 0.052], [-0.142, 0.12], [-0.075, 0.186], [0, 0.202], [0.075, 0.186], [0.142, 0.12], [0.15, 0.052]], { fill: c, w, curved: true, seed: 31 })
      shape(g, [[-0.162, 0.042], [0.162, 0.042], [0.16, 0.09], [-0.16, 0.09]], { fill: c, w, seed: 32 })
      oval(g, -lag * 0.07, 0.222, 0.034, 0.032, { fill: PAPER, w, seed: 33 })
    },
    cap: (g, d, c, w) => {
      shape(g, [[-0.146, 0.058], [-0.132, 0.13], [-0.06, 0.182], [0.03, 0.184], [0.12, 0.138], [0.146, 0.058]], { fill: c, w, curved: true, seed: 34 })
      shape(g, [[d * 0.03, 0.082], [d * 0.15, 0.086], [d * 0.245, 0.058], [d * 0.24, 0.04], [d * 0.13, 0.05], [d * 0.02, 0.05]], { fill: c, w, curved: true, seed: 35 })
    },
    hard: (g, d, c, w) => {
      shape(g, [[-0.15, 0.06], [-0.13, 0.15], [-0.05, 0.196], [0.05, 0.196], [0.13, 0.15], [0.15, 0.06]], { fill: c, w, curved: true, seed: 36 })
      stroke(g, [[-0.185 + 0.02 * d, 0.058], [0.185 + 0.02 * d, 0.058]], { w: w * 1.5, seed: 37 })
      stroke(g, [[0.012 * d, 0.09], [0.012 * d, 0.196]], { w, seed: 38 })
    },
    brim: (g, d, c, w) => {
      shape(g, [[-0.1, 0.085], [-0.086, 0.2], [0, 0.182], [0.086, 0.2], [0.1, 0.085]], { fill: c, w, seed: 39 })
      shape(g, [[-0.215, 0.1], [-0.11, 0.076], [0.11, 0.076], [0.215, 0.1], [0.1, 0.112], [-0.1, 0.112]], { fill: c, w, curved: true, seed: 40 })
    },
    bow: (g, d, c, w) => {
      for (const n of [-1, 1]) shape(g, [[-d * 0.05, 0.15], [-d * 0.05 + n * 0.075, 0.2], [-d * 0.05 + n * 0.08, 0.13]], { fill: c, w, seed: 41 + n })
    },
  }
  const person = (g, world, p, t, things) => {
    const b = solve(world, p, t)
    const { m } = p
    const { color, wear = {}, back } = p.part
    const L = motion.L()
    const ink = back ? blend(L.mid, INK, 0.62) : INK
    const pale = blend(L.mid, INK, 0.3) // of somebody far away
    const far = back ? ink : blend(INK, L.far, LOOK.dim)
    const w = LOOK.limb * m * (wear.wide ? 1.1 : 1)
    const thin = LOOK.edge * m
    const main = color ?? '#ff5436'
    const second = wear.color ?? '#ffc531'
    const hairs = wear.hairs ?? '#3b2b4a'
    const own = back ? 0 : 0.65
    // what stands here casts dots, less the higher it is
    if (!back && p.part.shadow !== false) {
      const floor = b.l.rung || b.l.feet.some((f) => !f.down) ? p.part.floor ?? 0 : b.l.y
      const air = max(0, b.y - floor)
      const wide = (0.21 + (b.l.low ? 0.12 : 0)) * m * (1 - clamp(air * 0.9))
      if (wide > 0.03) dots(g, motion.round((b.x + b.head[0]) / 2, floor - 0.012, wide, 0.034 * m, 12), { color: INK, size: 0.024, from: [b.x, 9], to: [b.x, -300], most: 0.52, alpha: 0.5, curved: true })
    }
    const seed = p.seed * 30
    const arm = (n) => {
      const a = b.arms[n]
      stroke(g, limb(a.shoulder, a.elbow, a.hand), { w, color: n ? ink : far, seed: seed + n, rough: 0.7 })
      g.fillStyle = n ? ink : far
      g.beginPath()
      g.arc(a.hand[0], a.hand[1], LOOK.hand * m, 0, 7)
      g.fill()
    }
    const leg = (n) => {
      const l = b.legs[n]
      stroke(g, limb(l.hip, l.knee, l.ankle), { w, color: n ? ink : far, seed: seed + 4 + n, rough: 0.7 })
      stroke(g, [l.ankle, l.toe], { w: w * 1.25, color: n ? ink : far, seed: seed + 6 + n, rough: 0.4 })
    }
    const s = sign(b.dir) || 1
    arm(0)
    leg(0)
    if (wear.bag) put(g, b.hipAt[0] - s * 0.075 * m, b.hipAt[1] + 0.04 * m, -b.dir * 0.12 + 0.12 * (b.l.lean ?? 0), m, () => {
      shape(g, [[-0.075, -0.075], [0.075, -0.075], [0.08, 0.05], [-0.08, 0.05]], { fill: wear.bag, w: 0.021, seed: 51 })
      stroke(g, [[-0.08, 0.008], [0.08, 0.008]], { w: 0.018, seed: 52 })
    })
    leg(1)
    const plait = wear.hair === 'plait' ? trail(world, p, t, [b.head[0] - s * 0.13 * m, b.head[1] - 0.02 * m], 5, 0.26 * m, 0.5) : null
    if (plait) shape(g, ribbon(plait, 0.066 * m, 0.03 * m), { fill: hairs, w: thin, curved: true, seed: seed + 60, own })
    stroke(g, b.spine, { w: w * 1.08, color: ink, seed: seed + 9, rough: 0.6 })
    const garment = (pts, fill, n) => shape(g, pts, { fill: back ? pale : fill, line: ink, w: thin, seed: seed + n, own })
    const top = wear.top
    if (top === 'coat') garment(cloth(b, 0.105, 0.19, 0.12), main, 10)
    else if (top === 'dress') garment(cloth(b, 0.09, 0.235, 0.15), main, 10)
    else if (top === 'shirt') garment(cloth(b, 0.105, 0.115, 0), main, 10)
    else if (top === 'vest') {
      garment(cloth(b, 0.105, 0.12, 0), main, 10)
      stroke(g, b.spine.slice(1, 3).map(([x, y]) => [x - 0.05 * m, y]).concat(b.spine.slice(1, 3).reverse().map(([x, y]) => [x + 0.05 * m, y])).slice(1, 3), { w: thin * 1.4, color: PAPER, seed: seed + 11 })
    } else if (top === 'apron') {
      garment(cloth(b, 0.1, 0.18, 0.1), main, 10)
      const [q, r] = [b.spine[4], b.hipAt]
      garment(ribbon([[mix(r[0], q[0], 0.75) + s * 0.022 * m, mix(r[1], q[1], 0.75)], [r[0] + s * 0.032 * m, r[1]], [r[0] + s * 0.04 * m, r[1] - 0.075 * m]], 0.055 * m, 0.13 * m), PAPER, 12)
    } else if (top === 'tie') {
      garment(cloth(b, 0.105, 0.11, 0), PAPER, 10)
      const [q, r] = [b.spine[5], b.spine[1]]
      garment([[q[0] + s * 0.012 * m, q[1]], [q[0] + s * 0.034 * m, q[1] - 0.02 * m], [r[0] + s * 0.05 * m, r[1] + 0.03 * m], [r[0] + s * 0.03 * m, r[1]], [r[0] + s * 0.006 * m, r[1] + 0.03 * m]], main, 13)
    }
    if (wear.bag) stroke(g, [[b.spine[5][0] + s * 0.04 * m, b.spine[5][1]], [b.hipAt[0] - s * 0.06 * m, b.hipAt[1] + 0.08 * m]], { w: thin, color: ink, seed: seed + 15 })
    if (top === 'scarf') {
      const tail = trail(world, p, t, [b.neck[0] - s * 0.035 * m, b.neck[1] - 0.008 * m], 6, 0.27 * m)
      shape(g, ribbon(tail, 0.05 * m, 0.075 * m), { fill: main, line: ink, w: thin, seed: seed + 14, own: 0.85 })
    }
    if (wear.hair === 'long' && !back) put(g, b.head[0], b.head[1], b.turn, m, () => shape(g, [[-b.dir * 0.02, 0.1], [-b.dir * 0.17, 0.06], [-b.dir * 0.2, -0.13], [-b.dir * 0.13, -0.23], [-b.dir * 0.04, -0.17]], { fill: hairs, w: 0.021, curved: true, seed: 25, own }))
    const nk = b.neck
    put(g, b.head[0], b.head[1], b.turn, [m * (1 - b.sq * 0.6), m * (1 + b.sq)], () => {
      oval(g, 0, 0, HEAD, HEAD, { fill: back ? pale : wear.skin ?? LOOK.skin, line: ink, w: LOOK.head, seed: seed + 16, own: 0.7 })
      if (back) return
      face(g, b, p, t, ink, LOOK.head)
      if (wear.glasses) {
        const x = clamp(b.eyes[0], -1.2, 1.2) * 0.052 * b.dir
        const y = 0.012 + clamp(b.eyes[1], -1, 1) * 0.03
        for (const n of [-1, 1]) oval(g, x + n * 0.049, y, 0.04, 0.04, { fill: null, w: 0.015, seed: 53 + n })
        stroke(g, [[x - s * 0.088, y + 0.004], [-s * 0.145, y + 0.02]], { w: 0.015, seed: 55 })
      }
      if (wear.beard) shape(g, [[-0.128, -0.05], [-0.095, -0.15], [0, -0.196], [0.095, -0.15], [0.128, -0.05], [0.075, -0.093], [b.dir * 0.03, -0.1], [-0.075, -0.093]], { fill: hairs, w: 0.021, curved: true, seed: 56, own })
    })
    put(g, b.head[0], b.head[1], b.turn, m, () => {
      if (back) return wear.hat && HAT[wear.hat](g, b.dir, pale, 0.02, 0)
      const lag = clamp((b.neck[0] - body(world, p, t - 0.06, true).neck[0]) / 0.06 / m, -1.4, 1.4)
      if (wear.hair && HAIR[wear.hair]) HAIR[wear.hair](g, b.dir, hairs, 0.021)
      if (wear.hair === 'plait') HAIR.short(g, b.dir, hairs, 0.021)
      if (wear.hat) HAT[wear.hat](g, b.dir, second, 0.021, lag)
    })
    if (top === 'scarf') {
      const a = -b.dir * (b.l.lean ?? 0) * 0.6
      put(g, nk[0], nk[1] - 0.004 * m, a, m, () => shape(g, [[-0.066, -0.03], [0, -0.044], [0.066, -0.03], [0.07, 0.012], [0, 0.004], [-0.07, 0.012]], { fill: main, w: 0.021, curved: true, seed: 57, own: 0.85 }))
    }
    things()
    arm(1)
    return b
  }

  /** A mark beside the head, drawn in three strokes: '!', '?', 'sweat', 'lines' (a jolt), 'zzz'. */
  const mark = (g, t, parts, id, what, from, to, color = '#ff5436') => {
    if (t < from || t > to) return
    const world = motion.world(parts)
    const p = world.people.get(id)
    const b = body(world, p, t)
    const s = sign(b.dir) || 1
    const k = spring(t - from, 420, 20) * smooth((to - t) / 0.12)
    put(g, b.head[0], b.head[1], 0, p.m * max(0.001, k), () => {
      const w = 0.034
      if (what === '!') {
        stroke(g, [[s * 0.26, 0.2], [s * 0.29, 0.34]], { w, color, seed: 71 })
        stroke(g, [[s * 0.246, 0.135], [s * 0.247, 0.137]], { w: w * 1.2, color, seed: 72 })
      } else if (what === '?') {
        stroke(g, [[s * 0.19 - 0.035, 0.27], [s * 0.19, 0.31], [s * 0.19 + 0.04, 0.27], [s * 0.19 + 0.01, 0.225], [s * 0.19 + 0.004, 0.185]], { w, color, curved: true, seed: 73 })
        stroke(g, [[s * 0.19 + 0.002, 0.13], [s * 0.19 + 0.003, 0.131]], { w: w * 1.2, color, seed: 74 })
      } else if (what === 'sweat') {
        const fall = ((t - from) * 0.9) % 1
        put(g, -s * (0.17 + 0.03 * fall), 0.1 - 0.12 * fall, s * 0.35, 1 - 0.3 * fall, () => shape(g, [[0, 0.05], [0.026, -0.004], [0, -0.026], [-0.026, -0.004]], { fill: '#bfe6ff', w: 0.016, curved: true, seed: 75, own: 1 }))
      } else if (what === 'lines') [0.5, 1.05, 1.6, 2.15, 2.65].forEach((a, i) => stroke(g, [[cos(a) * 0.215, sin(a) * 0.215], [cos(a) * (0.29 + 0.02 * (i % 2)), sin(a) * (0.29 + 0.02 * (i % 2))]], { w: w * 0.8, color, seed: 76 + i }))
      else if (what === 'zzz') [0, 1, 2].forEach((i) => {
        const q = (((t - from) * 0.45 + i / 3) % 1)
        put(g, -s * (0.12 + 0.2 * q), 0.16 + 0.3 * q, 0.2, 0.5 + q * 0.7, () => stroke(g, [[-0.03, 0.03], [0.03, 0.03], [-0.03, -0.03], [0.03, -0.03]], { w: w * 0.7, color, seed: 82 + i }))
      })
    })
  }
  /** Dust where a foot or a thing came down `s` seconds ago. */
  const puff = (g, x, y, s, hard = 1) => {
    if (s <= 0 || s > 0.5) return
    const k = out(s / 0.5)
    for (const n of [-1, 1]) for (const i of [0, 1, 2]) {
      const r = (0.03 + 0.016 * i) * hard * (1 - into(s / 0.5, 2))
      if (r > 0.004) oval(g, x + n * (0.09 + (0.09 + 0.09 * i) * k) * hard, y + 0.02 + (0.015 + 0.05 * i * k) * hard, r, r, { fill: PAPER, w: 0.013, seed: 90 + i + n })
    }
  }

  /** Dry brush marks behind what goes fast. path(s): where it was at s; r: half its height; ways: which side marks, -1 to 1. */
  const streaks = (g, path, t, r, ways, color) => {
    const [a, b] = [path(t), path(t - 0.05)]
    const v = hypot(a[0] - b[0], a[1] - b[1]) / 0.05
    const k = clamp((v - 1.2) / 0.7)
    if (!k) return
    const [nx, ny] = [-(a[1] - b[1]) / v / 0.05, (a[0] - b[0]) / v / 0.05]
    ways.forEach((n, i) => {
      const pts = [0.08, 0.11, 0.14, 0.17 + 0.03 * (i % 2)].map((s) => { const p = path(t - s); return [p[0] + nx * n * r, p[1] + ny * n * r] })
      g.globalAlpha = 0.8 * k
      stroke(g, pts, { w: 0.017, color, seed: 130 + i, rough: 0.6 })
      g.globalAlpha = 1
    })
  }

  Object.assign(motion, {
    /** All people and things of the Scene. only: ids to draw now, for a thing or person that belongs on another layer. */
    people(g, t, parts, only) {
      const world = motion.world(parts)
      const want = (id) => parts[id].on && (!only || only.includes(id))
      const drawThing = (thing, { at, turn }) => put(g, at[0], at[1], turn, 1, () => motion.thing(g, thing.part, thing.w, thing.h, t))
      const spots = new Map([...world.things.values()].filter((v) => parts[v.id].on).map((v) => [v.id, locate(world, v.id, t)]))
      for (const [id, v] of spots) if (!v.who && want(id)) streaks(g, (s) => locate(world, id, s).at, t, world.things.get(id).h * 0.42, [-0.9, 0.1, 0.9], INK)
      for (const p of world.people.values()) if (want(p.id) && !p.part.back) streaks(g, (s) => { const l = legsAt(p, s); return [l.x, p.start.y] }, t, p.m, [0.3, 0.46, 0.66].map((v) => v * (sign(dirAt(p, t)) || 1)), INK)
      for (const [id, v] of spots) if (!v.who && !world.things.get(id).part.front && want(id)) drawThing(world.things.get(id), v)
      for (const p of world.people.values()) {
        if (want(p.id)) person(g, world, p, t, () => { for (const [id, v] of spots) if (v.who === p) drawThing(world.things.get(id), v) })
      }
      for (const [id, v] of spots) if (!v.who && world.things.get(id).part.front && want(id)) drawThing(world.things.get(id), v)
    },
    mark, puff, HATS: Object.keys(HAT), HAIRS: [...Object.keys(HAIR), 'plait'], TOPS: ['scarf', 'shirt', 'coat', 'dress', 'apron', 'vest', 'tie'],
  })
})()
