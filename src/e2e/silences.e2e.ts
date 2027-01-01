import { expect, test, type Page } from '@playwright/test'
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join, resolve } from 'node:path'
import { standInSpeech } from '../main/stand-in-speech'
import { fakeAgent } from './fake-agent'
import { answerSave, launch } from './launch'

// Cut the silences (#135, ADR 0040), from the button to the exported file. The voice is a high tone, the music a low one, and the clip is white while its voice
// is heard: so in the exported file each can be measured alone, and voice against picture.
const [HIGH, LOW] = [3000, 300]
const [VOICE, REC, SONG] = ['footage/me.voice.flac', 'footage/my-voice.wav', 'footage/song.wav']
const TALK = [[1, 3], [4, 6], [7.2, 9], [9.5, 11]] as const
const ffmpeg = (...args: string[]) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args], { timeout: 60_000 })
/** hum: a room that is heard all the time, too quiet for a word. */
const tone = (file: string, hz: number, seconds: number, on: readonly (readonly [number, number])[], hum = 0) =>
  ffmpeg('-f', 'lavfi', '-i', `aevalsrc='0.4*sin(2*PI*${hz}*t)*(${on.map(([a, b]) => `gte(t,${a})*lt(t,${b})`).join('+')})+${hum}*sin(2*PI*110*t)':d=${seconds}:s=48000`, '-sample_fmt', 's16', file)
const page_ = (total: number, on: readonly (readonly [number, number])[]) => `<canvas id="c"></canvas><script>const k = Number(new URLSearchParams(location.search).get('scale')) || 1
  const c = Object.assign(document.getElementById('c'), { width: 192 * k, height: 108 * k }), x = c.getContext('2d'); window.TOTAL = ${total}
  window.renderAt = (t) => { x.fillStyle = ${JSON.stringify(on)}.some(([a, b]) => t >= a - 1e-6 && t < b - 1e-6) ? '#fff' : '#000'; x.fillRect(0, 0, c.width, c.height) }</script>`

const root = mkdtempSync(join(tmpdir(), 'kapecut-silences-e2e-'))
let server: Awaited<ReturnType<typeof standInSpeech>>
test.beforeAll(async () => void (server = await standInSpeech(undefined, true)))
test.afterAll(async () => (await server.close(), rmSync(root, { recursive: true, force: true, maxRetries: 10 })))

const CLIP = { file: 'talk.html', effects: [{ kind: 'grain', amount: 0.3 }], color: { look: 'warm-day' } }
/** 12 s of talk with music under it, then 4 s in which a recording speaks at 13.5 to 14.5. Plain, as it is exported: a CI machine has no graphics card, and draws some 5 Frames a second of CLIP. */
function film(name: string, more: object = {}) {
  const dir = join(root, name)
  for (const d of ['footage', '.kapecut']) mkdirSync(join(dir, d), { recursive: true })
  writeFileSync(join(dir, 'talk.html'), page_(12, TALK))
  writeFileSync(join(dir, 'end.html'), page_(4, []))
  tone(join(dir, VOICE), HIGH, 12, TALK, 0.012)
  tone(join(dir, REC), HIGH, 2, [[0.5, 1.5]])
  tone(join(dir, SONG), LOW, 30, [[0, 30]])
  writeFileSync(join(dir, '.kapecut/footage.json'), JSON.stringify({ version: 1, clips: [{ file: 'footage/me.mp4', voice: VOICE, name: 'me.mp4', seconds: 12, width: 192, height: 108 }], files: [{ file: REC, kind: 'sound', name: 'my-voice.wav', seconds: 2, voice: true }, { file: SONG, kind: 'sound', name: 'song.wav', seconds: 30, voice: false }] }))
  const audio = [{ file: VOICE, scene: 'talk.html', start: 0, volume: 1 }, { file: REC, start: 13, volume: 1 }, { file: SONG, start: 0, volume: 0.8 }]
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ size: { w: 192, h: 108 }, fps: 30, soundFollows: true, scenes: ['talk.html', 'end.html'], audio, ...more }))
  return dir
}
type Strip = { file: string; from?: number; to?: number; effects?: object[]; color?: object }
const PIECES = [[0.7, 3.333], [3.7, 6.333], [6.9, 11.333]].map(([from, to]) => ({ from: expect.closeTo(from, 2), to: expect.closeTo(to, 2) }))
type Sound = { file: string; start: number; volume: number; soft?: boolean; points?: { time: number; volume: number }[] }
const text = (dir: string) => readFileSync(join(dir, 'project.json'), 'utf8')
const read = (dir: string): { scenes: Strip[]; audio: Sound[] } => JSON.parse(text(dir))
const box = (page: Page) => page.locator('#silences')
const press = (page: Page, name: string) => box(page).getByRole('button', { name, exact: true })
const marks = (page: Page) => page.locator('#silence-marks button')
const open = async (page: Page) => {
  await page.locator('#strips > *').first().click()
  await press(page, 'Cut the silences').click()
}

