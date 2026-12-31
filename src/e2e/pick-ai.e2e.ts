import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join, resolve } from 'node:path'
import { fakeAgent } from './fake-agent'
import { launch } from './launch'

// Which AI works is seen and changed where it is started. Both are the stand-in here, both signed in: no account, nothing real.
const STAND_IN = resolve('src/main/stand-in-agent.mjs')
type On = { page: Page; app: ElectronApplication; dir: string; picked: () => string | undefined }
async function withBoth(play: string, run: (on: On) => Promise<unknown>) {
  const root = mkdtempSync(join(tmpdir(), 'kapecut-both-e2e-'))
  const [dir, bin, userData] = ['Film', 'bin', 'user'].map((name) => join(root, name))
  for (const d of [dir, bin]) mkdirSync(d)
  writeFileSync(join(dir, 'stand-in.txt'), play)
  for (const name of ['claude', 'codex'])
    fakeAgent(bin, STAND_IN, name)
  const { app, page } = await launch({ project: dir, userData, waitForExport: false, env: { PATH: bin + delimiter + process.env.PATH } })
  const settings = join(userData, 'settings.json')
  try {
    await page.getByRole('button', { name: /^From scratch/ }).click({ timeout: 15_000 })
    await run({ page, app, dir, picked: () => (existsSync(settings) ? JSON.parse(readFileSync(settings, 'utf8')).agent : undefined) })
  } finally {
    await app.close()
    rmSync(root, { recursive: true, force: true, maxRetries: 10 })
  }
}
const control = (page: Page) => page.getByRole('button', { name: /^Your AI: / })
const list = (page: Page) => page.getByRole('menu', { name: 'Your AI' })
const row = (page: Page, name: string) => list(page).getByRole('menuitemradio', { name })
const words = (page: Page) => page.getByRole('textbox', { name: 'What is your video about?' })
const start = (page: Page) => page.getByRole('button', { name: 'Start', exact: true })
const status = (page: Page) => page.locator('#run-text')

test('never in silence: Start asks which; in the editor another one is picked while it works, and does what is asked next', async () => {
  await withBoth('film', async ({ page, dir, picked }) => {
    await expect(control(page)).toHaveAccessibleName('Your AI: Not picked yet. Pick', { timeout: 15_000 })
    await words(page).fill('coffee shop opening')
    await start(page).click()
    const dialog = page.locator('#connect-ai')
    await expect(dialog.getByRole('heading')).toHaveText('Pick your AI', { timeout: 15_000 })
    expect([existsSync(join(dir, 'got.json')), picked()]).toEqual([false, undefined])
    await dialog.getByRole('button', { name: /^Claude/ }).click()
    await expect(status(page)).toHaveText('Claude is making your film.', { timeout: 15_000 })
    expect(picked()).toBe('claude')

    writeFileSync(join(dir, 'go-on.txt'), '')
    await expect(page.locator('#scene-list > li')).toHaveCount(1, { timeout: 15_000 })
    await expect(control(page)).toHaveAccessibleName('Your AI: Claude. Change')
    await control(page).click()
    await expect(list(page)).toHaveAccessibleDescription(/^Claude is at work\. Another pick counts from the next thing you ask for\./)
    await row(page, 'ChatGPT').click()
    await expect(control(page)).toHaveAccessibleName('Your AI: ChatGPT. Change')
    await expect(page.locator('#ask-says')).toHaveText('ChatGPT works from the next thing you ask for.')
    await expect(status(page)).toHaveText('Claude is making your film.')
    await page.getByRole('textbox', { name: 'Ask for a change' }).fill('wait, then bigger')
    await page.keyboard.press('Enter')
    await expect(page.locator('#ask-says')).toContainText('Noted.', { timeout: 15_000 })
    writeFileSync(join(dir, 'end.txt'), '')
    await expect(status(page)).toHaveText('ChatGPT is changing your film.', { timeout: 40_000 })
    writeFileSync(join(dir, 'go-ask.txt'), '')
    await expect(status(page)).toHaveText(/^Your film is ready/, { timeout: 20_000 })
    expect(readFileSync(join(dir, 'changes.jsonl'), 'utf8')).toContain('"exec"')
    for (const [width, height] of [[1280, 900], [1000, 600], [800, 600]]) {
      await page.setViewportSize({ width, height })
      await expect(control(page)).toBeInViewport({ ratio: 1 })
      await expect(page.getByRole('button', { name: 'Ask', exact: true })).toBeInViewport({ ratio: 1 })
      expect(await page.locator('#ask-text').evaluate((el) => el.clientWidth), `${width}`).toBeGreaterThanOrEqual(200)
    }
  })
})

