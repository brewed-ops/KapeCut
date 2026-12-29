import { expect, test, type Page } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, delimiter, join, resolve } from 'node:path'
import { standInSpeech, TALK } from '../main/stand-in-speech'
import { answerSave, launch } from './launch'

// A voice recording added as a sound file is a voice as a clip's is (ADR 0023). What hears it is the stand-in: "Good morning. This is Lumon, a small candle shop.",
// a word every 0.4 s from 0.2 s on, whatever the sound.
const SIZE = { w: 360, h: 640 }
const REC = 'footage/my-voice.m4a'
const ffmpeg = (...args: string[]) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args], { timeout: 60_000, maxBuffer: 1 << 28 })
const temps: string[] = []
const temp = () => (temps.push(mkdtempSync(join(tmpdir(), 'kapecut-rec-'))), temps.at(-1)!)
let server: Awaited<ReturnType<typeof standInSpeech>>
test.beforeEach(async () => void (server = await standInSpeech()))
test.afterEach(async () => {
  await server.close()
  temps.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true, maxRetries: 10 }))
})

const page_ = (total: number) => `<canvas id="c"></canvas><script src="kc-parts.js"></script><script>
  const scale = Number(new URLSearchParams(location.search).get('scale')) || 1
  const c = Object.assign(document.getElementById('c'), { width: 2 * Math.round(${SIZE.w / 2} * scale), height: 2 * Math.round(${SIZE.h / 2} * scale) })
  const g = c.getContext('2d'); g.scale(scale, scale)
  window.TOTAL = ${total}
  window.renderAt = kcParts([{ id: 'ground', lane: 'light', label: 'ground', from: 0, color: '#ff0000' }], (t, { ground }) => {
    g.fillStyle = ground.color; g.fillRect(0, 0, ${SIZE.w}, ${SIZE.h})
  })
</script>`
const LENGTHS = { 'a.html': 1, 'b.html': 1.2, 'c.html': 2.2 }
/** Three Scenes with the recording over them. */
function film(audio: object[], more: object = {}) {
  const dir = join(temp(), 'Film')
  for (const d of ['footage', '.kapecut']) mkdirSync(join(dir, d), { recursive: true })
  for (const [file, total] of Object.entries(LENGTHS)) writeFileSync(join(dir, file), page_(total))
  cpSync('skills/kapecut/kc-parts.js', join(dir, 'kc-parts.js'))
  ffmpeg('-f', 'lavfi', '-i', TALK, join(dir, REC))
  writeFileSync(join(dir, '.kapecut/footage.json'), JSON.stringify({ version: 1, clips: [], files: [{ file: REC, kind: 'sound', name: 'my-voice.m4a', seconds: 5.5 }] })) // as an older KapeCut left it
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ size: SIZE, fps: 30, platforms: ['tiktok'], scenes: Object.keys(LENGTHS), audio, captions: {}, ...more }))
  return dir
}
const json = (dir: string, file = 'project.json') => JSON.parse(readFileSync(join(dir, file), 'utf8'))
const line = (page: Page) => page.locator('#captions-line')
/** The captions of every Scene, as each has them. */
const captions = (page: Page) =>
  page.evaluate(() =>
    Object.fromEntries([...document.querySelectorAll<HTMLIFrameElement>('#stage iframe[data-scene]')].map((f) => [
      f.dataset.scene![0],
      ((f.contentWindow as any).PARTS as any[]).filter((p) => /^says-/.test(p.id)).map((p) => `${p.label} ${+p.from.toFixed(2)}`),
    ]).sort(([a], [b]) => (a < b ? -1 : 1))),
  ).catch(() => null)
const ALL = { a: ['Good morning. 0.2'], b: ['This is Lumon, 0'], c: ['a small candle shop. 0'] }

