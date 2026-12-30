import { expect, test } from '@playwright/test'
import { answerSave, launch } from './launch'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pick } from './menu'
import { scenePixel } from './scene-pixel'

// One 1 s Scene at 1280x720, 30 fps: red before 0.5 s, green from there. From 0.7 s (past the 0.5 s thumbnail) a draw waits on
// window.openGate(), so the Export holds mid-file.
function project() {
  const dir = mkdtempSync(join(tmpdir(), 'kapecut-e2e-'))
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ size: { w: 1280, h: 720 }, fps: 30, scenes: ['s.html'] }))
  writeFileSync(
    join(dir, 's.html'),
    `<canvas id="c" width="1280" height="720"></canvas><script>
      const k = Number(new URLSearchParams(location.search).get('scale') ?? 1)
      const c = document.getElementById('c')
      c.width = 1280 * k
      c.height = 720 * k
      const g = c.getContext('2d')
      let open; const gate = new Promise((r) => (open = r)); window.openGate = () => open()
      window.TOTAL = 1
      window.renderAt = async (t) => {
        if (t >= 0.7) { window.held = true; await gate }
        g.fillStyle = t < 0.5 ? '#ff0000' : '#00ff00'; g.fillRect(0, 0, c.width, c.height)
      }
    </script>`,
  )
  return dir
}

// 720p is the Design size (the viewer's own pages draw the Export), 1080p opens the Scene again at ?scale=.
for (const resolution of ['720p', '1080p']) {
  test(`while an Export at ${resolution} runs the viewer says the preview is paused and play is off; after it the playhead's Frame is back`, async () => {
    const dir = project()
    const out = join(mkdtempSync(join(tmpdir(), 'kapecut-out-')), 'out.mp4')
    const { app, page } = await launch({ project: dir, onLaunch: answerSave(out) })
    await page.locator('#resolution').selectOption(resolution)
    const paused = page.locator('#export-paused')
    await expect(paused).toBeHidden()
    const held = () => page.evaluate(() => [...document.querySelectorAll('iframe')].some((f) => (f.contentWindow as any)?.held))
    await page.locator('#export').click()
    await expect.poll(held).toBe(true)

    await expect(paused).toBeVisible()
    await expect(paused).toContainText('Exporting')
    await expect(paused).toContainText('Preview is paused until it finishes')
    for (const id of ['#play', '#back', '#fwd', '#note', '#pen']) await expect(page.locator(id)).toBeDisabled()
    // The keys neither play nor step, nor reach a focused button: Space on Cancel would stop the Export.
    await page.locator('#export').focus()
    await page.keyboard.press('Space')
    await page.keyboard.press('ArrowRight')
    await expect(page.locator('#play')).toHaveAttribute('aria-label', 'Play')
    await expect(page.locator('#frame-no')).toHaveText('F 0')
    await expect(page.locator('#export-status')).toHaveText(/^Exporting /)
    // No new Note: the page on screen may hold an Export Frame, not the playhead's.
    await page.keyboard.press('n')
    await expect(page.locator('#notes-told')).toHaveText('Notes wait for the Export')
    await expect(page.locator('#note')).toHaveAttribute('aria-pressed', 'false')

    await page.evaluate(() => document.querySelectorAll('iframe').forEach((f) => (f.contentWindow as any)?.openGate?.()))
    await expect(page.locator('#export-status')).toHaveText(/^Exported /, { timeout: 60_000 })
    await expect(paused).toBeHidden()
    for (const id of ['#play', '#back', '#fwd', '#note', '#pen']) await expect(page.locator(id)).toBeEnabled()
    // At the Design size the Export left its last Frame (green) in the shared page; the viewer draws the playhead's
    // Frame (red) again. At 1080p the Export drew its own pages, so there is nothing to redraw.
    if (resolution === '720p') await expect.poll(() => scenePixel(page)).toEqual([255, 0, 0])
    await app.close()
  })
}

// At the Design size the viewer's own page draws the Export. Its kcParts stand-in is told of the captions each time the page is given them.
test('what the user changes while an Export draws is saved, and is not in the middle of the film', async () => {
  const dir = project()
  const page = readFileSync(join(dir, 's.html'), 'utf8').replace('c.width = 1280', 'c.width = 720').replace('c.height = 720', 'c.height = 1280').replace('width="1280" height="720"', 'width="720" height="1280"')
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ size: { w: 720, h: 1280 }, fps: 30, scenes: ['s.html'] })) // only a tall film is posted to TikTok
  writeFileSync(join(dir, 's.html'), page.replace('window.TOTAL', 'let given = 0; window.kcParts = { live: { captions: () => given++, set() {}, problems: [] } }; let then; window.given = () => given\n window.TOTAL').replace('window.held = true;', 'window.held = true; then ??= given;').replace("'#00ff00'", "then === undefined || then === given ? '#00ff00' : '#0000ff'"))
  const out = join(mkdtempSync(join(tmpdir(), 'kapecut-out-')), 'out.mp4')
  const { app, page: editor } = await launch({ project: dir, onLaunch: answerSave(out) })
  try {
    await editor.locator('#resolution').selectOption('720p')
    const scene = <T>(ask: (w: any) => T) => editor.locator('iframe.current').evaluate((f, ask) => new Function('w', `return (${ask})(w)`)((f as HTMLIFrameElement).contentWindow), ask.toString()) as Promise<T>
    await editor.locator('#export').click()
    await expect.poll(() => scene((w) => !!w.held)).toBe(true)
    const before = await scene((w) => w.given())
    await pick(editor, 'Scene', 'Post to', 'TikTok') // where the captions stand hangs on it
    await expect.poll(() => JSON.parse(readFileSync(join(dir, 'project.json'), 'utf8')).platforms).toEqual(['tiktok'])
    await scene((w) => w.openGate())
    await expect(editor.locator('#export-status')).toHaveText(/^Exported /, { timeout: 60_000 })
    const last = execFileSync('ffmpeg', ['-v', 'error', '-i', out, '-vf', 'select=eq(n\\,29),crop=2:2:0:0', '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { timeout: 60_000 })
    expect(last[1]).toBeGreaterThan(200) // green: as it was when the Export began
    expect(last[2]).toBeLessThan(60)
    await expect.poll(() => scene((w) => w.given())).toBeGreaterThan(before) // and then the page has it
  } finally {
    await app.close()
  }
})
