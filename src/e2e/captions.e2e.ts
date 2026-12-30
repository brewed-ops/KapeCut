import { expect, test, type Page } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, delimiter, join, resolve } from 'node:path'
import { standInSpeech } from '../main/stand-in-speech'
import { answerSave, launch } from './launch'

// Captions from what is said in the user's clips (#120, ADR 0023). What hears is a stand-in, fetched from a server here: "Good morning. This is Lumon, a
// small candle shop.", a word every 0.4 s from 0.2 s on. No test loads the real one.
const SIZE = { w: 360, h: 640 }
const ffmpeg = (...args: string[]) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args], { timeout: 60_000, maxBuffer: 1 << 28 })
const PAGE = `<canvas id="c"></canvas><script src="kc-parts.js"></script><script>
  const scale = Number(new URLSearchParams(location.search).get('scale')) || 1
  const c = Object.assign(document.getElementById('c'), { width: 2 * Math.round(${SIZE.w / 2} * scale), height: 2 * Math.round(${SIZE.h / 2} * scale) })
  const g = c.getContext('2d'); g.scale(scale, scale)
  window.TOTAL = 6
  window.renderAt = kcParts([{ id: 'ground', lane: 'light', label: 'ground', from: 0, color: '#ff0000' }], (t, { ground }) => {
    g.fillStyle = ground.color; g.fillRect(0, 0, ${SIZE.w}, ${SIZE.h})
  })
</script>`
const VOICE = 'footage/talk.voice.flac'

const temps: string[] = []
const temp = () => (temps.push(mkdtempSync(join(tmpdir(), 'kapecut-captions-'))), temps.at(-1)!)
let server: Awaited<ReturnType<typeof standInSpeech>>
test.beforeEach(async () => void (server = await standInSpeech()))
test.afterEach(async () => {
  await server.close()
  temps.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true, maxRetries: 10 }))
})
/** A film with a clip whose voice is heard from second 1 of its Scene. sound: of the voice. */
function film({ captions = {} as unknown, sound = 'sine=d=6:f=300', audio = { start: 1, from: 0, to: 5 } } = {}) {
  const dir = join(temp(), 'Film')
  for (const d of ['footage', '.kapecut']) mkdirSync(join(dir, d), { recursive: true })
  writeFileSync(join(dir, 'talk.html'), PAGE)
  cpSync('skills/kapecut/kc-parts.js', join(dir, 'kc-parts.js'))
  ffmpeg('-f', 'lavfi', '-i', sound, join(dir, VOICE))
  writeFileSync(join(dir, 'footage/talk.mp4'), 'x')
  writeFileSync(join(dir, '.kapecut/footage.json'), JSON.stringify({ version: 1, clips: [{ file: 'footage/talk.mp4', voice: VOICE, name: 'talk.mp4', seconds: 6, width: 90, height: 160 }] }))
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ size: SIZE, fps: 30, platforms: ['tiktok'], scenes: ['talk.html'], audio: [{ file: VOICE, scene: 'talk.html', volume: 1, ...audio }], captions }))
  return dir
}
const change = (dir: string, more: object) => writeFileSync(join(dir, 'project.json'), JSON.stringify({ ...JSON.parse(readFileSync(join(dir, 'project.json'), 'utf8')), ...more }))
const line = (page: Page) => page.locator('#captions-line')
const get = (page: Page, name: string) => line(page).getByRole('button', { name })
/** The captions of the Scene on the Stage, as the Scene has them. */
const captions = (page: Page) =>
  page.evaluate(() => {
    const w = document.querySelector<HTMLIFrameElement>('iframe.current')!.contentWindow as any
    return (w.PARTS as any[]).filter((p) => /^says-/.test(p.id)).map((p) => ({ id: p.id, label: p.label, from: Math.round(p.from * 100) / 100, to: Math.round(p.to * 100) / 100, box: p.box }))
  })
const labels = async (page: Page) => (await captions(page)).map((c) => c.label)
const LINES = ['Good morning.', 'This is Lumon,', 'a small candle shop.']
const clips = (page: Page) => page.locator('#part-lanes button')

