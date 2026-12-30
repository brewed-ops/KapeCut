import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { boxOf } from './box'
import { launch } from './launch'
import { item, open, pick } from './menu'
import { wav } from './wav'

// Part Lanes (#72, ADR 0009): what a Scene's window.PARTS lists, as clips on the Timeline. 30 fps throughout.
const PARTS = `[
  { lane: 'type', label: 'headline', from: 0.5, to: 1, box: { x: 10, y: 10, w: 100, h: 20 }, ease: 'pop' },
  { lane: 'camera', label: 'push in', from: 0, to: 0.8 },
  { lane: 'light', label: 'amber', from: 0, to: 2, color: '#f0a726' },
]`
const scene = (total: number, parts = '') =>
  `<canvas id="c" width="192" height="108"></canvas><script>window.TOTAL = ${total}; window.renderAt = () => {}; ${parts && `window.PARTS = ${parts}`}</script>`

async function withFilm(scenes: Record<string, string>, run: (page: Page, save: (scenes: string[]) => void, dir: string, app: ElectronApplication) => Promise<void>) {
  const dir = mkdtempSync(join(tmpdir(), 'kapecut-parts-'))
  const save = (order: string[]) =>
    writeFileSync(join(dir, 'project.json'), JSON.stringify({ name: 'Parts', size: { w: 192, h: 108 }, fps: 30, scenes: order, audio: [{ file: 'tone.wav', start: 0 }] }))
  for (const [file, html] of Object.entries(scenes)) writeFileSync(join(dir, file), html)
  writeFileSync(join(dir, 'tone.wav'), wav(1))
  save(Object.keys(scenes))
  const { app, page } = await launch({ project: dir })
  try {
    await page.setViewportSize({ width: 1440, height: 900 })
    await expect(page.locator('#lanes .lane > svg')).toHaveCount(1)
    await run(page, save, dir, app)
  } finally {
    await app.close()
    rmSync(dir, { recursive: true, force: true, maxRetries: 10 })
  }
}
const clip = (page: Page, label: string) => page.locator('#part-lanes button', { hasText: label })
const lanes = (page: Page) => page.locator('#part-lanes > [data-lane]')
const toggle = (page: Page) => page.getByRole('button', { name: 'Parts', exact: true })
const frame = (page: Page) => page.locator('#frame-no')
// Where a clip starts and ends in Project time, by where it is drawn on the track of a `total` s film.
const times = async (page: Page, label: string, total: number) => {
  const read = await page.evaluate((label) => {
    const track = document.querySelector('#tl-track')!.getBoundingClientRect()
    const el = [...document.querySelectorAll('#part-lanes button')].find((b) => b.textContent === label)?.getBoundingClientRect()
    return el ? [(el.left - track.left) / track.width, (el.right - track.left) / track.width] : [-1, -1]
  }, label)
  return read.map((x) => Math.round(x * total * 20) / 20) // to 0.05 s: a clip leaves a gap of a pixel or two
}

test('each Part is a clip on its Lane at its Project time, also after a reorder and a length change', async () => {
  await withFilm({ 'a.html': scene(1), 'b.html': scene(2, PARTS) }, async (page, save, dir) => {
    await expect(lanes(page)).toHaveCount(4)
    expect(await lanes(page).evaluateAll((els) => els.map((el) => [(el as HTMLElement).dataset.lane, el.textContent]))).toEqual([
      ['layout', ''], ['type', 'headline'], ['camera', 'push in'], ['light', 'amber'],
    ])
    await expect(page.locator('#tl-labels span')).toHaveText(['notes', 'scenes', 'layout', 'type', 'camera', 'light', 'moves', 'sound'])
    await expect.poll(() => times(page, 'headline', 3)).toEqual([1.5, 2])
    expect(await times(page, 'push in', 3)).toEqual([1, 1.8])
    expect(await times(page, 'amber', 3)).toEqual([1, 3])
    await expect(page.locator('#strips > div')).toHaveCount(2) // the Scene with no list has its strip as before

    writeFileSync(join(dir, 'a.html'), scene(2)) // the Scene before it gets longer
    await expect.poll(() => times(page, 'headline', 4)).toEqual([2.5, 3])
    save(['b.html', 'a.html'])
    await expect.poll(() => times(page, 'headline', 4)).toEqual([0.5, 1])
    writeFileSync(join(dir, 'b.html'), scene(1, PARTS)) // its own Scene gets shorter: amber ends with it
    await expect.poll(() => times(page, 'amber', 3)).toEqual([0, 1])

    // Every Lane shows without scrolling (docs/design/editor-layout.md), and a clip fits its Lane.
    expect(await page.locator('#tl-scroll').evaluate((el) => el.scrollHeight <= el.clientHeight)).toBe(true)
    const [row, headline] = [await boxOf(lanes(page).nth(1)), await boxOf(clip(page, 'headline'))]
    expect(row.height).toBeGreaterThanOrEqual(17)
    expect(headline.y).toBeGreaterThanOrEqual(row.y - 0.5)
    expect(headline.y + headline.height).toBeLessThanOrEqual(row.y + row.height + 0.5)

    writeFileSync(join(dir, 'b.html'), '<canvas id="c" width="1" height="1"></canvas>') // broken: no clips it no longer draws
    await expect(page.locator('#strips .badge')).toHaveCount(1)
    await expect(lanes(page)).toHaveCount(0)
  })
})

