import { expect, test, type Page } from '@playwright/test'
import { answerSave, launch } from './launch'
import { crewTab, pick } from './menu'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const BITS = 13 // of a Scene time in ms, then one for which Scene it is
// Draws its own Scene time as black and white columns, so any picture of it, from the Stage or out of an MP4, says which moment it is.
const sceneHtml = (id: 0 | 1, total: number, w: number, h: number, more = '') => `<canvas id="c"></canvas><script>
  const k = Number(new URLSearchParams(location.search).get('scale') ?? 1)
  const c = document.getElementById('c')
  c.width = 2 * Math.round((${w} * k) / 2)
  c.height = 2 * Math.round((${h} * k) / 2)
  const g = c.getContext('2d')
  window.TOTAL = ${total}
  ${more}
  window.renderAt = (t) => {
    const code = Math.round(t * 1000) * 2 + ${id}
    for (let i = 0; i <= ${BITS}; i++) {
      g.fillStyle = (code >> i) & 1 ? '#fff' : '#000'
      g.fillRect(Math.round((i * c.width) / ${BITS + 1}), 0, c.width, c.height)
    }
  }
</script>`
/** [Scene, ms of Scene time] from the brightness in the middle of each column. */
const read = (columns: number[]) => {
  const code = columns.reduce((n, v, i) => n + (v > 128 ? 2 ** i : 0), 0)
  return [code % 2, Math.floor(code / 2)]
}

const CUT = { file: 'a.html', from: 0.4, to: 1.3, speed: 1.5 } // 0.6 s
const HELD = { file: 'b.html', hold: 0.7, length: 0.2 }
const OFF = { file: 'b.html', off: true }
const FILM = [{ file: 'a.html', to: 0.31 }, CUT, OFF, HELD, 'b.html', { file: 'a.html', from: 1.7, speed: 0.33 }]

function project(scenes: unknown[], { w = 320, h = 240, a = 2, more = '' } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'kapecut-e2e-'))
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ size: { w, h }, fps: 30, scenes }))
  writeFileSync(join(dir, 'a.html'), sceneHtml(0, a, w, h, more))
  writeFileSync(join(dir, 'b.html'), sceneHtml(1, 1, w, h))
  return dir
}
const scenesOf = (dir: string) => JSON.parse(readFileSync(join(dir, 'project.json'), 'utf8')).scenes

/** Every Frame of the film as the Stage shows it, a seek each. */
const onStage = (page: Page, frames: number) =>
  page.evaluate(async ([frames, columns]) => {
    const scrub = document.getElementById('scrub') as HTMLInputElement
    const out: number[][] = []
    for (let f = 0; f < frames; f++) {
      Object.assign(scrub, { step: 'any', max: String(frames) }) // its own steps round the last Frame down; the seek clamps
      scrub.value = String(f / 30)
      scrub.dispatchEvent(new Event('input'))
      await new Promise((r) => setTimeout(r)) // the next Scene's page shows once it has drawn
      const c = document.querySelector<HTMLIFrameElement>('iframe.current')!.contentDocument!.querySelector('canvas')!
      const g = c.getContext('2d')!
      out.push(Array.from({ length: columns }, (_, i) => g.getImageData(Math.floor(((i + 0.5) * c.width) / columns), c.height >> 1, 1, 1).data[0]))
    }
    return out
  }, [frames, BITS + 1] as const)

/** Every Frame of an MP4 `w` wide, the same way. */
function inFile(out: string, w: number) {
  const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', out, '-vf', 'crop=iw:2:0:ih/2', '-f', 'rawvideo', '-pix_fmt', 'gray', '-'], { timeout: 60_000, maxBuffer: 1 << 28 })
  return Array.from({ length: raw.length / (w * 2) }, (_, n) => Array.from({ length: BITS + 1 }, (_, i) => raw[n * w * 2 + Math.floor(((i + 0.5) * w) / (BITS + 1))]))
}