test('a film with captions says the size first; got, they stand in the film as Parts, in time, in the free area and in the Export', async () => {
  const dir = film()
  const out = join(dir, '..', 'out.mp4')
  const { app, page } = await launch({ project: dir, env: server.env, onLaunch: answerSave(out) })
  try {
    await expect(line(page)).toContainText(/^Captions need a download of \d+ MB, only this once\./)
    server.set('slow')
    await get(page, 'Get it').click()
    await expect(line(page)).toContainText(/Getting \d+ MB for captions.*made without them/)
    await get(page, 'Stop').click()
    await expect(get(page, 'Get it')).toBeVisible()
    server.set('fine')
    await get(page, 'Get it').click()
    await expect(line(page)).toBeHidden({ timeout: 20_000 })

    // "Good" is said from 0.2 to 0.6 s of the voice, which begins at second 1 of the Scene.
    await expect.poll(() => labels(page)).toEqual(LINES)
    const all = await captions(page)
    expect([all[0].from, all[1].from, all[2].from]).toEqual([1.2, 2, 3.2])
    // TikTok leaves x 120 to 780 and y 240 to 1260 of 1080 x 1920 free there: a third of it here.
    for (const { box } of all) expect([box.x >= 40, box.x + box.w <= 260, box.y >= 80, box.y + box.h <= 420]).toEqual([true, true, true, true])
    await expect(clips(page).filter({ hasText: 'Good morning.' })).toHaveCount(1)

    // Exported, the plate is dark over the red ground while somebody speaks, and not before.
    await page.locator('#export').click()
    await expect(page.locator('#export-status')).toHaveText(`Exported ${basename(out)}`, { timeout: 60_000 })
    const { box } = all[0]
    const red = (t: number) => ffmpeg('-ss', String(t), '-i', out, '-frames:v', '1', '-vf', `scale=${SIZE.w}:${SIZE.h},crop=4:4:${box.x + box.w / 2}:${box.y + box.h / 2 - 14},scale=1:1`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1')[0]
    expect(red(0.5)).toBeGreaterThan(200)
    expect(red(1.5)).toBeLessThan(200)
  } finally {
    await app.close()
  }
})

test('captions the user turns off and on are not work of their AI: no line in the Crew log, and the history has them as made by hand', async () => {
  const dir = film()
  const { app, page } = await launch({ project: dir, env: server.env })
  const inFilm = () => JSON.parse(readFileSync(join(dir, 'project.json'), 'utf8')).captions
  try {
    server.set('slow')
    await get(page, 'Get it').click()
    await get(page, 'Stop').click()
    await expect(get(page, 'Get it')).toBeVisible()
    await expect.poll(inFilm).toBeUndefined()
    // Words of a clip that is another one by now: they show at once, and it still is to be heard.
    writeFileSync(join(dir, '.kapecut/words.json'), JSON.stringify({ version: 1, clips: { [VOICE]: { words: [['Hello.', 0.2, 0.6]] } } }))
    await page.reload()
    await expect(page.locator('#export')).toBeEnabled({ timeout: 15_000 })
    expect(await labels(page)).toEqual([])
    await get(page, 'Get it').click()
    await expect.poll(() => labels(page)).toEqual(['Hello.']) // the page takes in what captions change
    const history = join(dir, '.kapecut/film/history.json')
    await expect.poll(() => existsSync(history) && JSON.parse(readFileSync(history, 'utf8')).saves.map((s: { by: string }) => s.by)).toEqual(['hand'])
    writeFileSync(join(dir, 'later.txt'), 'x') // told after all of that: the only line
    await expect.poll(() => page.locator('#crew-log li span').allTextContents()).toContain('saved later.txt')
    expect(await page.locator('#crew-log li span').allTextContents()).toEqual(['saved later.txt'])
  } finally {
    await app.close()
  }
})

test('a corrected word stays: through a cut of the voice, captions off and on again, Undo, and the next launch', async () => {
  const dir = film()
  const userData = join(dir, '..', 'user')
  const first = await launch({ project: dir, userData, env: server.env })
  try {
    const { page } = first
    await get(page, 'Get it').click()
    await expect.poll(() => labels(page), { timeout: 20_000 }).toEqual(LINES)
    await clips(page).filter({ hasText: 'This is Lumon,' }).click()
    await page.getByRole('textbox', { name: 'Words' }).fill('This is Lumen,')
    await page.keyboard.press('Tab')
    await expect.poll(() => labels(page)).toEqual(['Good morning.', 'This is Lumen,', 'a small candle shop.'])
    await expect.poll(() => existsSync(join(dir, 'edits.json')) && JSON.parse(readFileSync(join(dir, 'edits.json'), 'utf8')).scenes).toEqual({ 'talk.html': { 'says-talk-1000': { text: 'This is Lumen,' } } })
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => labels(page)).toEqual(LINES)
    await page.keyboard.press('ControlOrMeta+Shift+z')
    await expect.poll(async () => (await labels(page))[1]).toBe('This is Lumen,')

    // The voice is cut to begin later: what is not heard is not shown, and the rest moves with it.
    change(dir, { audio: [{ file: VOICE, scene: 'talk.html', volume: 1, start: 0, from: 1, to: 5 }] })
    await expect.poll(async () => (await captions(page)).map((c) => [c.label, c.from])).toEqual([['This is Lumen,', 0], ['a small candle shop.', 1.2]])
    change(dir, { captions: false })
    await expect.poll(() => labels(page)).toEqual([])
    await expect(page.locator('#files-status')).toHaveText('') // nothing is lost, so nothing is said
    change(dir, { captions: { color: '#ffffff', ground: '#003300' } })
    await expect.poll(async () => (await labels(page))[0]).toBe('This is Lumen,')
  } finally {
    await first.app.close()
  }
  const { app, page } = await launch({ project: dir, userData, env: { KAPECUT_SPEECH_SOURCE: server.env.KAPECUT_SPEECH_SOURCE } })
  try {
    await expect.poll(() => labels(page)).toEqual(['This is Lumen,', 'a small candle shop.'])
    await expect(line(page)).toBeHidden()
  } finally {
    await app.close()
  }
})

