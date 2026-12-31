// Pictures of Home (ADR 0034): npm run shot:home -- [outDir]   (default: test-results/home)
// Writes: home-{dark,light,coffee,glass}.png, home-min.png (the minimum window), menu and delete .png with -light and -glass, back.png and back-min.png (the way back in the editor).
// Its films are the shipped Templates and examples, copied to a folder of its own.
import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { launch } from './launch.mjs'

const out = resolve(process.argv[2] ?? 'test-results/home')
mkdirSync(out, { recursive: true })
const work = mkdtempSync(join(tmpdir(), 'kapecut-shot-'))
const userData = join(work, 'user')
mkdirSync(userData)
const DAY = 86_400_000
const films = [['Fresh bread', 'skills/templates/while-its-hot', 0], ['Kape Tuesday', 'skills/templates/coffee-crime', 1], ['A very long name for a film about the way home', 'skills/templates/long-way-home', 3], ['Three Scenes', 'examples/three-scenes', 6], ['Wash day', 'skills/templates/whole-year-wash', 20], ['On the board', 'skills/templates/board', 45], ['Second loaf', 'skills/templates/while-its-hot', 50]].map(([name, from, days]) => {
  const dir = join(work, name)
  cpSync(from, dir, { recursive: true })
  const file = join(dir, 'project.json')
  writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, 'utf8')), name }))
  return [dir, { opened: Date.now() - days * DAY }]
})
const broken = join(work, 'Broken film')
mkdirSync(broken)
writeFileSync(join(broken, 'project.json'), '{ not json')
films.splice(4, 0, [join(work, 'On the other disk'), { opened: Date.now() - 9 * DAY, seconds: 41 }])
films.push([broken, { opened: Date.now() - 60 * DAY }])
writeFileSync(join(userData, 'recent-projects.json'), JSON.stringify(films.map(([dir]) => dir)))
writeFileSync(join(userData, 'films.json'), JSON.stringify({ version: 1, films: Object.fromEntries(films) }))

const app = await launch('', { userData })
try {
  const page = await app.firstWindow()
  await page.setViewportSize({ width: 1280, height: 900 })
  const shoot = async (name) => (await page.waitForTimeout(700), await page.screenshot({ path: join(out, `${name}.png`) }), console.log(join(out, `${name}.png`)))
  const theme = async (name) => {
    await page.locator('#menus').getByRole('menuitem', { name: 'File', exact: true }).click()
    await page.locator('#menus').getByRole('menuitem', { name: 'Settings...', exact: true }).click()
    await page.locator('#settings-panel nav button[data-section="appearance"]').click()
    await page.locator(`input[name="theme"][value="${name}"]`).click()
    await page.keyboard.press('Escape')
    await page.mouse.move(700, 60)
  }
  const more = () => page.getByRole('button', { name: 'More for Kape Tuesday' }).click()
  const began = Date.now()
  await page.locator('#home-films .film').first().waitFor({ timeout: 15_000 })
  console.log(`Home after ${Date.now() - began} ms`)
  await page.locator('#home-films img').nth(5).waitFor({ timeout: 90_000 })
  console.log(`Six stills after ${Date.now() - began} ms`)
  for (const name of ['light', 'coffee', 'glass', 'dark']) (await theme(name), await shoot(`home-${name}`))
  for (const [name, end] of [['dark', ''], ['light', '-light'], ['glass', '-glass']]) {
    await theme(name)
    await more()
    await shoot(`menu${end}`)
    await page.locator('#film-menu').getByText('Delete...').click()
    await page.locator('#delete-film').waitFor()
    await shoot(`delete${end}`)
    await page.locator('#delete-film-cancel').click()
  }
  await theme('dark')
  await page.setViewportSize({ width: 1000, height: 600 })
  await shoot('home-min')
  await page.locator('#home-films .film .open').first().click()
  await page.locator('#export:enabled').waitFor({ timeout: 30_000 })
  await shoot('back-min')
  await page.setViewportSize({ width: 1280, height: 900 })
  await shoot('back')
} finally {
  await app.close()
}
