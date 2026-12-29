import { expect, test, type Page } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { asVoice } from '../renderer/viewer/voices'
import { launch } from './launch'

// A clip's voice may be long and the film use little of it: only what is heard is decoded (voices.ts). The voices here are noise, so a
// sample that is one place off, or missing, shows.
const RATE = 48000
const SECONDS = 100
const ffmpeg = (...args: string[]) => execFileSync('ffmpeg', ['-v', 'error', '-y', '-nostdin', ...args], { timeout: 60_000, maxBuffer: 1 << 28 })
let src: string
const noise = (file: string, seed: number, seconds = SECONDS) =>
  ffmpeg('-f', 'lavfi', '-i', `anoisesrc=c=pink:a=0.4:r=${RATE}:d=${seconds}:seed=${seed}`, '-ac', '2', '-sample_fmt', 's16', '-c:a', 'flac', join(src, file))
/** The left channel of seconds from to to. */
const samples = (file: string, from: number, to: number) => {
  const pcm = ffmpeg('-i', join(src, file), '-af', 'pan=mono|c0=c0', '-f', 's16le', 'pipe:1').subarray(Math.round(from * RATE) * 2, Math.round(to * RATE) * 2)
  return Float32Array.from({ length: pcm.length / 2 }, (_, i) => pcm.readInt16LE(i * 2) / 32768)
}
test.beforeAll(() => {
  src = mkdtempSync(join(tmpdir(), 'kapecut-voices-'))
  noise('long.flac', 1)
  noise('other.flac', 2)
})
test.afterAll(() => rmSync(src, { recursive: true, force: true, maxRetries: 10 }))

const VOICE = 'footage/me.voice.flac'
const page0 = `<canvas id="c" width="192" height="108"></canvas><script>window.TOTAL = 3; window.renderAt = () => {}</script>`
type Sound = { file: string; scene?: string; start: number; volume: number; from?: number; to?: number }
const cut = (scene: string, from: number, to: number, file = VOICE): Sound => ({ file, scene, start: 0, from, to, volume: 1 })
const film = (audio: Sound[], scenes: unknown[] = ['a.html', 'b.html']) => JSON.stringify({ size: { w: 192, h: 108 }, fps: 30, scenes, audio })

/** The app plays into memory, so what it would send to the speakers can be read; and it is counted how much was decoded. */
async function open(audio: Sound[], run: (page: Page, dir: string) => Promise<void>, voice = 'long.flac') {
  const dir = mkdtempSync(join(tmpdir(), 'kapecut-voice-film-'))
  mkdirSync(join(dir, 'footage'))
  copyFileSync(join(src, voice), join(dir, VOICE))
  for (const f of ['a.html', 'b.html']) writeFileSync(join(dir, f), page0)
  writeFileSync(join(dir, 'project.json'), film(audio))
  const { app, page } = await launch({ project: dir })
  try {
    await page.addInitScript((rate) => {
      const ctx = new OfflineAudioContext(2, rate * 6, rate)
      Object.defineProperty(ctx, 'state', { value: 'running' })
      const decoded: number[] = []
      const decode = ctx.decodeAudioData.bind(ctx)
      ctx.decodeAudioData = (async (data: ArrayBuffer) => ((b) => (decoded.push(b.duration), b))(await decode(data))) as typeof ctx.decodeAudioData
      Object.assign(window, { heard: ctx, decoded, AudioContext: function () { return ctx } })
    }, RATE)
    await page.reload()
    await expect(page.locator('#export')).toBeEnabled({ timeout: 15_000 })
    await run(page, dir)
  } finally {
    await app.close()
    rmSync(dir, { recursive: true, force: true, maxRetries: 10 })
  }
}
const decoded = (page: Page) => page.evaluate(() => (window as unknown as { decoded: number[] }).decoded.reduce((a, b) => a + b, 0))
/** What Play sends to the speakers, once: a context renders one time. */
const heard = async (page: Page) =>
  Float32Array.from(await page.evaluate(async () => {
    document.getElementById('play')!.click()
    const buffer = await (window as unknown as { heard: OfflineAudioContext }).heard.startRendering()
    return [...buffer.getChannelData(0)]
  }))
function same(got: Float32Array, at: number, want: Float32Array) {
  let most = 0
  for (let i = 0; i < want.length; i++) most = Math.max(most, Math.abs(got[Math.round(at * RATE) + i] - want[i]))
  expect(most).toBeLessThan(1e-4)
}

