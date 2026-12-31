import { expect, test, type Page } from '@playwright/test'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { boxOf } from './box'
import { launch } from './launch'

// What is picked is one thing, whatever kind it is: a Strip, a join or an effect over the film. The keys work on that one.
const scene = `<canvas id="c" width="320" height="240"></canvas><script>
  const g = document.getElementById('c').getContext('2d')
  window.TOTAL = 2
  window.renderAt = (t) => { g.fillStyle = 'rgb(40, ' + Math.round(60 + 60 * t) + ', 120)'; g.fillRect(0, 0, 320, 240) }
</script>`
const FILM = { size: { w: 320, h: 240 }, fps: 30, scenes: ['a.html', { file: 'b.html', join: { kind: 'fade', length: 0.4 } }], effects: [{ kind: 'grain', start: 1, end: 2 }, { kind: 'vignette', start: 2.5, end: 3.5 }] }
type Film = { scenes: unknown[]; effects?: { kind: string; start: number; end: number }[] }
async function withFilm(run: (page: Page, film: () => Film) => Promise<void>) {
  const dir = mkdtempSync(join(tmpdir(), 'kapecut-one-'))
  writeFileSync(join(dir, 'project.json'), JSON.stringify(FILM))
  for (const file of ['a.html', 'b.html']) writeFileSync(join(dir, file), scene)
  const { app, page } = await launch({ project: dir })
  try {
    await page.locator('#export:enabled').waitFor()
    await expect(effect(page, 0)).toBeVisible()
    await run(page, () => JSON.parse(readFileSync(join(dir, 'project.json'), 'utf8')))
  } finally {
    await app.close()
  }
}
const effect = (page: Page, i: number) => page.locator('#stretch-lane button').nth(i)
const strip = (page: Page, i: number) => page.locator('#strips > div').nth(i)
const bar = (page: Page) => page.locator('#joins .join .bar').first()
/** How many Strips, joins and effects over the film are picked. */
const picked = (page: Page) => page.evaluate(() => ['#strips > [aria-selected="true"]', '#joins > .picked', '#stretch-lane > .picked'].map((s) => document.querySelectorAll(s).length))
const starts = (film: Film) => (film.effects ?? []).map((e) => Math.round(e.start * 30))
const letGoOfFocus = (page: Page) => page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())

test('an effect over the film with the focus: arrows move it a Frame, a held one is one step, Delete removes it, Undo brings it back', () =>
  withFilm(async (page, film) => {
    await effect(page, 0).focus()
    await page.keyboard.press('ArrowLeft')
    await expect.poll(() => starts(film())).toEqual([29, 75])
    await expect(effect(page, 0)).toBeFocused()
    for (let i = 0; i < 3; i++) await page.keyboard.down('ArrowRight')
    await page.keyboard.up('ArrowRight')
    await expect.poll(() => starts(film())).toEqual([32, 75])
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => starts(film())).toEqual([29, 75])
    await effect(page, 0).focus()
    await page.keyboard.down('Delete')
    await page.keyboard.down('Delete') // held: the next one stays
    await page.keyboard.up('Delete')
    await expect.poll(() => starts(film())).toEqual([75])
    expect(film().scenes).toHaveLength(2)
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => starts(film())).toEqual([29, 75])
  }))

test('Enter on an effect over the film opens its sliders, a drag moves it, and Escape lets go of a join', () =>
  withFilm(async (page, film) => {
    await effect(page, 1).focus()
    await page.keyboard.press('Enter')
    await expect(page.locator('.fx-name[aria-expanded="true"]')).toHaveText('Dark edges')
    await page.locator('#snap').click() // off
    const [box, track] = [await boxOf(effect(page, 0)), await boxOf(page.locator('#tl-track'))]
    await page.mouse.move(box.x + box.width / 2, box.y + 6)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width / 2 + track.width / 16, box.y + 6, { steps: 5 })
    await page.mouse.up()
    await expect.poll(() => starts(film())[0]).toBeGreaterThan(34)

    await bar(page).click()
    await expect(page.locator('#join-pop')).toBeVisible()
    await page.keyboard.press('Escape') // its window
    await expect(page.locator('#join-pop')).toBeHidden()
    expect((await picked(page))[1]).toBe(1)
    await page.keyboard.press('Escape')
    await expect.poll(async () => (await picked(page))[1]).toBe(0)
  }))

