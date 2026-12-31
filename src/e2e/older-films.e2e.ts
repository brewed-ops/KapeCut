import { expect, test } from '@playwright/test'
import { spawnSync } from 'node:child_process'
import { cpSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir, userInfo } from 'node:os'
import { join, resolve } from 'node:path'
import { launch } from './launch'
import { item, open, pick } from './menu'

// An older film whose Parts become editable (#104). 30 fps, 320 x 180, each Scene 1 s.
const SIZE = { w: 320, h: 180 }
const page = (script: string) => `<canvas id="c" width="320" height="180"></canvas><script src="kc-parts.js"></script><script>
  const g = document.getElementById('c').getContext('2d')
  const ground = () => { g.fillStyle = '#000'; g.fillRect(0, 0, 320, 180) }
  window.TOTAL = 1
  ${script}
</script>`
const BARE = page(`window.renderAt = () => ground()`)
const LIST = `window.PARTS = [{ lane: 'layout', label: 'card', from: 0.2, to: 0.8 }]; window.EVENTS = [{ name: 'hit', t: 0.2 }]`
const CARD = `if (t >= 0.2 && t < 0.8) { g.fillStyle = '#f00'; g.fillRect(40, 40, 100, 50) }`
const OLD = page(`${LIST}; window.renderAt = (t) => { ground(); ${CARD} }`)
const made = (more = '', values = `from: 0.2, to: 0.8, x: 40, y: 40, w: 100, h: 50, color: '#ff0000'`) => page(`window.EVENTS = [{ name: 'hit', t: 0.2 }]
  window.renderAt = kcParts([{ id: 'card', lane: 'layout', label: 'card', ${values} }], (t, { card }) => {
    ground(); if (card.on) { g.fillStyle = card.color; g.fillRect(card.x, card.y, card.w, card.h) } ${more}
  })`)

const temps: string[] = []
test.afterEach(() => temps.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true, maxRetries: 10 })))
function film(scenes: Record<string, string>) {
  const dir = mkdtempSync(join(tmpdir(), 'kapecut-older-'))
  temps.push(dir)
  for (const [file, html] of Object.entries(scenes)) writeFileSync(join(dir, file), html)
  cpSync('skills/kapecut/kc-parts.js', join(dir, 'kc-parts.js'))
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ size: SIZE, fps: 30, scenes: Object.keys(scenes) }))
  return dir
}

test('the prompt is offered in the Scene menu and with a Part that cannot be edited, while some Scene needs it', async () => {
  const dir = film({ 'new.html': made(), 'old.html': OLD, 'bare.html': BARE, 'broken.html': '<canvas id="c" width="1" height="1"></canvas>' })
  const { app, page } = await launch({ project: dir, waitForExport: false })
  const had = await app.evaluate(({ clipboard }) => clipboard.readText())
  const copied = () => app.evaluate(({ clipboard }) => clipboard.readText())
  const clear = () => app.evaluate(({ clipboard }) => clipboard.writeText(''))
  const NAME = 'Copy Editable Parts prompt'
  const offer = page.locator('#film-editable')
  const clip = (n: number) => page.locator('#part-lanes button').nth(n)
  try {
    await page.setViewportSize({ width: 1440, height: 900 })
    await expect(page.locator('#part-lanes button')).toHaveCount(2, { timeout: 15_000 })
    await expect(offer).toBeVisible() // nothing is picked, and some of the film needs it
    await clip(0).click()
    await expect(page.locator('#controls-name')).toHaveText('card')
    await expect(offer).toBeHidden() // this one can be edited
    await clip(1).click()
    await expect(offer).toBeVisible()
    await expect(offer).toContainText('cannot be edited by hand yet')
    await offer.getByRole('button').click()
    // The Scene without Parts is in the same prompt; one that did not open is not named.
    await expect.poll(copied).toContain('by hand: old.html, bare.html. Rewrite')
    expect(await copied()).toContain(`Project folder (open in KapeCut now): ${dir}\n`)

    await clear()
    await pick(page, 'Scene', NAME)
    await expect.poll(copied).toContain('by hand: old.html, bare.html. Rewrite')

    writeFileSync(join(dir, 'old.html'), made())
    await expect(async () => {
      await clear()
      await pick(page, 'Scene', NAME)
      expect(await copied()).toContain('by hand: bare.html. Rewrite')
    }).toPass({ timeout: 10_000 }) // the Scene is read again first
    await expect(offer).toBeVisible() // this one still needs it
    writeFileSync(join(dir, 'bare.html'), made())
    await expect(page.locator('#part-lanes button')).toHaveCount(3)
    await expect(offer).toBeHidden()
    await open(page, 'Scene')
    await expect(item(page, NAME)).toHaveAttribute('aria-disabled', 'true')
  } finally {
    await app.evaluate(({ clipboard }, text) => clipboard.writeText(text), had)
    await app.close()
  }
})

