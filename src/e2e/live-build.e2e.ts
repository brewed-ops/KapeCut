import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join, resolve } from 'node:path'
import { launch } from './launch'

// The film grows, is checked, and changes in plain words (#118). The AI is the stand-in; what KapeCut draws and finds is real.
const STAND_IN = resolve('src/main/stand-in-agent.mjs')
type On = { page: Page; dir: string; app: ElectronApplication; put: (file: string, text?: string) => void; read: (file: string) => string }
/** The runs one after the other on one Project, KapeCut quit and opened again between them. */
async function withFilm(...runs: ((on: On) => Promise<unknown>)[]) {
  const root = mkdtempSync(join(tmpdir(), 'kapecut-live-e2e-'))
  const [dir, bin, userData] = ['Film', 'bin', 'user'].map((name) => join(root, name))
  for (const d of [dir, bin]) mkdirSync(d)
  if (process.platform === 'win32') writeFileSync(join(bin, 'claude.cmd'), `@ECHO off\r\n"${process.execPath}" "${STAND_IN}" %*\r\n`)
  else (writeFileSync(join(bin, 'claude'), `#!/bin/sh\nexec "${process.execPath}" "${STAND_IN}" "$@"\n`), chmodSync(join(bin, 'claude'), 0o755))
  try {
    for (const [i, run] of runs.entries()) {
      const { app, page } = await launch({ project: dir, userData, waitForExport: false, env: { PATH: bin + delimiter + process.env.PATH, STAND_IN: 'film' } })
      try {
        if (!i) {
          await page.getByRole('button', { name: /^From scratch/ }).click({ timeout: 15_000 })
          await page.getByRole('textbox', { name: 'What is your video about?' }).fill('slow coffee')
          await page.getByRole('button', { name: 'Start', exact: true }).click()
          await expect(says(page)).toHaveText('Claude is making your film.', { timeout: 15_000 })
          await expect.poll(() => existsSync(join(dir, 'got.json')), { timeout: 15_000 }).toBe(true) // the AI is there: KapeCut laid all ready
        }
        await run({ page, dir, app, put: (file, text = '') => writeFileSync(join(dir, file), text), read: (file) => readFileSync(join(dir, file), 'utf8') })
      } finally {
        await app.close()
      }
    }
  } finally {
    rmSync(root, { recursive: true, force: true, maxRetries: 10 })
  }
}
const says = (page: Page) => page.locator('#run-text')
const box = (page: Page) => page.getByRole('textbox', { name: 'Ask for a change' })
const ask = async (page: Page, text: string) => (await box(page).fill(text), await box(page).press('Enter'))
const playing = (page: Page) => page.locator('#play').evaluate((el) => el.classList.contains('playing'))
const PLAN = JSON.stringify({ version: 1, scenes: [{ file: 'first-pour.html', seconds: 2, says: 'The first cup' }, { file: 'end.html', seconds: 3, says: 'Opening day' }] })

