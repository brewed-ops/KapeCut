import { expect, test, type Page } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { boxOf } from './box'
import { answerSave, launch } from './launch'
import { item, open, pick } from './menu'
import { wav } from './wav'

// The volume of a sound over time, and mute, solo and lock of its Lane (#100). Two Scenes of 5 s; tone.wav is 6 s long.
type Sound = { file: string; start: number; volume: number; from?: number; to?: number; fadeIn?: number; points?: { time: number; volume: number }[]; muted?: true; locked?: true }
const PLAIN: Sound = { file: 'tone.wav', start: 1, volume: 1 }
const OTHER: Sound = { file: 'other.wav', start: 2, volume: 1 }
function project(audio: Sound[], total = 5) {
  const dir = mkdtempSync(join(tmpdir(), 'kapecut-volume-'))
  for (const s of ['a.html', 'b.html']) writeFileSync(join(dir, s), `<canvas id="c"></canvas><script>
    const k = Number(new URLSearchParams(location.search).get('scale') ?? 1)
    Object.assign(document.getElementById('c'), { width: 192 * k, height: 108 * k })
    window.TOTAL = ${total}; window.renderAt = () => {}</script>`)
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ name: 'Volume', size: { w: 192, h: 108 }, fps: 30, scenes: ['a.html', 'b.html'], audio }))
  writeFileSync(join(dir, 'tone.wav'), wav(6))
  writeFileSync(join(dir, 'other.wav'), wav(3))
  return dir
}
const sounds = (dir: string): Sound[] => JSON.parse(readFileSync(join(dir, 'project.json'), 'utf8')).audio
const lane = (page: Page, i = 0) => page.locator('#lanes .lane').nth(i)
const points = (page: Page, i = 0) => lane(page, i).locator('.point')
const button = (page: Page, word: string, file = 'tone.wav') => page.getByRole('button', { name: `${word} ${file}`, exact: true })
const status = (page: Page) => page.locator('#files-status')
const seek = (page: Page, t: number) => page.locator('#scrub').evaluate((el: HTMLInputElement, t) => ((el.value = String(t)), el.dispatchEvent(new Event('input'))), t)
const undo = (page: Page) => page.keyboard.press('ControlOrMeta+z')
async function withFilm(audio: Sound[], run: (page: Page, dir: string) => Promise<void>) {
  const dir = project(audio)
  const { app, page } = await launch({ project: dir })
  try {
    await page.setViewportSize({ width: 1440, height: 900 })
    await expect(page.locator('#lanes .lane > svg')).toHaveCount(audio.length)
    await expect.poll(() => page.locator('#tl-scroll').evaluate((el) => el.clientWidth < 1000 ? 99 : Math.abs(document.getElementById('tl-track')!.getBoundingClientRect().width - (el.clientWidth - 28)))).toBeLessThan(1)
    await run(page, dir)
  } finally {
    await app.close()
    rmSync(dir, { recursive: true, force: true, maxRetries: 10 })
  }
}
/** Where the volume line is at a time of the film and a volume, on screen. */
async function spot(page: Page, time: number, volume: number, i = 0) {
  const [track, wave] = [await boxOf(page.locator('#tl-track')), await boxOf(lane(page, i).locator('.volume'))]
  return { x: track.x + (time * track.width) / 10, y: wave.y + (1 - volume) * wave.height, high: wave.height }
}
async function drag(page: Page, from: { x: number; y: number }, dx: number, dy: number, then: () => Promise<unknown> = async () => {}) {
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(from.x + dx, from.y + dy, { steps: 6 })
  await then()
  await page.mouse.up()
}

