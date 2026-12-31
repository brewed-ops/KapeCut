import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { crew } from '../renderer/crew/crew-ui'
import { CURSORS } from '../renderer/crew/motion'
import { answerSave, launch } from './launch'
import { crewTab, item, open, pick } from './menu'
import { wav } from './wav'

// Replay build (#78) in the built app. What is on screen when is replay.test.ts; here: what starts it, what ends it, that
// the window is then as it was, and that the Timeline shows what the function says. The Crew's clock is held, so every
// moment is exact.

type Hooked = Window & { kapecutCrew: typeof crew }
const PARTS = `[
  { lane: 'type', label: 'headline', from: 0.5, to: 1.5, box: { x: 10, y: 10, w: 100, h: 20 } },
  { lane: 'camera', label: 'push in', from: 0, to: 1 },
  { lane: 'light', label: 'amber', from: 0, to: 2, color: '#f0a726' },
]`
const scene = (parts = '', ink = 'red') => `<canvas id="c" width="192" height="108"></canvas>
<script>
window.TOTAL = 2
${parts && `window.PARTS = ${parts}`}
const c = document.getElementById('c'), k = Number(new URLSearchParams(location.search).get('scale') || 1)
c.width = 2 * Math.round(192 * k / 2); c.height = 2 * Math.round(108 * k / 2)
window.renderAt = () => { const g = c.getContext('2d'); g.fillStyle = '${ink}'; g.fillRect(0, 0, c.width, c.height) }
</script>${'\n<!-- more -->'.repeat(60)}`

type At = { page: Page; dir: string; app: ElectronApplication }
async function withFilm(run: (at: At) => Promise<void>, { parts = PARTS, onLaunch }: { parts?: string; onLaunch?: (app: ElectronApplication) => unknown } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'kapecut-replay-'))
  writeFileSync(join(dir, 'one.html'), scene(parts))
  writeFileSync(join(dir, 'two.html'), scene(parts, 'blue'))
  writeFileSync(join(dir, 'tone.wav'), wav(4))
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ name: 'Replay', size: { w: 192, h: 108 }, fps: 30, scenes: ['one.html', 'two.html'], audio: [{ file: 'tone.wav', start: 0 }] }))
  const { app, page } = await launch({ project: dir, onLaunch })
  try {
    await page.setViewportSize({ width: 1440, height: 900 })
    await expect(page.locator('#lanes .lane > svg')).toHaveCount(1)
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))) // the page has heard of its new size: that ends a burst
    await page.evaluate(() => (window as unknown as Hooked).kapecutCrew.hold(true))
    await run({ page, dir, app })
  } finally {
    await app.close()
    rmSync(dir, { recursive: true, force: true, maxRetries: 10 })
  }
}
const pass = (page: Page, seconds: number) =>
  page.evaluate((n) => {
    for (let i = 0; i < n; i++) (window as unknown as Hooked).kapecutCrew.frame(1 / 60)
  }, Math.round(seconds * 60))
/** Until the code shows: its file may be read only now, and with the clock held nothing draws it by itself. */
const typed = (page: Page) => expect.poll(async () => (await pass(page, 1 / 60), page.locator('.replay-code .ln:visible').count())).toBeGreaterThan(0)
const step = (page: Page) => page.locator('#main').getAttribute('data-replay')
const button = (page: Page) => page.getByRole('button', { name: 'Replay build' })
const key = (page: Page) => page.locator('#replay-stage .key')
const out = (page: Page) => page.evaluate((ids) => ids.filter((id) => (window as unknown as Hooked).kapecutCrew.at(id)), CURSORS.map((c) => c.id))
/** The clips that lie in their place: strips, then Parts. */
const clips = (page: Page) =>
  page.locator('#strips > div, #part-lanes button').evaluateAll((all) => all.filter((el) => getComputedStyle(el).visibility !== 'hidden').map((el) => (el.querySelector('span') ?? el).textContent))
/** The film has the whole window. */
const full = (page: Page) =>
  page.locator('#stage').evaluate((el) => {
    const r = el.getBoundingClientRect()
    return el.matches(':popover-open') && (r.width > innerWidth - 2 || r.height > innerHeight - 2)
  })