test('a clip under the playhead brightens, a click goes to its start, a drag from it scrubs', async () => {
  await withFilm({ 'a.html': scene(1), 'b.html': scene(2, PARTS) }, async (page) => {
    const colour = (label: string) => clip(page, label).evaluate((el) => getComputedStyle(el).backgroundColor)
    const [rest, type] = await Promise.all([colour('headline'), page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--crew-type'))])
    expect(type).toBe('#ecc94b')
    expect(rest).toBe('rgb(236, 201, 75)') // at rest it keeps the Lane's colour, undarkened
    await expect(page.locator('#part-lanes [aria-current]')).toHaveCount(0) // F 0 is in the Scene before

    await clip(page, 'headline').click()
    await expect(frame(page)).toHaveText('F 45')
    await expect(clip(page, 'headline')).toHaveAttribute('aria-current', 'true')
    expect(await colour('headline')).not.toBe(rest)
    await expect(clip(page, 'amber')).toHaveAttribute('aria-current', 'true')
    await clip(page, 'push in').click({ position: { x: 60, y: 8 } })
    await expect(frame(page)).toHaveText('F 30')
    await expect(clip(page, 'headline')).not.toHaveAttribute('aria-current')
    expect(await colour('headline')).toBe(rest)

    // The keyboard: Enter goes to it, and after a mouse click Space still plays.
    await clip(page, 'headline').focus()
    await page.keyboard.press('Enter')
    await expect(frame(page)).toHaveText('F 45')
    await clip(page, 'push in').click()
    await page.keyboard.press('Space')
    await expect(page.locator('#play-state')).toHaveText('Playing')
    await page.keyboard.press('Space')

    const [track, amber] = [await boxOf(page.locator('#tl-track')), await boxOf(clip(page, 'amber'))]
    await page.mouse.move(amber.x + 40, amber.y + 8)
    await page.mouse.down()
    await expect(frame(page)).toHaveText('F 30')
    await page.mouse.move(track.x + (track.width * 2.5) / 3, amber.y + 8, { steps: 4 })
    await expect(frame(page)).toHaveText(/^F 7[45]$/)
    await page.mouse.up()
    await expect(frame(page)).toHaveText(/^F 7[45]$/) // letting go is not a click on the clip

    // While adding a Note, a press on a clip picks the time under the pointer, as anywhere on the Timeline.
    await page.keyboard.press('n')
    await page.mouse.click(track.x + (track.width * 2) / 3, amber.y + 8)
    await expect(frame(page)).toHaveText(/^F (59|60)$/)
  })
})

test('Parts on together get a row each: every clip shows, takes a click and keeps its row at any zoom, scroll and time', async () => {
  const together = `[
    { lane: 'type', label: 'headline', from: 0.5, to: 1.5 },
    { lane: 'type', label: 'caption', from: 0.5, to: 2 },
    { lane: 'type', label: 'after it', from: 1.5, to: 1.9 },
    { lane: 'camera', label: 'push in', from: 0, to: 1 },
    { lane: 'camera', label: 'pull out', from: 1, to: 2 },
    ...Array.from({ length: 60 }, (_, i) => ({ lane: 'light', label: 'n' + i, from: i * 0.004, to: i * 0.004 + (i % 3 ? 0.004 : 0.009) })),
  ]`
  await withFilm({ 'a.html': scene(1, PARTS), 'b.html': scene(2, together) }, async (page) => {
    // Every clip's row in its Lane, how many clips lie on another, and whether each name is beside its Lane's first row
    const read = () => page.evaluate(() => {
      const names = [...document.querySelectorAll('#tl-labels span')]
      const [rows, beside]: [string[], boolean[]] = [[], []]
      let covered = 0
      for (const lane of document.querySelectorAll<HTMLElement>('#part-lanes > [data-lane]')) {
        const l = lane.getBoundingClientRect()
        const clips = [...lane.querySelectorAll('button')].map((el) => ({ label: el.textContent, r: el.getBoundingClientRect() }))
        const high = clips.length ? clips[0].r.height + 2 : l.height
        for (const { label, r } of clips) rows.push(`${label} ${Math.round((r.top - l.top - 1) / high)}`)
        for (const [i, a] of clips.entries()) for (const b of clips.slice(i + 1)) if (Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left) > 0.05 && Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top) > 0.05) covered++
        const n = names.find((el) => el.textContent === lane.dataset.lane)!.getBoundingClientRect()
        beside.push(Math.abs(n.top - l.top) < 1 && Math.abs(n.height - high) < 1)
      }
      const track = document.querySelector('#tl-track')!.getBoundingClientRect()
      const line = document.querySelector('#playhead')!.getBoundingClientRect()
      return { rows, covered, beside, line: Math.abs(line.height - track.height) < 1 }
    })
    const first = await read()
    expect(first).toMatchObject({ covered: 0, beside: [true, true, true, true], line: true })
    expect(first.rows.filter((r) => !/^n\d/.test(r))).toEqual(['headline 0', 'headline 0', 'caption 1', 'after it 0', 'push in 0', 'push in 0', 'pull out 0', 'amber 0'])
    for (const [label, f] of [['headline', 'F 45'], ['caption', 'F 45'], ['after it', 'F 75']]) {
      await clip(page, label).last().click() // a click lands on it: nothing covers it
      await expect(frame(page)).toHaveText(f)
    }
    // Lanes with one row are as high as they were
    const [type, camera] = [await boxOf(lanes(page).nth(1)), await boxOf(lanes(page).nth(2))]
    expect(camera.height).toBeGreaterThanOrEqual(17.5)
    expect(camera.height).toBeLessThanOrEqual(24.5)
    expect(type.height).toBeGreaterThanOrEqual(32.5)

    for (let i = 0; i < 6; i++) {
      await page.locator('#zoom-in').click()
      expect(await read(), `zoom ${i + 1}`).toEqual(first)
    }
    await page.locator('#tl-scroll').evaluate((el) => (el.scrollLeft = 0))
    expect(await read()).toEqual(first)
    await page.locator('#zoom-fit').click()
    await page.keyboard.press('Space')
    await expect(frame(page)).toHaveText('F 89', { timeout: 15_000 }) // played to the end
    expect(await read()).toEqual(first)
  })
})

