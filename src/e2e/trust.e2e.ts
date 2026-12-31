import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { mkdirSync, mkdtempSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launch } from './launch'
import { open, item, pick } from './menu'

// A Project KapeCut does not know is asked about once, before anything of it runs, whichever way it is opened (ADR 0024).
const ASKS = { KAPECUT_TRUST: '' }

/** A film whose page leaves a mark in the app page as soon as it runs. */
function film(root: string, name: string) {
  const dir = join(root, name)
  mkdirSync(join(dir, '.kapecut', 'film'), { recursive: true })
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ name, size: { w: 200, h: 200 }, fps: 30, scenes: ['one.html'] }))
  writeFileSync(join(dir, 'one.html'), '<canvas id="c" width="200" height="200"></canvas><script>top.ran = true; window.TOTAL = 1; window.renderAt = () => {}</script>')
  writeFileSync(join(dir, '.kapecut', 'film', 'asks.json'), JSON.stringify({ version: 1, asks: [{ id: 1, text: 'Make the title red', at: 1, state: 'waiting' }] }))
  return dir
}
/** Answers the question and keeps what was asked. */
const answer = (app: ElectronApplication, button: 'Open it' | 'Do not open') =>
  app.evaluate(({ dialog }, button) => {
    const asked = ((globalThis as any).asked ??= [])
    dialog.showMessageBox = (async (_win: unknown, o: Electron.MessageBoxOptions) => (asked.push(o), { response: o.buttons!.indexOf(button), checkboxChecked: false })) as unknown as typeof dialog.showMessageBox
  }, button)
const asked = (app: ElectronApplication): Promise<Electron.MessageBoxOptions[]> => app.evaluate(() => (globalThis as any).asked ?? [])
const choose = async (app: ElectronApplication, page: Page, dir: string) => {
  await app.evaluate(({ dialog }, dir) => void (dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [dir] })) as typeof dialog.showOpenDialog), dir)
  await pick(page, 'File', 'Open folder...')
}
const recent = async (page: Page, name: string) => {
  await open(page, 'File')
  await item(page, 'Recent Projects').click()
  await page.getByRole('menu', { name: 'Recent Projects', exact: true }).locator('.label', { hasText: name }).click()
}
const ran = (page: Page) => page.evaluate(() => !!(window as any).ran).catch(() => false)
const served = (page: Page) => page.evaluate(() => fetch('/project/one.html').then((r) => r.status))
const withRoot = async (run: (root: string) => Promise<unknown>) => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'kapecut-trust-')))
  await run(root).finally(() => rmSync(root, { recursive: true, force: true, maxRetries: 10 }))
}

test('a Project of somebody else: nothing of it runs before the answer, no leaves it alone, yes is asked once and holds after a rename', () =>
  withRoot(async (root) => {
    const dir = film(root, 'From a friend')
    const { app, page } = await launch({ userData: join(root, 'user'), env: ASKS, waitForExport: false })
    try {
      await answer(app, 'Do not open')
      await choose(app, page, dir)
      await expect.poll(async () => (await asked(app)).length).toBe(1)
      const [q] = await asked(app)
      expect(q.message).toContain('From a friend')
      expect(q.detail).toContain('Make the title red') // what waits for the AI is shown before it can be sent
      expect(q.buttons![q.defaultId!]).toBe('Do not open')
      await page.waitForTimeout(500)
      expect([await ran(page), await served(page)]).toEqual([false, 404])
      await expect(page.locator('#project')).toHaveText('No Project open')

      await answer(app, 'Open it')
      await choose(app, page, dir)
      await expect.poll(() => ran(page), { timeout: 15_000 }).toBe(true)
      expect(await asked(app)).toHaveLength(2)
      const to = join(root, 'My film')
      renameSync(dir, to)
      await choose(app, page, to)
      await expect(page.locator('#export')).toBeEnabled({ timeout: 15_000 })
      expect(await asked(app)).toHaveLength(2)
    } finally {
      await app.close()
    }
  }))

test('a Project of the user’s own from before this version opens without a question, from Home and from the list; another folder in its place does not', () =>
  withRoot(async (root) => {
    const [mine, other] = [film(root, 'Mine'), film(root, 'Other')]
    const userData = join(root, 'user')
    mkdirSync(userData)
    writeFileSync(join(userData, 'recent-projects.json'), JSON.stringify([mine, other])) // all an older KapeCut left
    const first = await launch({ userData, env: ASKS, waitForExport: false })
    try {
      await answer(first.app, 'Do not open')
      await first.page.locator('#home').getByRole('button', { name: /^Mine/ }).click()
      await expect.poll(() => ran(first.page), { timeout: 15_000 }).toBe(true)
      await recent(first.page, 'Other')
      await expect(first.page.locator('#project')).toContainText('Other', { timeout: 15_000 })
      expect(await asked(first.app)).toEqual([])
      // Somebody else's folder comes in its place, while it is on the list.
      renameSync(mine, join(root, 'Mine before'))
      await new Promise((r) => setTimeout(r, 50))
      film(root, 'Mine')
      await recent(first.page, 'Mine')
      await expect.poll(async () => (await asked(first.app)).length).toBe(1)
      await expect(first.page.locator('#project')).toContainText('Other')
      renameSync(other, join(root, 'Other before'))
      await new Promise((r) => setTimeout(r, 50))
      film(root, 'Other')
    } finally {
      await first.app.close()
    }
    // On Home it is asked about too, and nothing of it ran for its still.
    const next = await launch({ userData, env: ASKS, waitForExport: false, onLaunch: (app) => answer(app, 'Do not open') })
    try {
      await next.page.locator('#home').getByRole('button', { name: /^Other/ }).click()
      await expect.poll(async () => (await asked(next.app)).length, { timeout: 15_000 }).toBe(1)
      await expect(next.page.locator('#home')).toBeVisible()
      expect([await ran(next.page), await served(next.page)]).toEqual([false, 404])
    } finally {
      await next.app.close()
    }
  }))

test('a new Project, and a folder with no film in it, are not asked about', () =>
  withRoot(async (root) => {
    const clips = join(root, 'Clips')
    mkdirSync(clips)
    writeFileSync(join(clips, 'brief.txt'), 'x')
    const { app, page } = await launch({ userData: join(root, 'user'), env: ASKS, waitForExport: false })
    try {
      await answer(app, 'Do not open')
      await app.evaluate(({ app }, root) => app.setPath('videos', root), root)
      await pick(page, 'File', 'New project')
      await expect(page.locator('#project')).toContainText('New video', { timeout: 15_000 })
      await choose(app, page, clips)
      await expect(page.locator('#project')).toContainText('Clips', { timeout: 15_000 })
      expect(await asked(app)).toEqual([])
    } finally {
      await app.close()
    }
  }))
