import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { boxOf } from './box'
import { answerSave, launch } from './launch'
import { pick } from './menu'

// The user's own clips (#114, ADR 0017). Every clip is made here: black with one white picture, and a click at the very moment of
// that picture, each second or so. So whatever is done to it, a flash of the film and its click must stay together.
const FRAME = 1 / 30
const ffmpeg = (...args: string[]) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args], { timeout: 60_000, maxBuffer: 1 << 28 })
const x264 = ['-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac']
/** every: seconds between flashes. more: filters after the flash. */
function clip(file: string, { rate = '30', every = 1, more = '', seconds = 4 }: { rate?: string; every?: number; more?: string; seconds?: number } = {}) {
  ffmpeg('-f', 'lavfi', '-i', `color=black:s=160x120:r=${rate}:d=${seconds},format=yuv420p,drawbox=c=white:t=fill:enable='eq(mod(n,30),15)'${more}`,
    '-f', 'lavfi', '-i', `aevalsrc='if(lt(mod(t+${every / 2},${every}),0.004),0.9,0)':s=48000:d=${seconds}`, '-fps_mode', 'vfr', ...x264, file)
}
let src: string
const at = (f: string) => join(src, f)
test.beforeAll(() => {
  src = mkdtempSync(join(tmpdir(), 'kapecut-clips-'))
  clip(at('flat.mp4'))
  ffmpeg('-display_rotation', '90', '-i', at('flat.mp4'), '-c', 'copy', at('turned.mov'))
  // A phone's own rate: pictures come at uneven times, some 0.1 s apart.
  clip(at('uneven.mp4'), { more: ",select='eq(n,0)+eq(mod(n,30),15)+eq(mod(n,30),16)+gt(random(1),0.5)'" })
  clip(at('ntsc.mp4'), { rate: '30000/1001', every: 1.001 })
  ffmpeg('-i', at('flat.mp4'), '-an', '-c', 'copy', at('quiet.mp4'))
  // A codec no part of the app can play, whole in every other way: ffmpeg reads it.
  ffmpeg('-i', at('flat.mp4'), '-an', '-c:v', 'mpeg2video', at('old.mov'))
  writeFileSync(at('words.mp4'), 'no video')
  writeFileSync(at('half.mp4'), readFileSync(at('flat.mp4')).subarray(0, 2000))
})
test.afterAll(() => rmSync(src, { recursive: true, force: true, maxRetries: 10 }))

const scene = (file: string, total = 4) => `<canvas id="c"></canvas><script src="/kc-video.js"></script><script>
  const k = Number(new URLSearchParams(location.search).get('scale') ?? 1)
  const c = Object.assign(document.getElementById('c'), { width: 2 * Math.round(96 * k), height: 2 * Math.round(54 * k) })
  const video = kcVideo('${file}')
  window.TOTAL = ${total}
  window.ready = video.ready
  window.renderAt = async (t) => c.getContext('2d').drawImage(await video.frameAt(t), 0, 0, c.width, c.height)
</script>`
const PLAIN = `<canvas id="c" width="192" height="108"></canvas><script>window.TOTAL = 1; window.renderAt = () => {}</script>`
type Sound = { file: string; scene?: string; start: number; volume: number }
type Film = { size: object; fps: number; scenes: unknown[]; audio?: Sound[] }
const read = (dir: string): Film => JSON.parse(readFileSync(join(dir, 'project.json'), 'utf8'))
function project(film: Partial<Film> = {}, pages: Record<string, string> = { 'plain.html': PLAIN }) {
  const dir = mkdtempSync(join(tmpdir(), 'kapecut-footage-'))
  for (const [f, page] of Object.entries(pages)) writeFileSync(join(dir, f), page)
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ name: 'Clips', size: { w: 192, h: 108 }, fps: 30, scenes: Object.keys(pages), ...film }))
  return dir
}
const status = (page: Page) => page.locator('#files-status')
async function dropFiles(page: Page, paths: string[]) {
  await page.evaluate(() => document.body.append(Object.assign(document.createElement('input'), { type: 'file', multiple: true, id: 'e2e-files', hidden: true })))
  await page.locator('#e2e-files').setInputFiles(paths)
  await page.evaluate(() => {
    const input = document.querySelector<HTMLInputElement>('#e2e-files')!
    const dt = new DataTransfer()
    for (const f of input.files!) dt.items.add(f)
    input.remove()
    document.body.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }))
  })
}
/** Answers the open dialog, which cannot be clicked. */
const answerOpen = (app: ElectronApplication, paths: string[]) =>
  app.evaluate(({ dialog }, filePaths) => void (dialog.showOpenDialog = (async () => ({ canceled: false, filePaths })) as typeof dialog.showOpenDialog), paths)

