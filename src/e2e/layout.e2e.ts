import { expect, test, type Page } from '@playwright/test'
import { launch } from './launch'
import { startWithoutStyle } from './menu'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { HANDSHAKE } from '../renderer/agent/status'
import { wav } from './wav'
import { dragAudio } from './drag-audio'

// The two windows (docs/design/editor-layout.md). Wide (#68): Library and Scenes left, the Stage in the middle, the Timeline
// under both, Code over Notes right. Tall (#70): the Stage right at full height. Small windows: small-window.e2e.ts.

// A one-Scene Project at Design size w x h. No Agent handshake unless a test writes one (Connect shows its amber main face).
function project(w: number, h: number) {
  const dir = mkdtempSync(join(tmpdir(), 'kapecut-layout-'))
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ name: 'Layout', size: { w, h }, fps: 30, scenes: ['a.html'] }))
  writeFileSync(join(dir, 'a.html'), `<canvas id="c" width="${w}" height="${h}"></canvas><script>window.TOTAL = 1; window.renderAt = () => {}</script>`)
  return dir
}

const near = (got: number, want: number, slack = 1) => expect(Math.abs(got - want), `${got} vs ${want}`).toBeLessThanOrEqual(slack)
const box = async (page: Page, selector: string) => {
  for (let tries = 0; tries < 20; tries++) {
    const b = await page.locator(selector).boundingBox()
    if (b) return b
    await page.waitForTimeout(50) // the Timeline replaces its rows' names on each layout: one read on its way out has no box
  }
  throw new Error(`${selector} is not on screen`)
}

async function expectWideGrid(page: Page, width: number, height: number) {
  const [header, side, view, well, stage, timeline, code, notes] = await Promise.all(['header', '.side', '#view', '#stage-well', '#stage', '#timeline', '#code', '.notes'].map((s) => box(page, s)))
  near(header.height, 40)
  // Panels 8 px from the window's edge and 5 px apart.
  near(side.x, 8)
  near(side.y, 40)
  near(side.width, 154)
  near(view.x, side.x + side.width + 5)
  near(view.y, side.y)
  near(view.height, side.height)
  near(notes.x, view.x + view.width + 5)
  near(notes.x + notes.width, width - 8)
  if (width >= 1440) near(notes.width, 312)
  // The Timeline runs under the Library and the Stage.
  near(timeline.x, side.x)
  near(timeline.x + timeline.width, view.x + view.width)
  near(timeline.y, view.y + view.height + 5)
  near(timeline.height, 252)
  near(timeline.y + timeline.height, height - 8)
  // Code takes the height of the Stage, Notes the bottom row.
  near(code.x, notes.x)
  near(code.y, side.y)
  near(code.width, notes.width)
  near(code.height, view.height)
  near(notes.y, timeline.y)
  near(notes.y + notes.height, height - 8)
  // The picture is centred in the Stage and as big as it allows, on one axis.
  near(stage.x + stage.width / 2, well.x + well.width / 2)
  near(stage.y + stage.height / 2, well.y + well.height / 2)
  near(Math.max(stage.width / well.width, stage.height / well.height), 1, 0.01)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
}

// The tall window (#70): the Stage at full height on the right, Notes and Code between it and the Library, the Timeline
// under those three.
async function expectTallGrid(page: Page, width: number, height: number) {
  const [side, view, well, stage, timeline, code, notes] = await Promise.all(['.side', '#view', '#stage-well', '#stage', '#timeline', '#code', '.notes'].map((s) => box(page, s)))
  near(side.x, 8)
  near(side.y, 40)
  near(side.width, 154)
  near(view.x + view.width, width - 8)
  near(view.y, 40)
  near(view.y + view.height, height - 8)
  expect(view.width).toBeLessThanOrEqual(width * 0.36 + 1)
  near(notes.x, side.x + side.width + 5)
  near(code.x, notes.x + notes.width + 5)
  near(code.x + code.width, view.x - 5)
  near(code.width / notes.width, 1.25 / 0.9, 0.02)
  for (const panel of [code, notes]) (near(panel.y, 40), near(panel.height, side.height))
  near(timeline.x, 8)
  near(timeline.x + timeline.width, view.x - 5)
  near(timeline.y, side.y + side.height + 5)
  near(timeline.height, 252)
  near(timeline.y + timeline.height, height - 8)
  near(stage.x + stage.width / 2, well.x + well.width / 2)
  near(stage.y + stage.height / 2, well.y + well.height / 2)
  near(Math.max(stage.width / well.width, stage.height / well.height), 1, 0.01)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
}

