import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join, resolve } from 'node:path'
import type { crew } from '../renderer/crew/crew-ui'
import type { CursorId } from '../renderer/crew/motion'
import { answerSave, launch } from './launch'
import { pick } from './menu'
import { wav } from './wav'

// A save of the Agent carried out by the Crew, and a cursor at work while a Run goes on (#118). What moves how is show.test.ts;
// here: the real page shows it, ends with the film as it is on the disk, and gives way to the user at once.

type Hooked = Window & { kapecutCrew: typeof crew }
const scene = (from: number, word = 'one', color = '#d04020') => `<canvas id="c"></canvas>
<script>
const k = Number(new URLSearchParams(location.search).get('scale') ?? 1)
Object.assign(document.getElementById('c'), { width: 2 * Math.round(96 * k), height: 2 * Math.round(54 * k) })
window.TOTAL = 2
window.PARTS = [{ lane: 'type', label: '${word}', from: ${from}, to: ${from + 0.6} }, { lane: 'light', label: 'glow', from: 0, to: 2, color: '${color}' }]
window.renderAt = () => {}
</script>`
const film = (scenes: string[]) => JSON.stringify({ name: 'Show', size: { w: 192, h: 108 }, fps: 30, scenes })

async function withApp(run: (at: { page: Page; app: ElectronApplication; save: (file: string, text: string | Uint8Array) => void }) => Promise<void>, calm = false) {
  const dir = mkdtempSync(join(tmpdir(), 'kapecut-show-'))
  const save = (file: string, text: string | Uint8Array) => writeFileSync(join(dir, file), text)
  for (const f of ['one', 'two', 'three']) save(`${f}.html`, scene(0.2, `${f} word`))
  save('project.json', film(['one.html', 'two.html', 'three.html']))
  const { app, page } = await launch({ project: dir })
  try {
    await page.setViewportSize({ width: 1280, height: 900 })
    if (calm) await page.emulateMedia({ reducedMotion: 'reduce' })
    await expect(page.locator('#part-lanes button')).toHaveCount(6)
    await run({ page, app, save })
  } finally {
    await app.close()
    rmSync(dir, { recursive: true, force: true, maxRetries: 10 })
  }
}
const names = (page: Page) => page.locator('#strips > div').evaluateAll((all) => all.map((el) => [(el as HTMLElement).dataset.file, Math.round(el.getBoundingClientRect().left)] as const))
const at = (page: Page, id: CursorId) => page.evaluate((id) => (window as unknown as Hooked).kapecutCrew.at(id), id)
const showing = (page: Page) => page.locator('.crew-show')
/** What a show leaves on the clips: nothing. */
const left = (page: Page) => page.locator('#strips > div, #part-lanes button').evaluateAll((all) => all.filter((el) => (el as HTMLElement).style.transform || (el as HTMLElement).style.visibility || el.classList.contains('carried')).length)
const says = (page: Page) => page.locator('#crew-says')

test('a Scene that changed places is seen going there, and ends where the film has it', async () => {
  await withApp(async ({ page, save }) => {
    const before = await names(page)
    await page.evaluate(() => (window as unknown as Hooked).kapecutCrew.hold(true))
    save('project.json', film(['three.html', 'one.html', 'two.html']))
    await expect(showing(page)).toHaveCount(1)
    await page.evaluate(() => (window as unknown as Hooked).kapecutCrew.frame(1 / 60))
    // The film is the new one already, and each Scene is still seen where it was
    expect(Object.fromEntries(await names(page))).toEqual(Object.fromEntries(before))
    expect((await names(page)).map(([file]) => file)).toEqual(['three.html', 'one.html', 'two.html'])
    await expect(says(page)).toHaveText('The Crew: Moved “three”.')
    const seen = await page.evaluate(() => {
      const { kapecutCrew } = window as unknown as Hooked
      const xs: number[] = []
      for (let i = 0; i < 480 && document.querySelector('.crew-show'); i++) {
        kapecutCrew.frame(1 / 60)
        xs.push(document.querySelector('#strips > div')!.getBoundingClientRect().left)
      }
      return xs
    })
    await expect(showing(page)).toHaveCount(0)
    expect(new Set(seen.map(Math.round)).size).toBeGreaterThan(15) // on the way, not there in one step
    expect(await left(page)).toBe(0)
    expect((await names(page))[0][1]).toBe(before[0][1])
  })
})