test('clips dropped on the window come in with their voice, upright; one KapeCut cannot play is made ready; the ones that are no video are named', async () => {
  const dir = project()
  const { app, page } = await launch({ project: dir })
  try {
    await page.evaluate(() => {
      const seen: string[] = ((window as any).seen = [])
      new MutationObserver(() => document.getElementById('footage-copy')!.hidden || seen.push(document.getElementById('footage-name')!.textContent!)).observe(document.getElementById('footage-copy')!, { subtree: true, childList: true, attributes: true })
    })
    await dropFiles(page, ['turned.mov', 'words.mp4', 'uneven.mp4', 'old.mov', 'half.mp4', 'quiet.mp4'].map(at))
    await expect(status(page)).toContainText('Added 4 clips. Not added: half.mp4: it is broken or not complete', { timeout: 30_000 })
    // What is no video by what is in it is copied as any other file.
    await expect(status(page)).toContainText('Added words.mp4')
    await expect(page.locator('#footage-copy')).toBeHidden()
    expect(await page.evaluate(() => [...new Set((window as any).seen)])).toEqual(['Copying 1 of 5: turned.mov', 'Copying 2 of 5: uneven.mp4', 'Copying 3 of 5: old.mov', 'Making ready 3 of 5: old.mov. This takes longer', 'Copying 4 of 5: half.mp4', 'Copying 5 of 5: quiet.mp4'])
    expect(readdirSync(join(dir, 'footage')).sort()).toEqual(['old.mp4', 'quiet.mp4', 'turned.mov', 'turned.voice.flac', 'uneven.mp4', 'uneven.voice.flac'])
    const { clips } = JSON.parse(readFileSync(join(dir, '.kapecut', 'footage.json'), 'utf8'))
    expect(clips).toMatchObject([{ file: 'footage/turned.mov', width: 120, height: 160, seconds: 4 }, { file: 'footage/uneven.mp4', width: 160, height: 120 }, { file: 'footage/old.mp4', name: 'old.mov', width: 160, height: 120, seconds: 4 }, { file: 'footage/quiet.mp4', voice: null }])
    await expect(page.locator('#file-list li[data-file="footage/turned.mov"]')).toBeVisible()

    // A folder, from the dialog.
    const folder = mkdtempSync(join(tmpdir(), 'kapecut-day-'))
    mkdirSync(join(folder, 'more'))
    writeFileSync(join(folder, 'more', 'ntsc.mp4'), readFileSync(at('ntsc.mp4')))
    writeFileSync(join(folder, 'list.txt'), 'words')
    await answerOpen(app, [folder])
    await page.locator('#files-add').click()
    await expect(status(page)).toHaveText('Added ntsc.mp4', { timeout: 30_000 })
    expect(JSON.parse(readFileSync(join(dir, '.kapecut', 'footage.json'), 'utf8')).clips[4]).toMatchObject({ file: 'footage/ntsc.mp4', voice: 'footage/ntsc.voice.flac' })
    expect(readdirSync(dir)).not.toContain('list.txt')
  } finally {
    await app.close()
    rmSync(dir, { recursive: true, force: true, maxRetries: 10 })
  }
})

test('a clip another computer played but this one cannot is named on the Stage, with what to do', async () => {
  const dir = project({}, { 'old.html': scene('footage/old.mov') })
  mkdirSync(join(dir, 'footage'))
  cpSync(at('old.mov'), join(dir, 'footage', 'old.mov'))
  const { app, page } = await launch({ project: dir })
  try {
    await expect(page.locator('#stage .error')).toContainText('This computer cannot play old.mov. Add the clip again and KapeCut makes one that plays here')
  } finally {
    await app.close()
    rmSync(dir, { recursive: true, force: true, maxRetries: 10 })
  }
})

