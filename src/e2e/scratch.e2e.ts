import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join, resolve } from 'node:path'
import { fakeAgent } from './fake-agent'
import { launch } from './launch'

// From scratch (#119): a few words, then Start, which runs the user's own AI. Here that is the stand-in: no account, nothing real.
const STAND_IN = resolve('src/main/stand-in-agent.mjs')
type On = { page: Page; dir: string; app: ElectronApplication; bin: string }
/** The runs one after the other on one Project, KapeCut quit and opened again between them. The first starts on the From scratch screen. */
async function withScratch(play: string, ...runs: ((on: On) => Promise<unknown>)[]) {
  const root = mkdtempSync(join(tmpdir(), 'kapecut-scratch-e2e-'))
  const [dir, bin, userData] = ['Film', 'bin', 'user'].map((name) => join(root, name))
  for (const d of [dir, bin]) mkdirSync(d)
  fakeAgent(bin, STAND_IN)
  try {
    for (const [i, run] of runs.entries()) {
      const { app, page } = await launch({ project: dir, userData, waitForExport: false, env: { PATH: bin + delimiter + process.env.PATH, STAND_IN: play, KAPECUT_TEMPLATES: 'src/e2e/fixtures/templates' } })
      try {
        await app.evaluate(({ shell }, bin) => {
          const { renameSync } = process.getBuiltinModule('node:fs')
          const { basename, join } = process.getBuiltinModule('node:path')
          shell.trashItem = async (path) => renameSync(path, join(bin, basename(path)))
        }, bin)
        if (!i) await page.getByRole('button', { name: /^From scratch/ }).click({ timeout: 15_000 })
        await run({ page, dir, app, bin })
      } finally {
        await app.close()
      }
    }
  } finally {
    rmSync(root, { recursive: true, force: true, maxRetries: 10 })
  }
}
const words = (page: Page) => page.getByRole('textbox', { name: 'What is your video about?' })
const start = (page: Page) => page.getByRole('button', { name: 'Start', exact: true })
const tap = (page: Page, name: string) => page.getByRole('group', { name: 'Not sure what to write? Tap one.' }).getByRole('button', { name })
const look = (page: Page) => page.getByRole('group', { name: 'Look' })
const footage = (page: Page) => page.getByRole('group', { name: 'Your files', exact: true })
const status = (page: Page) => page.locator('#run-text')
const brief = (dir: string) => JSON.parse(readFileSync(join(dir, '.kapecut', 'brief.json'), 'utf8'))
const got = (dir: string) => (existsSync(join(dir, 'got.json')) ? JSON.parse(readFileSync(join(dir, 'got.json'), 'utf8')) : null)

test('taps and typing by keyboard: words are only ever added, one Undo takes a tap out, all is kept on every letter', async () => {
  await withScratch(
    'film',
    async ({ page, dir }) => {
      await expect(words(page)).toBeFocused() // write at once
      await expect(words(page)).toHaveAttribute('placeholder', /look things up on the web/) // where the user writes
      await expect(start(page)).toBeDisabled()
      await expect(page.locator('#follow-why')).toHaveText('Write a few words first.')
      expect(existsSync(join(dir, '.kapecut'))).toBe(false) // nothing said, nothing kept
      await page.keyboard.press('Tab')
      await expect(tap(page, 'Sell something')).toBeFocused()
      await page.keyboard.press('Enter')
      await expect(words(page)).toBeFocused()
      await page.keyboard.type('bread')
      await expect(words(page)).toHaveValue('I want to sell bread')
      await expect(start(page)).toBeEnabled()
      await tap(page, 'Funny').click()
      await expect(words(page)).toHaveValue('I want to sell bread\nMake it funny.')
      await page.keyboard.press('ControlOrMeta+z')
      await expect(words(page)).toHaveValue('I want to sell bread')
      await tap(page, 'Use my website').click()
      await expect(words(page)).toHaveValue('I want to sell bread\nUse my website: ')
      await page.keyboard.press('ControlOrMeta+z')
      await tap(page, '15 seconds long').click()
      await expect.poll(() => brief(dir)).toEqual({ version: 1, way: 'scratch', notes: 'I want to sell bread\nMake it 15 seconds long.', follow: null })

      // Tab goes as the eye does, to the end and Start.
      for (let i = 0; i < 7; i++) await page.keyboard.press('Tab')
      await expect(tap(page, 'Funny')).toBeFocused()
      for (const next of [page.getByRole('button', { name: 'Add a voice' }), page.getByRole('button', { name: 'No sound' }), page.getByRole('button', { name: 'Add a skill' }).first(), look(page).getByRole('button'), footage(page).getByRole('button', { name: 'Add your files' }), page.getByRole('button', { name: 'Back' }), page.getByRole('button', { name: /^Your AI: / }), start(page)]) {
        await page.keyboard.press('Tab')
        await expect(next).toBeFocused()
      }

      // The other way in and back: the same words.
      await page.getByRole('button', { name: 'Back' }).click()
      await page.getByRole('button', { name: /^Follow a video/ }).click()
      await expect(page.getByLabel('Notes for your AI')).toHaveValue(/^I want to sell bread/)
      await page.getByRole('button', { name: 'Back' }).click()
      await page.getByRole('button', { name: /^From scratch/ }).click()
      await expect(words(page)).toHaveValue('I want to sell bread\nMake it 15 seconds long.')
      await words(page).press('ControlOrMeta+a')
      await words(page).press('ArrowRight')
      await words(page).pressSequentially(' Now')
    },
    async ({ page }) => {
      await expect(words(page)).toHaveValue('I want to sell bread\nMake it 15 seconds long. Now', { timeout: 15_000 })
      await expect(start(page)).toBeEnabled()
    },
  )
})