for (const [label, w, h, expectGrid] of [['9:16', 108, 192, expectTallGrid], ['16:9', 192, 108, expectWideGrid], ['1:1', 108, 108, expectWideGrid]] as const) {
  test(`${label} opens in the ${expectGrid === expectTallGrid ? 'tall' : 'wide'} window, the picture centred, a Note where it was clicked`, async () => {
    const dir = project(w, h)
    const { app, page } = await launch({ project: dir })
    try {
      for (const size of [{ width: 1280, height: 800 }, { width: 1903, height: 1015 }, { width: 1440, height: 900 }]) {
        await page.setViewportSize(size)
        await expect(() => expectGrid(page, size.width, size.height)).toPass({ timeout: 5000 }) // fit() runs on the resize
      }
      // The picture under the marks is the Scene page, at its aspect ratio.
      const [marks, frame] = await Promise.all([box(page, '#marks'), box(page, '#stage iframe.current')])
      for (const k of ['x', 'y', 'width', 'height'] as const) near(frame[k], marks[k])
      near(marks.width / marks.height, w / h, 0.02)

      // A click at a known picture point lands on that Design-size point.
      await page.keyboard.press('n')
      await page.mouse.click(marks.x + marks.width * 0.25, marks.y + marks.height * 0.75)
      await page.locator('#note-pop textarea').fill('Here')
      await page.keyboard.press('Enter')
      await expect.poll(() => {
        try {
          return JSON.parse(readFileSync(join(dir, 'notes.json'), 'utf8')).notes[0].point
        } catch {
          return null
        }
      }).toEqual({ x: Math.round(w * 0.25), y: Math.round(h * 0.75) })
    } finally {
      await app.close()
      rmSync(dir, { recursive: true, force: true, maxRetries: 10 })
    }
  })
}

