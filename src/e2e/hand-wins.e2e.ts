import { expect, test, type Page } from '@playwright/test'
import { launch } from './launch'
import { wav } from './wav'
import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

// A hand edit wins (#105): a save from outside that changes or drops one is said, once, with a way to put it back.

const SKILL = resolve('skills/kapecut')
const scene = `<canvas id="c" width="192" height="108"></canvas><script src="kc-parts.js"></script><script>
  window.TOTAL = 2
  const g = document.getElementById('c').getContext('2d')
  window.renderAt = kcParts([{ id: 'card', lane: 'layout', label: 'card', from: 0, to: 2, x: 10, y: 10, w: 40, h: 40, color: '#ff0000' }], (t, { card }) => {
    g.clearRect(0, 0, 192, 108); g.fillStyle = card.color; if (card.on) g.fillRect(card.x, card.y, card.w, card.h)
  })
</script>`
const START = { name: 'Wins', size: { w: 192, h: 108 }, fps: 30, scenes: ['a.html', 'b.html'], audio: [{ file: 'tone.wav', start: 0, volume: 1 }] }
function project(edits?: object) {
  const dir = mkdtempSync(join(tmpdir(), 'kapecut-wins-'))
  for (const f of ['a.html', 'b.html']) writeFileSync(join(dir, f), scene)
  cpSync(join(SKILL, 'kc-parts.js'), join(dir, 'kc-parts.js'))
  writeFileSync(join(dir, 'tone.wav'), wav(0.5))
  writeFileSync(join(dir, 'project.json'), JSON.stringify(START))
  if (edits) writeFileSync(join(dir, 'edits.json'), JSON.stringify({ version: 1, scenes: edits }))
  return dir
}
const read = (dir: string, file = 'project.json') => JSON.parse(readFileSync(join(dir, file), 'utf8'))
const save = (dir: string, json: object) => writeFileSync(join(dir, 'project.json'), JSON.stringify(json))
const bar = (page: Page) => page.locator('#hand-lost')
const undo = (page: Page) => page.keyboard.press('ControlOrMeta+z')
/** A split of the Scene at the playhead and a sound moved, both by key. */
async function byHand(page: Page, dir: string) {
  await page.locator('#scrub').evaluate((el: HTMLInputElement) => ((el.value = '1'), el.dispatchEvent(new Event('input'))))
  await page.keyboard.press('ControlOrMeta+b')
  await expect.poll(() => read(dir).scenes.length).toBe(3)
  await page.locator('#lanes .lane').first().focus()
  await page.keyboard.press('ArrowRight')
  await expect.poll(() => read(dir).audio[0].start).toBeGreaterThan(0)
}

test('a save by an Agent that read the film too early: one line says what is gone, one click puts it back, one undo takes that back', async () => {
  const dir = project()
  const { app, page } = await launch({ project: dir })
  try {
    await byHand(page, dir)
    const mine = read(dir)
    await expect(bar(page)).toBeHidden()
    const theirs = { ...START, name: 'Agent', audio: [{ file: 'tone.wav', start: 0, volume: 0.4 }] }
    save(dir, theirs)
    await expect(bar(page)).toBeVisible()
    await expect(bar(page)).toContainText(/Not as you set it by hand any more\. If you asked for that, keep it: a\.html \(.*\), tone\.wav \(place\)/)
    await expect(page.locator('#project')).toContainText('Agent') // the save itself is taken as ever

    await page.getByRole('button', { name: 'Put mine back' }).click()
    await expect(bar(page)).toBeHidden()
    await expect(page.locator('#toast-text')).toHaveText('Your changes are back')
    expect(read(dir)).toEqual({ ...theirs, scenes: mine.scenes, audio: [{ ...mine.audio[0], volume: 0.4 }] })
    await expect(page.locator('#scene-count')).toContainText('of 3') // the page shows it too

    await undo(page)
    await expect.poll(() => read(dir)).toEqual(theirs)
    await expect(page.locator('#scene-count')).toContainText('of 2')
    await expect(bar(page)).toBeHidden()
  } finally {
    await app.close()
  }
})

test('kept as it is, the change the user asked for stays and is not brought up again', async () => {
  const dir = project()
  const { app, page } = await launch({ project: dir })
  try {
    await byHand(page, dir)
    const shorter = { ...read(dir), scenes: [{ file: 'a.html', to: 0.5 }, ...read(dir).scenes.slice(1)] }
    save(dir, shorter)
    await expect(bar(page)).toBeVisible()
    await expect(bar(page)).toContainText('a.html (end)')
    await page.getByRole('button', { name: 'Keep it' }).click()
    await expect(bar(page)).toBeHidden()
    save(dir, { ...shorter, name: 'Later' })
    await expect(page.locator('#project')).toContainText('Later')
    await expect(bar(page)).toBeHidden()
    expect(read(dir).scenes).toEqual(shorter.scenes)
  } finally {
    await app.close()
  }
})

test("the Agent's script changes a value of a Part set by hand: the picture follows, the app says it, and undo has it", async () => {
  const dir = project({ 'a.html': { card: { x: 100, color: '#00ff00' } } })
  const { app, page } = await launch({ project: dir })
  const shown = () => page.evaluate(() => ((document.querySelector('iframe.current') as HTMLIFrameElement).contentWindow as unknown as { PARTS: { box: { x: number } }[] }).PARTS[0].box.x).catch(() => null)
  try {
    await expect.poll(shown).toBe(100)
    execFileSync('node', [join(SKILL, 'change-hand-edit.mjs'), dir, 'a.html', 'card', 'x', '60'], { timeout: 20_000 })
    await expect.poll(shown).toBe(60)
    await expect(bar(page)).toBeVisible()
    await expect(bar(page)).toContainText('card in a.html (place)')
    await undo(page)
    await expect.poll(shown).toBe(100)
    expect(read(dir, 'edits.json').scenes).toEqual({ 'a.html': { card: { x: 100, color: '#00ff00' } } })
    await expect(bar(page)).toBeHidden()
    expect(existsSync(join(dir, 'edits.json'))).toBe(true)
  } finally {
    await app.close()
  }
})

test("the Agent's script writes edits.json while the film plays: the pages stay open and it plays on", async () => {
  const dir = project({ 'a.html': { card: { x: 100 } } })
  const { app, page } = await launch({ project: dir })
  const x = () => page.evaluate(() => [...document.querySelectorAll<HTMLIFrameElement>('.stage iframe')].map((f) => { const w = f.contentWindow as any; return [w.same, w.PARTS?.[0].box.x] }))
  try {
    await expect.poll(async () => (await x()).map((p) => p[1])).toContain(100)
    await page.evaluate(() => document.querySelectorAll<HTMLIFrameElement>('.stage iframe').forEach((f) => ((f.contentWindow as any).same = true)))
    await page.keyboard.press('Shift+L') // round and round, so it never ends by itself
    await page.keyboard.press('Space')
    await expect(page.locator('#play')).toHaveAttribute('aria-label', 'Pause')
    execFileSync('node', [join(SKILL, 'change-hand-edit.mjs'), dir, 'a.html', 'card', 'x', '60'], { timeout: 20_000 })
    await expect.poll(async () => (await x()).map((p) => p[1])).toContain(60)
    await page.waitForTimeout(500)
    expect((await x()).map((p) => p[0])).toEqual([true, true])
    await expect(page.locator('#play')).toHaveAttribute('aria-label', 'Pause')
  } finally {
    await app.close()
  }
})
