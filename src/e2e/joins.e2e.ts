import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join as join_ } from 'node:path'
import { boxOf } from './box'
import { answerSave, launch } from './launch'
import { pick } from './menu'
import { wav } from './wav'

// Joins between Scenes (#107). A Scene fills its canvas with one colour that says which moment it is: flat ones on a 2D canvas,
// deep ones on a WebGL canvas without preserveDrawingBuffer, which is empty once it was on screen (ADR 0001).
const [W, H] = [320, 240]
/** Red of Scene a and blue of b go from 40 up by 60 a second; green tells them apart. */
const level = (t: number) => 40 + 60 * t
const COLOUR = { a: (t: number) => [level(t), 200, 30], b: (t: number) => [30, 60, level(t)] }
type Name = keyof typeof COLOUR
const flat = (id: Name) => `
  const g = c.getContext('2d')
  window.renderAt = (t) => { const v = 40 + 60 * t; g.fillStyle = 'rgb(' + ${id === 'a' ? '[v, 200, 30]' : '[30, 60, v]'}.map(Math.round) + ')'; g.fillRect(0, 0, c.width, c.height) }`
const deep = (id: Name) => `
  const g = c.getContext('webgl')
  window.renderAt = (t) => { const v = 40 + 60 * t; g.clearColor(...${id === 'a' ? '[v, 200, 30]' : '[30, 60, v]'}.map((n) => n / 255), 1); g.clear(g.COLOR_BUFFER_BIT) }`
const page_ = (draw: string, total = 2) => `<canvas id="c"></canvas><script>
  const k = Number(new URLSearchParams(location.search).get('scale') ?? 1)
  const c = Object.assign(document.getElementById('c'), { width: 2 * Math.round(${W / 2} * k), height: 2 * Math.round(${H / 2} * k) })
  window.TOTAL = ${total}
  ${draw}
</script>`
type Pages = Partial<Record<Name, string>>
function project(scenes: unknown[], pages: Pages = {}, more: object = {}) {
  const dir = mkdtempSync(join_(tmpdir(), 'kapecut-joins-'))
  writeFileSync(join_(dir, 'project.json'), JSON.stringify({ size: { w: W, h: H }, fps: 30, scenes, ...more }))
  for (const id of ['a', 'b'] as const) writeFileSync(join_(dir, `${id}.html`), pages[id] ?? page_(flat(id)))
  return dir
}
async function withFilm(dir: string, run: (page: Page, app: ElectronApplication) => Promise<void>, onLaunch?: (app: ElectronApplication) => unknown) {
  const { app, page } = await launch({ project: dir, onLaunch })
  try {
    await run(page, app)
  } finally {
    await app.close()
  }
}
const SPOTS = [[0.1, 0.5], [0.5, 0.1], [0.5, 0.9], [0.9, 0.5]] as const
/** The colour in four places of each Frame from..to as the Stage shows it. */
const onStage = (page: Page, from: number, to: number) =>
  page.evaluate(async ([from, to, spots]) => {
    const scrub = document.getElementById('scrub') as HTMLInputElement
    const out: number[][][] = []
    for (let f = from; f < to; f++) {
      Object.assign(scrub, { step: 'any', value: String(f / 30) })
      scrub.dispatchEvent(new Event('input'))
      const copy = Object.assign(document.createElement('canvas'), { width: 320, height: 240 }).getContext('2d', { willReadFrequently: true })!
      const two = document.getElementById('stage-join') as HTMLCanvasElement
      const one = document.querySelector<HTMLIFrameElement>('.stage iframe.current')!.contentWindow as any
      for (let i = 0; i < 20; i++) await null // the draw is over, and nothing was put on screen yet
      if (two.hidden) one.renderAt(one.last ?? 0)
      copy.drawImage(two.hidden ? one.document.getElementById('c') : two, 0, 0)
      out.push(spots.map(([x, y]) => [...copy.getImageData(320 * x, 240 * y, 1, 1).data].slice(0, 3)))
    }
    return out
  }, [from, to, SPOTS] as const)
