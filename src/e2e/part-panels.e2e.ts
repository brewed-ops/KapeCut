import { expect, test, type Page } from '@playwright/test'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launch } from './launch'
import { crewTab } from './menu'

// What follows the current Part (#73): the moves Lane, the Light swatches, Motion, the Parts list, the Stage's title row. 30 fps.
const A = `
  window.PARTS = [
    { lane: 'light', label: 'amber', from: 0, to: 2, color: '#F0A726' },
    { lane: 'camera', label: 'push in', from: 0, to: 1, ease: 'settle' },
    { lane: 'type', label: 'headline', from: 0.5, to: 1.5, ease: 'pop' },
    { lane: 'layout', label: 'keycap', from: 1.2, to: 2 },
  ]
  window.EVENTS = [{ name: 'hit', t: 0.5 }, { name: 'click', t: 1.6 }]`
const B = `
  window.PARTS = [
    { lane: 'light', label: 'ink', from: 0, to: 0.5, color: '#111' },
    { lane: 'light', label: 'amber again', from: 0.5, to: 1, color: '#f0a726' },
  ]`
const LONG = 4 // s: a.html 2, b.html 1, c.html (no Parts) 1

type Film = Record<string, [total: number, more: string]>
const FILM: Film = { 'a.html': [2, A], 'b.html': [1, B], 'c.html': [1, ''] }
async function withFilm(w: number, h: number, scenes: Film, run: (page: Page, save: (file: string, total: number, more: string) => void) => Promise<void>) {
  const dir = mkdtempSync(join(tmpdir(), 'kapecut-now-'))
  const save = (file: string, total: number, more: string) =>
    writeFileSync(join(dir, file), `<canvas id="c" width="${w}" height="${h}"></canvas><script>window.TOTAL = ${total}; window.renderAt = () => {}; ${more}</script>`)
  for (const [file, [total, more]] of Object.entries(scenes)) save(file, total, more)
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ name: 'Now', size: { w, h }, fps: 30, scenes: Object.keys(scenes) }))
  const { app, page } = await launch({ project: dir })
  try {
    await page.setViewportSize({ width: 1440, height: 900 })
    await run(page, save)
  } finally {
    await app.close()
    rmSync(dir, { recursive: true, force: true, maxRetries: 10 })
  }
}
const seek = (page: Page, t: number) => page.locator('#scrub').evaluate((el: HTMLInputElement, t) => ((el.value = String(t)), el.dispatchEvent(new Event('input'))), t)
const dots = (page: Page) => page.locator('#moves > i')
// Each dot's name and Project time, by where it is drawn on the track of a `total` s film.
const moves = (page: Page, total: number) =>
  dots(page).evaluateAll((els, total) => {
    const track = document.querySelector('#tl-track')!.getBoundingClientRect()
    return els.map((el) => {
      const r = el.getBoundingClientRect()
      return [(el as HTMLElement).title.split(',')[0], Math.round((((r.left + r.right) / 2 - track.left) / track.width) * total * 20) / 20]
    })
  }, total)
const colour = (page: Page, value: string) =>
  page.evaluate((value) => {
    const el = document.body.appendChild(Object.assign(document.createElement('i'), { style: `background: ${value}` }))
    const got = getComputedStyle(el).backgroundColor
    el.remove()
    return got
  }, value)
const fill = (el: Element) => getComputedStyle(el).backgroundColor
const swatches = (page: Page) => page.locator('#swatches > li')
const current = (page: Page) => page.locator('#swatches > [aria-current]')
const chips = (page: Page) => page.locator('#on-screen > span')

test('the moves Lane has a dot for each Part start and each beat, in its colour, and hides with the Part Lanes', async () => {
  await withFilm(192, 108, FILM, async (page, save) => {
    await expect.poll(() => moves(page, LONG)).toEqual([
      ['amber', 0], ['push in', 0], ['headline', 0.5], ['keycap', 1.2], ['ink', 2], ['amber again', 2.5], ['hit', 0.5], ['click', 1.6],
    ])
    await expect(page.locator('#tl-labels span')).toHaveText(['notes', 'scenes', 'layout', 'type', 'camera', 'light', 'moves'])
    expect(await dots(page).nth(2).evaluate(fill)).toBe(await colour(page, 'var(--crew-type)'))
    expect(await dots(page).nth(6).evaluate(fill)).toBe(await colour(page, 'var(--crew-sound)'))
    // Two that start together do not cover each other, and every dot is inside its Lane.
    const [row, ...at] = await page.locator('#moves, #moves > i').evaluateAll((els) => els.map((el) => el.getBoundingClientRect().toJSON() as DOMRect))
    expect(Math.abs(at[2].y - at[6].y)).toBeGreaterThan(2)
    for (const d of at) expect(d.y >= row.y - 0.5 && d.bottom <= row.bottom + 0.5).toBe(true)

    // The ones happening now stand out.
    await seek(page, 0.5)
    await expect(page.locator('#moves > .now')).toHaveCount(2)
    await seek(page, 0.9)
    await expect(page.locator('#moves > .now')).toHaveCount(0)

    await page.getByRole('button', { name: 'Parts', exact: true }).click()
    await expect(page.locator('#moves')).toBeHidden()
    await expect(page.locator('#tl-labels span')).toHaveText(['notes', 'scenes'])
    await page.getByRole('button', { name: 'Parts', exact: true }).click()
    await expect(dots(page)).toHaveCount(8)

    save('a.html', 1, `window.EVENTS = [{ name: 'only', t: 0.5 }]`) // times follow the Scenes, and beats need no Parts
    await expect.poll(() => moves(page, 3)).toEqual([['ink', 1], ['amber again', 1.5], ['only', 0.5]])
  })
})

