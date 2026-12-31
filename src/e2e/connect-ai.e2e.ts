import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { findOnPath, withInstallDirs } from '../main/setup-checks'
import { standInComputer } from '../main/stand-in-connect'
import { launch, settingsIn } from './launch'
import { openSettings } from './menu'

// Connect your AI (#112) on a computer of stand-ins: a temp home, stand-in programs and, off Windows, a curl that hands over a
// stand-in installer. No real program, installer, account or browser.
const WIN = process.platform === 'win32'
const DIRS = WIN ? [] : ['/usr/bin', '/bin']

async function start(root: string, set: (pc: ReturnType<typeof standInComputer>) => void, project?: string) {
  const pc = standInComputer(root)
  set(pc)
  // ffmpeg by its own folder: the PATH of this computer may hold the real programs.
  const ffmpeg = dirname(findOnPath('ffmpeg') ?? findOnPath('ffmpeg', { PATH: withInstallDirs('', '/') })!)
  const PATH = [pc.bin, ...DIRS, ...(WIN ? [ffmpeg, process.env.PATH ?? ''] : [])].join(WIN ? ';' : ':')
  const { app, page } = await launch({ waitForExport: false, project, userData: join(root, 'user'), env: { PATH, HOME: pc.home, USERPROFILE: pc.home, STAND_IN_HOME: pc.home } })
  return { pc, app, page, dialog: page.getByRole('dialog', { name: /./ }).and(page.locator('#connect-ai')) }
}
const calls = (home: string) => (existsSync(join(home, 'calls.txt')) ? readFileSync(join(home, 'calls.txt'), 'utf8') : '')
/** What Start and the New Project screen do: ask, and go on with the answer. */
const ask = (page: Page, o: object = {}) => page.evaluate((o) => void (window as any).kapecutConnect(o).then((a: string | null) => (document.title = `went on: ${a}`)), o)
const wentOn = (page: Page, agent: string | null) => expect.poll(() => page.title(), { timeout: 20_000 }).toBe(`went on: ${agent}`)
const inRoot = async (body: (root: string) => Promise<void>) => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'kapecut-connect-e2e-')))
  try {
    await body(root)
  } finally {
    rmSync(root, { recursive: true, force: true, maxRetries: 10 })
  }
}
const online = (app: ElectronApplication, on: boolean) => app.evaluate(({ net }, on) => void (net.isOnline = () => on), on)
const ready = (page: Page) => expect(page.locator('#menus')).toBeVisible({ timeout: 20_000 })

test('there and signed in: it goes on and the dialog is never seen', () =>
  inRoot(async (root) => {
    const { app, page, dialog, pc } = await start(root, (pc) => (pc.has('codex'), pc.signedIn('codex')))
    try {
      await ready(page)
      await page.evaluate(() => new MutationObserver(() => ((window as any).seen = true)).observe(document.querySelector('#connect-ai')!, { attributes: true }))
      await ask(page)
      await wentOn(page, 'codex')
      expect(await page.evaluate(() => (window as any).seen)).toBeUndefined()
      await expect(dialog).toBeHidden()
      expect(calls(pc.home)).not.toMatch(/login$/m)
    } finally {
      await app.close()
    }
  }))

