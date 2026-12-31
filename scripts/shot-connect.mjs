// Screenshots of Connect your AI (#112), with stand-in programs and a stand-in installer in a temp home (Mac and Linux).
// Usage: npm run build, then node scripts/shot-connect.mjs [outDir]   (default: test-results/connect)
// choose, key (the window it is typed in; -behind: the editor meanwhile, -gemini, -other: an address of one's own, -wrong: a key that is not taken), key-blind, download, setup, sign-in, the problems (offline, blocked, full, install, sign-in-not, plan-claude, plan-chatgpt), settings and
// change, each in dark and light; choose and sign-in also at 1000 x 600 (-min) and in coffee and glass, as the window of the key is.
import { mkdirSync, mkdtempSync, realpathSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { launch } from './launch.mjs'
import { says, standInChat } from '../src/main/stand-in-chat.ts'
import { standInComputer } from '../src/main/stand-in-connect.ts'

const out = resolve(process.argv[2] ?? 'test-results/connect')
mkdirSync(out, { recursive: true })
const root = realpathSync(mkdtempSync(join(tmpdir(), 'kapecut-shot-')))
const pc = standInComputer(root)
pc.has('codex')
pc.signedIn('codex')
let takes = false
const chat = await standInChat((body) => (!takes ? { status: 401, body: { error: { message: 'no such key' } } } : JSON.stringify(body.messages).includes('Which colour') ? { status: 400, body: { error: { message: 'image input is not supported' } } } : says('yes')))
const app = await launch('', { userData: join(root, 'user'), args: ['--use-mock-keychain'], env: { PATH: `${pc.bin}:/usr/bin:/bin`, HOME: pc.home, STAND_IN_HOME: pc.home } })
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
  const ask = async (o) => {
    await page.waitForTimeout(300) // that the last one closed is heard a moment later
    await page.evaluate((o) => void window.kapecutConnect(o), o)
  }

  await ask({ change: true })
  await title('Pick your AI')
  await shoot('choose', true)
  await button(/^Use an API key/)
  // The key is typed in a window of its own, over the editor's
  const key = async () => {
    for (let i = 0; i < 100; i++, await page.waitForTimeout(100)) {
      const own = app.windows().find((w) => w.url().endsWith('/key.html'))
      if (own) return await own.locator('#connect-key-text:focus').waitFor(), own
    }
    throw new Error('No window for the key')
  }
  const own = await key()
  const shootKey = async (name) => {
    for (const t of ['light', 'coffee', 'glass', 'dark']) {
      await own.evaluate((t) => (document.documentElement.dataset.theme = t), t)
      await own.waitForTimeout(200)
      await own.screenshot({ path: join(out, `${name}-${t}.png`) })
    }
    console.log(name, await own.evaluate(() => [innerWidth, innerHeight, document.documentElement.scrollHeight]))
  }
  await shoot('key-behind')
  await shootKey('key')
  await own.getByLabel('Service').selectOption('Gemini')
  await shootKey('key-gemini')
  await own.getByLabel('Service').selectOption('Another one')
  await own.getByLabel('Address').fill(chat.address)
  await own.getByRole('textbox', { name: 'Model' }).fill('small-model')
  await own.getByLabel('Key', { exact: true }).fill('stand-in-key')
  await shootKey('key-other')
  await own.getByRole('button', { name: 'Check and use it' }).click()
  await own.locator('#connect-ai-status', { hasText: 'did not take' }).waitFor({ timeout: 15_000 })
  await shootKey('key-wrong')
  takes = true
  await own.getByRole('button', { name: 'Check and use it' }).click()
  await title('small-model is ready')
  await shoot('key-blind')
  await button('Go on')
  await dialog.waitFor({ state: 'hidden' })
  await ask({ change: true })
  await title('Pick your AI')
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
  await page.locator('#your-ai', { hasText: 'small-model, with your key' }).waitFor({ timeout: 15_000 })
  await page.waitForTimeout(700)
  await shoot('settings')
  await page.locator('#change-ai').click()
  await page.locator('.ai-list:popover-open').waitFor()
  await shoot('change')
} finally {
  await app.close()
  await chat.close()
}
