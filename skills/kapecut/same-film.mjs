// What check-scenes.mjs does with --same-as=<original>: is each Scene still the same film, and what can be changed in its Parts
// now (#104)? Every Frame is drawn in both and compared pixel by pixel, so "about the same" never passes.

const BATCH = 30 // Frames per call into the page
const RUNS = 3 // more runs of the original, for a Scene that comes out different by itself (3D)
const MEASURED = 40 // Frames of a Scene whose difference is measured; all that differ are named

/** Puts what the checks need in a Scene's page: draw a Frame, and give its pixels as a hash or a PNG. */
const equip = (page, limit) =>
  page.evaluate((limit) => {
    const c = document.getElementById('c')
    const copy = Object.assign(document.createElement('canvas'), { width: c.width, height: c.height })
    const g = copy.getContext('2d', { willReadFrequently: true })
    const read = () => g.getImageData(0, 0, copy.width, copy.height).data
    const draw = async (t) => {
      const late = new Promise((_, no) => setTimeout(() => no(new Error(`renderAt(${t}) never returned (waited ${limit / 1000}s)`)), limit))
      await Promise.race([window.renderAt(t), late])
      g.clearRect(0, 0, copy.width, copy.height)
      g.drawImage(c, 0, 0)
    }
    const hash = async (t) => {
      await draw(t)
      return [...new Uint8Array(await crypto.subtle.digest('SHA-256', read()))].map((b) => b.toString(16).padStart(2, '0')).join('')
    }
    const plain = new Map() // each Frame as the Scene has it, drawn once however many values are tried on it
    window.kapecutSame = {
      async hashes(times) {
        const all = []
        for (const t of times) all.push(await hash(t))
        return all
      },
      png: async (t) => (await draw(t), copy.toDataURL()),
      /** How far this page's Frame is from the picture given. */
      async apart(t, png) {
        const img = Object.assign(new Image(), { src: png })
        await img.decode()
        g.clearRect(0, 0, copy.width, copy.height)
        g.drawImage(img, 0, 0)
        const was = read()
        await draw(t)
        const now = read()
        let [pixels, most] = [0, 0]
        for (let i = 0; i < now.length; i += 4) {
          const far = Math.max(...[0, 1, 2, 3].map((k) => Math.abs(now[i + k] - was[i + k])))
          if (far) pixels++
          if (far > most) most = far
        }
        return { pixels, most }
      },
      /** The first of `times` whose picture is another one with this Part's value changed; null for none. */
      async seen(id, name, value, times, edits) {
        const { live } = window.kcParts
        try {
          for (const t of times) {
            live.set(edits)
            if (!plain.has(t)) plain.set(t, await hash(t))
            live.set({ ...edits, [id]: { ...edits[id], [name]: value } })
            if (live.problems.some((p) => p.startsWith(`${id}: `))) return { skipped: true }
            if ((await hash(t)) !== plain.get(t)) return { t }
          }
          return { t: null }
        } finally {
          live.set(edits)
        }
      },
    }
  }, limit)

const hashes = async (page, times) => {
  const all = []
  for (let i = 0; i < times.length; i += BATCH) all.push(...(await page.evaluate((ts) => window.kapecutSame.hashes(ts), times.slice(i, i + BATCH))))
  return all
}

const short = (t) => String(Number(t.toFixed(3)))
/** Frames that follow each other as one stretch: "0.2 to 0.4, 1.1". */
const stretches = (frames, times) => {
  const runs = []
  for (const f of frames) runs.at(-1)?.[1] === f - 1 ? (runs.at(-1)[1] = f) : runs.push([f, f])
  return runs.map(([a, b]) => (a === b ? short(times[a]) : `${short(times[a])} to ${short(times[b])}`)).join(', ')
}

const facts = (page) =>
  page.evaluate(() => ({
    total: window.TOTAL,
    events: JSON.stringify(window.EVENTS ?? []),
    parts: Array.isArray(window.PARTS) ? window.PARTS.map(({ lane, label, from, to }) => ({ lane, label, from, to })) : [],
  }))

/**
 * Compares a Scene with the original. open(): a fresh page with the original, ready to draw. page: the Scene now.
 * Returns what is another than it was (errors) and what to say when nothing is (lines).
 */
