import { expect, test, type Page } from '@playwright/test'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join, resolve } from 'node:path'
import { fakeAgent } from './fake-agent'
import { launch } from './launch'

// A new film that the AI makes with a Brand (ADR 0041), from the start screen to what the check says of it. The AI is the stand-in.
const LOGO = 'logo-0123456789ab.svg'
const card = (name: string, headline: string) => ({ version: 1, name, logos: { dark: { file: LOGO, clear: true } }, colours: [{ hex: '#ff5722', use: 'accent' }], fonts: { headline: { family: headline }, text: { family: 'Geist' } }, captions: 'lit' })
const line = (page: Page) => page.getByRole('combobox', { name: 'Brand:' })

async function begun(run: (o: { page: Page; dir: string; userData: string }) => Promise<void>) {
  const root = mkdtempSync(join(tmpdir(), 'kapecut-brand-film-'))
  const [dir, bin, userData] = ['Film', 'bin', 'user'].map((n) => join(root, n))
  for (const d of [dir, bin, userData]) mkdirSync(d)
  fakeAgent(bin, resolve('src/main/stand-in-agent.mjs'))
  for (const [id, name, font] of [['lola', 'Lola Cafe', 'Young Serif'], ['night', 'Night Market', 'League Gothic']]) {
    mkdirSync(join(userData, 'brands', id), { recursive: true })
    writeFileSync(join(userData, 'brands', id, 'brand.json'), JSON.stringify(card(name, font)))
    writeFileSync(join(userData, 'brands', id, LOGO), '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="20"><path fill="#ff5722" d="M0 0h40v20H0z"/></svg>')
  }
  writeFileSync(join(userData, 'brands/used.json'), '"lola"')
  const { app, page } = await launch({ project: dir, userData, waitForExport: false, env: { PATH: bin + delimiter + process.env.PATH, STAND_IN: 'film' } })
  try {
    await page.getByRole('button', { name: /^From scratch/ }).click({ timeout: 15_000 })
    await run({ page, dir, userData })
  } finally {
    await app.close()
    rmSync(root, { recursive: true, force: true, maxRetries: 10 })
  }
}

test('the start screen says which Brand is used; the film has its own copy, and what is not the Brand’s is found', async () => {
  await begun(async ({ page, dir, userData }) => {
    await expect(line(page)).toHaveValue('lola')
    expect(existsSync(join(dir, 'brand'))).toBe(false) // only said so far
    for (const file of ['go-on.txt', 'end.txt']) writeFileSync(join(dir, file), '')
    await page.getByRole('textbox', { name: 'What is your video about?' }).fill('Slow coffee')
    await page.getByRole('button', { name: 'Start', exact: true }).click()
    await expect.poll(() => existsSync(join(dir, 'looks.jsonl')), { timeout: 40_000 }).toBe(true)
    const [{ look, text }] = readFileSync(join(dir, 'looks.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l))
    expect(text).toContain('"name":"Lola Cafe"')
    expect(look.scenes[0].faults).toEqual(expect.arrayContaining([expect.stringMatching(/^brand: “Slow coffee” is in sans-serif, and the Brand's fonts are Young Serif and Geist/), expect.stringMatching(/^brand: The Brand's logo is nowhere in the film/)]))
    await expect(page.locator('#film-brand-now')).toHaveText('Lola Cafe') // the editor has it too
    writeFileSync(join(userData, 'brands/lola/brand.json'), JSON.stringify(card('Lola Bar', 'Figtree')))
    expect(JSON.parse(readFileSync(join(dir, 'brand/brand.json'), 'utf8'))).toMatchObject({ name: 'Lola Cafe', fonts: { headline: { family: 'Young Serif' } } }) // unchanged
    expect(readFileSync(join(dir, 'brand/fonts.js'), 'utf8')).toContain('"Young Serif","font-') // unchanged
  })
})

test('another Brand, or none, is one press away, and stays picked', async () => {
  await begun(async ({ page, dir }) => {
    await line(page).selectOption('Night Market')
    await expect.poll(() => existsSync(join(dir, 'brand/brand.json')) && JSON.parse(readFileSync(join(dir, 'brand/brand.json'), 'utf8')).name).toBe('Night Market')
    await page.getByRole('button', { name: 'Back' }).click()
    await page.getByRole('button', { name: /^Follow a video/ }).click()
    await expect(line(page)).toHaveValue('night')
    await line(page).selectOption('None')
    await expect.poll(() => existsSync(join(dir, 'brand'))).toBe(false)
    await expect(line(page)).toBeEnabled()
    await page.reload()
    await expect(line(page)).toHaveValue('', { timeout: 15_000 })
  })
})