/** The window never scrolls, with the buttons of Windows in the header too: they are beside all it says during an Export. */
async function fits(page: Page) {
  const over = () => page.evaluate(() => (({ scrollWidth, clientWidth, scrollHeight, clientHeight }) => [scrollWidth - clientWidth, scrollHeight - clientHeight])(document.scrollingElement!))
  expect(await over()).toEqual([0, 0])
  const its = await page.evaluate(() => document.documentElement.dataset.platform)
  await page.evaluate(() => void (document.documentElement.dataset.platform = 'win32'))
  for (const width of [1181, 1280]) {
    await page.setViewportSize({ width, height: 900 })
    expect(await over(), `${width} px wide`).toEqual([0, 0])
  }
  await page.evaluate((its) => void (document.documentElement.dataset.platform = its), its)
}

/** The sound of a file as numbers, one channel at 48000 a second: one tone alone. wide: a narrow band keeps the other out, a wide one says when it begins. */
function samples(file: string, hz: number, wide: number) {
  const { stdout } = spawnSync('ffmpeg', ['-v', 'error', '-i', file, '-map', '0:a', '-af', `bandpass=f=${hz}:width_type=h:w=${wide},bandpass=f=${hz}:width_type=h:w=${wide}`, '-ac', '1', '-ar', '48000', '-f', 'f32le', '-'], { maxBuffer: 2 ** 28 })
  return new Float32Array(stdout.buffer.slice(stdout.byteOffset, stdout.byteOffset + stdout.length))
}
/** Where it is loud, in seconds, by hundredths. */
function loud(file: string, hz: number) {
  const all = samples(file, hz, 800)
  const on: [number, number][] = []
  for (let i = 0; i + 480 <= all.length; i += 480) {
    if (Math.max(...all.subarray(i, i + 480).map(Math.abs)) < 0.1) continue
    const [t, last] = [i / 48000, on.at(-1)]
    if (last && t - last[1] < 0.03) last[1] = t + 0.01
    else on.push([t, t + 0.01])
  }
  return on
}
/** Where the picture is white, in seconds, by Frames. */
function white(file: string) {
  const { stdout } = spawnSync('ffmpeg', ['-v', 'error', '-i', file, '-vf', 'scale=1:1:flags=area,format=gray', '-f', 'rawvideo', '-'], { maxBuffer: 2 ** 26 })
  const on: [number, number][] = []
  stdout.forEach((v, i) => {
    if (v < 128) return
    if (on.at(-1)?.[1] === i) on.at(-1)![1] = i + 1
    else on.push([i, i + 1])
  })
  return { frames: stdout.length, on: on.map(([a, b]) => [a / 30, b / 30]) }
}
const level = (file: string, from: number, to: number) => {
  const part = samples(file, LOW, 80).subarray(from * 48000, to * 48000)
  return 20 * Math.log10(Math.sqrt(part.reduce((s, v) => s + v * v, 0) / part.length))
}

/** The loudest of what is over the voice and the music, in dB: a sound cut off in the middle has some of it. */
const click = (file: string, at: number) => Number(/max_volume: (\S+) dB/.exec(spawnSync('ffmpeg', ['-hide_banner', '-i', file, '-map', '0:a', '-af', `highpass=f=6000,highpass=f=6000,atrim=${at - 0.035}:${at + 0.035},volumedetect`, '-f', 'null', '-'], { encoding: 'utf8' }).stderr)![1])