test('the line sets the volume; points go on it, move and leave it, each one step', () =>
  withFilm([PLAIN], async (page, dir) => {
    const at = await spot(page, 3, 1)
    await drag(page, at, 0, at.high / 2, () => expect(lane(page).locator('.level')).toHaveText(/^\d\d%$/))
    await expect.poll(() => sounds(dir)[0].volume).toBeCloseTo(0.5, 1)
    expect(sounds(dir)[0]).toEqual({ ...PLAIN, volume: sounds(dir)[0].volume })
    await expect(lane(page)).toHaveAttribute('aria-valuetext', /volume \d\d%, selected/)
    await undo(page)
    await expect.poll(() => sounds(dir)).toEqual([PLAIN])
    await expect(lane(page)).toHaveAttribute('aria-valuetext', '1.00s, selected')

    // Two points, at 2 and 4 s of the film: 1 and 3 s of the file. The second goes down, so the sound falls between them.
    for (const [n, t] of [2, 4].entries()) {
      const p = await spot(page, t, 1)
      await page.mouse.dblclick(p.x, p.y)
      await expect(points(page)).toHaveCount(n + 1)
    }
    await expect.poll(() => sounds(dir)[0].points).toEqual([{ time: 1, volume: 1 }, { time: 3, volume: 1 }])
    const b = await boxOf(points(page).nth(1))
    const middle = { x: b.x + b.width / 2, y: b.y + b.height / 2 }
    await drag(page, middle, 0, at.high * 0.7, () => expect(lane(page).locator('.level')).toHaveText(/^\d\d% at 4\.00s$/))
    await expect.poll(() => sounds(dir)[0].points![1].volume).toBeCloseTo(0.3, 1)
    expect(sounds(dir)[0].points![1].time).toBe(3) // straight down: its time stays
    // Escape leaves it as it was.
    await drag(page, await spot(page, 4, sounds(dir)[0].points![1].volume), 60, 0, () => page.keyboard.press('Escape'))
    expect(sounds(dir)[0].points![1].time).toBe(3) // unchanged
    // A point that was clicked has the keys.
    await points(page).nth(1).click()
    await page.keyboard.press('Delete')
    await expect.poll(() => sounds(dir)[0].points).toEqual([{ time: 1, volume: 1 }])
    await points(page).dblclick()
    await expect.poll(() => sounds(dir)).toEqual([PLAIN])
    for (const want of [1, 2, 2, 1]) {
      await undo(page)
      await expect(points(page)).toHaveCount(want)
    }
    await undo(page)
    await expect.poll(() => sounds(dir)).toEqual([PLAIN])
  }))

test('a held arrow key on a volume point is one step, however many times it repeats', () =>
  withFilm([{ ...PLAIN, points: [{ time: 1, volume: 1 }, { time: 3, volume: 1 }] } as Sound], async (page, dir) => {
    await lane(page).click({ position: { x: 60, y: 6 } })
    await points(page).nth(1).click()
    for (let i = 0; i < 6; i++) await page.keyboard.down('ArrowDown') // the second and later ones are repeats
    await page.keyboard.up('ArrowDown')
    await expect.poll(() => sounds(dir)[0].points![1]).toEqual({ time: 3, volume: 0.7 })
    await undo(page)
    await expect.poll(() => sounds(dir)[0].points![1]).toEqual({ time: 3, volume: 1 })
  }))

test('a press on the line that goes sideways moves the sound, and every handle can still be taken', () =>
  withFilm([{ ...PLAIN, from: 1, to: 5, volume: 0.45 }], async (page, dir) => {
    const width = (await boxOf(page.locator('#tl-track'))).width / 10
    await drag(page, await spot(page, 2, 0.45), width, 0)
    await expect.poll(() => sounds(dir)[0].start).toBeCloseTo(2, 1)
    expect(sounds(dir)[0].volume).toBe(0.45)
    await undo(page)
    await expect.poll(() => sounds(dir)[0].start).toBe(1)
    await lane(page).hover({ position: { x: 40, y: 6 } })
    // The line lies under the slip grip here, and would at full volume lie over the fade dots.
    for (const grip of ['.trim.start', '.trim.end', '.fade-grip.start', '.fade-grip.end', '.slip'])
      expect(await lane(page).locator(grip).evaluate((el) => {
        const b = el.getBoundingClientRect()
        return document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2) === el
      }), grip).toBe(true)
  }))

