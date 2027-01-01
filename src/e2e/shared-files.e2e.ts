import { expect, test } from '@playwright/test'
import { launch } from './launch'
import { scenePixel as pixel } from './scene-pixel'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// Two Scenes that draw with a helper from a script they share, as Claude's kc.js (#115).
const sceneHtml = (call: string) => `<canvas id="c" width="200" height="200"></canvas><script src="kc.js"></script><script>
  const g = document.getElementById('c').getContext('2d')
  window.TOTAL = 0.5
  window.renderAt = () => ${call}(g)
</script>`
const helper = (name: string, color: string) => `function ${name}(g) { g.fillStyle = '${color}'; g.fillRect(0, 0, 200, 200) }`

test('a Scene picks up an edited shared script without a reopen, and its Scene error clears once the script is fixed', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'kapecut-e2e-'))
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ size: { w: 200, h: 200 }, fps: 30, scenes: ['a.html', 'b.html'] }))
  writeFileSync(join(dir, 'kc.js'), helper('paint', '#ff0000'))
  writeFileSync(join(dir, 'a.html'), sceneHtml('paint'))
  writeFileSync(join(dir, 'b.html'), sceneHtml('lockup'))
  const { app, page } = await launch({ project: dir })
  try {
    await expect.poll(() => pixel(page)).toEqual([255, 0, 0])
    const badge = page.locator('#scene-list li').nth(1).locator('.badge')
    await expect(badge).toBeVisible()
    await page.locator('#scene-list li > button:first-child').nth(1).click()
    await expect(page.locator('.error')).toContainText('lockup is not defined')
    await page.locator('#scene-list li > button:first-child').nth(0).click()
    await expect.poll(() => pixel(page)).toEqual([255, 0, 0])

    // The edit lands in kc.js only: no Scene page is saved.
    writeFileSync(join(dir, 'kc.js'), helper('paint', '#0000ff') + '\n' + helper('lockup', '#00ff00'))
    await expect.poll(() => pixel(page)).toEqual([0, 0, 255])
    await expect(badge).toBeHidden()
    await page.locator('#scene-list li > button:first-child').nth(1).click()
    await expect(page.locator('.error')).toHaveCount(0)
    await expect.poll(() => pixel(page)).toEqual([0, 255, 0])
  } finally {
    await app.close()
    rmSync(dir, { recursive: true, force: true, maxRetries: 10 })
  }
})

test('what the AI keeps for itself opens no Scene again; a file a Scene has asked for in vain opens them', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'kapecut-e2e-'))
  const put = (file: string, text: string) => writeFileSync(join(dir, file), text)
  put('project.json', JSON.stringify({ size: { w: 200, h: 200 }, fps: 30, scenes: ['a.html'] }))
  put('a.html', `<script src="late one.js"></script>${sceneHtml('(window.paint ?? ((g) => { g.fillStyle = "#ff0000"; g.fillRect(0, 0, 200, 200) }))')}`)
  put('kc.js', '')
  const { app, page } = await launch({ project: dir })
  type Marked = Window & { old?: boolean }
  const old = () => page.evaluate(() => !!(document.querySelector<HTMLIFrameElement>('iframe[data-scene]')!.contentWindow as Marked).old)
  try {
    await page.evaluate(() => void ((document.querySelector<HTMLIFrameElement>('iframe[data-scene]')!.contentWindow as Marked).old = true))
    await page.locator('#files-all').click()
    put('plan.md', 'Nothing a Scene shows')
    await expect(page.locator('#file-list li[data-file="plan.md"]')).toBeVisible() // it was heard of
    await page.waitForTimeout(500)
    expect(await old()).toBe(true)
    put('late one.js', helper('paint', '#0000ff'))
    await expect.poll(() => pixel(page)).toEqual([0, 0, 255])
    expect(await old()).toBe(false)
  } finally {
    await app.close()
    rmSync(dir, { recursive: true, force: true, maxRetries: 10 })
  }
})

test('a Scene page the AI saves a few times before it is in the film opens no other Scene again (#150)', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'kapecut-e2e-'))
  const put = (file: string, text: string) => writeFileSync(join(dir, file), text)
  const film = (...scenes: string[]) => put('project.json', JSON.stringify({ size: { w: 200, h: 200 }, fps: 30, scenes }))
  film('a.html')
  put('kc.js', helper('paint', '#ff0000'))
  put('a.html', sceneHtml('paint'))
  put('b.html', sceneHtml('paint'))
  const { app, page } = await launch({ project: dir })
  type Marked = Window & { old?: boolean }
  const a = (mark = false) => page.evaluate((mark) => {
    const win = document.querySelector<HTMLIFrameElement>('iframe[data-scene="a.html"]')!.contentWindow as Marked
    return !!(mark ? (win.old = true) : win.old)
  }, mark)
  const listed = page.locator('#scene-list li')
  try {
    await a(true)
    await page.locator('#files-all').click()
    for (const round of [1, 2]) {
      put('b.html', `${sceneHtml('paint')}<!-- ${round} -->`)
      put(`heard-${round}.md`, '') // told after it
      await expect(page.locator(`#file-list li[data-file="heard-${round}.md"]`)).toBeVisible()
    }
    film('a.html', 'b.html')
    await expect(page.locator('iframe[data-scene]')).toHaveCount(2)
    await expect(listed).toHaveCount(2)
    expect(await a()).toBe(true)
  } finally {
    await app.close()
    rmSync(dir, { recursive: true, force: true, maxRetries: 10 })
  }
})

