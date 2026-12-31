import { expect, test, type Page } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { boxOf } from './box'
import { answerSave, launch } from './launch'

// A whole film with no AI connected, by mouse and keys only (ADR 0031): three clips, two photos, a song, a title, words and a logo over all of it; exported, and each Frame looked at is the one that played.
const ffmpeg = (...args: string[]) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args], { timeout: 120_000, maxBuffer: 1 << 29 })
let media = ''
const at = (name: string) => join(media, name)
test.beforeAll(() => {
  media = mkdtempSync(join(tmpdir(), 'kapecut-film-media-'))
  const clip = (name: string, from: string, size: string, seconds: number, rate: number, tone?: number) =>
    ffmpeg('-f', 'lavfi', '-i', `${from}:s=${size}:r=${rate}:d=${seconds}`, ...(tone ? ['-f', 'lavfi', '-i', `sine=f=${tone}:d=${seconds}`] : []), '-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', at(name))
  clip('beach.mp4', 'gradients=c0=0x2a6f97:c1=0xe9c46a:c2=0x264653:n=3:speed=0.02:seed=3', '1920x1080', 8, 30, 330)
  clip('street.mp4', 'gradients=c0=0x9b2226:c1=0xee9b00:c2=0x001219:n=3:speed=0.03:seed=5', '1080x1920', 7, 60, 440)
  clip('table.mp4', 'gradients=c0=0x606c38:c1=0xfefae0:c2=0x283618:n=3:speed=0.02:seed=8', '1280x720', 6, 25)
  ffmpeg('-f', 'lavfi', '-i', 'gradients=c0=0x7f5539:c1=0xede0d4:s=1600x1200:n=2:seed=2:d=1', '-frames:v', '1', at('cup.jpg'))
  ffmpeg('-f', 'lavfi', '-i', 'gradients=c0=0x3d405b:c1=0xf2cc8f:s=1200x1600:n=2:seed=4:d=1', '-frames:v', '1', at('window.png'))
  ffmpeg('-f', 'lavfi', '-i', 'color=0xf4a261:s=300x300:d=1,format=rgba,geq=r=r(X\\,Y):g=g(X\\,Y):b=b(X\\,Y):a=if(lt(hypot(X-150\\,Y-150)\\,140)\\,255\\,0)', '-frames:v', '1', at('logo.png'))
  ffmpeg('-f', 'lavfi', '-i', 'sine=f=196:d=40', '-af', 'tremolo=f=2:d=0.7', at('song.wav'))
})
test.afterAll(() => rmSync(media, { recursive: true, force: true, maxRetries: 10 }))

async function dropOn(page: Page, target: string, names: string[], where?: { x: number; y: number }) {
  await page.evaluate(() => document.body.append(Object.assign(document.createElement('input'), { type: 'file', multiple: true, id: 'e2e-files', hidden: true })))
  await page.locator('#e2e-files').setInputFiles(names.map(at))
  await page.evaluate(([target, where]) => {
    const input = document.querySelector<HTMLInputElement>('#e2e-files')!
    const dataTransfer = new DataTransfer()
    for (const f of input.files!) dataTransfer.items.add(f)
    input.remove()
    const el = document.querySelector(target as string)!
    for (const type of ['dragover', 'drop']) el.dispatchEvent(new DragEvent(type, { dataTransfer, clientX: where?.x ?? 0, clientY: where?.y ?? 0, bubbles: true, cancelable: true }))
  }, [target, where] as const)
}
const seek = (page: Page, t: number) => page.locator('#scrub').evaluate((el: HTMLInputElement, t) => ((el.step = 'any'), (el.value = String(t)), el.dispatchEvent(new Event('input'))), t)
const SMALL = { w: 54, h: 96 }

