import { expect, test, type Page } from '@playwright/test'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launch } from './launch'

// The ask box under the picture (docs/design/editor-by-hand.md, 2): in sight for every film, it says what it will change and who does it.
const PAGE = (part: string) => `<canvas id="c" width="W" height="H"></canvas><script src="kc-parts.js"></script><script>window.TOTAL = 2; window.PARTS = [{ id: "${part}", lane: "type", label: "${part}", t: [0, 2] }]; window.renderAt = () => {}</script>`
const film = async (w: number, h: number) => {
  const dir = mkdtempSync(join(tmpdir(), 'kapecut-ask-'))
  for (const name of ['pour', 'cup']) writeFileSync(join(dir, `${name}.html`), PAGE(name).replace('W', `${w}`).replace('H', `${h}`))
  writeFileSync(join(dir, 'kc-parts.js'), '')
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ name: 'Ask', size: { w, h }, fps: 30, scenes: ['pour.html', 'cup.html'] }))
  return launch({ project: dir })
}
const about = (page: Page) => page.locator('#ask-about')
const strip = (page: Page, n: number) => page.locator('#strips > div').nth(n)

for (const [shape, w, h] of [['wide', 1920, 1080], ['tall', 1080, 1920]] as const)
  test(`${shape}: at every window the field has 200 px, Note and Pencil have their words, and all of it is in the box`, async () => {
    const { app, page } = await film(w, h)
    try {
      for (const [width, height] of [[1000, 600], [1440, 900], [1920, 1080]]) {
        await page.setViewportSize({ width, height })
        for (const picked of [false, true]) {
          if (picked) await strip(page, 1).click()
          else await page.locator('#ask-about:enabled').click({ timeout: 300 }).catch(() => {})
          const at = `${width} ${picked ? 'a clip' : 'the film'}`
          await expect(page.getByRole('textbox', { name: 'Ask for a change' }), at).toBeVisible()
          expect(await page.locator('#ask-text').evaluate((el) => el.clientWidth), at).toBeGreaterThanOrEqual(200)
          for (const word of ['Note', 'Pencil']) await expect(page.locator('#ask-box').getByText(word, { exact: true }), at).toBeVisible()
          const out = await page.locator('#ask-box').evaluate((box) => {
            const b = box.getBoundingClientRect()
            return [...box.querySelectorAll<HTMLElement>('button, textarea')].filter((el) => el.checkVisibility() && !el.closest('#ask-ideas, .ai-list')).filter((el) => ((r) => r.left < b.left || r.right > b.right || r.bottom > b.bottom || el.scrollWidth > el.clientWidth + 1)(el.getBoundingClientRect())).map((el) => el.id || el.textContent)
          })
          expect(out, at).toEqual([])
        }
      }
    } finally {
      await app.close()
    }
  })

test('it is about what is picked, the x makes it the whole film, and the next pick is asked about again', async () => {
  const { app, page } = await film(1920, 1080)
  try {
    await expect(about(page)).toHaveText('The whole film')
    await expect(about(page)).toBeDisabled()
    const top = (await page.locator('#ask-box').boundingBox())!.y
    await strip(page, 0).click()
    await expect(about(page)).toHaveText('This clip')
    await about(page).click()
    await expect(about(page)).toHaveText('The whole film')
    await expect(page.locator('#ask-text')).toBeFocused()
    await strip(page, 1).click()
    await expect(about(page)).toHaveText('This clip')
    expect((await page.locator('#ask-box').boundingBox())!.y).toBe(top) // the picture keeps its size
  } finally {
    await app.close()
  }
})
