import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { boxOf } from './box'
import { answerSave, launch } from './launch'
import { native, open, pick } from './menu'
import { wav } from './wav'

// J K L, the range and its Export (#93). Two Scenes of 2 s at 30 fps, so whole-video Frames 0 to 119 with a cut at 60. Each
// Frame has a colour of its own: red and green count it, blue is the Scene. tone.wav is on from 1.5 to 2 s.
const scene = (blue: number) => `<canvas id="c"></canvas><script>
  const k = Number(new URLSearchParams(location.search).get('scale') ?? 1)
  const c = document.getElementById('c')
  c.width = 2 * Math.round(160 * k); c.height = 2 * Math.round(120 * k)
  const g = c.getContext('2d')
  window.TOTAL = 2
  window.renderAt = (t) => { const f = Math.floor(t * 30 + 1e-6); g.fillStyle = 'rgb(' + (f % 8) * 32 + ',' + Math.floor(f / 8) * 32 + ',${blue})'; g.fillRect(0, 0, c.width, c.height) }
</script>`
const colourOf = (frame: number) => [(frame % 60) % 8 * 32, Math.floor((frame % 60) / 8) * 32, frame < 60 ? 0 : 160]
const json = (fps = 30) => JSON.stringify({ name: 'Piece', size: { w: 320, h: 240 }, fps, scenes: ['a.html', 'b.html'], audio: [{ file: 'tone.wav', start: 1.5 }], markers: [{ id: 'm1', time: 1, name: 'hit' }] })

async function withFilm(run: (page: Page, dir: string, app: ElectronApplication, out: string) => Promise<void>) {
  const [dir, away] = ['film', 'out'].map((n) => mkdtempSync(join(tmpdir(), `kapecut-range-${n}-`)))
  const out = join(away, 'out.mp4')
  writeFileSync(join(dir, 'a.html'), scene(0))
  writeFileSync(join(dir, 'b.html'), scene(160))
  writeFileSync(join(dir, 'tone.wav'), wav(0.5))
  writeFileSync(join(dir, 'project.json'), json())
  const { app, page } = await launch({ project: dir, onLaunch: answerSave(out) })
  try {
    await expect(page.locator('#lanes .lane > svg')).toHaveCount(1)
    await run(page, dir, app, out)
  } finally {
    await app.close()
    for (const d of [dir, away]) rmSync(d, { recursive: true, force: true, maxRetries: 10 })
  }
}
const seek = (page: Page, frame: number) => page.locator('#scrub').evaluate((el: HTMLInputElement, t) => ((el.value = String(t)), el.dispatchEvent(new Event('input'))), frame / 30)
const state = (page: Page) => page.locator('#play-state')
const edge = (page: Page, which: 'start' | 'end') => page.getByRole('slider', { name: `Range ${which}` })
/** The Frames of the range: its first, and the first after it. */
const range = async (page: Page, from: number, to: number) => {
  await expect(edge(page, 'start')).toHaveAttribute('aria-valuenow', String(from))
  await expect(edge(page, 'end')).toHaveAttribute('aria-valuenow', String(to))
}
/** Marks the range from Frame a to Frame b, both in it. */
const mark = async (page: Page, a: number, b: number) => {
  for (const [frame, key] of [[a, 'i'], [b, 'o']] as const) (await seek(page, frame), await page.keyboard.press(key))
}
const xOf = async (page: Page, frame: number) => {
  const track = await boxOf(page.locator('#tl-track'))
  return track.x + (track.width * frame) / 120
}
const loop = (page: Page) => page.getByRole('button', { name: 'Loop', exact: true })
/** From here Project time moves only by `pass`, and what the Audio is told is written down. */
const holdClock = (page: Page) =>
  page.evaluate(() => {
    let at = performance.now()
    performance.now = () => at
    const log: string[] = []
    const { start, stop } = AudioBufferSourceNode.prototype
    AudioBufferSourceNode.prototype.start = function (...a) { log.push('start'); return start.apply(this, a) }
    AudioBufferSourceNode.prototype.stop = function (...a) { log.push('stop'); return stop.apply(this, a) }
    Object.assign(window, { pass: (ms: number) => void (at += ms), audioLog: log })
  })
const pass = (page: Page, ms: number) => page.evaluate((ms) => (window as any).pass(ms), ms)
const heard = (page: Page) => page.evaluate(() => (window as any).audioLog as string[])

