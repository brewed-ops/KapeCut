import { expect, test, type Page } from '@playwright/test'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launch } from './launch'

// The Effects tab (ADR 0032): everything a hand puts on lands in project.json as one step, and the film opens again the same.
const [W, H] = [320, 240]
const scene = (field: string) => `<canvas id="c" width="${W}" height="${H}"></canvas><script>
  const g = document.getElementById('c').getContext('2d')
  window.TOTAL = 2
  window.renderAt = (t) => { g.fillStyle = '${field}'; g.fillRect(0, 0, ${W}, ${H}); g.fillStyle = '#f4ecd8'; g.fillRect(40 + 60 * t, 70, 100, 100) }
</script>`
function project() {
  const dir = mkdtempSync(join(tmpdir(), 'kapecut-tab-'))
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ size: { w: W, h: H }, fps: 30, scenes: ['a.html', 'b.html', 'c.html'] }))
  for (const [file, field] of [['a', '#2a4a7c'], ['b', '#7c3a2a'], ['c', '#2a7c4a']]) writeFileSync(join(dir, `${file}.html`), scene(field))
  return dir
}
const read = (dir: string) => JSON.parse(readFileSync(join(dir, 'project.json'), 'utf8'))
const tile = (page: Page, id: string) => page.locator(`#fx-wall [data-id="${id}"]`).first()
const turnTo = (page: Page, name: string) => page.locator('#fx-pages').getByRole('button', { name, exact: true }).click()
/** Sets a slider as a drag of it does: looks on the way, one write as it lets go. */
const slide = (page: Page, name: string, value: number) =>
  page.locator('.fx-slider', { hasText: name }).locator('input').evaluate((el, value) => {
    const range = el as HTMLInputElement
    range.dispatchEvent(new PointerEvent('pointerdown'))
    for (const v of [value / 2, value]) (range.value = String(v)), range.dispatchEvent(new Event('input', { bubbles: true }))
    range.dispatchEvent(new Event('change', { bubbles: true }))
  }, value)
/** The Stage as it is on screen, small. */
const stage = (page: Page) =>
  page.evaluate(async () => {
    await new Promise((r) => setTimeout(r, 200))
    const g = Object.assign(document.createElement('canvas'), { width: 16, height: 12 }).getContext('2d', { willReadFrequently: true })!
    const two = document.getElementById('stage-join') as HTMLCanvasElement
    g.drawImage(two.hidden ? (document.querySelector<HTMLIFrameElement>('.stage iframe.current')!.contentWindow!.document.getElementById('c') as HTMLCanvasElement) : two, 0, 0, 16, 12)
    return [...g.getImageData(0, 0, 16, 12).data]
  })
const goTo = (page: Page, t: number) => page.locator('#scrub').evaluate((el, t) => (Object.assign(el, { step: 'any', value: String(t) }), void el.dispatchEvent(new Event('input'))), t)