// At the Design size the viewer's own pages draw the Export; at any other a page of its own does.
for (const [where, w, h, exported] of [['the Design size', 1080, 1080, 1080], ['another size', 320, 240, 1440]] as const)
  test(`Stage and Export show the same picture on every Frame of a film with every kind of Strip (${where})`, async () => {
    const dir = project(FILM, { w, h })
    const out = join(mkdtempSync(join(tmpdir(), 'kapecut-out-')), 'out.mp4')
    const { app, page } = await launch({ project: dir, onLaunch: answerSave(out) })
    try {
      await expect(page.locator('iframe[data-scene]')).toHaveCount(2) // a page a Scene, however many Strips
      const frames = 10 + 18 + 6 + 30 + 28 // 0.31 s, 0.9 s at 1.5x, 0.2 s, 1 s, 0.3 s at 0.33x: 27.3 Frames
      await expect(page.locator('#total')).toHaveText(`/ ${((frames - 1) / 30).toFixed(2)}s`)
      const stage = (await onStage(page, frames)).map(read)
      const ms = (from: number, n: number, speed = 1) => Array.from({ length: n }, (_, k) => Math.round((from + (k / 30) * speed) * 1000))
      expect(stage).toEqual([
        ...ms(0, 10).map((t) => [0, t]), ...ms(0.4, 18, 1.5).map((t) => [0, t]), ...Array(6).fill([1, 700]), ...ms(0, 30).map((t) => [1, t]), ...ms(1.7, 28, 0.33).map((t) => [0, t]),
      ])
      await page.locator('#export').click()
      if (exported !== w) await expect(page.locator('iframe[data-export]')).toHaveCount(2)
      await expect(page.locator('#export-status')).toHaveText(/^Exported /, { timeout: 60_000 })
      expect(inFile(out, exported).map(read)).toEqual(stage)
    } finally {
      await app.close()
    }
    expect(scenesOf(dir)).toEqual(FILM) // opened, played and exported: nothing written
  })

test('at the slowest and the fastest speed the Export has the very moments the Stage shows, a new one on every Frame', async () => {
  const dir = project([{ file: 'a.html', to: 0.5, speed: 0.25 }, { file: 'a.html', hold: 0.5, length: 0.1 }, { file: 'a.html', from: 0.5, speed: 4 }], { w: 1080, h: 1080 })
  const out = join(mkdtempSync(join(tmpdir(), 'kapecut-out-')), 'out.mp4')
  const { app, page } = await launch({ project: dir, onLaunch: answerSave(out) })
  try {
    const ms = (from: number, n: number, speed: number) => Array.from({ length: n }, (_, k) => [0, Math.round((from + (k / 30) * speed) * 1000)])
    const film = [...ms(0, 60, 0.25), ...ms(0.5, 3, 0), ...ms(0.5, 12, 4)] // 1.5 s at 4x: 11.25 Frames
    await expect(page.locator('#total')).toHaveText(`/ ${((film.length - 1) / 30).toFixed(2)}s`)
    expect((await onStage(page, film.length)).map(read)).toEqual(film)
    await page.locator('#export').click()
    await expect(page.locator('#export-status')).toHaveText(/^Exported /, { timeout: 60_000 })
    expect(inFile(out, 1080).map(read)).toEqual(film)
  } finally {
    await app.close()
  }
})

test('the Timeline and the Scenes grid say what each Strip is, with a picture of what it shows, its Parts and its beats', async () => {
  const PARTS = `window.PARTS = [{ lane: 'type', label: 'early', from: 0, to: 0.3 }, { lane: 'type', label: 'word', from: 0.7, to: 1.2 }]; window.EVENTS = [{ name: 'hit', t: 1 }, { name: 'gone', t: 1.5 }]`
  const { app, page } = await launch({ project: project(['b.html', { file: 'a.html', from: 0.5, to: 1.3, speed: 2 }, HELD, OFF, 'b.html'], { more: PARTS }) })
  try {
    const strips = page.locator('#strips > div')
    await expect(strips).toHaveCount(5)
    expect(await strips.evaluateAll((els) => els.map((el) => (el as HTMLElement).title))).toEqual(['b, 1.00s\nb.html', 'a, 0.40s, at 2x speed\na.html', 'b, 0.20s, holds one moment\nb.html', 'b, 1.00s, turned off\nb.html', 'b, 1.00s\nb.html'])
    await expect(page.locator('#strips .mark')).toHaveText(['2x', 'Hold'])
    await expect(strips.nth(3)).toBeVisible()
    await expect(page.locator('#scene-list .eyebrow')).toHaveText(['1.00s · 30 F', '0.40s · 12 F', '0.20s · 6 F', '1.00s · Off', '1.00s · 30 F'])
    // The middle of what each one shows.
    const thumbs = await page.locator('#scene-list img').evaluateAll((imgs: HTMLImageElement[], columns) =>
      Promise.all(imgs.map(async (img) => {
        await img.decode()
        const c = Object.assign(document.createElement('canvas'), { width: img.naturalWidth, height: img.naturalHeight })
        const g = c.getContext('2d')!
        g.drawImage(img, 0, 0)
        return Array.from({ length: columns }, (_, i) => g.getImageData(Math.floor(((i + 0.5) * c.width) / columns), c.height >> 1, 1, 1).data[0])
      })), BITS + 1)
    expect(thumbs.map(read)).toEqual([[1, 500], [0, 900], [1, 700], [1, 500], [1, 500]])
    // Only what the Strip shows: "word" from 1.1 s to 1.35 s, the beat at 1.25 s.
    const clips = page.locator('#part-lanes button')
    await expect(clips).toHaveCount(1)
    expect(await clips.first().getAttribute('title')).toBe('word, 1.10s to 1.35s')
    expect(await page.locator('#moves i').evaluateAll((els) => els.map((el) => (el as HTMLElement).title))).toEqual(['word, 1.10s', 'hit, 1.25s'])
    // Next Scene goes past the one that is off, and back.
    await page.locator('#scene-list li > button:first-child').nth(2).click()
    for (const [name, frame] of [['Next Scene', 48], ['Previous Scene', 42]] as const) {
      await pick(page, 'Scene', name)
      await expect(page.locator('#frame-no')).toHaveText(`F ${frame}`)
    }
  } finally {
    await app.close()
  }
})