export async function sameFilm({ page, open, fps, limit }) {
  const errors = []
  const lines = []
  const first = await open()
  await Promise.all([equip(page, limit), equip(first, limit)])
  const [was, now] = await Promise.all([facts(first), facts(page)])
  if (now.total !== was.total) errors.push(`window.TOTAL is ${now.total}, in the original ${was.total}`)
  const count = Math.max(0, Math.ceil(Math.min(was.total, now.total) * fps - 1e-6)) // KapeCut's own rule for a Scene's Frames
  const times = Array.from({ length: count }, (_, f) => f / fps)
  const [old, fresh] = await Promise.all([hashes(first, times), hashes(page, times)])
  let differ = times.map((_, f) => f).filter((f) => old[f] !== fresh[f])
  let own = 0 // Frames that match another run of the original only
  let varies = false
  for (let run = 0; run < RUNS && differ.length; run++) {
    const again = await open()
    await equip(again, limit)
    const pictures = await hashes(again, differ.map((f) => times[f]))
    await again.close()
    varies ||= pictures.some((h, i) => h !== old[differ[i]])
    const left = differ.filter((f, i) => pictures[i] !== fresh[f])
    own += differ.length - left.length
    differ = left
  }
  if (differ.length) {
    let worst = { pixels: 0, most: 0, t: times[differ[0]] }
    for (const f of differ.slice(0, MEASURED)) {
      const png = await first.evaluate((t) => window.kapecutSame.png(t), times[f])
      const apart = await page.evaluate(([t, png]) => window.kapecutSame.apart(t, png), [times[f], png])
      if (apart.pixels > worst.pixels) worst = { ...apart, t: times[f] }
    }
    errors.push(
      `another picture than the original in ${differ.length} of ${count} Frames, at Scene time ${stretches(differ, times)} (at worst ${worst.pixels} pixel${worst.pixels === 1 ? '' : 's'}, by ${worst.most} of 255, at ${short(worst.t)})` +
        (varies ? '. The original does not come out the same from run to run either, but no run of it gave these pictures' : ''),
    )
  } else lines.push(`same picture as the original in all ${count} Frames${own ? `, ${own} of them as in another run of it (3D comes out a little different by itself)` : ''}`)
  if (now.events !== was.events) errors.push('window.EVENTS is not what it was in the original')
  const near = (a, b) => Math.abs(a - b) <= 1 / fps + 1e-6 // an older list may be a little beside its drawing
  for (const part of was.parts) {
    const alike = now.parts.filter((p) => p.lane === part.lane && p.label === part.label)
    if (!alike.length) errors.push(`Part "${part.label}" of the original is not in the list any more`)
    else if (!alike.some((p) => near(p.from, part.from) && near(p.to, Math.min(part.to, was.total))))
      errors.push(`Part "${part.label}" was there from ${short(part.from)} to ${short(part.to)} in the original, now from ${short(alike[0].from)} to ${short(alike[0].to)}`)
  }
  await first.close()
  return { errors, lines }
}

/** Another value for each one a Part gives, far enough from its own to show. */
const other = (own, size) => {
  const step = Math.min(0.2, (own.to - own.from) / 2)
  const all = {
    from: own.from + step,
    to: own.to - step,
    x: own.x + (own.x > size.w / 2 ? -40 : 40),
    y: own.y + (own.y > size.h / 2 ? -40 : 40),
    w: Math.max(1, own.w * 0.3), // narrow enough that words which wrap have to
    h: Math.max(1, own.h * 0.3),
    text: `${own.text} X`,
    size: own.size * 1.3,
    turn: own.turn + 20,
    opacity: own.opacity > 0.5 ? own.opacity - 0.4 : own.opacity + 0.4,
    color: /^#(0f0|00ff00)$/i.test(own.color) ? '#ff00ff' : '#00ff00',
    ease: own.ease === 'pop' ? 'calm' : 'pop',
  }
  return Object.entries(all).filter(([name]) => own[name] !== undefined)
}

/**
 * Changes each value of each Part and looks whether the picture follows, as a value the drawing does not read is a control that
 * does nothing. page: as sameFilm left it. Returns the number of Parts, how many follow in some value, and what to say.
 */
export async function tryParts({ page, fps, size, edits }) {
  const found = await page.evaluate(() => ({ own: window.kcParts?.live?.own, total: window.TOTAL, count: Array.isArray(window.PARTS) ? window.PARTS.length : 0 }))
  if (!found.own) return { parts: found.count, editable: 0, lines: [], warnings: ['no Part can be edited: the Scene does not use kcParts'], errors: [] }
  const result = { parts: found.count, editable: 0, lines: [], warnings: [], errors: [] }
  for (const [id, own] of Object.entries(found.own)) {
    // Close to both ends, and 0.1 s apart between them, closer than the times are moved.
    const [from, to] = [Math.max(0, own.from), Math.min(found.total, own.to)]
    const step = Math.max(0.1, (to - from) / 60)
    const near = [from, from + 0.05, from + 0.15, to - 0.15, to - 0.05]
    const times = [...near, ...Array.from({ length: Math.ceil((to - from) / step) }, (_, i) => from + i * step)].filter((t) => t >= from && t < to).map((t) => Math.floor(t * fps + 1e-6) / fps)
    const follow = []
    for (const [name, value] of other(own, size)) {
      try {
        const { t, skipped } = await page.evaluate((a) => window.kapecutSame.seen(...a), [id, name, value, [...new Set(times)], edits])
        if (skipped) result.warnings.push(`${id}: its ${name} could not be tried`)
        else if (t === null) result.warnings.push(`${id}: changing its ${name} changes nothing in the picture`)
        else follow.push(name)
      } catch (e) {
        result.errors.push(`${id}: the Scene fails when its ${name} is changed: ${e.message.split('\n')[0].replace(/^page\.evaluate: (Error: )?/, '')}`)
      }
    }
    if (follow.length) result.editable++
    result.lines.push(follow.length ? `${id}: ${follow.join(', ')} can be changed` : `${id}: nothing can be changed`)
  }
  return result
}