test('cut into pieces over three Scenes the recording has its captions in each, in time, and in the Export', async () => {
  const piece = (scene: string, from: number, to: number) => ({ file: REC, scene, start: 0, from, to, volume: 1 })
  const dir = film([piece('a.html', 0, 1), piece('b.html', 1, 2.2), piece('c.html', 2.2, 4.4)])
  const out = join(dir, '..', 'out.mp4')
  const said: string[] = []
  const { app, page } = await launch({ project: dir, env: server.env, onLaunch: answerSave(out) })
  page.on('console', (m) => said.push(m.text()))
  try {
    await line(page).getByRole('button', { name: 'Get it' }).click()
    await expect.poll(() => captions(page), { timeout: 20_000 }).toEqual(ALL)
    await expect(line(page)).toBeHidden()
    const box = await page.evaluate(() => ((document.querySelector<HTMLIFrameElement>('#stage iframe[data-scene="c.html"]')!.contentWindow as any).PARTS as any[]).find((p) => /^says-/.test(p.id)).box)

    await page.locator('#export').click()
    await expect(page.locator('#export-status')).toHaveText(`Exported ${basename(out)}`, { timeout: 60_000 })
    const red = (t: number) => ffmpeg('-ss', String(t), '-i', out, '-frames:v', '1', '-vf', `scale=${SIZE.w}:${SIZE.h},crop=4:4:${box.x + box.w / 2}:${box.y + box.h / 2 - 14},scale=1:1`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1')[0]
    expect(red(0.05)).toBeGreaterThan(200) // nobody speaks yet
    for (const t of [0.7, 1.5, 3]) expect(red(t), `${t} s`).toBeLessThan(200)
    // Each picture given to the encoder is closed, or the browser says so once it clears up.
    const cdp = await page.context().newCDPSession(page)
    await cdp.send('HeapProfiler.collectGarbage')
    await page.waitForTimeout(300)
    expect(said.filter((s) => /garbage collected/.test(s))).toEqual([])
  } finally {
    await app.close()
  }
})

test('laid over the whole film in one piece, its captions follow a move, a trim, a speed and an Undo', async () => {
  const dir = film([{ file: REC, start: 0, volume: 1 }])
  const { app, page } = await launch({ project: dir, env: server.env })
  const strips = (scenes: unknown[]) => writeFileSync(join(dir, 'project.json'), JSON.stringify({ ...json(dir), scenes }))
  try {
    await line(page).getByRole('button', { name: 'Get it' }).click()
    await expect.poll(() => captions(page), { timeout: 20_000 }).toEqual(ALL)
    strips(['b.html', 'a.html', 'c.html'])
    await expect.poll(() => captions(page)).toEqual({ a: ['This is Lumon, 0'], b: ['Good morning. 0.2'], c: ['a small candle shop. 0'] })
    strips([{ file: 'a.html', from: 0.5 }, 'b.html', 'c.html'])
    await expect.poll(async () => (await captions(page))?.b).toEqual(['morning. 0.1', 'This is 0.5'])
    strips(Object.keys(LENGTHS))
    await expect.poll(() => captions(page)).toEqual(ALL)

    // By hand: the first Scene at half its speed lasts 2 s, so "This is" is said in it, at the half of its time.
    await page.locator('#strips > div').first().click({ position: { x: 40, y: 8 } })
    await page.locator('#strips > div').first().locator('.speed').click()
    const field = page.locator('#speed-pop').getByRole('spinbutton', { name: 'Speed' })
    await field.fill('0.5')
    await field.press('Enter')
    await expect.poll(async () => (await captions(page))?.a).toEqual(['Good morning. 0.1', 'This is 0.5'])
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => captions(page)).toEqual(ALL)
  } finally {
    await app.close()
  }
})

test('in the editor each sound says what it is, one click makes it the other, and the captions go and come with it', async () => {
  const dir = film([{ file: REC, start: 0, volume: 1 }])
  const { app, page } = await launch({ project: dir, env: server.env })
  const is = page.locator(`#file-list li[data-file="${REC}"] .is`)
  try {
    await expect(is).toHaveText('My voice') // guessed now, as nobody had before
    await line(page).getByRole('button', { name: 'Get it' }).click()
    await expect.poll(() => captions(page), { timeout: 20_000 }).toEqual(ALL)
    await is.click()
    await expect(is).toHaveText('Music')
    await expect.poll(() => captions(page)).toEqual({ a: [], b: [], c: [] })
    await expect(line(page)).toContainText('No captions: there is no voice in your files.')
    expect(json(dir, '.kapecut/footage.json').files[0].voice).toBe(false)
    await is.press('Enter')
    await expect(is).toHaveText('My voice')
    await expect.poll(() => captions(page), { timeout: 20_000 }).toEqual(ALL)
    await expect(line(page)).toBeHidden()

    // Another recording added here is looked at as it comes in.
    ffmpeg('-f', 'lavfi', '-i', 'sine=d=2:f=440', join(dir, '..', 'tune.wav'))
    await app.evaluate(({ dialog }, file) => void (dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [file] })) as typeof dialog.showOpenDialog), join(dir, '..', 'tune.wav'))
    await page.locator('#files-add').click()
    await expect(page.locator('#file-list li[data-file="footage/tune.wav"] .is')).toHaveText('Music', { timeout: 20_000 })
  } finally {
    await app.close()
  }
})

