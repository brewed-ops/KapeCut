import { expect, test, type Page } from '@playwright/test'
import { launch } from './launch'
import { crewTab } from './menu'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// The Code panel (#71): the file of the Scene on screen, read only.

const scene = (color: string, extra = '') => `<canvas id="c" width="192" height="108"></canvas>
<script>
  // fills the picture
  const g = document.getElementById('c').getContext('2d')
  window.TOTAL = 0.5
  window.renderAt = () => { g.fillStyle = '${color}'; g.fillRect(0, 0, 192, 108) }
</script>
${extra}`

async function open(files: Record<string, string>, run: (page: Page, dir: string) => Promise<void>) {
  const dir = mkdtempSync(join(tmpdir(), 'kapecut-code-'))
  for (const [file, text] of Object.entries(files)) writeFileSync(join(dir, file), text)
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ name: 'Code', size: { w: 192, h: 108 }, fps: 30, scenes: Object.keys(files) }))
  const { app, page } = await launch({ project: dir })
  try {
    await page.setViewportSize({ width: 1440, height: 900 })
    await crewTab(page, 'Code')
    await run(page, dir)
  } finally {
    await app.close()
    rmSync(dir, { recursive: true, force: true, maxRetries: 10 })
  }
}
const code = (page: Page) => page.locator('#code')
const lines = (page: Page) => code(page).locator('.ln')
const shown = async (page: Page) => (await lines(page).allTextContents()).join('\n')
/** What Copy puts on the clipboard, without touching the user's own. */
const copied = (page: Page) =>
  page.evaluate(() => {
    const e = new ClipboardEvent('copy', { clipboardData: new DataTransfer(), bubbles: true, cancelable: true })
    document.getSelection()!.focusNode!.dispatchEvent(e)
    return e.clipboardData!.getData('text/plain')
  })

test('shows the file of the Scene on screen as it is on disk, numbered, and follows the film to the next one', async () => {
  const [a, b] = [scene('#ff0000'), scene('#00ff00', '<!-- the second -->')]
  await open({ 'a.html': a, 'b.html': b }, async (page) => {
    await expect(code(page)).toBeVisible()
    await expect(page.locator('#code-file')).toHaveText('a.html')
    await expect.poll(() => shown(page)).toBe(a)
    await expect(lines(page).nth(6)).toHaveAttribute('data-n', '7')
    await page.locator('#play').click()
    await expect(page.locator('#code-file')).toHaveText('b.html')
    await expect.poll(() => shown(page)).toBe(b)
  })
})