test('a click on an effect over the film lets go of the Strip, and every key is then for the effect', () =>
  withFilm(async (page, film) => {
    await strip(page, 0).click({ position: { x: 30, y: 10 } })
    expect(await picked(page)).toEqual([1, 0, 0])
    await effect(page, 0).click()
    await expect.poll(() => picked(page)).toEqual([0, 0, 1])
    await expect(page.locator('.fx-name[aria-expanded="true"]')).toHaveText('Film grain')
    await expect(page.locator('#tl-selected')).toContainText('Film grain over the film, 1.00s to 2.00s')
    await letGoOfFocus(page)
    await page.keyboard.press('.')
    await expect.poll(() => starts(film())).toEqual([31, 75])
    await expect(page.locator('#tl-selected')).toContainText('1.03s to 2.03s')
    await page.keyboard.press('Shift+Comma')
    await expect.poll(() => starts(film())).toEqual([21, 75])
    await page.keyboard.press('Delete')
    await expect.poll(() => starts(film())).toEqual([75])
    expect(film().scenes).toHaveLength(2)
    expect(await picked(page)).toEqual([0, 0, 0])
    await expect(page.locator('dialog[open]')).toHaveCount(0)
  }))

test('a Strip, a join and an effect over the film let go of each other, by click, drag, key and Escape', () =>
  withFilm(async (page, film) => {
    await bar(page).click()
    await expect(page.locator('#join-pop')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.locator('#join-pop')).toBeHidden()
    expect(await picked(page)).toEqual([0, 1, 0])
    await effect(page, 1).click()
    await expect.poll(() => picked(page)).toEqual([0, 0, 1])
    await bar(page).click()
    await expect.poll(() => picked(page)).toEqual([0, 1, 0])
    await expect(page.locator('#join-pop')).toBeVisible()
    await page.keyboard.press('Escape')

    await effect(page, 1).click()
    await strip(page, 1).click({ position: { x: 100, y: 10 } })
    await expect.poll(() => picked(page)).toEqual([1, 0, 0])
    await expect(page.locator('.fx-name[aria-expanded="true"]')).toHaveCount(0) // nothing shows sliders of what is not picked

    const box = await boxOf(effect(page, 0))
    await page.mouse.move(box.x + box.width / 2, box.y + 6)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width / 2 - 40, box.y + 6, { steps: 5 })
    await page.mouse.up()
    await expect.poll(() => picked(page)).toEqual([0, 0, 1])
    await letGoOfFocus(page)
    await page.keyboard.press('Escape')
    await expect.poll(() => picked(page)).toEqual([0, 0, 0])

    // By key from another thing: the one with the focus is meant.
    await strip(page, 0).click({ position: { x: 30, y: 10 } })
    await effect(page, 1).focus()
    await page.keyboard.press('ArrowRight')
    await expect.poll(() => picked(page)).toEqual([0, 0, 1])
    await expect.poll(() => starts(film())[1]).toBe(76)
    // Everything that can be picked together, and none of what cannot.
    await letGoOfFocus(page)
    await page.keyboard.press('ControlOrMeta+a')
    await expect.poll(() => picked(page)).toEqual([2, 0, 0])
  }))

test('an effect put on is picked, stays picked while another list comes, and is let go when Undo takes it out', () =>
  withFilm(async (page, film) => {
    await page.keyboard.press('e')
    await page.locator('#fx-pages').getByRole('button', { name: 'Effects', exact: true }).click()
    await page.getByRole('button', { name: 'Over film' }).click()
    await strip(page, 0).click({ position: { x: 30, y: 10 } })
    await page.locator('#fx-wall [data-id="glow"]').first().click()
    await expect.poll(() => film().effects?.length).toBe(3)
    await expect.poll(() => picked(page)).toEqual([0, 0, 1])
    await expect(page.locator('.fx-name[aria-expanded="true"]')).toHaveText('Soft glow')
    await page.getByRole('button', { name: 'Soft glow earlier' }).click()
    await expect.poll(() => film().effects?.map((e) => e.kind)).toEqual(['grain', 'glow', 'vignette'])
    await expect(page.locator('.fx-name[aria-expanded="true"]')).toHaveText('Soft glow')
    await letGoOfFocus(page)
    await page.keyboard.press('ControlOrMeta+z')
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => film().effects?.length).toBe(2)
    await expect.poll(() => picked(page)).toEqual([0, 0, 0])
  }))
