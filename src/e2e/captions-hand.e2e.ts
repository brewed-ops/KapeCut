import { expect, test, type Page } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { answerSave, launch } from './launch'

// Captions switched on, styled and put right by hand, without an AI (ADR 0031). What was heard is there already: "Good morning. This is Lumon, a small candle shop."
const SIZE = { w: 360, h: 640 }
const PAGE = `<canvas id="c"></canvas><script src="kc-parts.js"></script><script>
  const scale = Number(new URLSearchParams(location.search).get('scale')) || 1
  const c = Object.assign(document.getElementById('c'), { width: 2 * Math.round(${SIZE.w / 2} * scale), height: 2 * Math.round(${SIZE.h / 2} * scale) })
  const g = c.getContext('2d'); g.scale(scale, scale)
  window.TOTAL = 5
  window.renderAt = kcParts([{ id: 'ground', lane: 'light', label: 'ground', from: 0, color: '#2f6f8f' }], (t, { ground }) => { g.fillStyle = ground.color; g.fillRect(0, 0, ${SIZE.w}, ${SIZE.h}) })
</script>`
const VOICE = 'footage/talk.voice.flac'
const ffmpeg = (...args: string[]) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args], { timeout: 60_000, maxBuffer: 1 << 28 })
const SAID = ['Good', 'morning.', 'This', 'is', 'Lumon,', 'a', 'small', 'candle', 'shop.'].map((w, i) => [w, 0.2 + i * 0.4, 0.5 + i * 0.4])

let dir = ''
test.beforeEach(() => {
  dir = join(mkdtempSync(join(tmpdir(), 'kapecut-caps-')), 'Film')
  for (const d of ['footage', '.kapecut']) mkdirSync(join(dir, d), { recursive: true })
  writeFileSync(join(dir, 'talk.html'), PAGE)
  cpSync('skills/kapecut/kc-parts.js', join(dir, 'kc-parts.js'))
  ffmpeg('-f', 'lavfi', '-i', 'sine=d=5:f=300', join(dir, VOICE))
  writeFileSync(join(dir, 'footage/talk.mp4'), 'x')
  writeFileSync(join(dir, '.kapecut/footage.json'), JSON.stringify({ version: 1, clips: [{ file: 'footage/talk.mp4', voice: VOICE, name: 'talk.mp4', seconds: 5, width: 90, height: 160 }] }))
  writeFileSync(join(dir, '.kapecut/words.json'), JSON.stringify({ version: 1, clips: { [VOICE]: { bytes: statSync(join(dir, VOICE)).size, words: SAID } } }))
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ size: SIZE, fps: 30, scenes: ['talk.html'], audio: [{ file: VOICE, scene: 'talk.html', volume: 1, start: 0 }] }))
})
test.afterEach(() => rmSync(join(dir, '..'), { recursive: true, force: true, maxRetries: 10 }))
const read = () => JSON.parse(readFileSync(join(dir, 'project.json'), 'utf8')).captions
const shot = async (page: Page, name: string) => void (process.env.SHOTS && (await page.screenshot({ path: join(process.env.SHOTS, `${name}.png`) })))
const seek = (page: Page, t: number) => page.locator('#scrub').evaluate((el: HTMLInputElement, t) => ((el.step = 'any'), (el.value = String(t)), el.dispatchEvent(new Event('input'))), t)
const lines = (page: Page) => page.locator('#captions-body ol input').evaluateAll((all: HTMLInputElement[]) => all.map((i) => i.value))

