import { expect, test, type Page } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { boxOf } from './box'
import { standInSpeech } from '../main/stand-in-speech'
import { answerSave, launch } from './launch'

// Everything a hand can put on a film, in one film: a join, a look, effects, a clip at another speed with its voice louder, a hold, a crop, a clip with its sound and a title over it, captions.
// The Export at 720p has each Frame as the Stage showed it, Undo goes all the way back and Redo all the way forward, and Replay build plays it to its end.
const ffmpeg = (...args: string[]) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args], { timeout: 120_000, maxBuffer: 1 << 29 })
let media = ''
const at = (name: string) => join(media, name)
test.beforeAll(() => {
  media = mkdtempSync(join(tmpdir(), 'kapecut-mixed-media-'))
  const clip = (name: string, from: string, size: string, seconds: number, rate: number, tone: number) =>
    ffmpeg('-f', 'lavfi', '-i', `${from}:s=${size}:r=${rate}:d=${seconds}`, '-f', 'lavfi', '-i', `sine=f=${tone}:d=${seconds}`, '-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', at(name))
  clip('beach.mp4', 'gradients=c0=0x2a6f97:c1=0xe9c46a:c2=0x264653:n=3:speed=0.02:seed=3', '1920x1080', 5, 30, 330)
  clip('street.mp4', 'gradients=c0=0x9b2226:c1=0xee9b00:c2=0x001219:n=3:speed=0.03:seed=5', '1080x1920', 4, 60, 440)
  clip('table.mp4', 'gradients=c0=0x606c38:c1=0xfefae0:c2=0x283618:n=3:speed=0.02:seed=8', '1280x720', 4, 25, 550)
})
test.afterAll(() => rmSync(media, { recursive: true, force: true, maxRetries: 10 }))

const seek = (page: Page, t: number) => page.locator('#scrub').evaluate((el: HTMLInputElement, t) => ((el.step = 'any'), (el.value = String(t)), el.dispatchEvent(new Event('input'))), t)
const SMALL = { w: 54, h: 96 }
/** Each of these Frames as the Stage has it, made small as ffmpeg does it: the Scene or the picture the graphics card made of it, and over it what lies over the film. */
const onStage = (page: Page, frames: number[]) =>
  page.evaluate(async ([frames, { w, h }]) => {
    const scrub = document.getElementById('scrub') as HTMLInputElement
    const join = document.getElementById('stage-join') as HTMLCanvasElement
    const [W, H] = [w * 10, h * 10]
    const g = Object.assign(document.createElement('canvas'), { width: W, height: H }).getContext('2d', { willReadFrequently: true })!
    g.imageSmoothingQuality = 'high'
    const list: number[][] = []
    for (const f of frames) {
      Object.assign(scrub, { step: 'any', value: String(f / 30) })
      scrub.dispatchEvent(new Event('input'))
      await new Promise((r) => setTimeout(r, 300))
      const [scene, over] = ['current', 'over'].map((name) => document.querySelector<HTMLIFrameElement>(`.stage iframe.${name}`)!.contentDocument!.querySelector('canvas')!)
      for (const c of [join.hidden ? scene : join, over]) g.drawImage(c, 0, 0, W, H)
      const [from, sum] = [g.getImageData(0, 0, W, H).data, new Array<number>(w * h * 3).fill(0)]
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (let c = 0; c < 3; c++) sum[(Math.floor(y / 10) * w + Math.floor(x / 10)) * 3 + c] += from[(y * W + x) * 4 + c] / 100
      list.push(sum)
    }
    return list
  }, [frames, SMALL] as const)

