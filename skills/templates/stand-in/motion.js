// The motion helper of this Style. A Scene loads it after kc-parts.js and before its own script. Each move takes a Part as
// kcParts gives it to the drawing, with its words, place, size, colour, times and easing, so what the user changes by hand shows. Its font is found beside this file, wherever that is.
const motion = (() => {
  const here = document.currentScript.src
  const font = new FontFace('Style Sans', `url("${new URL('fonts/geist-latin.woff2', here).href}")`, { weight: '100 900' })
  document.fonts.add(font)

  /** How far a Part is in at t, over 0.5 s: on this Style's own curve for 'settle', on KapeCut's for an ease the user picked. */
  const enter = (part, t) => (part.ease === 'settle' && part.on ? 1 - (1 - Math.min(1, (t - part.from) / 0.5)) ** 4 : part.enter(0.5))

  let size // the Design size, once page() has read it
  /** The Scene's canvas at ?scale=. W, H: the Design size. S: its short side, to size by, so a layout holds in every format. */
  const page = () => {
    const c = document.getElementById('c')
    const [W, H] = (size = [c.width, c.height])
    const asked = Number(new URLSearchParams(location.search).get('scale'))
    const scale = asked > 0 ? asked : 1
    c.width = 2 * Math.round((W * scale) / 2)
    c.height = 2 * Math.round((H * scale) / 2)
    const g = c.getContext('2d')
    g.scale(scale, scale)
    return { g, W, H, S: Math.min(W, H) }
  }

  /** The ground, first in each Frame: an empty picture, and a light Part's colour all over it while the Part is there. */
  const ground = (g, t, part) => {
    g.clearRect(0, 0, ...size)
    g.fillStyle = part.color
    if (part.on) g.fillRect(0, 0, ...size)
  }

  /** Words that rise into their box as they fade in, from its left edge and in the middle of its height. Too long for it, they get smaller. */
  const words = (g, t, part) => {
    const k = enter(part, t)
    g.globalAlpha = Math.min(1, k)
    g.fillStyle = part.color
    const font = (px) => (g.font = `600 ${px}px 'Style Sans'`)
    font(part.size)
    const px = part.size * Math.min(1, part.w / g.measureText(part.text).width)
    font(px)
    g.fillText(part.text, part.x, part.y + part.h / 2 + px * (0.36 + (1 - k) * 0.5))
    g.globalAlpha = 1
  }

  /** A block that opens from its left edge. */
  const block = (g, t, part) => {
    g.fillStyle = part.color
    g.fillRect(part.x, part.y, part.w * enter(part, t), part.h)
  }

  /** With ?t= in the URL the Scene draws that one Frame by itself, for a still check. */
  const still = () => {
    const t = new URLSearchParams(location.search).get('t')
    if (t !== null) window.ready.then(() => window.renderAt(Number(t)), (e) => (document.body.textContent = `window.ready failed: ${e}`))
  }

  return { ready: font.load(), page, ground, words, block, still }
})()