test('a saved Scene that is not on screen draws nothing on the one that is', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'kapecut-e2e-'))
  const put = (file: string, text: string) => writeFileSync(join(dir, file), text)
  const paint = (color: string) => sceneHtml(`((g) => { window.draws = (window.draws ?? 0) + 1; g.fillStyle = "${color}"; g.fillRect(0, 0, 200, 200) })`).replace('const g', `const k = Number(new URLSearchParams(location.search).get('scale') ?? 1)
  Object.assign(document.getElementById('c'), { width: 2 * Math.round(100 * k), height: 2 * Math.round(100 * k) })
  const g`)
  put('project.json', JSON.stringify({ size: { w: 200, h: 200 }, fps: 30, scenes: ['a.html', 'b.html'] }))
  put('a.html', paint('#ff0000'))
  put('b.html', paint('#00ff00'))
  const { app, page } = await launch({ project: dir })
  const drawsOf = (file: string) => page.evaluate((f) => (document.querySelector<HTMLIFrameElement>(`iframe[data-scene="${f}"]`)!.contentWindow as Window & { draws?: number; old?: boolean }).draws ?? 0, file)
  try {
    await expect.poll(() => pixel(page)).toEqual([255, 0, 0])
    await page.waitForTimeout(300)
    const before = await drawsOf('a.html')
    await page.evaluate(() => void ((document.querySelector<HTMLIFrameElement>('iframe[data-scene="b.html"]')!.contentWindow as Window & { old?: boolean }).old = true))
    put('b.html', paint('#0000ff'))
    await expect.poll(() => page.evaluate(() => !!(document.querySelector<HTMLIFrameElement>('iframe[data-scene="b.html"]')!.contentWindow as Window & { old?: boolean }).old)).toBe(false)
    await expect.poll(() => drawsOf('b.html')).toBe(1) // to see that it opens: its picture on the Timeline is drawn small, elsewhere
    await page.waitForTimeout(300)
    expect(await drawsOf('a.html')).toBe(before)
    expect(await pixel(page)).toEqual([255, 0, 0])
    put('a.html', paint('#ffff00'))
    await expect.poll(() => pixel(page)).toEqual([255, 255, 0])
    await page.waitForTimeout(300)
    expect(await drawsOf('a.html')).toBe(1)
  } finally {
    await app.close()
    rmSync(dir, { recursive: true, force: true, maxRetries: 10 })
  }
})

test('after a save the editor waits for no small picture: the playhead moves while one is still being made', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'kapecut-e2e-'))
  // Opened small, as for its picture on the Timeline, this Scene never gets done.
  const scene = (color: string) => `<canvas id="c" width="200" height="200"></canvas><script>
    const k = Number(new URLSearchParams(location.search).get('scale') ?? 1)
    const c = Object.assign(document.getElementById('c'), { width: 2 * Math.round(100 * k), height: 2 * Math.round(100 * k) })
    const g = c.getContext('2d')
    window.TOTAL = 1
    window.renderAt = (t) => {
      if (new URLSearchParams(location.search).has('scale') && (window.small = true)) return new Promise(() => {})
      g.fillStyle = t < 0.5 ? '${color}' : '#00ff00'
      g.fillRect(0, 0, c.width, c.height)
    }
  </script>`
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ size: { w: 200, h: 200 }, fps: 30, scenes: ['a.html'] }))
  writeFileSync(join(dir, 'a.html'), scene('#ff0000'))
  const { app, page } = await launch({ project: dir })
  try {
    await expect.poll(() => pixel(page)).toEqual([255, 0, 0])
    const strip = page.locator('#strips > div').first()
    await expect(strip).toHaveAttribute('style', /background-image/)
    writeFileSync(join(dir, 'a.html'), scene('#0000ff'))
    await expect.poll(() => pixel(page)).toEqual([0, 0, 255])
    await expect.poll(() => page.evaluate(() => [...document.querySelectorAll('iframe')].some((f) => (f.contentWindow as Window & { small?: boolean }).small))).toBe(true)
    await page.locator('#scrub').evaluate((el: HTMLInputElement) => ((el.step = 'any'), (el.value = '0.8'), el.dispatchEvent(new Event('input'))))
    await expect.poll(() => pixel(page), { timeout: 3000 }).toEqual([0, 255, 0])
    await expect(strip).toHaveAttribute('style', /background-image/) // the last one, until there is another
  } finally {
    await app.close()
    rmSync(dir, { recursive: true, force: true, maxRetries: 10 })
  }
})
