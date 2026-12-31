// Whether a Scene keeps to the film's Brand (ADR 0041): its fonts, and its logo as it is. KapeCut and check-scenes.mjs both run this file.
// Its types are in src/renderer/brand/kept.ts.

/**
 * Writes down in which fonts a page draws words and how it draws the files of a logo, on every canvas of it. It runs in the page before the Scene's own scripts, sent there
 * as text, so it names nothing from out here. take: all since the last time.
 * shortcut: a logo drawn on a canvas of the page's own is looked at there, not where that canvas goes.
 */
export function watchBrand(win) {
  let [fonts, logos] = [new Map(), new Map()]
  const round = (n) => Math.round(n * 1000) / 1000
  const text = (g, [said]) => {
    const words = String(said).trim()
    if (!words || !g.globalAlpha) return
    // The first name in the font, as the browser gives it back: `800 60px "Archivo Black", sans-serif`
    const family = /px(?:\/\S+)?\s+(?:"([^"]+)"|([^,]+))/.exec(g.font)
    const name = (family?.[1] ?? family?.[2] ?? '').trim()
    if (!fonts.has(name)) fonts.set(name, words.slice(0, 40))
  }
  const image = (g, [picture, ...n]) => {
    const file = /\/((?:brand|footage|from-web)\/[^?#]*logo[^?#]*)/i.exec(decodeURIComponent(picture?.currentSrc || picture?.src || ''))?.[1]
    if (!file || !g.globalAlpha) return
    const [wide, high] = [picture.naturalWidth, picture.naturalHeight]
    const [sw, sh, w, h] = n.length === 8 ? [n[2], n[3], n[6], n[7]] : [wide, high, n[2] ?? wide, n[3] ?? high]
    const m = g.getTransform()
    const [across, down] = [Math.hypot(m.a, m.b) * w, Math.hypot(m.c, m.d) * h].map(Math.abs)
    const has = logos.get(file) ?? logos.set(file, { file, cut: false, off: 1 }).get(file)
    if (Math.abs(sw) < wide * 0.98 || Math.abs(sh) < high * 0.98) has.cut = true
    // A few pixels are no shape yet: one that grows out of nothing
    if (across < 8 || down < 8) return
    const off = across / down / (Math.abs(sw) / Math.abs(sh))
    if (Math.abs(Math.log(off)) > Math.abs(Math.log(has.off))) has.off = round(off)
  }
  for (const { prototype } of [win.CanvasRenderingContext2D, win.OffscreenCanvasRenderingContext2D].filter(Boolean))
    for (const [name, see] of [['fillText', text], ['strokeText', text], ['drawImage', image]]) {
      const own = prototype[name]
      prototype[name] = function (...args) {
        own.apply(this, args)
        try {
          see(this, args)
        } catch {} // the page draws on, whatever is not understood of it
      }
    }
  return {
    take: () => {
      // A name alone draws in some other font: each has to be there too
      const there = [...win.document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family.replace(/^["']|["']$/g, ''))
      const drawn = { fonts: [...fonts].map(([family, words]) => ({ family, words, there: there.includes(family) })), logos: [...logos.values()] }
      ;[fonts, logos] = [new Map(), new Map()]
      return drawn
    },
  }
}

const OWN = 'Leave it when the user asked for that'
const same = (a, b) => a.toLowerCase() === b.toLowerCase()
/** What the check needs of brand.json, whatever it holds. null: no Brand. */
export function brandIn(json) {
  const fonts = [json?.fonts?.headline?.family, json?.fonts?.text?.family].filter((f) => typeof f === 'string')
  return fonts.length ? { fonts: [...new Set(fonts)], logos: [json.logos?.dark?.file, json.logos?.light?.file].filter((f) => typeof f === 'string').map((f) => `brand/${f}`) } : null
}
/** What a Scene has that is not the Brand's. drawn: of watchBrand. parts: window.PARTS. theirs: the fonts of captions and those the user set by hand. */
export function brandFaults(brand, drawn, parts, theirs = []) {
  const others = theirs.map((f) => f.split(',')[0].replace(/["']/g, '').trim())
  const wrong = []
  for (const { family, words, there } of drawn.fonts) {
    if (others.some((f) => same(f, family))) continue
    if (!brand.fonts.some((f) => same(f, family))) wrong.push(`“${words}” is in ${family}, and the Brand's fonts are ${brand.fonts.join(' and ')}. ${OWN}`)
    else if (!there) wrong.push(`“${words}” asks for ${family}, but the page does not load it: put <script src="brand/fonts.js"></script> before its script and brandFonts in window.ready`)
  }
  for (const { file, cut, off } of drawn.logos) {
    if (cut) wrong.push(`The logo ${file} is cut: draw all of it`)
    if (Math.abs(Math.log(off)) > Math.log(1.03)) wrong.push(`The logo ${file} is stretched, ${off > 1 ? off.toFixed(2) : (1 / off).toFixed(2)} times too ${off > 1 ? 'wide' : 'high'}: keep its own proportions`)
  }
  const named = parts.find((p) => /logo/i.test(`${p.id ?? ''} ${p.label ?? ''}`))
  if (brand.logos.length && named && !drawn.logos.length) wrong.push(`“${named.label ?? named.text ?? named.id}” is a logo that was drawn anew: draw the file ${brand.logos.join(' or ')} in its place. ${OWN}`)
  return wrong
}
/** Of the whole film: its logo has to be in one Scene. drawn: the files of all of them, and those that lie over the film. */
export const logoMissing = (brand, drawn) => (brand.logos.length && !drawn.some((f) => /logo/i.test(f)) ? `The Brand's logo is nowhere in the film. Show the file ${brand.logos.join(' or ')} in the last Scene, and no drawing of it. ${OWN}` : undefined)
