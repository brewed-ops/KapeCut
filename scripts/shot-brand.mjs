// Pictures of Settings > Brand (ADR 0041) with a made-up cafe: node scripts/shot-brand.mjs [outDir]   (default: test-results/brand; build first)
// Writes: empty-, filled-, more- and hard-to-read-{dark,light}, filled-{coffee,glass}, narrow, narrowest, damaged and delete.png
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { launch } from './launch.mjs'

const out = resolve(process.argv[2] ?? 'test-results/brand')
mkdirSync(out, { recursive: true })
const userData = mkdtempSync(join(tmpdir(), 'kapecut-user-'))
const logo = (ink) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 156 50"><path fill="#e4572e" d="M6 14h30v14a13 13 0 0 1-13 13h-4A13 13 0 0 1 6 28zM36 17h5a7 7 0 0 1 0 14h-5v-4h5a3 3 0 0 0 0-6h-5z"/><path fill="${ink}" fill-rule="evenodd" d="M60 15h20v7H68v12h12v7H60zM84 41V15h20v26h-8v-9h-4v9zM92 22v4h4v-4zM108 15h20v7h-12v4h10v7h-10v8h-8zM132 15h18v7h-10v3h9v6h-9v3h10v7h-18z"/></svg>`
const fonts = (headline, text) => ({ headline: { family: headline }, text: { family: text } })
const put = (id, brand, files = {}) => {
  const dir = join(userData, 'brands', id)
  mkdirSync(dir, { recursive: true })
  for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, name), text)
  writeFileSync(join(dir, 'brand.json'), typeof brand === 'string' ? brand : JSON.stringify({ version: 1, ...brand }))
}

const app = await launch('', { userData })
try {
  const page = await app.firstWindow()
  await page.setViewportSize({ width: 1280, height: 900 })
  const shoot = async (name, themes = ['light', 'dark']) => {
    for (const t of themes) {
      await page.evaluate((t) => (document.documentElement.dataset.theme = t), t)
      await page.waitForTimeout(500)
      await page.screenshot({ path: join(out, themes.length > 1 ? `${name}-${t}.png` : `${name}.png`) })
    }
    console.log(name)
  }
  const nav = page.locator('#settings-panel nav [data-section="brand"]')
  const scroll = (to) => page.locator('.settings-body').evaluate((el, to) => (el.scrollTop = to), to)
  await page.locator('#menus').getByRole('menuitem', { name: 'File', exact: true }).click({ timeout: 15_000 })
  await page.locator('#menus').getByRole('menuitem', { name: 'Settings...' }).click()
  await nav.click()
  await page.locator('#brand-none').waitFor()
  await shoot('empty')

  const [a, b] = ['logo-aaaaaaaaaaaa.svg', 'logo-bbbbbbbbbbbb.svg']
  const files = { [a]: logo('#fff4e0'), [b]: logo('#2b1a12') }
  const cafe = { name: 'Corner Cafe', logos: { dark: { file: a, clear: true }, light: { file: b, clear: true } }, colours: [{ hex: '#2b1a12', use: 'ground' }, { hex: '#fff4e0', use: 'words' }, { hex: '#ffc145', use: 'accent' }], fonts: fonts('League Gothic', 'Figtree'), captions: 'tile' }
  put('corner-cafe', cafe, files)
  put('night-market', { name: 'Night Market', logos: {}, colours: [{ hex: '#ffe94a', use: 'ground' }, { hex: '#ffffff', use: 'words' }, { hex: '#d7263d', use: 'accent' }], fonts: fonts('Archivo Black', 'Geist'), captions: 'box' })
  writeFileSync(join(userData, 'brands', 'used.json'), '"corner-cafe"')
  await nav.click()
  await page.locator('#brand-offers button').first().waitFor()
  await shoot('filled', ['light', 'coffee', 'glass', 'dark'])
  await scroll(9999)
  await shoot('more')
  await page.setViewportSize({ width: 1000, height: 600 })
  await scroll(0)
  await shoot('narrow', ['dark'])
  await page.setViewportSize({ width: 700, height: 600 })
  await shoot('narrowest', ['dark'])
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.getByRole('button', { name: 'Night Market' }).click()
  await scroll(150)
  await shoot('hard-to-read')
  put('old-client', JSON.stringify({ version: 1, name: 'Old Client', logos: {} }).slice(0, 44))
  await nav.click()
  await page.locator('#brand-broken').scrollIntoViewIfNeeded()
  await scroll(9999)
  await shoot('damaged', ['dark'])
  await page.locator('#brand-edit [data-act="delete"]').click()
  await shoot('delete', ['dark'])
} finally {
  await app.close()
}