test('the film grows with what is still to come beside it; a change asked meanwhile waits, is made and answered; then it plays once', async () => {
  await withFilm(async ({ page, dir, put, read }) => {
    put('.kapecut/plan.json', PLAN)
    await expect(page.locator('#to-come-first > li')).toHaveText([/The first cup.*2\.0s/, /Opening day.*3\.0s/])
    await ask(page, 'make it bigger')
    await expect(page.locator('#ask-says')).toHaveText('Noted. It comes next, after what is being made now.')
    await box(page).fill('and warm') // not sent yet

    put('go-on.txt')
    await expect(page.locator('#scene-list > li')).toHaveCount(1, { timeout: 15_000 })
    await expect(page.locator('#to-come > li')).toHaveText([/Opening day/])
    await expect(page.locator('#run-did')).toHaveText(/^Thinking about your film.* · Scene 2 of 2 comes next$/)
    const [last, ghost] = [await page.locator('#strips > div').boundingBox(), await page.locator('#to-come > li').boundingBox()]
    expect(ghost!.x).toBeGreaterThanOrEqual(last!.x + last!.width)
    expect(ghost!.width / last!.width).toBeCloseTo(1.5, 1)
    await expect(page.locator('#total')).toContainText('1.97s') // no part of the film
    await expect(box(page)).toHaveValue('and warm')
    await box(page).fill('')

    put('end.txt')
    await expect(says(page)).toHaveText('Your film is ready. Watch it once before you post it.', { timeout: 30_000 })
    await expect(page.locator('#run-did')).toHaveText('A cup is filled. I made the words large.')
    expect(read('first-pour.html')).toContain('107px')
    await expect(page.locator('#to-come > li')).toBeHidden()
    const [look] = read('looks.jsonl').trim().split('\n').map((l) => JSON.parse(l).look)
    expect(look.scenes).toMatchObject([{ scene: 'first-pour.html', seconds: 2, faults: [] }])
    expect(readFileSync(join(dir, '.kapecut', 'film', 'look', '1.jpg')).subarray(0, 2).toString('hex')).toBe('ffd8')

    // What was asked, and what came of it.
    await page.getByRole('button', { name: '1 asked' }).click()
    await expect(page.locator('#ask-list > li')).toHaveText(['make it biggerDone: make it bigger'])
    await page.keyboard.press('Escape')
    await expect(page.locator('#ask-log')).toBeHidden()
  })
})

test('at the end it plays from the start, once, and not for a user who is at work', async () => {
  await withFilm(async ({ page, put }) => {
    put('go-on.txt')
    await expect(page.locator('#scene-list > li')).toHaveCount(1, { timeout: 15_000 })
    put('end.txt')
    await expect.poll(() => playing(page), { timeout: 30_000, intervals: [50] }).toBe(true)
    await expect.poll(() => playing(page), { timeout: 10_000 }).toBe(false)
    await page.reload()
    await expect(says(page)).toHaveText(/^Your film is ready/, { timeout: 15_000 })
    await expect(page.locator('#export')).toBeEnabled({ timeout: 15_000 })
    await page.waitForTimeout(600)
    expect(await playing(page)).toBe(false)

    // A change plays nothing, and what it breaks is put right before it counts as done.
    await ask(page, 'put it at the edge')
    await expect(says(page)).toHaveText('Done: put it at the edge', { timeout: 30_000 })
    await expect(page.locator('#run-faults')).toBeEmpty()
    expect(await playing(page)).toBe(false)
  })
})

test('a film that is done does not play over a Replay build', async () => {
  await withFilm(async ({ page, put }) => {
    put('go-on.txt')
    await expect(page.locator('#scene-list > li')).toHaveCount(1, { timeout: 15_000 })
    // Pressed while KapeCut checks the film. The film is read again as a check begins, which ends a Replay build, so it is pressed until one stays.
    await page.evaluate(() => {
      const [main, says, button] = ['main', 'run-text', 'replay'].map((id) => document.getElementById(id)!)
      setInterval(() => !main.dataset.replay && says.textContent === 'KapeCut is checking your film.' && button.click(), 20)
    })
    put('end.txt')
    await expect(says(page)).toHaveText(/^Your film is ready/, { timeout: 30_000 })
    await expect.poll(() => page.evaluate(() => sessionStorage.getItem('film-played'))).not.toBeNull()
    await page.waitForTimeout(1500) // it would have begun
    expect(await playing(page)).toBe(false)
    await expect(page.locator('#main')).toHaveAttribute('data-replay', 'empty')
  })
})

/** Saves of the AI that land while the finished film plays: what a Scene loads, and the Scene itself, longer. Resolves once its page was opened again. */
async function lateSave(page: Page, put: On['put'], read: On['read']) {
  await page.evaluate(() => ((document.querySelector<HTMLIFrameElement>('iframe.current')!.contentWindow as any).old = true))
  put('late.txt', 'x')
  put('first-pour.html', read('first-pour.html').replace('TOTAL = 2', 'TOTAL = 5'))
  await expect.poll(() => page.evaluate(() => (document.querySelector<HTMLIFrameElement>('iframe.current')?.contentWindow as any)?.old), { intervals: [50] }).toBeUndefined()
  await expect(page.locator('#total')).toContainText('4.97s', { timeout: 10_000 })
}