test('L plays forward and J backward, faster with each press to 8x, K stops; sound only at normal speed forward', async () => {
  await withFilm(async (page) => {
    await seek(page, 45)
    await holdClock(page)
    for (const says of ['Playing', 'Fast 2x', 'Fast 4x', 'Fast 8x', 'Fast 8x']) {
      await page.keyboard.press('l')
      await expect(state(page)).toHaveText(says)
    }
    expect(await heard(page)).toEqual(['start', 'stop'])
    await pass(page, 100)
    await expect(page.locator('#frame-no')).toHaveText('F 69') // 0.8 s on
    for (const says of ['Back 1x', 'Back 2x']) {
      await page.keyboard.press('j')
      await expect(state(page)).toHaveText(says)
    }
    await pass(page, 400)
    await expect(page.locator('#frame-no')).toHaveText('F 45')
    await page.keyboard.press('k')
    await expect(state(page)).toHaveText('Paused')
    await pass(page, 400)
    await expect(page.locator('#frame-no')).toHaveText('F 45')
    expect(await heard(page)).toEqual(['start', 'stop'])
    await page.keyboard.press('l')
    await expect.poll(() => heard(page)).toEqual(['start', 'stop', 'start'])
    await page.keyboard.press('Space') // still the one key for play and pause
    await expect(state(page)).toHaveText('Paused')
  })
})

test('a letter typed is a letter: J K L I O do nothing in a text field', async () => {
  await withFilm(async (page) => {
    await page.locator('#marker-lane button').dblclick()
    const field = page.getByRole('textbox', { name: 'Marker name' })
    await field.fill('')
    await field.pressSequentially('jkl io LX')
    await expect(field).toHaveValue('jkl io LX')
    await expect(state(page)).toHaveText('Paused')
    await expect(edge(page, 'start')).toBeHidden()
    await expect(loop(page)).toHaveAttribute('aria-pressed', 'false')
  })
})

test('I and O mark the range on the ruler, its edges and the whole of it drag and snap, and it clears; the film stays as it was', async () => {
  await withFilm(async (page, dir) => {
    const before = readFileSync(join(dir, 'project.json'), 'utf8')
    await expect(edge(page, 'start')).toBeHidden()
    await seek(page, 40)
    await page.keyboard.press('i')
    await range(page, 40, 120) // to the end of the film until there is an out point
    await seek(page, 79)
    await page.keyboard.press('o')
    await range(page, 40, 80)
    const [ruler, bar] = [await boxOf(page.locator('#ruler')), await boxOf(page.locator('#range'))]
    expect(Math.abs(bar.x - (await xOf(page, 40)))).toBeLessThan(1)
    expect(Math.abs(bar.x + bar.width - (await xOf(page, 80)))).toBeLessThan(1)
    expect(bar.y).toBeCloseTo(ruler.y, 0)

    const drag = async (from: { x: number; y: number }, x: number, name?: string) => {
      await page.mouse.move(from.x, from.y)
      await page.mouse.down()
      await page.mouse.move(x, from.y, { steps: 5 })
      if (name) await expect(page.locator('#snap-at')).toBeVisible()
      if (name) await expect(page.locator('#snap-at')).toHaveText(name)
      else await expect(page.locator('#snap-at')).toBeHidden()
      await page.mouse.up()
      await expect(page.locator('#snap-at')).toBeHidden()
    }
    const middle = async (which: 'start' | 'end') => {
      const b = await boxOf(edge(page, which))
      return { x: b.x + b.width / 2, y: b.y + b.height / 2 }
    }
    // An edge goes by what the pointer moved, so from 40 to 5 px off the marker at 30, and from 80 to near the cut at 60.
    const [start, end] = [await middle('start'), await middle('end')]
    await drag(start, start.x + (await xOf(page, 30)) - (await xOf(page, 40)) + 5, 'hit')
    await range(page, 30, 80)
    await drag(end, end.x + (await xOf(page, 60)) - (await xOf(page, 80)) - 5, 'Cut')
    await range(page, 30, 60)
    await expect(page.locator('#frame-no')).toHaveText('F 79') // a drag of the range is no seek
    await page.keyboard.down('Alt')
    const again = await middle('end')
    await drag(again, again.x + (await xOf(page, 71)) - (await xOf(page, 60)))
    await page.keyboard.up('Alt')
    await range(page, 30, 71)
    // The whole of it, by the bar at the top of the ruler: its end catches at the film's.
    await seek(page, 10) // or its start would catch on the playhead, just as near
    const grab = { x: (await xOf(page, 50)), y: ruler.y + 3 }
    await drag(grab, (await xOf(page, 99)) + 5, 'End of the film')
    await range(page, 79, 120)
    // Under the bar the ruler still seeks, and a click on the bar does too.
    await page.mouse.click((await xOf(page, 90)) + 2, ruler.y + 12)
    await expect(page.locator('#frame-no')).toHaveText('F 90')
    await page.mouse.click((await xOf(page, 100)) + 2, ruler.y + 3)
    await expect(page.locator('#frame-no')).toHaveText('F 100')
    await range(page, 79, 120)

    await edge(page, 'start').focus()
    await page.keyboard.press('ArrowRight')
    await range(page, 80, 120)
    await expect(page.locator('#frame-no')).toHaveText('F 100')
    await page.keyboard.press('Shift+X')
    await expect(edge(page, 'start')).toBeHidden()
    expect(readFileSync(join(dir, 'project.json'), 'utf8')).toBe(before)
  })
})