test('from the button to the exported file', async () => {
  const dir = film('whole')
  const out = join(root, 'whole.mp4')
  const { app, page } = await launch({ project: dir, env: server.env, onLaunch: answerSave(out) })
  try {
    await expect(page.locator('#lanes .lane > svg').first()).toBeVisible()
    await page.locator('#lanes .lane[aria-label*="song"]').click({ position: { x: 60, y: 10 } })
    await page.locator('#controls').getByRole('button', { name: 'Down under a voice' }).click()
    await expect.poll(() => read(dir).audio[2].points?.length).toBeTruthy()
    const was = text(dir)

    // It asks before it fetches anything, then shows what it found
    await open(page)
    await expect(box(page)).toContainText('download')
    expect(text(dir)).toBe(was)
    await press(page, 'Get it').click()
    await expect(box(page).locator('.silences-count')).toHaveText('4 pauses, 2.30s shorter')
    await expect(box(page)).toContainText('Listen first')
    await expect(marks(page)).toHaveCount(4)
    await expect(marks(page).first()).toBeVisible()
    await fits(page)
    const at = await marks(page).evaluateAll((all) => all.map((m) => [m.getBoundingClientRect().left, m.getBoundingClientRect().right]))
    const strip = (await page.locator('#strips > *').first().boundingBox())!
    const time = (x: number) => ((x - strip.x) / strip.width) * 12
    at.flat().forEach((x, i) => expect(Math.abs(time(x) - [0, 0.7, 3.3, 3.7, 6.3, 6.9, 11.3, 12][i])).toBeLessThan(0.12))

    // How tight
    await press(page, 'Tight').click()
    await expect(marks(page)).toHaveCount(4)
    await press(page, 'Relaxed').click()
    await expect(marks(page)).toHaveCount(0) // none of them is long enough, and it says so
    await expect(box(page).locator('.silences-count')).toContainText('no pause in this clip that is long enough')
    await press(page, 'Normal').click()

    // Left in by mouse on the clip, by keyboard on the clip, and by keyboard in the list
    await marks(page).nth(1).click()
    await expect(marks(page).nth(1)).toHaveAttribute('aria-pressed', 'false')
    await expect(box(page).locator('.silences-count')).toHaveText('3 pauses, 1.93s shorter')
    await marks(page).nth(2).focus()
    await page.keyboard.press('Space')
    await expect(box(page).locator('.silences-count')).toHaveText('2 pauses, 1.37s shorter')
    await expect(page.locator('#play')).toHaveAttribute('aria-label', 'Play')
    await box(page).getByRole('checkbox').nth(2).focus()
    await page.keyboard.press('Space')
    await box(page).getByRole('checkbox').nth(1).click()
    await expect(box(page).locator('.silences-count')).toHaveText('4 pauses, 2.30s shorter')

    // Heard without them: the playhead goes past them and nothing is written
    await page.locator('#scrub').evaluate((el: HTMLInputElement) => ((el.value = '2.8'), el.dispatchEvent(new Event('input'))))
    const seen = page.evaluate(() => new Promise<number[]>((done) => {
      const all: number[] = []
      const look = () => (all.push(Number((document.getElementById('scrub') as HTMLInputElement).value)), all.at(-1)! < 4.2 ? requestAnimationFrame(look) : done(all))
      look()
    }))
    await press(page, 'Hear it without them').click()
    await expect(press(page, 'Stop')).toBeVisible()
    expect((await seen).filter((t) => t > 3.34 && t < 3.66)).toEqual([])
    await press(page, 'Stop').click()
    await expect(press(page, 'Hear it without them')).toBeVisible()
    expect(text(dir)).toBe(was)

    // Out, as one step
    await press(page, 'Cut them out').click()
    await expect.poll(() => read(dir).scenes.length).toBe(4)
    const cut = read(dir)
    expect(cut.scenes.slice(0, 3)).toEqual(PIECES.map((p) => ({ file: 'talk.html', ...p })))
    expect(cut.audio[1].start).toBeCloseTo(10.7, 2)
    await expect(box(page)).toContainText('Taken out of this clip: 2.30s')
    await fits(page)
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => read(dir).scenes).toEqual(['talk.html', 'end.html'])
    await expect.poll(() => read(dir).audio.slice(0, 2)).toEqual((JSON.parse(was) as ReturnType<typeof read>).audio.slice(0, 2)) // the music goes by what was heard since
    await page.keyboard.press('ControlOrMeta+Shift+z')
    await expect.poll(() => read(dir).scenes.length).toBe(4)

    // One of them put back by keyboard, and that taken back
    await page.locator('#strips > *').first().click()
    await box(page).getByRole('button', { name: 'Put back 0.57s' }).focus()
    await page.keyboard.press('Enter')
    await expect.poll(() => read(dir).scenes.length).toBe(3)
    expect(read(dir).audio[1].start).toBeCloseTo(11.267, 2)
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => read(dir).scenes.length).toBe(4)
    await expect.poll(() => read(dir).audio[1].start).toBeCloseTo(10.7, 2)
    await page.locator('#strips > *').first().click()
    await box(page).getByRole('button', { name: /^Put back 0.70s at 0.00s/ }).click()
    await expect.poll(() => read(dir).scenes[0].from ?? 0).toBe(0)
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => read(dir).scenes[0].from).toBeCloseTo(0.7, 2)

    // The exported file
    await expect.poll(() => read(dir).audio[2].points?.length).toBeTruthy()
    await page.locator('#export').click()
    await expect(page.locator('#export-status')).toHaveText(/%/)
    await fits(page)
    await expect.poll(() => existsSync(out), { timeout: 60_000 }).toBe(true)
    await expect(page.locator('#export')).toBeEnabled({ timeout: 60_000 })
    await fits(page)
    const [picture, voice] = [white(out), loud(out, HIGH)]
    expect(picture.frames).toBe(Math.round(13.7 * 30))
    const spoken = [[0.3, 2.3], [2.933, 4.933], [5.567, 7.367], [7.867, 9.367]]
    expect(picture.on.length).toBe(4)
    expect(voice.length).toBe(5) // and the recording
    spoken.forEach(([a, b], i) => {
      expect(Math.abs(picture.on[i][0] - a)).toBeLessThan(0.034)
      expect(Math.abs(voice[i][0] - picture.on[i][0])).toBeLessThan(0.034)
      expect(Math.abs(voice[i][1] - picture.on[i][1])).toBeLessThan(0.034)
      expect(Math.abs(voice[i][1] - b)).toBeLessThan(0.034)
    })
    expect(Math.abs(voice[4][0] - 11.2)).toBeLessThan(0.034)
    for (const at of [2.633, 5.267, 9.7]) expect(click(out, at), `at the cut at ${at}s`).toBeLessThan(-60)
    // The music is down under each of them where they are now, and up again in what follows
    const up = level(out, 13.35, 13.65)
    for (const [a, b] of [...spoken, [11.2, 12.2]]) expect(level(out, a + 0.1, b - 0.1)).toBeCloseTo(up - 12, 0)
  } finally {
    await app.close()
  }
})

