import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launch } from './launch'

// Play of Scenes this computer cannot draw in time (ADR 0025): a hidden window draws them ahead. Each Scene here takes 60 ms for a picture, 16 a second. Its
// picture is one colour that says what it was drawn from: red the file as it was saved (and the Part `card`), green the Scene time, blue a script it shares.
const [W, H, FPS] = [320, 240, 30]
type Look = { red?: number; slow?: number; total?: number; body?: string }
const scene = ({ red = 40, slow = 60, total = 2, body = '' }: Look = {}) => `<canvas id="c"></canvas><script src="kc-parts.js"></script><script src="shared.js"></script>${body}<script>
  const k = Number(new URLSearchParams(location.search).get('scale') ?? 1)
  const c = Object.assign(document.getElementById('c'), { width: 2 * Math.round(${W / 2} * k), height: 2 * Math.round(${H / 2} * k) })
  const g = c.getContext('2d')
  window.TOTAL = ${total}
  window.renderAt = kcParts([{ id: 'card', lane: 'layout', label: 'card', from: 0, x: 0, y: 0, w: 100, h: 100 }], (t, { card }) => {
    for (const till = performance.now() + ${slow}; performance.now() < till; );
    window.at = t
    g.fillStyle = 'rgb(' + (${red} + card.x) + ',' + Math.round(20 + 100 * t) + ',' + shared + ')'
    g.fillRect(0, 0, c.width, c.height)
  })
</script>`
const shared = (blue: number) => `const shared = ${blue}`

type Film = { page: Page; app: ElectronApplication; dir: string; write: (file: string, text: string) => void; film: (scenes: unknown[], more?: object) => void; drawn: () => Promise<void>; nothing: () => Promise<void> }
async function withFilm(pages: Record<string, string>, run: (f: Film) => Promise<void>, scenes: unknown[] = Object.keys(pages), before?: (dir: string) => void) {
  const dir = mkdtempSync(join(tmpdir(), 'kapecut-ahead-'))
  const write = (file: string, text: string) => writeFileSync(join(dir, file), text)
  const film = (scenes: unknown[], more: object = {}) => write('project.json', JSON.stringify({ size: { w: W, h: H }, fps: FPS, scenes, ...more }))
  film(scenes)
  for (const [file, text] of Object.entries(pages)) write(file, text)
  write('shared.js', shared(60))
  cpSync('skills/kapecut/kc-parts.js', join(dir, 'kc-parts.js'))
  before?.(dir)
  const { app, page } = await launch({
    project: dir,
    onLaunch: (app) => app.evaluate(({ app }) => {
      const seen = ((globalThis as any).ahead = { made: 0, open: 0 })
      app.on('browser-window-created', (_e, win) => win.webContents.on('did-finish-load', () => {
        if (!win.webContents.getURL().endsWith('/ahead.html')) return
        seen.made++
        seen.open++
        win.on('closed', () => seen.open--)
      }))
    }),
  })
  const windows = () => app.evaluate(() => ({ ...(globalThis as any).ahead }) as { made: number; open: number })
  let made = 0
  /** All pictures are there, those of the last change too: the window that drew them came and went. */
  const drawn = async () => {
    await expect.poll(async () => { const w = await windows(); return w.made > made && !w.open }, { timeout: 30_000 }).toBe(true)
    made = (await windows()).made
  }
  /** Every picture was there already: no window came for the last change. */
  const nothing = async () => {
    await page.waitForTimeout(1000)
    expect(await windows()).toEqual({ made, open: 0 })
  }
  try {
    await watch(page)
    await run({ page, app, dir, write, film, drawn, nothing })
  } finally {
    await app.close()
    rmSync(dir, { recursive: true, force: true, maxRetries: 10 })
  }
}

type Shown = { at: number; frame: number; rgb: number[] }
/** Writes down each picture drawn ahead as the Stage gets it: when, on which Frame the film was, its colour. */
const watch = (page: Page) =>
  page.evaluate(() => {
    const canvas = document.getElementById('stage-join') as HTMLCanvasElement
    const g = canvas.getContext('2d')!
    const own = g.drawImage.bind(g) as (...a: unknown[]) => void
    const small = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true })!
    const shown = ((window as any).shown = [] as Shown[])
    g.drawImage = (...a: unknown[]) => {
      own(...a)
      small.drawImage(canvas, 0, 0, 1, 1)
      shown.push({ at: performance.now(), frame: Number(document.getElementById('frame-no')!.textContent!.slice(2)), rgb: [...small.getImageData(0, 0, 1, 1).data].slice(0, 3) })
    }
  })
