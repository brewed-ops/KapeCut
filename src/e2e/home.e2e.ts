import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launch } from './launch'
import { pick } from './menu'

// Home (ADR 0034): all films in the editor's place while none is open.
function film(root: string, name: string, color: string, seconds: number, size = { w: 180, h: 320 }) {
  const dir = join(root, name)
  mkdirSync(dir)
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ size, fps: 30, scenes: ['a.html', 'a.html'] }))
  writeFileSync(join(dir, 'a.html'), `<canvas id="c"></canvas><script>
    const k = Number(new URLSearchParams(location.search).get('scale') ?? 1), c = document.getElementById('c'), g = c.getContext('2d')
    c.width = 2 * Math.round(${size.w} * k / 2); c.height = 2 * Math.round(${size.h} * k / 2)
    window.TOTAL = ${seconds}
    window.renderAt = (t) => { g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height); if (t > 0.5) { g.fillStyle = '${color}'; g.fillRect(0, 0, c.width, c.height / 2) } }
  </script>`)
  return dir
}
const setUp = (list: (root: string) => string[]) => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'kapecut-home-')))
  const userData = join(root, 'user')
  mkdirSync(userData)
  writeFileSync(join(userData, 'recent-projects.json'), JSON.stringify(list(root)))
  return { root, userData }
}
const card = (page: Page, name: string) => page.locator('#home-films .film').filter({ has: page.locator('.name', { hasText: new RegExp(`^${name}$`) }) })
const names = (page: Page) => page.locator('#home-films .film .name')
/** The top middle of a film's still, null until it is there. */
const colour = (page: Page, name: string) =>
  card(page, name).locator('img').evaluate((img: HTMLImageElement) => {
    if (!img.naturalWidth) return null
    const g = Object.assign(document.createElement('canvas'), { width: img.naturalWidth, height: img.naturalHeight }).getContext('2d')!
    g.drawImage(img, 0, 0)
    return [...g.getImageData(img.naturalWidth / 2, 10, 1, 1).data.slice(0, 3)].map((n) => Math.round(n / 51))
  }, undefined, { timeout: 1000 }).catch(() => null)
/** The trash of the tests: a folder. Nothing goes to the user's own. */
const trashIn = (app: ElectronApplication, bin: string) =>
  app.evaluate(({ shell }, bin) => {
    shell.trashItem = async (path) => process.getBuiltinModule('node:fs').renameSync(path, `${bin}/${path.split(/[\\/]/).pop()}`)
  }, bin)

test('KapeCut opens on Home: each film with its still, its length and one click to open it, and a way back', async () => {
  const { root, userData } = setUp((root) => [film(root, 'Red', '#ff0000', 2), join(root, 'Away'), film(root, 'Blue', '#0000ff', 4, { w: 320, h: 180 })])
  const { app, page } = await launch({ userData, waitForExport: false })
  try {
    await expect(names(page)).toHaveText(['Red', 'Away', 'Blue'], { timeout: 15_000 })
    await expect(page.locator('#main')).toBeHidden()
    await expect(page.locator('#home-films > li').first()).toContainText('New project')
    await expect(card(page, 'Away')).toContainText('Its disk may not be plugged in')
    await expect(card(page, 'Away').locator('.open')).toHaveAttribute('aria-disabled', 'true')
    await expect.poll(() => colour(page, 'Red'), { timeout: 30_000 }).toEqual([5, 0, 0])
    await expect.poll(() => colour(page, 'Blue'), { timeout: 30_000 }).toEqual([0, 0, 5])
    await expect(card(page, 'Red').locator('.length')).toHaveText('0:04')
    await expect(card(page, 'Blue').locator('.length')).toHaveText('0:08')
    await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length)).toBe(1) // the window that made them is gone

    await card(page, 'Blue').locator('.open').click()
    await expect(page.locator('#export')).toBeEnabled({ timeout: 15_000 })
    await expect(page.locator('#home')).toBeHidden()
    expect(existsSync(join(userData, 'session.json'))).toBe(true)
    await page.getByRole('button', { name: 'Home', exact: true }).click()
    await expect(names(page)).toHaveText(['Blue', 'Red', 'Away'], { timeout: 15_000 })
    await expect(card(page, 'Blue')).toContainText('Opened today')
    expect(await page.evaluate(() => fetch('/project/a.html').then((r) => r.status))).toBe(404)
    expect(existsSync(join(userData, 'session.json'))).toBe(false)

    // Only by keyboard: the arrows, Enter, and Home in the File menu
    await card(page, 'Blue').locator('.open').focus()
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('Enter')
    await expect(page.locator('#project')).toContainText('Red', { timeout: 15_000 })
    await pick(page, 'File', 'Home')
    await expect(names(page)).toHaveText(['Red', 'Blue', 'Away'], { timeout: 15_000 })
  } finally {
    await app.close()
    rmSync(root, { recursive: true, force: true, maxRetries: 10 })
  }
})