/** All a user would find changed. */
const view = (page: Page) =>
  page.evaluate(() => {
    const el = (s: string) => document.querySelector<HTMLElement>(s)!
    const selection = document.getSelection()!
    return {
      time: el('#time').textContent,
      playing: el('#play-state').textContent,
      zoom: Math.round(el('#tl-track').getBoundingClientRect().width),
      scroll: [el('#tl-scroll').scrollLeft, el('#tl-scroll').scrollTop],
      lanes: `${el('#part-lanes-toggle').getAttribute('aria-pressed')}${document.querySelectorAll('#part-lanes button').length}`,
      tabs: [...document.querySelectorAll('.tabbed:not(.behind)')].map((p) => p.id),
      code: [el('#code-file').textContent, el('#code-text').scrollTop],
      focus: document.activeElement?.id,
      selected: selection.toString() || '',
      scene: el('#strips [aria-current]')?.textContent,
      inert: document.querySelectorAll('[inert]').length,
      left: document.querySelectorAll('[data-replay], .replay-waits, #strips [style*="visibility"], #part-lanes [style*="clip-path"], #part-lanes [style*="--lit"], #lanes [style*="clip-path"], :popover-open, #stage[style*="transform"], #stage[popover]').length,
      film: (({ x, y, width, height }) => [x, y, width, height].map(Math.round))(el('#stage').getBoundingClientRect()),
      stage: getComputedStyle(el('#replay-stage')).display,
    }
  })
/** A view with nothing at its default: another time, zoomed in, scrolled, Lanes hidden, Code in front, words selected. */
async function arrange(page: Page) {
  await crewTab(page, 'Code')
  await page.getByRole('button', { name: 'Parts', exact: true }).click() // hides the Part Lanes
  for (let i = 0; i < 2; i++) await page.locator('#zoom-in').click()
  await page.locator('#scrub').evaluate((el) => ((el as HTMLInputElement).value = '2.5', el.dispatchEvent(new Event('input'))))
  await expect(page.locator('#code-file')).toHaveText('two.html')
  await expect(page.locator('#code-text .ln').first()).toBeAttached()
  await page.evaluate(() => {
    document.querySelector('#code-text')!.scrollTop = 120
    document.querySelector('#tl-scroll')!.scrollLeft = 333
    const line = document.querySelector('#code-text .ln[data-n="20"]')!
    document.getSelection()!.selectAllChildren(line)
  })
  await page.locator('#zoom-fit').focus()
  const before = await view(page)
  expect(before).toMatchObject({ time: '2.50s', scroll: [333, 0], lanes: 'false0', focus: 'zoom-fit', selected: '<!-- more -->', left: 0 })
  return before
}
/** Into each step, from a stopped window. */
const STEPS = [['empty', 0], ['press', 0.05], ['build', 3], ['back', 8.8], ['burst', 9.3], ['play', 9.7]] as const
async function reach(page: Page, name: string, seconds: number) {
  await page.keyboard.press('r')
  await pass(page, 0.1)
  if (name !== 'empty') {
    await page.keyboard.press('Enter')
    await pass(page, seconds)
  }
  expect(await step(page)).toBe(name)
}

test('starts only from its button, the Crew menu or R; empties the window and waits for the key', async () => {
  await withFilm(async ({ page }) => {
    await pass(page, 3)
    expect(await step(page)).toBeNull()
    for (const start of [() => button(page).click(), () => pick(page, 'Crew', 'Replay build'), () => page.keyboard.press('r')]) {
      await start()
      expect(await step(page)).toBe('empty')
      await expect(key(page)).toBeFocused()
      await expect(page.locator('#replay-stage')).toContainText('to replay the build')
      await expect(page.locator('#replay-state')).toHaveText('Replay')
      await pass(page, 10) // it waits, however long
      expect(await step(page)).toBe('empty')
      expect(await clips(page)).toEqual([])
      expect(await out(page)).toEqual([])
      await page.keyboard.press('Escape')
      expect(await step(page)).toBeNull()
    }
    await open(page, 'Crew')
    await expect(item(page, 'Replay build')).toHaveAttribute('aria-keyshortcuts', 'R')
  })
})

