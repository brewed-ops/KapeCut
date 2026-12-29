import { expect, test, type Page } from '@playwright/test'
import type { crew } from '../renderer/crew/crew-ui'
import { CURSORS, type CursorId } from '../renderer/crew/motion'
import { boxOf } from './box'
import { launch } from './launch'
import { appendFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// The activity log (#77, ADR 0010): lines an Agent adds to .kapecut/activity.jsonl send the Crew to the exact Part. How a
// line is read is activity.test.ts, what a line and a save make together is steps.test.ts.

type Hooked = Window & { kapecutCrew: typeof crew }
const IDS = CURSORS.map((c) => c.id)
const PARTS = [
  { lane: 'type', label: 'headline', from: 0.2, to: 1, box: { x: 10, y: 10, w: 100, h: 20 } },
  { lane: 'type', label: 'caption', from: 0.6, to: 2, box: { x: 10, y: 80, w: 60, h: 20 } },
  { lane: 'camera', label: 'push in', from: 0, to: 1.5 },
]
const scene = (parts: object[], ink = 'red') => `<canvas id="c" width="192" height="108"></canvas>
<script>
window.TOTAL = 2
window.opens = (Number(sessionStorage.opens) || 0) + 1; sessionStorage.opens = window.opens
const ink = '${ink}'
window.renderAt = () => {}
window.PARTS = ${JSON.stringify(parts)}
</script>`
const line = (agent: string, label?: string, over: object = {}) => JSON.stringify({ agent, action: 'placed', scene: 'one.html', label, ...over }) + '\n'

async function withApp(run: (at: { page: Page; dir: string; save: (file: string, text: string) => void; say: (text: string) => void }) => Promise<void>, before = '') {
  const dir = mkdtempSync(join(tmpdir(), 'kapecut-activity-'))
  const save = (file: string, text: string) => writeFileSync(join(dir, file), text)
  const say = (text: string) => appendFileSync(join(dir, '.kapecut', 'activity.jsonl'), text)
  mkdirSync(join(dir, '.kapecut'))
  save('project.json', JSON.stringify({ name: 'Lines', size: { w: 192, h: 108 }, fps: 30, scenes: ['one.html', 'two.html'] }))
  save('one.html', scene(PARTS))
  save('two.html', scene([{ lane: 'type', label: 'ending', from: 0, to: 1, box: { x: 10, y: 10, w: 100, h: 20 } }]))
  if (before) say(before)
  const { app, page } = await launch({ project: dir })
  try {
    await page.setViewportSize({ width: 1440, height: 900 })
    await expect(page.locator('#part-lanes button')).toHaveCount(4)
    await run({ page, dir, save, say })
  } finally {
    await app.close()
    rmSync(dir, { recursive: true, force: true, maxRetries: 10 })
  }
}
const out = (page: Page) => page.evaluate((ids) => ids.filter((id) => (window as unknown as Hooked).kapecutCrew.at(id)), IDS)
const at = (page: Page, id: CursorId) => page.evaluate((id) => (window as unknown as Hooked).kapecutCrew.at(id), id)
/** The cursor rests within a few px of where `spot` says. */
const rests = (page: Page, id: CursorId, spot: () => Promise<{ x: number; y: number }>) =>
  expect(async () => {
    const [p, s] = [await at(page, id), await spot()]
    expect(p, `${id} is out`).not.toBeNull()
    expect(Math.hypot(p!.x - s.x, p!.y - s.y), `${id} at ${JSON.stringify(p)}, not ${JSON.stringify(s)}`).toBeLessThan(12)
  }).toPass({ timeout: 10_000, intervals: [100] }) // it goes home 2 s after it came (#118): asking once a second can miss it
/** From now on, whether the cursor has been within a few px of a spot. Noted in the page on every Frame: a stop of under a second is over before a slow machine asks. */
const follow = async (page: Page, id: CursorId) => {
  await page.evaluate((id) => {
    const w = window as unknown as Hooked & { path: { x: number; y: number }[] }
    w.path = []
    const note = () => {
      const p = w.kapecutCrew.at(id)
      if (p) w.path.push({ x: p.x, y: p.y })
      requestAnimationFrame(note)
    }
    note()
  }, id)
  return async (spot: () => Promise<{ x: number; y: number }>) => {
    const s = await spot()
    await expect.poll(() => page.evaluate((s) => Math.min(...(window as unknown as { path: { x: number; y: number }[] }).path.map((p) => Math.hypot(p.x - s.x, p.y - s.y))), s), { timeout: 10_000 }).toBeLessThan(24) // the two places are over 300 px apart, and a slow machine draws few Frames of a stop
  }
}
const clip = (page: Page, label: string) => page.locator('#part-lanes button', { hasText: label })
/** The right end of a clip, and a point of the 192 x 108 picture on the Stage. */
const end = (page: Page, label: string) => async () => (await boxOf(clip(page, label)).then((b) => ({ x: b.x + b.width - 6, y: b.y + b.height / 2 })))
const onStage = (page: Page, x: number, y: number) => async () => (await boxOf(page.locator('#stage')).then((b) => ({ x: b.x + (x / 192) * b.width, y: b.y + (y / 108) * b.height })))
const log = (page: Page) => page.locator('#crew-log li').evaluateAll((all) => all.map((li) => [li.querySelector('b')!.textContent, li.querySelector('span')!.textContent].join(' ')))
const working = (page: Page) => page.locator('#agent-status [data-face="working"]')

test('a line sends the member to the Part: its clip, and its place on the Stage while that Scene is on it', async () => {
  await withApp(async ({ page, say }) => {
    say(line('type', 'caption', { lane: 'type', at: 0.6 }))
    await rests(page, 'timeline-type', end(page, 'caption'))
    await rests(page, 'stage-type', onStage(page, 66, 96))
    await expect(working(page)).toHaveCSS('opacity', '1')
    expect(await out(page)).toEqual(['timeline-type', 'stage-type'])

    say(line('camera', 'push in')) // no box: a clip and no place on the Stage
    await rests(page, 'timeline-camera', end(page, 'push in'))
    say(line('type', 'ending', { scene: 'two.html' })) // not on the Stage
    await rests(page, 'timeline-type', end(page, 'ending'))
    await expect.poll(() => out(page)).toEqual(['timeline-type', 'timeline-camera'])
    expect(await log(page)).toEqual(['type placed "caption" in one.html', 'camera placed "push in" in one.html', 'type placed "ending" in two.html'])
  })
})

test('several lines at once: each has its log line, and one member goes to its Parts in turn', async () => {
  await withApp(async ({ page, say }) => {
    const went = await follow(page, 'timeline-type')
    say(line('type', 'headline') + line('camera', 'push in') + line('type', 'caption'))
    // The headline and the caption are on together, a row each: the cursor goes to the end of each in its own row
    const [first, second] = [await boxOf(clip(page, 'headline')), await boxOf(clip(page, 'caption'))]
    expect(second.y).toBeGreaterThanOrEqual(first.y + first.height)
    await went(end(page, 'headline'))
    await rests(page, 'timeline-type', end(page, 'caption'))
    await rests(page, 'timeline-camera', end(page, 'push in'))
    expect(await log(page)).toEqual(['type placed "headline" in one.html', 'camera placed "push in" in one.html', 'type placed "caption" in one.html'])
  })
})

test('a line and its save are one step in either order; a Part still to come is waited for on its Lane', async () => {
  await withApp(async ({ page, save, say }) => {
    // The line first
    say(line('light', 'amber', { at: 1 }))
    await expect.poll(() => log(page)).toEqual(['light placed "amber" in one.html'])
    await expect(async () => {
      const [p, lane, strip] = [await at(page, 'timeline-light'), await boxOf(page.locator('#part-lanes [data-lane="light"]')), await boxOf(page.locator('#strips > div:nth-child(1)'))]
      expect(p).not.toBeNull()
      expect(Math.abs(p!.y - lane.y - lane.height / 2)).toBeLessThan(14)
      expect(Math.abs(p!.x - strip.x - strip.width / 2)).toBeLessThan(70) // it floats loose, just ahead of second 1 of 2
    }).toPass({ timeout: 8000, intervals: [100] })
    expect(await out(page)).toEqual(['timeline-light']) // nothing on the Stage to go to yet
    await page.waitForTimeout(1500) // the save comes well outside the batch of its line
    save('one.html', scene([...PARTS, { lane: 'light', label: 'amber', from: 1, to: 2 }]))
    await rests(page, 'timeline-light', end(page, 'amber'))
    await rests(page, 'code', async () => boxOf(page.locator('#code .ln[data-n="7"]')).then(async (b) => ({ x: (await at(page, 'code'))!.x, y: b.y + b.height / 2 })))
    expect(await log(page)).toEqual(['light placed "amber" in one.html'])
    expect(await out(page)).toEqual(['timeline-light', 'code'])

    // The save first
    save('two.html', scene([{ lane: 'type', label: 'the end', from: 0, to: 1 }]))
    await expect.poll(() => log(page)).toEqual(['light placed "amber" in one.html', 'scenes saved two.html'])
    await page.waitForTimeout(1500)
    say(line('type', 'the end', { scene: 'two.html' }))
    await expect.poll(() => log(page)).toEqual(['light placed "amber" in one.html', 'type placed "the end" in two.html'])
    await rests(page, 'timeline-type', end(page, 'the end'))
  })
})

test('lines from before the Project opened fill the log and move nothing; the page reloading itself reads none twice', async () => {
  await withApp(async ({ page, save, say }) => {
    await expect.poll(() => log(page)).toEqual(['type placed "headline" in one.html', 'camera placed "push in" in one.html'])
    await expect(page.locator('#crew-log time').first()).toHaveText('') // nobody saw when
    expect(await out(page)).toEqual([])
    await expect(working(page)).toHaveCSS('opacity', '0')

    say(line('type', 'caption'))
    await expect.poll(async () => (await log(page)).length).toBe(3)
    save('project.json', JSON.stringify({ name: 'Lines', size: { w: 192, h: 108 }, fps: 60, scenes: ['one.html', 'two.html'] }))
    await expect(page.locator('#project')).toContainText('60 fps', { timeout: 15_000 })
    await expect(page.locator('#export')).toBeEnabled({ timeout: 15_000 })
    const before = ['type placed "headline" in one.html', 'camera placed "push in" in one.html', 'type placed "caption" in one.html', 'scenes saved project.json']
    expect(await log(page)).toEqual(before)
    expect(await out(page)).toEqual([])
    say(line('camera', 'push in'))
    await rests(page, 'timeline-camera', end(page, 'push in'))
    expect(await log(page)).toEqual([...before, 'camera placed "push in" in one.html'])
  }, line('type', 'headline') + 'not a line\n' + line('camera', 'push in'))
})

test('broken lines, unknown members and markup do nothing but be skipped or shown as text; a shortened file starts over', async () => {
  await withApp(async ({ page, dir, say }) => {
    const opens = () => page.evaluate(() => [...document.querySelectorAll('iframe')].map((f) => (f.contentWindow as unknown as { opens: number }).opens))
    const [files, opened] = [await page.locator('#file-list li').count(), await opens()]
    say('{"agent":"type"\n[]\n\n' + line('boss', 'x') + line('type', 'x', { scene: '../../../etc/passwd' }) + line('type', 'x'.repeat(9000)))
    say(line('review', '<img src=x onerror="document.title=1">', { scene: undefined }).trim().slice(0, 30)) // half of it
    await page.waitForTimeout(600) // read by now
    expect(await log(page)).toEqual([])
    expect(await out(page)).toEqual([])
    await expect(working(page)).toHaveCSS('opacity', '0')
    const strip = await page.locator('#strips > div').first().elementHandle() // only now: the new window size has laid it out
    say(line('review', '<img src=x onerror="document.title=1">', { scene: undefined }).trim().slice(30) + '\n')
    await expect.poll(() => log(page)).toEqual(['review placed "<img src=x onerror="document.title=1">"'])
    await expect(page.locator('#crew-log img')).toHaveCount(0)

    writeFileSync(join(dir, '.kapecut', 'activity.jsonl'), line('camera', 'push in'))
    await expect.poll(() => log(page)).toEqual(['review placed "<img src=x onerror="document.title=1">"', 'camera placed "push in" in one.html'])
    // No Scene opened again, the Timeline was not laid out anew, and the Library lists nothing new
    expect(await opens()).toEqual(opened)
    expect(await strip!.evaluate((el) => el.isConnected)).toBe(true)
    expect(await page.locator('#file-list li').count()).toBe(files)
  })
})
