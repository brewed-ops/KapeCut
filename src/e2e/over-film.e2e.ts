import { expect, test, type Page } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { boxOf } from './box'
import { answerSave, launch } from './launch'

// Words, pictures, clips and shapes over the whole film, across its cuts (ADR 0031): two Scenes of one flat colour, 1 s each, 360 x 640 at 30 fps.
const SIZE = { w: 360, h: 640 }
const page_ = (color: string) => `<canvas id="c"></canvas><script>
  const k = Number(new URLSearchParams(location.search).get('scale') ?? 1)
  const c = Object.assign(document.getElementById('c'), { width: 2 * Math.round(${SIZE.w / 2} * k), height: 2 * Math.round(${SIZE.h / 2} * k) })
  const g = c.getContext('2d')
  window.TOTAL = 1
  window.renderAt = () => { g.fillStyle = '${color}'; g.fillRect(0, 0, c.width, c.height) }
</script>`
const ffmpeg = (...args: string[]) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args], { timeout: 60_000, maxBuffer: 1 << 28 })
const shot = async (page: Page, name: string) => void (process.env.SHOTS && (await page.screenshot({ path: join(process.env.SHOTS, `${name}.png`) })))

let dir = ''
test.beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'kapecut-over-'))
  writeFileSync(join(dir, 'a.html'), page_('#203040'))
  writeFileSync(join(dir, 'b.html'), page_('#604020'))
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ size: SIZE, fps: 30, scenes: ['a.html', 'b.html'], audio: [] }))
  ffmpeg('-f', 'lavfi', '-i', 'color=lime:s=200x100:d=1', '-frames:v', '1', join(dir, 'logo.png'))
})
test.afterEach(() => rmSync(dir, { recursive: true, force: true, maxRetries: 10 }))

const read = (file = 'project.json') => JSON.parse(readFileSync(join(dir, file), 'utf8'))
const edits = () => (existsSync(join(dir, 'edits.json')) ? (read('edits.json').scenes.over ?? {}) : {})
const seek = (page: Page, t: number) => page.locator('#scrub').evaluate((el: HTMLInputElement, t) => ((el.step = 'any'), (el.value = String(t)), el.dispatchEvent(new Event('input'))), t)
/** The colour of what lies over the film at a place in it, in parts of its size, with its opacity last. */
const above = (page: Page, x: number, y: number) =>
  page.frameLocator('.stage iframe.over').locator('#c').evaluate((c: HTMLCanvasElement, [x, y]) => [...c.getContext('2d')!.getImageData(Math.floor(c.width * x), Math.floor(c.height * y), 1, 1).data], [x, y])
const look = (page: Page, name: string) => page.locator(`#words-looks button[data-look="${name}"]`)
const lane = (page: Page) => page.locator('#part-lanes [data-lane="over"]')

test('a title goes over the film from the Words tab, across the cut, is changed by hand, and each step is taken back', async () => {
  const { app, page } = await launch({ project: dir })
  try {
    await page.getByRole('tab', { name: 'Words' }).first().click()
    await look(page, 'title').click()
    await expect.poll(() => read().over?.length).toBe(1)
    expect(read().over[0]).toMatchObject({ id: 'words-1', kind: 'words', text: 'Big title', from: 0, to: 2 })
    await expect(lane(page)).toHaveCount(1)
    await expect(page.locator('.stage iframe.over')).toHaveCount(1)
    await expect(page.locator('#part-controls')).toContainText('Font', { timeout: 10_000 })
    await seek(page, 1.4) // in the second Scene, still there
    await expect.poll(async () => page.frameLocator('.stage iframe.over').locator('#c').evaluate((c: HTMLCanvasElement) => c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data.some((v, i) => i % 4 === 3 && v > 200))).toBe(true)
    await shot(page, 'over-title')

    // Own words, by the field and by key.
    const words = page.locator('#part-controls textarea, #part-controls input[type="text"]').first()
    await words.fill('My shop')
    await words.press('ControlOrMeta+Enter')
    await expect.poll(() => edits()['words-1']?.text).toBe('My shop')
    const controls = page.locator('#part-controls')
    await controls.getByRole('combobox', { name: 'Font' }).selectOption('Young Serif')
    await expect.poll(() => edits()['words-1']?.font).toBe('Young Serif')
    await controls.getByRole('combobox', { name: 'Look' }).selectOption('hook')
    await expect.poll(() => edits()['words-1']).toMatchObject({ text: 'My shop', form: 'rows' })
    await controls.getByRole('combobox', { name: 'Goes out' }).selectOption('up')
    await expect.poll(() => edits()['words-1']?.out).toBe('up')
    await page.locator('#stage-well').focus()
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => edits()['words-1']?.out).not.toBe('up')

    // On the Stage: dragged close to the middle it catches there.
    const box = await boxOf(page.locator('#part-stage .frame').first())
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width / 2 + 2, box.y + box.height / 2 + 60, { steps: 5 })
    await shot(page, 'over-drag')
    await page.mouse.up()
    await expect.poll(() => typeof edits()['words-1']?.y).toBe('number')

    // Delete takes it out of the film, Undo puts it back as it was.
    await page.keyboard.press('Delete')
    await expect.poll(() => read().over).toEqual([])
    await expect(lane(page)).toHaveCount(0)
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => read().over?.length).toBe(1)
    await expect(lane(page)).toHaveCount(1)
  } finally {
    await app.close()
  }
})

