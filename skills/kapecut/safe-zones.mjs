// What each app covers of a 9:16 film with its own buttons and captions. The only place these numbers are: KapeCut
// (src/renderer/zone/zone.ts), check-scenes.mjs and the Agent (SKILL.md) all read this file (ADR 0012). No imports here.
//
// Px from each edge at 1080 x 1920; scale them for another 9:16 Design size. The platforms publish them for ads and give
// none for a normal post, so they are a guide. With several platforms, take the largest number on each side.
// lower: from y `from` down to the bottom, the right side covers `right` instead.
// secondHand: not read on the platform's own page yet.

export const PLATFORMS = [
  {
    id: 'tiktok',
    name: 'TikTok',
    top: 240, bottom: 660, left: 120, right: 120,
    lower: { from: 840, right: 300 },
    source: "TikTok's In-Feed ad template (720 x 1280), measured: https://ads.tiktok.com/help/article/tiktok-auction-in-feed-ads",
    date: '2026-12-29',
  },
  {
    id: 'instagram-reels',
    name: 'Instagram Reels',
    top: 269, bottom: 672, left: 65, right: 65,
    source: "Meta's ads guide, 14% top, 35% bottom, 6% each side: https://www.facebook.com/business/ads-guide/update/video/instagram-reels",
    date: '2026-12-29',
  },
  {
    id: 'facebook-reels',
    name: 'Facebook Reels',
    top: 269, bottom: 672, left: 65, right: 65,
    source: "Second-hand, the same as Instagram Reels: Meta's own Facebook Reels page did not open. Check it again",
    date: '2026-12-29',
    secondHand: true,
  },
  {
    id: 'youtube-shorts',
    name: 'YouTube Shorts',
    top: 288, bottom: 672, left: 48, right: 192,
    source: "Google's vertical video overlay file, measured: https://support.google.com/google-ads/answer/13547298",
    date: '2026-12-29',
  },
]

// Apps for a wide film. They show it whole, with nothing over it that has published numbers: no safe zone.
export const WIDE_PLATFORMS = [{ id: 'youtube', name: 'YouTube' }]

const [W, H] = [1080, 1920]

/** Whether a Design size { w, h } is 9:16: the only shape these apps show full screen. */
export const isNineSixteen = ({ w, h }) => Math.abs(w / h - W / H) < 0.005

/** project.json's `platforms`, checked, each once and in the order above, the wide ones last. Throws a message fit to show the user. */
export function readPlatforms(list) {
  const ids = [...PLATFORMS, ...WIDE_PLATFORMS].map((p) => p.id)
  if (!Array.isArray(list) || !list.every((id) => ids.includes(id))) throw new Error(`project.json: "platforms" must be a list of ${ids.join(', ')}`)
  return ids.filter((id) => list.includes(id))
}

/**
 * What all the platforms `ids` leave free, as boxes { x, y, w, h } in Design size pixels from the top down, each right
 * under the one before. None without a platform, or for a film that is not 9:16.
 */
export function freeArea(ids, size) {
  const on = PLATFORMS.filter((p) => ids.includes(p.id))
  if (!on.length || !isNineSixteen(size)) return []
  const most = (of) => Math.max(...on.map(of))
  const [top, bottom, left] = [most((p) => p.top), H - most((p) => p.bottom), most((p) => p.left)]
  const steps = on.flatMap((p) => (p.lower ? [p.lower.from] : [])).filter((y) => y > top && y < bottom)
  const cuts = [...new Set([top, ...steps, bottom])].sort((a, b) => a - b)
  const [kx, ky] = [size.w / W, size.h / H]
  return cuts.slice(1).map((end, i) => {
    const y = cuts[i]
    const right = W - most((p) => (p.lower && y >= p.lower.from ? p.lower.right : p.right))
    return { x: left * kx, y: y * ky, w: (right - left) * kx, h: (end - y) * ky }
  })
}

/** The platforms among `ids` that cover some of `box` (Design size pixels), each { name, sides }. Empty: it is all free. */
export function covered(box, ids, size) {
  const slack = 0.5 // px: a box scaled from 1080 x 1920 may be a fraction over
  return PLATFORMS.filter((p) => ids.includes(p.id)).flatMap((p) => {
    const free = freeArea([p.id], size)
    if (!free.length) return []
    const [first, last] = [free[0], free[free.length - 1]]
    const beside = free.filter((r) => box.y < r.y + r.h - slack && box.y + box.h > r.y + slack)
    const sides = [
      box.y < first.y - slack && 'top',
      box.y + box.h > last.y + last.h + slack && 'bottom',
      beside.some((r) => box.x < r.x - slack) && 'left',
      beside.some((r) => box.x + box.w > r.x + r.w + slack) && 'right',
    ].filter(Boolean)
    return sides.length ? [{ name: p.name, sides }] : []
  })
}