// CI fonts render wider than local (#55), so this runs on every CI run at the smallest window the app allows.
for (const [shape, w, h, connected] of [['9:16', 108, 192, false], ['9:16', 108, 192, true], ['16:9', 192, 108, false], ['16:9', 192, 108, true]] as const) {
  test(`smallest window, ${shape}, Agent ${connected ? 'connected' : 'not connected'}: no header, title-bar or panel-foot control overflows, wraps or leaves the window`, async () => {
    const dir = project(w, h)
    if (connected) {
      mkdirSync(dirname(join(dir, HANDSHAKE)), { recursive: true })
      writeFileSync(join(dir, HANDSHAKE), JSON.stringify({ version: 1, connected: new Date().toISOString() }))
    }
    const { app, page } = await launch({ realSize: true, project: dir })
    try {
      // Asks for 1x1 and gets the window's minimum size: the narrowest a user can make it, not only its page.
      await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1, 1))
      await expect.poll(() => page.evaluate(() => innerWidth <= 1000 && innerHeight <= 600)).toBe(true)
      await expect(page.locator('#agent-status')).toBeVisible() // the Agent check has reported
      await expect(page.locator('#connect')).toBeVisible({ visible: !connected })
      const bars = (['header', '#files .titlebar', '.scenes .titlebar', '#view .titlebar', '#connect-bar', '#code .titlebar', '#crew-log .titlebar', '.notes .titlebar', '#notes-foot', '#timeline .titlebar']).filter((b) => !connected || b !== '#connect-bar')
      await expect(async () => {
        const bad = await page.evaluate((bars) => {
          const found: string[] = []
          for (const selector of bars) {
            const bar = document.querySelector(selector)
            if (!(bar instanceof HTMLElement) || !bar.checkVisibility()) return [`${selector} is not on screen`]
            const outer = bar.getBoundingClientRect()
            for (const el of [bar, ...bar.querySelectorAll('*')]) {
              if (!(el instanceof HTMLElement) || !el.checkVisibility()) continue
              const r = el.getBoundingClientRect()
              if (r.width <= 1 && r.height <= 1) continue // a screen-reader-only label (1px, clipped)
              const name = `${el.tagName.toLowerCase()}#${el.id}.${el.className} "${el.textContent?.trim().slice(0, 30)}"`
              // A label styled to give way with an ellipsis (a long Scene name) may truncate.
              if (el.scrollWidth > el.clientWidth && getComputedStyle(el).textOverflow !== 'ellipsis') found.push(`${name} scrolls: ${el.scrollWidth} > ${el.clientWidth}`)
              if (r.left < 0 || r.right > innerWidth) found.push(`${name} leaves the window: ${r.left}..${r.right} of ${innerWidth}`)
              if (r.left < outer.left - 0.5 || r.right > outer.right + 0.5) found.push(`${name} leaves its bar: ${r.left}..${r.right} of ${outer.left}..${outer.right}`)
              // A label squeezed onto a second line grows its bar instead of overflowing it.
              for (const text of el.childNodes) {
                if (text.nodeType !== Node.TEXT_NODE || !text.textContent?.trim()) continue
                const range = document.createRange()
                range.selectNodeContents(text)
                const lines = new Set([...range.getClientRects()].map((line) => Math.round(line.top))).size
                if (lines > 1) found.push(`${name} wraps onto ${lines} lines`)
              }
            }
          }
          return found
        }, bars)
        expect(bad).toEqual([])
      }).toPass({ timeout: 5000 }) // fit() runs on the resize
    } finally {
      await app.close()
      rmSync(dir, { recursive: true, force: true, maxRetries: 10 })
    }
  })
}

// #52: the Timeline kept its full height and the picture got what was left, down to nothing.
test('smallest window, a tall Timeline: the window fits a 1080p laptop at 150%, the picture keeps its room, the Timeline scrolls', async () => {
  const dir = project(108, 192)
  const files = ['a.wav', 'b.wav', 'c.wav', 'd.wav', 'e.wav', 'f.wav'] // more than the Timeline has room for
  for (const f of files) writeFileSync(join(dir, f), wav(1))
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ name: 'Layout', size: { w: 108, h: 192 }, fps: 30, scenes: ['a.html'], audio: files.map((file) => ({ file, start: 0, volume: 1 })) }))
  const { app, page } = await launch({ realSize: true, project: dir })
  try {
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1, 1))
    // 600 high: fits 1920x1080 at 150%, which leaves 1280x672 under the taskbar.
    await expect.poll(() => page.evaluate(() => innerWidth <= 1000 && innerHeight <= 600)).toBe(true)
    await expect(page.locator('#lanes > div')).toHaveCount(files.length)
    await expect(async () => {
      // About 295 px is left for the Stage: at least 200 of it is picture, over Connect.
      const stage = await box(page, '#stage')
      expect(stage.height).toBeGreaterThanOrEqual(200)
      expect(await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight)).toBe(true)
    }).toPass({ timeout: 5000 }) // fit() runs on the resize
    // The last lane the Timeline has no room for scrolls into view.
    const [scroll, last] = [await box(page, '#tl-scroll'), page.locator('#lanes > div').last()]
    const bottom = async () => {
      const b = await last.boundingBox()
      return b ? b.y + b.height : NaN // no box while the lane is redrawn: ask again
    }
    await expect.poll(bottom).toBeGreaterThan(scroll.y + scroll.height)
    await page.mouse.move(scroll.x + scroll.width / 2, scroll.y + scroll.height / 2)
    await page.mouse.wheel(0, 400)
    await expect.poll(bottom).toBeLessThanOrEqual(scroll.y + scroll.height)
    // The playhead runs the track's height, so it stays in view over the scrolled lanes (the whole track seeks).
    const playhead = await box(page, '#playhead')
    expect(playhead.y).toBeLessThan(scroll.y)
    await expect.poll(bottom).toBeLessThanOrEqual(playhead.y + playhead.height)
  } finally {
    await app.close()
    rmSync(dir, { recursive: true, force: true, maxRetries: 10 })
  }
})