test('a look is picked on the wall and taken out again; the footage is optional and Start waits for a clip on its way in', async () => {
  await withScratch('hang', async ({ page, dir, app, bin }) => {
    const clip = join(bin, 'talk.mp4')
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=blue:s=90x160:r=30:d=2', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', clip], { timeout: 30_000 })
    await words(page).fill('coffee shop opening')
    await expect(look(page)).toContainText('Your AI picks the look.')
    await look(page).getByRole('button', { name: 'Pick a look yourself' }).click()
    await page.keyboard.press('Escape')
    await expect(look(page).getByRole('button', { name: 'Pick a look yourself' })).toBeFocused()
    await page.keyboard.press('Enter')
    await page.getByRole('button', { name: 'Use this look' }).click()
    await expect(look(page)).toContainText('Look: Stand-in')
    await expect(look(page).locator('img')).toBeVisible()
    await expect(words(page)).toHaveValue('coffee shop opening')
    await look(page).getByRole('button', { name: 'Let your AI pick' }).click()
    await expect(look(page)).toContainText('Your AI picks the look.')
    expect([existsSync(join(dir, 'style')), readdirSync(bin).includes('style-old')]).toEqual([false, true])

    // Held at the moment the app looks at the copy.
    await app.evaluate(({ BrowserWindow, dialog }, clip) => {
      dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [clip] })) as typeof dialog.showOpenDialog
      const page = BrowserWindow.getAllWindows()[0].webContents
      const send = page.send.bind(page)
      const held: unknown[][] = []
      page.send = (channel: string, ...args: unknown[]) => void (channel === 'footage:check' ? held.push([channel, ...args]) : send(channel, ...args))
      Object.assign(globalThis, { letGo: () => ((page.send = send), held.forEach((a) => send(...(a as [string])))) })
    }, clip)
    await expect(footage(page)).toContainText('Only if you have some.')
    await footage(page).getByRole('button', { name: 'Add your files' }).click()
    await expect(page.locator('#follow-why')).toHaveText('Your files are still coming in. You can press Start.')
    await start(page).click()
    await expect(page.locator('#follow-why')).toHaveText('Your film starts when your files are in.')
    expect(got(dir)).toBeNull()
    await app.evaluate(() => (globalThis as unknown as { letGo: () => void }).letGo())
    await expect(page.locator('#follow')).toBeHidden({ timeout: 15_000 })
    await expect.poll(() => got(dir)).not.toBeNull()
    expect(existsSync(join(dir, 'footage', 'talk.mp4'))).toBe(true)
  })
})

