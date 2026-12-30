import { expect, test, type Page } from '@playwright/test'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join, resolve } from 'node:path'
import type { crew } from '../renderer/crew/crew-ui'
import { CURSORS, type CursorId } from '../renderer/crew/motion'
import { launch } from './launch'

// One long Scene, saved in steps as the instructions ask (skills/kapecut/SKILL.md): it is seen being built from the first minute on, by many hands (ADR 0022).

type Hooked = Window & { kapecutCrew: typeof crew; most: string[]; ran?: boolean }
const LANES = { light: 2, camera: 1, layout: 6, type: 3 }
const PARTS = Object.entries(LANES).flatMap(([lane, n]) => Array.from({ length: n }, (_, i) => ({ id: `${lane}-${i}`, lane, from: i * 0.9 })))
const entry = ({ id, lane, from }: (typeof PARTS)[number], i: number) =>
  `  { id: '${id}', lane: '${lane}', ${lane === 'type' ? 'text' : 'label'}: '${id} thing', from: ${from}, ${lane === 'layout' || lane === 'type' ? `x: ${6 + i * 3}, y: ${10 + i * 12}, w: 50, h: 24, ` : ''}color: '#d9${i % 10}040' },`
const PAGE = `<!doctype html>
<canvas id="c"></canvas>
<script src="kc-parts.js"></script>
<script>
window.TOTAL = 8
const parts = [
${PARTS.map(entry).join('\n')}
]
top.ran = true
const k = Number(new URLSearchParams(location.search).get('scale') ?? 1)
const c = Object.assign(document.getElementById('c'), { width: 2 * Math.round(54 * k), height: 2 * Math.round(96 * k) })
const g = c.getContext('2d')
const draw = {}
window.renderAt = kcParts(parts, (t, p) => {
  g.clearRect(0, 0, c.width, c.height)
  for (const { id } of parts) if (p[id].on && draw[id]) draw[id](p[id], t)
})
${PARTS.filter((p) => p.lane !== 'layout').map((p) => `draw['${p.id}'] = (part) => { g.fillStyle = part.color; g.fillRect(0, 0, 40, 9) }`).join('\n')}
${PARTS.filter((p) => p.lane === 'layout').map((p) => `// draw.${p.id}`).join('\n')}
</script>
`
const film = JSON.stringify({ name: 'Steps', size: { w: 108, h: 192 }, fps: 30, scenes: ['long.html'] })
const later = PARTS.filter((p) => p.lane === 'layout').map((p) => p.id)
const drawn = (ids: string[], until: string) => ({
  edit: 'long.html',
  from: ids.map((id) => `// draw.${id}`).join('\n'),
  to: ids.map((id) => `draw['${id}'] = (part) => {\n  g.fillStyle = part.color\n  g.fillRect(part.x * k, part.y * k, part.w * k, part.h * k)\n}`).join('\n'),
  ms: 1500,
  until,
})
const STEPS = [
  { write: '.kapecut/plan.json', text: JSON.stringify({ version: 1, scenes: [{ file: 'long.html', seconds: 8, says: 'All of it' }] }), wait: 200 },
  { write: 'long.html', text: PAGE, ms: 5000 },
  { write: 'project.json', text: film, until: 'go-1' },
  drawn(later.slice(0, 3), 'go-2'),
  drawn(later.slice(3), 'go-3'),
]

const waiting = (page: Page) => page.locator('#part-lanes .unsaved')
const clips = (page: Page) => page.locator('#part-lanes button')
/** The cursors that are out now. */
const out = (page: Page) => page.evaluate((ids) => ids.filter((id) => (window as unknown as Hooked).kapecutCrew.at(id)), CURSORS.map((c) => c.id) as CursorId[])
/** Notes from now on the most cursors out in one Frame. */
const count = (page: Page) =>
  page.evaluate((ids) => {
    const w = window as unknown as Hooked
    w.most = []
    const look = () => {
      const now = ids.filter((id) => w.kapecutCrew.at(id))
      if (now.length > w.most.length) w.most = now
      requestAnimationFrame(look)
    }
    look()
  }, CURSORS.map((c) => c.id) as CursorId[])
const most = (page: Page) => page.evaluate(() => (window as unknown as Hooked).most)

