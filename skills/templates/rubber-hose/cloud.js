// The little grey cloud: it rains, it sulks, it points, it spins itself into a storm.
const cloud = (() => {
  const { INK, WHITE, path, oval, hose, put, ink } = motion
  const LOBES = [[-6, -46, 66], [-80, -16, 46], [-130, 24, 42], [-66, 42, 40], [2, 42, 52], [72, 44, 40], [80, -20, 54], [136, 26, 42], [0, 10, 66]]
  const LOOK = {
    grey: { base: '#acb2b1', low: '#868e8f', line: '#5d6566' },
    dark: { base: '#4d5053', low: '#393b3f', line: '#2b2d30' },
  }
  const body = (g, { base, low, line }, puff, spread = 1) => {
    const all = (r) => {
      g.beginPath()
      LOBES.forEach(([x, y, q], i) => {
        const k = q * (1 + puff * 0.03 * Math.sin(i * 2.4 + puff * 5)) + r
        g.moveTo(x * spread + k, y)
        g.arc(x * spread, y, k, 0, 7)
      })
    }
    all(1.6)
    g.fillStyle = line
    g.fill()
    all(-1.6)
    g.fillStyle = low
    g.fill()
    g.save()
    g.clip()
    g.translate(0, -13) // the light side: the same lobes, a little higher, soft
    all(-3)
    g.fillStyle = base
    g.shadowColor = base
    g.shadowBlur = 7
    g.fill()
    g.restore()
    // where one lobe goes behind the next
    path(g, `M${-58 * spread} -62Q${-66 * spread} -50 ${-54 * spread} -40M${56 * spread} -66Q${66 * spread} -54 ${58 * spread} -42M${-104 * spread} 58Q${-92 * spread} 62 ${-84 * spread} 54M${100 * spread} 60Q${88 * spread} 66 ${80 * spread} 58`, null, 2.6, line)
  }
  const eyes = (g, shut) => {
    if (shut) {
      path(g, 'M-62 -14L-34 -4L-60 4M22 -22L-8 -4L22 4M-20 -26L-18 -12', null, 4)
      return
    }
    for (const [x, y, rx, ry, turn, cut] of [[-52, -14, 18, 32, -0.15, 0.45], [0, -20, 21, 37, 0.12, -0.62]]) {
      g.save()
      g.beginPath() // the brow cuts the eye off
      g.moveTo(x - 60, y - 32 - 60 * Math.tan(cut) * 0.4)
      g.lineTo(x + 60, y - 32 + 60 * Math.tan(cut) * 0.9 + (cut < 0 ? 14 : -6))
      g.lineTo(x + 60, y + 90)
      g.lineTo(x - 60, y + 90)
      g.clip()
      oval(g, x, y, rx, ry, turn, WHITE, 3)
      oval(g, x - 5, y + 8, 8.5, 15, turn, INK)
      path(g, `M${x - 5} ${y + 10}L${x - 18} ${y + 20}L${x - 18} ${y + 9}Z`, WHITE)
      g.restore()
    }
    path(g, 'M-78 -46Q-56 -44 -30 -14M36 -52Q8 -52 -16 -16', null, 5)
    path(g, 'M-28 -28L-26 -40M-20 -30L-18 -40', null, 2.4)
  }
  const MOUTHS = {
    smirk: (g) => path(g, 'M-34 36Q-6 50 26 26M18 20Q30 22 32 34M-12 52Q0 58 10 50', null, 3),
    frown: (g) => path(g, 'M-20 50Q14 18 60 30M56 26Q66 30 64 38', null, 3.4),
    shout: (g) => {
      path(g, 'M-26 34Q14 34 36 14Q42 34 34 44Q0 54 -20 58Q-28 46 -26 34Z', INK, 3)
      path(g, 'M-24 36Q14 34 34 18L34 27Q8 42 -22 44Z', WHITE, 2)
      path(g, 'M-8 36L-7 42M8 32L9 38M21 26L23 33', null, 2)
      path(g, 'M-6 51Q12 42 28 44L22 47Q4 52 -6 53Z', '#8f8d88')
      path(g, 'M-34 32Q-32 28 -24 30M40 10Q46 22 42 38', null, 2.6)
    },
  }
  /** face: '', 'smirk', 'frown', 'shout'. spin: 0 to 1, how much of it has become a storm. */
  const draw = (g, x, y, s, f, { look = 'grey', face = '', shut = false, halo = 0, haloTurn = 0.08, spin = 0, turn = 0, spread = 1, stretch = 1 }) =>
    put(g, x, y, turn, [s / stretch, s * stretch], () => {
      if (spin) storm(g, f, spin)
      body(g, LOOK[look], Math.sin(f / 9), spread)
      if (halo) put(g, 0, -168 + 3 * Math.sin(f / 7), haloTurn, halo, () => {
        oval(g, 0, 0, 68, 16, 0, null, 17, 'rgba(240,236,190,0.25)')
        oval(g, 0, 0, 68, 16, 0, null, 11, '#aaa683')
        oval(g, 0, 0, 68, 16, 0, null, 7.5, '#efecc8')
      })
      if (!face) return
      eyes(g, shut)
      path(g, 'M-44 18Q-30 8 -20 14Q-14 24 -24 32Q-36 36 -42 28', LOOK[look].base, 3)
      MOUTHS[face](g)
    })
  /** The storm under it: flat turns of wind, each a little beside the last, running round. */
  const storm = (g, f, k) => {
    for (let i = 11; i >= 0; i--) {
      const p = i / 11
      if (p > k * 1.1) continue
      const y = 34 + p * 200
      const w = (158 * (1 - p) ** 0.75 + 24 + 14 * motion.hash(i)) * (0.75 + 0.25 * k)
      const x = 24 + p * 44 + Math.sin(f * 0.9 + i * 1.3) * 7
      put(g, x, y, -0.16 + 0.1 * Math.sin(i * 2.3 + f * 0.5), 1, () => {
        oval(g, 0, 0, w, 15 + 9 * motion.hash(i + 3) - p * 8, 0, i % 2 ? '#98a1a3' : '#acb4b3', 2.2, '#626b6d')
        for (let j = 0; j < 3; j++) {
          const a = f * 0.75 + i * 1.9 + j * 2.1
          g.beginPath()
          g.ellipse(0, 1, w * (0.94 - j * 0.16), 11 - p * 4, 0, a, a + 1.5)
          ink(g, 2.2, j === 1 ? '#c9cdcd' : '#6b7177')
        }
        g.beginPath() // a wisp that flies out
        g.ellipse(0, 0, w + 26, 24 - p * 6, 0, f * 0.8 + i, f * 0.8 + i + 0.9)
        ink(g, 2.4, '#7b8187')
      })
    }
  }
  /** An arm of the cloud, thicker than the figure's, and its glove. */
  const arm = (g, a, b, c, kind, turn, s, w = 15, flip = 1) => {
    hose(g, a, b, c, w)
    figure.hand(g, kind, c[0] + Math.cos(turn) * 26 * s, c[1] + Math.sin(turn) * 26 * s, turn, s, flip)
  }
  return { draw, arm, storm }
})()