// #56: one lane per Audio file, so 12 files grew the Timeline to ~850 px on 1080p and pinned the viewer at its 300 px floor.
test('1080p, 12 Audio lanes: the Timeline stops at its cap and scrolls its lanes, the viewer keeps most of the height', async () => {
  const dir = project(108, 192)
  const files = Array.from({ length: 12 }, (_, i) => `${String.fromCharCode(97 + i)}.wav`)
  for (const f of files) writeFileSync(join(dir, f), wav(1))
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ name: 'Layout', size: { w: 108, h: 192 }, fps: 30, scenes: ['a.html'], audio: files.map((file) => ({ file, start: 0, volume: 1 })) }))
  const { app, page } = await launch({ project: dir })
  try {
    await page.setViewportSize({ width: 1920, height: 1080 })
    await expect(page.locator('#lanes > div')).toHaveCount(files.length)
    const lanes = page.locator('#lanes > div')
    const bottomOf = async (i: number) => {
      const b = await lanes.nth(i).boundingBox()
      return b ? b.y + b.height : NaN // a lane being redrawn has no box: no comparison holds, so the check asks again
    }
    await expect(async () => {
      const [main, view, stage, transport, scroll] = await Promise.all(['main', '#view', '#stage', '#transport', '#tl-scroll'].map((s) => box(page, s)))
      expect(view.height).toBeGreaterThanOrEqual(main.height / 2)
      expect(stage.height).toBeGreaterThanOrEqual(main.height * 0.35) // the picture itself, 203 px of 1012 before the cap
      expect(transport.y + transport.height).toBeLessThanOrEqual(main.y + main.height) // the play button stays on screen
      // At the cap the Timeline still shows its ruler, the Scene strips and a couple of lanes.
      expect(await bottomOf(1)).toBeLessThanOrEqual(scroll.y + scroll.height)
    }).toPass({ timeout: 5000 }) // fit() and the Timeline's refit run on the resize
    // The lanes past the cap scroll into view.
    const scroll = await box(page, '#tl-scroll')
    const last = () => bottomOf(files.length - 1)
    await expect.poll(last).toBeGreaterThan(scroll.y + scroll.height)
    await page.mouse.move(scroll.x + scroll.width / 2, scroll.y + scroll.height / 2)
    await page.mouse.wheel(0, 1000)
    await expect.poll(last).toBeLessThanOrEqual(scroll.y + scroll.height)
    // The playhead runs the track's height, so it stays in view over the scrolled lanes.
    const playhead = await box(page, '#playhead')
    expect(playhead.y).toBeLessThan(scroll.y)
    await expect.poll(last).toBeLessThanOrEqual(playhead.y + playhead.height)

    // An Audio file dropped on the Timeline scrolls its new lane into view, even from the top of the lanes.
    await page.mouse.wheel(0, -1000)
    await expect.poll(() => page.locator('#tl-scroll').evaluate((el) => el.scrollTop)).toBe(0)
    writeFileSync(join(dir, 'm.wav'), wav(1))
    await expect(page.locator('#file-list li[data-file="m.wav"]')).toBeVisible()
    await dragAudio(page, 'm.wav', 0)
    await expect(lanes).toHaveCount(files.length + 1)
    await expect.poll(() => bottomOf(files.length)).toBeLessThanOrEqual(scroll.y + scroll.height)
  } finally {
    await app.close()
    rmSync(dir, { recursive: true, force: true, maxRetries: 10 })
  }
})

