import { expect, test, type Page } from '@playwright/test'
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launch } from './launch'
import { wav } from './wav'

// The one menu (menus/act-menu.ts): a right click on what lies on the Timeline or on a tile, and three dots in the right panel.

const scene = `<canvas id="c" width="320" height="180"></canvas><script src="kc-parts.js"></script><script>
  window.TOTAL = 2
  window.renderAt = kcParts([{ id: 'title', lane: 'type', text: 'Hello', from: 0.2, to: 1.8, x: 40, y: 40, w: 200, h: 60, size: 30, color: '#ffffff', ease: 'calm' }], () => {})
</script>`
async function withFilm(run: (page: Page, film: () => any) => Promise<void>) {
  const dir = mkdtempSync(join(tmpdir(), 'kapecut-acts-'))
  copyFileSync('skills/kapecut/kc-parts.js', join(dir, 'kc-parts.js'))
  for (const f of ['a.html', 'b.html']) writeFileSync(join(dir, f), scene)
  writeFileSync(join(dir, 'tone.wav'), wav(1))
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ name: 'Acts', size: { w: 320, h: 180 }, fps: 30, scenes: ['a.html', { file: 'b.html', join: { kind: 'fade', length: 0.5 } }], audio: [{ file: 'tone.wav', start: 0, volume: 1 }] }))
  const { app, page } = await launch({ project: dir })
  try {
    await run(page, () => JSON.parse(readFileSync(join(dir, 'project.json'), 'utf8')))
  } finally {
    await app.close()
    rmSync(dir, { recursive: true, force: true })
  }
}
const menu = (page: Page) => page.locator('#act-menu')
const act = (page: Page, name: string) => menu(page).getByRole('menuitem', { name, exact: true })
const title = (page: Page) => page.locator('#controls-title')

test('a right click picks what is under it and offers what can be done with it, on every kind of row', () =>
  withFilm(async (page) => {
    for (const [at, kind, offers] of [
      ['#strips > div:nth-child(1)', 'Clip', 'Split at the playhead'],
      ['#lanes .lane', 'Sound', 'Hear it alone'],
      ['#part-lanes [data-lane="type"] button', 'Words', 'Edit'],
      ['#joins .join:not(.add) .bar', 'Transition', 'Remove'],
    ] as const) {
      await page.locator(at).first().click({ button: 'right', position: { x: 40, y: 8 } })
      await expect(title(page)).toHaveText(kind)
      await expect(act(page, offers)).toBeVisible()
      await expect(menu(page).getByRole('menuitem').last()).toContainText('Remove')
      await page.keyboard.press('Escape')
      await expect(menu(page)).toBeHidden()
      await expect(title(page)).toHaveText(kind) // Escape closed the menu alone
    }
  }))

test('the three dots in the right panel have the same menu, and an act there is one step', () =>
  withFilm(async (page, film) => {
    const more = page.locator('#controls-more')
    await expect(more).toBeHidden() // the film itself has none
    await page.locator('#strips > div').first().click({ position: { x: 30, y: 10 } })
    await more.click()
    await act(page, 'Duplicate').click()
    await expect.poll(() => film().scenes.length).toBe(3)
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => film().scenes.length).toBe(2)
  }))

test('a click with Ctrl on a Mac opens the menu and moves nothing', () => {
  test.skip(process.platform !== 'darwin')
  return withFilm(async (page) => {
    const at = await page.locator('#frame-no').textContent()
    await page.locator('#strips > div').nth(1).click({ modifiers: ['Control'], position: { x: 120, y: 10 } })
    await expect(menu(page)).toBeVisible()
    await expect(page.locator('#frame-no')).toHaveText(at!)
  })
})

test('a click on a tile puts it into the film at the playhead; its menu puts it at the end and copies its path', () =>
  withFilm(async (page, film) => {
    const tile = page.locator('#file-list li[data-file="tone.wav"]')
    await page.locator('#scrub').evaluate((el: HTMLInputElement) => ((el.value = '1'), el.dispatchEvent(new Event('input'))))
    await tile.click({ position: { x: 10, y: 10 } })
    await expect.poll(() => film().audio.map((a: { start: number }) => a.start)).toEqual([0, 1])
    await expect(page.locator('#file-list li[data-picked]')).toHaveCount(0)
    await tile.click({ button: 'right', position: { x: 10, y: 10 } })
    await act(page, 'Add at the end').click()
    await expect.poll(() => film().audio.length).toBe(3)
    await tile.hover()
    await tile.getByRole('button', { name: 'What to do with tone.wav' }).click()
    await act(page, 'Copy the path').click()
    await expect(page.locator('#files-status')).toHaveText('Copied tone.wav')
  }))