test('a save shows within a second and marks the lines it changed for a moment', async () => {
  await open({ 'a.html': scene('#ff0000') }, async (page, dir) => {
    await expect(lines(page).nth(5)).toContainText('#ff0000')
    await expect(code(page).locator('.changed')).toHaveCount(0) // opening a file is not a change
    writeFileSync(join(dir, 'a.html'), scene('#0000ff', '<!-- new -->'))
    await expect(lines(page).nth(5)).toContainText('#0000ff', { timeout: 1000 })
    await expect(code(page).locator('.changed')).toHaveText([/#0000ff/, '<!-- new -->'])
    const tint = () => lines(page).nth(5).evaluate((el) => Number(getComputedStyle(el, '::after').opacity))
    await expect.poll(tint).toBeGreaterThan(0)
    await expect(code(page).locator('.changed')).toHaveCount(0)
    await expect.poll(tint).toBe(0)
  })
})

test('a change out of view scrolls into it', async () => {
  const long = (word: string) => scene('#ff0000', Array.from({ length: 400 }, (_, i) => `<!-- ${i === 350 ? word : i} -->`).join('\n'))
  await open({ 'a.html': long('before') }, async (page, dir) => {
    await expect(lines(page).first()).toBeInViewport()
    writeFileSync(join(dir, 'a.html'), long('after'))
    await expect(code(page).locator('.changed')).toBeInViewport()
    await expect(code(page).locator('.changed')).toHaveText('<!-- after -->')
  })
})

test('the text selects and copies as it is in the file, and nothing edits it', async () => {
  const a = scene('#ff0000', Array.from({ length: 3000 }, (_, i) => `<!-- ${i} -->`).join('\r\n'))
  await open({ 'a.html': a }, async (page) => {
    const line = (await lines(page).nth(3).boundingBox())!
    await page.mouse.click(line.x + 60, line.y + line.height / 2, { clickCount: 3 })
    expect((await copied(page)).trim()).toBe(a.split('\n')[3].trim())
    // Select all takes the code alone, the lines not scrolled to yet too.
    await page.keyboard.press('ControlOrMeta+a')
    expect(await copied(page)).toBe(a)
    await page.keyboard.type('zz')
    expect(await copied(page)).toBe(a)
    await expect(code(page).locator('input, textarea, [contenteditable]')).toHaveCount(0)
  })
})

test('code is text: its tags and scripts never become part of the editor', async () => {
  const evil = `<img src="x" onerror="if (self === top) self.ran = 1"><script>if (self === top) self.ran = 1</script>`
  await open({ 'a.html': scene('#ff0000', evil) }, async (page) => {
    await expect.poll(() => shown(page)).toContain(evil)
    await expect(code(page).locator('img, script, iframe, canvas')).toHaveCount(0)
    expect(await page.evaluate(() => 'ran' in self)).toBe(false)
  })
})

test('a very long file, one with a very long line too, opens and scrolls without a long stop', async () => {
  const wide = `<!-- ${'x'.repeat(2_000_000)} -->`
  const a = scene('#ff0000', wide + '\n' + Array.from({ length: 100_000 }, (_, i) => `<!-- line ${i} "text" -->`).join('\n'))
  await open({ 'a.html': scene('#00ff00'), 'b.html': a }, async (page) => {
    await page.evaluate(() => {
      const stops: number[] = ((self as unknown as { stops: number[] }).stops = [])
      new PerformanceObserver((l) => l.getEntries().forEach((e) => stops.push(e.duration))).observe({ entryTypes: ['longtask'] })
    })
    await page.locator('#play').click()
    await expect(page.locator('#code-file')).toHaveText('b.html')
    const at = (await code(page).boundingBox())!
    await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2)
    for (let i = 0; i < 40; i++) await page.mouse.wheel(0, 3000)
    await expect.poll(() => code(page).locator('#code-text').evaluate((el) => el.scrollTop)).toBeGreaterThan(100_000)
    // Whatever part is in view has its lines.
    await expect.poll(() => code(page).locator('#code-text').evaluate((el) => {
      const r = el.getBoundingClientRect()
      return document.elementFromPoint(r.x + 60, r.y + r.height / 2)?.className
    })).toBe('ln')
    expect(await lines(page).count()).toBeLessThan(10_000)
    const worst = await page.evaluate(() => Math.max(0, ...(self as unknown as { stops: number[] }).stops))
    expect(worst).toBeLessThan(400) // a slow CI runner's room; about 50 on a laptop
    // The long line is cut on screen and says so; Copy still gives all of it.
    await page.locator('#code-text').evaluate((el) => (el.scrollTop = 0))
    await expect(lines(page).nth(7).locator('.more')).toHaveAttribute('data-more', '+1,999,009 characters')
    await code(page).locator('#code-text').focus()
    await page.keyboard.press('ControlOrMeta+a')
    expect((await copied(page)).length).toBe(a.length)
  })
})

test('a Scene file that is gone says so', async () => {
  await open({ 'a.html': scene('#ff0000') }, async (page, dir) => {
    await expect(lines(page).first()).toBeVisible()
    rmSync(join(dir, 'a.html'))
    await expect(page.locator('#code-problem')).toHaveText('a.html is not in the Project folder.')
    await expect(lines(page)).toHaveCount(0)
    writeFileSync(join(dir, 'a.html'), scene('#00ff00'))
    await expect(lines(page).nth(5)).toContainText('#00ff00')
    await expect(page.locator('#code-problem')).toBeHidden()
  })
})