test('nobody speaks: no captions, and it says so in one sentence', async () => {
  const dir = film({ sound: 'anullsrc=d=6' })
  const { app, page } = await launch({ project: dir, env: server.env })
  try {
    await get(page, 'Get it').click()
    await expect(line(page)).toContainText('Nobody speaks in your clips, so there are no captions.', { timeout: 20_000 })
    expect(await labels(page)).toEqual([])
    await get(page, 'OK').click()
    await expect(line(page)).toBeHidden()
  } finally {
    await app.close()
  }
})

test('without internet it says so and the film is there; captions that are off ask for nothing', async () => {
  const dir = film()
  const { app, page } = await launch({ project: dir }) // its own source is a dead address
  try {
    await get(page, 'Get it').click()
    await expect(line(page)).toContainText('KapeCut cannot reach the internet, so there are no captions yet.', { timeout: 20_000 })
    await expect(get(page, 'Try again')).toBeVisible()
    await expect(page.locator('#export')).toBeEnabled()
    change(dir, { captions: false })
    await expect(line(page)).toBeHidden()
  } finally {
    await app.close()
  }
})

/** A new Project, at the screen of one way in. standIn: what the user's AI does. bring: puts a clip with a voice in a box. */
async function withNew(way: RegExp, standIn: string, run: (on: { page: Page; dir: string; bring: (box: string) => Promise<void> }) => Promise<unknown>, after?: (page: Page, dir: string) => Promise<unknown>) {
  const root = temp()
  const [dir, bin, userData] = ['Film', 'bin', 'user'].map((n) => join(root, n))
  for (const d of [dir, bin]) mkdirSync(d)
  const agent = resolve('src/main/stand-in-agent.mjs')
  if (process.platform === 'win32') writeFileSync(join(bin, 'claude.cmd'), `@ECHO off\r\n"${process.execPath}" "${agent}" %*\r\n`)
  else (writeFileSync(join(bin, 'claude'), `#!/bin/sh\nexec "${process.execPath}" "${agent}" "$@"\n`), chmodSync(join(bin, 'claude'), 0o755))
  const clip = join(root, 'talk.mp4')
  ffmpeg('-f', 'lavfi', '-i', 'testsrc=s=90x160:r=30:d=5', '-f', 'lavfi', '-i', 'sine=d=5:f=300', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', clip)
  const env = { ...server.env, PATH: bin + delimiter + process.env.PATH, STAND_IN: standIn, ...(standIn === 'study' && { STAND_IN_DIR: bin }) }
  const { app, page } = await launch({ project: dir, userData, waitForExport: false, env })
  try {
    await page.getByRole('button', { name: way }).click({ timeout: 15_000 })
    await app.evaluate(({ dialog }, clip) => void (dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [clip] })) as typeof dialog.showOpenDialog), clip)
    await run({ page, dir, bring: async (box) => {
      const el = page.getByRole('group', { name: box, exact: true })
      await el.getByRole('button', { name: box === 'Your files' ? 'Add your files' : box }).click()
      await expect(el).toContainText('5 seconds', { timeout: 20_000 })
    } })
  } finally {
    await app.close()
  }
  if (!after) return
  const next = await launch({ project: dir, userData, waitForExport: false, env })
  try {
    await after(next.page, dir)
  } finally {
    await next.app.close()
  }
}
const question = (page: Page) => page.getByRole('group', { name: 'Captions from what you say?' })
const yes = (page: Page) => question(page).getByRole('button', { name: /^Yes/ })
const no = (page: Page) => question(page).getByRole('button', { name: 'No captions' })
const brief = (dir: string) => JSON.parse(readFileSync(join(dir, '.kapecut/brief.json'), 'utf8')).captions
const inFilm = (dir: string) => JSON.parse(readFileSync(join(dir, 'project.json'), 'utf8')).captions
const goOn = (dir: string) => ['go-on.txt', 'end.txt'].forEach((f) => writeFileSync(join(dir, f), ''))