test('Start: the AI gets files and no word of the user, is seen at work, stopped, goes on, and the film opens and is ready', async () => {
  await withScratch('film', async ({ page, dir }) => {
    await words(page).fill('coffee shop opening $(rm)')
    await start(page).click()
    await expect(page.getByRole('heading', { name: 'Making your film.' })).toBeFocused({ timeout: 15_000 })
    await expect(status(page)).toHaveText('Claude is making your film.')
    await expect(page.locator('#run-did')).toHaveText(/^Reading what you wrote/)
    await expect(page.locator('#connect-bar')).toBeHidden()
    await expect(page.locator('#export')).toBeHidden()
    await expect(page.locator('#agent-status-text')).toHaveText('AI active')
    const { text, args } = got(dir)
    expect(text).toContain('follow "KapeCut started you"')
    expect(text + args.join(' ')).not.toContain('coffee')
    expect(brief(dir)).toMatchObject({ way: 'scratch', notes: 'coffee shop opening $(rm)' })

    // The page made anew hears the run again.
    await page.reload()
    await expect(status(page)).toHaveText('Claude is making your film.', { timeout: 15_000 })
    await expect(page.locator('#follow')).toBeHidden()

    await page.getByRole('button', { name: 'Stop' }).click()
    await expect(status(page)).toHaveText('Claude was stopped. What it finished is kept.', { timeout: 15_000 })
    await expect(page.locator('#run-stop')).toBeHidden()
    await expect(page.locator('#agent-status-text')).not.toHaveText('AI active')
    await expect(page.locator('#agent-status')).not.toHaveAttribute('data-working')
    // Back to the words, which are all there, and Go on from the editor does the same.
    await page.getByRole('button', { name: 'Change where you post it and the size' }).click()
    await page.getByRole('button', { name: /^From scratch/ }).click()
    await expect(words(page)).toHaveValue('coffee shop opening $(rm)')
    rmSync(join(dir, 'got.json'))
    await start(page).click()
    await expect.poll(() => got(dir), { timeout: 15_000 }).not.toBeNull()

    writeFileSync(join(dir, 'go-on.txt'), '')
    await expect(page.locator('#scene-list > li')).toHaveCount(1, { timeout: 15_000 })
    await expect(page.locator('#crew-list').getByText('Wrote clip 1')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Stop' })).toBeVisible()
    writeFileSync(join(dir, 'end.txt'), '')
    await expect(status(page)).toHaveText('Your film is ready. Watch it once before you post it.', { timeout: 30_000 }) // two checks of the film before it
    await expect(page.locator('#export')).toBeEnabled({ timeout: 15_000 })
    await page.getByRole('button', { name: 'Close this message' }).click()
    await expect(page.locator('#run-bar')).toBeHidden()
    await page.reload()
    await expect(page.locator('#export')).toBeEnabled({ timeout: 15_000 })
    await expect(page.locator('#run-bar')).toBeHidden()
  })
})

test('a run that crashes says so in one sentence with one button; Not now at the sign-in keeps the screen as it is', async () => {
  await withScratch('crash', async ({ page, bin }) => {
    const program = join(bin, process.platform === 'win32' ? 'claude.cmd' : 'claude')
    renameSync(program, `${program}.away`) // the signed-out one of the tests is found then
    await words(page).fill('my cat')
    await start(page).click()
    const connect = page.locator('#connect-ai')
    await expect(connect).toBeVisible({ timeout: 15_000 })
    await connect.getByRole('button', { name: 'Not now' }).click()
    await expect(start(page)).toBeEnabled()
    await expect(words(page)).toHaveValue('my cat')
    renameSync(`${program}.away`, program)
    await start(page).click()
    await expect(status(page)).toHaveText('Claude stopped before it was done. Press Go on to go on where it was.', { timeout: 15_000 })
    await expect(page.locator('#run-next').getByRole('button')).toHaveText(['Go on'])
    await expect(page.getByRole('heading', { name: 'No film yet.' })).toBeVisible()
  })
})

test('it fits every window the app allows', async () => {
  await withScratch('film', async ({ page }) => {
    await words(page).fill('coffee shop opening')
    for (const [width, height] of [[1000, 600], [1199, 700], [1280, 900], [1920, 1080]]) {
      await page.setViewportSize({ width, height })
      expect(await page.locator('#follow').evaluate((el) => [el.scrollHeight <= el.clientHeight, el.scrollWidth <= el.clientWidth]), `${width}x${height}`).toEqual([true, true])
      expect(await words(page).evaluate((el) => el.clientHeight), `${width}x${height}`).toBeGreaterThan(90)
      await expect(start(page)).toBeInViewport({ ratio: 1 })
    }
  })
})