test('the range outlives the page\'s own reload for a new frame rate, at the same time', async () => {
  await withFilm(async (page, dir) => {
    await mark(page, 30, 59)
    await range(page, 30, 60)
    writeFileSync(join(dir, 'project.json'), json(60))
    await expect(page.locator('#spec')).toHaveText(/60 fps/, { timeout: 15_000 })
    await range(page, 60, 120)
  })
})

test('Loop plays the range again and again, its sound too, until it is turned off', async () => {
  await withFilm(async (page) => {
    await mark(page, 40, 69)
    await page.keyboard.press('Shift+L')
    await expect(loop(page)).toHaveAttribute('aria-pressed', 'true')
    await holdClock(page)
    await seek(page, 100)
    await page.keyboard.press('Space')
    await expect(page.locator('#frame-no')).toHaveText('F 40')
    for (const [ms, frame] of [[500, 55], [600, 43], [1000, 43], [1000, 43]]) {
      await pass(page, ms)
      await expect(page.locator('#frame-no')).toHaveText(`F ${frame}`)
      await expect(state(page)).toHaveText('Playing')
      if (ms === 1000) await expect.poll(async () => (await heard(page)).filter((l) => l === 'start').length).toBeGreaterThan(1)
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(r)))
    }
    await loop(page).click()
    await expect(loop(page)).toHaveAttribute('aria-pressed', 'false')
    await pass(page, 5000)
    await expect(page.locator('#frame-no')).toHaveText('F 119')
    await expect(state(page)).toHaveText('Paused')
  })
})

test('a Replay build plays the whole film, whatever the Loop', async () => {
  await withFilm(async (page) => {
    await mark(page, 40, 49)
    await page.keyboard.press('Shift+L')
    await page.keyboard.press('r')
    await expect(page.locator('#main')).toHaveAttribute('data-replay', 'empty')
    await expect(page.locator('#range')).toBeHidden()
    await expect(page.locator('#replay-stage .key')).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(page.locator('#main')).toHaveAttribute('data-replay', 'play', { timeout: 20_000 })
    await expect(page.locator('#main')).not.toHaveAttribute('data-replay', /.*/, { timeout: 15_000 }) // it came to its end
    await expect(page.locator('#frame-no')).toHaveText('F 119')
    await range(page, 40, 50)
  })
})

const ask = (page: Page) => page.getByRole('dialog', { name: 'Export' })
const exported = async (page: Page) => expect(page.locator('#export-status')).toHaveText(/^Exported /, { timeout: 60_000 })
const frames = (out: string) =>
  Number(execFileSync('ffprobe', ['-v', 'error', '-count_frames', '-select_streams', 'v:0', '-show_entries', 'stream=nb_read_frames', '-of', 'csv=p=0', out], { encoding: 'utf8' }).trim())
