// Pictures of the accounts (ADR 0035), with stand-in programs and made-up names: npm run shot:accounts -- [outDir]   (default: test-results/accounts; Mac and Linux)
// Writes: accounts-{dark,light,coffee,glass,min}, list-, sign-in- and same-{dark,light}, used-up-{dark,light}.png
import { chmodSync, mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { launch } from './launch.mjs'
import { standInComputer } from '../src/main/stand-in-connect.ts'

const out = resolve(process.argv[2] ?? 'test-results/accounts')
mkdirSync(out, { recursive: true })
const root = realpathSync(mkdtempSync(join(tmpdir(), 'kapecut-shot-')))
const shots = (page) => async (name, themes = ['light', 'dark']) => {
  for (const t of themes) {
    await page.evaluate((t) => (document.documentElement.dataset.theme = t), t)
    await page.waitForTimeout(300)
    await page.screenshot({ path: join(out, `${name}-${t}.png`) })
  }
  console.log(name)
}

const pc = standInComputer(root)
for (const agent of ['claude', 'codex']) (pc.has(agent), pc.signedIn(agent, 'pro'), pc.set(`${agent}-email`, 'mia@example.com'))
let app = await launch('', { userData: join(root, 'user'), env: { PATH: `${pc.bin}:/usr/bin:/bin`, HOME: pc.home, STAND_IN_HOME: pc.home } })
try {
  const page = await app.firstWindow()
  const shoot = shots(page)
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.locator('#menus').getByRole('menuitem', { name: 'File', exact: true }).click()
  await page.locator('#menus').getByRole('menuitem', { name: 'Settings...' }).click()
  await page.getByRole('button', { name: 'Add another Claude account' }).click({ timeout: 15_000 })
  const dialog = page.locator('#connect-ai')
  await dialog.locator('h2', { hasText: 'Sign in' }).waitFor({ timeout: 15_000 })
  await shoot('sign-in')
  pc.set('page-email', 'mia@example.com')
  pc.set('page-done', 'pro')
  await dialog.locator('h2', { hasText: 'here already' }).waitFor({ timeout: 15_000 })
  await shoot('same')
  pc.set('page-email', 'mia.work@example.com')
  await dialog.locator('#connect-ai-action').click()
  await dialog.waitFor({ state: 'hidden' })
  await page.getByRole('textbox', { name: 'Name of Claude, Account 2' }).fill('Work')
  await page.keyboard.press('Enter')
  await page.getByRole('button', { name: 'Use Claude, Work' }).click()
  await page.getByRole('button', { name: 'Use Claude, Account 1' }).waitFor({ timeout: 15_000 })
  await page.locator('#accounts').scrollIntoViewIfNeeded()
  await shoot('accounts', ['light', 'coffee', 'glass', 'dark'])
  await page.setViewportSize({ width: 1000, height: 600 })
  await page.locator('#accounts').evaluate((el) => el.scrollIntoView())
  await page.waitForTimeout(300)
  await page.screenshot({ path: join(out, 'accounts-min.png') })
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.locator('#change-ai').click()
  await page.locator('.ai-list:popover-open').waitFor()
  await page.waitForTimeout(700)
  await shoot('list')
} finally {
  await app.close()
}

// A Run whose plan is used up
const [film, bin] = [join(root, 'Coffee'), join(root, 'runs')]
for (const dir of [film, bin]) mkdirSync(dir)
writeFileSync(join(film, 'stand-in.txt'), 'used-up')
writeFileSync(join(bin, 'claude'), `#!/bin/sh\nexec "${process.execPath}" "${resolve('src/main/stand-in-agent.mjs')}" "$@"\n`)
chmodSync(join(bin, 'claude'), 0o755)
app = await launch(film, { userData: join(root, 'user2'), env: { PATH: `${bin}:/usr/bin:/bin`, HOME: pc.home } })
try {
  const page = await app.firstWindow()
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.getByRole('button', { name: /^From scratch/ }).click({ timeout: 15_000 })
  await page.getByRole('textbox', { name: 'What is your video about?' }).fill('coffee shop opening')
  await page.evaluate(() => window.kapecutConnect({ add: 'claude' }))
  await page.getByRole('button', { name: 'Start', exact: true }).click()
  await page.getByRole('button', { name: 'Use Claude, Account 2' }).waitFor({ timeout: 20_000 })
  await page.waitForTimeout(500)
  await shots(page)('used-up')
} finally {
  await app.close()
}