const seek = (page: Page, t: number) => page.locator('#scrub').evaluate((el: HTMLInputElement, t) => ((el.step = 'any'), (el.value = String(t)), el.dispatchEvent(new Event('input'))), t)
/** Plays from Project time `from` for a while, or to the end, and gives what the Stage got. */
async function play(page: Page, from = 0, ms = 10_000, key = 'Space'): Promise<Shown[]> {
  await seek(page, from)
  await page.evaluate(() => void ((window as any).shown.length = 0))
  await page.keyboard.press(key)
  await page.waitForFunction((ms) => new Promise((done) => {
    const end = performance.now() + ms
    const look = () => (performance.now() > end || !document.getElementById('play')!.classList.contains('playing') ? done(true) : requestAnimationFrame(look))
    requestAnimationFrame(() => requestAnimationFrame(look))
  }), ms)
  const shown = await page.evaluate(() => [...(window as any).shown] as Shown[])
  await page.keyboard.press('k')
  return shown
}
/** The Scene on the Stage as it stands: whether it draws there itself, its time and its colour. */
const stands = (page: Page) =>
  page.evaluate(() => {
    const w = document.querySelector<HTMLIFrameElement>('.stage iframe.current')!.contentWindow as any
    return { itself: document.getElementById('stage-join')!.hidden, at: w.at as number, rgb: [...w.document.getElementById('c').getContext('2d').getImageData(0, 0, 1, 1).data].slice(0, 3) as number[] }
  })
const is = (rgb: number[], want: (number | null)[], by = 5) => want.every((v, i) => v === null || Math.abs(rgb[i] - v) <= by)
/** Each picture is of its own moment (within what one may be late), and of nothing old. timeOf: the Scene time of a Frame. */
function right(shown: Shown[], want: (frame: number) => (number | null)[], late = 4) {
  expect(shown.length).toBeGreaterThan(5)
  const wrong = shown.filter(({ frame, rgb }) => !Array.from({ length: late + 1 }, (_, i) => frame - i).concat(frame + 1, frame + 2, frame + 3).some((f) => f >= 0 && is(rgb, want(f))))
  expect(wrong).toEqual([])
}
const green = (t: number) => 20 + 100 * t

test('a film too heavy to draw in time plays nearly every Frame; paused, the Scene itself is there at once, on the same Frame', async () => {
  await withFilm({ 'a.html': scene(), 'b.html': scene({ red: 120 }) }, async ({ page, drawn }) => {
    await drawn()
    const shown = await play(page)
    expect(shown.length).toBeGreaterThan(0.8 * 120) // 64 at most without
    right(shown, (f) => (f < 60 ? [40, green(f / 30), 60] : [120, green((f - 60) / 30), 60]))
    await expect.poll(() => stands(page)).toMatchObject({ itself: true, at: expect.closeTo(59 / 30, 3) })

    // Stopped on the way: what stood there is what stays.
    await seek(page, 0.5)
    await page.evaluate(() => void ((window as any).shown.length = 0))
    await page.keyboard.press('Space')
    await expect.poll(() => page.evaluate(() => (window as any).shown.at(-1)?.frame ?? 0)).toBeGreaterThan(25)
    const [last, now] = await page.evaluate(() => {
      document.getElementById('play')!.click()
      const { hidden } = document.getElementById('stage-join')!
      return [(window as any).shown.at(-1) as Shown, { hidden, frame: Number(document.getElementById('frame-no')!.textContent!.slice(2)) }] as const
    })
    const still = await stands(page)
    expect(still.itself).toBe(true)
    expect(still.at * 30).toBeCloseTo(now.frame % 60, 3) // a slow computer is in the second Scene by now
    expect(is(still.rgb, last.rgb, 12), `${still.rgb} after ${last.rgb}`).toBe(true)
  })
})

test('a Scene that is drawn in time plays by itself, and has no pictures', async () => {
  await withFilm({ 'a.html': scene({ slow: 0 }) }, async ({ page, drawn }) => {
    await drawn()
    expect(await play(page)).toEqual([])
  })
})

