// Screenshots of Packs (ADR 0029): sharing a Template as one file, the card of one that came, and what is refused.
// Usage: npm run build, then node scripts/shot-packs.mjs [outDir]   (default: test-results/packs)
// Each state at 1440 x 900 and, as <name>-min, 1000 x 600: tab, share, share-refused, install, taken, error, wall; install-{light,coffee,glass}.
import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { launch } from './launch.mjs'

const out = resolve(process.argv[2] ?? 'test-results/packs')
mkdirSync(out, { recursive: true })
const work = mkdtempSync(join(tmpdir(), 'kapecut-shot-'))
/** One of the user's own, made from a shipped one. */
const own = (user, folder, from, name, line, more = {}) => {
  const dir = join(work, user, 'templates', folder)
  cpSync(`skills/templates/${from}`, dir, { recursive: true })
  const card = JSON.parse(readFileSync(join(dir, 'template.json'), 'utf8'))
  writeFileSync(join(dir, 'template.json'), JSON.stringify({ ...card, name, line }))
  for (const [f, text] of Object.entries(more)) writeFileSync(join(dir, f), text)
}
own('user', 'bakery', 'long-line', 'Bakery look', 'Slow bread, warm light and one long line that never stops.')
own('user', 'old', 'one-dot', 'Old one', 'An older look.', { 'examples/a.html': '<!-- /Users/somebody/Movies/film/a.html -->' })
const project = join(work, 'film')
cpSync('examples/three-scenes', project, { recursive: true })
const pack = join(work, 'bakery-look.kapepack')
const broken = join(work, 'broken.kapepack')
writeFileSync(broken, 'half a file')

const app = await launch(project, { userData: join(work, 'user') })
const page = await app.firstWindow()
const shoot = async (name) => {
  for (const [width, height, end] of [[1440, 900, ''], [1000, 600, '-min']]) {
    await page.setViewportSize({ width, height })
    await page.waitForTimeout(350)
    await page.screenshot({ path: join(out, `${name}${end}.png`) })
  }
  await page.setViewportSize({ width: 1440, height: 900 })
  console.log(name)
}
const choose = async (file) => {
  await app.evaluate(({ dialog }, file) => void (dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] })), file)
  await page.locator('#templates').getByRole('button', { name: /Install a pack/ }).click()
  await page.locator('#install-pack[open]').waitFor()
}
const close = (id) => page.locator(`#${id}-cancel`).click()
try {
  await app.evaluate(({ dialog }, file) => void (dialog.showSaveDialog = async () => ({ canceled: false, filePath: file })), pack)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.locator('#export:enabled').waitFor({ timeout: 30_000 })
  await page.getByRole('tab', { name: 'Templates' }).click()
  const tile = (name) => page.locator('#templates').getByRole('option', { name })
  const share = () => page.locator('#templates').getByRole('button', { name: 'Share' }).click()
  await tile('Bakery look').click()
  await shoot('tab')
  await share()
  await page.locator('#share-pack-from').fill('Ana')
  await shoot('share')
  await page.locator('#share-pack-ok').click()
  await page.locator('#share-pack').waitFor({ state: 'hidden' })
  await tile('Old one').click()
  await share()
  await shoot('share-refused')
  await close('share-pack')
  await choose(pack)
  await page.locator('#install-pack video.on').waitFor()
  await shoot('taken')
  await close('install-pack')
  await choose(broken)
  await shoot('error')
  await close('install-pack')
  await tile('Bakery look').click()
  await page.locator('#templates').getByRole('button', { name: 'Delete' }).click()
  await app.evaluate(({ shell }) => void (shell.trashItem = async (path) => process.getBuiltinModule('node:fs').rmSync(path, { recursive: true })))
  await page.locator('#delete-template-ok').click()
  await tile('Bakery look').waitFor({ state: 'detached' })
  await choose(pack)
  await page.locator('#install-pack video.on').waitFor()
  await shoot('install')
  for (const theme of ['light', 'coffee', 'glass']) {
    await page.evaluate((theme) => (document.documentElement.dataset.theme = theme), theme)
    await page.waitForTimeout(300)
    await page.screenshot({ path: join(out, `install-${theme}.png`) })
  }
} finally {
  await app.close()
}
mkdirSync(join(work, 'empty'))
const second = await launch(join(work, 'empty'), { userData: join(work, 'user') })
try {
  const page = await second.firstWindow()
  await page.locator("#new [data-way='scratch']").click({ timeout: 30_000 })
  await page.locator('#look-pick').click()
  await page.locator('#pick video.on').first().waitFor({ timeout: 30_000 })
  for (const [width, height, end] of [[1440, 900, ''], [1000, 600, '-min']]) {
    await page.setViewportSize({ width, height })
    await page.waitForTimeout(350)
    await page.screenshot({ path: join(out, `wall${end}.png`) })
  }
} finally {
  await second.close()
}