test('a save that lands late does not end the first showing: it goes on to the end of the film, once', async () => {
  await withFilm(async ({ page, put, read }) => {
    put('go-on.txt')
    await expect(page.locator('#scene-list > li')).toHaveCount(1, { timeout: 15_000 })
    put('end.txt')
    await expect.poll(() => playing(page), { timeout: 30_000, intervals: [30] }).toBe(true)
    await lateSave(page, put, read)
    await expect.poll(() => playing(page), { timeout: 3_000, intervals: [30] }).toBe(true)
    await expect.poll(() => playing(page), { timeout: 15_000 }).toBe(false)
    await expect.poll(() => page.locator('#time').textContent()).toContain('4.97')
    put('late.txt', 'y') // the showing is over: nothing plays any more
    await page.waitForTimeout(1500)
    expect(await playing(page)).toBe(false)
  })
})

test('a user who pressed something in the first showing is at work: a save that lands late plays nothing', async () => {
  await withFilm(async ({ page, put, read }) => {
    put('go-on.txt')
    await expect(page.locator('#scene-list > li')).toHaveCount(1, { timeout: 15_000 })
    put('end.txt')
    await expect.poll(() => playing(page), { timeout: 30_000, intervals: [30] }).toBe(true)
    await page.keyboard.press('Shift')
    await lateSave(page, put, read)
    await page.waitForTimeout(800)
    expect(await playing(page)).toBe(false)
  })
})

test('the picture keeps its size from working to done and back; a long answer opens on a click', async () => {
  await withFilm(async ({ page, put }) => {
    put('go-on.txt')
    await expect(page.locator('#scene-list > li')).toHaveCount(1, { timeout: 15_000 })
    for (const [width, height] of [[1000, 600], [1280, 900]]) {
      await page.setViewportSize({ width, height })
      await page.waitForTimeout(400)
      const size = await page.locator('#stage-well').evaluate((el) => el.clientHeight)
      // Every size it has from here on, also one it has for a moment only.
      await page.evaluate(() => {
        const [well, w] = [document.querySelector('#stage-well')!, window as any]
        w.sizes = new Set()
        w.watch?.disconnect()
        ;(w.watch = new ResizeObserver(() => w.sizes.add(well.clientHeight))).observe(well)
      })
      if (width === 1000) {
        await ask(page, 'a calmer one')
        await expect(page.locator('#ask-says')).toHaveText(/^Noted/)
        put('end.txt')
        await expect(says(page)).toHaveText(/^Your film is ready/, { timeout: 40_000 })
      }
      const long = 'make every word in the first Scene warmer, and tell me at length what you did to each of them, and why it is '.repeat(4).trim()
      expect((await page.evaluate(() => [...(window as any).sizes])).filter((h) => h !== size)).toEqual([])
      await ask(page, `${long} wait`)
      await expect(box(page)).toHaveValue('') // the box grew with the words, by the user's own hand: watched again from here
      await expect.poll(() => page.locator('#stage-well').evaluate((el) => el.clientHeight)).toBe(size)
      await page.evaluate(() => (window as any).sizes.clear())
      await expect(says(page)).toHaveText('Claude is changing your film.')
      put('go-ask.txt')
      await expect(says(page)).toHaveText(`Done: ${long} wait`, { timeout: 30_000 })
      const all = page.getByRole('button', { name: 'Read all' })
      await expect(all).toBeVisible()
      expect((await page.evaluate(() => [...(window as any).sizes])).filter((h) => h !== size)).toEqual([])
      expect(await says(page).evaluate((el) => getComputedStyle(el).fontWeight)).toBe('400')
      await all.click()
      await expect(page.locator('#run-says')).toHaveClass(/open/)
      await page.getByRole('button', { name: 'Show less' }).click()
      await expect(all).toBeVisible()
      expect(await page.locator('#stage-well').evaluate((el) => el.clientHeight)).toBe(size)
    }
  })
})

