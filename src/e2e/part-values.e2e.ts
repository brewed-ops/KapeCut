import { expect, test, type Page } from '@playwright/test'
import { execFileSync, spawnSync } from 'node:child_process'
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir, userInfo } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { answerSave, launch } from './launch'

// Parts that take their values from kcParts, with edits.json over them (#101, ADR 0015). 30 fps, 1280 x 720.
const SIZE = { w: 1280, h: 720 }
const RED = [255, 0, 0]
const BLUE = [0, 0, 255]
const INK = [0, 0, 0]
const PAGE = `<canvas id="c" width="${SIZE.w}" height="${SIZE.h}"></canvas><script src="kc-parts.js"></script><script>
  const c = document.getElementById('c')
  const scale = Number(new URLSearchParams(location.search).get('scale')) || 1
  c.width = 2 * Math.round(c.width * scale / 2); c.height = 2 * Math.round(c.height * scale / 2)
  const g = c.getContext('2d'); g.scale(scale, scale)
  window.TOTAL = 2
  window.renderAt = kcParts([
    { id: 'card', lane: 'layout', label: 'card', from: 0, to: 2, x: 40, y: 40, w: 200, h: 100, color: '#ff0000' },
    { id: 'words', lane: 'type', text: 'one', from: 1, x: 40, y: 200, w: 200, h: 40, size: 30 },
  ], (t, { card, words }) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, 1280, 720)
    if (card.on) { g.fillStyle = card.color; g.fillRect(card.x, card.y, card.w, card.h) }
    if (words.on) { g.fillStyle = '#fff'; g.font = words.size + 'px sans-serif'; g.fillText(words.text, words.x, words.y) }
  })
</script>`
const OLD = `<canvas id="c" width="1280" height="720"></canvas><script>window.TOTAL = 1; window.renderAt = () => {}; window.PARTS = [{ lane: 'type', label: 'old', from: 0, to: 1, id: 3 }]</script>`

const temps: string[] = []
const temp = (name: string) => (temps.push(mkdtempSync(join(tmpdir(), name))), temps.at(-1)!)
test.afterEach(() => temps.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true, maxRetries: 10 })))
function film(scenes: Record<string, string> = { 'a.html': PAGE }) {
  const dir = temp('kapecut-values-')
  for (const [file, html] of Object.entries(scenes)) writeFileSync(join(dir, file), html)
  cpSync('skills/kapecut/kc-parts.js', join(dir, 'kc-parts.js'))
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ size: SIZE, fps: 30, scenes: Object.keys(scenes) }))
  return dir
}
const edit = (dir: string, parts: unknown, file = 'a.html') => writeFileSync(join(dir, 'edits.json'), JSON.stringify({ version: 1, scenes: { [file]: parts } }))
/** The Scene on the Stage: its pixel at Design size (x, y), and whether it is still the page it was. */
const stage = (page: Page, x: number, y: number) =>
  page.evaluate(([x, y]) => {
    const c = document.querySelector<HTMLIFrameElement>('iframe.current')?.contentDocument?.querySelector('canvas')
    return c ? Array.from(c.getContext('2d')!.getImageData(x, y, 1, 1).data.slice(0, 3)) : null
  }, [x, y] as const).catch(() => null)
const mark = (page: Page) => page.evaluate(() => void ((document.querySelector<HTMLIFrameElement>('iframe.current')!.contentWindow as any).same = true))
const same = (page: Page) => page.evaluate(() => !!(document.querySelector<HTMLIFrameElement>('iframe.current')!.contentWindow as any).same)
const preview = (page: Page, edits: unknown) => page.evaluate((edits) => (window as any).kapecutEdits.preview(edits), edits)
const clips = (page: Page) => page.locator('#part-lanes button')