test('a press, a drag and the sliders put on joins, effects and colour, each one step of Undo, and the film opens again the same', async () => {
  const dir = project()
  const errors: string[] = []
  let first = await launch({ project: dir })
  let { page } = first
  page.on('pageerror', (e) => errors.push(String(e)))
  let before: number[] = []
  try {
    await page.locator('#export:enabled').waitFor()
    await goTo(page, 1.9)
    await page.keyboard.press('e')
    await expect(page.locator('#fx-search')).toBeFocused()

    // A join: pressed, it goes on the cut nearest to the playhead; dragged, on the cut it is let go at; then on all.
    await tile(page, 'whip').click()
    await expect.poll(() => read(dir).scenes[1]).toEqual({ file: 'b.html', join: { kind: 'whip', length: 0.5 } })
    await expect(page.locator('#joins .join.picked .bar')).toContainText('Whip')
    await tile(page, 'circle').dragTo(page.locator('#strips > div').nth(2), { targetPosition: { x: 12, y: 10 } })
    await expect.poll(() => read(dir).scenes[2]).toEqual({ file: 'c.html', join: { kind: 'circle', length: 0.5 } })
    await slide(page, 'Length', 21)
    await expect.poll(() => read(dir).scenes[2].join.length).toBeCloseTo(0.7)
    await page.locator('#fx-foot').getByRole('button', { name: 'On all cuts' }).click()
    await expect.poll(() => read(dir).scenes[1].join).toEqual(read(dir).scenes[2].join)
    await page.locator('#fx-search').blur()
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => read(dir).scenes[1].join.kind).toBe('whip')

    // Effects on the picked Scene, their order, and one over the film.
    await page.locator('#strips > div').first().click({ position: { x: 30, y: 10 } })
    await turnTo(page, 'Effects')
    await tile(page, 'vignette').click()
    await expect.poll(() => read(dir).scenes[0]).toEqual({ file: 'a.html', effects: [{ kind: 'vignette' }] })
    await tile(page, 'zoom-in').click()
    await expect(page.locator('.fx-name')).toHaveText(['Dark edges', 'Slow zoom in'])
    await page.getByRole('button', { name: 'Slow zoom in earlier' }).click()
    await expect(page.locator('.fx-name')).toHaveText(['Slow zoom in', 'Dark edges'])
    await slide(page, 'How far', 0.8)
    await expect.poll(() => read(dir).scenes[0].effects).toEqual([{ kind: 'zoom-in', amount: 0.8 }, { kind: 'vignette' }])
    await page.getByRole('button', { name: 'Over film' }).click()
    await tile(page, 'grain').click()
    await expect.poll(() => read(dir).effects?.length).toBe(1)
    await expect(page.locator('#stretch-lane button')).toContainText('Film grain')
    await expect(page.locator('#tl-labels')).toContainText('effects')

    // Colour: a look, a slider, the same on all, and the film without it while the button is held.
    await turnTo(page, 'Colour')
    await tile(page, 'golden').click()
    await page.locator('.fx-hand summary').click()
    await expect(page.locator('.fx-slider', { hasText: 'Contrast' })).toBeVisible()
    await slide(page, 'Contrast', 0.4)
    await expect.poll(() => read(dir).scenes[0].color).toEqual({ look: 'golden', contrast: 0.4 })
    const dressed = await stage(page)
    const hold = page.getByRole('button', { name: 'Hold for before' })
    await hold.hover()
    await page.mouse.down()
    expect(await stage(page)).not.toEqual(dressed)
    await page.mouse.up()
    expect(await stage(page)).toEqual(dressed)
    await page.getByRole('button', { name: 'Same on all Scenes' }).click()
    await expect.poll(() => read(dir).scenes.map((s: { color?: object }) => s.color)).toEqual(Array(3).fill({ look: 'golden', contrast: 0.4 }))

    await goTo(page, 1)
    before = await stage(page)
    expect(errors).toEqual([])
  } finally {
    await first.app.close()
  }
  first = await launch({ project: dir })
  page = first.page
  try {
    await page.locator('#export:enabled').waitFor()
    await goTo(page, 1)
    expect(await stage(page)).toEqual(before)
    await page.locator('#stretch-lane button').click()
    await expect(page.locator('.fx-name')).toHaveText(['Film grain'])
    await page.locator('#stretch-lane button').press('Delete')
    await expect.poll(() => read(dir).effects ?? []).toEqual([])
    await expect(page.locator('#stretch-lane')).toBeHidden()
  } finally {
    await first.app.close()
  }
})

test('a refusal while the Effects tab is in front is read there: the tab stays, and what went well takes the words off', async () => {
  const dir = project()
  const { app, page } = await launch({ project: dir })
  try {
    await page.locator('#export:enabled').waitFor()
    await page.keyboard.press('e')
    await expect(page.locator('#fx-search')).toBeFocused()
    await page.locator('#strips > div').first().click({ position: { x: 30, y: 10 } })
    await page.keyboard.press('.')
    const said = page.locator('#files-status')
    await expect(said).toContainText('only sounds are nudged')
    await expect(said).toBeInViewport({ ratio: 1 })
    await expect(page.getByRole('status').filter({ hasText: 'only sounds are nudged' })).toHaveCount(1)
    await expect(page.locator('#effects')).toBeVisible()
    await page.locator('#message-close').click()
    await expect(said).toBeEmpty()
    await expect(page.locator('#message-close')).toBeHidden()

    await page.keyboard.press('.')
    await expect(said).toContainText('only sounds are nudged')
    await page.keyboard.press('ControlOrMeta+d')
    await expect.poll(() => read(dir).scenes.length).toBe(4)
    await expect(said).toBeEmpty()
    await expect(page.locator('#effects')).toBeVisible()
  } finally {
    await app.close()
  }
})