test('a Lane of very many rows scrolls, its name stays in view, and its last clip can be clicked', async () => {
  await withFilm({ 'a.html': scene(2, `Array.from({ length: 60 }, (_, i) => ({ lane: 'type', label: 'word ' + (i + 1), from: i * 0.02, to: 2 }))`) }, async (page) => {
    const name = page.locator('#tl-labels span', { hasText: 'type' })
    const view = await boxOf(page.locator('#tl-scroll'))
    await page.mouse.move(view.x + 300, view.y + 100)
    await page.mouse.wheel(0, 400)
    await expect.poll(() => page.locator('#tl-scroll').evaluate((el) => el.scrollTop)).toBe(400)
    const [label, lane] = [await boxOf(name), await boxOf(lanes(page).nth(1))]
    expect(lane.height).toBeGreaterThan(890)
    expect(lane.y).toBeLessThan(view.y - 100)
    expect(label.y).toBeGreaterThanOrEqual(view.y - 1)
    expect(label.y).toBeLessThan(view.y + 20)
    await page.mouse.wheel(0, 5000)
    await clip(page, 'word 60').click()
    await expect(frame(page)).toHaveText('F 36') // 59 * 0.02 s is F 35.4
    await expect(page.locator('#lanes .lane')).toBeInViewport() // and the sound under it is reached
    await expect.poll(async () => { // the name leaves with its Lane's last row
      const [n, l] = [await boxOf(name), await boxOf(lanes(page).nth(1))]
      return n.y + n.height - l.y - l.height
    }).toBeLessThan(1)
  })
})

test('one button hides and shows the Part Lanes; they open by themselves once a Scene has Parts', async () => {
  await withFilm({ 'a.html': scene(1) }, async (page, _save, dir) => {
    await expect(toggle(page)).toBeHidden()
    await expect(lanes(page)).toHaveCount(0)
    writeFileSync(join(dir, 'a.html'), scene(2, PARTS)) // the Agent adds them
    await expect(lanes(page)).toHaveCount(4)
    await expect(toggle(page)).toHaveAttribute('aria-pressed', 'true')

    await toggle(page).click()
    await expect(toggle(page)).toHaveAttribute('aria-pressed', 'false')
    await expect(lanes(page)).toHaveCount(0)
    await expect(page.locator('#tl-labels span')).toHaveText(['notes', 'scenes', 'sound'])
    writeFileSync(join(dir, 'a.html'), scene(1, PARTS)) // a save does not open what the user closed
    await expect(page.locator('#total')).toHaveText('/ 0.97s') // its last Frame
    await expect(lanes(page)).toHaveCount(0)

    await pick(page, 'Scene', 'Show Part Lanes')
    await expect(lanes(page)).toHaveCount(4)
    await open(page, 'Scene')
    await expect(item(page, 'Show Part Lanes')).toHaveAttribute('aria-checked', 'true')
    await page.keyboard.press('Escape')
  })
})

