import { expect, test } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launch } from './launch'

// A film of five minutes with a voice and some 150 lines of captions (#156): what the page itself does for each Frame must not grow with them.
const SIZE = { w: 360, h: 640 }
const SECONDS = 300
const VOICE = 'footage/talk.voice.flac'

function longFilm() {
  const dir = join(mkdtempSync(join(tmpdir(), 'kapecut-long-')), 'Film')
  for (const d of ['footage', '.kapecut']) mkdirSync(join(dir, d), { recursive: true })
  cpSync('skills/kapecut/kc-parts.js', join(dir, 'kc-parts.js'))
  writeFileSync(join(dir, 'talk.html'), `<canvas id="c"></canvas><script src="kc-parts.js"></script><script>
    const scale = Number(new URLSearchParams(location.search).get('scale')) || 1
    const c = Object.assign(document.getElementById('c'), { width: 2 * Math.round(${SIZE.w / 2} * scale), height: 2 * Math.round(${SIZE.h / 2} * scale) })
    const g = c.getContext('2d'); g.scale(scale, scale)
    window.TOTAL = ${SECONDS}
    window.renderAt = kcParts([{ id: 'ground', lane: 'light', label: 'ground', from: 0, color: '#2f6f8f' }], (t, { ground }) => { g.fillStyle = ground.color; g.fillRect(0, 0, ${SIZE.w}, ${SIZE.h}) })
  </script>`)
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', `sine=d=${SECONDS}:f=300`, join(dir, VOICE)], { timeout: 60_000 })
  writeFileSync(join(dir, 'footage/talk.mp4'), 'x')
  const words = Array.from({ length: (SECONDS - 1) * 2 }, (_, i) => [['so', 'this', 'is', 'what', 'we', 'made', 'today,', 'and', 'more.'][i % 9], 0.3 + i * 0.5, 0.7 + i * 0.5])
  writeFileSync(join(dir, '.kapecut/footage.json'), JSON.stringify({ version: 1, clips: [{ file: 'footage/talk.mp4', voice: VOICE, name: 'talk.mp4', seconds: SECONDS, width: 90, height: 160 }] }))
  writeFileSync(join(dir, '.kapecut/words.json'), JSON.stringify({ version: 1, clips: { [VOICE]: { bytes: statSync(join(dir, VOICE)).size, words } } }))
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ size: SIZE, fps: 30, captions: { look: 'box' }, scenes: ['talk.html'], audio: [{ file: VOICE, scene: 'talk.html', volume: 1, start: 0 }] }))
  return dir
}

test('while a long film with captions plays, a Frame costs the page a few elements, not the whole window', async () => {
  const { app, page } = await launch({ project: longFilm() })
  try {
    await page.getByRole('tab', { name: 'Captions' }).first().click()
    await expect.poll(() => page.locator('#captions-body ol li').count()).toBeGreaterThan(120)
    const cdp = await app.context().newCDPSession(page)
    const restyled: number[] = []
    cdp.on('Tracing.dataCollected', ({ value }) => value.forEach((e) => e.name === 'UpdateLayoutTree' && restyled.push((e as unknown as { args: { elementCount?: number } }).args.elementCount ?? 0)))
    await page.locator('#play').click()
    await page.waitForTimeout(500)
    const frame = () => page.locator('#frame-no').textContent().then((t) => Number(t!.slice(2)))
    const from = await frame()
    await cdp.send('Tracing.start', { transferMode: 'ReportEvents', traceConfig: { includedCategories: ['devtools.timeline', 'disabled-by-default-devtools.timeline'] } })
    const first = await frame()
    await expect.poll(frame, { intervals: [50], timeout: 20_000 }).toBeGreaterThan(from + 60)
    const frames = (await frame()) - first
    const done = new Promise((r) => cdp.once('Tracing.tracingComplete', r))
    await cdp.send('Tracing.end')
    await done
    // Now and then much of the window is looked at, as when the next line of the captions begins: this is the mean. It was over 3000.
    expect(restyled.length).toBeGreaterThan(10)
    expect(restyled.reduce((a, b) => a + b, 0) / frames).toBeLessThan(150)
  } finally {
    await app.close()
  }
})