test('the choices; the sign-in page closed, opened again and done; no internet; wrong plan; then Settings names it and changes it', () =>
  inRoot(async (root) => {
    const { app, page, dialog, pc } = await start(root, (pc) => (pc.has('codex'), pc.has('claude')))
    try {
      await ready(page)
      await ask(page)
      await expect(dialog.locator('#connect-ai-choices button b')).toHaveText(['ChatGPT', 'Claude', ...(process.platform === 'linux' ? [] : ['Google Antigravity']), 'Use an API key'])
      await expect(dialog).toContainText('A free account may be enough')
      await expect(dialog).toContainText('Needs a paid plan, not the free one')
      await expect(dialog).toContainText('31 December 2026')

      await online(app, false)
      await dialog.getByRole('button', { name: /^Claude/ }).click()
      await expect(dialog.getByRole('heading')).toHaveText('No internet')
      await online(app, true)
      await dialog.getByRole('button', { name: 'Try again' }).click()
      await expect(dialog.getByRole('heading')).toHaveText('Sign in to Claude')
      await expect(dialog.locator('#connect-ai-status')).toHaveText('Closed the page?')
      await expect(dialog.locator('#connect-ai-steps')).toBeHidden() // nothing was installed
      const pages = () => calls(pc.home).match(/^claude auth login$/gm)?.length ?? 0
      await expect.poll(pages, { timeout: 15_000 }).toBe(1)
      await dialog.getByRole('button', { name: 'Open it again' }).click()
      await expect.poll(pages, { timeout: 15_000 }).toBe(2)
      pc.set('page-done', 'none') // signed in, with a free account
      await expect(dialog.getByRole('heading')).toHaveText('This plan does not work here', { timeout: 15_000 })
      expect(await dialog.innerText()).not.toContain('example.com') // neither the link nor the address
      pc.set('page-done', '')
      await dialog.getByRole('button', { name: 'Pick another' }).click()
      await dialog.getByRole('button', { name: /^ChatGPT/ }).click()
      await expect(dialog.getByRole('heading')).toHaveText('Sign in to ChatGPT')
      pc.set('page-done', 'free')
      await wentOn(page, 'codex')
      await expect(dialog).toBeHidden()

      await openSettings(page)
      const settings = page.getByRole('dialog', { name: 'Settings' })
      await expect(settings.locator('#your-ai')).toHaveText('ChatGPT, signed in', { timeout: 15_000 })
      pc.signedIn('claude', 'pro')
      await settings.getByRole('button', { name: 'Change' }).click()
      const list = settings.getByRole('menu', { name: 'Your AI' })
      await expect(list.getByRole('menuitemradio', { name: /^ChatGPT/ })).toBeChecked()
      await expect(list.getByRole('menuitemradio', { name: /^Claude/ })).toContainText('Signed in', { timeout: 15_000 })
      await page.keyboard.press('Escape') // one Escape, one window
      await expect(list).toBeHidden()
      await expect(settings).toBeVisible()
      await settings.getByRole('button', { name: 'Change' }).click()
      await list.getByRole('menuitemradio', { name: /^Claude/ }).click()
      await expect(settings.locator('#your-ai')).toHaveText('Claude, signed in', { timeout: 15_000 })
      await expect.poll(() => settingsIn(join(root, 'user')).agent).toBe('claude')
    } finally {
      await app.close()
    }
  }))

test('both signed in and none picked: it asks, and an Enter still held picks nothing; one that is signed out later offers the other', () =>
  inRoot(async (root) => {
    const { app, page, dialog, pc } = await start(root, (pc) => (pc.has('codex'), pc.signedIn('codex'), pc.has('claude'), pc.signedIn('claude', 'pro')))
    try {
      await ready(page)
      await ask(page)
      await expect(dialog.getByRole('heading', { name: 'Pick your AI' })).toBeFocused({ timeout: 15_000 })
      await expect(dialog.locator('#connect-ai-choices em')).toHaveText(['Signed in', 'Signed in'])
      await page.keyboard.press('Enter')
      await expect(dialog).toBeVisible()
      await dialog.getByRole('button', { name: /^Claude/ }).click()
      await wentOn(page, 'claude')
      expect(JSON.parse(readFileSync(join(root, 'user', 'settings.json'), 'utf8')).agent).toBe('claude')
      rmSync(join(pc.home, 'claude-signed-in.txt'))
      await ask(page)
      await expect(dialog.getByRole('heading')).toHaveText('Claude is not signed in', { timeout: 15_000 })
      await dialog.getByRole('button', { name: /^ChatGPT/ }).click()
      await wentOn(page, 'codex')
      expect(calls(pc.home)).not.toMatch(/login$/m)
    } finally {
      await app.close()
    }
  }))

