// Screenshots of Connect your AI (#112), with stand-in programs and a stand-in installer in a temp home (Mac and Linux).
// Usage: npm run build, then node scripts/shot-connect.mjs [outDir]   (default: test-results/connect)
// choose, download, setup, sign-in, the problems (offline, blocked, full, install, sign-in-not, plan-claude, plan-chatgpt), settings and
// change, each in dark and light; choose and sign-in also at 1000 x 600 (-min) and in coffee and glass.
import { _electron as electron } from '@playwright/test'
import { mkdirSync, mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import readyEnv from './ready-env.mjs'
import { standInComputer } from '../src/main/stand-in-connect.ts'

delete process.env.ELECTRON_RUN_AS_NODE // VS Code's terminal sets it to 1, and Electron then starts as plain Node
const out = resolve(process.argv[2] ?? 'test-results/connect')
mkdirSync(out, { recursive: true })
const dropEnv = readyEnv()
const root = realpathSync(mkdtempSync(join(tmpdir(), 'kapecut-shot-')))
const pc = standInComputer(root)
pc.has('codex')
pc.signedIn('codex')
const app = await electron.launch({ args: ['.', `--user-data-dir=${join(root, 'user')}`], env: { ...process.env, KAPECUT_PROJECT: '', PATH: `${pc.bin}:/usr/bin:/bin`, HOME: pc.home, STAND_IN_HOME: pc.home } })
try {
  const page = await app.firstWindow()
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.locator('#menus').waitFor({ timeout: 15_000 })
  const theme = (name) => page.evaluate((name) => (document.documentElement.dataset.theme = name), name)
  const shoot = async (name, more = false) => {
    for (const t of more ? ['light', 'coffee', 'glass', 'dark'] : ['light', 'dark']) {
      await theme(t)
      await page.waitForTimeout(200)
      await page.screenshot({ path: join(out, `${name}-${t}.png`) })
    }
    if (more) {
      await page.setViewportSize({ width: 1000, height: 600 })
      await page.waitForTimeout(300)
      await page.screenshot({ path: join(out, `${name}-min.png`) })
      await page.setViewportSize({ width: 1280, height: 900 })
    }
    console.log(name)
  }
  const dialog = page.locator('#connect-ai')
  const title = (text) => dialog.locator('h2', { hasText: text }).waitFor({ timeout: 15_000 })
  const button = (name) => dialog.getByRole('button', { name }).click()
  const ask = (o) => page.evaluate((o) => void window.kapecutConnect(o), o)

  await ask({ change: true })
  await title('Pick your AI')
  await shoot('choose', true)
  pc.set('how-install', 'slow')
  await button(/^Claude/)
  await dialog.locator('#connect-ai-status', { hasText: 'MB so far' }).waitFor({ timeout: 15_000 })
  await shoot('download')
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.send('connect:progress', { kind: 'setting-up' }))
  await shoot('setup')
  pc.set('go-on', '')
  await title('Sign in to Claude')
  await shoot('sign-in', true)
  pc.set('page-done', 'none')
  await title('This plan')
  await shoot('plan-claude')
  pc.set('page-done', '')
  await button('Not now')
  await dialog.waitFor({ state: 'hidden' })
  await ask({ after: { agent: 'codex', why: 'wrong-plan' } })
  await title('This plan')
  await shoot('plan-chatgpt')
  await button('Not now')
  // The other problems as main answers them: the picture is the page's.
  for (const why of ['offline', 'blocked', 'full', 'install', 'sign-in']) {
    await dialog.waitFor({ state: 'hidden' })
    await app.evaluate(({ ipcMain }, why) => (ipcMain.removeHandler('connect:begin'), ipcMain.handle('connect:begin', () => why)), why)
    await ask({ change: true })
    await button(/^ChatGPT/)
    await dialog.locator('#connect-ai-action').waitFor()
    await shoot(why === 'sign-in' ? 'sign-in-not' : why)
    await button('Not now')
  }
  await dialog.waitFor({ state: 'hidden' })
  await page.locator('#menus').getByRole('menuitem', { name: 'File', exact: true }).click()
  await page.locator('#menus').getByRole('menuitem', { name: 'Settings...' }).click()
  await page.locator('#your-ai', { hasText: 'ChatGPT, signed in' }).waitFor({ timeout: 15_000 })
  await page.waitForTimeout(700)
  await shoot('settings')
  await page.locator('#change-ai').click()
  await page.locator('.ai-list:popover-open').waitFor()
  await shoot('change')
} finally {
  await app.close()
  rmSync(root, { recursive: true, force: true, maxRetries: 10 })
  dropEnv()
}