const question = (page: Page) => page.getByRole('group', { name: 'Captions from what you say?' })
test('from scratch: a voice and music are told apart, the question comes with the voice only, and No is said when the film was to have them', async () => {
  const root = temp()
  const [dir, bin] = ['Film', 'bin'].map((n) => join(root, n))
  for (const d of [dir, bin]) mkdirSync(d)
  const agent = resolve('src/main/stand-in-agent.mjs')
  if (process.platform === 'win32') writeFileSync(join(bin, 'claude.cmd'), `@ECHO off\r\n"${process.execPath}" "${agent}" %*\r\n`)
  else (writeFileSync(join(bin, 'claude'), `#!/bin/sh\nexec "${process.execPath}" "${agent}" "$@"\n`), chmodSync(join(bin, 'claude'), 0o755))
  const files = ['my-voice.m4a', 'soft-music.mp3'].map((f) => join(root, f))
  ffmpeg('-f', 'lavfi', '-i', TALK, files[0])
  ffmpeg('-f', 'lavfi', '-i', 'sine=d=8:f=220', '-f', 'lavfi', '-i', 'sine=d=8:f=277', '-filter_complex', 'amix', files[1])
  const { app, page } = await launch({ project: dir, waitForExport: false, env: { ...server.env, PATH: bin + delimiter + process.env.PATH, STAND_IN: 'film' } })
  try {
    await page.getByRole('button', { name: /^From scratch/ }).click({ timeout: 15_000 })
    await page.getByRole('textbox', { name: 'What is your video about?' }).fill('My candle shop. Put the words I say on screen.')
    await app.evaluate(({ dialog }, filePaths) => void (dialog.showOpenDialog = (async () => ({ canceled: false, filePaths })) as typeof dialog.showOpenDialog), files)
    await page.getByRole('button', { name: 'Add your files' }).click()
    const [voice, music] = ['my-voice.m4a', 'soft-music.mp3'].map((f) => page.getByRole('group', { name: `What ${f} is` }))
    await expect(voice.getByRole('button', { name: 'My voice' })).toHaveAttribute('aria-pressed', 'true', { timeout: 20_000 })
    await expect(music.getByRole('button', { name: 'Music' })).toHaveAttribute('aria-pressed', 'true', { timeout: 20_000 })
    await expect(question(page)).toBeVisible()
    await voice.getByRole('button', { name: 'Music' }).click()
    await expect(question(page)).toBeHidden()
    await voice.getByRole('button', { name: 'My voice' }).press('Enter')
    await expect(voice.getByRole('button', { name: 'My voice' })).toBeFocused()
    await expect(question(page)).toBeVisible()

    // Still open at Start, it is asked there as for a clip.
    await page.getByRole('button', { name: 'Start', exact: true }).click()
    await expect(question(page)).toBeFocused()
    await question(page).getByRole('button', { name: 'No captions' }).click()
    await expect(page.locator('#follow')).toBeHidden({ timeout: 15_000 })
    await expect.poll(() => existsSync(join(dir, '.kapecut/film/clips.json')) && json(dir, '.kapecut/film/clips.json')).toMatchObject({ clips: [], voices: [{ file: REC }], captions: 'no: the user said No to them' })
    writeFileSync(join(dir, 'go-on.txt'), '')
    await expect.poll(() => json(dir).scenes?.length).toBe(1)
    writeFileSync(join(dir, 'project.json'), JSON.stringify({ ...json(dir), captions: {} })) // as the AI does when the words ask for them
    writeFileSync(join(dir, 'end.txt'), '')
    await expect(line(page)).toContainText('Your film has no captions, as you said No to them.', { timeout: 30_000 })
    expect(json(dir)).not.toHaveProperty('captions')
    await line(page).getByRole('button', { name: 'OK' }).click()
    await expect(line(page)).toBeHidden()
    expect(existsSync(join(dir, '.kapecut/words.json'))).toBe(false)
  } finally {
    await app.close()
  }
})
