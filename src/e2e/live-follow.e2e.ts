import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join, resolve } from 'node:path'
import type { crew } from '../renderer/crew/crew-ui'
import { fakeAgent } from './fake-agent'
import { launch } from './launch'

// The editor goes along with the user's AI while it works, until the user takes over (ADR 0022).

type Hooked = Window & { kapecutCrew: typeof crew }
const scene = (word: string) => `<canvas id="c"></canvas>
<script>
const k = Number(new URLSearchParams(location.search).get('scale') ?? 1)
Object.assign(document.getElementById('c'), { width: 2 * Math.round(96 * k), height: 2 * Math.round(54 * k) })
window.TOTAL = 2
window.PARTS = [{ lane: 'layout', label: '${word} card', from: 0.2, to: 2 }, { lane: 'type', label: '${word}', from: 1.4, to: 2 }]
window.renderAt = () => {}
</script>`
const film = (scenes: string[]) => JSON.stringify({ name: 'Follow', size: { w: 192, h: 108 }, fps: 30, scenes })
type On = { page: Page; app: ElectronApplication; save(file: string, text: string): void; news(e: object): Promise<void> }

async function withApp(run: (on: On) => Promise<void>) {
  const dir = mkdtempSync(join(tmpdir(), 'kapecut-live-follow-'))
  const save = (file: string, text: string) => writeFileSync(join(dir, file), text)
  for (const f of ['one', 'two', 'three']) save(`${f}.html`, scene(f))
  save('project.json', film(['one.html', 'two.html', 'three.html']))
  const { app, page } = await launch({ project: dir })
  let n = 0
  const news = (e: object) => app.evaluate(({ BrowserWindow }, e) => BrowserWindow.getAllWindows()[0].webContents.send('agent:news', e), { run: 1, n: n++, at: Date.now(), agent: 'claude', ...e })
  try {
    await page.setViewportSize({ width: 1280, height: 900 })
    await expect(page.locator('#part-lanes button')).toHaveCount(6)
    await run({ page, app, save, news })
  } finally {
    await app.close()
    rmSync(dir, { recursive: true, force: true, maxRetries: 10 })
  }
}
const onStage = (page: Page) => page.locator('#strips > div[aria-current]').getAttribute('data-file')
const frame = async (page: Page) => Number((await page.locator('#frame-no').textContent())!.replace(/\D/g, ''))
const again = (page: Page) => page.getByRole('button', { name: 'Follow your AI' })

test('the Stage goes to the Scene in hand and through one that comes in; a press stops that, and the button starts it again', async () => {
  test.setTimeout(60_000)
  await withApp(async ({ page, save, news }) => {
    await news({ kind: 'started' })
    await expect(again(page)).toBeHidden()
    await news({ kind: 'does', what: 'reads', file: 'three.html' })
    await expect.poll(() => onStage(page)).toBe('three.html')

    // A new Scene: the playhead goes through it, to the moment each Part shows
    await page.evaluate(() => {
      const w = window as unknown as { frames: number[] }
      w.frames = []
      new MutationObserver(() => w.frames.push(Number(document.getElementById('frame-no')!.textContent!.replace(/\D/g, '')))).observe(document.getElementById('frame-no')!, { childList: true, characterData: true, subtree: true })
    })
    save('four.html', scene('four'))
    save('project.json', film(['one.html', 'two.html', 'three.html', 'four.html']))
    await expect.poll(() => onStage(page), { timeout: 8000 }).toBe('four.html')
    await expect.poll(() => frame(page), { timeout: 10_000 }).toBeGreaterThanOrEqual(180 + 1.4 * 30)
    const seen = (await page.evaluate(() => (window as unknown as { frames: number[] }).frames)).filter((f) => f >= 180)
    expect(new Set(seen).size).toBeGreaterThan(3) // through it, not to its end in one step; CI's Macs show 6 of its Frames
    expect(seen).toEqual([...seen].sort((a, b) => a - b))
    // It stays at the new Scene, not back to the one before it, until there is work there again
    await page.waitForTimeout(2500)
    expect(await onStage(page)).toBe('four.html')
    await news({ kind: 'does', what: 'reads', file: 'three.html' })
    await expect.poll(() => onStage(page)).toBe('three.html')

    // The user presses on the ruler: the film is theirs, whatever the AI does
    const [ruler, one] = [(await page.locator('#ruler').boundingBox())!, (await page.locator('#strips > div').first().boundingBox())!]
    await page.mouse.click(one.x + one.width / 2, ruler.y + ruler.height - 4)
    await expect(again(page)).toBeVisible()
    await expect.poll(() => onStage(page)).toBe('one.html')
    const stood = await frame(page)
    await news({ kind: 'does', what: 'reads', file: 'two.html' })
    save('three.html', scene('third'))
    await expect(page.locator('#part-lanes button').filter({ hasText: /^third$/ })).toHaveCount(1)
    await page.waitForTimeout(1500)
    expect([await onStage(page), await frame(page)]).toEqual(['one.html', stood])

    await again(page).click()
    await expect(again(page)).toBeHidden()
    await expect.poll(() => onStage(page)).toBe('two.html')

    // A key of the film is the user's hand too, and with the Run the button goes
    await page.locator('body').press('ArrowRight')
    await expect(again(page)).toBeVisible()
    await news({ kind: 'done' })
    await expect(again(page)).toBeHidden()
  })
})