/** The same of an MP4 `w` x `h`. */
function inFile(out: string, w: number, h: number) {
  const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', out, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { timeout: 60_000, maxBuffer: 1 << 30 })
  return Array.from({ length: raw.length / (w * h * 3) }, (_, f) => SPOTS.map(([x, y]) => [...raw.subarray((f * h + Math.floor(h * y)) * w * 3 + Math.floor(w * x) * 3).subarray(0, 3)]))
}
const close = (is: number[][][], want: number[][][], by: number) => {
  expect(is).toHaveLength(want.length)
  is.forEach((spots, f) => spots.forEach((rgb, s) => rgb.forEach((v, c) => expect(Math.abs(v - want[f][s][c]), `Frame ${f}, spot ${s}: ${rgb} for ${want[f][s]}`).toBeLessThanOrEqual(by))))
}
const mixed = (a: number[], b: number[], p: number) => a.map((v, i) => v + (b[i] - v) * p)

for (const [kind, draw] of [['flat', flat], ['3D', deep]] as const)
  test(`a cross fade shows both Scenes at the moments trimmed off, the same on the Stage and in the Export (${kind})`, async () => {
    const out = join_(mkdtempSync(join_(tmpdir(), 'kapecut-out-')), 'out.mp4')
    const film = [{ file: 'a.html', to: 0.5 }, { file: 'b.html', from: 0.5, to: 1, join: { kind: 'fade', length: 0.2 } }, { file: 'b.html', from: 1.5, join: { kind: 'fade', length: 0.2 } }]
    const dir = project(film, { a: page_(draw('a').replace('=> {', '=> { window.last = t;')), b: page_(draw('b').replace('=> {', '=> { window.last = t;')) })
    await withFilm(dir, async (page) => {
      const stage = await onStage(page, 0, 45)
      // By hand: a plays 15 Frames from 0, b from 0.5 for 15, then from 1.5. Joins on Frames 12 to 17 and 27 to 32.
      const want = Array.from({ length: 45 }, (_, f) => {
        const a = COLOUR.a(f / 30)
        const b = COLOUR.b(0.5 + (f - 15) / 30)
        const c = COLOUR.b(1.5 + (f - 30) / 30)
        const rgb = f < 12 ? a : f < 18 ? mixed(a, b, (f - 11) / 7) : f < 27 ? b : f < 33 ? mixed(b, c, (f - 26) / 7) : c
        return SPOTS.map(() => rgb)
      })
      close(stage, want, 2)
      await page.locator('#export').click()
      await expect(page.locator('#export-status')).toHaveText(/^Exported /, { timeout: 60_000 })
      // H.264 is lossy, and some encoders trail a slow change by a few Frames. Still less than the 20 a Frame of the first fade is.
      close(inFile(out, 1440, 1080), stage, 16)
    }, answerSave(out))
    expect(JSON.parse(readFileSync(join_(dir, 'project.json'), 'utf8')).scenes).toEqual(film)
  })

for (const join of [{ kind: 'dip', length: 0.2, color: '#ff8800' }, { kind: 'push', length: 0.2 }, { kind: 'wipe', length: 0.2, side: 'top' }])
  test(`a ${join.kind} is the same on the Stage and in the Export of a range that begins in it`, async () => {
    const out = join_(mkdtempSync(join_(tmpdir(), 'kapecut-out-')), 'out.mp4')
    const keep = (draw: string) => page_(draw.replace('=> {', '=> { window.last = t;'))
    const dir = project([{ file: 'a.html', to: 0.5 }, { file: 'b.html', join }], { a: keep(flat('a')), b: keep(flat('b')) })
    await withFilm(dir, async (page) => {
      const stage = await onStage(page, 14, 20)
      const [a, b] = [COLOUR.a, COLOUR.b]
      const [left, top, bottom, right] = [0, 1, 2, 3]
      if (join.kind === 'dip') close([stage[1]], [SPOTS.map(() => mixed(b(0), [255, 136, 0], 6 / 7))], 2) // Frame 15: past the middle
      if (join.kind === 'push') close([[stage[1][left], stage[1][right]]], [[a(0.5), b(0)]], 2)
      if (join.kind === 'wipe') close([[stage[1][top], stage[1][bottom]]], [[b(0), a(0.5)]], 2)
      await seek(page, 14 / 30)
      await page.keyboard.press('i')
      await seek(page, 19 / 30)
      await page.keyboard.press('o')
      await page.locator('#export').click()
      await page.locator('#export-range').click()
      await expect(page.locator('#export-status')).toHaveText(/^Exported /, { timeout: 60_000 })
      const file = inFile(out, 1440, 1080)
      close(file, stage.slice(0, file.length), 12)
      expect(file.length).toBeGreaterThanOrEqual(5)
    }, answerSave(out))
  })

