import { expect, test, type ElectronApplication } from '@playwright/test'
import { answerSave, launch } from './launch'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// A 1 s Scene at 320x240, 30 fps, that waits on a timer before each draw. While an Export runs it holds Frame 15 until
// openGate(), so the test can look at the window mid-Export.
function project() {
  const dir = mkdtempSync(join(tmpdir(), 'kapecut-e2e-'))
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ size: { w: 320, h: 240 }, fps: 30, scenes: ['s.html'] }))
  writeFileSync(
    join(dir, 's.html'),
    `<canvas id="c"></canvas><script>
      const k = Number(new URLSearchParams(location.search).get('scale') ?? 1)
      const c = document.getElementById('c')
      c.width = 2 * Math.round((320 * k) / 2)
      c.height = 2 * Math.round((240 * k) / 2)
      const g = c.getContext('2d')
      window.TOTAL = 1
      let open; const gate = new Promise((r) => (open = r)); window.openGate = () => open()
      const exporting = () => parent.document.getElementById('export-label').textContent === 'Cancel'
      window.renderAt = async (t) => {
        if (t === 0.5 && exporting()) { window.held = true; await gate }
        await new Promise((r) => setTimeout(r, 1))
        g.fillStyle = '#00ff00'; g.fillRect(0, 0, c.width, c.height)
      }
    </script>`,
  )
  return dir
}

const throttled = (app: ElectronApplication) => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.getBackgroundThrottling())

// A hidden, minimised or covered window throttles timers and stops frames, which stalled Exports (#51).
for (const away of ['hide', 'minimize'] as const) {
  test(`an Export with the window ${away === 'hide' ? 'hidden' : 'minimised'} runs unthrottled and writes every Frame; throttling is back after`, async () => {
    const out = join(mkdtempSync(join(tmpdir(), 'kapecut-out-')), 'out.mp4')
    const { app, page } = await launch({ project: project(), onLaunch: answerSave(out) })
    try {
      expect(await throttled(app)).toBe(true)
      await app.evaluate(({ BrowserWindow }, away) => BrowserWindow.getAllWindows()[0][away](), away)
      // A plain DOM click: Playwright's own waits for an animation frame, which a hidden window gives about once a second.
      await page.evaluate(() => document.getElementById('export')!.click())
      const held = () => page.evaluate(() => [...document.querySelectorAll('iframe')].some((f) => (f.contentWindow as any)?.held))
      await expect.poll(held, { timeout: 15_000 }).toBe(true)
      expect(await throttled(app)).toBe(false)
      await page.evaluate(() => [...document.querySelectorAll('iframe')].forEach((f) => (f.contentWindow as any)?.openGate?.()))
      await expect(page.locator('#export-status')).toHaveText(/^Exported /, { timeout: 60_000 })
      await expect.poll(() => throttled(app)).toBe(true)
    } finally {
      await app.close()
    }
    const frames = execFileSync('ffprobe', ['-v', 'error', '-count_frames', '-select_streams', 'v:0', '-show_entries', 'stream=nb_read_frames', '-of', 'csv=p=0', out], { encoding: 'utf8', timeout: 30_000 })
    expect(frames.trim()).toBe('30')
  })
}
