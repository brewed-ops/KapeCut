import { expect, test, type Page } from '@playwright/test'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join, resolve } from 'node:path'
import type { crew } from '../renderer/crew/crew-ui'
import { fakeAgent } from './fake-agent'
import { launch } from './launch'
import { crewTab } from './menu'

// What the user's AI does is said the whole time, the same in the Crew log, under the Stage and at the cursor (ADR 0027). The AI is the stand-in.
type Hooked = Window & { kapecutCrew: typeof crew }
const PAGE = `<canvas id="c" width="192" height="108"></canvas>
<script>
window.TOTAL = 2
window.renderAt = () => {}
window.PARTS = [{ lane: 'type', label: 'one', from: 0, to: 2 }]
</script>
${'// a line\n'.repeat(120)}`
const FILM = JSON.stringify({ name: 'Told', size: { w: 192, h: 108 }, fps: 30, scenes: ['one.html'] })
const DOT = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')

const now = (page: Page) => page.locator('#tells-now')
const under = (page: Page) => page.locator('#run-did')
const steps = (page: Page) => page.locator('#crew-list > .step > div > span').allTextContents()

test('a long thought, with words and without, a page as it is written, a picture, a command: all is said, in three places the same', async () => {
  test.setTimeout(90_000)
  const root = mkdtempSync(join(tmpdir(), 'kapecut-telling-e2e-'))
  const [dir, bin, streams, userData] = ['Film', 'bin', 'streams', 'user'].map((name) => join(root, name))
  for (const d of [dir, bin, streams, join(dir, 'footage')]) mkdirSync(d)
  const stand = resolve('src/main/stand-in-agent.mjs')
  fakeAgent(bin, stand)
  writeFileSync(join(dir, 'footage', 'shop.png'), DOT)
  writeFileSync(
    join(streams, 'live.json'),
    JSON.stringify([
      { reads: '.kapecut/brief.json', until: 'go-1.txt' },
      { thinks: 4000 }, // the newest models say nothing until a thought is over, others never
      { thinks: 3000, words: 'First I look.\n\nThe cup comes in <b>first</b>. Then come the words, sk-ant-oat01-AbCdEf123456.', until: 'go-5.txt' }, // seen before the picture takes their room
      { reads: 'footage/shop.png', until: 'go-2.txt' },
      { runs: 'node x', why: 'Check the timing', until: 'go-3.txt' },
      { write: 'one.html', text: PAGE, ms: 4000 },
      { write: 'project.json', text: FILM, until: 'go-4.txt' },
    ]),
  )
  const go = (n: number) => writeFileSync(join(dir, `go-${n}.txt`), '')
  const { app, page } = await launch({ project: dir, userData, waitForExport: false, env: { PATH: bin + delimiter + process.env.PATH, STAND_IN: 'live', STAND_IN_STREAMS: streams } })
  try {
    await page.getByRole('radiogroup', { name: 'Size' }).getByRole('radio', { name: /16:9/ }).click({ timeout: 15_000 })
    await page.getByRole('button', { name: /^From scratch/ }).click()
    await page.getByRole('textbox', { name: 'What is your video about?' }).fill('slow coffee')
    await page.getByRole('button', { name: 'Start', exact: true }).click()
    await expect(now(page)).toHaveText('Reading what you wrote', { timeout: 15_000 })
    // Seen before there is a Scene, in a large window and a small one
    for (const [width, height] of [[1440, 900], [1000, 600], [1440, 900]]) {
      await page.setViewportSize({ width, height })
      await expect(now(page)).toBeInViewport({ ratio: 1 })
      expect((await page.locator('#crew-log').boundingBox())!.width).toBeGreaterThan(200)
    }
    await expect(under(page)).toHaveText(/^Reading what you wrote/)
    // What the cursor's tag says
    await page.evaluate(() => {
      const w = window as unknown as Hooked & { tags: string[] }
      w.tags = []
      const say = w.kapecutCrew.say
      w.kapecutCrew.say = (id, text) => (text && w.tags.at(-1) !== text && w.tags.push(text), say(id, text))
    })

    go(1)
    await expect(now(page)).toHaveText('Thinking about your film')
    await expect(page.locator('#tells-since')).toHaveText(/^[2-5] s$/)
    await expect(page.locator('#tells-note')).toBeHidden() // it is heard from: nothing to doubt
    await expect(page.locator('#tells-words')).toBeHidden() // and no words are made up
    await expect(under(page)).toHaveText(/^Thinking about your film, \d s/)
    await expect(page.locator('#tells-words')).toHaveText('The cup comes in <b>first</b>. Then come the words, [hidden].', { timeout: 10_000 })
    await expect(page.locator('#tells-words b')).toHaveCount(0)
    go(5)

    await expect(now(page)).toHaveText('Looking at your files')
    await expect(page.locator('#tells-picture')).toBeVisible()
    go(2)
    await expect(now(page)).toHaveText('Running a command')
    await expect(page.locator('#tells-words')).toHaveText('Check the timing')
    await expect(page.locator('#tells-picture')).toBeHidden()
    const tags = await page.evaluate(() => (window as unknown as { tags: string[] }).tags)
    expect(tags).toEqual(expect.arrayContaining(['thinking, 3 s', 'looking at your files', 'running a command']))
    go(3)

    const lines = async () => Number(/: (\d+) lines$/.exec((await now(page).textContent())!)?.[1] ?? 0)
    await expect.poll(lines).toBeGreaterThan(10)
    const some = await lines()
    await expect.poll(lines).toBeGreaterThan(some)
    await expect(under(page)).toHaveText(/^Writing “one”: \d+ lines/)

    // The page is made anew for the first Scene, and hears the run again
    await expect(page.locator('#scene-list > li')).toHaveCount(1, { timeout: 15_000 })
    await expect(now(page)).toBeVisible()
    await expect.poll(() => steps(page)).toEqual(['Read what you wrote', 'Thought about your film', 'Looked at your files', 'Ran a command', 'Wrote clip 1', 'Put the film together'])
    await expect(page.locator('#crew-list').getByText('saved one.html')).toHaveCount(0) // the step says it
    // In a small window too
    await page.setViewportSize({ width: 1000, height: 600 })
    await expect(now(page)).toBeInViewport({ ratio: 1 })
    await expect(under(page)).toBeInViewport({ ratio: 1 })

    go(4)
    await expect(page.locator('#run-text')).toHaveText(/^Your film is ready/, { timeout: 40_000 })
    await expect(page.locator('#tells')).toBeHidden()
    expect(await steps(page)).toContain('Checked your film')
    expect(readFileSync(join(userData, 'agent-log.jsonl'), 'utf8')).not.toMatch(/cup comes|timing/)
    // What it thought is gone with the page; that it thought is not
    await page.reload()
    await expect.poll(() => steps(page)).toContain('Thought about your film')
    expect(await page.evaluate(() => document.body.textContent + JSON.stringify({ ...sessionStorage }))).not.toMatch(/cup comes/)
  } finally {
    await app.close()
    rmSync(root, { recursive: true, force: true, maxRetries: 10 })
  }
})

