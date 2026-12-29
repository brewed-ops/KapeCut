import { expect, type ElectronApplication, type Page } from '@playwright/test'

export const top = (page: Page, menu: string) => page.locator('#menus').getByRole('menuitem', { name: menu, exact: true })
export const open = async (page: Page, menu: string) => {
  await top(page, menu).click()
  return page.getByRole('menu', { name: menu, exact: true })
}
// An item's name is its label; its key is aria-keyshortcuts, not part of the name.
export const item = (page: Page, name: string) =>
  page.locator('#menus').getByRole('menuitem', { name, exact: true }).or(page.locator('#menus').getByRole('menuitemcheckbox', { name, exact: true }))
/** Picks an item, and a row of its list. */
export async function pick(page: Page, menu: string, name: string, row?: string) {
  await open(page, menu)
  await item(page, name).click()
  if (row) await page.getByRole('menu', { name, exact: true }).getByText(row, { exact: true }).click()
  await expect(page.locator('#menus [role="menu"]')).toHaveCount(0)
}
/** Opens Settings, once the launch has it ready. */
export async function openSettings(page: Page) {
  await open(page, 'File')
  await expect(item(page, 'Settings...')).toHaveAttribute('aria-disabled', 'false', { timeout: 15_000 })
  await item(page, 'Settings...').click()
}
export type Native = { label: string; enabled: boolean; checked: boolean; role?: string; rows?: string[] }
/** A native menu's items: what the page last said they are. */
export const native = (app: ElectronApplication, menu: string) =>
  app.evaluate(({ Menu }, menu) => {
    const items = Menu.getApplicationMenu()?.items.find((i) => i.label === menu)?.submenu?.items ?? []
    return items.filter((i) => i.type !== 'separator').map((i) => ({ label: i.label, enabled: i.enabled, checked: i.checked, role: i.role, rows: i.submenu?.items.map((r) => r.label) }) as Native)
  }, menu)
/** An empty folder opens on the first screen of a new Project (#113): this takes its first choice and goes on to the style screen. */
export async function fromScratch(page: Page) {
  await page.getByRole('button', { name: /^From scratch/ }).click({ timeout: 15_000 })
  await expect(page.locator('#new')).toBeHidden()
}
/** A folder with no Scenes opens there or, once that was answered, on the style screen (#80): this goes on to the Set-up state behind both. */
export async function startWithoutStyle(page: Page) {
  await expect(page.locator('#new, #pick').filter({ visible: true })).toBeVisible({ timeout: 15_000 })
  if (await page.locator('#new').isVisible()) await fromScratch(page)
  await page.getByRole('button', { name: 'Start without a style' }).click({ timeout: 15_000 })
  await expect(page.locator('#pick')).toBeHidden()
}