const pixel = (out: string, n: number) =>
  [...execFileSync('ffmpeg', ['-v', 'error', '-i', out, '-vf', `select=eq(n\\,${n}),crop=2:2:100:100`, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']).subarray(0, 3)]
const loudest = (out: string, from: number, to: number) => {
  const said = spawnSync('ffmpeg', ['-hide_banner', '-i', out, '-map', '0:a', '-af', `atrim=${from}:${to},volumedetect`, '-f', 'null', '-'], { encoding: 'utf8' }).stderr
  return Number(/max_volume: (\S+) dB/.exec(said)![1].replace('-inf', '-200'))
}
const isFrame = (out: string, n: number, frame: number) => {
  const [got, want] = [pixel(out, n), colourOf(frame)]
  expect(got.every((v, i) => Math.abs(v - want[i]) < 14), `Frame ${n} of the file is ${got}, Frame ${frame} of the film ${want}`).toBe(true)
}

test('Export asks for the range or the whole film; the range is exact to the Frame, sound too', async () => {
  await withFilm(async (page, _dir, _app, out) => {
    await page.locator('#resolution').selectOption('720p')
    await mark(page, 40, 69)
    await page.locator('#export').click()
    await expect(ask(page)).toBeVisible()
    await expect(ask(page)).toContainText('1.33s to 2.33s')
    await page.keyboard.press('Escape')
    await expect(ask(page)).toBeHidden()
    await expect(page.locator('#export')).toBeEnabled()
    expect(existsSync(out)).toBe(false)

    await page.locator('#export').click()
    await ask(page).getByRole('button', { name: 'Export the range' }).click()
    await exported(page)
    expect(frames(out)).toBe(30)
    for (const [n, frame] of [[0, 40], [19, 59], [20, 60], [29, 69]]) isFrame(out, n, frame)
    // The tone is on from 1.5 to 2 s of the film: 0.167 to 0.667 s of the range.
    expect(loudest(out, 0, 0.13)).toBeLessThan(-50)
    expect(loudest(out, 0.18, 0.65)).toBeGreaterThan(-10)
    expect(loudest(out, 0.71, 1)).toBeLessThan(-50)

    rmSync(out)
    await page.locator('#export').click()
    await ask(page).getByRole('button', { name: 'Whole film' }).click()
    await exported(page)
    await expect.poll(() => existsSync(out)).toBe(true)
    expect(frames(out)).toBe(120)
    isFrame(out, 40, 40)
  })
})

test('Export does not ask without a range', async () => {
  await withFilm(async (page, _dir, _app, out) => {
    await mark(page, 0, 119) // all of it is no choice
    await page.locator('#export').click()
    await exported(page)
    expect(frames(out)).toBe(120)
  })
})

test('all of it is in the Scene menu with its key, and what cannot be done is greyed', async () => {
  await withFilm(async (page, _dir, app) => {
    const menu = await open(page, 'Scene')
    for (const [name, key] of [['Play backward', 'J'], ['Stop', 'K'], ['Play forward', 'L'], ['Loop', 'Shift+L'], ['Start the range here', 'I'], ['End the range here', 'O'], ['Clear the range', 'Shift+X']])
      await expect(menu.locator('button', { hasText: new RegExp(`^${name}`) }).locator('kbd')).toHaveText(process.platform === 'darwin' ? key.replace('Shift+', '\u21e7') : key)
    await page.keyboard.press('Escape')
    const can = async (label: string) => (await native(app, 'Scene')).find((i) => i.label === label)?.enabled
    await expect.poll(() => can('Clear the range')).toBe(false)
    await seek(page, 30)
    await pick(page, 'Scene', 'Start the range here')
    await seek(page, 59)
    await pick(page, 'Scene', 'End the range here')
    await range(page, 30, 60)
    await expect.poll(() => can('Clear the range')).toBe(true)
    await pick(page, 'Scene', 'Clear the range')
    await expect(edge(page, 'start')).toBeHidden()
    await pick(page, 'Scene', 'Loop')
    await expect(loop(page)).toHaveAttribute('aria-pressed', 'true')
  })
})

test('a drag of the range says how long it is, and Escape puts it back', async () => {
  await withFilm(async (page) => {
    await mark(page, 30, 59)
    const b = await boxOf(edge(page, 'end'))
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2)
    await page.mouse.down()
    await page.mouse.move(b.x + b.width / 2 + (await xOf(page, 30)) - (await xOf(page, 0)), b.y + b.height / 2, { steps: 5 })
    await range(page, 30, 90)
    await expect(page.locator('#edge-at')).toBeVisible()
    await expect(page.locator('#edge-at')).toHaveText('2.00s  +1.00s')
    await page.keyboard.press('Escape')
    await expect(page.locator('#edge-at')).toBeHidden()
    await range(page, 30, 60)
    await page.mouse.up()
    await range(page, 30, 60)
  })
})

test('the system takes the finger off a drag of the range: it is as it was', async () => {
  await withFilm(async (page) => {
    await mark(page, 30, 59)
    const b = await boxOf(edge(page, 'end'))
    const [x, y] = [b.x + b.width / 2, b.y + b.height / 2]
    const by = (await xOf(page, 30)) - (await xOf(page, 0))
    const touch = await page.context().newCDPSession(page)
    const send = (type: 'touchStart' | 'touchMove' | 'touchCancel', at?: number) => touch.send('Input.dispatchTouchEvent', { type, touchPoints: at === undefined ? [] : [{ x: at, y }] })
    await send('touchStart', x)
    for (const part of [0.5, 1]) await send('touchMove', x + part * by)
    await range(page, 30, 90)
    await send('touchCancel')
    await range(page, 30, 60)
    await expect(page.locator('#edge-at')).toBeHidden()
  })
})
