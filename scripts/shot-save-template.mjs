// Screenshots of saving a film's look as a Template (#85), and of the user's own on the wall and in the tab.
// Usage: npm run build, then node scripts/shot-save-template.mjs [outDir]   (default: test-results/save-template)
// Each state at 1440 x 900 and, as <name>-min, 1000 x 600: form, broken (a photo left out), making, lack (no Style), tab-one and
// tab-many, rename, delete, wall-one and wall-many; form-{light,coffee,glass}.
import { _electron as electron } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { manyTemplates } from './many-templates.mjs'
import readyEnv from './ready-env.mjs'

delete process.env.ELECTRON_RUN_AS_NODE // VS Code's terminal sets it to 1, and Electron then starts as plain Node
const out = resolve(process.argv[2] ?? 'test-results/save-template')
mkdirSync(out, { recursive: true })
const work = mkdtempSync(join(tmpdir(), 'kapecut-shot-'))
const many = manyTemplates(24)
const dropEnv = readyEnv()
const SAMPLE = 'src/e2e/fixtures/templates/stand-in'

/** A film of n Scenes in the stand-in's Style, the last with a photo. */
function film(name, n, style = true) {
  const dir = join(work, name)
  mkdirSync(dir)
  const scenes = Array.from({ length: n }, (_, i) => `scene-${i + 1}.html`)
  scenes.forEach((f, i) => writeFileSync(join(dir, f), readFileSync(`${SAMPLE}/examples/scene-${(i % 3) + 1}.html`, 'utf8').replaceAll('src="../', style ? 'src="style/' : 'src="')))
  if (style) cpSync(SAMPLE, join(dir, 'style'), { recursive: true })
  else for (const f of ['kc-parts.js', 'motion.js', 'fonts']) cpSync(join(SAMPLE, f), join(dir, f), { recursive: true })
  if (style) {
    execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc=s=600x800', '-frames:v', '1', join(dir, 'shopfront in the morning.jpg')], { timeout: 30_000 })
    writeFileSync(join(dir, 'photo.html'), `<canvas id="c" width="1080" height="1920"></canvas><script src="style/motion.js"></script><script>
      const { g, W, H } = motion.page(), photo = new Image()
      photo.src = 'shopfront in the morning.jpg'; window.TOTAL = 1; window.ready = photo.decode()
      window.renderAt = () => g.drawImage(photo, 0, 0, W, H)</script>`)
    scenes.push('photo.html')
  }
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ name, size: { w: 1080, h: 1920 }, fps: 30, scenes }))
  return dir
}
const session = async (project, user, templates, body) => {
  const app = await electron.launch({ args: ['.', `--user-data-dir=${join(work, user)}`], env: { ...process.env, KAPECUT_PROJECT: project, KAPECUT_TEMPLATES: templates } })
  try {
    const page = await app.firstWindow()
    await page.setViewportSize({ width: 1440, height: 900 })
    await body(page)
  } finally {
    await app.close()
  }
}
const shoot = async (page, name) => {
  for (const [width, height, end] of [[1440, 900, ''], [1000, 600, '-min']]) {
    await page.setViewportSize({ width, height })
    await page.waitForTimeout(350)
    await page.screenshot({ path: join(out, `${name}${end}.png`) })
  }
  await page.setViewportSize({ width: 1440, height: 900 })
  console.log(name)
}
const menu = async (page) => {
  await page.locator('#export:enabled').waitFor({ timeout: 30_000 })
  await page.locator('#menus').getByRole('menuitem', { name: 'File', exact: true }).click()
  await page.locator('#menus').getByRole('menuitem', { name: 'Save as Template...' }).click()
  await page.locator('#save-template[open]').waitFor()
}
const save = async (page, name) => {
  await page.locator('#save-template-name').fill(name)
  await page.locator('#save-template-media input').first().check()
  await page.locator('#save-template-ok').click()
  await page.locator('#save-template').waitFor({ state: 'hidden', timeout: 60_000 })
}
try {
  await session(film('bakery', 7), 'one', 'src/e2e/fixtures/templates', async (page) => {
    await menu(page)
    await page.locator('#save-template-name').fill('Bakery look')
    await shoot(page, 'form')
    for (const theme of ['light', 'coffee', 'glass']) {
      await page.evaluate((theme) => (document.documentElement.dataset.theme = theme), theme)
      await page.waitForTimeout(300)
      await page.screenshot({ path: join(out, `form-${theme}.png`) })
    }
    await page.evaluate(() => (document.documentElement.dataset.theme = 'dark'))
    await page.getByRole('checkbox', { name: 'photo.html', exact: true }).check()
    await page.setViewportSize({ width: 1000, height: 600 })
    await page.locator('#save-template-ok').click()
    await page.locator('#save-template-status', { hasText: 'does not draw' }).waitFor({ timeout: 60_000 })
    await page.waitForTimeout(350)
    await page.screenshot({ path: join(out, 'broken-min.png') })
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.screenshot({ path: join(out, 'broken.png') })
    await page.locator('#save-template-media input').first().check()
    await page.locator('#save-template-ok').click()
    await page.locator('#save-template-status', { hasText: '%' }).waitFor({ timeout: 60_000 })
    await page.screenshot({ path: join(out, 'making.png') })
    await page.locator('#save-template').waitFor({ state: 'hidden', timeout: 60_000 })
    await page.getByRole('tab', { name: 'Templates' }).click()
    await page.locator('#templates').getByRole('option', { name: 'Bakery look' }).click()
    await page.locator('#toast').waitFor({ state: 'hidden' })
    await shoot(page, 'tab-one')
    await page.locator('#templates .tpl-own button').first().click()
    await shoot(page, 'rename')
    await page.locator('#rename-template-cancel').click()
    await page.locator('#templates .tpl-own button').last().click()
    await shoot(page, 'delete')
  })
  await session(film('plain', 2, false), 'one', 'src/e2e/fixtures/templates', async (page) => {
    await menu(page)
    await shoot(page, 'lack')
  })
  const wall = async (page, name) => {
    const [first, words] = [page.locator("#new [data-way='scratch']"), page.locator('#look-pick')]
    await first.or(words).filter({ visible: true }).waitFor({ timeout: 30_000 })
    if (await first.isVisible()) await first.click() // the first screen of a new Project, which one begun before is past
    await words.click()
    await page.locator('#pick video.on').first().waitFor({ timeout: 30_000 })
    await page.mouse.move(700, 60)
    await page.waitForTimeout(500)
    await shoot(page, name)
  }
  mkdirSync(join(work, 'empty'))
  await session(join(work, 'empty'), 'one', 'src/e2e/fixtures/templates', (page) => wall(page, 'wall-one'))
  // Many: the shipped ones, and a dozen of the user's own.
  mkdirSync(join(work, 'many', 'templates'), { recursive: true })
  for (let i = 1; i <= 12; i++) {
    const to = join(work, 'many', 'templates', `mine-${i}`)
    cpSync(join(many, `test-${String(i).padStart(2, '0')}`), to, { recursive: true })
    const card = JSON.parse(readFileSync(join(to, 'template.json'), 'utf8'))
    writeFileSync(join(to, 'template.json'), JSON.stringify({ ...card, name: i === 2 ? 'A rather long name for a look' : `Look ${i}` }))
  }
  await session(join(work, 'empty'), 'many', many, (page) => wall(page, 'wall-many'))
  await session(film('second', 2), 'many', many, async (page) => {
    await menu(page)
    await save(page, 'Bakery look')
    await page.getByRole('tab', { name: 'Templates' }).click()
    await page.locator('#templates video.on').first().waitFor()
    await page.locator('#toast').waitFor({ state: 'hidden' })
    await shoot(page, 'tab-many')
  })
} finally {
  rmSync(work, { recursive: true, force: true, maxRetries: 10 })
  rmSync(many, { recursive: true, force: true })
  dropEnv()
}