test('with Sound follows on, a title and the times set by hand go along with a Scene that is taken out, in one step', async () => {
  const title = { id: 'words-1', kind: 'words', text: 'Big title', x: 20, y: 200, w: 320, h: 200, from: 1.2, to: 1.8 }
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ size: SIZE, fps: 30, scenes: ['a.html', 'b.html'], audio: [], soundFollows: true, over: [title, { ...title, id: 'words-2' }] }))
  writeFileSync(join(dir, 'edits.json'), JSON.stringify({ version: 1, scenes: { over: { 'words-2': { from: 1.4, to: 1.7 } } } }))
  const { app, page } = await launch({ project: dir })
  const drawn = () => page.frameLocator('.stage iframe.over').locator('#c').evaluate((c: HTMLCanvasElement) => c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data.some((v, i) => i % 4 === 3 && v > 200))
  const times = () => [read().over[0].from, read().over[0].to, edits()['words-2'].from, edits()['words-2'].to].map((n: number) => Math.round(n * 100) / 100)
  try {
    await expect(page.locator('.stage iframe.over')).toHaveCount(1)
    await page.locator('#strips > *').first().click()
    await page.keyboard.press('Delete')
    await expect.poll(times).toEqual([0.2, 0.8, 0.4, 0.7])
    await seek(page, 0.55)
    await expect.poll(drawn).toBe(true)
    await page.locator('#stage-well').focus()
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(times).toEqual([1.2, 1.8, 1.4, 1.7])
    await seek(page, 0.55)
    await expect.poll(drawn).toBe(false)
  } finally {
    await app.close()
  }
})