test('only what the film uses of a long voice is decoded, it sounds as the file does, and its wave is that of all of it', () =>
  open([cut('a.html', 10, 13), cut('b.html', 80, 83)], async (page, dir) => {
    await expect.poll(() => decoded(page)).toBeGreaterThan(6)
    // The same file as music is decoded whole: its wave is what the voice's must be.
    copyFileSync(join(dir, VOICE), join(dir, 'music.flac'))
    expect(await decoded(page)).toBeLessThan(40)
    const wave = page.locator('#lanes .lane > svg path')
    const d = await wave.first().getAttribute('d')
    expect(existsSync(join(dir, '.kapecut/waves/me.voice.flac.json'))).toBe(true)
    const got = await heard(page)
    same(got, 0, samples('long.flac', 10, 13))
    same(got, 3, samples('long.flac', 80, 83))
    writeFileSync(join(dir, 'project.json'), film([{ file: 'music.flac', start: 0, volume: 1 }]))
    await expect(page.locator('#lanes .lane').first()).toContainText('music.flac')
    // The page scales a sample by 32767 or 32768, by its sign: a thousandth of the row's height at most.
    const numbers = (path: string | null) => (path?.match(/-?[\d.]+/g) ?? []).map(Number)
    const off = async () => ((now) => (now.length === numbers(d).length ? Math.max(...numbers(d).map((n, i) => Math.abs(n - now[i]))) : Infinity))(numbers(await wave.first().getAttribute('d')))
    await expect.poll(off, { timeout: 15_000 }).toBeLessThan(0.0011)
  }))

test('a cut far past what was decoded, a split and other clips keep their sound', () =>
  open([cut('a.html', 10, 13)], async (page, dir) => {
    await expect.poll(() => decoded(page)).toBeGreaterThan(3)
    const before = await decoded(page)
    writeFileSync(join(dir, 'project.json'), film([cut('a.html', 40, 43)], [{ file: 'a.html', to: 1 }, { file: 'a.html', from: 1 }, 'b.html']))
    await expect(page.locator('#strips > div')).toHaveCount(3)
    await expect.poll(() => decoded(page)).toBeGreaterThan(before + 3)
    await expect(page.locator('#export')).toBeEnabled()
    same(await heard(page), 0, samples('long.flac', 40, 43))
    expect(await decoded(page)).toBeLessThan(40)
  }))

test('a voice used whole plays without a gap', () => {
  return open([cut('a.html', 0, SECONDS)], async (page, dir) => {
    writeFileSync(join(dir, 'a.html'), page0.replace('TOTAL = 3', `TOTAL = ${SECONDS}`))
    await expect.poll(() => decoded(page), { timeout: 15_000 }).toBeGreaterThanOrEqual(SECONDS)
    await expect(page.locator('#export')).toBeEnabled()
    // Over the place where two slices of 30 seconds meet.
    await page.locator('#scrub').evaluate((el: HTMLInputElement) => ((el.step = 'any'), (el.value = '28'), el.dispatchEvent(new Event('input'))))
    same(await heard(page), 0, samples('long.flac', 28, 34))
  })
})

test('a voice that another program changed plays as it is now; one that is damaged says so, one that is gone too', () =>
  open([cut('a.html', 10, 13)], async (page, dir) => {
    const lane = page.locator('#lanes > div').first()
    const put = async (data: Buffer | string) => {
      writeFileSync(join(src, 'next'), data)
      await expect(() => renameSync(join(src, 'next'), join(dir, VOICE))).toPass({ timeout: 5000 }) // Windows lets nobody replace it while the app reads it
    }
    await expect.poll(() => decoded(page)).toBeGreaterThan(3)
    const wave = lane.locator('.lane > svg path')
    const d = await wave.getAttribute('d')
    await put('no sound')
    await expect(lane.locator('.badge')).toBeVisible()
    await expect(lane).toContainText('not a sound file this app can play')
    rmSync(join(dir, VOICE))
    await expect(lane).toContainText('not found in the Project')
    await put(readFileSync(join(src, 'other.flac')))
    await expect(lane.locator('.badge')).toBeHidden()
    await expect(wave).not.toHaveAttribute('d', d!)
    await expect(page.locator('#export')).toBeEnabled()
    same(await heard(page), 0, samples('other.flac', 10, 13))
  }))

test('its length is to the sample what the browser gives the whole file, whatever the sound card: the Export goes by it', async () => {
  noise('odd.flac', 3, 7.01234)
  await open([cut('a.html', 1, 3)], async (page) => {
    const [samples, ...got] = await page.evaluate(async () => {
      const file = await (await fetch('/project/footage/me.voice.flac')).arrayBuffer()
      const lengths = []
      for (const rate of [48000, 44100, 96000, 16000]) lengths.push((await new OfflineAudioContext(2, 1, rate).decodeAudioData(file.slice(0))).duration)
      return [Math.round(lengths[0] * 48000), ...lengths]
    })
    expect(got).toEqual([48000, 44100, 96000, 16000].map((to) => asVoice({ samples, rate: 48000, peaks: [] }, to).seconds))
  }, 'odd.flac')
})