test('a film with everything on it is exported at 720p as it was seen, goes all the way back and forward, and Replay build plays it to its end', async () => {
  test.setTimeout(300_000)
  const dir = mkdtempSync(join(tmpdir(), 'kapecut-mixed-'))
  const out = join(dir, 'film.mp4')
  const text = (file: string) => (existsSync(join(dir, file)) ? readFileSync(join(dir, file), 'utf8') : '')
  const read = () => JSON.parse(text('project.json'))
  const edits = () => JSON.parse(text('edits.json') || '{"scenes":{}}').scenes
  const errors: string[] = []
  const speech = await standInSpeech()
  const { app, page } = await launch({ project: dir, env: speech.env, waitForExport: false, onLaunch: answerSave(out) })
  page.setDefaultTimeout(30_000) // a computer without a graphics card draws a picture of this film for seconds
  const strip = (i: number) => page.locator('#strips > *').nth(i)
  const sound = (name: string) => read().audio.find((a: { file: string; of?: string }) => (a.of ?? a.file).includes(name))
  try {
    await page.getByRole('button', { name: /^Edit it myself/ }).click({ timeout: 15_000 })
    await expect(page.locator('.set-up h2')).toBeVisible()
    await page.evaluate(() => document.body.append(Object.assign(document.createElement('input'), { type: 'file', multiple: true, id: 'e2e-files', hidden: true })))
    await page.locator('#e2e-files').setInputFiles(['beach.mp4', 'street.mp4', 'table.mp4'].map(at))
    await page.evaluate(() => {
      const [input, dataTransfer] = [document.querySelector<HTMLInputElement>('#e2e-files')!, new DataTransfer()]
      for (const f of input.files!) dataTransfer.items.add(f)
      input.remove()
      for (const type of ['dragover', 'drop']) document.querySelector('#timeline')!.dispatchEvent(new DragEvent(type, { dataTransfer, bubbles: true, cancelable: true }))
    })
    await expect(page.locator('#export')).toBeEnabled({ timeout: 90_000 })
    await expect.poll(() => read().scenes.length, { timeout: 30_000 }).toBe(3)
    page.on('pageerror', (e) => errors.push(String(e))) // from here on: the fade from the first page to the film may be given up

    // The street at twice its speed, its voice louder.
    await strip(1).click()
    await page.keyboard.press('Shift+F')
    await page.locator('#speed-pop input').fill('2')
    await page.keyboard.press('Enter')
    await expect.poll(() => read().scenes[1]).toMatchObject({ speed: 2 })
    await expect.poll(() => sound('street')).toMatchObject({ paced: true })
    await page.locator('#lanes .lane', { hasText: 'street' }).click()
    for (let i = 0; i < 4; i++) await page.keyboard.press('Alt+ArrowUp')
    await expect.poll(() => sound('street').volume).toBeGreaterThan(1)

    // The beach cropped.
    await strip(0).click()
    await seek(page, 1)
    await page.locator('#part-stage').click()
    const crop = page.locator('#part-controls').getByRole('group', { name: 'Crop', exact: true })
    await crop.getByRole('slider', { name: 'Crop: Closer' }).fill('1.6')
    await expect.poll(() => JSON.stringify(edits())).toContain('"zoom":1.6')

    // A look on it, two effects, and a join to the street.
    await strip(0).click({ position: { x: 30, y: 10 } })
    await page.getByRole('tab', { name: 'Effects' }).first().click()
    const turnTo = (name: string) => page.locator('#rail').getByRole('tab', { name, exact: true }).click()
    const tile = (id: string) => page.locator(`#fx-wall [data-id="${id}"]`).first()
    await turnTo('Colour')
    await tile('golden').click()
    await expect.poll(() => read().scenes[0].color).toMatchObject({ look: 'golden' })
    await turnTo('Effects')
    for (const kind of ['vignette', 'zoom-in']) await tile(kind).click()
    await expect.poll(() => read().scenes[0].effects?.length).toBe(2)
    await seek(page, 4.9)
    await turnTo('Transitions')
    await tile('whip').click()
    await expect.poll(() => read().scenes[1].join).toMatchObject({ kind: 'whip' })

    // The beach held for a second.
    await page.locator('#stage-well').focus()
    await seek(page, 3)
    await page.keyboard.press('h')
    await expect.poll(() => read().scenes.length).toBe(5)

    // A title, then the table over the film with its sound, its beginning cut off.
    await seek(page, 0.5)
    await page.getByRole('tab', { name: 'Words' }).first().click()
    await page.locator('#words-looks button[data-look="title"]').click()
    await expect.poll(() => read().over?.length).toBe(1)
    await seek(page, 6)
    await page.getByRole('tab', { name: 'Media' }).first().click()
    await page.locator('#file-list li[data-file="footage/table.mp4"]').focus()
    await page.keyboard.press('Alt+Enter')
    await expect.poll(() => read().over?.length).toBe(2)
    const { id, from } = read().over[1]
    const laid = () => read().audio.find((a: { scene?: string; file: string }) => !a.scene && a.file.includes('table'))
    expect(laid()).toMatchObject({ start: from })
    const clip = page.locator('#part-lanes [data-lane="over"] button', { hasText: 'table' })
    await clip.scrollIntoViewIfNeeded()
    const [b, track] = [await boxOf(clip), await boxOf(page.locator('#tl-track'))]
    const film = parseFloat((await page.locator('#total').textContent())!.slice(2)) + 1 / 30
    await page.mouse.move(b.x + 3, b.y + b.height / 2)
    await page.mouse.down()
    await page.keyboard.down('Alt') // catches on nothing
    await page.mouse.move(b.x + 3 + (track.width / film) * 0.8, b.y + b.height / 2, { steps: 6 })
    await page.mouse.up()
    await page.keyboard.up('Alt')
    await expect.poll(() => edits().over?.[id]?.start).toBeCloseTo(0.8, 1)
    await expect.poll(() => laid().from).toBeCloseTo(0.8, 1)
    expect(laid().start).toBeCloseTo(from + 0.8, 1)

    // Captions with a look.
    await page.getByRole('tab', { name: 'Captions' }).first().click()
    await page.getByRole('button', { name: /^Put captions on/ }).click()
    await expect.poll(() => read().captions).toMatchObject({ look: 'lit' })
    await page.locator('#captions-body [data-captions="box"]').click()
    await expect.poll(() => read().captions.look).toBe('box')
    await expect.poll(() => page.locator('#captions-body ol input').evaluateAll((all: HTMLInputElement[]) => all.map((i) => i.value).join(' ')), { timeout: 20_000 }).toMatch(/^Good morning\. This is Lumon,.*Good morning\./)
    const made = [text('project.json'), text('edits.json')]

    // A speed's voice someone threw away is made again for the Export.
    const paced = join(dir, '.kapecut/paced')
    await expect.poll(() => existsSync(paced) && readdirSync(paced).length, { timeout: 20_000 }).toBeTruthy()
    rmSync(paced, { recursive: true })

    const total = Math.round((parseFloat((await page.locator('#total').textContent())!.slice(2)) + 1 / 30) * 30)
    expect(total).toBeGreaterThan(300)
    const frames = Array.from({ length: Math.ceil(total / 5) }, (_, i) => i * 5)
    const seen = await onStage(page, frames)
    if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, 'mixed.png') })
    await page.locator('#resolution').selectOption('720p')
    await page.locator('#export').click()
    await expect(page.locator('#export-status')).toHaveText(/^Exported /, { timeout: 150_000 })
    expect(ffmpeg('-i', out, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'gray', '-').length).toBe(720 * 1280)
    const raw = ffmpeg('-i', out, '-vf', `select=not(mod(n\\,5)),scale=${SMALL.w}:${SMALL.h}:flags=area:in_color_matrix=bt709:in_range=tv`, '-fps_mode', 'passthrough', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-')
    const size = SMALL.w * SMALL.h * 3
    expect(raw.length).toBe(size * frames.length)
    const offs = frames.map((_, i) => seen[i].reduce((sum, v, p) => sum + Math.abs(v - raw[i * size + p]), 0) / size)
    if (process.env.SHOTS) {
      copyFileSync(out, join(process.env.SHOTS, 'mixed.mp4'))
      writeFileSync(join(process.env.SHOTS, 'project.json'), made[0])
      console.log(frames.map((f, i) => `${f}: ${offs[i].toFixed(1)}`).join(', '))
    }
    expect(Math.max(...offs), frames.map((f, i) => `${f}: ${offs[i].toFixed(1)}`).join(', ')).toBeLessThan(5)
    // The street's voice is in it, higher than nothing: at twice its speed, from where the street begins.
    const heard = ffmpeg('-ss', '7', '-t', '0.5', '-i', out, '-ac', '1', '-f', 's16le', '-')
    expect(Math.max(...Array.from({ length: heard.length / 2 }, (_, i) => Math.abs(heard.readInt16LE(i * 2))))).toBeGreaterThan(1000)

    // All the way back, and all the way forward: the same files at each step.
    const both = () => [text('project.json'), text('edits.json')]
    const press = async (name: string) => {
      const before = both().join()
      await page.locator(name).click()
      await expect.poll(() => both().join(), { message: `${name} changed nothing` }).not.toBe(before)
      await page.waitForTimeout(250) // both files, when it is one step over two
      return both()
    }
    expect(both()).toEqual(made)
    const back = [both()]
    while (await page.locator('#undo').isEnabled()) back.push(await press('#undo'))
    expect(back.length).toBeGreaterThan(12)
    for (const want of back.slice(0, -1).reverse()) expect((await press('#redo')).map((s) => JSON.parse(s || '{}'))).toEqual(want.map((s) => JSON.parse(s || '{}')))
    await expect(page.locator('#redo')).toBeDisabled()
    expect(both()).toEqual(made)

    // Replay build, to its end by itself.
    await page.locator('#stage-well').focus()
    await page.keyboard.press('r')
    await expect(page.locator('#replay-stage .key')).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(page.locator('#main')).toHaveAttribute('data-replay', 'play', { timeout: 30_000 })
    if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, 'mixed-replay.png') })
    await expect(page.locator('#main')).not.toHaveAttribute('data-replay', { timeout: 60_000 })
    expect(both()).toEqual(made)
    expect(errors).toEqual([])
  } finally {
    await app.close()
    await speech.close()
    rmSync(dir, { recursive: true, force: true, maxRetries: 10 })
  }
})