// By hand. Three Scenes of 2 s, the first two trimmed.
const HAND = [{ file: 'a.html', to: 1.5 }, { file: 'b.html', from: 0.5 }, 'a.html']
const FADE = { kind: 'fade', length: 0.5 }
const scenesOf = (dir: string) => JSON.parse(readFileSync(join_(dir, 'project.json'), 'utf8')).scenes
const joinsOf = (dir: string) => scenesOf(dir).map((s: { join?: unknown }) => s.join ?? null)
const seek = (page: Page, t: number) => page.locator('#scrub').evaluate((el: HTMLInputElement, t) => (Object.assign(el, { step: 'any', value: String(t) }), el.dispatchEvent(new Event('input'))), t)
const undo = (page: Page) => page.keyboard.press('ControlOrMeta+z')
const bar = (page: Page, at: number) => page.locator(`#joins > [data-at="${at}"] > .bar`)

test('the menu, the keys: a join is put at the cut nearest to the playhead, changed, made longer and removed, a step each', async () => {
  const dir = project(HAND)
  await withFilm(dir, async (page) => {
    const total = await page.locator('#total').textContent()
    await seek(page, 1.4)
    await page.keyboard.press('Shift+J')
    await expect.poll(() => joinsOf(dir)).toEqual([null, FADE, null])
    await expect(page.locator('#tl-selected')).toContainText('Cross fade into b.html, 0.50s')
    await expect(page.locator('#joins > .picked')).toHaveCount(1)
    await pick(page, 'Scene', 'Join at the cut', 'Wipe from the left')
    await expect.poll(() => joinsOf(dir)).toEqual([null, { kind: 'wipe', side: 'left', length: 0.5 }, null])
    await page.keyboard.press('.')
    await expect.poll(() => joinsOf(dir)[1].length).toBeCloseTo(16 / 30, 5)
    await page.keyboard.press('Shift+Comma')
    await expect.poll(() => joinsOf(dir)[1].length).toBeCloseTo(6 / 30, 5)
    await expect(page.locator('#tl-selected')).toContainText('0.20s')
    await page.keyboard.press('Delete')
    await expect.poll(() => scenesOf(dir)).toEqual(HAND)
    await expect(page.locator('#total')).toHaveText(total!) // the film stays as long as it was
    for (const length of [6 / 30, 16 / 30, 0.5]) {
      await undo(page)
      await expect.poll(() => joinsOf(dir)[1]?.length).toBeCloseTo(length, 5)
    }
    await undo(page)
    await expect.poll(() => joinsOf(dir)[1]).toEqual(FADE)
    await undo(page)
    await expect.poll(() => scenesOf(dir)).toEqual(HAND)
  })
})

test('by mouse: the handle at a cut drags a cross fade out, its ends drag its length, a click opens what it is', async () => {
  const dir = project(HAND)
  await withFilm(dir, async (page) => {
    const track = await boxOf(page.locator('#tl-track'))
    const px = track.width / 5
    const drag = async (x: number, y: number, by: number) => {
      await page.mouse.move(x, y)
      await page.mouse.down()
      await page.keyboard.down('Alt')
      await page.mouse.move(x + by * px, y, { steps: 5 })
      await expect(page.locator('#edge-at')).toBeVisible()
    }
    const letGo = async () => (await page.mouse.up(), await page.keyboard.up('Alt'))
    const middle = async (at: number) => {
      const b = await boxOf(bar(page, at))
      return [b.x + b.width / 2, b.y + b.height / 2, b.width] as const
    }
    const [x, y] = await middle(1)
    await drag(x, y, 0.2)
    await page.keyboard.press('Escape')
    await letGo()
    expect(scenesOf(dir)).toEqual(HAND)
    await drag(x, y, 0.2)
    await expect(page.locator('#edge-at')).toBeVisible()
    await expect(page.locator('#edge-at')).toHaveText('0.40s  +0.40s')
    await letGo()
    await expect.poll(() => joinsOf(dir)).toEqual([null, { kind: 'fade', length: expect.closeTo(0.4, 5) }, null])
    const end = await boxOf(page.locator('#joins > [data-at="1"] > i.end'))
    await drag(end.x + end.width / 2, end.y + 4, 0.1)
    await letGo()
    await expect.poll(() => joinsOf(dir)[1].length).toBeCloseTo(0.6, 5)
    // Half of the shorter Scene is all it can have.
    const start = await boxOf(page.locator('#joins > [data-at="1"] > i.start'))
    await drag(start.x + start.width / 2, start.y + 4, -1.2)
    await letGo()
    await expect.poll(() => joinsOf(dir)[1].length).toBeCloseTo(44 / 30, 5)

    const [bx, by] = await middle(1)
    await page.mouse.click(bx, by)
    const controls = page.getByRole('region', { name: 'Controls' })
    await expect(controls.locator('#controls-title')).toHaveText('Transition')
    await expect(controls.getByLabel('Colour', { exact: true })).toHaveCount(0)
    await controls.getByLabel('Kind', { exact: true }).selectOption('dip')
    await expect.poll(() => joinsOf(dir)[1].kind).toBe('dip')
    await controls.getByLabel('Colour', { exact: true }).fill('#ff8800')
    await expect.poll(() => joinsOf(dir)[1].color).toBe('#ff8800')
    await controls.getByRole('button', { name: 'Remove' }).click()
    await expect.poll(() => scenesOf(dir)).toEqual(HAND)
    await expect(controls.locator('#controls-title')).toHaveText('Film')
  })
})