test('the cursor says the same words, and a silence is told as one', async () => {
  test.setTimeout(60_000)
  const dir = mkdtempSync(join(tmpdir(), 'kapecut-telling-e2e-'))
  writeFileSync(join(dir, 'one.html'), PAGE)
  writeFileSync(join(dir, 'project.json'), FILM)
  const { app, page } = await launch({ project: dir })
  let n = 0
  const news = (e: object, ago = 0) => app.evaluate(({ BrowserWindow }, e) => BrowserWindow.getAllWindows()[0].webContents.send('agent:news', e), { run: 1, n: n++, at: Date.now() - ago, agent: 'claude', ...e })
  try {
    await page.evaluate(() => {
      const w = window as unknown as Hooked & { tags: string[] }
      w.tags = []
      const say = w.kapecutCrew.say
      w.kapecutCrew.say = (id, text) => (text && w.tags.push(text), say(id, text))
    })
    const tag = () => page.evaluate(() => (window as unknown as { tags: string[] }).tags.at(-1))
    await news({ kind: 'started' }, 60_000)
    await news({ kind: 'thinks' }, 50_000)
    await expect(now(page)).toHaveText('Still thinking about your film')
    await expect(page.locator('#tells-note')).toHaveText(/^Nothing heard from Claude for 5\d s\.$/)
    await expect.poll(tag).toMatch(/^still thinking, 5\d s$/)
    const beat = () => page.locator('#tells').evaluate((el) => el.hasAttribute('data-beat'))
    const was = await beat()
    await page.waitForTimeout(2200)
    expect(await beat()).toBe(was) // nothing was heard, so nothing moves
    await news({ kind: 'alive' })
    await expect(page.locator('#tells-note')).toBeHidden()
    await expect.poll(beat).toBe(!was)
    await news({ kind: 'waits', why: 'offline' })
    await expect(now(page)).toHaveText('Waiting for the internet')
    await expect.poll(tag).toBe('waiting for the internet')
    await news({ kind: 'done' })
    await expect(page.locator('#tells')).toBeHidden()
  } finally {
    await app.close()
    rmSync(dir, { recursive: true, force: true, maxRetries: 10 })
  }
})

