import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join, resolve } from 'node:path'
import { launch } from './launch'

// The study of the video to follow (#117): measured, then described by the user's AI. Here that is the stand-in: no account, nothing real.
const STAND_IN = resolve('src/main/stand-in-agent.mjs')
type On = { page: Page; dir: string; app: ElectronApplication; says: string }
/** The runs one after the other on one Project, KapeCut quit and opened again between them. The first starts with the video in its box. */
async function withStudy(...runs: ((on: On) => Promise<unknown>)[]) {
  const root = mkdtempSync(join(tmpdir(), 'kapecut-study-e2e-'))
  const [dir, bin, userData, says] = ['Film', 'bin', 'user', 'says'].map((name) => join(root, name))
  for (const d of [dir, bin, says]) mkdirSync(d)
  if (process.platform === 'win32') writeFileSync(join(bin, 'claude.cmd'), `@ECHO off\r\n"${process.execPath}" "${STAND_IN}" %*\r\n`)
  else (writeFileSync(join(bin, 'claude'), `#!/bin/sh\nexec "${process.execPath}" "${STAND_IN}" "$@"\n`), chmodSync(join(bin, 'claude'), 0o755))
  const video = join(root, 'somebody-s-video.mp4')
  // Three shots of 0.8 s. drawbox: something with edges in each.
  const shot = (colour: string, x: number) => ['-f', 'lavfi', '-i', `color=${colour}:s=180x320:r=30:d=0.8,drawbox=x=${x}:y=60:w=70:h=120:c=white:t=fill`]
  execFileSync('ffmpeg', ['-v', 'error', '-y', ...shot('red', 10), ...shot('blue', 60), ...shot('green', 100), '-filter_complex', 'concat=n=3', '-pix_fmt', 'yuv420p', video], { timeout: 60_000 })
  try {
    for (const [i, run] of runs.entries()) {
      const { app, page } = await launch({ project: dir, userData, waitForExport: false, env: { PATH: bin + delimiter + process.env.PATH, STAND_IN: 'study', STAND_IN_DIR: says } })
      try {
        if (!i) {
          await page.getByRole('button', { name: /^Follow a video/ }).click({ timeout: 15_000 })
          await app.evaluate(({ dialog }, file) => void (dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [file] })) as typeof dialog.showOpenDialog), video)
          await page.locator('[data-box="follow"] .drop').click()
          await expect(page.locator('[data-box="follow"]')).toContainText('2 seconds', { timeout: 15_000 })
        }
        await run({ page, dir, app, says })
      } finally {
        await app.close()
      }
    }
  } finally {
    rmSync(root, { recursive: true, force: true, maxRetries: 10 })
  }
}
const study = (page: Page) => page.getByRole('button', { name: 'Study the video' })
const button = (page: Page, name: string) => page.locator('#study').getByRole('button', { name, exact: true })
const rows = (page: Page) => page.locator('#study li')
const says = (page: Page) => page.locator('#study-says')
const teardown = (dir: string) => JSON.parse(readFileSync(join(dir, '.kapecut/follow/teardown.json'), 'utf8'))
const runs = (says: string) => (existsSync(join(says, 'runs.jsonl')) ? readFileSync(join(says, 'runs.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l)) : [])

test('rows come as they are found, both views say the same, and Start comes last and begins the film', async () => {
  await withStudy(async ({ page, dir, app, says: to }) => {
    writeFileSync(join(to, 'wait.txt'), '')
    await study(page).click()
    await expect(page.getByRole('heading', { name: 'Studying your video.' })).toBeFocused({ timeout: 15_000 })
    await expect(says(page)).toHaveText('Describing what happens, 0 of 3 moments', { timeout: 30_000 })
    await expect(rows(page)).toHaveCount(0)
    writeFileSync(join(to, 'go-1.txt'), '')
    await expect(rows(page)).toHaveText([/^0\.0 - 0\.8sMoment 1 of 3/])
    await expect(says(page)).toHaveText('Describing what happens, 1 of 3 moments')
    await expect(button(page, 'Start')).toHaveCount(0)
    await expect(page.locator('#run-bar')).toBeHidden()

    // The page made anew is still there.
    await page.reload()
    await expect(rows(page)).toHaveCount(1, { timeout: 15_000 })
    await expect(button(page, 'Stop')).toBeVisible()
    for (const n of [2, 3]) writeFileSync(join(to, `go-${n}.txt`), '')
    await expect(page.getByRole('heading', { name: 'Ready to make yours.' })).toBeVisible({ timeout: 15_000 })
    await expect(says(page)).toHaveText(/^3 shots.* found$/)
    await expect(rows(page)).toHaveCount(3)
    await expect(page.getByText('Your videos and sounds stay on this computer. Claude gets what you write, your photos and logo, still pictures from your videos and, for captions, the words you say in them.')).toBeVisible()

    await button(page, 'JSON').click()
    await expect(rows(page).first()).toBeHidden()
    const shown = JSON.parse((await page.locator('#study pre').textContent())!)
    expect(shown).toEqual(teardown(dir).moments)
    expect(shown.map((m: { from: number; happens: string }) => [m.from, m.happens])).toEqual([[0, 'Moment 1 of 3, a flat colour.'], [0.8, 'Moment 2 of 3, a flat colour.'], [1.6, 'Moment 3 of 3, a flat colour.']])
    await app.evaluate(({ clipboard }) => void (clipboard.writeText = (async (text: string) => void Object.assign(globalThis, { copied: text })) as unknown as typeof clipboard.writeText))
    await button(page, 'Copy JSON').click()
    await expect(button(page, 'Copied')).toBeVisible()
    expect(JSON.parse((await app.evaluate(() => (globalThis as unknown as { copied: string }).copied))!)).toEqual(shown)
    await button(page, 'What happens').click()
    await expect(rows(page).first()).toBeVisible()

    // Nothing of a film began by itself; Start begins it.
    expect(runs(to)).toHaveLength(1)
    expect(existsSync(join(dir, '.kapecut/agent.json'))).toBe(false)
    await button(page, 'Start').click()
    await expect(page.locator('#study')).toBeHidden({ timeout: 15_000 })
    await expect(page.locator('#run-text')).toHaveText('Claude is making your film.')
  })
})

test('the bar never goes back, never stands without a word, and Start is not there before it is full', async () => {
  await withStudy(async ({ page }) => {
    await page.evaluate(() => {
      const seen: { bar: number; says: string; start: boolean }[] = []
      Object.assign(window, { seen })
      const screen = document.querySelector<HTMLElement>('#study')!
      new MutationObserver(() => {
        if (!screen.hidden) seen.push({ bar: screen.querySelector('progress')!.value, says: document.querySelector('#study-says')!.textContent!, start: [...screen.querySelectorAll('button')].some((b) => b.textContent === 'Start') })
      }).observe(screen, { subtree: true, childList: true, attributes: true, characterData: true })
    })
    await study(page).click()
    await expect(button(page, 'Start')).toBeVisible({ timeout: 40_000 })
    const seen = await page.evaluate(() => (window as unknown as { seen: { bar: number; says: string; start: boolean }[] }).seen)
    seen.forEach((s, i) => {
      expect(s.says).not.toBe('')
      if (i) expect(s.bar).toBeGreaterThanOrEqual(seen[i - 1].bar)
      if (s.start) expect(s.bar).toBe(1)
    })
    expect(seen.some((s) => s.says.startsWith('Looking at every frame,'))).toBe(true)
  })
})

test('stopped, closed and with the plan used up it goes on from the last finished moment, with one sentence and one way on', async () => {
  await withStudy(
    async ({ page, says: to }) => {
      writeFileSync(join(to, 'wait.txt'), '')
      writeFileSync(join(to, 'go-1.txt'), '')
      await study(page).click()
      await expect(rows(page)).toHaveCount(1, { timeout: 40_000 })
      await button(page, 'Stop').click()
      await expect(page.locator('#study-why')).toHaveText('Stopped. What was found so far is kept.', { timeout: 15_000 })
      await expect(page.getByRole('heading', { name: 'Not finished yet.' })).toBeVisible()
      await expect(page.locator('#study .study-acts button')).toHaveText(['Go on'])
      await expect(rows(page)).toHaveCount(1)
      await button(page, 'Go on').click()
      await expect(button(page, 'Stop')).toBeVisible({ timeout: 15_000 }) // closed while it works
    },
    async ({ page, says: to }) => {
      await expect(page.getByRole('heading', { name: 'Not finished yet.' })).toBeVisible({ timeout: 15_000 })
      await expect(says(page)).toHaveText('1 of 3 moments described')
      await expect(rows(page)).toHaveCount(1)
      for (const n of [2, 3]) writeFileSync(join(to, `go-${n}.txt`), '')
      writeFileSync(join(to, 'how.txt'), 'used-up')
      await button(page, 'Go on').click()
      await expect(page.locator('#study-why')).toHaveText('Your Claude plan is used up for now. Go on when it is back, or use another AI.', { timeout: 15_000 })
      await expect(page.locator('#study .study-acts button')).toHaveText(['Go on', 'Use another AI'])
      await expect(rows(page)).toHaveCount(2)
      writeFileSync(join(to, 'how.txt'), 'ok')
      await button(page, 'Go on').click()
      await expect(button(page, 'Start')).toBeVisible({ timeout: 15_000 })
      expect(runs(to).at(-1).todo).toEqual(['003.json'])
      // Back to the boxes and on again: known, and nothing is asked again.
      const asked = runs(to).length
      await button(page, 'Back').click()
      await study(page).click()
      await expect(button(page, 'Start')).toBeVisible({ timeout: 15_000 })
      expect(runs(to)).toHaveLength(asked)
    },
    async ({ page }) => {
      await expect(button(page, 'Start')).toBeVisible({ timeout: 15_000 })
      await expect(rows(page)).toHaveCount(3)
    },
  )
})

test('by keyboard, and it fits every window the app allows', async () => {
  await withStudy(async ({ page }) => {
    await study(page).click()
    await expect(button(page, 'Start')).toBeVisible({ timeout: 40_000 })
    await page.locator('#study-title').focus()
    for (const name of ['Your AI: Claude. Change', 'Start', 'What happens', 'JSON', 'Copy JSON']) {
      await page.keyboard.press('Tab')
      await expect(button(page, name)).toBeFocused()
    }
    await page.keyboard.press('Tab')
    await expect(page.getByRole('group', { name: 'What was found' })).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(button(page, 'Back')).toBeFocused()
    for (const [width, height] of [[800, 600], [1000, 600], [1199, 700], [1280, 900], [1920, 1080]]) {
      await page.setViewportSize({ width, height })
      expect(await page.locator('#study').evaluate((el) => [el.scrollHeight <= el.clientHeight, el.scrollWidth <= el.clientWidth]), `${width}x${height}`).toEqual([true, true])
      expect(await page.locator('#study .study-found').evaluate((el) => el.clientHeight), `${width}x${height}`).toBeGreaterThan(100)
      await expect(button(page, 'Start')).toBeInViewport({ ratio: 1 })
      await expect(button(page, 'Back')).toBeInViewport({ ratio: 1 })
    }
  })
})
