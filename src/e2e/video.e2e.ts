import { expect, test, type Page } from '@playwright/test'
import { answerSave, launch } from './launch'
import { scenePixel } from './scene-pixel'
import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// Video picture n is pure red, green or blue for n % 3 = 0, 1, 2. The channel a pixel shows, or -1 for anything else (the
// colour space round trip dims pure green to about 213, so no exact match).
const channel = (px: number[]) => (px.filter((v) => v > 150).length === 1 && px.every((v) => v > 150 || v < 60) ? px.findIndex((v) => v > 150) : -1)
const ffmpeg = (args: string[]) => execFileSync('ffmpeg', ['-v', 'error', ...args], { timeout: 60_000, maxBuffer: 1 << 26 })
const PICTURES = 150 // 5 s at 30 fps, a keyframe every 30, so a jump restarts mid-file

// A Project in a temp folder whose one Scene of `total` seconds draws video.mp4 full canvas.
function videoProject(total: number, rate = 30) {
  const dir = mkdtempSync(join(tmpdir(), 'kapecut-e2e-'))
  const colour = (c: number) => `if(eq(mod(N\\,3)\\,${c})\\,255\\,0)`
  ffmpeg(['-f', 'lavfi', '-i', `color=c=black:s=64x64:r=${rate}:d=${PICTURES / rate}`, '-vf', `format=rgb24,geq=r='${colour(0)}':g='${colour(1)}':b='${colour(2)}'`,
    '-c:v', 'libx264', '-g', '30', '-pix_fmt', 'yuv420p', join(dir, 'video.mp4')])
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ size: { w: 320, h: 240 }, fps: 30, scenes: ['one.html'] }))
  writeFileSync(
    join(dir, 'one.html'),
    `<canvas id="c"></canvas><script src="/kc-video.js"></script><script>
      const k = Number(new URLSearchParams(location.search).get('scale') ?? 1)
      const c = document.getElementById('c')
      c.width = 2 * Math.round((320 * k) / 2)
      c.height = 2 * Math.round((240 * k) / 2)
      const g = c.getContext('2d')
      const video = (window.video = kcVideo('video.mp4'))
      window.TOTAL = ${total}
      window.ready = video.ready
      window.renderAt = async (t) => g.drawImage(await video.frameAt(t), 0, 0, c.width, c.height)
    </script>`,
  )
  return dir
}

const seek = (page: Page, f: number) =>
  page.locator('#scrub').evaluate((el: HTMLInputElement, t) => ((el.value = String(t)), el.dispatchEvent(new Event('input'))), f / 30)

