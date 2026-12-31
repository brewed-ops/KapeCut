import { expect, test, type Page } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { appendFileSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join, resolve } from 'node:path'
import { launch } from './launch'
import { fakeAgent } from './fake-agent'
import { lookAtReplay, sawLive, watchLive } from './pointing'
import { wav } from './wav'

// The tip of an arrow that rests or works is on what it is named for (docs/design/editor-by-hand.md, 3), in every window and every shape of film.
const SHAPES = { wide: { w: 1920, h: 1080 }, tall: { w: 1080, h: 1920 }, square: { w: 1080, h: 1080 } }
const WINDOWS = [{ width: 1000, height: 600 }, { width: 1440, height: 900 }, { width: 1920, height: 1080 }]
type Shape = keyof typeof SHAPES
type Size = (typeof SHAPES)[Shape]

const WORDS = [['pour', '#6b2f1f', 1.8], ['steam', '#1f5a44', 1.6], ['cup', '#f0a726', 1.7], ['counter', '#2a4b7c', 1.5], ['open', '#c8502c', 2]] as const
/** A Scene as an AI writes it: its Parts by name, and a page of code about them. */
const page = (word: string, ink: string, total: number, { w, h }: Size) => `<!doctype html>
<canvas id="c" width="${w}" height="${h}"></canvas>
<script>
const g = document.getElementById('c').getContext('2d')
window.TOTAL = ${total}
window.PARTS = [
  { id: 'glow', lane: 'light', label: '${word} glow', from: 0, to: ${total}, color: '${ink}' },
  { id: 'title', lane: 'type', label: '${word}', from: 0.1, to: ${total * 0.8}, ease: 'pop', box: { x: ${w * 0.09}, y: ${h * 0.35}, w: ${w * 0.72}, h: ${h * 0.12} } },
  { id: 'line', lane: 'type', label: 'second line', from: ${total * 0.45}, to: ${total}, box: { x: ${w * 0.1}, y: ${h * 0.6}, w: ${w * 0.4}, h: ${h * 0.1} } },
  { id: 'cup', lane: 'layout', label: 'a cup', from: 0.3, to: ${total - 0.1}, ease: 'settle', box: { x: ${w * 0.6}, y: ${h * 0.6}, w: ${w * 0.3}, h: ${h * 0.25} } },
  { id: 'push', lane: 'camera', label: 'push in', from: 0, to: ${total * 0.6}, ease: 'settle' },
]
window.EVENTS = [{ name: 'hit', t: 0.1 }, { name: 'out', t: ${total * 0.8} }]
const glow = (t) => { g.fillStyle = '${ink}'; g.fillRect(0, 0, ${w}, ${h}) }
const title = (t) => { g.fillStyle = '#fff'; g.fillRect(${w * 0.09}, ${h * 0.35}, ${w * 0.72}, ${h * 0.12}) }
const line = (t) => g.fillRect(${w * 0.1}, ${h * 0.6}, ${w * 0.4}, ${h * 0.1})
const cup = (t) => g.fillRect(${w * 0.6}, ${h * 0.6}, ${w * 0.3}, ${h * 0.25})
window.renderAt = (t) => {
  glow(t)
  title(t)
  if (t > ${total * 0.45}) line(t)
  if (t > 0.3) cup(t)
}
</script>
`
async function byAi(size: Size) {
  const dir = mkdtempSync(join(tmpdir(), 'kapecut-pointing-'))
  for (const [word, ink, total] of WORDS) writeFileSync(join(dir, `${word}.html`), page(word, ink, total, size))
  writeFileSync(join(dir, 'beat.wav'), wav(8))
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ name: 'Pointing', size, fps: 30, scenes: WORDS.map(([word]) => `${word}.html`), audio: [{ file: 'beat.wav', start: 0 }] }))
  return launch({ project: dir })
}
/** The same as somebody makes it with a mouse: photos and a clip dropped on the Timeline, a song, and words over them. */
async function byHand(size: Size) {
  const [dir, media] = ['film', 'media'].map((n) => mkdtempSync(join(tmpdir(), `kapecut-pointing-${n}-`)))
  const make = (name: string, ink: string, ...more: string[]) => execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', `color=${ink}:s=640x640:r=30:d=2`, ...more, join(media, name)], { timeout: 60_000 })
  make('cup.png', '0x7f5539', '-frames:v', '1')
  make('window.png', '0x3d405b', '-frames:v', '1')
  make('table.mp4', '0x606c38', '-c:v', 'libx264', '-pix_fmt', 'yuv420p')
  writeFileSync(join(media, 'song.wav'), wav(8))
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ name: 'By hand', size, fps: 30, scenes: [] }))
  mkdirSync(join(dir, '.kapecut'))
  writeFileSync(join(dir, '.kapecut', 'brief.json'), JSON.stringify({ version: 1, way: 'hand', notes: '' }))
  const at = await launch({ project: dir, waitForExport: false })
  const { page } = at
  await expect(page.locator('.set-up h2')).toHaveText('What film do you want to make?', { timeout: 15_000 })
  await page.evaluate(() => document.body.append(Object.assign(document.createElement('input'), { type: 'file', multiple: true, id: 'e2e-files', hidden: true })))
  await page.locator('#e2e-files').setInputFiles(['cup.png', 'table.mp4', 'window.png', 'song.wav'].map((n) => join(media, n)))
  await page.evaluate(() => {
    const dataTransfer = new DataTransfer()
    for (const f of document.querySelector<HTMLInputElement>('#e2e-files')!.files!) dataTransfer.items.add(f)
    for (const type of ['dragover', 'drop']) document.querySelector('#timeline')!.dispatchEvent(new DragEvent(type, { dataTransfer, bubbles: true, cancelable: true }))
  })
  await expect(page.locator('#strips > *')).toHaveCount(3, { timeout: 60_000 })
  await expect(page.locator('#export')).toBeEnabled({ timeout: 60_000 })
  await page.getByRole('tab', { name: 'Words' }).first().click()
  await page.locator('#words-looks button[data-look="title-line"]').click()
  await expect(page.locator('#part-lanes [data-lane="over"] button')).toHaveCount(1)
  return at
}