test('with Sound follows off it says what stays; asked for in words the AI does the same, as one step', async () => {
  const dir = film('words', { soundFollows: false, scenes: [CLIP, 'end.html'] })
  const [bin, streams] = ['bin', 'streams'].map((d) => (mkdirSync(join(root, d)), join(root, d)))
  writeFileSync(join(streams, 'live.json'), JSON.stringify([{ hand: 'cut_silences', input: { file: 'talk.html', tightness: 'normal' } }, { hand: 'cut_silences', input: { file: 'end.html' } }]))
  fakeAgent(bin, resolve('src/main/stand-in-agent.mjs'))
  const { app, page } = await launch({ project: dir, env: { ...server.env, PATH: bin + delimiter + process.env.PATH, STAND_IN: 'live', STAND_IN_STREAMS: streams } })
  try {
    const before = read(dir)
    await expect(page.locator('#lanes .lane > svg').first()).toBeVisible()
    await open(page)
    await press(page, 'Get it').click()
    await expect(box(page)).toContainText('the music and words over this clip stay where they are')
    await press(page, 'Cut them out').click()
    await expect.poll(() => read(dir).scenes.length).toBe(4)
    await expect(page.locator('body')).toContainText('Sound follows is off, so the music and words over the clip stayed where they were')
    const { scenes, audio } = read(dir)
    expect(scenes.slice(0, 3)).toEqual(PIECES.map((p) => ({ ...CLIP, effects: [expect.objectContaining(CLIP.effects[0])], ...p }))) // each has all that the clip had
    expect(audio[1].start).toBe(13)
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => read(dir)).toEqual(before)

    // Main's own side of the bridge: which screen starts a Run is another test's
    await app.evaluate(({ ipcMain, BrowserWindow }) => {
      const win = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().startsWith('kapecut://app/index.html'))!
      void (ipcMain as any)._invokeHandlers.get('agent:start')({ senderFrame: win.webContents.mainFrame, returnValue: undefined }, 'claude', 'Cut the pauses')
    })
    const answers = () => (existsSync(join(dir, 'hands.jsonl')) ? readFileSync(join(dir, 'hands.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l).content[0].text) : [])
    await expect.poll(() => answers().length, { timeout: 30_000 }).toBe(2)
    expect(answers()[0]).toContain('4 pauses cut, the film is 2.30s shorter')
    expect(answers()[1]).toContain('no clip with a voice')
    await expect.poll(() => read(dir).scenes).toEqual(scenes)
    await page.locator('#stage-well').click()
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => read(dir).scenes).toEqual(before.scenes)
  } finally {
    await app.close()
  }
})
