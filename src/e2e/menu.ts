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
/** Brings a tab of Your Crew (Code, Motion, Log, Notes, Parts) to the front, opening Your Crew if the controls have its place. */
export async function crewTab(page: Page, name: string) {
  const crew = page.locator('#your-crew')
  if ((await crew.getAttribute('aria-pressed')) === 'false') await crew.click()
  await page.locator('main > [data-tab]').getByRole('tab', { name, exact: true }).click()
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
/** An empty folder opens on the first screen of a new Project (#113): this takes its first choice and goes on over From scratch (#119) to the wall of Templates. */
export async function fromScratch(page: Page) {
  await page.getByRole('button', { name: /^From scratch/ }).click({ timeout: 15_000 })
  await expect(page.locator('#follow, #pick').filter({ visible: true })).toBeVisible()
  if (await page.locator('#follow').isVisible()) await page.getByRole('button', { name: 'Pick a look yourself' }).click()
  await expect(page.locator('#pick')).toBeVisible()
}
/** From any screen of a new Project to the Set-up state behind them, the way of who runs an Agent of their own. */
export async function toEditor(page: Page) {
  await expect(page.locator('#new, #follow, #pick').filter({ visible: true })).toBeVisible({ timeout: 15_000 })
  if (await page.locator('#pick').isVisible()) {
    await page.locator('#pick').getByRole('button', { name: 'Back' }).click()
    await expect(page.locator('#follow, .set-up').filter({ visible: true }).first()).toBeVisible()
  }
  if (await page.locator('#follow').isVisible()) await page.locator('#follow').getByRole('button', { name: 'Back' }).click()
  if (await page.locator('#new').isVisible()) await page.getByRole('button', { name: 'Use my own AI program' }).click()
  await expect(page.locator('#new, #follow, #pick').filter({ visible: true })).toHaveCount(0)
}
export const startWithoutStyle = toEditor
/** Opens the list of AIs in the ask box and gives the row that copies the prompt for a program of the user's own. */
export async function connectRow(page: Page) {
  await page.getByRole('button', { name: /^Your AI: / }).click()
  const row = page.getByRole('menuitem', { name: 'Connect my AI program' })
  await expect(row).toBeVisible()
  return row
}