test('a Note stays on its moment while the film is cut, and says so once that moment is cut out', async () => {
  const dir = project(['b.html', 'a.html'])
  const T = '2026-12-29T10:00:00.000Z'
  writeFileSync(join(dir, 'notes.json'), JSON.stringify({ version: 1, next: 2, notes: [{ n: 1, text: 'Bigger', done: false, scene: 'a.html', sceneTime: 1, time: 2, frame: 60, point: { x: 100, y: 100 }, created: T, updated: T }] }))
  const { app, page } = await launch({ project: dir })
  try {
    const row = page.locator('#note-list li')
    const jump = async (frame: number) => {
      await crewTab(page, 'Notes')
      await expect.poll(async () => (await row.locator('.jump').click(), page.locator('#frame-no').textContent())).toBe(`F ${frame}`)
      await expect(page.locator('#marks .pin')).toHaveCount(1)
    }
    const cut = (...scenes: unknown[]) => writeFileSync(join(dir, 'project.json'), JSON.stringify({ size: { w: 320, h: 240 }, fps: 30, scenes }))
    await jump(60)
    cut({ file: 'a.html', from: 0.5, speed: 2 }, 'b.html')
    await jump(7) // 0.25 s in: the Frame that covers it
    await expect(row).not.toHaveClass(/flagged/)
    cut({ file: 'a.html', to: 0.5 }, 'b.html', { file: 'a.html', from: 1.5 })
    await expect(row).toContainText('this moment is cut out')
    cut({ file: 'a.html', off: true }, 'b.html')
    await expect(row).toContainText('its Scene is turned off')
    cut('b.html', 'a.html')
    await expect(row).not.toHaveClass(/flagged/)
    await jump(60)
  } finally {
    await app.close()
  }
})

test('a Scene that got shorter than its Strip still opens and says so; a bad entry is refused by name', async () => {
  const dir = project(['b.html', { file: 'a.html', from: 1.2, to: 1.8 }])
  const { app, page } = await launch({ project: dir })
  try {
    await expect(page.locator('#strips .badge')).toHaveCount(0)
    writeFileSync(join(dir, 'a.html'), sceneHtml(0, 1, 320, 240))
    await expect(page.locator('#scene-list .badge').nth(1)).toHaveText('Too short')
    expect(await page.locator('#strips > div').nth(1).getAttribute('title')).toContain('It should start at 1.20s, but a.html is only 1.00s long now, so it shows one Frame')
    await expect(page.locator('#scene-list .eyebrow').nth(1)).toHaveText('0.03s · 1 F')
    await expect(page.locator('.error')).toHaveCount(0)
    await expect(page.locator('#export')).toBeEnabled()
    writeFileSync(join(dir, 'project.json'), JSON.stringify({ size: { w: 320, h: 240 }, fps: 30, scenes: ['b.html', { file: 'a.html', speed: 9 }] }))
    await expect(page.locator('.error')).toContainText('Scene 2 (a.html): "speed" must be from 0.25 to 4')
  } finally {
    await app.close()
  }
})

test('reordering and deleting keep every entry whole, and a page stays while another Strip shows it', async () => {
  const dir = project(['b.html', CUT, HELD, OFF])
  const { app, page } = await launch({ project: dir })
  try {
    await page.locator('#scene-list li > button:first-child').nth(1).focus()
    await page.keyboard.press('Alt+ArrowLeft')
    await expect.poll(() => scenesOf(dir)).toEqual([CUT, 'b.html', HELD, OFF])
    await expect(page.locator('#strips > div').first()).toHaveAttribute('title', /^a, 0\.60s/)
    await page.locator('#scene-list > li').nth(1).hover()
    await page.locator('#scene-list > li').nth(1).locator('.del').click()
    await page.locator('#delete-scene-ok').click()
    await expect.poll(() => scenesOf(dir)).toEqual([CUT, HELD, OFF])
    expect(readFileSync(join(dir, 'b.html'), 'utf8')).toContain('renderAt')
  } finally {
    await app.close()
  }
})
