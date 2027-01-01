import { expect, test, type Page } from '@playwright/test'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { answered, launch } from './launch'
import { openSettings } from './menu'

// Settings > Brand (ADR 0041), as a user has it: what the store refuses is in src/main/brand/brand.test.ts.
const LOGO = resolve('resources/logo/kapecut-48.png')
const FONT = resolve('src/renderer/styles/fonts/archivo-black-latin.woff2')
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 40"><rect width="80" height="40" fill="#ff5722"/></svg>'

const panel = (page: Page) => page.getByRole('dialog', { name: 'Settings' })
const openBrand = async (page: Page) => {
  await openSettings(page)
  await panel(page).getByRole('navigation').getByRole('button', { name: 'Brand' }).click()
}
/** Gives the page files as a drop or a paste of the user's does. */
const give = (page: Page, type: 'drop' | 'paste', at: string, files: { name: string; type: string; data: string }[]) =>
  page.locator(at).evaluate((el, { type, files }) => {
    const data = new DataTransfer()
    for (const f of files) data.items.add(new File([Uint8Array.from(atob(f.data), (c) => c.charCodeAt(0))], f.name, { type: f.type }))
    if (type === 'paste') (el as HTMLElement).focus()
    el.dispatchEvent(type === 'drop' ? new DragEvent('drop', { dataTransfer: data, bubbles: true, cancelable: true }) : new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
  }, { type, files })
const b64 = (data: string | Buffer) => Buffer.from(data).toString('base64')

test('a Brand is made with the keyboard, filled, kept over a restart, copied and deleted', async () => {
  const userData = mkdtempSync(join(tmpdir(), 'kapecut-user-'))
  const [root, bin] = [join(userData, 'brands'), join(userData, 'bin')]
  mkdirSync(bin)
  const cards = () => readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => JSON.parse(readFileSync(join(root, d.name, 'brand.json'), 'utf8')))
  let { app, page } = await launch({ userData, waitForExport: false })
  await openBrand(page)
  const status = page.locator('#settings-status')

  // Made and named without a mouse
  await page.getByRole('button', { name: 'Make a brand' }).focus()
  await page.keyboard.press('Enter')
  const name = panel(page).getByRole('textbox', { name: 'Name' })
  await expect(name).toBeFocused()
  await page.keyboard.type('Corner Cafe')
  await page.keyboard.press('Tab')
  const used = panel(page).getByRole('switch', { name: 'Use for new films' })
  await expect(used).toBeFocused()
  await expect(used).toHaveAttribute('aria-checked', 'true')
  await expect.poll(() => cards().map((c) => c.name)).toEqual(['Corner Cafe'])
  await page.keyboard.press('Tab')
  await expect(panel(page).getByRole('button', { name: 'Add a logo on dark' })).toBeFocused()

  // The three ways in
  await give(page, 'drop', '[data-ground="dark"] .brand-well', [{ name: '../../logo.txt', type: 'text/plain', data: b64(readFileSync(LOGO)) }])
  await expect(panel(page).getByRole('button', { name: 'Change the logo on dark' })).toBeVisible()
  await give(page, 'paste', '[data-ground="light"] .brand-well', [{ name: 'image.png', type: 'image/png', data: b64(SVG) }])
  await expect(page.locator('#brand-light-note')).toHaveText('No clear ground: it shows as a box.')
  await expect(page.locator('#brand-dark-note')).toBeEmpty()
  expect(cards()[0].logos.light).toEqual({ file: expect.stringMatching(/^logo-[0-9a-f]{12}\.svg$/), clear: false })
  await page.getByRole('button', { name: 'Remove the logo on light' }).click()
  await expect(panel(page).getByRole('button', { name: 'Add a logo on light' })).toBeFocused()
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.keyboard.press('Enter')])
  await chooser.setFiles({ name: 'logo.svg', mimeType: 'image/svg+xml', buffer: Buffer.from(SVG) })
  await expect(panel(page).getByRole('button', { name: 'Change the logo on light' })).toBeVisible()
  // Its key asks main for a paste, as the menu has one for text only
  await app.evaluate(({ ipcMain }) => {
    ipcMain.removeHandler('menu:edit')
    ipcMain.handle('menu:edit', (_e, role) => void ((globalThis as { asked?: string }).asked = role))
  })
  await page.locator('[data-ground="light"] .brand-well').press('ControlOrMeta+v')
  await expect.poll(() => app.evaluate(() => (globalThis as { asked?: string }).asked)).toBe('paste')

  // An SVG with a program is refused, and the one there stays. Opened by its address nothing could run in it either
  await give(page, 'drop', '[data-ground="light"] .brand-well', [{ name: 'a.svg', type: 'image/svg+xml', data: b64(SVG.replace('<rect', '<script>top.ran = 1</script><rect')) }])
  await expect(status).toContainText('Save it as a PNG')
  const address = await page.locator('[data-ground="light"] img').getAttribute('src')
  const policy = await page.evaluate((src) => fetch(src!).then((r) => r.headers.get('content-security-policy')), address)
  expect(policy).toContain("default-src 'none'")
  expect(policy).toContain('sandbox')

  // Colours: one from the logo, one typed
  await page.getByRole('button', { name: 'Add #ff5722' }).click()
  await expect(page.getByRole('textbox', { name: 'Colour 1 as hex' })).toHaveValue('#ff5722')
  await expect(status).toBeHidden()
  await page.getByRole('button', { name: 'Add a colour' }).click()
  const second = page.getByRole('textbox', { name: 'Colour 2 as hex' })
  await expect(second).toBeFocused()
  await second.fill('FFF')
  await second.press('Enter')
  await expect(second).toHaveValue('#ffffff')
  await expect(page.getByRole('combobox', { name: 'What colour 2 is for' })).toHaveValue('ground')
  await second.fill('white')
  await second.press('Enter')
  await expect(status).toContainText('like #ff5722')
  await expect(second).toHaveValue('#ffffff')
  // Words nobody can read are said
  const warning = page.locator('#brand-warning')
  await expect(warning).toBeHidden()
  await page.getByRole('button', { name: 'Add a colour' }).click()
  const third = page.getByRole('textbox', { name: 'Colour 3 as hex' })
  await expect(third).toBeFocused()
  await third.fill('#eeeeee')
  await third.press('Enter')
  await expect(warning).toHaveText('#eeeeee is hard to read on #ffffff.')
  // Left by a slow press on another control: the field is saved while the button is down, and the press still counts
  await third.fill('#111111')
  await page.getByRole('button', { name: 'Remove colour 1, #ff5722' }).hover()
  const lists = await answered(app, 'brands:list')
  await page.mouse.down()
  await expect.poll(async () => (await lists()).length).toBeGreaterThan(0) // the page has what was saved, and would be drawn anew under the button
  await page.evaluate(() => new Promise((done) => setTimeout(done)))
  expect(cards()[0].colours[2].hex).toBe('#111111')
  await page.mouse.up()
  await expect.poll(() => cards()[0].colours).toEqual([{ hex: '#ffffff', use: 'ground' }, { hex: '#111111', use: 'words' }])
  await expect(warning).toBeHidden()

  // Fonts and captions
  await panel(page).getByRole('combobox', { name: 'Text' }).selectOption('Figtree')
  const [fonts] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'Use a font file for headlines' }).click()])
  await fonts.setFiles({ name: 'House Sans.woff2', mimeType: '', buffer: readFileSync(FONT) })
  await expect(panel(page).getByRole('combobox', { name: 'Headlines' }).locator('option:checked')).toHaveText('House Sans (your file)')
  await expect.poll(() => page.evaluate(() => [...document.fonts].filter((f) => /^"?Brand /.test(f.family)).map((f) => f.status))).toEqual(['loaded'])
  await panel(page).getByRole('combobox', { name: 'Look' }).selectOption('Word on colour')
  await expect(page.getByRole('img', { name: /^Sample with your logo: a headline in House Sans, text in Figtree, captions in the look Word on colour, words in #111111 on #ffffff$/ })).toBeVisible()
  const drawn = () => page.locator('#brand-sample canvas').evaluate((c: HTMLCanvasElement) => c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data.some((v) => v > 0))
  expect(await drawn()).toBe(true)

  // Kept
  await app.close()
  ;({ app, page } = await launch({ userData, waitForExport: false }))
  await app.evaluate(({ shell }, bin) => {
    shell.trashItem = async (path) => process.getBuiltinModule('node:fs').renameSync(path, `${bin}/${path.split(/[\\/]/).pop()}`)
  }, bin)
  await openBrand(page)
  await expect(panel(page).getByRole('textbox', { name: 'Name' })).toHaveValue('Corner Cafe')

  // Copied, changed and deleted; Escape leaves the question and Settings stays
  await page.getByRole('button', { name: 'Copy this brand' }).click()
  await expect(panel(page).getByRole('textbox', { name: 'Name' })).toHaveValue('Corner Cafe copy')
  await expect(panel(page).getByRole('switch', { name: 'Use for new films' })).toHaveAttribute('aria-checked', 'false')
  await panel(page).getByRole('button', { name: 'Delete', exact: true }).click()
  const ask = page.getByRole('dialog', { name: 'Delete the brand' })
  await expect(ask).toContainText('Films made with it keep their own copy')
  await page.keyboard.press('Escape')
  await expect(ask).toBeHidden()
  await expect(panel(page)).toBeVisible()
  expect(cards()).toHaveLength(2)
  await panel(page).getByRole('button', { name: 'Delete', exact: true }).click()
  await ask.getByRole('button', { name: 'Delete' }).click()
  await expect(ask).toBeHidden()
  await expect(panel(page).getByRole('button', { name: 'Corner Cafe, used for new films' })).toBeFocused()
  expect(cards().map((c) => c.name)).toEqual(['Corner Cafe'])
  expect(readdirSync(bin)).toHaveLength(1)
  await app.close()
  rmSync(userData, { recursive: true, force: true, maxRetries: 10 })
})

test('a damaged Brand is named, the others work, and a drop on this page is no file of the film', async () => {
  const userData = mkdtempSync(join(tmpdir(), 'kapecut-user-'))
  const film = mkdtempSync(join(tmpdir(), 'kapecut-e2e-'))
  writeFileSync(join(film, 'a.html'), '<canvas id="c" width="200" height="200"></canvas><script>window.TOTAL = 1; window.renderAt = () => {}</script>')
  writeFileSync(join(film, 'project.json'), JSON.stringify({ name: 'Film', size: { w: 200, h: 200 }, fps: 30, scenes: ['a.html'] }))
  const good = { version: 1, name: 'Good', logos: {}, colours: [], fonts: { headline: { family: 'Archivo Black' }, text: { family: 'Geist' } }, captions: 'lit' }
  for (const [id, text] of [['good', JSON.stringify(good)], ['half', JSON.stringify({ ...good, name: 'Half' }).slice(0, 40)]]) {
    mkdirSync(join(userData, 'brands', id), { recursive: true })
    writeFileSync(join(userData, 'brands', id, 'brand.json'), text)
  }
  const { app, page } = await launch({ userData, project: film })
  await openBrand(page)
  await expect(panel(page).getByRole('textbox', { name: 'Name' })).toHaveValue('Good')
  await expect(page.locator('#brand-broken')).toContainText('Half')
  await expect(page.locator('#brand-broken')).toContainText('Its brand.json is damaged. Your other brands still work.')
  await expect(page.getByRole('button', { name: 'Delete: Half' })).toBeVisible()
  // A made-up file has no path, so what the film would get is seen at main's door
  await app.evaluate(({ ipcMain }) => {
    ipcMain.removeHandler('project:drop')
    ipcMain.handle('project:drop', () => void ((globalThis as { dropped?: boolean }).dropped = true))
  })
  await give(page, 'drop', '#brand-name', [{ name: 'logo.png', type: 'image/png', data: b64(readFileSync(LOGO)) }])
  await expect(panel(page).getByRole('button', { name: 'Change the logo on dark' })).toBeVisible()
  expect(await app.evaluate(() => (globalThis as { dropped?: boolean }).dropped)).toBeUndefined()
  await app.close()
  for (const dir of [userData, film]) rmSync(dir, { recursive: true, force: true, maxRetries: 10 })
})