test('the three dots of a film: rename, remove, and delete, which asks first and moves it to the trash', async () => {
  const { root, userData } = setUp((root) => [film(root, 'Red', '#ff0000', 2), film(root, 'Many', '#0000ff', 2), join(root, 'Away')])
  mkdirSync(join(root, 'Many', 'Inner'))
  writeFileSync(join(root, 'Many', 'Inner', 'project.json'), '{}')
  mkdirSync(join(root, 'bin'))
  const { app, page } = await launch({ userData, waitForExport: false })
  const items = page.getByRole('menuitem')
  const menu = page.getByRole('menu')
  try {
    await trashIn(app, join(root, 'bin'))
    // By keyboard
    await card(page, 'Red').locator('.open').focus()
    await page.keyboard.press('Tab')
    await expect(page.getByRole('button', { name: 'More for Red' })).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(menu.locator('button')).toHaveText(['Open', 'Rename...', /^Show in/, 'Remove from the list...', 'Delete...'])
    await expect(items.getByText('Open').or(menu.getByText('Open', { exact: true })).first()).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(menu).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'More for Red' })).toBeFocused()
    await page.keyboard.press('Enter')
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')
    await page.getByLabel('Name', { exact: true }).fill('Kape Tuesday')
    await page.keyboard.press('Enter')
    await expect(names(page)).toHaveText(['Kape Tuesday', 'Many', 'Away'])
    expect(JSON.parse(readFileSync(join(root, 'Red', 'project.json'), 'utf8')).name).toBe('Kape Tuesday')

    // By right click. A film that is away can only leave the list.
    await card(page, 'Away').click({ button: 'right' })
    await expect(menu.locator('button:not([aria-disabled])')).toHaveText(['Remove from the list...'])
    await menu.getByText('Remove from the list...').click()
    await page.getByRole('dialog').getByRole('button', { name: 'Remove', exact: true }).click()
    await expect(names(page)).toHaveText(['Kape Tuesday', 'Many'])

    const ask = async (name: string) => {
      await card(page, name).click({ button: 'right' })
      await menu.getByText('Delete...').click()
    }
    await ask('Many')
    await expect(page.locator('#home-status')).toContainText('Another film is in this folder')
    await expect(page.getByRole('dialog')).toHaveCount(0)

    await ask('Kape Tuesday')
    const question = page.getByRole('dialog', { name: 'Delete the film' })
    await expect(question).toContainText('Delete “Kape Tuesday”?')
    await expect(question).toContainText('2 files')
    await question.getByRole('button', { name: 'Cancel' }).click()
    expect(existsSync(join(root, 'Red'))).toBe(true) // unchanged
    // It is looked at again at the click: here another folder came in its place
    await ask('Kape Tuesday')
    renameSync(join(root, 'Red'), join(root, 'Before'))
    await new Promise((r) => setTimeout(r, 50))
    film(root, 'Red', '#00ff00', 2)
    await question.getByRole('button', { name: 'Delete' }).click()
    await expect(question).toContainText('another folder')
    rmSync(join(root, 'Red'), { recursive: true })
    renameSync(join(root, 'Before'), join(root, 'Red'))
    await question.getByRole('button', { name: 'Delete' }).click()
    await expect(question).toBeHidden()
    await expect(names(page)).toHaveText(['Many'])
    expect([existsSync(join(root, 'Red')), existsSync(join(root, 'bin', 'Red', 'a.html'))]).toEqual([false, true])
  } finally {
    await app.close()
    rmSync(root, { recursive: true, force: true, maxRetries: 10 })
  }
})

test('many films are searched by name, and a film that changes leaves the other cards as they are', async () => {
  const { root, userData } = setUp((root) => [film(root, 'Red', '#ff0000', 2), ...Array.from({ length: 9 }, (_, i) => join(root, `Away ${i}`))])
  const { app, page } = await launch({ userData, waitForExport: false })
  try {
    await expect(names(page)).toHaveCount(10, { timeout: 15_000 })
    await card(page, 'Away 3').evaluate((c) => (c.dataset.same = 'yes'))
    await expect.poll(() => colour(page, 'Red'), { timeout: 30_000 }).toEqual([5, 0, 0])
    await expect(card(page, 'Away 3')).toHaveAttribute('data-same', 'yes')
    const search = page.getByRole('searchbox', { name: 'Search your films' })
    await search.fill('rED')
    await expect(names(page)).toHaveText(['Red'])
    await search.fill('zebra')
    await expect(page.locator('#home-none')).toHaveText('No film is called “zebra”')
    await expect(page.locator('#home-films > li')).toHaveCount(1)
    await search.fill('')
    await expect(names(page)).toHaveCount(10)
  } finally {
    await app.close()
    rmSync(root, { recursive: true, force: true, maxRetries: 10 })
  }
})