test('trimming, splitting and removing beside a join leave one that makes sense, or none', async () => {
  const dir = project([{ file: 'a.html', to: 1.5 }, { file: 'b.html', from: 0.5, join: FADE }, { file: 'a.html', join: FADE }])
  await withFilm(dir, async (page) => {
    const width = (at: number) => page.locator(`#joins > [data-at="${at}"]`).evaluate((el) => (parseFloat((el as HTMLElement).style.width) / document.getElementById('tl-track')!.clientWidth) * (parseFloat(document.getElementById('total')!.textContent!.slice(2)) + 1 / 30))
    expect(await width(1)).toBeCloseTo(0.5, 1)
    // The first Scene cut down to 0.2 s: half of it is left for the join, which has its length back once the Scene is longer.
    await seek(page, 0.2)
    await page.keyboard.press('Alt+BracketRight')
    await expect.poll(() => scenesOf(dir)[0].to).toBeCloseTo(0.2, 5)
    await expect.poll(() => width(1)).toBeCloseTo(0.2, 1)
    expect(joinsOf(dir)).toEqual([null, FADE, FADE])
    await undo(page)
    await expect.poll(() => width(1)).toBeCloseTo(0.5, 1)
    // Split in the Scene before it: the join is at the same cut.
    await seek(page, 1)
    await page.keyboard.press('ControlOrMeta+b')
    await expect.poll(() => joinsOf(dir)).toEqual([null, null, FADE, FADE])
    // Without b both of its joins are gone.
    await page.locator('#strips > div').nth(2).click()
    await page.keyboard.press('Delete')
    await expect.poll(() => joinsOf(dir)).toEqual([null, null, null])
    await undo(page)
    await expect.poll(() => joinsOf(dir)).toEqual([null, null, FADE, FADE])
  })
})

test('a Scene that throws in a join says so, and is well again once it is fixed; a slow pair says so, and nothing more', async () => {
  const slow = (draw: string) => page_(draw.replace('=> {', '=> { const till = performance.now() + (window.slow ?? 0); while (performance.now() < till);'))
  const dir = project([{ file: 'a.html', to: 1 }, { file: 'b.html', from: 1, join: { kind: 'fade', length: 0.8 } }], { a: page_(flat('a').replace('=> {', "=> { if (t > 1.1) throw new Error('boom');")), b: slow(flat('b')) })
  await withFilm(dir, async (page, app) => {
    // On a slow computer these Scenes would be drawn ahead (ADR 0025) and play in time. Here they draw themselves, whatever computer it is.
    await app.evaluate(({ ipcMain }) => (ipcMain.removeHandler('ahead:draw'), ipcMain.handle('ahead:draw', () => ({ light: true }))))
    await seek(page, 1.2)
    await expect(page.locator('.error')).toContainText('a.html: renderAt(1.20) failed: Error: boom')
    writeFileSync(join_(dir, 'a.html'), slow(flat('a')))
    writeFileSync(join_(dir, 'b.html'), slow(flat('b')) + '<!-- saved -->')
    await expect(page.locator('.error')).toHaveCount(0)
    await expect(page.locator('#stage-join')).toBeVisible()
    await seek(page, 0.5)
    await expect(page.locator('#stage-join')).toBeHidden()
    const say = page.locator('#files-status')
    const play = async () => {
      await seek(page, 0.5)
      await page.keyboard.press('Space')
      await expect.poll(() => page.locator('#frame-no').textContent().then((t) => Number(t!.slice(2)))).toBeGreaterThan(50)
      await page.keyboard.press('k')
    }
    await page.evaluate(() => document.querySelectorAll<HTMLIFrameElement>('.stage iframe').forEach((f) => ((f.contentWindow as any).slow = 80)))
    // Not in the first Play when that begins before KapeCut knows that nothing is drawn ahead of these Scenes.
    await expect(async () => {
      await play()
      await expect(say).toContainText('a.html and b.html drawn at once is more than this computer can do in time', { timeout: 500 })
    }).toPass({ timeout: 30_000 })
  })
})

