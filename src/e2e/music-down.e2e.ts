import { expect, test, type Page } from '@playwright/test'
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { answered, answerSave, launch } from './launch'

// Music goes down under a voice (ADR 0043). The voices are bursts of a high tone and the music is a low one, so each can be measured alone in the exported file.
const [HIGH, LOW] = [3000, 300]
const [VOICE, REC, LINE, SONG] = ['footage/me.voice.flac', 'footage/my-voice.wav', 'voice/end-1.flac', 'footage/song.wav']
const ffmpeg = (...args: string[]) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args], { timeout: 60_000 })
/** A sound `seconds` long that is a tone in these stretches and silent elsewhere. */
const tone = (file: string, hz: number, seconds: number, on: [number, number][]) =>
  ffmpeg('-f', 'lavfi', '-i', `aevalsrc='0.4*sin(2*PI*${hz}*t)*(${on.map(([a, b]) => `between(t,${a},${b})`).join('+')})':d=${seconds}:s=48000`, '-sample_fmt', 's16', file)
/** How loud a tone is in a video, in dB, from one second to another. */
function level(file: string, hz: number, from: number, to: number) {
  const { stderr } = spawnSync('ffmpeg', ['-hide_banner', '-i', file, '-map', '0:a', '-af', `bandpass=f=${hz}:width_type=h:w=80,bandpass=f=${hz}:width_type=h:w=80,atrim=${from}:${to},volumedetect`, '-f', 'null', '-'], { encoding: 'utf8' })
  return Number(/mean_volume: (\S+) dB/.exec(stderr)![1])
}
const page_ = (total: number) => `<canvas id="c"></canvas><script>const k = Number(new URLSearchParams(location.search).get('scale')) || 1
  Object.assign(document.getElementById('c'), { width: 192 * k, height: 108 * k }); window.TOTAL = ${total}; window.renderAt = () => {}</script>`

type Sound = { file: string; start: number; volume: number; scene?: string; down?: number; points?: { time: number; volume: number }[] }
const AUDIO: Sound[] = [
  { file: VOICE, scene: 'talk.html', start: 0, volume: 1 },
  { file: REC, start: 9, volume: 1 },
  { file: LINE, scene: 'end.html', start: 1, volume: 1 },
  { file: SONG, start: 0, volume: 0.8 },
]
const root = mkdtempSync(join(tmpdir(), 'kapecut-music-e2e-'))
test.afterAll(() => rmSync(root, { recursive: true, force: true, maxRetries: 10 }))
/** Somebody speaks at 3 to 5 s in their clip, at 9.5 to 11 in a recording over the film, and at 17 to 18 in a Line. The film is 20 s. */
function film(name: string, audio = AUDIO) {
  const dir = join(root, name)
  for (const d of ['footage', 'voice', '.kapecut']) mkdirSync(join(dir, d), { recursive: true })
  writeFileSync(join(dir, 'talk.html'), page_(16))
  writeFileSync(join(dir, 'end.html'), page_(4))
  tone(join(dir, VOICE), HIGH, 16, [[3, 5]])
  tone(join(dir, REC), HIGH, 3, [[0.5, 2]])
  tone(join(dir, LINE), HIGH, 2, [[0, 1]])
  tone(join(dir, SONG), LOW, 30, [[0, 30]])
  writeFileSync(join(dir, '.kapecut/footage.json'), JSON.stringify({ version: 1, clips: [], files: [{ file: REC, kind: 'sound', name: 'my-voice.wav', seconds: 3, voice: true }, { file: SONG, kind: 'sound', name: 'song.wav', seconds: 30, voice: false }] }))
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ size: { w: 192, h: 108 }, fps: 30, scenes: ['talk.html', 'end.html'], audio }))
  return dir
}
const text = (dir: string) => readFileSync(join(dir, 'project.json'), 'utf8')
const song = (dir: string): Sound => JSON.parse(text(dir)).audio.find((a: Sound) => a.file.includes('song'))
/** When the music is all the way down, to a tenth of a second. */
const lows = (dir: string) => {
  const { points = [] } = song(dir)
  const least = Math.min(...points.map((p) => p.volume))
  return points.filter((p) => p.volume === least).map((p) => +p.time.toFixed(1))
}
const music = (page: Page) => page.locator('#lanes .lane[aria-label*="song"]').first()
const down = (page: Page) => page.locator('#controls').getByRole('button', { name: 'Down under a voice' })
const seek = (page: Page, t: number) => page.locator('#scrub').evaluate((el: HTMLInputElement, t) => ((el.value = String(t)), el.dispatchEvent(new Event('input'))), t)
const undo = (page: Page) => page.keyboard.press('ControlOrMeta+z')
async function exported(page: Page, out: string) {
  await page.locator('#export').click()
  await expect.poll(() => existsSync(out), { timeout: 60_000 }).toBe(true)
  await expect(page.locator('#export')).toBeEnabled({ timeout: 60_000 })
}
const SPOKEN = [[3, 5], [9.5, 11], [17, 18]] as const
const QUIET = [[0.5, 2], [7, 8.5], [13, 16]] as const