test('no picture is old: after a save of the Scene, of a file it shares, a hand edit, its undo, and another order, part and speed', async () => {
  test.setTimeout(120_000)
  await withFilm({ 'a.html': scene(), 'b.html': scene({ red: 120 }) }, async ({ page, write, film, drawn, nothing }) => {
    await drawn()
    // Played right after each change as well: the pictures from before it are still kept then, or being drawn.
    const both = async (want: (f: number) => (number | null)[], change: () => unknown, there: () => Promise<unknown>, after = drawn) => {
      await change()
      await there()
      const soon = await play(page, 0, 700)
      expect(soon.filter(({ frame, rgb }) => ![0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, -1, -2, -3].some((i) => frame - i >= 0 && is(rgb, want(frame - i))))).toEqual([])
      await after()
      right(await play(page, 0, 1500), want)
    }
    const colour = (...rgb: number[]) => () => (seek(page, 0), expect.poll(() => stands(page).then((s) => is(s.rgb, rgb), () => false)).toBe(true))
    await both((f) => [80, green(f / 30), 60], () => write('a.html', scene({ red: 80 })), colour(80, 20, 60))
    await both((f) => [80, green(f / 30), 160], () => write('shared.js', shared(160)), colour(80, 20, 160))
    await both((f) => [110, green(f / 30), 160], () => write('edits.json', JSON.stringify({ version: 1, scenes: { 'a.html': { card: { x: 30 } } } })), colour(110, 20, 160))
    // Dragged: shown before it is saved, and taken back.
    await page.evaluate(() => (window as any).kapecutEdits.preview({ 'a.html': { card: { x: 90 } } }))
    const dragged = await play(page, 0, 500)
    expect(dragged.filter(({ rgb }) => !is(rgb, [170, null, 160]))).toEqual([])
    await page.evaluate(() => (window as any).kapecutEdits.preview(null))
    right(await play(page, 0, 800), (f) => [110, green(f / 30), 160])
    // b first, then the second half of a at half its speed.
    await both((f) => (f < 15 ? [120, green(f / 30), 160] : [110, green(1 + (f - 15) / 60), 160]), () => film([{ file: 'b.html', to: 0.5 }, { file: 'a.html', from: 1, speed: 0.5 }]), colour(120, 20, 160))
    // A hold, and a cross fade over it.
    const hold = [{ file: 'b.html', hold: 1, length: 1 }, { file: 'a.html', to: 1 }]
    await both((f) => (f < 30 ? [120, 120, 160] : [110, green((f - 30) / 30), 160]), () => film(hold), () => expect(page.locator('#total')).toHaveText('/ 1.97s'), nothing)
    film([hold[0], { ...(hold[1] as object), join: { kind: 'fade', length: 1 } }])
    await expect(page.locator('#joins .bar')).toHaveCount(1)
    await nothing()
    const faded = await play(page, 0.55)
    expect(faded.length).toBeGreaterThan(20)
    const reds = faded.filter(({ frame }) => frame > 16 && frame < 44).map(({ rgb }) => rgb[1])
    expect(Math.max(...reds)).toBeLessThanOrEqual(125)
    expect(Math.min(...reds)).toBeGreaterThanOrEqual(20)
    expect(new Set(reds).size).toBeGreaterThan(8) // both at once, further each Frame
  })
})

test('another Style in the place of the one before it: no picture has the look of the old one', async () => {
  const styled = scene().replace('shared.js', 'style/look.js')
  await withFilm({ 'a.html': styled }, async ({ page, dir, write, drawn }) => {
    await drawn()
    right(await play(page, 0, 700), (f) => [40, green(f / 30), 60])
    rmSync(join(dir, 'style'), { recursive: true })
    mkdirSync(join(dir, 'style'))
    write('style/look.js', shared(200))
    await expect.poll(() => stands(page).then((s) => s.rgb[2], () => 0)).toBeGreaterThan(195)
    const soon = await play(page, 0, 700)
    expect(soon.filter(({ rgb }) => !is(rgb, [40, null, 200]))).toEqual([])
    await drawn()
    right(await play(page, 0, 700), (f) => [40, green(f / 30), 200])
  }, undefined, (dir) => (mkdirSync(join(dir, 'style')), writeFileSync(join(dir, 'style/look.js'), shared(60))))
})

