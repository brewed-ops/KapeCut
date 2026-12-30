import { expect, test, type ElectronApplication } from '@playwright/test'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launch } from './launch'
import { HANDSHAKE } from '../renderer/agent/status'

// Stop right after the AI's first files (ADR 0016): the folder's watch tells of a file a moment after it was saved, so the page hears of it once the Run is over.
const scene = `<canvas id="c" width="200" height="200"></canvas><script>window.TOTAL = 1; window.renderAt = () => {}</script>`
/** What main says of a Run, and what it says again to a page that loads. */
const news = (app: ElectronApplication, all: object[]) =>
  app.evaluate(({ BrowserWindow, ipcMain }, all) => {
    ipcMain.removeHandler('agent:news')
    ipcMain.handle('agent:news', () => all)
    BrowserWindow.getAllWindows()[0].webContents.send('agent:news', all.at(-1))
  }, all)

async function withRun(run: (o: { app: ElectronApplication; page: Awaited<ReturnType<typeof launch>>['page']; dir: string; started: object; stopped: () => object; heard: (file: string) => Promise<void> }) => Promise<void>) {
  const dir = mkdtempSync(join(tmpdir(), 'kapecut-stop-'))
  writeFileSync(join(dir, 'a.html'), scene)
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ size: { w: 200, h: 200 }, fps: 30, scenes: ['a.html'] }))
  mkdirSync(join(dir, '.kapecut'))
  writeFileSync(join(dir, HANDSHAKE), '{"version":1}')
  const { app, page } = await launch({ project: dir })
  try {
    await app.evaluate(({ BrowserWindow }) => {
      const { webContents } = BrowserWindow.getAllWindows()[0]
      const [send, seen] = [webContents.send.bind(webContents), ((globalThis as any).heard = [] as string[])]
      webContents.send = (channel: string, ...args: unknown[]) => (send(channel, ...args), void (channel === 'file-saved' && seen.push((args[0] as { file: string }).file)))
    })
    await run({
      app, page, dir,
      started: { run: 1, n: 0, agent: 'claude', at: Date.now(), kind: 'started' },
      stopped: () => ({ run: 1, n: 1, agent: 'claude', at: Date.now(), kind: 'failed', reason: 'stopped', message: 'Stopped.', about: 'film' }),
      heard: (file) => expect.poll(() => app.evaluate(() => (globalThis as any).heard as string[])).toContain(file),
    })
  } finally {
    await app.close()
    rmSync(dir, { recursive: true, force: true, maxRetries: 10 })
  }
}

test('Stop right after the AI saved: the header does not stay on "AI active", and what is saved later counts again', async () => {
  await withRun(async ({ app, page, dir, started, stopped, heard }) => {
    const status = page.locator('#agent-status')
    await news(app, [started])
    await expect(status).toHaveText('AI active')
    writeFileSync(join(dir, 'b.html'), scene)
    await news(app, [started, stopped()])
    await heard('b.html')
    await expect(status).toHaveText('AI idle')
    await page.waitForTimeout(2500)
    await expect(status).toHaveText('AI idle')
    writeFileSync(join(dir, 'c.html'), scene) // by whoever works on it now
    await expect(status).toHaveText('AI active')
  })
})

test('the same when the page loads again as it stops, for the film that began', async () => {
  await withRun(async ({ app, page, dir, started, stopped, heard }) => {
    await news(app, [started])
    await expect(page.locator('#agent-status')).toHaveText('AI active')
    writeFileSync(join(dir, 'b.html'), scene)
    await heard('b.html')
    await app.evaluate(({ ipcMain }, all) => (ipcMain.removeHandler('agent:news'), ipcMain.handle('agent:news', () => all)), [started, stopped()])
    await page.reload()
    await expect(page.locator('#export')).toBeEnabled({ timeout: 15_000 })
    await expect(page.locator('#run-bar')).toBeVisible()
    await expect(page.locator('#agent-status')).toHaveText('AI idle')
  })
})