type Hooked = Window & { kapecutCrew: { hold(on: boolean): void; frame(s: number): void } }
async function wholeReplay(page: Page, window: { width: number; height: number }) {
  await page.setViewportSize(window)
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  await page.evaluate(() => (window as unknown as Hooked).kapecutCrew.hold(true))
  await page.keyboard.press('Escape')
  await page.locator('#replay').click()
  const key = page.locator('#replay-stage .key')
  await expect(key).toBeVisible()
  await page.evaluate(() => { for (let i = 0; i < 100; i++) (window as unknown as Hooked).kapecutCrew.frame(1 / 60) }) // the first ones are where they wait
  const before = await lookAtReplay(page, -1)
  await key.click()
  const during = await lookAtReplay(page, 518)
  await page.keyboard.press('Escape')
  return { seen: before.seen + during.seen, near: before.near + during.near, gone: before.gone + during.gone, worst: Math.max(before.worst, during.worst), misses: [...before.misses, ...during.misses] }
}

for (const [made, make] of [['an AI', byAi], ['hand', byHand]] as const)
  for (const shape of Object.keys(SHAPES) as Shape[])
    test(`through a whole Replay build of a ${shape} film made by ${made}, an arrow at rest or at work is on its thing`, async () => {
      test.setTimeout(240_000)
      const { app, page } = await make(SHAPES[shape])
      try {
        for (const size of WINDOWS) {
          const got = await wholeReplay(page, size)
          if (process.env.POINTING) appendFileSync(process.env.POINTING, `${JSON.stringify({ made, shape, size: `${size.width}x${size.height}`, ...got })}\n`)
          expect.soft(got.seen, 'arrows were seen').toBeGreaterThan(300)
          // The few looks that may miss: a line of code that goes out of sight that very Frame
          expect.soft(got.near / got.seen, `${size.width}x${size.height}: ${got.misses.length} of ${got.seen} miss, first ${JSON.stringify(got.misses.slice(0, 5))}`).toBeGreaterThan(0.995)
        }
      } finally {
        await app.close()
      }
    })