test('an old film sounds as before; with the switch the music is down under a clip, a recording and a Line, in the exported file too', async () => {
  const dir = film('old')
  const before = text(dir)
  const out = join(root, 'old.mp4')
  const { app, page } = await launch({ project: dir, onLaunch: answerSave(out) })
  try {
    await expect(page.locator('#lanes .lane > svg').first()).toBeVisible()
    await exported(page, out)
    const plain = level(out, LOW, 0.5, 2)
    for (const [a, b] of [...SPOKEN, ...QUIET]) expect(level(out, LOW, a, b)).toBeCloseTo(plain, 0)
    expect(text(dir)).toBe(before)

    await music(page).click({ position: { x: 60, y: 10 } })
    await expect(down(page)).toHaveAttribute('aria-pressed', 'false')
    await down(page).click()
    await expect.poll(() => lows(dir)).toEqual([2.8, 5.3, 9.3, 11.3, 16.8, 18.3])
    await expect(down(page)).toHaveAttribute('aria-pressed', 'true')
    await expect(music(page).locator('.point')).toHaveCount(12)
    const slider = page.locator('#controls .fx-slider', { hasText: 'How far down' }).locator('input')
    await expect(slider).toHaveAttribute('aria-valuetext', '75%')
    rmSync(out)
    await exported(page, out)
    for (const [a, b] of SPOKEN) {
      expect(level(out, LOW, a, b)).toBeCloseTo(plain - 12, 0)
      expect(level(out, HIGH, a + 0.1, b - 0.1)).toBeGreaterThan(plain - 12 + 6)
    }
    for (const [a, b] of QUIET) expect(level(out, LOW, a, b)).toBeCloseTo(plain, 0)

    await music(page).click({ position: { x: 60, y: 10 } })
    await slider.focus()
    await page.keyboard.press('ArrowRight')
    await expect.poll(() => Math.min(...song(dir).points!.map((p) => p.volume))).toBe(0.16)
    await undo(page)
    await expect.poll(() => Math.min(...song(dir).points!.map((p) => p.volume))).toBe(0.2)
    await undo(page) // the switch and its points are one step
    await expect.poll(() => song(dir)).toEqual(AUDIO[3])
  } finally {
    await app.close()
  }
})