test('a line of the captions keeps what is typed in it while the film plays and the line before it is saved', async () => {
  const { app, page } = await launch({ project: longFilm() })
  try {
    await page.getByRole('tab', { name: 'Captions' }).first().click()
    const input = page.locator('#captions-body ol input')
    await expect.poll(() => input.count()).toBeGreaterThan(120)
    await page.locator('#play').click()
    await expect(page.locator('#play')).toHaveClass(/playing/)
    // The next line is typed while the first one is still being saved, as on a slow computer: its list comes anew meanwhile.
    await input.nth(2).fill('The first one,')
    await input.nth(3).click()
    await page.keyboard.press('ControlOrMeta+a')
    await page.keyboard.type('half a wo')
    await input.nth(3).evaluate((el: HTMLInputElement) => el.setSelectionRange(4, 4))
    await expect.poll(() => page.locator('#part-lanes button', { hasText: 'The first one,' }).count()).toBeGreaterThan(0)
    await page.locator('#play').evaluate((el) => (el as HTMLElement).click()) // the film plays on, the caret stays
    // Somebody else corrects a line before it, so there is another list.
    await input.nth(0).evaluate((el: HTMLInputElement) => ((el.value = 'Another,'), el.dispatchEvent(new Event('change'))))
    await expect.poll(() => page.locator('#part-lanes button', { hasText: 'Another,' }).count()).toBeGreaterThan(0)
    await expect(page.locator('#play')).toHaveClass(/playing/)
    await expect(input.nth(3)).toBeFocused()
    await expect(input.nth(3)).toHaveValue('half a wo')
    expect(await input.nth(3).evaluate((el: HTMLInputElement) => el.selectionStart)).toBe(4)
    await input.nth(3).evaluate((el: HTMLInputElement) => el.setSelectionRange(9, 9))
    await page.keyboard.type('rd')
    await page.keyboard.press('Enter')
    await expect.poll(() => page.locator('#part-lanes button', { hasText: 'half a word' }).count()).toBeGreaterThan(0)
  } finally {
    await app.close()
  }
})

test('a clip is read on when Play begins, not opened again for smaller pictures, and those are not stretched to the size of the film', async () => {
  const dir = longFilm()
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=s=180x320:r=24:d=20', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-g', '240', join(dir, 'footage/talk.mp4')], { timeout: 60_000 })
  const size = { w: 1080, h: 1920 }
  writeFileSync(join(dir, 'talk.html'), `<canvas id="c"></canvas><script>
    const scale = Number(new URLSearchParams(location.search).get('scale')) || 1
    const c = Object.assign(document.getElementById('c'), { width: 2 * Math.round(${size.w / 2} * scale), height: 2 * Math.round(${size.h / 2} * scale) })
    const g = c.getContext('2d'), clip = parent.kapecutVideo(new URL('footage/talk.mp4', location.href).href)
    window.TOTAL = 20
    window.renderAt = async (t) => {
      const picture = await clip.frameAt(t)
      for (const end = performance.now() + 20; performance.now() < end; ); // too heavy to be drawn in time, so it has pictures
      g.drawImage(picture, 0, 0, c.width, c.height)
    }
  </script>`)
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ size, fps: 30, scenes: ['talk.html'] }))
  const { app, page } = await launch({ project: dir })
  try {
    await app.evaluate(({ app, webContents }) => {
      const scales = ((globalThis as any).scales = [] as number[])
      const look = (c: Electron.WebContents) => c.on('did-start-navigation', ({ url }) => void (/\/page-\d+\//.test(url) && scales.push(Number(new URL(url).searchParams.get('scale')))))
      webContents.getAllWebContents().forEach(look)
      app.on('web-contents-created', (_e, c) => look(c))
    })
    await page.locator('#scrub').evaluate((el: HTMLInputElement) => ((el.value = '5'), el.dispatchEvent(new Event('input')))) // a hidden window that was open already draws its next page for it
    await page.waitForTimeout(1000)
    await page.locator('#play').click()
    const over = page.locator('#stage-join')
    await expect(over).toBeVisible()
    const seen = await over.evaluate((el: HTMLCanvasElement) => {
      const [own, scene] = [el.getBoundingClientRect(), document.querySelector('.stage iframe.current')!.getBoundingClientRect()]
      return { width: el.width, off: Math.max(Math.abs(own.width - scene.width), Math.abs(own.height - scene.height), Math.abs(own.x - scene.x), Math.abs(own.y - scene.y)) }
    })
    expect(seen.width).toBeLessThan(size.w / 2)
    expect(seen.off).toBeLessThan(0.5)
    await page.waitForTimeout(1500)
    expect((await app.evaluate(() => (globalThis as any).scales as number[])).filter((scale) => scale < 0.35)).toEqual([]) // 0.4 for a usual one, 0.27 for a smaller
    await page.locator('#play').click()
    await expect(over).toBeHidden()
  } finally {
    await app.close()
  }
})