test('Stop ends the copying at once and leaves nothing half', async () => {
  const dir = project()
  writeFileSync(at('big.mp4'), Buffer.concat([readFileSync(at('flat.mp4')), Buffer.alloc(900 * 2 ** 20)]))
  const { app, page } = await launch({ project: dir })
  try {
    // Pressed as soon as it can be: by hand this file would be over before the hand is there.
    await page.evaluate(() => {
      const [box, stop] = ['footage-copy', 'footage-stop'].map((id) => document.getElementById(id)!)
      new MutationObserver(() => box.hidden || stop.click()).observe(box, { attributes: true })
    })
    await dropFiles(page, [at('big.mp4')])
    await expect(status(page)).toHaveText('Stopped. Nothing was added', { timeout: 30_000 })
    await expect(page.locator('#footage-copy')).toBeHidden()
    expect(readdirSync(dir).sort()).toEqual(['plain.html', 'project.json'])
  } finally {
    await app.close()
    rmSync(dir, { recursive: true, force: true, maxRetries: 10 })
    rmSync(at('big.mp4'), { force: true })
  }
})

/** A film of the three hard clips, each a Scene of 4 s with its voice, brought in by the app itself. */
async function film(run: (page: Page, dir: string, app: ElectronApplication) => Promise<void>, onLaunch?: (app: ElectronApplication) => unknown) {
  const dir = project()
  const names = ['turned.mov', 'uneven.mp4', 'ntsc.mp4']
  const { app, page } = await launch({ project: dir, onLaunch })
  try {
    await page.setViewportSize({ width: 1440, height: 900 })
    await dropFiles(page, names.map(at))
    await expect(status(page)).toHaveText('Added 3 clips', { timeout: 30_000 })
    // What the Agent writes: a page for each clip, and its voice with the page's name.
    for (const [i, f] of names.entries()) writeFileSync(join(dir, `${'abc'[i]}.html`), scene(`footage/${f}`))
    const audio = names.map((f, i) => ({ file: `footage/${f.replace(/\.\w+$/, '')}.voice.flac`, scene: `${'abc'[i]}.html`, start: 0, volume: 1 }))
    writeFileSync(join(dir, 'project.json'), JSON.stringify({ name: 'Clips', size: { w: 192, h: 108 }, fps: 30, scenes: ['a.html', 'b.html', 'c.html'], audio }))
    await expect(page.locator('#strips > div')).toHaveCount(3)
    await expect(page.locator('#lanes .lane > svg')).toHaveCount(3)
    await expect(page.locator('#total')).toHaveText(`/ ${(12 - FRAME).toFixed(2)}s`)
    await run(page, dir, app)
  } finally {
    await app.close()
    rmSync(dir, { recursive: true, force: true, maxRetries: 10 })
  }
}
const strip = (page: Page, i: number) => page.locator('#strips > div').nth(i)
const seek = (page: Page, t: number) => page.locator('#scrub').evaluate((el: HTMLInputElement, t) => ((el.step = 'any'), (el.value = String(t)), el.dispatchEvent(new Event('input'))), t)
const undo = (page: Page) => page.keyboard.press('ControlOrMeta+z')

/** What Play hears from the start: [film time, second of the file, seconds], in the order of the film. */
async function heard(page: Page) {
  await seek(page, 0)
  return page.evaluate(async () => {
    const proto = AudioBufferSourceNode.prototype
    const start = proto.start
    const log: number[][] = []
    const latency = Object.getOwnPropertyDescriptor(AudioContext.prototype, 'outputLatency')!
    Object.defineProperty(AudioContext.prototype, 'outputLatency', { configurable: true, get: () => 0 })
    proto.start = function (when = 0, from = 0, length = 0) {
      log.push([when - this.context.currentTime, from, length].map((n) => +n.toFixed(3)))
      return start.call(this, when, from, length)
    }
    const play = document.getElementById('play')!
    play.click()
    for (let i = 0; i < 50 && !log.length; i++) await new Promise((r) => setTimeout(r, 20))
    play.click()
    proto.start = start
    Object.defineProperty(AudioContext.prototype, 'outputLatency', latency)
    return log.sort((a, b) => a[0] - b[0])
  })
}
const near = (rows: number[][]) => rows.map((r) => r.map((n) => expect.closeTo(n, 1)))
const hears = (page: Page, rows: number[][]) => expect.poll(() => heard(page)).toEqual(near(rows))

