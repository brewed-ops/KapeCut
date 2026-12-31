import { expect, test, type Page } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { answerSave, launch } from './launch'

// A film edited by hand with a Brand (ADR 0041). The values it gives are in src/renderer/brand/in-film.test.ts, its step of Undo in src/main/brand/film-brand.test.ts.
const SIZE = { w: 360, h: 640 }
const PAGE = `<canvas id="c"></canvas><script src="kc-parts.js"></script><script>
  const scale = Number(new URLSearchParams(location.search).get('scale')) || 1
  const c = Object.assign(document.getElementById('c'), { width: 2 * Math.round(${SIZE.w / 2} * scale), height: 2 * Math.round(${SIZE.h / 2} * scale) })
  const g = c.getContext('2d'); g.scale(scale, scale)
  window.TOTAL = 3
  window.renderAt = kcParts([{ id: 'ground', lane: 'light', label: 'ground', from: 0, color: '#2f6f8f' }], (t, { ground }) => { g.fillStyle = ground.color; g.fillRect(0, 0, ${SIZE.w}, ${SIZE.h}) })
</script>`
const VOICE = 'footage/talk.voice.flac'
const [LOGO, FONT] = ['logo-aaaaaaaaaaaa.png', 'font-bbbbbbbbbbbb.woff2']
const CARD = {
  version: 1, name: 'Corner Cafe', logos: { dark: { file: LOGO, clear: true } }, captions: 'tile',
  colours: [{ hex: '#fff4e0', use: 'ground' }, { hex: '#1b4d3e', use: 'words' }, { hex: '#ffffff', use: 'words' }, { hex: '#ff5722', use: 'accent' }],
  fonts: { headline: { family: 'House Sans', file: FONT }, text: { family: 'Figtree' } },
}
const COLOURS = ['#fff4e0', '#1b4d3e', '#ffffff', '#ff5722']
const ffmpeg = (...args: string[]) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args], { timeout: 60_000, maxBuffer: 1 << 28 })
const shot = async (page: Page, name: string) => void (process.env.SHOTS && (await page.screenshot({ path: join(process.env.SHOTS, `${name}.png`) })))

let [root, dir, userData] = ['', '', '']
test.beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'kapecut-brand-hand-'))
  ;[dir, userData] = [join(root, 'Film'), join(root, 'user')]
  const brand = join(userData, 'brands/corner-cafe')
  for (const d of [join(dir, 'footage'), join(dir, '.kapecut'), brand]) mkdirSync(d, { recursive: true })
  writeFileSync(join(brand, 'brand.json'), JSON.stringify(CARD))
  ffmpeg('-f', 'lavfi', '-i', 'color=lime:s=200x100:d=1', '-frames:v', '1', join(brand, LOGO))
  cpSync('skills/templates/red-thread/fonts/league-gothic.woff2', join(brand, FONT))
  writeFileSync(join(dir, 'talk.html'), PAGE)
  cpSync('skills/kapecut/kc-parts.js', join(dir, 'kc-parts.js'))
  ffmpeg('-f', 'lavfi', '-i', 'sine=d=3:f=300', join(dir, VOICE))
  writeFileSync(join(dir, 'footage/talk.mp4'), 'x')
  writeFileSync(join(dir, '.kapecut/footage.json'), JSON.stringify({ version: 1, clips: [{ file: 'footage/talk.mp4', voice: VOICE, name: 'talk.mp4', seconds: 3, width: 90, height: 160 }] }))
  const words = ['Fresh', 'bread', 'every', 'morning.'].map((w, i) => [w, 0.2 + i * 0.4, 0.5 + i * 0.4])
  writeFileSync(join(dir, '.kapecut/words.json'), JSON.stringify({ version: 1, clips: { [VOICE]: { bytes: statSync(join(dir, VOICE)).size, words } } }))
  writeFileSync(join(dir, 'project.json'), JSON.stringify({
    size: SIZE, fps: 30, scenes: ['talk.html'], audio: [{ file: VOICE, scene: 'talk.html', volume: 1, start: 0 }], captions: { look: 'box', at: 'middle' },
    over: [{ id: 'words-1', kind: 'words', text: 'Open now', x: 20, y: 250, w: 320, h: 100, from: 0, to: 3, size: 40, font: 'Geist' }],
  }))
})
test.afterEach(() => rmSync(root, { recursive: true, force: true, maxRetries: 10 }))