test('a long Scene saved in steps: its Parts are on the Timeline while it is written, then many hands place them, and a press ends only what it touches', async () => {
  test.setTimeout(90_000)
  const root = mkdtempSync(join(tmpdir(), 'kapecut-steps-e2e-'))
  const [dir, bin, streams] = ['Film', 'bin', 'streams'].map((name) => join(root, name))
  for (const d of [dir, bin, streams]) mkdirSync(d)
  const stand = resolve('src/main/stand-in-agent.mjs')
  if (process.platform === 'win32') writeFileSync(join(bin, 'claude.cmd'), `@ECHO off\r\n"${process.execPath}" "${stand}" %*\r\n`)
  else (writeFileSync(join(bin, 'claude'), `#!/bin/sh\nexec "${process.execPath}" "${stand}" "$@"\n`), chmodSync(join(bin, 'claude'), 0o755))
  writeFileSync(join(streams, 'live.json'), JSON.stringify(STEPS))
  const { app, page } = await launch({ project: dir, waitForExport: false, realSize: true, env: { PATH: bin + delimiter + process.env.PATH, STAND_IN: 'live', STAND_IN_STREAMS: streams } })
  // realSize: after a size forced on the page, Chromium drops the picture that stays while the first Scene comes in
  const broken: string[] = []
  page.on('pageerror', (e) => broken.push(e.message))
  try {
    await page.getByRole('button', { name: /^From scratch/ }).click({ timeout: 15_000 })
    await page.getByRole('textbox', { name: 'What is your video about?' }).fill('all of it')
    await page.getByRole('button', { name: 'Start', exact: true }).click()

    // While it is typed, before any save: each Part as its entry is whole, by the cursor of its kind
    await expect(waiting(page).first()).toBeAttached({ timeout: 15_000 })
    await count(page)
    expect(await waiting(page).count()).toBeLessThan(PARTS.length)
    await expect(waiting(page)).toHaveCount(PARTS.length, { timeout: 10_000 })
    expect(existsSync(join(dir, 'long.html'))).toBe(false)
    expect(await page.evaluate(() => (window as unknown as Hooked).ran)).toBeUndefined() // read, never run
    expect((await most(page)).length).toBeGreaterThanOrEqual(4)
    const was = await waiting(page).evaluateAll((all) => all.map((el) => [el.textContent, Math.round(parseFloat((el as HTMLElement).style.left))]))

    // Saved: the film's own clips are where those were
    await expect(clips(page)).toHaveCount(PARTS.length, { timeout: 15_000 })
    await expect(waiting(page)).toHaveCount(0)
    await count(page)
    const moved = async () => {
      const is = new Map(await clips(page).evaluateAll((all) => all.map((el) => [el.textContent, Math.round(parseFloat((el as HTMLElement).style.left))] as const)))
      return was.filter(([label, left]) => !(Math.abs(is.get(label as string)! - (left as number)) <= 8)).map(([label, left]) => `${label}: ${left} to ${is.get(label as string)}`)
    }
    await expect.poll(moved).toEqual([]) // once they are laid out

    // Its Parts are placed by many hands; a press on the Timeline is the user's, and the others work on
    await expect.poll(async () => (await most(page)).length, { timeout: 15_000 }).toBeGreaterThanOrEqual(5)
    const scenes = (await page.locator('#ruler').boundingBox())!
    await page.mouse.click(scenes.x + scenes.width * 0.8, scenes.y + 4)
    await expect(page.getByRole('button', { name: 'Follow your AI' })).toBeVisible()
    await expect(page.locator('.crew-show')).toHaveCount(1)
    expect((await out(page)).length).toBeGreaterThanOrEqual(2)
    await page.getByRole('button', { name: 'Follow your AI' }).click()

    // The drawing of a Part is written: its own cursor is at it, and the save says which were drawn
    await expect(page.locator('.crew-show')).toHaveCount(0, { timeout: 20_000 })
    writeFileSync(join(dir, 'go-1'), '')
    await expect.poll(() => out(page), { timeout: 10_000 }).toContainEqual(expect.stringMatching(/^(stage|timeline)-layout$/))
    await expect(page.locator('#crew-says')).toContainText('layout-0 thing', { timeout: 15_000 })
    writeFileSync(join(dir, 'go-2'), '')
    await expect(page.locator('#crew-says')).toContainText('layout-5 thing', { timeout: 20_000 })
    writeFileSync(join(dir, 'go-3'), '')
    await expect(page.locator('#run-text')).toHaveText(/^Your film is ready/, { timeout: 30_000 })
    await expect(clips(page)).toHaveCount(PARTS.length)
    await expect(waiting(page)).toHaveCount(0)
    expect(broken).toEqual([])
  } finally {
    await app.close()
    rmSync(root, { recursive: true, force: true, maxRetries: 10 })
  }
})