test('edits.json changes the picture, the clip and the thumbnail, on the Frame shown and without a new page', async () => {
  const dir = film()
  edit(dir, { card: { x: 340 } })
  const { app, page } = await launch({ project: dir })
  try {
    expect(await stage(page, 400, 90)).toEqual(RED) // there when the film opens
    expect(await stage(page, 100, 90)).toEqual(INK)
    await page.keyboard.press('ArrowRight')
    const frame = await page.locator('#frame-no').textContent()
    const thumb = await page.locator('#scene-list img').first().getAttribute('src')
    await mark(page)
    edit(dir, { card: { y: 220, color: '#0000ff' }, words: { text: 'two' } })
    await expect.poll(() => stage(page, 100, 300)).toEqual(BLUE)
    await expect.poll(() => stage(page, 400, 90)).toEqual(INK) // the Crew carries it there (#118)
    await expect(clips(page).filter({ hasText: 'two' })).toHaveCount(1)
    expect(await page.locator('#frame-no').textContent()).toBe(frame)
    await expect.poll(() => page.locator('#scene-list img').first().getAttribute('src')).not.toBe(thumb)
    expect(await same(page)).toBe(true)
    await expect(page.locator('#file-list li[data-file="edits.json"]')).toHaveCount(0) // KapeCut's own file, like the Notes

    rmSync(join(dir, 'edits.json'))
    await expect.poll(() => stage(page, 100, 90)).toEqual(RED)
    expect(await same(page)).toBe(true)
  } finally {
    await app.close()
  }
})

test('a bad value is skipped and named, a lost edit is listed, and the film plays on', async () => {
  const dir = film({ 'a.html': PAGE, 'old.html': OLD })
  const text = JSON.stringify({ version: 1, scenes: { 'a.html': { card: { x: 340, color: 'javascript:alert(1)' }, gone: { x: 1 } } } })
  writeFileSync(join(dir, 'edits.json'), text)
  const { app, page } = await launch({ project: dir })
  try {
    expect(await stage(page, 400, 90)).toEqual(RED)
    const said = page.locator('#files-status')
    await expect(said).toContainText('a.html: card: color must be a hex colour')
    await expect(said).toContainText('"gone" in a.html')
    expect(readFileSync(join(dir, 'edits.json'), 'utf8')).toBe(text) // kept as it is
    await expect(clips(page).filter({ hasText: 'old' })).toHaveCount(1)
    writeFileSync(join(dir, 'edits.json'), '{ "version": 1,')
    await expect(said).toContainText('edits.json is not valid JSON')
    await expect.poll(() => stage(page, 100, 90)).toEqual(RED)
    edit(dir, {})
    await expect(said).toHaveText('')
  } finally {
    await app.close()
  }
})

test('values handed over in a drag show at once, and an Agent save meanwhile keeps them', async () => {
  const dir = film()
  const { app, page } = await launch({ project: dir })
  try {
    await mark(page)
    for (const x of [100, 200, 340]) expect(await preview(page, { 'a.html': { card: { x } } })).toBe(true)
    expect(await stage(page, 500, 90)).toEqual(RED) // drawn in the same task
    expect(await same(page)).toBe(true)
    writeFileSync(join(dir, 'a.html'), PAGE.replace("'#ff0000'", "'#0000ff'")) // the Agent saves
    await expect.poll(() => stage(page, 500, 90)).toEqual(BLUE)
    expect(await stage(page, 100, 90)).toEqual(INK)
    await preview(page, null) // Escape
    expect(await stage(page, 100, 90)).toEqual(BLUE)
  } finally {
    await app.close()
  }
})

