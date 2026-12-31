// The place of this story: the last car of a night train. Loaded after motion.js.
const train = (() => {
  const { read, put, plane, glow } = night
  /** Who rides here. Take over all of it: the same person in every Scene. */
  const SOL = { hat: 'goggles', badge: 'rescue', capColor: '#27314c', coat: '#913d36', shade: '#4b2635', trim: '#eabc76', skin: '#ead6b8', hair: '#3a2625', glove: '#cfb687' }
  const RIGHT = [876, 80, 616, 540]
  const LEFT = [86, 91, 610, 510]
  /**
   * The whole Frame. ride: seconds the train has gone at t 0 of the Scene, so that the city goes on through every cut.
   * outside: { x, y, alpha } the one who runs beside the right window; other: the same for the left one. blind: how far the shade is up, -501 to 0.
   */
  const draw = (g, t, p, { ride = 0, act, lamp: rows, outside, other, blind = -501, knock = [] }) => {
    const cam = night.shot(t, p)
    for (const k of knock) { const [x, y] = night.shake(t - k, 3); cam[0] += x; cam[1] += y }
    const s = ride + t
    night.start('#191627')
    plane(cam, 0.8, () => put('city', -150 - 64 * s, 0))
    plane(cam, 0.91, () => put('tunnel', -225 * s, 0))
    const lamp = night.lamp(p.lamp, rows, t)
    const sol = night.pose(p.sol, SOL, act, t, { near: lamp.grip })
    plane(cam, 1, () => {
      if (outside) for (const n of ['visitor', 'eyes']) put(n, 974 + outside.x, 50 + outside.y, { alpha: outside.alpha, clip: RIGHT })
      // the wall goes on above and below, for 9:16
      const { art } = night
      g.drawImage(art.carriage, 0, 0, art.carriage.width, 8, 0, -420, 1660, 424)
      g.drawImage(art.carriage, 0, art.carriage.height - 24, art.carriage.width, 20, 0, 970, 1660, 420)
      put('carriage', 0, 0)
      for (const [y, h, a, b] of [[-420, 430, '#0b0a18f5', '#0b0a1800'], [900, 490, '#0b0a1800', '#0b0a18f0']]) {
        const c = g.createLinearGradient(0, y, 0, y + h)
        c.addColorStop(0, a)
        c.addColorStop(1, b)
        g.fillStyle = c
        g.fillRect(0, y, 1660, h)
      }
      put('blind', 871, 84 + blind, { clip: [868, 84, 632, 533] })
      if (other) put('newvisitor', 103 + other.x, 78 + other.y, { alpha: other.alpha, clip: LEFT })
      put('shadow', 450 + sol.x - 620, 805)
      put('switch', 839, 381)
      night.person(sol, t, 'body')
      night.lampArt(lamp)
      night.person(sol, t, 'front')
      glow(lamp.at, 255, lamp.light)
    })
    plane(cam, 1.18, () => { put('seat0', -203, 472); put('seat0', 1388, 472) })
    night.finish(p)
  }
  /** One of the two outside, from rows [[t, x, y, alpha]]. */
  const seen = (rows, t) => { const [x, y, alpha] = read(rows, t, true); return { x, y, alpha } }
  return { draw, seen, SOL }
})()