test('a Part keeps its frame on the Stage through a fade; through a push, which moves the picture from under it, it has none', async () => {
  const parts = `<canvas id="c" width="${W}" height="${H}"></canvas><script src="kc-parts.js"></script><script>
    const g = document.getElementById('c').getContext('2d')
    window.TOTAL = 3
    window.renderAt = kcParts([{ id: 'card', lane: 'layout', label: 'card', from: 0, x: 100, y: 60, w: 120, h: 100, color: '#cc0000' }], (t, { card }) => {
      g.fillStyle = '#203040'; g.fillRect(0, 0, ${W}, ${H}); g.fillStyle = card.color; g.fillRect(card.x, card.y, card.w, card.h)
    })
  </script>`
  const film = (kind: string) => [{ file: 'a.html', to: 2 }, { file: 'b.html', join: { kind, length: 1 } }]
  const dir = project(film('push'), { a: parts })
  cpSync('skills/kapecut/kc-parts.js', join_(dir, 'kc-parts.js'))
  await withFilm(dir, async (page) => {
    const frames = page.locator('#part-stage .frame')
    await seek(page, 1)
    const stage = await boxOf(page.locator('#stage'))
    await page.mouse.click(stage.x + stage.width / 2, stage.y + stage.height * 0.45)
    await expect(frames).toHaveCount(1)
    await seek(page, 1.7)
    await expect(page.locator('#stage-join')).toBeVisible()
    await expect(frames).toHaveCount(0)
    await seek(page, 1.2)
    await expect(frames).toHaveCount(1)
    writeFileSync(join_(dir, 'project.json'), JSON.stringify({ size: { w: W, h: H }, fps: 30, scenes: film('fade') }))
    await expect(page.locator('#joins .bar').first()).toHaveAttribute('aria-label', /Cross fade/)
    await seek(page, 1.7)
    await expect(page.locator('#stage-join')).toBeVisible()
    await expect(frames).toHaveCount(1)
  })
})

test('a click on free room lets go of a picked join, so Delete does not remove it', async () => {
  const dir = project([HAND[0], { file: 'b.html', join: { kind: 'fade', length: 0.4 } }], {}, { markers: [{ id: 'm1', time: 1 }], audio: [{ file: 'x.wav', start: 0, volume: 1 }] })
  writeFileSync(join_(dir, 'x.wav'), wav(0.3))
  await withFilm(dir, async (page) => {
    const was = scenesOf(dir)
    const b = await boxOf(bar(page, 1))
    await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2)
    await expect(page.locator('#controls-title')).toHaveText('Transition')
    await expect(page.locator('#joins > .picked')).toHaveCount(1)
    const [lane, track] = [await boxOf(page.locator('#lanes > div').first()), await boxOf(page.locator('#tl-track'))]
    await page.mouse.click(track.x + track.width * 0.8, lane.y + lane.height / 2)
    await expect(page.locator('#joins > .picked')).toHaveCount(0)
    await page.keyboard.press('Delete')
    await page.waitForTimeout(300)
    expect(scenesOf(dir)).toEqual(was)
  })
})

test('the menu makes a join longer and shorter by a Frame', async () => {
  const dir = project([HAND[0], { file: 'b.html', join: { kind: 'fade', length: 0.4 } }])
  await withFilm(dir, async (page) => {
    await pick(page, 'Scene', 'Join at the cut', 'A Frame longer')
    await expect.poll(() => joinsOf(dir)[1].length).toBeCloseTo(13 / 30, 5)
    await pick(page, 'Scene', 'Join at the cut', 'A Frame shorter')
    await pick(page, 'Scene', 'Join at the cut', 'A Frame shorter')
    await expect.poll(() => joinsOf(dir)[1].length).toBeCloseTo(11 / 30, 5)
    expect(joinsOf(dir)[1].kind).toBe('fade')
  })
})