test('the swatches are the colours of the light Parts, the current one outlined', async () => {
  await withFilm(192, 108, FILM, async (page, save) => {
    await expect(swatches(page)).toHaveCount(2) // amber once, though two Parts have it
    expect(await swatches(page).evaluateAll((els) => els.map((el) => getComputedStyle(el).backgroundColor))).toEqual(['rgb(240, 167, 38)', 'rgb(17, 17, 17)'])
    await expect(current(page)).toHaveAttribute('title', 'amber, #f0a726')
    expect(await current(page).evaluate((el) => getComputedStyle(el).outlineStyle)).toBe('solid')
    await seek(page, 2.2)
    await expect(current(page)).toHaveAttribute('title', 'ink, #111111')
    await seek(page, 2.6)
    await expect(current(page)).toHaveAttribute('title', 'amber, #f0a726')
    await seek(page, 3.5) // a Scene with no Parts
    await expect(current(page)).toHaveCount(0)
    await page.getByRole('tab', { name: 'Colour', exact: true }).click()
    const [light, side] = await page.locator('#light, .side').evaluateAll((els) => els.map((el) => el.getBoundingClientRect().toJSON() as DOMRect)).then(([a, b]) => (a.height > b.height ? [b, a] : [a, b]))
    expect(Math.abs(light.bottom - side.bottom)).toBeLessThan(3) // at the foot of the Colour tab
    save('a.html', 2, '')
    save('b.html', 1, '')
    await expect(page.locator('#light')).toBeHidden()
  })
})

test('Motion shows the easing of the current Part with a dot on its curve, and says so when it gives none', async () => {
  await withFilm(192, 108, FILM, async (page, save) => {
    await crewTab(page, 'Motion')
    const [name, ease, curve, none] = ['#motion-part', '#motion-ease', '#motion-curve', '#motion-none'].map((s) => page.locator(s))
    // How far along the curve's box the dot is, and whether the drawn line runs under it.
    const dot = () =>
      page.evaluate(() => {
        const [box, at] = ['#motion-curve', '#motion-dot'].map((s) => document.querySelector(s)!.getBoundingClientRect())
        const path = document.querySelector<SVGPathElement>('#motion-line')!
        const middle = new DOMPoint((at.left + at.right) / 2, (at.top + at.bottom) / 2)
        const p = middle.matrixTransform(path.getScreenCTM()!.inverse())
        const line = Array.from({ length: 2001 }, (_, i) => path.getPointAtLength((path.getTotalLength() * i) / 2000))
        return { x: Math.round(((middle.x - box.left) / box.width) * 100) / 100, off: Math.min(...line.map((q) => Math.hypot(q.x - p.x, q.y - p.y))) }
      })
    await expect(name).toHaveText('push in')
    await expect(ease).toHaveText('settle')
    const settle = await page.locator('#motion-line').getAttribute('d')
    const start = await dot()
    expect(start.x).toBeLessThan(0.05)
    expect(start.off).toBeLessThan(0.6)

    await seek(page, 0.8) // 0.3 of the headline's 0.5 to 1.5
    await expect(name).toHaveText('headline')
    await expect(ease).toHaveText('pop')
    await expect(page.locator('#motion-time')).toHaveText('0.50s to 1.50s')
    expect(await page.locator('#motion-line').getAttribute('d')).not.toBe(settle)
    const mid = await dot()
    expect(mid.x).toBeCloseTo(0.31, 1)
    expect(mid.off).toBeLessThan(0.6)
    await seek(page, 1)
    expect((await dot()).x).toBeCloseTo(0.5, 1)

    await seek(page, 1.4)
    await expect(name).toHaveText('keycap')
    await expect(curve).toBeHidden()
    await expect(ease).toBeHidden()
    await expect(none).toHaveText('This Part gives no easing.')
    await seek(page, 3.5)
    await expect(none).toHaveText('No Part is on now.')
    await expect(name).toBeHidden()

    expect(await page.locator('#motion :is(input, button:not([role="tab"]), [role="slider"])').count()).toBe(0) // it shows how a Part moves; the controls are in their own panel
    save('a.html', 2, '')
    save('b.html', 1, '')
    await expect(page.locator('#motion-none')).toHaveText('No Part is on now.')
    await expect(name).toBeHidden()
  })
})