test('a run that ended for the account goes to the sign-in or the other choice; Not now says so and ends the sign-in', () =>
  inRoot(async (root) => {
    const { app, page, dialog, pc } = await start(root, (pc) => (pc.has('codex'), pc.signedIn('codex')))
    try {
      await ready(page)
      await ask(page, { after: { agent: 'codex', why: 'wrong-plan' } })
      await expect(dialog.getByRole('button')).toHaveText(['Pick another', 'Not now'])
      await dialog.getByRole('button', { name: 'Not now' }).click()
      await wentOn(page, null)
      await page.evaluate(() => (document.title = ''))
      await ask(page, { after: { agent: 'codex', why: 'needs-sign-in' } }) // though its status still says signed in
      await expect(dialog.getByRole('heading')).toHaveText('Sign in to ChatGPT', { timeout: 15_000 })
      await dialog.getByRole('button', { name: 'Not now' }).click()
      await wentOn(page, null)
      await expect(dialog).toBeHidden()
      await expect.poll(() => calls(pc.home)).toMatch(/^codex login$/m)
    } finally {
      await app.close()
    }
  }))

test('not on this computer: installed with progress, signed in and used, with no restart; a blocked install says so', () => {
  test.skip(WIN, 'PowerShell gets the installer itself there: no stand-in can take its place')
  test.skip(!!(findOnPath('claude', { PATH: withInstallDirs('', '/') }) ?? findOnPath('codex', { PATH: withInstallDirs('', '/') })), 'this computer has a real one where KapeCut always looks')
  return inRoot(async (root) => {
    const { app, page, dialog, pc } = await start(root, (pc) => (pc.has('opencode'), pc.set('how-install', 'blocked')))
    try {
      await ready(page)
      await ask(page)
      await dialog.getByRole('button', { name: /^ChatGPT/ }).click()
      await expect(dialog.getByRole('heading')).toHaveText('Not allowed here', { timeout: 15_000 })
      await expect(dialog.getByRole('button')).toHaveText(['Pick another', 'Not now'])
      pc.set('how-install', 'slow')
      await dialog.getByRole('button', { name: 'Pick another' }).click()
      await dialog.getByRole('button', { name: /^ChatGPT/ }).click()
      await expect(dialog.locator('#connect-ai-status')).toHaveText('Downloading, 3 MB so far', { timeout: 15_000 })
      await expect(dialog.locator('[aria-current="step"]')).toHaveText('Download')
      pc.set('go-on', '')
      await expect(dialog.getByRole('heading')).toHaveText('Sign in to ChatGPT', { timeout: 15_000 })
      pc.set('page-done', 'free')
      await wentOn(page, 'codex')
      expect(findOnPath('codex', { PATH: join(pc.home, '.local', 'bin') })).not.toBeNull()
    } finally {
      await app.close()
    }
  })
})

test('before Start it says what ChatGPT can read beyond the film, and an old one can be made new there', () =>
  inRoot(async (root) => {
    const project = join(root, 'Film')
    mkdirSync(project)
    const { app, page, dialog, pc } = await start(root, (pc) => (pc.has('codex'), pc.signedIn('codex'), pc.set('codex-version', '0.137.0'), pc.set('how-install', 'slow')), project)
    try {
      await page.getByRole('button', { name: /^From scratch/ }).click({ timeout: 20_000 })
      const line = page.locator('#follow .reads')
      const renew = line.getByRole('button', { name: 'Get the new one' })
      const says = `${WIN ? 'On Windows, ChatGPT' : 'This version of ChatGPT'} can read every file you can open on this computer, not only your film.`
      await expect(line).toBeVisible({ timeout: 15_000 })
      await expect(line).toContainText(says)
      await page.getByRole('button', { name: /^Your AI: / }).click()
      await expect(page.getByRole('menu', { name: 'Your AI' })).toHaveAccessibleDescription(says)
      await page.keyboard.press('Escape')
      for (const [width, height] of [[1280, 900], [1000, 600]]) {
        await page.setViewportSize({ width, height })
        await expect(line).toBeInViewport({ ratio: 1 })
        await expect(page.getByRole('button', { name: 'Start', exact: true })).toBeInViewport({ ratio: 1 })
      }
      if (WIN) return void (await expect(renew).toBeHidden()) // a newer one is no help there
      await renew.click()
      await expect(dialog.locator('#connect-ai-status')).toHaveText('Downloading, 3 MB so far', { timeout: 15_000 })
      pc.set('codex-version', '0.178.0')
      pc.set('go-on', '')
      await expect(dialog).toBeHidden({ timeout: 15_000 })
      await expect(line).toBeHidden({ timeout: 15_000 })
    } finally {
      await app.close()
    }
  }))