test('a logo is laid on the Stage and one behind another, and the Export has each Frame as it was shown', async () => {
  const out = join(dir, 'out.mp4')
  const { app, page } = await launch({ project: dir, onLaunch: answerSave(out) })
  try {
    await page.getByRole('tab', { name: 'Words' }).first().click()
    await look(page, 'rect').click()
    await expect.poll(() => read().over?.length).toBe(1)
    await page.getByRole('tab', { name: 'Media' }).first().click()
    const tile = page.locator('#file-list li[data-file="logo.png"]')
    await tile.focus()
    await page.keyboard.press('Alt+Enter')
    await expect.poll(() => read().over?.map((o: { kind: string }) => o.kind)).toEqual(['shape', 'picture'])
    await seek(page, 0.8)
    await expect.poll(async () => (await above(page, 0.7, 0.16)).map((v) => (v > 250 ? 255 : v))).toEqual([0, 255, 0, 255]) // where one comes in: at the top, to the right
    await page.locator('#part-controls').getByRole('button', { name: 'Back', exact: true }).click()
    await expect.poll(() => read().over.map((o: { kind: string }) => o.kind)).toEqual(['picture', 'shape'])
    await page.locator('#part-controls').getByRole('button', { name: 'To front' }).click()
    await expect.poll(() => read().over.map((o: { kind: string }) => o.kind)).toEqual(['shape', 'picture'])
    await shot(page, 'over-logo')

    // What is on the Stage, Frame by Frame: the Scene with what lies over it.
    const spots = [[0.7, 0.16], [0.5, 0.5], [0.05, 0.05], [0.5, 0.4], [0.3, 0.5]]
    const stage = await page.evaluate(async ([spots]) => {
      const scrub = document.getElementById('scrub') as HTMLInputElement
      const list: number[][][] = []
      for (let f = 0; f < 60; f += 7) {
        Object.assign(scrub, { step: 'any', value: String(f / 30) })
        scrub.dispatchEvent(new Event('input'))
        await new Promise((r) => setTimeout(r, 60))
        const g = Object.assign(document.createElement('canvas'), { width: 360, height: 640 }).getContext('2d', { willReadFrequently: true })!
        for (const name of ['current', 'over']) g.drawImage(document.querySelector<HTMLIFrameElement>(`.stage iframe.${name}`)!.contentDocument!.querySelector('canvas')!, 0, 0, 360, 640)
        list.push(spots.map(([x, y]) => [...g.getImageData(360 * x, 640 * y, 1, 1).data].slice(0, 3)))
      }
      return list
    }, [spots] as const)
    await page.locator('#export').click()
    await expect(page.locator('#export-status')).toHaveText(/^Exported /, { timeout: 60_000 })
    await expect.poll(() => existsSync(out), { timeout: 60_000 }).toBe(true)
    const raw = ffmpeg('-i', out, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', '360x640', '-')
    expect(raw.length).toBe(60 * 360 * 640 * 3)
    stage.forEach((want, i) => want.forEach((rgb, s) => {
      const at = (i * 7 * 640 + Math.floor(640 * spots[s][1])) * 360 * 3 + Math.floor(360 * spots[s][0]) * 3
      rgb.forEach((v, c) => expect(Math.abs(raw[at + c] - v), `Frame ${i * 7}, spot ${s}: ${[...raw.subarray(at, at + 3)]} for ${rgb}`).toBeLessThanOrEqual(8))
    }))
  } finally {
    await app.close()
  }
})

test('a logo keeps its colour over Scenes in black and white, across their join, on the Stage as in the Export', async () => {
  const out = join(dir, 'out.mp4')
  const grey = { look: 'mono', strength: 1 }
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ size: SIZE, fps: 30, scenes: [{ file: 'a.html', color: grey }, { file: 'b.html', color: grey, join: { kind: 'whip', length: 0.4 } }], audio: [] }))
  const { app, page } = await launch({ project: dir, onLaunch: answerSave(out) })
  try {
    const tile = page.locator('#file-list li[data-file="logo.png"]')
    await tile.focus()
    await page.keyboard.press('Alt+Enter')
    await expect.poll(() => read().over?.length).toBe(1)
    await page.locator('#export').click()
    await expect(page.locator('#export-status')).toHaveText(/^Exported /, { timeout: 60_000 })
    const raw = ffmpeg('-i', out, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', '360x640', '-')
    const green = ([r, g, b]: number[]) => g > 200 && g - r > 80 && g - b > 80 // a picture of the window has the colours of its screen
    const greyed = (rgb: number[]) => Math.max(...rgb) - Math.min(...rgb) < 12
    for (const f of [15, 28, 42]) {
      const inFile = (x: number, y: number) => [...raw.subarray((f * 640 + Math.floor(640 * y)) * 1080 + Math.floor(360 * x) * 3).subarray(0, 3)]
      await seek(page, f / 30)
      // As the user sees it: a picture of the window, so what lies behind something else does not count.
      const seen = async (x: number, y: number) => {
        const at = await boxOf(page.locator('.stage iframe.over'))
        const png = await page.screenshot({ clip: { x: at.x + at.width * x, y: at.y + at.height * y, width: 2, height: 2 } })
        return [...execFileSync('ffmpeg', ['-v', 'error', '-i', '-', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', '1x1', '-'], { input: png })]
      }
      await expect.poll(async () => green(await seen(0.7, 0.16)), { message: `the logo on the Stage at Frame ${f}` }).toBe(true)
      await expect.poll(async () => greyed(await seen(0.5, 0.6)), { message: `the Scene on the Stage at Frame ${f}` }).toBe(true)
      expect(green(inFile(0.7, 0.16)), `the logo in the file at Frame ${f}: ${inFile(0.7, 0.16)}`).toBe(true)
      expect(greyed(inFile(0.5, 0.6)), `the Scene in the file at Frame ${f}: ${inFile(0.5, 0.6)}`).toBe(true)
    }
  } finally {
    await app.close()
  }
})

test('an Export asked for right after the first thing goes over the film has it, also when its page did not open the first time', async () => {
  const out = join(dir, 'out.mp4')
  const { app, page } = await launch({ project: dir, onLaunch: answerSave(out) })
  try {
    await page.getByRole('tab', { name: 'Words' }).first().click()
    // Its page fails once.
    await page.evaluate(() => {
      const real = window.fetch
      window.fetch = async (...args) => (String(args[0]).includes('kc-over') ? ((window.fetch = real), Promise.reject(new Error('not now'))) : real(...args))
    })
    await look(page, 'rect').click()
    await expect.poll(() => read().over?.length).toBe(1)
    await page.waitForTimeout(300)
    await look(page, 'rect').click()
    await expect.poll(() => read().over?.length).toBe(2)
    await page.locator('#export').click()
    await expect(page.locator('#export-status')).toHaveText(/^Exported /, { timeout: 60_000 })
    const raw = ffmpeg('-ss', '0.8', '-i', out, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', '360x640', '-')
    const at = (320 * 360 + 180) * 3
    expect([...raw.subarray(at, at + 3)].some((v, i) => Math.abs(v - [0x20, 0x30, 0x40][i]) > 30), 'the box is in the file').toBe(true)
  } finally {
    await app.close()
  }
})