test('Export, at the Design size and at another, a page alone and the final check draw what the Stage draws', async () => {
  test.setTimeout(240_000)
  const dir = film()
  edit(dir, { card: { x: 340, y: 220, color: '#0000ff', from: 0.5 }, gone: { x: 1 }, words: { size: 'big' } })
  const near = (rgb: number[], want: number[]) => rgb.every((v, i) => Math.abs(v - want[i]) < 24)
  for (const [label, w, h] of [['720p', 1280, 720], ['1080p', 1920, 1080]] as const) {
    const out = join(temp('kapecut-out-'), 'out.mp4')
    const { app, page } = await launch({ project: dir, onLaunch: answerSave(out) })
    try {
      await page.locator('#resolution').selectOption(label)
      await page.locator('#export').click()
      await expect(page.locator('#export-status')).toHaveText(/^Exported /, { timeout: 60_000 })
    } finally {
      await app.close()
    }
    const at = (t: number, x: number, y: number) => [...execFileSync('ffmpeg', ['-v', 'error', '-ss', String(t), '-i', out, '-frames:v', '1', '-vf', `crop=2:2:${(x * w) / SIZE.w}:${(y * h) / SIZE.h}`, '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-'], { timeout: 30_000 }).subarray(0, 3)]
    expect(near(at(1, 500, 300), BLUE), label).toBe(true)
    expect(near(at(1, 100, 90), INK), label).toBe(true)
    expect(near(at(0.2, 500, 300), INK), label).toBe(true) // its new start
  }

  const stills = temp('kapecut-stills-')
  const home = userInfo().homedir
  const check = spawnSync('node', [resolve('skills/kapecut/check-scenes.mjs'), dir, stills], { encoding: 'utf8', timeout: 110_000, env: { ...process.env, USERPROFILE: home, HOME: home } })
  expect(check.stdout).toContain('PASS a.html')
  expect(check.stdout).toContain('warning: edits.json: words: size must be a number')
  expect(check.stdout).toContain('warning: edits.json: "gone" in a.html changes nothing, as its Part is gone')
  const pixel = [...execFileSync('ffmpeg', ['-v', 'error', '-i', join(stills, 'scene-1-middle.png'), '-vf', 'crop=1:1:500:300', '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-'], { timeout: 30_000 })]
  expect(pixel).toEqual(BLUE)

  const { chromium } = await import('@playwright/test')
  const alone = async (args: string[]) => {
    const env = { ...process.env, USERPROFILE: home, HOME: home } as Record<string, string> // no browser starts on Windows without the real one
    const browser = await chromium.launch({ channel: 'chrome', args, env }).catch(() => chromium.launch({ channel: 'msedge', args, env }))
    try {
      const page = await browser.newPage()
      await page.goto(`${pathToFileURL(join(dir, 'a.html')).href}?scale=0.5`)
      const [text, rgb] = await page.evaluate(() => {
        ;(window as any).renderAt(1)
        return [document.body.innerText, Array.from(document.querySelector('canvas')!.getContext('2d')!.getImageData(250, 150, 1, 1).data.slice(0, 3))] as const
      })
      return { text, rgb }
    } finally {
      await browser.close()
    }
  }
  expect(await alone(['--allow-file-access-from-files'])).toEqual({ text: '', rgb: BLUE })
  const blind = await alone([]) // opened with a double click: no page may read a file then
  expect(blind.rgb).toEqual(INK)
  expect(blind.text).toContain('cannot read edits.json')
})

test('the final check fails a Part without an id, two with one, and a Scene without its helper; never an older film', () => {
  const bad = PAGE.replace("id: 'words'", "id: 'card'").replace("{ id: 'card', lane: 'layout', label: 'card'", "{ lane: 'light', label: 'glow', from: 0 }, { id: 'card', lane: 'layout', label: 'card'")
  const dir = film({ 'bad.html': bad, 'far.html': PAGE.replace('kc-parts.js', 'lib/kc-parts.js'), 'old.html': OLD })
  const home = userInfo().homedir
  const { stdout, status } = spawnSync('node', [resolve('skills/kapecut/check-scenes.mjs'), dir], { encoding: 'utf8', timeout: 110_000, env: { ...process.env, USERPROFILE: home, HOME: home } })
  expect(stdout).toMatch(/FAIL bad\.html\r?\n {2}Part 1 "glow": has no id.*\r?\n {2}Part 3 "one": has the id "card" of another Part/)
  expect(stdout).toMatch(/FAIL far\.html\r?\n {2}lib\/kc-parts\.js is missing: copy kc-parts\.js/)
  expect(stdout).toContain('PASS old.html')
  expect(status).toBe(1)
  writeFileSync(join(dir, 'kc-parts.js'), '// an older copy')
  const again = spawnSync('node', [resolve('skills/kapecut/check-scenes.mjs'), dir], { encoding: 'utf8', timeout: 110_000, env: { ...process.env, USERPROFILE: home, HOME: home } })
  expect(again.stdout).toContain('warning: kc-parts.js is not the copy in this skill\'s folder')
})