test('whatever is done to a Scene on the Timeline, its voice goes along; what would part them is refused in words; undo brings all back', () =>
  film(async (page, dir) => {
    const whole = [[0, 0, 4], [4, 0, 4], [8, 0, 4]]
    const first = read(dir)
    await hears(page, whole)

    // Trim: the second Scene from 1 s on.
    await strip(page, 1).click()
    await seek(page, 5)
    await page.keyboard.press('Alt+BracketLeft')
    await hears(page, [[0, 0, 4], [4, 1, 3], [7, 0, 4]])
    // Split it, and take the first half out.
    await seek(page, 5.5)
    await page.keyboard.press('ControlOrMeta+b')
    await expect(page.locator('#strips > div')).toHaveCount(4)
    await hears(page, [[0, 0, 4], [4, 1, 1.5], [5.5, 2.5, 1.5], [7, 0, 4]])
    await strip(page, 1).click()
    await page.keyboard.press('Delete')
    await expect(page.locator('#strips > div')).toHaveCount(3)
    await hears(page, [[0, 0, 4], [4, 2.5, 1.5], [5.5, 0, 4]])
    // Duplicate: heard twice.
    await strip(page, 1).click()
    await page.keyboard.press('ControlOrMeta+d')
    await hears(page, [[0, 0, 4], [4, 2.5, 1.5], [5.5, 2.5, 1.5], [7, 0, 4]])
    for (let i = 0; i < 4; i++) await undo(page)
    await expect.poll(() => read(dir)).toEqual(first)
    await hears(page, whole)

    // Slip, slide and roll, on a Scene that has something left on both sides.
    const cut = ['a.html', 'b.html', 'c.html'].map((file) => ({ file, from: 1, to: 3 }))
    writeFileSync(join(dir, 'project.json'), JSON.stringify({ ...first, scenes: cut }))
    await expect(page.locator('#total')).toHaveText(`/ ${(6 - FRAME).toFixed(2)}s`)
    await hears(page, [[0, 1, 2], [2, 1, 2], [4, 1, 2]])
    await strip(page, 1).click()
    for (let i = 0; i < 15; i++) await page.keyboard.press('[')
    await hears(page, [[0, 1, 2], [2, 1.5, 2], [4, 1, 2]])
    await page.keyboard.press('Shift+Alt+Period') // ten Frames later
    await hears(page, [[0, 1, 2.33], [2.33, 1.5, 2], [4.33, 1.33, 1.67]])
    await page.keyboard.press('Shift+BracketRight') // the cut after it
    await page.keyboard.press('Shift+Alt+Comma')
    await hears(page, [[0, 1, 2.33], [2.33, 1.5, 1.67], [4, 1, 2]])
    writeFileSync(join(dir, 'project.json'), JSON.stringify(first))
    await hears(page, whole)

    // A hold is silent, and the voice goes on after it.
    await seek(page, 2)
    await page.keyboard.press('h')
    await expect(page.locator('#strips > div')).toHaveCount(5)
    await expect.poll(() => read(dir).scenes.length).toBe(5) // on the disk too: before that, scenes[1] is a file name
    const hold = (read(dir).scenes[1] as { length: number }).length
    await hears(page, [[0, 0, 2], [2 + hold, 2, 2], [4 + hold, 0, 4], [8 + hold, 0, 4]])
    await undo(page)
    // Off: gone from the film with its voice.
    await strip(page, 0).click()
    await page.keyboard.press('v')
    await hears(page, [[0, 0, 4], [4, 0, 4]])
    await undo(page)
    await hears(page, whole)

    // Another place in the film.
    const over = async (i: number) => Math.abs((await boxOf(page.locator('#lanes .lane').first())).x - (await boxOf(strip(page, i))).x)
    await expect.poll(() => over(0)).toBeLessThan(4)
    await strip(page, 0).click()
    await pick(page, 'Scene', 'Move Scene later')
    await expect.poll(() => read(dir).scenes).toEqual(['b.html', 'a.html', 'c.html'])
    await expect.poll(() => over(1)).toBeLessThan(4)
    await hears(page, whole)
    await undo(page)
    await expect.poll(() => read(dir)).toEqual(first)

    // At another speed the voice goes along, as a copy KapeCut makes (ADR 0031).
    await strip(page, 0).click()
    await page.keyboard.press('Shift+F')
    await page.locator('#speed-pop input').fill('2')
    await page.keyboard.press('Enter')
    await expect.poll(() => read(dir).audio!.map((a: object) => 'paced' in a)).toEqual([true, false, false])
    await undo(page)
    await expect.poll(() => read(dir)).toEqual(first)

    // The voice by itself: it does not move, its volume and its removal are the user's.
    const lane = page.locator('#lanes .lane').first()
    await lane.click({ position: { x: 30, y: 8 } })
    await page.keyboard.press('ArrowRight')
    await expect(status(page)).toContainText('goes with its picture')
    const b = await boxOf(lane)
    await page.mouse.move(b.x + 40, b.y + 8)
    await page.mouse.down()
    await page.mouse.move(b.x + 140, b.y + 8, { steps: 5 })
    await page.mouse.up()
    expect(read(dir)).toEqual(first) // unchanged
    await lane.click({ position: { x: 30, y: 8 } })
    await page.keyboard.press('Delete')
    await expect.poll(() => read(dir).audio).toHaveLength(2)
    await hears(page, [[4, 0, 4], [8, 0, 4]])
    await undo(page)
    await expect.poll(() => read(dir)).toEqual(first)
  }))

