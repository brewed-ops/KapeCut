// The motion helper of this Style. A Scene loads it before its own script and calls motion.<name>; everything comes from
// Scene time t, so the same t always gives the same picture. Its font is found beside this file, wherever that is.
const motion = (() => {
  const here = document.currentScript.src
  const font = new FontFace('Style Sans', `url("${new URL('fonts/geist-latin.woff2', here).href}")`, { weight: '100 900' })
  document.fonts.add(font)

  const clamp = (x) => Math.min(1, Math.max(0, x))
  /** 0 before start, 1 after start + dur, arriving fast and stopping without shooting past (ease 'settle' in PARTS). */
  const settle = (t, start, dur = 0.5) => 1 - (1 - clamp((t - start) / dur)) ** 4

  /** The Scene's canvas at ?scale=. W, H: the Design size. S: its short side, to size by, so a layout holds in every format. */
  const page = () => {
    const c = document.getElementById('c')
    const [W, H] = [c.width, c.height]
    const asked = Number(new URLSearchParams(location.search).get('scale'))
    const scale = asked > 0 ? asked : 1
    c.width = 2 * Math.round((W * scale) / 2)
    c.height = 2 * Math.round((H * scale) / 2)
    const g = c.getContext('2d')
    g.scale(scale, scale)
    return { g, W, H, S: Math.min(W, H) }
  }

  /** Text that rises into its place as it fades in. x, y: its left end and baseline at rest. */
  const words = (g, t, { text, x, y, size, color, weight = 600, start }) => {
    const k = settle(t, start)
    g.globalAlpha = k
    g.fillStyle = color
    g.font = `${weight} ${size}px 'Style Sans'`
    g.fillText(text, x, y + (1 - k) * size * 0.5)
    g.globalAlpha = 1
  }

  /** A block that opens from its left edge. */
  const block = (g, t, { x, y, w, h, color, start }) => {
    g.fillStyle = color
    g.fillRect(x, y, w * settle(t, start), h)
  }

  /** With ?t= in the URL the Scene draws that one Frame by itself, for a still check. */
  const still = () => {
    const t = new URLSearchParams(location.search).get('t')
    if (t !== null) window.ready.then(() => window.renderAt(Number(t)), (e) => (document.body.textContent = `window.ready failed: ${e}`))
  }

  return { ready: font.load(), clamp, settle, page, words, block, still }
})()