test('1280 wide, 9:16: Connect shows its full label on the Stage, clear of the picture; lists scroll in the app look', async () => {
  const dir = project(108, 192)
  const { app, page } = await launch({ project: dir })
  try {
    // The window never shrinks below the smallest size the layout is tested at (1000x600), where the transport would clip.
    expect(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getMinimumSize())).toEqual([1000, 600])
    await page.setViewportSize({ width: 1280, height: 800 })
    await expect(page.locator('#connect')).toHaveText('Connect my AI program')
    await expect(async () => {
      const [connect, picture, view] = await Promise.all([box(page, '#connect'), box(page, '#stage'), box(page, '#view')])
      expect(connect.y).toBeGreaterThanOrEqual(picture.y + picture.height)
      expect(connect.y + connect.height).toBeLessThanOrEqual(view.y + view.height)
    }).toPass({ timeout: 5000 }) // fit() runs on the resize

    // Thin scrollbars in the frame colour, not the white platform default.
    for (const list of ['#scene-list', '#file-list', '#note-list']) {
      const bar = await page.locator(list).evaluate((el) => {
        const css = getComputedStyle(el)
        return { width: css.scrollbarWidth, colored: css.scrollbarColor !== 'auto' }
      })
      expect(bar, list).toMatchObject({ width: 'thin', colored: true })
    }
  } finally {
    await app.close()
    rmSync(dir, { recursive: true, force: true, maxRetries: 10 })
  }
})

test('no Project open: the window is the first step alone, and Open folder opens one', async () => {
  const dir = project(192, 108)
  const { app, page } = await launch({ waitForExport: false })
  try {
    await page.setViewportSize({ width: 1440, height: 900 }) // on a small window Notes is a tab behind Code, and CI screens are small
    await expect(page.locator('#stage .error')).toContainText('Open a Project folder', { timeout: 15_000 })
    for (const panel of ['.side', '.notes', '#timeline', '#connect-bar']) await expect(page.locator(panel), panel).toBeHidden()
    const [view, first] = await Promise.all([box(page, '#view'), box(page, '#stage .error')])
    near(view.width, (await page.evaluate(() => innerWidth)) - 16)
    near(first.x + first.width / 2, view.x + view.width / 2)
    await app.evaluate(({ dialog }, dir) => {
      dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [dir] })) as typeof dialog.showOpenDialog
    }, dir)
    await page.getByRole('button', { name: 'Open folder' }).click()
    await expect(page.locator('#export')).toBeEnabled({ timeout: 15_000 })
    await page.getByRole('tab', { name: 'Notes' }).click() // beside the Crew log
    for (const panel of ['.side', '.notes', '#timeline']) await expect(page.locator(panel), panel).toBeVisible()
  } finally {
    await app.close()
    rmSync(dir, { recursive: true, force: true, maxRetries: 10 })
  }
})

test('the window buttons of either system are clear of the menus, at the smallest window too', async () => {
  const dir = project(192, 108)
  const { app, page } = await launch({ project: dir })
  try {
    await page.setViewportSize({ width: 1000, height: 600 })
    const lights = 14 + 3 * 14 + 2 * 6 // where the Mac's three buttons end (window.e2e.ts measures the real ones)
    for (const platform of ['darwin', 'win32']) {
      await page.evaluate((p) => (document.documentElement.dataset.platform = p), platform)
      const [menus, logo, exportButton] = await Promise.all(['#menus', 'header h1', '#export'].map((s) => box(page, s)))
      expect(menus.x).toBeGreaterThanOrEqual(logo.x + logo.width)
      if (platform === 'darwin') expect(logo.x).toBeGreaterThan(lights)
      else {
        const buttons = await box(page, '.win-buttons')
        expect(buttons.x).toBeGreaterThanOrEqual(exportButton.x + exportButton.width)
        expect(buttons.x + buttons.width).toBeLessThanOrEqual(1000)
      }
      expect(menus.x + menus.width).toBeLessThan(exportButton.x)
    }
  } finally {
    await app.close()
    rmSync(dir, { recursive: true, force: true, maxRetries: 10 })
  }
})