test('a press on the Timeline leaves the Crew at work, and it ends with the film as it is', async () => {
  await withApp(async ({ page, save }) => {
    save('one.html', scene(1.2, 'one word'))
    await expect(showing(page)).toHaveCount(1)
    const ruler = (await page.locator('#ruler').boundingBox())!
    await page.mouse.click(ruler.x + ruler.width / 2, ruler.y + 4)
    await page.waitForTimeout(100)
    await expect(showing(page)).toHaveCount(1)
    await expect(showing(page)).toHaveCount(0, { timeout: 9000 })
    expect(await left(page)).toBe(0)
    // Another save in the middle of a show, then nothing: the last one is what is there
    save('one.html', scene(0.4, 'one word'))
    await expect(showing(page)).toHaveCount(1)
    save('one.html', scene(0.9, 'other word'))
    await expect(showing(page)).toHaveCount(0, { timeout: 15_000 })
    expect(await left(page)).toBe(0)
    await expect(page.locator('#part-lanes [data-lane="type"] button').first()).toHaveText('other word')
  })
})

test('files of one save that come one after the other join into one show, which ends soon', async () => {
  await withApp(async ({ page, save }) => {
    save('one.html', scene(0.9, 'first'))
    save('two.html', scene(0.6, 'second'))
    await page.waitForTimeout(60)
    save('four.html', scene(0.2, 'fourth'))
    save('project.json', film(['one.html', 'three.html', 'two.html', 'four.html']))
    await expect(says(page)).toContainText('Added “four”')
    await page.waitForTimeout(400)
    save('project.json', film(['one.html', 'two.html', 'four.html']))
    await expect(says(page)).toContainText('Took “three” out')
    await expect(showing(page)).toHaveCount(0, { timeout: 9000 }) // well before the most a show may last
    expect((await names(page)).map(([file]) => file)).toEqual(['one.html', 'two.html', 'four.html'])
    await expect(page.locator('#part-lanes [data-lane="type"] button')).toHaveText(['first', 'second', 'fourth'])
    expect(await left(page)).toBe(0)
  })
})

test('while a Run goes on a cursor is at work, also with no save for long; at its end it goes home', async () => {
  test.setTimeout(60_000)
  await withApp(async ({ page, app }) => {
    let n = 0
    const news = (e: object) => app.evaluate(({ BrowserWindow }, e) => BrowserWindow.getAllWindows()[0].webContents.send('agent:news', e), { run: 1, n: n++, at: Date.now(), agent: 'claude', ...e })
    await news({ kind: 'started' })
    await expect.poll(() => at(page, 'timeline-scenes'), { timeout: 2000 }).not.toBeNull()
    await news({ kind: 'does', what: 'reads', file: 'two.html' })
    const two = (await page.locator('#strips > div').nth(1).boundingBox())!
    const there = async () => {
      const p = await at(page, 'timeline-scenes')
      return !!p && p.x > two.x - 8 && p.x < two.x + two.width + 8 && p.y > two.y - 8 && p.y < two.y + two.height + 8
    }
    await expect.poll(there).toBe(true)
    await page.waitForTimeout(11_000) // longer than a cursor without work stays out
    expect(await there()).toBe(true)
    await news({ kind: 'done' })
    await expect.poll(() => at(page, 'timeline-scenes'), { timeout: 5000 }).toBeNull()
  })
})