test('a fault that stays is told; the box and Go on are there after KapeCut was closed in the middle', async () => {
  await withFilm(
    async ({ page, put, dir }) => {
      put('go-on.txt'), put('stubborn.txt')
      await expect(page.locator('#scene-list > li')).toHaveCount(1, { timeout: 15_000 })
      await ask(page, 'to the edge')
      await expect(page.locator('#ask-says')).toHaveText(/^Noted/)
      expect(existsSync(join(dir, '.kapecut', 'film', 'asks.json'))).toBe(true)
    },
    async ({ page, put }) => {
      await expect(says(page)).toHaveText('Your film is not finished yet.', { timeout: 15_000 })
      await expect(box(page)).toBeVisible()
      put('end.txt')
      await page.locator('#run-next').getByRole('button', { name: 'Go on' }).click()
      await expect(says(page)).toHaveText(/^Your film is ready/, { timeout: 40_000 })
      await expect(page.locator('#run-faults')).toHaveText('Some words in “first pour” go out of the picture. Press Put it right, or change it by hand.')
      await expect(page.locator('#run-next').getByRole('button', { name: 'Put it right' })).toBeVisible()
    },
    async ({ page }) => {
      await expect(box(page)).toBeVisible({ timeout: 15_000 })
      await expect(page.locator('#run-bar')).toBeHidden()
      await expect(page.getByRole('button', { name: '1 asked' })).toBeVisible()
    },
  )
})

test('"not finished yet" can be closed: the film stays as it is, nothing is still to come, also the next time', async () => {
  const film = ['project.json', 'first-pour.html', '.kapecut/plan.json']
  let was: string[] = []
  await withFilm(
    async ({ page, put }) => {
      put('.kapecut/plan.json', PLAN), put('go-on.txt')
      await expect(page.locator('#scene-list > li')).toHaveCount(1, { timeout: 15_000 })
      await expect(page.locator('#to-come > li')).toHaveCount(1)
      await page.getByRole('button', { name: 'Stop', exact: true }).click()
      await expect(says(page)).toContainText('stopped', { timeout: 15_000 })
    },
    async ({ page, put, read }) => {
      await expect(says(page)).toHaveText('Your film is not finished yet.', { timeout: 15_000 })
      await expect(page.locator('#to-come > li')).toHaveCount(1)
      // A slow computer: the plan is still being read when the user closes it.
      await page.evaluate(() => {
        const [get, held] = [window.fetch, [] as (() => void)[]]
        Object.assign(window, { held })
        window.fetch = async (...a) => {
          const got = await get(...a)
          if (!String(a[0]).includes('plan.json')) return got
          const plan = await got.json()
          await new Promise<void>((go) => held.push(go))
          return { ok: true, json: async () => plan } as Response
        }
      })
      put('.kapecut/plan.json', PLAN)
      await expect.poll(() => page.evaluate(() => (window as any).held.length)).toBeGreaterThan(0)
      was = film.map(read)
      await page.getByRole('button', { name: 'Close, and leave the film as it is' }).click()
      await expect(page.locator('#run-bar')).toBeHidden()
      await expect(page.locator('#to-come > li')).toHaveCount(0)
      await page.evaluate(() => ((window as any).held.forEach((go: () => void) => go()), new Promise((r) => setTimeout(r)))) // that read ends now
      await expect(page.locator('#to-come > li')).toHaveCount(0)
    },
    async ({ page, read, dir }) => {
      await expect(box(page)).toBeVisible({ timeout: 15_000 })
      await expect(page.locator('#run-bar')).toBeHidden()
      await expect(page.locator('#to-come > li')).toHaveCount(0)
      expect(film.map(read)).toEqual(was)
      expect(existsSync(join(dir, 'looks.jsonl'))).toBe(false) // no AI
    },
  )
})