test('a hostile or broken list costs only its bad Parts: every Scene plays and labels are plain text', async () => {
  const long = 'word '.repeat(50)
  await withFilm(
    {
      'odd.html': scene(1, `[
        { lane: 'type', label: '<img src=x onerror="parent.hacked = 1">', from: 0, to: 1 },
        { lane: 'type', label: '${long}', from: -5, to: 1e9 },
        { lane: 'nope', label: 'no such lane', from: 0, to: 1 },
        { lane: 'type', label: 'backwards', from: 1, to: 0 },
        null,
        { get label() { throw new Error('boom') } },
      ]`),
      'throws.html': scene(1, `0; Object.defineProperty(window, 'PARTS', { get() { throw new Error('boom') } })`),
      'text.html': scene(1, `'headline'`),
      'many.html': scene(1, `Array.from({ length: 20000 }, (_, i) => ({ lane: 'light', label: 'n' + i, from: 0, to: 1 }))`),
    },
    async (page) => {
      const labels = await lanes(page).nth(1).locator('button').allTextContents()
      expect(labels).toHaveLength(2)
      expect(labels[0]).toBe('<img src=x onerror="parent.hacked = 1">')
      expect(labels[1]).toMatch(/^word word .*\.\.\.$/)
      expect(labels[1].length).toBeLessThanOrEqual(60)
      expect(await page.evaluate(() => 'hacked' in window)).toBe(false)
      await expect(lanes(page).nth(3).locator('button')).toHaveCount(200)
      await expect(page.locator('#strips .badge')).toHaveCount(0)
      await expect(page.locator('#total')).toHaveText('/ 3.97s')
      await page.keyboard.press('Space')
      await expect(frame(page)).toHaveText('F 119', { timeout: 15_000 }) // through all four, to the end
      await expect(page.locator('.error')).toHaveCount(0)
    },
  )
})

test('the Scene menu copies a prompt that adds Parts, only while some Scene has none, naming those Scenes', async () => {
  await withFilm({ 'old.html': scene(1), 'new.html': scene(1, PARTS), 'older.html': scene(1), 'broken.html': '<canvas id="c" width="1" height="1"></canvas>' }, async (page, save, dir, app) => {
    const had = await app.evaluate(({ clipboard }) => clipboard.readText())
    const copied = () => app.evaluate(({ clipboard }) => clipboard.readText())
    const offered = async (yes: boolean) => {
      await open(page, 'Scene')
      await expect(item(page, 'Copy Parts prompt')).toHaveAttribute('aria-disabled', String(!yes))
      await page.keyboard.press('Escape')
    }
    try {
      await pick(page, 'Scene', 'Copy Parts prompt')
      await expect(page.locator('#toast')).toHaveText('Prompt copied')
      // A Scene that did not open is not named: whether it has Parts is unknown.
      await expect.poll(copied).toContain('These Scenes have no Parts: old.html, older.html. ')
      expect(await copied()).toContain(`Project folder (open in KapeCut now): ${dir}\n`)
      expect(await copied()).toMatch(/SKILL\.md`[\s\S]*session\.json and confirm/)

      writeFileSync(join(dir, 'old.html'), scene(1, PARTS))
      await expect(clip(page, 'headline')).toHaveCount(2)
      await pick(page, 'Scene', 'Copy Parts prompt')
      await expect.poll(copied).toContain('These Scenes have no Parts: older.html. ')
      writeFileSync(join(dir, 'older.html'), scene(1, PARTS))
      await expect(clip(page, 'headline')).toHaveCount(3)
      await offered(false)

      writeFileSync(join(dir, 'new.html'), scene(1)) // the Agent took them out
      await expect(clip(page, 'headline')).toHaveCount(2)
      await offered(true)
      writeFileSync(join(dir, 'new.html'), '<canvas id="c" width="1" height="1"></canvas>') // breaks after it had opened
      await expect(page.locator('#strips .badge')).toHaveCount(2)
      await offered(false)
      save(['old.html', 'older.html'])
      await expect(page.locator('#strips > div')).toHaveCount(2)
      await offered(false)
    } finally {
      await app.evaluate(({ clipboard }, text) => clipboard.writeText(text), had)
    }
  })
})