test('from scratch: asked once a clip has a voice, with nothing chosen; Yes fetches at once, Stop is a No, and the film has captions', async () => {
  await withNew(/^From scratch/, 'film', async ({ page, dir, bring }) => {
    await page.getByRole('textbox', { name: 'What is your video about?' }).fill('My candle shop')
    await expect(question(page)).toBeHidden()
    await bring('Your files')
    await expect(yes(page)).toHaveText(/^Yes, get them \(\d+ MB, once\)$/)
    for (const b of [yes(page), no(page)]) await expect(b).toHaveAttribute('aria-pressed', 'false')
    expect(brief(dir)).toBeUndefined()

    await no(page).click()
    await expect(no(page)).toHaveAttribute('aria-pressed', 'true')
    await expect.poll(() => brief(dir)).toBe(false)
    await expect(line(page)).toBeHidden()

    server.set('slow')
    await yes(page).click()
    await expect(line(page)).toContainText(/Getting \d+ MB for captions/)
    await expect(yes(page)).toHaveAttribute('aria-pressed', 'true')
    await get(page, 'Stop').click()
    await expect(no(page)).toHaveAttribute('aria-pressed', 'true')
    await expect.poll(() => brief(dir)).toBe(false)

    server.set('fine')
    await yes(page).click()
    await expect(yes(page)).toHaveText('Yes', { timeout: 20_000 }) // it is there now
    goOn(dir)
    await page.getByRole('button', { name: 'Start', exact: true }).click()
    await expect(page.locator('#follow')).toBeHidden({ timeout: 15_000 }) // not asked again
    await expect.poll(() => existsSync(join(dir, '.kapecut/words.json')) && Object.values(JSON.parse(readFileSync(join(dir, '.kapecut/words.json'), 'utf8')).clips as Record<string, { words: unknown[] }>)[0].words.length, { timeout: 30_000 }).toBe(9)
    await expect.poll(() => inFilm(dir), { timeout: 30_000 }).toEqual({})
  })
})

test('still open at Start, it is asked there and Start goes on by itself; a No is never spoken of again', async () => {
  await withNew(
    /^From scratch/,
    'film',
    async ({ page, dir, bring }) => {
      await page.getByRole('textbox', { name: 'What is your video about?' }).fill('My candle shop')
      await bring('Your files')
      const start = page.getByRole('button', { name: 'Start', exact: true })
      await start.dblclick() // the second click answers nothing
      await expect(question(page)).toBeFocused()
      await expect(page.locator('#follow .foot').getByRole('button', { name: 'No captions' })).toBeVisible()
      await expect(start).toBeDisabled()
      expect(brief(dir)).toBeUndefined()

      // Back, and on again: still open, where it stood.
      await page.getByRole('button', { name: 'Back' }).click()
      await page.getByRole('button', { name: /^From scratch/ }).click()
      await expect(page.locator('#follow .tell').getByRole('button', { name: 'No captions' })).toBeVisible()
      goOn(dir)
      await start.click()
      await no(page).click()
      await expect(page.locator('#follow')).toBeHidden({ timeout: 15_000 })
      await expect(page.locator('#export')).toBeEnabled({ timeout: 40_000 })
      expect([brief(dir), inFilm(dir)]).toEqual([false, undefined])
      await expect(line(page)).toBeHidden()
    },
    async (page) => {
      await expect(page.locator('#export')).toBeEnabled({ timeout: 40_000 })
      await expect(line(page)).toBeHidden()
    },
  )
})

test('following a video: asked at Study, by keyboard, and not again at Start', async () => {
  await withNew(/^Follow a video/, 'study', async ({ page, dir, bring }) => {
    await bring('Video to follow')
    await expect(question(page)).toBeHidden() // its voice is not the user's
    await bring('Your files')
    await expect(question(page)).toBeVisible()
    await page.getByRole('button', { name: 'Study the video' }).press('Enter')
    await expect(question(page)).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(yes(page)).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(page.locator('#study')).toBeVisible({ timeout: 15_000 })
    expect(brief(dir)).toBe(true)
    await page.locator('#study').getByRole('button', { name: 'Start', exact: true }).click({ timeout: 40_000 })
    await expect(page.locator('#study')).toBeHidden({ timeout: 15_000 })
  })
})

