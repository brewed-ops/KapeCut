// What KapeCut reads from a page on the web for the AI (ADR 0037). These run in the page, in a world its own scripts do not see, so they name nothing from out here.

export type Picture = { address: string; kind: 'logo' | 'icon' | 'photo' | 'shared'; alt?: string; w?: number; h?: number }
export type PageRead = { title: string; says: string; text: string; links: { address: string; text: string }[]; pictures: Picture[]; drawn: { svg: string; w: number; h: number }[]; colours: string[]; fonts: string[]; fontFiles: string[]; height: number }

/** Goes down the page once and back, so that what comes in late is there. */
export async function scrollThrough(): Promise<void> {
  const step = innerHeight * 0.9
  for (let y = 0, n = 0; n < 14 && y < document.documentElement.scrollHeight; y += step, n++) {
    scrollTo({ top: y, behavior: 'instant' })
    await new Promise((r) => setTimeout(r, 120))
  }
  scrollTo({ top: 0, behavior: 'instant' })
  await new Promise((r) => setTimeout(r, 250))
}

export function readPage(): PageRead {
  const short = (text: string | null | undefined, most: number) => (text ?? '').replace(/\s+/g, ' ').trim().slice(0, most)
  const meta = (name: string) => document.querySelector<HTMLMetaElement>(`meta[property="${name}"], meta[name="${name}"]`)?.content ?? ''
  const full = (address: string) => {
    try {
      const url = new URL(address, document.baseURI)
      return /^https?:$/.test(url.protocol) ? url.href : ''
    } catch {
      return ''
    }
  }
  const seen = (el: Element) => el.checkVisibility({ opacityProperty: true, visibilityProperty: true })

  const links = new Map<string, string>()
  for (const a of document.querySelectorAll<HTMLAnchorElement>('a[href]')) {
    const address = full(a.href).split('#')[0]
    const text = short(a.innerText || a.getAttribute('aria-label') || a.querySelector('img')?.alt, 100)
    if (address && !links.get(address)) links.set(address, text)
  }

  const isLogo = (el: Element) => {
    const home = el.closest('a')?.getAttribute('href')
    const words = [el.id, el.getAttribute('class'), el.getAttribute('alt'), el.getAttribute('aria-label'), el.getAttribute('src'), el.parentElement?.getAttribute('class'), el.parentElement?.id].join(' ')
    return /logo|wordmark|brand-?mark/i.test(words) || (!!el.closest('header, nav') && !!home && (home === '/' || full(home).replace(/\/$/, '') === location.origin))
  }
  const pictures = new Map<string, Picture>()
  const add = (address: string, more: Omit<Picture, 'address'>) => {
    const at = full(address)
    if (at && !pictures.has(at)) pictures.set(at, { address: at, ...more })
  }
  add(meta('og:image') || meta('twitter:image'), { kind: 'shared', alt: short(meta('og:image:alt'), 150), w: Number(meta('og:image:width')) || undefined, h: Number(meta('og:image:height')) || undefined })
  for (const img of document.images) {
    const [w, h] = [img.naturalWidth, img.naturalHeight]
    const kind = isLogo(img) ? 'logo' : Math.max(w, h, img.width, img.height) <= 96 ? 'icon' : 'photo'
    if (w > 1 || h > 1 || kind === 'logo') add(img.currentSrc || img.src, { kind, alt: short(img.alt, 150), w, h })
  }
  for (const link of document.querySelectorAll<HTMLLinkElement>('link[rel~="icon"], link[rel="apple-touch-icon"], link[rel="mask-icon"]')) {
    const [w, h] = (link.getAttribute('sizes') ?? '').split('x').map(Number)
    add(link.href, { kind: 'icon', alt: link.rel, ...(w > 0 && h > 0 && { w, h }) })
  }

  /** A logo that is drawn in the page itself, as a file of its own. */
  const alone = (svg: SVGSVGElement) => {
    const box = svg.getBoundingClientRect()
    const copy = svg.cloneNode(true) as SVGSVGElement
    const [theirs, ours] = [svg.querySelectorAll('*'), copy.querySelectorAll<SVGElement>('*')]
    if (theirs.length > 400) return []
    theirs.forEach((el, i) => {
      const { fill, stroke } = getComputedStyle(el) // the page's own rules do not come along
      if (!/^url/.test(fill)) ours[i].style.fill = fill
      if (!/^url/.test(stroke)) ours[i].style.stroke = stroke
    })
    const parts = new Set([...copy.querySelectorAll('use')].map((u) => u.getAttribute('href') ?? u.getAttribute('xlink:href') ?? '').filter((id) => id.length > 1 && id.startsWith('#')))
    for (const id of parts) if (!copy.querySelector(`#${CSS.escape(id.slice(1))}`)) {
      const part = document.getElementById(id.slice(1))
      if (part) copy.prepend(part.cloneNode(true))
    }
    copy.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
    copy.style.color = getComputedStyle(svg).color
    copy.setAttribute('width', String(Math.round(box.width)))
    copy.setAttribute('height', String(Math.round(box.height)))
    if (!copy.hasAttribute('viewBox') && !copy.querySelector('symbol')) copy.setAttribute('viewBox', `0 0 ${Math.round(box.width)} ${Math.round(box.height)}`)
    const text = new XMLSerializer().serializeToString(copy)
    return text.length < 200_000 ? [{ svg: text, w: Math.round(box.width), h: Math.round(box.height) }] : []
  }
  const drawn = [...document.querySelectorAll('svg')].filter((svg) => seen(svg) && isLogo(svg) && svg.getBoundingClientRect().width >= 16).slice(0, 4).flatMap(alone)

  // How it looks: what fills the most of it, and what most of its words are in
  const pen = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true })!
  const hex = (colour: string) => {
    pen.clearRect(0, 0, 1, 1)
    pen.fillStyle = colour
    pen.fillRect(0, 0, 1, 1)
    const [r, g, b, a] = pen.getImageData(0, 0, 1, 1).data
    return a < 200 ? '' : `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`
  }
  const [fills, inks, faces] = [new Map<string, number>(), new Map<string, number>(), new Map<string, number>()]
  const more = (to: Map<string, number>, name: string, n: number) => void (name && to.set(name, (to.get(name) ?? 0) + n))
  const most = (of: Map<string, number>, n: number) => [...of].sort((a, b) => b[1] - a[1]).slice(0, n).map(([name]) => name)
  for (const el of [...document.querySelectorAll('html, body, body *')].slice(0, 4000)) {
    const box = el.getBoundingClientRect()
    if (!box.width || !box.height) continue
    const style = getComputedStyle(el)
    more(fills, hex(style.backgroundColor), Math.min(box.width * box.height, 2e6) * (el.matches('button, [role="button"], a') ? 20 : 1)) // a button has the colour that stands for them
    const words = [...el.childNodes].reduce((n, c) => n + (c.nodeType === 3 ? c.nodeValue!.trim().length : 0), 0)
    if (words) more(inks, hex(style.color), words), more(faces, style.fontFamily.split(',')[0].replace(/["']/g, '').trim(), words)
  }
  return {
    title: short(document.title || meta('og:title'), 300),
    says: short(meta('description') || meta('og:description'), 500),
    text: (document.body.innerText ?? '').replace(/[^\S\n]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim().slice(0, 40_000),
    links: [...links].map(([address, text]) => ({ address, text })).slice(0, 400),
    pictures: [...pictures.values()].slice(0, 300),
    drawn,
    colours: [...new Set([hex(meta('theme-color') || 'transparent'), ...most(fills, 5), ...most(inks, 3)])].filter(Boolean),
    fonts: most(faces, 4),
    fontFiles: performance.getEntriesByType('resource').map((r) => r.name).filter((name) => /^https?:[^?#]+\.(woff2?|ttf|otf)([?#]|$)/i.test(name)).slice(0, 12),
    height: document.documentElement.scrollHeight,
  }
}