const read = (file = 'project.json') => JSON.parse(readFileSync(join(dir, file), 'utf8'))
const edits = () => (existsSync(join(dir, 'edits.json')) ? (read('edits.json').scenes.over ?? {}) : {})
const undo = async (page: Page) => (await page.locator('#stage-well').focus(), page.keyboard.press('ControlOrMeta+z'))
const loaded = (page: Page, frame: string) => page.frameLocator(frame).locator('body').evaluate(() => [...document.fonts].filter((f) => /House Sans/.test(f.family)).map((f) => f.status)).catch(() => null)
/** A second in, where somebody speaks. */
const toOne = (page: Page) => page.locator('#scrub').evaluate((el: HTMLInputElement) => ((el.step = 'any'), (el.value = '1'), el.dispatchEvent(new Event('input'))))
const pressed = (page: Page, group: string) => page.locator(group).getByRole('group', { name: 'Colours of your Brand' })

test('a film by hand is given a Brand in one step of Undo; its colours, fonts, logo and captions come first, and the exported film has them', async () => {
  const out = join(root, 'out.mp4')
  const { app, page } = await launch({ project: dir, userData, onLaunch: answerSave(out) })
  const controls = page.locator('#part-controls')
  try {
    // Without one the lists are as they were
    await expect(page.locator('#film-brand-now')).toHaveText('None')
    await page.getByRole('tab', { name: 'Captions' }).first().click()
    await expect(page.locator('.brand-colours').filter({ visible: true })).toHaveCount(0)
    await expect(page.locator('#captions-body select option').first()).toHaveText('As the look has it')
    await expect(page.locator('#captions-body select optgroup')).toHaveCount(0)

    // KapeCut asks before it changes what is there. Cancel changes nothing
    await page.getByRole('button', { name: 'Use a brand' }).click()
    const asks = page.getByRole('dialog', { name: 'Use a brand' })
    await expect(asks).toContainText('Change the words and shapes on top and the captions to its fonts and colours too?')
    await shot(page, 'give-brand')
    await asks.getByRole('button', { name: 'Cancel' }).click()
    expect(existsSync(join(dir, 'brand'))).toBe(false) // unchanged

    await page.getByRole('button', { name: 'Use a brand' }).click()
    await asks.getByRole('button', { name: 'Change', exact: true }).click()
    await expect(asks).toBeHidden()
    await expect(page.locator('#film-brand-now')).toHaveText('Corner Cafe')
    await expect(page.locator('#film-brand-give')).toBeHidden()
    expect(edits()['words-1']).toEqual({ font: 'House Sans', accent: '#ff5722' }) // it is white already
    expect(read().captions).toEqual({ look: 'tile', at: 'middle', font: 'Figtree', color: '#1b4d3e', ground: '#fff4e0', accent: '#ff5722' })
    await expect.poll(() => loaded(page, '.stage iframe.over')).toEqual(['loaded'])
    // All of it is one step, there and back
    await undo(page)
    await expect(page.locator('#film-brand-now')).toHaveText('None')
    await expect.poll(() => [read().captions, edits()['words-1'], existsSync(join(dir, 'brand'))]).toEqual([{ look: 'box', at: 'middle' }, undefined, false])
    await expect(page.locator('#undo')).toBeDisabled()
    await page.locator('#redo').click()
    await expect(page.locator('#film-brand-now')).toHaveText('Corner Cafe')
    await expect.poll(() => [read().captions.look, edits()['words-1']?.font, readdirSync(join(dir, 'brand')).sort()]).toEqual(['tile', 'House Sans', expect.arrayContaining(['brand.json', FONT, 'fonts.js', LOGO])])

    // Captions put on by hand begin with its look
    await page.getByRole('button', { name: 'Take captions off' }).click()
    await expect.poll(() => read().captions).toBeNull()
    await page.reload() // as the next time it is opened: how they were is not known any more
    await expect(page.locator('#export')).toBeEnabled({ timeout: 15_000 })
    await page.getByRole('tab', { name: 'Captions' }).first().click()
    await page.getByRole('button', { name: /^Put captions on/ }).click()
    await expect.poll(() => read().captions).toEqual({ look: 'tile', font: 'Figtree', color: '#1b4d3e', ground: '#fff4e0', accent: '#ff5722' })
    await expect(pressed(page, '#captions-body').first().getByRole('button')).toHaveCount(4)
    await expect(page.locator('#captions-body select optgroup').first().locator('option')).toHaveText(['House Sans', 'Figtree'])
    await page.locator('#captions-body').getByRole('combobox', { name: 'Font of the captions' }).selectOption('House Sans')
    await expect.poll(() => read().captions.font).toBe('"House Sans"')
    await toOne(page)
    await expect.poll(() => loaded(page, '.stage iframe.current')).toEqual(['loaded'])
    await expect(page.locator('#captions-body').getByRole('combobox', { name: 'Font of the captions' })).toHaveValue('House Sans')
    await shot(page, 'brand-captions')

    // New words have its headline font and colour, and every list has the Brand first
    await page.getByRole('tab', { name: 'Words' }).first().click()
    await page.waitForTimeout(400)
    await shot(page, 'brand-words-tab')
    await page.locator('#words-looks button[data-look="title"]').click()
    await expect.poll(() => read().over?.length).toBe(2)
    expect(read().over[1]).toMatchObject({ font: 'House Sans', weight: 400, color: '#ffffff', accent: '#ff5722' })
    await expect(controls.getByRole('combobox', { name: 'Look' })).toHaveValue('title')
    await expect(controls.getByRole('combobox', { name: 'Font' }).locator('option').first()).toHaveText('House Sans')
    const own = pressed(page, '#part-controls')
    expect(await own.first().getByRole('button').evaluateAll((all: HTMLElement[]) => all.map((b) => b.dataset.color))).toEqual(COLOURS)
    await controls.getByRole('group', { name: 'Box' }).getByRole('button', { name: '#fff4e0, ground' }).click()
    await expect.poll(() => edits()['words-2']).toEqual({ ground: '#fff4e0', form: 'box' })
    await own.last().getByRole('button', { name: '#1b4d3e, words' }).click()
    await expect.poll(() => edits()['words-2']?.color).toBe('#1b4d3e')
    await expect(own.last().getByRole('button', { name: '#1b4d3e, words' })).toHaveAttribute('aria-pressed', 'true')
    await controls.getByRole('combobox', { name: 'Font' }).scrollIntoViewIfNeeded()
    await shot(page, 'brand-pickers')
    await own.last().scrollIntoViewIfNeeded()
    await shot(page, 'brand-colour-picker')
    await page.keyboard.press('Escape')
    await page.locator('#words-looks button[data-look="rect"]').click()
    await expect.poll(() => read().over?.length).toBe(3)
    expect(read().over[2].color).toBe('#ff5722')

    // The logo stands first in the Library, and one press puts it on the film, inside the safe zone
    await page.locator('#rail [data-tab="media"]').click()
    const logo = page.locator('#file-list > li').first()
    await expect(logo).toHaveAttribute('aria-label', 'Logo')
    await expect(logo.locator('img')).toBeVisible()
    await shot(page, 'brand-library')
    await logo.click()
    await expect.poll(() => read().over?.length).toBe(4)
    const at = read().over[3]
    expect(at).toMatchObject({ kind: 'picture', file: `brand/${LOGO}`, from: 0, to: 3 })
    expect(at.w / at.h).toBeCloseTo(2, 2)
    await page.keyboard.press('s') // the safe zone, where the film is not posted anywhere yet
    await page.locator('#zone-platforms').getByRole('checkbox', { name: 'TikTok' }).check()
    await expect(page.locator('#zone')).toBeVisible()
    await expect(page.locator('#zone rect, #zone .covered').filter({ visible: true })).toHaveCount(0)
    await toOne(page)
    await page.waitForTimeout(300)
    await shot(page, 'brand-logo-on-film')

    await page.locator('#export').click()
    await expect(page.locator('#export-status')).toHaveText(/^Exported /, { timeout: 60_000 })
    const frame = ffmpeg('-ss', '1', '-i', out, '-vf', `scale=${SIZE.w}:${SIZE.h}`, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-')
    const pixel = (x: number, y: number) => [...frame.subarray((Math.round(y) * SIZE.w + Math.round(x)) * 3).subarray(0, 3)]
    const [r, g, b] = pixel(at.x + at.w / 2, at.y + at.h / 2)
    expect(g - Math.max(r, b)).toBeGreaterThan(150)
    expect(Math.abs(pixel(at.x - 6, at.y + at.h / 2)[1] - 0x6f)).toBeLessThan(20) // the film beside it
  } finally {
    await app.close()
  }
})