test('voices that do not meet share one Timeline row, one that does and music have their own; the switches of a row are for all in it', () =>
  film(async (page, dir) => {
    ffmpeg('-f', 'lavfi', '-i', 'sine=d=3', join(dir, 'music.wav'))
    const first = read(dir)
    const audio = [first.audio![0], { file: 'music.wav', start: 0, volume: 1 }, ...first.audio!.slice(1), { ...first.audio![0], start: 1 }]
    writeFileSync(join(dir, 'project.json'), JSON.stringify({ ...first, audio }))
    const lanes = page.locator('#lanes > div')
    await expect(lanes).toHaveCount(5)
    await expect(page.locator('#lanes .lane > svg')).toHaveCount(5)
    const tops = () => lanes.evaluateAll((rows) => rows.map((r) => Math.round(r.getBoundingClientRect().top)))
    const [a, music, b, c, again] = await tops()
    expect([b, c]).toEqual([a, a])
    expect(new Set([a, music, again]).size).toBe(3)
    // One ground for a row: a second one would lie over the first voice as if it were muted.
    expect(await lanes.evaluateAll((rows) => rows.map((r) => getComputedStyle(r).backgroundColor === 'rgba(0, 0, 0, 0)'))).toEqual([false, false, true, true, false])
    // The rows share the room there is: none is off the panel while all fit at their smallest.
    const [track, last] = [await boxOf(page.locator('.tl-scroll')), await boxOf(lanes.nth(4))]
    expect(last.height).toBeGreaterThanOrEqual(34)
    expect(last.height).toBeLessThanOrEqual(110)
    expect(last.height > 40 && last.y + last.height > track.y + track.height).toBe(false)
    const press = (key: string, row = 0) => page.locator(`#tl-labels [data-sound="${[0, 1, 4][row]}"] [data-key="${key}"]`)
    await expect(page.locator('#tl-labels [data-sound]')).toHaveCount(3)
    await expect(press('muted')).toHaveAttribute('aria-label', 'Mute the 3 voices in this row')

    // All in the row, then none.
    const muted = () => read(dir).audio!.map((s) => !!(s as { muted?: boolean }).muted)
    await press('muted').click()
    await expect.poll(muted).toEqual([true, false, true, true, false])
    await expect(press('muted')).toHaveAttribute('aria-pressed', 'true')
    await expect(press('muted', 1)).toHaveAttribute('aria-pressed', 'false')
    await undo(page)
    await expect.poll(muted).toEqual([false, false, false, false, false])

    // One of them: a click on its block reaches it, wherever it is in the row.
    await lanes.nth(3).locator('.lane').click({ position: { x: 30, y: 8 } })
    await expect(lanes.nth(3).locator('.lane')).toHaveAttribute('aria-pressed', 'true')
    await expect(lanes.nth(0).locator('.lane')).toHaveAttribute('aria-pressed', 'false')
    await pick(page, 'Sound', 'Mute selected sounds')
    await expect.poll(muted).toEqual([false, false, false, true, false])
    await expect(press('muted')).toHaveAttribute('aria-pressed', 'mixed')
    await press('muted').click() // some are: now all
    await expect.poll(muted).toEqual([true, false, true, true, false])
    await press('muted').click()
    await expect.poll(muted).toEqual([false, false, false, false, false])
    await press('solo').click()
    await expect(press('solo')).toHaveAttribute('aria-pressed', 'true')
    await hears(page, [[0, 0, 4], [4, 0, 4], [8, 0, 4]])
  }))