test('a page is seen being written, as text only, with the code cursor at its end; the saved file is the truth', async () => {
  test.setTimeout(60_000)
  await withApp(async ({ page, save, news }) => {
    const live = page.locator('#code-live')
    await news({ kind: 'started' })
    await expect(live).toBeHidden()
    await news({ kind: 'begins', what: 'writes', file: 'two.html' })
    await news({ kind: 'types', file: 'two.html', text: '<canvas id="c"></canvas>\n<img src="x" onerror="window.bad = 1">\n' })
    await news({ kind: 'types', file: 'two.html', text: "window.PARTS = [{ lane: 'type'" })
    await expect(live).toBeVisible()
    await expect.poll(() => live.textContent()).toContain('onerror="window.bad = 1">')
    await expect.poll(() => live.textContent()).toContain("window.PARTS = [{ lane: 'type'")
    expect(await live.locator('img, canvas, script').count()).toBe(0)
    expect(await page.evaluate(() => (window as unknown as { bad?: number }).bad)).toBeUndefined()
    await expect
      .poll(() =>
        page.evaluate(() => {
          const [box, at] = [document.getElementById('code')!.getBoundingClientRect(), (window as unknown as Hooked).kapecutCrew.at('code')]
          return !!at && at.x > box.left && at.x < box.right && at.y > box.top && at.y < box.bottom
        }),
      )
      .toBe(true)
    await expect(page.locator('#strips > [data-now]')).toHaveAttribute('data-file', 'two.html')

    save('two.html', scene('second'))
    await news({ kind: 'does', what: 'writes', file: 'two.html' })
    await expect(live).toBeHidden({ timeout: 8000 })
    await expect(page.locator('#code-text')).toContainText("label: 'second card'")
  })
})

test("KapeCut's look at the film is seen: which Scene, on its Strip and in words", async () => {
  test.setTimeout(60_000)
  const root = mkdtempSync(join(tmpdir(), 'kapecut-live-check-'))
  const [dir, bin] = ['Film', 'bin'].map((name) => join(root, name))
  for (const d of [dir, bin, join(dir, '.kapecut')]) mkdirSync(d)
  const stand = resolve('src/main/stand-in-agent.mjs')
  fakeAgent(bin, stand)
  writeFileSync(join(dir, '.kapecut', 'brief.json'), JSON.stringify({ version: 1, way: 'scratch', notes: '' }))
  writeFileSync(join(dir, 'one.html'), scene('one'))
  writeFileSync(join(dir, 'first-pour.html'), scene('at 80px')) // the stand-in makes 107px of it
  writeFileSync(join(dir, 'project.json'), film(['one.html', 'first-pour.html']))
  const { app, page } = await launch({ project: dir, env: { PATH: bin + delimiter + process.env.PATH } })
  try {
    await page.evaluate(() => {
      const w = window as unknown as { told: string[] }
      w.told = []
      const look = () => {
        const [said, lit] = [document.getElementById('run-did')!.textContent!, document.querySelector<HTMLElement>('#strips > [data-now]')?.dataset.file]
        const now = `${said} ${lit}`
        if (said.includes('Checking') && !w.told.includes(now)) w.told.push(now)
      }
      new MutationObserver(look).observe(document.getElementById('main')!, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ['data-now'] })
    })
    const box = page.getByRole('textbox', { name: 'Ask for a change' })
    await box.fill('bigger')
    await box.press('Enter')
    await expect(page.locator('#run-text')).toHaveText(/^Done/, { timeout: 30_000 })
    const told = await page.evaluate(() => (window as unknown as { told: string[] }).told)
    expect(told.some((t) => /Checking clip 1 of 2.* one\.html$/.test(t)), told.join(' | ')).toBe(true)
    expect(told.some((t) => /Checking clip 2 of 2.* first-pour\.html$/.test(t)), told.join(' | ')).toBe(true)
    await expect(page.locator('[data-now]')).toHaveCount(0)
  } finally {
    await app.close()
    rmSync(root, { recursive: true, force: true, maxRetries: 10 })
  }
})