test('the points stay with their moment of the sound: trimmed, slipped and split', () =>
  withFilm([{ ...PLAIN, points: [{ time: 1, volume: 1 }, { time: 4, volume: 0.2 }] }], async (page, dir) => {
    const kept = sounds(dir)[0].points
    const x = async (n: number, i = 0) => (await boxOf(points(page, i).nth(n))).x
    const was = await x(1)
    await lane(page).click({ position: { x: 60, y: 6 } })
    await seek(page, 3)
    await page.keyboard.press('Alt+BracketLeft')
    await expect(points(page)).toHaveCount(1) // the first is outside the piece now
    expect(Math.abs((await x(0)) - was)).toBeLessThan(1)
    await expect.poll(() => sounds(dir)[0]).toEqual({ ...PLAIN, start: 3, from: 2, points: kept })
    await page.keyboard.press('BracketRight') // a Frame later is heard later
    await expect.poll(async () => (await x(0)) - was).toBeGreaterThan(2)
    await undo(page)
    await undo(page)
    await expect(points(page)).toHaveCount(2)
    await seek(page, 3.5)
    await page.keyboard.press('ControlOrMeta+b')
    await expect(page.locator('#lanes .lane')).toHaveCount(2)
    await expect.poll(() => sounds(dir).map((a) => a.points)).toEqual([kept, kept])
    expect(Math.abs((await x(0, 1)) - was)).toBeLessThan(1)
  }))

test('by key: louder, quieter, and a point at the playhead that then has them; a held key is one step', () =>
  withFilm([PLAIN], async (page, dir) => {
    await lane(page).click({ position: { x: 60, y: 6 } })
    await page.keyboard.press('Alt+ArrowUp')
    await expect(status(page)).toHaveText('This sound is at its loudest')
    await page.keyboard.down('Alt')
    for (let i = 0; i < 3; i++) await page.keyboard.down('ArrowDown')
    await page.keyboard.up('ArrowDown')
    await page.keyboard.up('Alt')
    await expect.poll(() => sounds(dir)[0].volume).toBe(0.85)
    await expect(status(page)).toHaveText('Volume 85%')
    await undo(page)
    await expect.poll(() => sounds(dir)).toEqual([PLAIN])
    await seek(page, 2)
    await pick(page, 'Sound', 'Remove volume point at the playhead')
    await expect(status(page)).toHaveText('Put the playhead on a volume point of the sound you picked, then try again')
    await pick(page, 'Sound', 'Add volume point at the playhead')
    await seek(page, 4)
    await pick(page, 'Sound', 'Add volume point at the playhead')
    await page.keyboard.press('Alt+ArrowDown')
    await expect(status(page)).toHaveText('Volume at this point 95%')
    await expect.poll(() => sounds(dir)[0].points).toEqual([{ time: 1, volume: 1 }, { time: 3, volume: 0.95 }])
    await pick(page, 'Sound', 'Remove volume point at the playhead')
    await expect.poll(() => sounds(dir)[0].points).toEqual([{ time: 1, volume: 1 }])
  }))