test('a Part that shows a clip with its voice stays at its time and says why; with the voice picked, a split cuts the Scene', async () => {
  const dir = project({ scenes: ['me.html'], audio: [{ file: 'me.voice.flac', scene: 'me.html', part: 'me', start: 1, volume: 1 } as Sound] }, {
    'me.html': `<canvas id="c" width="192" height="108"></canvas><script src="kc-parts.js"></script><script>
      window.TOTAL = 4
      window.renderAt = kcParts([{ id: 'me', lane: 'layout', label: 'me', from: 1, to: 3 }, { id: 'words', lane: 'type', label: 'words', from: 1, to: 2 }], () => {})</script>`,
  })
  cpSync('skills/kapecut/kc-parts.js', join(dir, 'kc-parts.js'))
  ffmpeg('-i', at('flat.mp4'), '-vn', '-t', '2', join(dir, 'me.voice.flac'))
  const { app, page } = await launch({ project: dir })
  try {
    await expect(page.locator('#lanes .lane > svg')).toHaveCount(1)
    const part = (label: string) => page.locator('#part-lanes button', { hasText: label }).first()
    const pull = async (label: string) => {
      const b = await boxOf(part(label))
      await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2)
      await page.mouse.down()
      await page.mouse.move(b.x + b.width / 2 + 80, b.y + b.height / 2, { steps: 5 })
      await page.mouse.up()
    }
    await pull('me')
    await expect(status(page)).toContainText('"me" shows a clip with its voice, so it stays at its time')
    expect(readdirSync(dir)).not.toContain('edits.json')
    await pull('words')
    await expect.poll(() => readdirSync(dir)).toContain('edits.json') // any other Part moves

    await page.locator('#lanes .lane').click({ position: { x: 30, y: 8 } })
    await seek(page, 2)
    await page.keyboard.press('ControlOrMeta+b')
    await expect.poll(() => read(dir).scenes).toEqual([{ file: 'me.html', to: 2 }, { file: 'me.html', from: 2 }])
    expect(read(dir).audio).toHaveLength(1)
    await hears(page, [[1, 0, 1], [2, 1, 1]])
  } finally {
    await app.close()
    rmSync(dir, { recursive: true, force: true, maxRetries: 10 })
  }
})

const soundOf = (file: string) => {
  const pcm = ffmpeg('-i', file, '-map', '0:a:0', '-ac', '1', '-ar', '48000', '-f', 's16le', '-')
  const clicks: number[] = []
  for (let i = 0, last = -Infinity; i < pcm.length / 2; i++) {
    if (Math.abs(pcm.readInt16LE(2 * i)) < 6000) continue
    if (i - last > 4800) clicks.push(i / 48000)
    last = i
  }
  return clicks
}
const flashesOf = (file: string) => {
  const grey = ffmpeg('-i', file, '-map', '0:v:0', '-vf', 'scale=1:1:flags=area,format=gray', '-f', 'rawvideo', '-')
  return [...grey].flatMap((v, n) => (v > 128 && !(grey[n - 1] > 128) ? [n * FRAME] : []))
}