test('it plays backward, faster and round a loop from the same pictures, and goes on from where it is put', async () => {
  await withFilm({ 'a.html': scene({ total: 2.2 }) }, async ({ page, drawn }) => {
    await drawn()
    const want = (f: number) => [40, green(f / 30), 60]
    const back = await play(page, 1.9, 1000, 'j')
    right(back, want, 6)
    expect(back.at(-1)!.frame).toBeLessThan(back[0].frame - 20)
    await seek(page, 0)
    await page.keyboard.press('l')
    const fast = await play(page, 0, 800, 'l')
    right(fast, want, 6)
    // Put elsewhere while it plays.
    await seek(page, 0)
    await page.keyboard.press('Space')
    await seek(page, 1.5)
    expect(await stands(page)).toMatchObject({ itself: true, at: 1.5 })
    // In and Out, then Loop.
    await seek(page, 0.5)
    await page.keyboard.press('i')
    await seek(page, 1)
    await page.keyboard.press('o')
    await page.locator('#loop').click()
    const round = await play(page, 0.5, 1800)
    right(round, want, 4)
    expect(Math.max(...round.map((s) => s.frame))).toBeLessThanOrEqual(30)
    expect(round.length).toBeGreaterThan(35)
  })
})

test('a clip shows the right picture of it, and a Scene that throws ahead still says so on the Stage', async () => {
  const clip = (dir: string) => {
    const colour = (c: number) => `if(eq(mod(floor(N/5)\\,3)\\,${c})\\,255\\,0)`
    execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', `color=c=black:s=64x64:r=30:d=2`, '-vf', `format=rgb24,geq=r='${colour(0)}':g='${colour(1)}':b='${colour(2)}'`, '-c:v', 'libx264', '-g', '30', '-pix_fmt', 'yuv420p', join(dir, 'video.mp4')], { timeout: 60_000 })
  }
  const page_ = `<canvas id="c"></canvas><script src="/kc-video.js"></script><script>
    const k = Number(new URLSearchParams(location.search).get('scale') ?? 1)
    const c = Object.assign(document.getElementById('c'), { width: 2 * Math.round(${W / 2} * k), height: 2 * Math.round(${H / 2} * k) })
    const g = c.getContext('2d'), video = kcVideo('video.mp4')
    window.TOTAL = 2; window.ready = video.ready
    window.renderAt = async (t) => {
      const picture = await video.frameAt(t)
      for (const till = performance.now() + 60; performance.now() < till; );
      g.drawImage(picture, 0, 0, c.width, c.height)
    }</script>`
  const throws = scene().replace('window.at = t', "if (t > 1) throw new Error('boom'); window.at = t")
  await withFilm({ 'a.html': page_, 'b.html': throws }, async ({ page, drawn }) => {
    await drawn()
    const shown = await play(page, 0, 1900)
    expect(shown.length).toBeGreaterThan(40)
    const channel = (rgb: number[]) => rgb.indexOf(Math.max(...rgb))
    expect(shown.filter(({ frame, rgb }) => ![0, 1, 2, 3, 4, -1, -2].some((i) => frame - i >= 0 && channel(rgb) === Math.floor((frame - i) / 5) % 3))).toEqual([])
    await seek(page, 2.6)
    await page.keyboard.press('Space')
    await expect(page.locator('.error')).toContainText('boom', { timeout: 10_000 })
  }, undefined, clip)
})

test('what a Scene leaves clear shows the ground of its page, the same in Play as at rest', async () => {
  const clear = scene({ body: '<style>body { background: rgb(200, 100, 50) }</style>' }).replace(/g\.fillStyle = 'rgb.*\n.*g\.fillRect\(.*\n/, 'g.clearRect(0, 0, c.width, c.height)\n')
  expect(clear).toContain('clearRect')
  await withFilm({ 'a.html': clear }, async ({ page, drawn }) => {
    await drawn()
    const shown = await play(page, 0, 800)
    expect(shown.length).toBeGreaterThan(10)
    expect(shown.filter(({ rgb }) => !is(rgb, [200, 100, 50]))).toEqual([])
  })
})

test('KapeCut closes while the film is being drawn, and a page that loads again leaves no window at work for the one before', async () => {
  await withFilm({ 'a.html': scene({ total: 20 }) }, async ({ page, app }) => {
    const open = () => app.evaluate(() => (globalThis as any).ahead.open as number)
    await expect.poll(open).toBe(1)
    await page.reload()
    await expect.poll(open).toBe(0)
    await expect.poll(open, { timeout: 15_000 }).toBe(1)
    const ends = app.waitForEvent('close', { timeout: 10_000 })
    await app.evaluate(({ BrowserWindow }) => void setTimeout(() => BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes('index.html'))!.close()))
    await ends
  })
})