test('the steps: the key is there at once, clips are carried in, all lie in their places, the film bursts out, plays and goes back', async () => {
  await withFilm(async ({ page }) => {
    await page.keyboard.press('r')
    await expect(key(page)).toBeFocused({ timeout: 400 }) // it waits for nothing
    await page.keyboard.press('Enter')
    await pass(page, 0.3)
    expect(await step(page)).toBe('build')
    await expect(page.locator('#crew-layer')).toBeVisible()
    await expect(page.locator('#replay-state')).toHaveText('Replay, crew building')
    await expect(page.locator('#replay-state')).toBeVisible()
    await pass(page, 0.8) // the first Scene lies there, as long as it is; the second comes later
    expect(await clips(page)).toContain('one')
    expect(await clips(page)).not.toContain('two')
    await expect(page.locator('#agent-status [data-face="working"]')).toHaveCSS('opacity', '1')
    await typed(page)
    await expect(page.locator('.replay-code .ln:visible').first()).toContainText('<canvas')
    await expect(page.locator('.replay-log li').first()).toContainText('cut one at 0.00s')

    await pass(page, 7.8) // 8.9 s: the Crew comes together
    expect(await step(page)).toBe('back')
    expect(await clips(page)).toEqual(['one', 'two', 'headline', 'headline', 'push in', 'push in', 'amber', 'amber'])
    await expect(page.locator('#play-state')).toHaveText('Paused') // and no sound of the film
    expect(await full(page)).toBe(false)

    await pass(page, 0.45)
    expect(await step(page)).toBe('burst')
    expect(await full(page)).toBe(true)
    await expect(page.locator('#replay-stage .film')).toBeVisible()

    await pass(page, 0.4)
    expect(await step(page)).toBe('play')
    await expect(page.locator('#replay-state')).toHaveText('Replay, playing')
    await expect(page.locator('#play')).toHaveAttribute('aria-label', 'Pause')
    await expect(page.locator('#replay-stage .film')).toBeHidden() // the film itself, still over the whole window
    expect(await full(page)).toBe(true)
    // The film's own clock now. At its end the window is the editor again, the Crew home
    await expect(page.locator('#play')).toHaveAttribute('aria-label', 'Play', { timeout: 10_000 })
    await pass(page, 5)
    expect(await step(page)).toBeNull()
    expect(await out(page)).toEqual([])
    await expect.poll(() => view(page)).toMatchObject({ left: 0, inert: 0, stage: 'none', time: '3.97s' }) // the film is back in its panel after its short way
  })
})

test('no Scene is opened again for the burst', async () => {
  await withFilm(async ({ page }) => {
    await page.evaluate(() => { for (const f of document.querySelectorAll<HTMLIFrameElement>('#stage iframe')) (f.contentWindow as unknown as { mine: boolean }).mine = true })
    await reach(page, 'burst', 9.3)
    await page.keyboard.press('Escape')
    expect(await page.evaluate(() => [...document.querySelectorAll<HTMLIFrameElement>('#stage iframe')].map((f) => (f.contentWindow as unknown as { mine: boolean }).mine))).toEqual([true, true])
  })
})

test('a click anywhere ends it, with the window as it was', async () => {
  await withFilm(async ({ page }) => {
    const before = await arrange(page)
    for (const [name, seconds] of [['build', 3], ['burst', 9.3]] as const) {
      await reach(page, name, seconds)
      await page.mouse.click(720, 300)
      expect(await step(page), name).toBeNull()
      expect({ ...(await view(page)), focus: '', selected: '' }, name).toEqual({ ...before, focus: '', selected: '' }) // the click has the focus
    }
  })
})