test('a locked sound stays as it is, whatever is asked of it, and an undo of older edits still works', () =>
  withFilm([PLAIN, OTHER], async (page, dir) => {
    const [px, locked] = [(await boxOf(page.locator('#tl-track'))).width / 10, { ...PLAIN, locked: true as const }]
    await lane(page).click({ position: { x: 60, y: 6 } })
    await page.keyboard.press('.')
    await expect.poll(() => sounds(dir)[0].start).toBeCloseTo(1 + 1 / 30, 5)
    await button(page, 'Lock').click()
    await expect(button(page, 'Lock')).toHaveAttribute('aria-pressed', 'true')
    await expect(button(page, 'Lock')).toBeFocused()
    await undo(page) // the lock
    await undo(page) // the nudge
    await expect.poll(() => sounds(dir)).toEqual([PLAIN, OTHER])
    await button(page, 'Lock').click()
    await expect.poll(() => sounds(dir)).toEqual([locked, OTHER])
    const before = readFileSync(join(dir, 'project.json'), 'utf8')

    await expect(lane(page).locator('.grip')).toHaveCount(0)
    await expect(page.locator('#lanes .remove').first()).toBeHidden()
    const box = await boxOf(lane(page))
    await drag(page, { x: box.x + 100, y: box.y + 6 }, px, 0)
    const line = await spot(page, 3, 1)
    await drag(page, line, 0, line.high / 2)
    await page.mouse.dblclick(line.x, line.y)
    await seek(page, 3)
    for (const key of ['.', 'Shift+Comma', 'ControlOrMeta+b', 'Alt+BracketLeft', 'Alt+BracketRight', 'BracketLeft', 'Alt+ArrowDown', 'Delete', 'ControlOrMeta+x']) {
      await pick(page, 'Edit', 'Select nothing')
      await lane(page).click({ position: { x: 60, y: 6 } })
      await status(page).evaluate((el) => (el.textContent = ''))
      await page.keyboard.press(key)
      await expect(status(page), key).toHaveText('This sound is locked. Click L beside its Lane to unlock it, then try again')
    }
    for (const row of ['Fade in up to the playhead', 'Fade out from the playhead', 'Add volume point at the playhead']) {
      await status(page).evaluate((el) => (el.textContent = ''))
      await pick(page, 'Sound', row)
      await expect(status(page), row).toHaveText(/^This sound is locked/)
    }
    await lane(page).press('ArrowRight')
    expect(readFileSync(join(dir, 'project.json'), 'utf8')).toBe(before) // unchanged

    // With others picked too, those change and it stays.
    await page.keyboard.press('ControlOrMeta+a')
    const other = await boxOf(lane(page, 1))
    await drag(page, { x: other.x + 100, y: other.y + 6 }, px, 0)
    await expect.poll(() => sounds(dir)[1].start).toBeCloseTo(3, 1)
    expect(sounds(dir)[0]).toEqual(locked)
    await expect(status(page)).toHaveText('The locked sound stayed as it was')
    expect((await boxOf(lane(page))).x).toBeCloseTo(box.x, 0)
    await pick(page, 'Edit', 'Select nothing')
    await lane(page).click({ position: { x: 60, y: 6 } })
    await lane(page, 1).click({ position: { x: 60, y: 6 }, modifiers: ['Shift'] })
    await page.keyboard.press('Delete')
    await expect.poll(() => sounds(dir)).toEqual([locked])
    await button(page, 'Lock').click()
    await expect.poll(() => sounds(dir)).toEqual([PLAIN])
  }))

test('mute is kept in the Project, one step; solo is not, says so on its Lane, and follows its sound', () =>
  withFilm([PLAIN, OTHER], async (page, dir) => {
    await button(page, 'Mute').click()
    await expect.poll(() => sounds(dir)).toEqual([{ ...PLAIN, muted: true }, OTHER])
    await expect(button(page, 'Mute')).toHaveAttribute('aria-pressed', 'true')
    await undo(page)
    await expect.poll(() => sounds(dir)).toEqual([PLAIN, OTHER])
    const before = readFileSync(join(dir, 'project.json'), 'utf8')
    const says = page.locator('#lanes .solo-says')
    await button(page, 'Solo', 'other.wav').click()
    await expect(says.nth(1)).toBeVisible()
    await expect(says.nth(1)).toHaveText('Solo: the Export stays the same')
    await expect(says.first()).toBeHidden()
    await expect(status(page)).toHaveText('Solo is for listening only. The Export stays the same')
    await expect(page.locator('#lanes > .unheard')).toHaveCount(1)
    expect(readFileSync(join(dir, 'project.json'), 'utf8')).toBe(before)
    // The sound before it goes, and it is split: it is still the one heard.
    await page.locator('#lanes .remove').first().click()
    await expect(button(page, 'Solo', 'other.wav')).toHaveAttribute('aria-pressed', 'true')
    await lane(page).click({ position: { x: 60, y: 6 } })
    await seek(page, 3)
    await page.keyboard.press('ControlOrMeta+b')
    await expect(page.locator('#lanes .lane')).toHaveCount(2)
    await expect(page.locator('[data-key="solo"][aria-pressed="true"]')).toHaveCount(2)
    await open(page, 'Sound')
    await expect(item(page, 'Solo selected sounds (listening only)')).toHaveAttribute('aria-checked', 'true')
  }))