test('a film of three clips, two photos, a song, a title, words and a logo is made by hand and exported as it was seen', async () => {
  test.setTimeout(240_000)
  const dir = mkdtempSync(join(tmpdir(), 'kapecut-film-'))
  const out = join(dir, 'film.mp4')
  const read = (file = 'project.json') => JSON.parse(readFileSync(join(dir, file), 'utf8'))
  const { app, page } = await launch({ project: dir, waitForExport: false, onLaunch: answerSave(out) })
  const shot = async (name: string) => void (process.env.SHOTS && (await page.screenshot({ path: join(process.env.SHOTS, `${name}.png`) })))
  try {
    await page.getByRole('button', { name: /^Edit it myself/ }).click({ timeout: 15_000 })
    await expect(page.locator('.set-up h2')).toHaveText('What film do you want to make?')
    await dropOn(page, '#timeline', ['beach.mp4', 'cup.jpg', 'street.mp4', 'window.png', 'table.mp4', 'song.wav'])
    await expect(page.locator('#export')).toBeEnabled({ timeout: 90_000 })
    await expect.poll(() => read().scenes.length, { timeout: 30_000 }).toBe(5)

    // The street plays at 1.5 times its speed, and its voice goes along.
    const strip = (i: number) => page.locator('#strips > *').nth(i)
    await strip(2).click()
    await page.keyboard.press('Shift+F')
    await page.locator('#speed-pop input').fill('1.5')
    await page.keyboard.press('Enter')
    await expect.poll(() => read().scenes[2]).toMatchObject({ speed: 1.5 })
    expect(read().audio.find((a: { file: string }) => a.file.includes('street'))).toMatchObject({ paced: true })

    // The photo moves slowly.
    await strip(1).click()
    await seek(page, 9)
    await page.locator('#part-stage').click()
    await page.locator('#part-controls').getByRole('group', { name: 'Moves', exact: true }).getByRole('button', { name: 'Closer', exact: true }).click()

    // A title from the start, words later, a logo over the whole film.
    await seek(page, 0)
    await page.getByRole('tab', { name: 'Words' }).first().click()
    await page.locator('#words-looks button[data-look="title-line"]').click()
    await expect.poll(() => read().over?.length).toBe(1)
    await page.locator('#part-controls textarea').first().fill('Slow Sunday\nA film made by hand')
    await page.locator('#part-controls textarea').first().press('Tab')
    await seek(page, 10)
    await page.locator('#words-looks button[data-look="hook"]').click()
    await expect.poll(() => read().over?.length).toBe(2)
    await seek(page, 0)
    const stage = await boxOf(page.locator('#stage'))
    await dropOn(page, '#stage-well', ['logo.png'], { x: stage.x + stage.width * 0.82, y: stage.y + stage.height * 0.12 })
    await expect.poll(() => read().over?.length, { timeout: 30_000 }).toBe(3)
    const logo = read().over[2]
    expect(logo).toMatchObject({ kind: 'picture', from: 0 })
    await page.locator('#part-controls').getByRole('button', { name: 'Whole film' }).click()
    const total = Number((await page.locator('#total').textContent())!.match(/[\d.]+/)![0])
    expect(total).toBeGreaterThan(20)
    expect(total).toBeLessThan(31)
    await expect.poll(() => (read('edits.json').scenes.over?.[logo.id]?.to ?? logo.to)).toBeGreaterThan(total - 0.2)

    await seek(page, 1.6)
    await page.waitForTimeout(400)
    await shot('film-dark')
    await page.emulateMedia({ colorScheme: 'light' })
    await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'light'))
    await page.waitForTimeout(200)
    await shot('film-light')

    // Each of these Frames as the Stage has it: the Scene, and over it what lies over the film.
    const frames = Array.from({ length: 14 }, (_, i) => 5 + i * 50).filter((f) => f < total * 30)
    const seen = await page.evaluate(async ([frames, { w, h }]) => {
      const scrub = document.getElementById('scrub') as HTMLInputElement
      const list: number[][] = []
      for (const f of frames) {
        Object.assign(scrub, { step: 'any', value: String(f / 30) })
        scrub.dispatchEvent(new Event('input'))
        await new Promise((r) => setTimeout(r, 500))
        const [scene, over] = ['current', 'over'].map((name) => document.querySelector<HTMLIFrameElement>(`.stage iframe.${name}`)!.contentDocument!.querySelector('canvas')!)
        const [W, H] = [scene.width, scene.height]
        const g = Object.assign(document.createElement('canvas'), { width: W, height: H }).getContext('2d', { willReadFrequently: true })!
        for (const c of [scene, over]) g.drawImage(c, 0, 0, W, H)
        // Made small as ffmpeg does it below, each pixel the mean of those it stands for: a canvas leaves some out, and letters get ragged.
        const [from, sum, n] = [g.getImageData(0, 0, W, H).data, new Float64Array(w * h * 3), new Float64Array(w * h)]
        for (let y = 0; y < H; y++)
          for (let x = 0; x < W; x++) {
            const to = Math.floor((y * h) / H) * w + Math.floor((x * w) / W)
            n[to]++
            for (let c = 0; c < 3; c++) sum[to * 3 + c] += from[(y * W + x) * 4 + c]
          }
        list.push([...sum].map((v, i) => v / n[Math.floor(i / 3)]))
      }
      return list
    }, [frames, SMALL] as const)
    await page.locator('#export').click()
    await expect(page.locator('#export-status')).toHaveText(/^Exported /, { timeout: 150_000 })
    const raw = ffmpeg('-i', out, '-vf', `select=${frames.map((f) => `eq(n\\,${f})`).join('+')},scale=${SMALL.w}:${SMALL.h}:flags=area`, '-fps_mode', 'passthrough', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-')
    const size = SMALL.w * SMALL.h * 3
    expect(raw.length).toBe(size * frames.length)
    const offs = frames.map((_, i) => seen[i].reduce((sum, v, p) => sum + Math.abs(v - raw[i * size + p]), 0) / size)
    if (process.env.SHOTS) {
      writeFileSync(join(process.env.SHOTS, 'seen.rgb'), Buffer.from(seen.flat()))
      writeFileSync(join(process.env.SHOTS, 'exported.rgb'), raw)
      copyFileSync(out, join(process.env.SHOTS, 'hand-film.mp4'))
      console.log(frames.map((f, i) => `${f}: ${offs[i].toFixed(2)}`).join(', '))
    }
    for (const [i, f] of frames.entries()) expect(offs[i], `Frame ${f}`).toBeLessThan(4)
    // It has sound: the song all through.
    const loud = ffmpeg('-i', out, '-ac', '1', '-ar', '8000', '-f', 's16le', '-')
    expect(loud.length / 16_000).toBeGreaterThan(total - 0.3)
  } finally {
    await app.close()
    rmSync(dir, { recursive: true, force: true, maxRetries: 10 })
  }
})