test('a hidden run is never heard, and the switch in the Crew menu is kept', async () => {
  await withFilm(async ({ page }) => {
    await page.evaluate(() => {
      const start = AudioBufferSourceNode.prototype.start
      ;(window as unknown as { heard: number }).heard = 0
      AudioBufferSourceNode.prototype.start = function (...at: number[]) {
        ;(window as unknown as { heard: number }).heard++
        return start.apply(this, at as [number])
      }
    })
    await reach(page, 'build', 6)
    expect(await page.evaluate(() => (window as unknown as { heard: number }).heard)).toBe(0)
    await page.keyboard.press('Escape')
    await open(page, 'Crew')
    await expect(item(page, 'Crew sounds')).toHaveAttribute('aria-checked', 'true')
    await item(page, 'Crew sounds').click()
    await page.reload()
    await expect(button(page)).toBeEnabled()
    await open(page, 'Crew')
    await expect(item(page, 'Crew sounds')).toHaveAttribute('aria-checked', 'false')
  })
})

test('a clip\'s voice in pieces: none stands on the empty Timeline, each is drawn out from its own start, and all are back after', async () => {
  await withFilm(async ({ page, dir }) => {
    const voice = { file: 'tone.wav', scene: 'one.html', start: 0, volume: 1 }
    writeFileSync(join(dir, 'project.json'), JSON.stringify({ name: 'Replay', size: { w: 192, h: 108 }, fps: 30, scenes: [{ file: 'one.html', to: 1 }, 'two.html', { file: 'one.html', from: 1 }], audio: [voice] }))
    const pieces = page.locator('#lanes .lane')
    await expect(page.locator('#lanes .lane > svg')).toHaveCount(2)
    /** Each piece: hidden, how much of its end is cut off, whole. */
    const shown = () => pieces.evaluateAll((all) => all.map((el) => (getComputedStyle(el).visibility === 'hidden' ? 'hidden' : (el as HTMLElement).style.clipPath ? 'growing' : 'whole')))
    await reach(page, 'empty', 0)
    expect(await shown()).toEqual(['hidden', 'hidden'])
    await page.keyboard.press('Enter')
    const seen = new Set<string>()
    for (let i = 0; i < 180; i++) {
      await pass(page, 0.05)
      seen.add((await shown()).join())
    }
    expect([...seen]).toEqual(expect.arrayContaining(['hidden,hidden', 'growing,hidden', 'whole,hidden', 'whole,growing', 'whole,whole']))
    expect([...seen].some((s) => /^(hidden|growing),(growing|whole)/.test(s))).toBe(false)
    await page.keyboard.press('Escape')
    await reach(page, 'empty', 0)
    await page.keyboard.press('Escape')
    expect(await shown()).toEqual(['whole', 'whole'])
  })
})

test('Escape ends it at any moment, with the window as it was', async () => {
  test.setTimeout(60_000)
  await withFilm(async ({ page }) => {
    const before = await arrange(page)
    for (const [name, seconds] of STEPS) {
      await reach(page, name, seconds)
      await page.keyboard.press('Escape')
      expect(await step(page), name).toBeNull()
      expect(await view(page), name).toEqual(before)
    }
    await pass(page, 5)
    expect(await out(page)).toEqual([])
  })
})

test('a save by the Agent ends it, with the window as it was, and the live Crew shows the save', async () => {
  await withFilm(async ({ page, dir }) => {
    const before = await arrange(page)
    await reach(page, 'build', 3)
    writeFileSync(join(dir, 'note.txt'), 'new') // no Scene of the film: nothing else on screen changes
    await expect.poll(() => step(page)).toBeNull()
    await expect(page.locator('#crew-list li')).toHaveCount(1)
    await expect.poll(async () => (await view(page)).time).toBe(before.time)
    await expect.poll(() => view(page)).toEqual(before)

    await reach(page, 'build', 2)
    writeFileSync(join(dir, 'two.html'), scene('', 'green')) // a Scene: the film is the saved one, at the same time
    await expect.poll(() => step(page)).toBeNull()
    await expect(page.locator('#code .ln', { hasText: 'green' })).toBeAttached()
    expect(await view(page)).toMatchObject({ time: before.time, zoom: before.zoom, tabs: before.tabs, lanes: before.lanes, left: 0 })
  })
})