test('picked by keyboard before Start; its plan used up, one press goes on with the other', async () => {
  await withBoth('used-up', async ({ page, dir, picked }) => {
    await words(page).fill('coffee shop opening')
    await expect(control(page)).toHaveAccessibleName(/Not picked yet/, { timeout: 15_000 })
    await control(page).focus()
    await page.keyboard.press('Enter')
    await expect(row(page, 'ChatGPT')).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(list(page)).toBeHidden()
    await expect(control(page)).toBeFocused()
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('ArrowDown')
    await expect(row(page, 'Claude')).toBeFocused()
    await expect(row(page, 'Claude')).toContainText('Signed in')
    await page.keyboard.press('Enter')
    await expect(control(page)).toHaveAccessibleName('Your AI: Claude. Change')
    await expect(control(page)).toBeFocused()
    expect(picked()).toBe('claude')
    await start(page).click()
    await expect(status(page)).toHaveText(/^Your Claude plan is used up for now/, { timeout: 15_000 })
    const ways = page.locator('#run-next').getByRole('button')
    await expect(ways).toHaveText(['Use ChatGPT', 'Go on', 'Go on by hand'])
    writeFileSync(join(dir, 'stand-in.txt'), 'film')
    await ways.first().click()
    await expect(status(page)).toHaveText('ChatGPT is making your film.', { timeout: 15_000 })
    expect(picked()).toBe('codex')
  })
})

test('its plan used up, the film is made by hand after one press', async () => {
  await withBoth('used-up', async ({ page }) => {
    await words(page).fill('coffee shop opening')
    await control(page).click()
    await row(page, 'Claude').click()
    await start(page).click()
    await expect(status(page)).toHaveText('Your Claude plan is used up for now. Go on when it is back, or use another AI. You can also make the film yourself.', { timeout: 15_000 })
    await page.locator('#run-next').getByRole('button', { name: 'Go on by hand' }).press('Enter')
    await expect(page.locator('.set-up h2')).toHaveText('What film do you want to make?')
    await expect(status(page)).toBeHidden()
    await expect(page.locator('.set-up button', { hasText: 'Add files' })).toBeFocused()
  })
})

test('what was known last is there at once, then what is true; and it fits', async () => {
  await withBoth('film', async ({ page, app }) => {
    await control(page).click()
    await row(page, 'Claude').click()
    await expect(control(page)).toHaveAccessibleName('Your AI: Claude. Change')
    // The programs are asked, and do not answer until told to.
    await app.evaluate(({ ipcMain }) => {
      ipcMain.removeHandler('connect:look')
      ipcMain.handle('connect:look', () => new Promise((done) => Object.assign(globalThis, { answer: () => done({ accounts: [], used: null, picked: 'claude', states: { claude: 'signed-out', codex: 'ready' } }) })))
    })
    await page.evaluate(() => sessionStorage.removeItem('ais-asked')) // as after KapeCut was closed
    await page.reload()
    await expect(control(page)).toHaveAccessibleName('Your AI: Claude. Change', { timeout: 15_000 })
    await expect.poll(() => app.evaluate(() => 'answer' in globalThis)).toBe(true)
    await app.evaluate(() => (globalThis as unknown as { answer: () => void }).answer())
    await expect(control(page)).toHaveAccessibleName('Your AI: Claude, not signed in. Change')
    for (const way of ['scratch', 'follow'] as const) {
      if (way === 'follow') await page.locator('#follow .back').click(), await page.getByRole('button', { name: /^Follow a video/ }).click()
      for (const [width, height] of [[1280, 900], [1000, 600], [800, 600]]) {
        await page.setViewportSize({ width, height })
        await expect(control(page)).toBeInViewport({ ratio: 1 })
        await expect(page.locator(way === 'scratch' ? '#scratch-start' : '#follow-study')).toBeInViewport({ ratio: 1 })
        expect(await page.locator('#follow').evaluate((el) => el.scrollWidth <= el.clientWidth), `${way} ${width}`).toBe(true)
      }
      await page.setViewportSize({ width: 1280, height: 900 })
    }
  })
})

test('the plan of one account is used up: the other one is offered by its name, and only a press goes on with it, where it stopped', async () => {
  await withBoth('used-up', async ({ page, dir }) => {
    await words(page).fill('coffee shop opening')
    await control(page).click()
    await row(page, 'Claude').click()
    await expect(control(page)).toHaveAccessibleName('Your AI: Claude. Change')
    expect(await page.evaluate(() => (window as any).kapecutConnect({ add: 'claude' }))).toBe('claude')
    await expect(control(page)).toHaveAccessibleName('Your AI: Claude, Account 1. Change', { timeout: 15_000 })
    await start(page).click()
    await expect(status(page)).toHaveText(/^Your Claude plan is used up for now/, { timeout: 15_000 })
    const ways = page.locator('#run-next').getByRole('button')
    await expect(ways).toHaveText(['Use Claude, Account 2', 'Go on', 'Go on by hand'])
    const own = () => JSON.parse(readFileSync(join(dir, 'got.json'), 'utf8')).own
    expect(own()).toBeUndefined()
    writeFileSync(join(dir, 'stand-in.txt'), 'film')
    await ways.first().click()
    await expect(status(page)).toHaveText('Claude is making your film.', { timeout: 15_000 })
    await expect.poll(own).toMatch(/[\\/]accounts[\\/][0-9a-f-]{36}$/)
    await expect(control(page)).toHaveAccessibleName('Your AI: Claude, Account 2. Change')
  })
})