test('in the exported file every flash has its click within a Frame, after cuts, a hold and another order', async () => {
  const out = join(mkdtempSync(join(tmpdir(), 'kapecut-footage-out-')), 'out.mp4')
  await film(async (page, dir) => {
    const scenes = [{ file: 'c.html', from: 0.2, to: 2.7 }, 'a.html', { file: 'b.html', to: 1.1 }, { file: 'b.html', hold: 1.1, length: 0.7 }, { file: 'b.html', from: 1.1 }, { file: 'c.html', from: 2.7 }]
    writeFileSync(join(dir, 'project.json'), JSON.stringify({ ...read(dir), scenes }))
    await expect(page.locator('#strips > div')).toHaveCount(6)
    await expect(page.locator('#total')).toHaveText(`/ ${(12.5 - FRAME).toFixed(2)}s`)
    await expect(page.locator('#export')).toBeEnabled()
    await page.locator('#export').click()
    await expect(page.locator('#export-status')).toHaveText(/^Exported /, { timeout: 60_000 })
  }, answerSave(out))
  const [flashes, clicks] = [flashesOf(out), soundOf(out)]
  console.log('Export, click after flash in ms:', clicks.map((c, i) => Math.round((c - flashes[i]) * 1000)).join(' '))
  expect(flashes).toHaveLength(3 + 4 + 1 + 3 + 1)
  expect(clicks).toHaveLength(flashes.length)
  flashes.forEach((t, i) => expect(Math.abs(clicks[i] - t), `flash at ${t}: ${clicks[i]}`).toBeLessThanOrEqual(FRAME))
  rmSync(join(out, '..'), { recursive: true, force: true })
})

test('in playback every flash has its click within a Frame', () =>
  film(async (page) => {
    await seek(page, 0)
    // The click of a voice leaves the speaker when the context's clock is at its start plus its place in the file.
    const { flashes, clicks } = await page.evaluate(async () => {
      const starts: { ctx: AudioContext; when: number; from: number; length: number; file: AudioBuffer }[] = []
      const start = AudioBufferSourceNode.prototype.start
      AudioBufferSourceNode.prototype.start = function (when = 0, from = 0, length = 0) {
        starts.push({ ctx: this.context as AudioContext, when, from, length, file: this.buffer! })
        return start.call(this, when, from, length)
      }
      const flashes: number[] = []
      let white = false
      document.getElementById('play')!.click()
      const begun = performance.now()
      while (performance.now() - begun < 12_500) {
        await new Promise(requestAnimationFrame)
        const c = document.querySelector<HTMLIFrameElement>('iframe.current')?.contentDocument?.querySelector('canvas')
        const now = !!c && c.getContext('2d')!.getImageData(c.width / 2, c.height / 2, 1, 1).data[0] > 128
        if (now && !white) flashes.push(performance.now())
        white = now
      }
      const { contextTime, performanceTime } = starts[0].ctx.getOutputTimestamp()
      const clicks = starts.flatMap(({ when, from, length, file }) => {
        const [data, found] = [file.getChannelData(0), [] as number[]]
        for (let i = 0, last = -Infinity; i < data.length; i++) {
          if (Math.abs(data[i]) < 0.2) continue
          if (i - last > file.sampleRate / 10) found.push(i / file.sampleRate)
          last = i
        }
        return found.filter((t) => t >= from && t < from + length).map((t) => performanceTime! + (when + t - from - contextTime!) * 1000)
      })
      return { flashes, clicks: clicks.sort((a, b) => a - b) }
    })
    const off = clicks.map((c) => flashes.reduce((best, f) => (Math.abs(f - c) < Math.abs(best) ? f - c : best), Infinity))
    console.log('Playback, flash after click in ms:', off.map(Math.round).join(' '))
    expect(clicks).toHaveLength(12)
    // A computer busy with something else may show one picture late; the clocks themselves must agree. GitHub's Macs miss whole pictures in one run of
    // three, whatever the code (45 runs of three commits, 2026-12-30): there the usual flash has to be with its click.
    const late = off.map(Math.abs).sort((a, b) => a - b)
    if (process.env.CI && process.platform === 'darwin') expect(late[6]).toBeLessThanOrEqual(2000 * FRAME)
    else expect(late[10]).toBeLessThanOrEqual(1000 * FRAME)
  }))