test('the Timeline names each Lane beside its row, zoomed and scrolled too, and its bar says whether it plays', async () => {
  const dir = project(192, 108)
  const files = Array.from({ length: 6 }, (_, i) => `${'abcdef'[i]}.wav`)
  for (const f of files) writeFileSync(join(dir, f), wav(1))
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ name: 'Layout', size: { w: 192, h: 108 }, fps: 30, scenes: ['a.html'], audio: files.map((file) => ({ file, start: 0, volume: 1 })) }))
  const { app, page } = await launch({ project: dir })
  try {
    await page.setViewportSize({ width: 1440, height: 900 })
    await expect(page.locator('#lanes > div')).toHaveCount(files.length)
    await expect(page.locator('#tl-labels > *')).toHaveText(['notes', 'scenes', ...files.map(() => 'sound')])
    const label = (i: number) => box(page, `#tl-labels > :nth-child(${i})`)
    const middle = (b: { y: number; height: number }) => b.y + b.height / 2
    const beside = async () => {
      near(middle(await label(2)), middle(await box(page, '#strips')), 1)
      near(middle(await label(8)), middle(await box(page, '#lanes > div:nth-child(6)')), 1)
    }
    await expect(beside).toPass({ timeout: 5000 })
    const x = (await label(2)).x
    expect(x + (await label(2)).width).toBeLessThanOrEqual((await box(page, '#strips > div')).x)
    await page.locator('#zoom-in').click()
    await page.locator('#zoom-in').click()
    const scrolled = await page.locator('#tl-scroll').evaluate((el) => ((el.scrollLeft = 200), (el.scrollTop = 1000), [el.scrollLeft, el.scrollTop]))
    for (const by of scrolled) expect(by).toBeGreaterThan(0)
    await expect(beside).toPass({ timeout: 5000 })
    expect((await label(2)).x).toBe(x) // it stays while the Lanes scroll sideways

    await expect(page.locator('#play-state')).toHaveText('Paused')
    await page.locator('#play').click()
    await expect(page.locator('#play-state')).toHaveText('Playing')
    await expect(page.locator('#play-state')).toHaveText('Paused', { timeout: 10_000 }) // the end
  } finally {
    await app.close()
    rmSync(dir, { recursive: true, force: true, maxRetries: 10 })
  }
})

test('Set-up state: what to do stays in the middle of the Stage once the Agent is connected', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'kapecut-layout-'))
  mkdirSync(join(dir, '.kapecut'))
  writeFileSync(join(dir, '.kapecut', 'agent.json'), JSON.stringify({ version: 1, connected: new Date().toISOString() }))
  const { app, page } = await launch({ project: dir, waitForExport: false })
  try {
    await startWithoutStyle(page)
    await expect(page.locator('#agent-status')).toBeVisible({ timeout: 15_000 })
    await expect(page.locator('#connect-bar')).toBeHidden()
    await expect(page.locator('.notes')).toBeHidden() // no Frame to put a Note on yet
    const [view, text] = await Promise.all([box(page, '#view'), box(page, '.set-up')])
    near(text.y + text.height / 2, view.y + view.height / 2, 20) // the title row is above it
  } finally {
    await app.close()
    rmSync(dir, { recursive: true, force: true, maxRetries: 10 })
  }
})