test('captions go on with a press, take a look, a place and colours, and each line is put right in the list; the Export has them as shown', async () => {
  const out = join(dir, '..', 'out.mp4')
  const { app, page } = await launch({ project: dir, onLaunch: answerSave(out) })
  try {
    await page.getByRole('tab', { name: 'Captions' }).first().click()
    await page.getByRole('button', { name: /^Put captions on/ }).click()
    await expect.poll(read).toEqual({ look: 'lit' })
    await expect.poll(() => lines(page)).toEqual(['Good morning.', 'This is Lumon,', 'a small candle shop.'])
    for (const look of ['box', 'outline', 'word', 'tile', 'big', 'lit']) {
      await page.locator(`#captions-body [data-captions="${look}"]`).click()
      await expect.poll(() => read()?.look).toBe(look)
      await seek(page, 2.5)
      await page.waitForTimeout(150)
      await shot(page, `captions-${look}`)
    }
    await page.locator('#captions-body').getByRole('button', { name: 'High', exact: true }).click()
    await expect.poll(() => read()?.at).toBe('high')

    const input = page.locator('#captions-body ol input')
    // Corrected, split where the caret is, joined with the next, taken out.
    await input.nth(1).fill('This is Lumen,')
    await input.nth(1).press('Enter')
    await expect.poll(() => page.locator('#part-lanes button', { hasText: 'This is Lumen,' }).count()).toBe(1)
    await input.nth(1).focus()
    await input.nth(1).evaluate((el: HTMLInputElement) => el.setSelectionRange(5, 5))
    await page.getByRole('button', { name: 'Split: This is Lumen,' }).click()
    await expect.poll(() => lines(page)).toEqual(['Good morning.', 'This', 'is Lumen,', 'a small candle shop.'])
    await page.getByRole('button', { name: 'Join: This', exact: true }).click()
    await expect.poll(() => lines(page)).toEqual(['Good morning.', 'This is Lumen,', 'a small candle shop.'])
    await page.getByRole('button', { name: 'Delete: Good morning.' }).click()
    await expect.poll(() => lines(page)).toEqual(['This is Lumen,', 'a small candle shop.'])
    await page.locator('#stage-well').focus()
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => lines(page)).toHaveLength(3)
    // A split is one step, though it changed two files.
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => lines(page)).toEqual(['Good morning.', 'This', 'is Lumen,', 'a small candle shop.'])
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => lines(page)).toEqual(['Good morning.', 'This is Lumen,', 'a small candle shop.'])
    // Its time goes to where it is said.
    await page.locator('#captions-body ol .at').nth(2).click()
    await expect.poll(() => page.locator('#scrub').inputValue().then(Number)).toBeCloseTo(2.2, 1)

    // On the Timeline they have a row of their own over the clips, which stays when the Parts of the clips are put away.
    const row = page.locator('#part-lanes [data-lane="captions"]')
    await expect(row.locator('button')).toHaveText(['Good morning.', 'This is Lumen,', 'a small candle shop.'])
    await expect(page.locator('#tl-labels > span', { hasText: /^captions$/ })).toBeVisible()
    if (await page.locator('#part-lanes-toggle').getAttribute('aria-pressed') === 'true') await page.locator('#part-lanes-toggle').click()
    await expect(row.locator('button')).toHaveCount(3)
    expect((await row.boundingBox())!.y).toBeLessThan((await page.locator('#strips').boundingBox())!.y)
    await row.locator('button').nth(1).click()
    await expect(page.locator('#controls-title')).toHaveText('Caption')
    await page.locator('#rail [data-tab="media"]').click()
    await page.locator('#controls').getByRole('button', { name: 'All captions' }).click()
    await expect(page.locator('#captions-body ol')).toBeVisible()
    await page.keyboard.press('Escape')

    const stage = await page.evaluate(async () => {
      const list: number[][] = []
      const scrub = document.getElementById('scrub') as HTMLInputElement
      for (const f of [10, 40, 70, 100]) {
        Object.assign(scrub, { step: 'any', value: String(f / 30) })
        scrub.dispatchEvent(new Event('input'))
        await new Promise((r) => setTimeout(r, 120))
        const g = Object.assign(document.createElement('canvas'), { width: 36, height: 64 }).getContext('2d', { willReadFrequently: true })!
        g.drawImage(document.querySelector<HTMLIFrameElement>('.stage iframe.current')!.contentDocument!.querySelector('canvas')!, 0, 0, 36, 64)
        list.push([...g.getImageData(0, 0, 36, 64).data].filter((_, i) => i % 4 !== 3))
      }
      return list
    })
    await page.locator('#export').click()
    await expect(page.locator('#export-status')).toHaveText(/^Exported /, { timeout: 60_000 })
    for (const [i, f] of [10, 40, 70, 100].entries()) {
      const raw = ffmpeg('-i', out, '-vf', `select=eq(n\\,${f}),scale=36:64:flags=area`, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-')
      const off = stage[i].reduce((sum, v, p) => sum + Math.abs(v - raw[p]), 0) / raw.length
      expect(off, `Frame ${f}`).toBeLessThan(6)
    }
    await page.getByRole('button', { name: 'Take captions off' }).click()
    await expect.poll(read).toBeNull()
    await page.locator('#stage-well').focus()
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => read()?.look).toBe('lit')
  } finally {
    await app.close()
  }
})