const home = userInfo().homedir // ready-env's temp home breaks Edge
const check = (dir: string, ...more: string[]) => {
  const r = spawnSync('node', [resolve('skills/kapecut/check-scenes.mjs'), dir, mkdtempSync(join(tmpdir(), 'kapecut-older-stills-')), ...more], { encoding: 'utf8', timeout: 110_000, env: { ...process.env, USERPROFILE: home, HOME: home } })
  return { code: r.status, out: `${r.stdout}${r.stderr}` }
}

test('--same-as passes a film with the same pictures and says what can be changed in each Part', () => {
  const before = film({ 'a.html': OLD, 'b.html': OLD, 'c.html': BARE })
  // b.html gives a color its drawing does not read.
  const after = film({ 'a.html': made(), 'b.html': made().replace('card.color;', `'#ff0000';`), 'c.html': BARE })
  // A Strip that plays a part of a Scene (ADR 0013): the Scene is compared whole, and its hand edits are not lost.
  writeFileSync(join(after, 'project.json'), JSON.stringify({ size: SIZE, fps: 30, scenes: [{ file: 'a.html', from: 0.2 }, 'b.html', 'c.html'] }))
  writeFileSync(join(after, 'edits.json'), JSON.stringify({ version: 1, scenes: { 'a.html': { card: {} } } }))
  const { code, out } = check(after, `--same-as=${before}`)
  expect(out).toMatch(/PASS a\.html\r?\n {2}same picture as the original in all 30 Frames\r?\n {2}card: from, to, x, y, w, h, color can be changed\r?\n/)
  expect(out).toMatch(/PASS b\.html\r?\n {2}same picture.*\r?\n {2}card: from, to, x, y, w, h can be changed\r?\n {2}warning: card: changing its color changes nothing in the picture/)
  expect(out).toMatch(/PASS c\.html\r?\n {2}same picture.*\r?\n {2}warning: no Part can be edited: the Scene does not use kcParts/)
  expect(out).toContain('2 of 2 Parts can be edited')
  expect(out).not.toContain('its Part is gone')
  expect(code).toBe(0)
})

test('--same-as fails a film with another picture, naming the Frames, or with other times, beats or length', () => {
  const before = film({ 'pixel.html': OLD, 'late.html': OLD, 'beats.html': OLD, 'long.html': OLD, 'same.html': OLD })
  const after = film({
    // one pixel, one level, in three Frames
    'pixel.html': made(`if (t > 0.45 && t < 0.55) { g.fillStyle = '#010000'; g.fillRect(300, 170, 1, 1) }`),
    'late.html': made('', `from: 0.3, to: 0.8, x: 40, y: 40, w: 100, h: 50, color: '#ff0000'`),
    'beats.html': made().replace(/window\.EVENTS.*/, ''),
    'long.html': made().replace('TOTAL = 1', 'TOTAL = 1.5'),
    'same.html': made(),
  })
  const { code, out } = check(after, `--same-as=${before}`)
  expect(out).toMatch(/FAIL pixel\.html\r?\n {2}another picture than the original in 3 of 30 Frames, at Scene time 0\.467 to 0\.533 \(at worst 1 pixel, by 1 of 255, at 0\.467\)/)
  expect(out).toMatch(/FAIL late\.html\r?\n {2}another picture than the original in 3 of 30 Frames, at Scene time 0\.2 to 0\.267 .*\r?\n {2}Part "card" was there from 0\.2 to 0\.8 in the original, now from 0\.3 to 0\.8/)
  expect(out).toMatch(/FAIL beats\.html\r?\n {2}window\.EVENTS is not what it was in the original/)
  expect(out).toMatch(/FAIL long\.html\r?\n {2}window\.TOTAL is 1\.5, in the original 1/)
  expect(out).toContain('PASS same.html')
  expect(code).toBe(1)

  const gone = check(after, `--same-as=${join(before, 'nowhere')}`)
  expect(gone.out).toContain('Cannot read')
  expect(gone.code).toBe(2)
})