test('a Scene drawing a Video file through kc-video.js exports its picture at every Frame, then holds the last', async () => {
  const dir = videoProject(5.5) // its last 15 Frames run past the video's end
  const out = join(mkdtempSync(join(tmpdir(), 'kapecut-e2e-out-')), 'out.mp4')
  try {
    const { app, page } = await launch({ project: dir, onLaunch: answerSave(out) })
    await page.locator('#export').click()
    await expect(page.locator('#export-status')).toHaveText(/^Exported /, { timeout: 60_000 })
    await app.close()
    // [r, g, b] of the top-left pixel of every Frame, in one pass.
    const raw = ffmpeg(['-i', out, '-vf', 'crop=2:2:0:0', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'])
    const frames = Array.from({ length: raw.length / 12 }, (_, n) => [...raw.subarray(n * 12, n * 12 + 3)])
    expect(frames).toHaveLength(165)
    frames.forEach((px, n) => expect(channel(px), `Frame ${n}: ${px}`).toBe(Math.min(n, PICTURES - 1) % 3))
  } finally {
    rmSync(dir, { recursive: true, force: true })
    rmSync(join(out, '..'), { recursive: true, force: true })
  }
})

test('a clip at another rate than the film shows the picture nearest to each Frame, on the Stage and in the Export', async () => {
  const dir = videoProject(0.5, 25)
  // Picture n starts at 40 n ms, Frame f at 33.3 f ms. Frame 3, at 100 ms, is as far from 80 as from 120: the earlier one.
  const pictures = [0, 1, 2, 2, 3, 4, 5, 6, 7, 7, 8, 9, 10, 11, 12]
  const out = join(mkdtempSync(join(tmpdir(), 'kapecut-e2e-out-')), 'out.mp4')
  try {
    const { app, page } = await launch({ project: dir, onLaunch: answerSave(out) })
    for (const [f, n] of pictures.entries()) {
      await seek(page, f)
      await expect.poll(async () => channel((await scenePixel(page)) ?? []), `F ${f}`).toBe(n % 3)
    }
    await page.locator('#export').click()
    await expect(page.locator('#export-status')).toHaveText(/^Exported /, { timeout: 60_000 })
    await app.close()
    const raw = ffmpeg(['-i', out, '-vf', 'crop=2:2:0:0', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'])
    expect(Array.from({ length: raw.length / 12 }, (_, f) => channel([...raw.subarray(f * 12, f * 12 + 3)]))).toEqual(pictures.map((n) => n % 3))
  } finally {
    rmSync(dir, { recursive: true, force: true })
    rmSync(join(out, '..'), { recursive: true, force: true })
  }
})

test('a Video file keeps to Scene time in a sped up, a slowed and a held Strip, on the Stage and in the Export (ADR 0013)', async () => {
  const dir = videoProject(5.5)
  const file = 'one.html'
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ size: { w: 320, h: 240 }, fps: 30, scenes: [{ file, from: 4, to: 4.4, speed: 2 }, { file, hold: 1 / 30, length: 0.1 }, { file, from: 1, to: 1.1, speed: 0.5 }] }))
  const pictures = [120, 122, 124, 126, 128, 130, 1, 1, 1, 30, 30, 31, 31, 32, 32]
  const out = join(mkdtempSync(join(tmpdir(), 'kapecut-e2e-out-')), 'out.mp4')
  try {
    const { app, page } = await launch({ project: dir, onLaunch: answerSave(out) })
    for (const [f, n] of pictures.entries()) {
      await seek(page, f)
      await expect.poll(async () => channel((await scenePixel(page)) ?? []), `F ${f}`).toBe(n % 3)
    }
    await page.locator('#export').click()
    await expect(page.locator('#export-status')).toHaveText(/^Exported /, { timeout: 60_000 })
    await app.close()
    const raw = ffmpeg(['-i', out, '-vf', 'crop=2:2:0:0', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'])
    expect(Array.from({ length: raw.length / 12 }, (_, n) => channel([...raw.subarray(n * 12, n * 12 + 3)]))).toEqual(pictures.map((n) => n % 3))
  } finally {
    rmSync(dir, { recursive: true, force: true })
    rmSync(join(out, '..'), { recursive: true, force: true })
  }
})

test('the viewer draws the Video file picture at a scrubbed time: forward, a jump past 3 s, back, past the end', async () => {
  const dir = videoProject(5.5)
  try {
    const { app, page } = await launch({ project: dir })
    for (const f of [20, 4, 140, 29, 0, 160, 13]) {
      await seek(page, f)
      await expect(page.locator('#frame-no')).toHaveText(`F ${f}`)
      await expect.poll(async () => channel((await scenePixel(page)) ?? []), `F ${f}`).toBe(Math.min(f, PICTURES - 1) % 3)
    }
    await app.close()
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('a Video file stored on its side with a rotation tag draws upright and reports its upright size', async () => {
  const dir = videoProject(1)
  // Stored 64x32, left half red, right half blue, tagged to show turned a quarter: upright it is 32x64, one colour over the other.
  const flat = join(dir, 'flat.mp4')
  ffmpeg(['-f', 'lavfi', '-i', 'color=c=red:s=32x32:d=1[a];color=c=blue:s=32x32:d=1[b];[a][b]hstack', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', flat])
  ffmpeg(['-y', '-display_rotation', '90', '-i', flat, '-c', 'copy', join(dir, 'video.mp4')])
  try {
    const { app, page } = await launch({ project: dir })
    const scene = page.frameLocator('iframe.current').locator('#c')
    await expect.poll(() => scene.evaluate(() => [(window as any).video.width, (window as any).video.height]).catch(() => null)).toEqual([32, 64])
    const at = async (x: number, y: number) =>
      channel(await scene.evaluate((c: HTMLCanvasElement, [x, y]) => Array.from(c.getContext('2d')!.getImageData(x, y, 1, 1).data.slice(0, 3)), [x, y]))
    // Upright, red and blue sit one above the other: top and bottom rows differ, left and right match.
    await expect.poll(async () => [await at(10, 10), await at(310, 10), await at(10, 230)].join()).toMatch(/^(0,0,2|2,2,0)$/)
    await app.close()
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('a film of many clips holds few decoders, and each clip still shows its exact picture after its decoder was let go (#150)', async () => {
  const dir = videoProject(5)
  const page0 = readFileSync(join(dir, 'one.html'), 'utf8')
  const scenes = Array.from({ length: 12 }, (_, i) => `clip-${i}.html`)
  for (const [i, file] of scenes.entries()) {
    copyFileSync(join(dir, 'video.mp4'), join(dir, `video-${i}.mp4`))
    writeFileSync(join(dir, file), page0.replace('video.mp4', `video-${i}.mp4`))
  }
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ size: { w: 320, h: 240 }, fps: 30, scenes }))
  try {
    const { app, page } = await launch({ project: dir })
    await app.context().addInitScript(() => {
      if (top !== window) return
      const alive = ((window as any).alive = new Set())
      const Real = VideoDecoder
      window.VideoDecoder = class extends Real {
        constructor(init: VideoDecoderInit) {
          super(init)
          alive.add(this)
        }
        close() {
          alive.delete(this)
          super.close()
        }
      }
    })
    await page.reload()
    await expect(page.locator('#export')).toBeEnabled({ timeout: 15_000 })
    const alive = () => page.evaluate(() => (window as any).alive.size as number)
    await expect.poll(alive, { timeout: 15_000 }).toBeLessThanOrEqual(4)
    for (const [scene, f] of [[0, 20], [5, 4], [11, 140], [3, 61], [8, 100], [6, 7], [0, 20], [5, 5], [11, 139]]) {
      await seek(page, scene * 150 + f)
      await expect(page.locator('#frame-no')).toHaveText(`F ${scene * 150 + f}`)
      await expect.poll(async () => channel((await scenePixel(page)) ?? []), `Scene ${scene}, F ${f}`).toBe(f % 3)
    }
    await expect.poll(alive, { timeout: 15_000 }).toBeLessThanOrEqual(4)
    await app.close()
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('a Scene that shows six clips at once keeps all their decoders while it plays (#150)', async () => {
  const dir = videoProject(5)
  const files = Array.from({ length: 6 }, (_, i) => `video-${i}.mp4`)
  for (const file of files) copyFileSync(join(dir, 'video.mp4'), join(dir, file))
  const page0 = readFileSync(join(dir, 'one.html'), 'utf8')
  writeFileSync(
    join(dir, 'one.html'),
    page0
      .replace(`const video = (window.video = kcVideo('video.mp4'))`, `const videos = ${JSON.stringify(files)}.map((f) => kcVideo(f))`)
      .replace('window.ready = video.ready', 'window.ready = Promise.all(videos.map((v) => v.ready))')
      .replace(/window\.renderAt = .*/, 'window.renderAt = async (t) => (await Promise.all(videos.map((v) => v.frameAt(t)))).forEach((pic, i) => g.drawImage(pic, (i * c.width) / 6, 0, c.width / 6, c.height))'),
  )
  try {
    const { app, page } = await launch({ project: dir })
    await page.evaluate(() => {
      const Real = VideoDecoder
      ;(window as any).made = 0
      window.VideoDecoder = class extends Real {
        constructor(init: VideoDecoderInit) {
          super(init)
          ;(window as any).made++
        }
      }
    })
    await page.locator('#play').click()
    await expect.poll(async () => Number(/\d+/.exec((await page.locator('#frame-no').textContent()) ?? '')?.[0]), { timeout: 15_000 }).toBeGreaterThan(60)
    // Each begins once more at most, as the film opened with more than are kept.
    expect(await page.evaluate(() => (window as any).made as number)).toBeLessThanOrEqual(12)
    await app.close()
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