test('on the web and at a clip: the log, the line under the picture and the cursor say it alike, in the smallest window too', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'kapecut-telling-e2e-'))
  writeFileSync(join(dir, 'one.html'), PAGE)
  writeFileSync(join(dir, 'project.json'), FILM)
  const { app, page } = await launch({ project: dir })
  let n = 0
  const news = (e: object) => app.evaluate(({ BrowserWindow }, e) => BrowserWindow.getAllWindows()[0].webContents.send('agent:news', e), { run: 1, n: n++, at: Date.now(), agent: 'claude', ...e })
  try {
    await page.setViewportSize({ width: 1000, height: 600 })
    await page.evaluate(() => {
      const w = window as unknown as Hooked & { tags: string[] }
      w.tags = []
      const say = w.kapecutCrew.say
      w.kapecutCrew.say = (id, text) => (text && w.tags.push(text), say(id, text))
    })
    await news({ kind: 'started' })
    for (const [e, says] of [
      [{ what: 'searches', file: null }, 'Searching the web'],
      [{ what: 'opens', file: 'www.brewedops.com' }, 'Looking at brewedops.com'],
      [{ what: 'gets', file: 'logo.svg' }, 'Getting your logo'],
      [{ what: 'sees', file: 'one.html' }, 'Looking at clip 1'],
    ] as const) {
      await news({ kind: 'does', ...e })
      await expect(now(page)).toHaveText(says)
      await expect(now(page)).toBeInViewport({ ratio: 1 })
      await expect(under(page)).toHaveText(new RegExp(`^${says}`))
      await expect.poll(() => page.evaluate(() => (window as unknown as { tags: string[] }).tags.at(-1))).toBe(says[0].toLowerCase() + says.slice(1))
    }
    await news({ kind: 'done' })
    await expect.poll(() => steps(page)).toEqual(['Searched the web', 'Looked at brewedops.com', 'Got your logo', 'Looked at clip 1'])
  } finally {
    await app.close()
    rmSync(dir, { recursive: true, force: true, maxRetries: 10 })
  }
})

test('Notes in front stay there when the AI starts, and the Crew log beside them shows that something happens; else the log comes', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'kapecut-telling-e2e-'))
  writeFileSync(join(dir, 'one.html'), PAGE)
  writeFileSync(join(dir, 'project.json'), FILM)
  const { app, page } = await launch({ project: dir })
  const news = (e: object) => app.evaluate(({ BrowserWindow }, e) => BrowserWindow.getAllWindows()[0].webContents.send('agent:news', e), { at: Date.now(), agent: 'claude', ...e })
  const tab = (name: string) => crewTab(page, name)
  const dot = () => page.locator('#notes [aria-controls="crew-log"]').evaluate((el) => getComputedStyle(el, '::after').content)
  try {
    await tab('Notes')
    expect(await dot()).toBe('none')
    await news({ run: 1, n: 0, kind: 'started' })
    await expect(page.locator('#run-text')).toHaveText('Claude is making your film.')
    await expect(page.locator('#notes')).toBeVisible()
    await expect(page.locator('#crew-log')).toBeHidden()
    expect(await dot()).toBe('""')
    await tab('Log')
    await expect(now(page)).toBeVisible()
    await news({ run: 1, n: 1, kind: 'done' })
    await page.reload()
    // In a small window all of them are tabs: from any other than Notes the log still comes
    await page.setViewportSize({ width: 1000, height: 640 })
    await tab('Code')
    await news({ run: 2, n: 0, kind: 'started' })
    await expect(page.locator('#crew-log')).toBeVisible()
  } finally {
    await app.close()
    rmSync(dir, { recursive: true, force: true, maxRetries: 10 })
  }
})