test('a clip that came in after Study: asked at the Start of the study, which goes on by itself', async () => {
  await withNew(/^Follow a video/, 'study', async ({ page, dir, bring }) => {
    await bring('Video to follow')
    await page.getByRole('button', { name: 'Study the video' }).click()
    const start = page.locator('#study').getByRole('button', { name: 'Start', exact: true })
    await expect(start).toBeVisible({ timeout: 40_000 })
    mkdirSync(join(dir, 'footage'), { recursive: true })
    ffmpeg('-f', 'lavfi', '-i', 'sine=d=2', join(dir, VOICE))
    writeFileSync(join(dir, 'footage/talk.mp4'), 'x')
    writeFileSync(join(dir, '.kapecut/footage.json'), JSON.stringify({ version: 1, clips: [{ file: 'footage/talk.mp4', voice: VOICE, name: 'talk.mp4', seconds: 2, width: 90, height: 160 }] }))
    await start.click()
    await expect(question(page)).toBeFocused()
    await no(page).click()
    await expect(page.locator('#study')).toBeHidden({ timeout: 15_000 })
    expect(brief(dir)).toBe(false)
  })
})

test('Play of a Scene too heavy to draw in time shows the captions as they are now: their look, a corrected word, off (ADR 0025)', async () => {
  test.setTimeout(90_000)
  const dir = film()
  writeFileSync(join(dir, 'talk.html'), PAGE.replace('g.fillStyle = ground.color', 'for (const till = performance.now() + 60; performance.now() < till; ); g.fillStyle = ground.color').replace('TOTAL = 6', 'TOTAL = 3'))
  const { app, page } = await launch({ project: dir, env: server.env })
  try {
    await get(page, 'Get it').click()
    await expect.poll(() => labels(page), { timeout: 20_000 }).toContain('Good morning.')
    const { id, box } = (await captions(page))[0]
    /** Plays the first caption: the darkest its plate was in the pictures the Stage got, and how much of it is its words. */
    const played = async () => {
      await page.locator('#scrub').evaluate((el: HTMLInputElement) => ((el.step = 'any'), (el.value = '1.3'), el.dispatchEvent(new Event('input'))))
      return page.evaluate(async ([box, SIZE]) => {
        const canvas = document.getElementById('stage-join') as HTMLCanvasElement
        const g = canvas.getContext('2d')!
        const own = CanvasRenderingContext2D.prototype.drawImage as (...a: unknown[]) => void
        const small = new OffscreenCanvas(box.w, box.h).getContext('2d', { willReadFrequently: true })!
        let last: number[] = []
        g.drawImage = (...a: unknown[]) => {
          own.apply(g, a)
          const k = canvas.width / SIZE.w
          small.drawImage(canvas, box.x * k, box.y * k, box.w * k, box.h * k, 0, 0, box.w, box.h)
          const d = small.getImageData(0, 0, box.w, box.h).data
          const sum = [0, 1, 2].map((c) => d.reduce((s, v, i) => (i % 4 === c ? s + v : s), 0) / (d.length / 4))
          last = sum.map(Math.round)
        }
        document.getElementById('play')!.click()
        await new Promise((r) => setTimeout(r, 350))
        document.getElementById('play')!.click()
        delete (g as any).drawImage
        return last
      }, [box, SIZE] as const)
    }
    const far = (a: number[], b: number[]) => Math.max(...a.map((v, i) => Math.abs(v - b[i])))
    let was: number[] = []
    // Once the pictures are there, and right after each change, when only those from before it are.
    await expect.poll(async () => (was = await played()).length, { timeout: 20_000 }).toBe(3)
    expect(was[0]).toBeLessThan(200) // dark over the red
    const changes: [() => unknown, (now: number[]) => boolean][] = [
      [() => change(dir, { captions: { color: '#ffffff', ground: '#0000aa' } }), (now) => now[2] > was[2] + 40],
      [() => writeFileSync(join(dir, 'edits.json'), JSON.stringify({ version: 1, scenes: { 'talk.html': { [id]: { text: 'Good' } } } })), (now) => far(now, was) > 6],
      [() => change(dir, { captions: false }), (now) => now[0] > 240 && now[1] < 12 && now[2] < 12],
    ]
    for (const [make, right] of changes) {
      await make()
      await expect.poll(async () => { const now = await played(); return now.length === 3 && right(now) }, { timeout: 20_000 }).toBe(true)
      was = await played()
      expect(was).toHaveLength(3)
    }
  } finally {
    await app.close()
  }
})