test('an Export ends it, and the video has nothing of it', async () => {
  test.setTimeout(90_000)
  const dir = mkdtempSync(join(tmpdir(), 'kapecut-replay-out-'))
  const file = join(dir, 'film.mp4')
  try {
    await withFilm(
      async ({ page }) => {
        const before = await arrange(page)
        await reach(page, 'build', 1.5)
        await page.locator('#export').click()
        expect(await step(page)).toBeNull()
        await expect(button(page)).toBeDisabled() // none starts over an Export
        await expect(page.locator('#export-status')).toContainText('Exported', { timeout: 60_000 })
        const after = await view(page)
        expect({ ...after, focus: '' }).toEqual({ ...before, focus: '' }) // the click took the focus
        await expect(button(page)).toBeEnabled()
      },
      { onLaunch: answerSave(file) },
    )
    // Each Frame is the Scene's plain colour, corner to corner
    const at = (t: number) => [...execFileSync('ffmpeg', ['-v', 'error', '-ss', String(t), '-i', file, '-frames:v', '1', '-vf', 'scale=4:4', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'])]
    for (const [t, channel] of [[0.5, 0], [3, 2]]) {
      const pixels = at(t)
      expect(pixels).toHaveLength(48)
      for (let i = 0; i < 48; i++) i % 3 === channel ? expect(pixels[i]).toBeGreaterThan(200) : expect(pixels[i]).toBeLessThan(60)
    }
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 10 })
  }
})

test('going to open another Project ends it, with the window as it was; the next one opens without it', async () => {
  const other = mkdtempSync(join(tmpdir(), 'kapecut-replay-other-'))
  writeFileSync(join(other, 'only.html'), scene())
  writeFileSync(join(other, 'project.json'), JSON.stringify({ name: 'Other', size: { w: 192, h: 108 }, fps: 30, scenes: ['only.html'], audio: [] }))
  const answer = (app: ElectronApplication, dir: string | null) =>
    app.evaluate(({ dialog }, dir) => {
      dialog.showOpenDialog = (async () => ({ canceled: !dir, filePaths: dir ? [dir] : [] })) as typeof dialog.showOpenDialog
    }, dir)
  try {
    await withFilm(async ({ page, app }) => {
      const before = await arrange(page)
      await answer(app, null) // the dialog is cancelled: the film stays
      await reach(page, 'build', 2)
      await pick(page, 'File', 'Open folder...')
      expect(await step(page)).toBeNull()
      expect(await view(page)).toEqual(before)

      await answer(app, other)
      await reach(page, 'build', 2)
      await pick(page, 'File', 'Open folder...')
      await expect(page.locator('#project')).toContainText('Other')
      await expect(button(page)).toBeEnabled({ timeout: 15_000 })
      expect(await step(page)).toBeNull()
      expect(await clips(page)).toEqual(['only'])
    })
  } finally {
    rmSync(other, { recursive: true, force: true, maxRetries: 10 })
  }
})

test('while the film plays the user can take it: Space stops it there, with the zoom and tabs as they were', async () => {
  await withFilm(async ({ page }) => {
    const before = await arrange(page)
    await reach(page, 'play', 9.7)
    await expect.poll(async () => parseFloat((await view(page)).time!)).toBeGreaterThan(0.4)
    await page.keyboard.press('Space')
    await pass(page, 0.1)
    const after = await view(page)
    expect(await step(page)).toBeNull()
    expect(after).toMatchObject({ zoom: before.zoom, tabs: before.tabs, lanes: before.lanes, playing: 'Paused', left: 0, inert: 0 })
    expect(parseFloat(after.time!)).toBeGreaterThan(0.4)
    expect(parseFloat(after.time!)).toBeLessThan(2)
  })
})

test('a film without Parts: scenes, code and sound build it', async () => {
  await withFilm(
    async ({ page }) => {
      await reach(page, 'build', 3)
      await typed(page)
      await pass(page, 5.9)
      expect(await clips(page)).toEqual(['one', 'two'])
    },
    { parts: '' },
  )
})

test('what each save changed is kept in the hidden folder, and the replay tells the corrections once', async () => {
  const headline = (w: number, from = 0.5) => `[{ id: 'head', lane: 'type', label: 'headline', from: ${from}, to: 1.5, box: { x: 10, y: 10, w: ${w}, h: 20 } }]`
  await withFilm(
    async ({ page, dir }) => {
      const file = join(dir, '.kapecut', 'film', 'history.json')
      const kept = () => (existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')).saves.length : 0)
      expect(kept()).toBe(0) // only looked at: nothing is written
      for (const [i, w] of [60, 40].entries()) {
        writeFileSync(join(dir, 'one.html'), scene(headline(w, i ? 0.8 : 0.5)))
        await expect.poll(kept).toBe(i + 1)
      }
      await pass(page, 8) // the live Crew is done with it
      await reach(page, 'build', 0.2)
      const told = await page.evaluate(() => (window as unknown as { kapecutReplay(): { steps: { what: string; says: string }[] } }).kapecutReplay().steps.filter((s) => / fix \d+$/.test(s.what)).map((s) => s.says))
      expect(told.sort()).toEqual(['headline from 100 to 60 px', 'headline from 60 to 40 px', 'headline starts 0.50s to 0.80s'])
      await pass(page, 8.5)
      await expect(page.locator('.replay-log')).toContainText('headline from 60 to 40 px')
    },
    { parts: headline(100) },
  )
})

test('a Scene that is saved in steps is replayed in them: its Parts first, then their drawings in the order they came', async () => {
  // Made as SKILL.md has a long one made: kcParts gives the Parts their ids, and each has a drawing of its own
  const steps = (...ids: string[]) => `<canvas id="c" width="192" height="108"></canvas>
<script src="kc-parts.js"></script>
<script>
window.TOTAL = 2
const draw = {}
window.renderAt = kcParts([{ id: 'sky', lane: 'layout', label: 'sky', from: 0.2, to: 1.8, box: { x: 10, y: 10, w: 90, h: 20 } }, { id: 'sun', lane: 'layout', label: 'sun', from: 0.6, to: 1.8, box: { x: 10, y: 50, w: 40, h: 40 } }], (t, p) => { for (const id in draw) draw[id](p[id], t) })
${ids.map((id) => `draw.${id} = () => {}`).join('\n')}
</script>`
  await withFilm(
    async ({ page, dir }) => {
      const file = join(dir, '.kapecut', 'film', 'history.json')
      const kept = () => (existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')).saves.length : 0)
      for (const [i, ids] of [[], ['sun'], ['sun', 'sky']].entries()) {
        writeFileSync(join(dir, 'one.html'), steps(...ids))
        await expect.poll(kept).toBe(i + 1)
      }
      await pass(page, 8) // the live Crew is done with it
      await reach(page, 'build', 0.2)
      const told = await page.evaluate(() => (window as unknown as { kapecutReplay(): { steps: { what: string; says: string }[] } }).kapecutReplay().steps.filter((s) => /^part \d+ drawn$/.test(s.what)).map((s) => s.says))
      expect(told).toEqual(['sun drawn', 'sky drawn'])
    },
    { parts: '' },
  )
})

test('with reduced motion nothing flies: clips fade in whole, and the Stage opens (#79)', async () => {
  await withFilm(async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await reach(page, 'build', 0.35)
    const shown = () => page.locator('#strips > div').first().evaluate((el) => Number(getComputedStyle(el).opacity))
    expect(await shown()).toBeLessThan(1)
    await pass(page, 2.65)
    expect(await shown()).toBe(1)
    await expect(page.locator('#crew-layer')).toBeHidden()
    await expect(page.locator('#replay-stage .cover')).toBeHidden()
    await expect(page.locator('#replay-stage .film')).toBeVisible()
    await expect(page.locator('#replay-state')).toHaveText('Replay, crew building')
    await expect(page.locator('#replay-state')).toBeVisible()
    await pass(page, 6.7)
    expect(await step(page)).toBe('play')
    expect(await full(page)).toBe(false) // it plays in its panel
    await expect(page.locator('#replay-stage .cover')).toBeHidden()
  })
})