test('Tab reaches the switches of a Lane under the fold and brings that Lane into view, its name still beside it', () =>
  withFilm(Array.from({ length: 10 }, (_, i) => ({ ...PLAIN, start: i / 10 })), async (page) => {
    await page.locator('[data-sound="0"] button').first().focus()
    for (let i = 0; i < 29; i++) await page.keyboard.press('Tab')
    await expect(page.locator('[data-sound="9"] [data-key="locked"]')).toBeFocused()
    await expect.poll(async () => {
      const [row, name, view] = [await boxOf(page.locator('#lanes > div').nth(9)), await boxOf(page.locator('#tl-labels [data-sound="9"]')), await boxOf(page.locator('#tl-scroll'))]
      return Math.abs(row.y - name.y) < 1 && row.y + row.height <= view.y + view.height + 1
    }).toBe(true)
    expect(await page.locator('#tl-body').evaluate((el) => el.scrollTop)).toBe(0)
  }))

test('what plays is what is exported, points, fades and mute alike, and a solo that is on is not in it', async () => {
  const dir = project([
    { ...PLAIN, start: 0.2, from: 0.5, fadeIn: 0.8, points: [{ time: 0.6, volume: 0.9 }, { time: 1.2, volume: 0.2 }, { time: 1.6, volume: 0.2 }, { time: 2.2, volume: 0.7 }] },
    { ...OTHER, start: 0.4, volume: 0.2 },
    { ...PLAIN, start: 0, muted: true },
  ], 1.5)
  const out = join(mkdtempSync(join(tmpdir(), 'kapecut-out-')), 'film.mp4')
  const { app, page } = await launch({ project: dir, onLaunch: answerSave(out) })
  try {
    await page.addInitScript(() => {
      const ctx = new OfflineAudioContext(2, 48000 * 3, 48000)
      Object.defineProperty(ctx, 'state', { value: 'running' })
      Object.assign(window, { heard: ctx, AudioContext: function () { return ctx } })
    })
    await page.reload()
    await expect(page.locator('#export')).toBeEnabled({ timeout: 15_000 })
    await expect(page.locator('#lanes .lane > svg')).toHaveCount(3)
    const played = Float32Array.from(await page.evaluate(async () => {
      document.getElementById('play')!.click()
      const buffer = await (window as unknown as { heard: OfflineAudioContext }).heard.startRendering()
      return [...buffer.getChannelData(0)]
    }))
    await button(page, 'Solo', 'other.wav').click()
    await expect(page.locator('#lanes .solo-says').nth(1)).toBeVisible()
    await page.locator('#export').click()
    await expect(page.locator('#export-status')).toHaveText(/^Export(ed| failed)/, { timeout: 40_000 })
    await expect(page.locator('#export-status')).toContainText('Exported')
    const pcm = execFileSync('ffmpeg', ['-v', 'error', '-i', out, '-af', 'pan=mono|c0=c0', '-f', 'f32le', '-ar', '48000', '-'], { maxBuffer: 1 << 26, timeout: 30_000 })
    const exported = new Float32Array(pcm.buffer.slice(pcm.byteOffset, pcm.byteOffset + pcm.length))
    const size = 960 // 20 ms
    const loud = (a: Float32Array, i: number) => Math.sqrt(a.subarray(i, i + size).reduce((n, x) => n + x * x, 0) / size)
    let [most, both, one, two] = [0, 0, 0, 0]
    for (let i = 0; i + size <= 48000 * 2.9; i += size) most = Math.max(most, Math.abs(loud(played, i) - loud(exported, i)))
    for (let i = 0; i < 48000 * 2.9; i++) (both += played[i] * exported[i], one += played[i] ** 2, two += exported[i] ** 2)
    expect(one).toBeGreaterThan(100)
    expect(most).toBeLessThan(0.01)
    expect(both / Math.sqrt(one * two)).toBeGreaterThan(0.99)
  } finally {
    await app.close()
    rmSync(dir, { recursive: true, force: true, maxRetries: 10 })
  }
})

test('Escape in the middle of a drag of the volume line leaves the volume as it was', () =>
  withFilm([PLAIN], async (page, dir) => {
    const from = await spot(page, 3, 1)
    await page.mouse.move(from.x, from.y)
    await page.mouse.down()
    await page.mouse.move(from.x, from.y + from.high / 2, { steps: 6 })
    await expect(lane(page).locator('.level')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(lane(page).locator('.level')).toHaveCount(0)
    await page.mouse.up()
    await page.waitForTimeout(300)
    expect(sounds(dir)).toEqual([PLAIN])
  }))