test('two accounts of one AI: added in Settings, named, used and removed; whose they are is said in a window of the system and nowhere on the page', () =>
  inRoot(async (root) => {
    const { app, page, dialog, pc } = await start(root, (pc) => (pc.has('claude'), pc.signedIn('claude', 'pro'), pc.set('claude-email', 'mia@example.com')))
    const boxes = () => app.evaluate(() => (globalThis as any).boxes as { message: string; detail: string }[])
    try {
      await ready(page)
      await app.evaluate(({ dialog }) => {
        const g = globalThis as any
        g.boxes = []
        dialog.showMessageBox = (async (_win: unknown, box: any) => (g.boxes.push(box), { response: box.buttons.length - 1, checkboxChecked: false })) as any
      })
      await page.evaluate(() => {
        const seen = ((window as any).seen = [] as string[])
        new MutationObserver(() => seen.push(document.body.innerText)).observe(document.body, { subtree: true, childList: true, characterData: true })
      })
      await openSettings(page)
      const card = page.locator('#accounts')
      await card.getByRole('button', { name: 'Add another Claude account' }).click({ timeout: 15_000 })
      await expect(dialog.getByRole('heading')).toHaveText('Sign in to Claude', { timeout: 20_000 })
      await expect(dialog).toContainText('It may know the account you have here already')
      pc.set('page-email', 'mia@example.com')
      pc.set('page-done', 'pro')
      await expect(dialog.getByRole('heading')).toHaveText('That one is here already', { timeout: 20_000 })
      pc.set('page-email', 'mia.work@example.com')
      await dialog.getByRole('button', { name: 'Open the page again' }).click()
      await expect(dialog).toBeHidden({ timeout: 20_000 })

      const name = card.getByRole('textbox', { name: 'Name of Claude, Account 2' })
      await name.fill('Work')
      await page.keyboard.press('Enter')
      await expect(page.locator('#your-ai')).toHaveText('Claude, Account 1', { timeout: 15_000 })
      await card.getByRole('button', { name: 'Use Claude, Work' }).click()
      await expect(page.locator('#your-ai')).toHaveText('Claude, Work', { timeout: 15_000 })
      await card.getByRole('button', { name: 'Show whose accounts these are' }).click()
      await expect.poll(async () => (await boxes()).at(-1)?.detail, { timeout: 15_000 }).toBe('Claude, Account 1: mia@example.com, Pro plan\nClaude, Work: mia.work@example.com, Pro plan')
      expect(await page.evaluate(() => JSON.stringify([(window as any).seen, document.documentElement.outerHTML, { ...localStorage }, { ...sessionStorage }]))).not.toContain('example.com')

      await card.getByRole('button', { name: 'Remove Claude, Work from KapeCut' }).click()
      await expect(card.getByRole('textbox')).toHaveCount(1, { timeout: 15_000 })
      expect((await boxes()).at(-1)!.message).toBe('Remove “Work” from KapeCut?')
      await expect(page.locator('#your-ai')).toHaveText('Claude, signed in')
    } finally {
      await app.close()
    }
  }))