/** The stand-in AI writes two Scenes letter by letter and then changes the last one. */
async function liveRun(size: Size, window: { width: number; height: number }) {
  const root = mkdtempSync(join(tmpdir(), 'kapecut-pointing-live-'))
  const [dir, bin, streams] = ['film', 'bin', 'streams'].map((n) => join(root, n))
  for (const d of [dir, bin, streams]) mkdirSync(d)
  const [first, second] = WORDS
  const film = (...scenes: string[]) => JSON.stringify({ name: 'Pointing', size, fps: 30, scenes }, null, 2)
  const text = ([word, ink]: (typeof WORDS)[number]) => page(word, ink, 3, size)
  writeFileSync(join(streams, 'live.json'), JSON.stringify([
    { reads: '.kapecut/brief.json', wait: 300 },
    { write: '.kapecut/plan.json', text: JSON.stringify({ version: 1, scenes: [first, second].map(([word]) => ({ file: `${word}.html`, seconds: 3, says: word })) }), wait: 200 },
    { write: 'pour.html', text: text(first), ms: 3000 },
    { write: 'project.json', text: film('pour.html'), wait: 4500 },
    { write: 'steam.html', text: text(second), ms: 2500 },
    { write: 'project.json', text: film('pour.html', 'steam.html'), wait: 4500 },
    { edit: 'steam.html', from: "label: 'second line', from: 1.35", to: "label: 'second line', from: 2", ms: 800, wait: 2500 },
  ]))
  fakeAgent(bin, resolve('src/main/stand-in-agent.mjs'))
  const at = await launch({ project: dir, waitForExport: false, env: { PATH: bin + delimiter + process.env.PATH, STAND_IN: 'live', STAND_IN_STREAMS: streams } })
  await at.page.setViewportSize(window)
  await watchLive(at.page)
  await at.page.getByRole('button', { name: /^From scratch/ }).click()
  await at.page.locator('#brief-notes').fill('Our coffee shop opens at seven.')
  await at.page.getByRole('button', { name: 'Start', exact: true }).click()
  return at
}
for (const [shape, window] of [['wide', WINDOWS[1]], ['tall', WINDOWS[1]], ['square', WINDOWS[1]], ['wide', WINDOWS[0]], ['tall', WINDOWS[0]], ['wide', WINDOWS[2]]] as const)
  test(`while an AI makes a ${shape} film in a window of ${window.width}x${window.height}, a live arrow that has come to its place is on its thing`, async () => {
    test.setTimeout(150_000)
    const { app, page } = await liveRun(SHAPES[shape], window)
    try {
      await expect(page.locator('#run-text')).toHaveText(/^Your film is ready/, { timeout: 90_000 })
      const got = await sawLive(page)
      if (process.env.POINTING) appendFileSync(process.env.POINTING, `${JSON.stringify({ made: 'live', shape, size: `${window.width}x${window.height}`, ...got })}\n`)
      expect(got.seen, 'arrows were seen').toBeGreaterThan(300)
      // Those that may miss: an arrow a moment before it has come to stand, as code scrolls or a save lays the clips out anew. GitHub's computers draw without a graphics card: more of those moments are seen
      expect(1 - got.misses.length / got.seen, `${got.misses.length} of ${got.seen} miss, first ${JSON.stringify(got.misses.slice(0, 5))}`).toBeGreaterThan(process.env.CI ? 0.92 : 0.96)
    } finally {
      await app.close()
    }
  })