test('a request typed in the box brings a cursor to its Scene within 2 seconds, and what comes of it is carried', async () => {
  test.setTimeout(60_000)
  const root = mkdtempSync(join(tmpdir(), 'kapecut-show-ask-'))
  const [dir, bin] = ['Film', 'bin'].map((name) => join(root, name))
  for (const d of [dir, bin]) mkdirSync(d)
  const stand = resolve('src/main/stand-in-agent.mjs')
  if (process.platform === 'win32') writeFileSync(join(bin, 'claude.cmd'), `@ECHO off\r\n"${process.execPath}" "${stand}" %*\r\n`)
  else (writeFileSync(join(bin, 'claude'), `#!/bin/sh\nexec "${process.execPath}" "${stand}" "$@"\n`), chmodSync(join(bin, 'claude'), 0o755))
  mkdirSync(join(dir, '.kapecut'))
  writeFileSync(join(dir, '.kapecut', 'brief.json'), JSON.stringify({ version: 1, way: 'scratch', notes: '' })) // begun in KapeCut, so the box is there
  writeFileSync(join(dir, 'one.html'), scene(0.2, 'one word'))
  writeFileSync(join(dir, 'first-pour.html'), scene(0.2, 'at 80px')) // the stand-in makes 107px of it
  writeFileSync(join(dir, 'project.json'), film(['one.html', 'first-pour.html']))
  const { app, page } = await launch({ project: dir, env: { PATH: bin + delimiter + process.env.PATH } })
  try {
    await page.setViewportSize({ width: 1280, height: 900 })
    await expect(page.locator('#part-lanes button')).toHaveCount(4)
    const ruler = (await page.locator('#ruler').boundingBox())!
    const pour = (await page.locator('#strips > div').nth(1).boundingBox())!
    await page.mouse.click(pour.x + pour.width * 0.6, ruler.y + ruler.height - 4)
    await expect(page.locator('#strips > div').nth(1)).toHaveAttribute('aria-current', 'true')
    const box = page.getByRole('textbox', { name: 'Ask for a change' })
    await box.fill('wait, then bigger')
    await box.press('Enter')
    const there = async () => {
      const p = await at(page, 'timeline-scenes')
      return !!p && p.x > pour.x - 8 && p.x < pour.x + pour.width + 8 && p.y > pour.y - 8 && p.y < pour.y + pour.height + 8
    }
    await expect.poll(there, { timeout: 2000, intervals: [50] }).toBe(true)
    await page.evaluate(() => {
      const [track, w] = [document.getElementById('tl-track')!, window as unknown as { lasted?: number }]
      let from = 0
      new MutationObserver(() => {
        if (!track.classList.contains('crew-show')) w.lasted ??= from ? performance.now() - from : undefined
        else from ||= performance.now()
      }).observe(track, { attributeFilter: ['class'] })
    })
    writeFileSync(join(dir, 'go-ask.txt'), '')
    await expect(says(page)).toHaveText('The Crew: Changed the words to “at 107px”.', { timeout: 15_000 })
    await expect(page.locator('#run-text')).toHaveText(/^Done/, { timeout: 15_000 })
    await expect(showing(page)).toHaveCount(0, { timeout: 9000 })
    expect(await page.evaluate(() => (window as unknown as { lasted: number }).lasted)).toBeGreaterThan(2000) // KapeCut looks the film over meanwhile: that cuts nothing short
    expect(await left(page)).toBe(0)
    await expect(page.locator('#part-lanes [data-lane="type"] button')).toHaveText(['one word', 'at 107px'])
    await expect.poll(() => at(page, 'timeline-scenes'), { timeout: 5000 }).toBeNull()
  } finally {
    await app.close()
    rmSync(root, { recursive: true, force: true, maxRetries: 10 })
  }
})

test('Undo, an Export and another Project each end a show at once, with the film as it is', async () => {
  test.setTimeout(60_000)
  const other = mkdtempSync(join(tmpdir(), 'kapecut-show-other-'))
  writeFileSync(join(other, 'else.html'), scene(0.2, 'other film'))
  writeFileSync(join(other, 'project.json'), film(['else.html']))
  const broken: string[] = []
  await withApp(async ({ page, app, save }) => {
    page.on('pageerror', (e) => broken.push(e.message))
    const type = page.locator('#part-lanes [data-lane="type"] button')
    const clean = async () => {
      await expect(showing(page)).toHaveCount(0, { timeout: 1000 })
      expect(await left(page)).toBe(0)
    }
    await pick(page, 'Scene', 'Move Scene later') // the user's own edit
    await expect.poll(async () => (await names(page)).map(([file]) => file)).toEqual(['two.html', 'one.html', 'three.html'])
    save('one.html', scene(1.2, 'one word'))
    await expect(showing(page)).toHaveCount(1)
    await page.keyboard.press('ControlOrMeta+z')
    await clean()
    await expect.poll(async () => (await names(page)).map(([file]) => file)).toEqual(['one.html', 'two.html', 'three.html'])

    save('one.html', scene(0.4, 'one more'))
    await expect(showing(page)).toHaveCount(1)
    await answerSave(join(other, 'out.mp4'))(app)
    await page.locator('#export').click()
    await clean()
    await expect(page.locator('#export-status')).toHaveText(/^Exported /, { timeout: 30_000 })
    await expect(type).toHaveText(['one more', 'two word', 'three word'])

    save('two.html', scene(1.1, 'two word'))
    await expect(showing(page)).toHaveCount(1)
    await app.evaluate(({ dialog }, dir) => void (dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [dir] })) as typeof dialog.showOpenDialog), other)
    await pick(page, 'File', 'Open folder...')
    await expect(type).toHaveText(['other film'], { timeout: 15_000 })
    await clean()
    await expect(says(page)).toBeEmpty()
  })
  rmSync(other, { recursive: true, force: true, maxRetries: 10 })
  expect(broken).toEqual([])
})