test('the tall window lists the Parts of the current Scene, with the swatches in the Colour tab', async () => {
  await withFilm(108, 192, FILM, async (page) => {
    await crewTab(page, 'Parts')
    const rows = page.locator('#part-list > li')
    await expect(rows).toHaveText(['amber0.00', 'push in0.00', 'headline0.50', 'keycap1.20'])
    await seek(page, 0.6)
    await expect(page.locator('#part-list > [aria-current]')).toHaveText(['amber0.00', 'push in0.00', 'headline0.50'])
    await seek(page, 2.7)
    await expect(rows).toHaveText(['ink2.00', 'amber again2.50']) // Project time, as on the Timeline
    await expect(page.locator('#part-list > [aria-current]')).toHaveText(['amber again2.50'])
    await seek(page, 3.5)
    await expect(rows).toHaveCount(0)
    await expect(page.locator('#parts-none')).toBeVisible()
    await seek(page, 0)
    await expect(page.locator('#light')).toBeHidden()
    await page.getByRole('tab', { name: 'Colour', exact: true }).click()
    await expect(swatches(page)).toHaveCount(2)
    await expect(swatches(page).first()).toBeInViewport({ ratio: 1 })
  })
  await withFilm(192, 108, FILM, async (page) => {
    await crewTab(page, 'Motion')
    await expect(page.locator('#motion')).toBeVisible()
    await expect(page.getByRole('tab', { name: 'Parts', exact: true })).toHaveCount(0)
  })
})

test('the Stage names what is on now, and everything keeps up with a fast scrub', async () => {
  await withFilm(108, 192, { 'opening.html': FILM['a.html'], 'b.html': FILM['b.html'], 'c.html': FILM['c.html'] }, async (page) => {
    await expect(chips(page)).toHaveText(['push in', 'amber'])
    await seek(page, 0.7)
    await expect(chips(page)).toHaveText(['headline', 'push in']) // the last two that came in
    const [chip, room] = await page.locator('#on-screen > :first-child, #on-screen').evaluateAll((els) => els.map((el) => el.getBoundingClientRect().toJSON() as DOMRect)).then(([a, b]) => [b, a])
    expect(chip.bottom - room.bottom).toBeLessThan(2) // the newest is seen in the tall window's narrow row too
    expect(await chips(page).first().evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true) // whole
    expect(chip.right).toBeLessThanOrEqual(room.right + 1)
    await seek(page, 3.5)
    await expect(chips(page)).toHaveCount(0)
    await expect(page.locator('#scene-name')).toHaveText('c.html')

    // Every seek of a scrub, checked at once: the panels agree with the clips the Timeline lights.
    const wrong = await page.evaluate(async () => {
      const scrub = document.querySelector<HTMLInputElement>('#scrub')!
      const texts = (s: string) => [...document.querySelectorAll(s)].map((el) => el.textContent ?? '')
      const wrong: string[] = []
      for (let i = 0; i < 400; i++) {
        const t = ((i * 37) % 120) / 30
        scrub.value = String(t)
        scrub.dispatchEvent(new Event('input'))
        const lit = new Set(texts('#part-lanes [aria-current]'))
        const listed = texts('#part-list > [aria-current] b')
        const named = texts('#on-screen > span')
        const part = document.querySelector('#motion-part')
        const colours = document.querySelectorAll('#swatches > [aria-current]').length
        const good =
          listed.length === lit.size && listed.every((l) => lit.has(l)) && named.length === Math.min(2, lit.size) && named.every((l) => lit.has(l)) &&
          (lit.size ? lit.has(part?.textContent ?? '') : !part) && colours === (t < 3 ? 1 : 0)
        if (!good) wrong.push(`${t}: ${JSON.stringify({ lit: [...lit], listed, named, part: part?.textContent, colours })}`)
        if (i % 20 === 0) await new Promise(requestAnimationFrame)
      }
      return wrong
    })
    expect(wrong).toEqual([])
  })
})

test('a hostile EVENTS list costs only its bad beats, and names are plain text', async () => {
  await withFilm(192, 108, {
    'odd.html': [1, `window.EVENTS = [null, 'x', { name: '<img src=x onerror="parent.hacked = 1">', t: 0.5 }, { name: 'late', t: 9 }, { get name() { throw new Error('boom') } }]`],
    'throws.html': [1, `Object.defineProperty(window, 'EVENTS', { get() { throw new Error('boom') } })`],
    'many.html': [1, `window.EVENTS = Array.from({ length: 20000 }, (_, i) => ({ name: 'n' + i, t: i / 20000 }))`],
  }, async (page) => {
    await expect(dots(page)).toHaveCount(201)
    expect(await dots(page).first().getAttribute('title')).toContain('<img src=x')
    expect(await page.evaluate(() => 'hacked' in window)).toBe(false)
    await expect(page.locator('#strips .badge')).toHaveCount(0)
    await expect(page.locator('#motion')).toBeHidden()
  })
})