test('it follows a clip that is trimmed and cut, and leaves the music alone once the user moved a point', async () => {
  const dir = film('edits')
  const { app, page } = await launch({ project: dir })
  try {
    await music(page).click({ position: { x: 60, y: 10 } })
    await down(page).click()
    await expect.poll(() => lows(dir)).toEqual([2.8, 5.3, 9.3, 11.3, 16.8, 18.3])
    // The quiet beginning of the clip goes, then what is between two cuts: the clip is in several Strips, and what it says comes earlier each time.
    const strips = page.locator('#strips > *')
    await strips.first().click()
    await seek(page, 1)
    await page.keyboard.press('q')
    await expect.poll(() => lows(dir)).toEqual([1.8, 4.3, 9.3, 11.3, 15.8, 17.3])
    await seek(page, 0.5)
    await page.keyboard.press('ControlOrMeta+b')
    await seek(page, 1)
    await page.keyboard.press('ControlOrMeta+b')
    await expect.poll(() => JSON.parse(text(dir)).scenes.length).toBe(4)
    await strips.nth(1).click()
    await page.keyboard.press('Delete')
    await expect.poll(() => lows(dir)).toEqual([1.3, 3.8, 9.3, 11.3, 15.3, 16.8])
    await undo(page)
    await expect.poll(() => lows(dir)).toEqual([1.8, 4.3, 9.3, 11.3, 15.8, 17.3])

    await music(page).click({ position: { x: 60, y: 10 } })
    await music(page).locator('.point').nth(1).click()
    await page.keyboard.press('ArrowUp')
    await expect(page.locator('#controls')).toContainText('KapeCut leaves this music alone')
    await expect(page.locator('body')).toContainText('You changed a volume point of song.wav')
    const mine = song(dir)
    const asked = await answered(app, 'project:musicDown')
    await strips.first().click()
    await page.keyboard.press('Delete')
    await expect.poll(() => JSON.parse(text(dir)).scenes.length).toBe(3)
    await expect.poll(async () => (await asked()).some(([{ strips }]) => strips.length === 3)).toBe(true) // main had its chance to place them anew
    expect(song(dir)).toEqual(mine)

    await music(page).click({ position: { x: 60, y: 10 } })
    await page.locator('#controls').getByRole('button', { name: 'Let KapeCut turn it down' }).click()
    await expect.poll(() => lows(dir)).toEqual([1.3, 3.8, 9.3, 11.3, 15.3, 16.8])
    // It is their voice after all: nothing of it is turned down any more.
    await page.getByRole('button', { name: /song\.wav: music\. Make it your voice/ }).click()
    await expect.poll(() => song(dir).points).toBeUndefined()
  } finally {
    await app.close()
  }
})

test('the last volume point taken away by hand: the music has its volume back, is left alone, and that is said', async () => {
  const dir = film('last', [...AUDIO.slice(0, 3), { ...AUDIO[3], down: 0.75, points: [{ time: 10, volume: 0.2 }] }])
  const { app, page } = await launch({ project: dir })
  try {
    await music(page).click({ position: { x: 60, y: 10 } })
    const asked = await answered(app, 'project:musicDown')
    await music(page).locator('.point').click()
    await page.keyboard.press('Delete')
    await expect.poll(() => song(dir)).toEqual({ ...AUDIO[3], down: 0 })
    await expect(page.locator('#toast-text')).toHaveText(/^That was the last volume point of song\.wav, so KapeCut leaves this music alone from now on/)
    await expect.poll(async () => (await asked()).length).toBeGreaterThan(0)
    expect(song(dir)).toEqual({ ...AUDIO[3], down: 0 })
    await expect(down(page)).toHaveAttribute('aria-pressed', 'false')
  } finally {
    await app.close()
  }
})

test('in a new film it is on by itself', async () => {
  const dir = mkdtempSync(join(root, 'new-'))
  const [clip, sound] = [join(root, 'talk.mp4'), join(root, 'song.wav')]
  tone(join(root, 'talk.wav'), HIGH, 8, [[3, 5]])
  ffmpeg('-f', 'lavfi', '-i', 'color=red:s=192x108:r=30:d=8', '-i', join(root, 'talk.wav'), '-pix_fmt', 'yuv420p', clip)
  tone(sound, LOW, 20, [[0, 20]])
  const { app, page } = await launch({ project: dir, waitForExport: false })
  try {
    await page.getByRole('button', { name: /^Edit it myself/ }).click({ timeout: 15_000 })
    await expect(page.locator('.set-up button', { hasText: 'Add files' })).toBeFocused()
    await page.evaluate(() => document.body.append(Object.assign(document.createElement('input'), { type: 'file', multiple: true, id: 'e2e-files', hidden: true })))
    await page.locator('#e2e-files').setInputFiles([clip, sound])
    await page.evaluate(() => {
      const input = document.querySelector<HTMLInputElement>('#e2e-files')!
      const dataTransfer = new DataTransfer()
      for (const f of input.files!) dataTransfer.items.add(f)
      input.remove()
      for (const type of ['dragover', 'drop']) document.querySelector('#timeline')!.dispatchEvent(new DragEvent(type, { dataTransfer, bubbles: true, cancelable: true }))
    })
    await expect(page.locator('#export')).toBeEnabled({ timeout: 30_000 })
    await expect.poll(() => existsSync(join(dir, 'project.json')) && song(dir)?.down, { timeout: 15_000 }).toBe(0.75)
    expect(lows(dir)).toEqual([2.8, 5.3])
  } finally {
    await app.close()
  }
})