test('the film comes first: Play ends a show before the next picture, and while it plays nothing is carried and no cursor is out', async () => {
  test.setTimeout(60_000)
  await withApp(async ({ page, app, save }) => {
    let n = 0
    const news = (e: object) => app.evaluate(({ BrowserWindow }, e) => BrowserWindow.getAllWindows()[0].webContents.send('agent:news', e), { run: 1, n: n++, at: Date.now(), agent: 'claude', ...e })
    save('tone.wav', wav(1))
    await page.locator('#loop').click() // so it plays for as long as this takes
    await news({ kind: 'started' })
    await expect.poll(() => at(page, 'timeline-scenes')).not.toBeNull()
    save('project.json', film(['three.html', 'one.html', 'two.html']))
    await expect(showing(page)).toHaveCount(1)
    // Asked in the same task as the press: no picture of the film was drawn beside the show
    const then = await page.evaluate(() => {
      document.getElementById('play')!.click()
      return [document.querySelectorAll('.crew-show').length, [...document.querySelectorAll<HTMLElement>('#strips > div, #part-lanes button')].filter((el) => el.style.transform || el.classList.contains('carried')).length]
    })
    expect(then).toEqual([0, 0])
    expect((await names(page)).map(([file]) => file)).toEqual(['three.html', 'one.html', 'two.html'])
    await expect.poll(() => page.evaluate(() => document.querySelector<HTMLElement>('#crew-layer')!.hidden), { timeout: 5000 }).toBe(true) // all home, and the canvas over the window is gone

    // A save the film plays on with: told, not carried
    await page.evaluate(() => {
      const w = window as unknown as Hooked & { seen: string[] }
      w.seen = []
      const look = () => {
        if (document.querySelector('.crew-show')) w.seen.push('show')
        if (!document.querySelector<HTMLElement>('#crew-layer')!.hidden) w.seen.push('cursor')
        requestAnimationFrame(look)
      }
      look()
    })
    save('project.json', JSON.stringify({ ...JSON.parse(film(['three.html', 'one.html', 'two.html'])), audio: [{ file: 'tone.wav', start: 1, volume: 1 }] }))
    await expect(page.locator('#lanes .lane')).toHaveCount(1)
    await expect(page.locator('#crew-list li').last()).toContainText('changed the film')
    await page.waitForTimeout(1200)
    await expect(page.locator('#play-state')).toHaveText('Playing')
    expect(await page.evaluate(() => (window as unknown as { seen: string[] }).seen)).toEqual([])

    await page.locator('#play').click() // it stands still: the one at work is back
    await expect.poll(() => at(page, 'timeline-scenes'), { timeout: 5000 }).not.toBeNull()
    save('project.json', film(['one.html', 'two.html', 'three.html']))
    await expect(showing(page)).toHaveCount(1) // and what is saved is carried again
  })
})

test('on a computer too slow for it the Timeline is true again soon, and the next show is short', async () => {
  await withApp(async ({ page, save }) => {
    // 5 pictures a second, however fast this computer is
    await page.evaluate(() => {
      const own = window.requestAnimationFrame.bind(window)
      window.requestAnimationFrame = (draw) => window.setTimeout(() => own(draw), 190)
    })
    const lasts = async (scenes: string[]) => {
      const time = page.evaluate(
        () =>
          new Promise<number>((done) => {
            const track = document.getElementById('tl-track')!
            let from = 0
            const look = new MutationObserver(() => {
              if (track.classList.contains('crew-show')) from ||= performance.now()
              else if (from) (look.disconnect(), done(performance.now() - from))
            })
            look.observe(track, { attributeFilter: ['class'] })
          }),
      )
      save('project.json', film(scenes))
      const ms = await time
      expect(await left(page)).toBe(0)
      expect((await names(page)).map(([file]) => file)).toEqual(scenes)
      const xs = (await names(page)).map(([, x]) => x)
      expect(xs).toEqual([...xs].sort((a, b) => a - b)) // each in its true place
      return ms
    }
    expect(await lasts(['three.html', 'one.html', 'two.html'])).toBeLessThan(4000) // 11 s before
    expect(await lasts(['one.html', 'two.html', 'three.html'])).toBeLessThan(1500)
    await expect.poll(() => page.evaluate(() => document.querySelector<HTMLElement>('#crew-layer')!.hidden), { timeout: 15_000 }).toBe(true) // everyone home
  })
})

test('with reduced motion the change is just there, with who did it', async () => {
  await withApp(async ({ page, save }) => {
    save('one.html', scene(1.2, 'one word'))
    await expect(says(page)).toHaveText('The Crew: Moved “one word”.')
    expect(await left(page)).toBe(0)
    await expect.poll(() => at(page, 'timeline-type')).not.toBeNull()
    await expect(showing(page)).toHaveCount(0, { timeout: 10_000 })
  }, true)
})
