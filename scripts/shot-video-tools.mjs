// Screenshots of the video tools on their way (#121). Usage: npm run build && node scripts/shot-video-tools.mjs [outDir]   (default: test-results/video-tools)
// Writes, each in dark and light, at 1280 x 900 and at 1000 x 600 (-min): new, clip (one that waits), offline, full, blocked, failed and stopped, on New Project; editor and
// export (one that waits) with a film open; settings (what it says of their licence). Main says each state here: nothing is fetched.
import { _electron as electron } from '@playwright/test'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import readyEnv from './ready-env.mjs'

delete process.env.ELECTRON_RUN_AS_NODE // VS Code's terminal sets it to 1, and Electron then starts as plain Node
const out = resolve(process.argv[2] ?? 'test-results/video-tools')
mkdirSync(out, { recursive: true })
const dropEnv = readyEnv()
const film = mkdtempSync(join(tmpdir(), 'kapecut-tools-film-'))

async function withApp(project, run) {
  const userData = mkdtempSync(join(tmpdir(), 'kapecut-tools-user-'))
  const app = await electron.launch({ args: ['.', `--user-data-dir=${userData}`], env: { ...process.env, KAPECUT_PROJECT: project } })
  try {
    const page = await app.firstWindow()
    const send = (channel, news) => app.evaluate(({ BrowserWindow }, [channel, news]) => BrowserWindow.getAllWindows()[0].webContents.send(channel, news), [channel, news])
    let state
    const all = async (name) => {
      for (const [size, width, height] of [['-min', 1000, 600], ['', 1280, 900]]) {
        await page.setViewportSize({ width, height })
        for (const theme of ['light', 'dark']) {
          await page.evaluate((t) => (document.documentElement.dataset.theme = t), theme)
          await send('video-tools:news', state) // main says "ready" now and then: this computer has them
          await page.waitForTimeout(400)
          await send('video-tools:news', state)
          await page.waitForTimeout(100)
          await page.screenshot({ path: join(out, `${name}-${theme}${size}.png`) })
        }
      }
      console.log(name)
    }
    await run({ page, send, all, tools: (next) => send('video-tools:news', (state = next)) })
  } finally {
    await app.close()
    rmSync(userData, { recursive: true, force: true, maxRetries: 10 })
  }
}
try {
  await withApp(film, async ({ page, send, all, tools }) => {
    await page.locator('#new').waitFor({ timeout: 30_000 })
    await tools({ kind: 'getting', done: 0.37 })
    await all('new')
    await page.getByRole('button', { name: /^Follow a video/ }).click()
    await page.locator('#follow').waitFor()
    await send('footage:progress', { name: 'morning-coffee.mov', at: 1, of: 1, done: 0, waiting: true, follow: true })
    await all('clip')
    for (const why of ['offline', 'full', 'blocked', 'failed']) await tools({ kind: 'problem', why }), await all(why)
    await tools({ kind: 'stopped' })
    await all('stopped')
  })
  await withApp(resolve('examples/hello'), async ({ page, all, tools }) => {
    await page.locator('#export:not([disabled])').waitFor({ timeout: 30_000 })
    await tools({ kind: 'getting', done: 0.37 })
    await all('editor')
    await tools({ kind: 'problem', why: 'blocked' })
    await page.evaluate(() => (document.querySelector('#export-status').textContent = 'Waiting for the video tools'))
    await all('export')
    await page.locator('#menus').getByRole('menuitem', { name: 'File', exact: true }).click()
    await page.locator('#menus').getByRole('menuitem', { name: 'Settings...', exact: true }).click()
    await page.locator('#settings-panel nav button[data-section="setup"]').click()
    await all('settings')
  })
} finally {
  dropEnv()
  rmSync(film, { recursive: true, force: true, maxRetries: 10 })
}
