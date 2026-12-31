import { expect, test } from '@playwright/test'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join, resolve } from 'node:path'
import { fakeAgent } from './fake-agent'
import { answerSave, launch, settingsIn } from './launch'
import { crewTab, openSettings } from './menu'

// One AI is used up and the next one of the user's list finishes the film (ADR 0042). All three are stand-ins, signed in: no account, nothing real.
test('the list is made by keyboard; Claude is used up, ChatGPT finishes the film, and it is said who and when', async () => {
  test.setTimeout(150_000)
  const root = mkdtempSync(join(tmpdir(), 'kapecut-next-e2e-'))
  const [dir, bin, userData] = ['Film', 'bin', 'user'].map((name) => join(root, name))
  for (const d of [dir, bin]) mkdirSync(d)
  for (const name of ['claude', 'codex']) fakeAgent(bin, resolve('src/main/stand-in-agent.mjs'), name)
  fakeAgent(bin, resolve('src/main/stand-in-agy.mjs'), 'agy')
  writeFileSync(join(dir, 'stand-in-claude.txt'), 'used-up')
  writeFileSync(join(dir, 'stand-in-codex.txt'), 'film')
  const out = join(root, 'film.mp4')
  const { app, page } = await launch({ project: dir, userData, waitForExport: false, onLaunch: answerSave(out), env: { PATH: bin + delimiter + process.env.PATH } })
  try {
    await page.getByRole('button', { name: /^From scratch/ }).click({ timeout: 15_000 })
    const ai = page.getByRole('button', { name: /^Your AI: / })
    await ai.click()
    await page.getByRole('menuitemradio', { name: 'Claude' }).click()
    await expect(ai).toHaveAccessibleName('Your AI: Claude. Change')
    expect(await page.evaluate(() => (window as any).kapecutConnect({ add: 'claude' }))).toBe('claude')
    await expect(ai).toHaveAccessibleName('Your AI: Claude, Account 1. Change', { timeout: 15_000 })

    await openSettings(page)
    const block = page.locator('#next-ai')
    const on = block.getByRole('switch', { name: 'The next AI goes on' })
    await expect(on).toHaveAttribute('aria-checked', 'false')
    await expect(block.locator('ol')).toBeHidden()
    await on.focus()
    await page.keyboard.press('Space')
    await expect(on).toHaveAttribute('aria-checked', 'true')
    const press = async (name: RegExp) => {
      await block.getByRole('button', { name }).focus()
      await page.keyboard.press('Enter')
    }
    const listed = block.locator('ol .row span')
    await press(/^Add Google Antigravity/)
    await expect(listed).toHaveText([/^1\. Google Antigravity/])
    await press(/^Add ChatGPT/)
    await press(/^Add Claude/)
    await expect(listed).toHaveText([/^1\. Google Antigravity/, /^2\. ChatGPT/, /^3\. Claude, Account 1/])
    await press(/^Up ChatGPT/)
    await expect(listed).toHaveText([/^1\. ChatGPT/, /^2\. Google Antigravity/, /^3\. Claude/])
    await press(/^Remove Google Antigravity/)
    await expect(listed).toHaveText([/^1\. ChatGPT/, /^2\. Claude/])
    await expect(block.locator('.row', { hasText: 'Claude, Account 2' })).toContainText('it takes one account of each maker')
    await expect(block.locator('.row', { hasText: 'Claude, Account 2' }).getByRole('button')).toHaveCount(0)
    expect(settingsIn(userData).next).toEqual({ on: true, order: ['codex', 'claude'] })
    await page.keyboard.press('Escape')

    await page.getByRole('textbox', { name: 'What is your video about?' }).fill('coffee shop opening')
    await page.getByRole('button', { name: 'Start', exact: true }).click()
    const status = page.locator('#run-text')
    await expect(status).toContainText('ChatGPT is making your film.', { timeout: 30_000 })
    const took = page.getByText(/^Claude is used up, so ChatGPT went on at \d\d:\d\d\.$/)
    await expect(took.first()).toBeVisible()
    for (const file of ['go-on.txt', 'end.txt']) writeFileSync(join(dir, file), '')
    await expect(status).toHaveText(/^Your film is ready/, { timeout: 40_000 })
    expect(readFileSync(join(dir, 'started.txt'), 'utf8').split('\n').slice(0, 2)).toEqual(['claude', 'codex'])
    await expect(ai).toHaveAccessibleName('Your AI: Claude, Account 1. Change') // the pick is the user's, still
    await crewTab(page, 'Log')
    await expect(page.locator('main')).toContainText('Claude is used up, so ChatGPT went on')

    await page.locator('#export').click()
    await expect(page.locator('#export-status')).toHaveText(/^Exported /, { timeout: 60_000 })
    expect(statSync(out).size).toBeGreaterThan(1000)
  } finally {
    await app.close()
    rmSync(root, { recursive: true, force: true, maxRetries: 10 })
  }
})
