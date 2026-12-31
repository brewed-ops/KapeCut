import { expect, test, type Page } from '@playwright/test'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join, resolve } from 'node:path'
import { fakeAgent } from './fake-agent'
import { launch } from './launch'

// The model and how hard it thinks are picked where the AI is (ADR 0036). Both programs are the stand-in: no account, nothing real.
const LEVELS = ['low', 'medium', 'high', 'xhigh', 'max']
const MODELS = {
  claude: [['default', 'opus-5-6', 'Default'], ['opus', 'opus-5-6', 'Opus 5.6'], ['sonnet', 'sonnet-5-6', 'Sonnet 5.6'], ['haiku', 'haiku-5-5', 'Haiku 5.5']].map(([value, id, displayName]) => ({ value, resolvedModel: `claude-${id}`, displayName, supportsEffort: true, supportedEffortLevels: LEVELS })),
  codex: ['GPT-6.3-Astra', 'GPT-6.2-Sol'].map((displayName, i) => ({ model: displayName.toLowerCase(), displayName, hidden: false, isDefault: !i, defaultReasoningEffort: 'medium', supportedReasoningEfforts: LEVELS.map((reasoningEffort) => ({ reasoningEffort })) })),
}
const control = (page: Page) => page.getByRole('button', { name: /^Your AI: / })
const list = (page: Page) => page.getByRole('menu', { name: 'Your AI' })

test('the model and the effort are picked beside Start, are read there, and the AI is started with them', async () => {
  const root = mkdtempSync(join(tmpdir(), 'kapecut-model-e2e-'))
  const [dir, bin, userData] = ['Film', 'bin', 'user'].map((name) => join(root, name))
  for (const d of [dir, bin]) mkdirSync(d)
  writeFileSync(join(dir, 'stand-in.txt'), 'film')
  for (const name of ['claude', 'codex']) fakeAgent(bin, resolve('src/main/stand-in-agent.mjs'), name)
  const { app, page } = await launch({ project: dir, userData, waitForExport: false, env: { PATH: bin + delimiter + process.env.PATH, STAND_IN_MODELS: JSON.stringify(MODELS) } })
  try {
    await page.getByRole('button', { name: /^From scratch/ }).click({ timeout: 15_000 })
    await control(page).click()
    // Each AI by its whole name, in this place too: the sign before it was gone here and took the name's room with it.
    for (const name of ['ChatGPT', 'Claude']) expect(await list(page).getByRole('menuitemradio', { name }).locator('b').evaluate((el) => el.clientWidth >= el.scrollWidth && el.clientWidth > 40), name).toBe(true)
    await list(page).getByRole('menuitemradio', { name: 'Claude' }).click()
    await expect(control(page)).toHaveAccessibleName('Your AI: Claude, Opus 5.6, Medium. Change', { timeout: 15_000 })

    await control(page).click()
    await list(page).getByRole('menuitem', { name: 'Model Opus 5.6' }).click()
    await expect(list(page).getByRole('menuitemradio')).toHaveText(['AutomaticOpus 5.6', 'Opus 5.6', 'Sonnet 5.6', 'Haiku 5.5'])
    await list(page).getByRole('menuitemradio', { name: 'Sonnet 5.6' }).click()
    // By keyboard: back at the row it came from, and on to the effort
    await expect(list(page).getByRole('menuitem', { name: 'Model Sonnet 5.6' })).toBeFocused()
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')
    await expect(list(page).getByRole('menuitemradio')).toHaveText([/^Automatic/, 'Low', 'Medium', 'High', 'Extra high', 'Max'])
    // Nothing in the list is cut off
    expect(await list(page).locator('b, em').evaluateAll((all) => all.filter((el) => el.scrollWidth > el.clientWidth && el.clientWidth).map((el) => el.textContent))).toEqual([])
    if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, 'effort.png') })
    await list(page).getByRole('menuitemradio', { name: 'Extra high' }).click()
    await page.keyboard.press('Escape')
    await expect(control(page)).toHaveAccessibleName('Your AI: Claude, Sonnet 5.6, Extra high. Change')

    // Another AI has models of its own, and the first keeps its pick
    await control(page).click()
    await list(page).getByRole('menuitemradio', { name: 'ChatGPT' }).click()
    await expect(control(page)).toHaveAccessibleName('Your AI: ChatGPT, GPT-6.3-Astra, Medium. Change', { timeout: 15_000 })
    await control(page).click()
    await list(page).getByRole('menuitem', { name: 'Model GPT-6.3-Astra' }).click()
    await expect(list(page).getByRole('menuitemradio')).toHaveText(['AutomaticGPT-6.3-Astra', 'GPT-6.3-Astra', 'GPT-6.2-Sol']) // from two pages
    await page.keyboard.press('Escape')
    await control(page).click()
    await list(page).getByRole('menuitemradio', { name: 'Claude' }).click()
    await expect(control(page)).toHaveAccessibleName('Your AI: Claude, Sonnet 5.6, Extra high. Change', { timeout: 15_000 })
    for (const [width, height] of [[1280, 900], [1000, 600], [800, 600]]) {
      await page.setViewportSize({ width, height })
      await expect(control(page)).toBeInViewport({ ratio: 1 })
      await expect(page.locator('#scratch-start')).toBeInViewport({ ratio: 1 })
      expect(await page.locator('#follow').evaluate((el) => el.scrollWidth <= el.clientWidth), `${width}`).toBe(true)
      if (process.env.SHOTS) await control(page).click(), await page.screenshot({ path: join(process.env.SHOTS, `list-${width}.png`) }), await list(page).getByRole('menuitem', { name: /^Model/ }).click(), await page.screenshot({ path: join(process.env.SHOTS, `models-${width}.png`) }), await page.keyboard.press('Escape')
    }
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.getByRole('textbox', { name: 'What is your video about?' }).fill('coffee shop opening')
    await page.getByRole('button', { name: 'Start', exact: true }).click()
    await expect(page.locator('#run-text')).toHaveText('Claude is making your film.', { timeout: 15_000 })
    await expect.poll(() => existsSync(join(dir, 'got.json')), { timeout: 15_000 }).toBe(true)
    const args: string[] = JSON.parse(readFileSync(join(dir, 'got.json'), 'utf8')).args
    expect(args.slice(args.indexOf('--model'), args.indexOf('--model') + 2)).toEqual(['--model', 'claude-sonnet-5-6'])

    // In the editor too, at each size
    writeFileSync(join(dir, 'go-on.txt'), '')
    await expect(page.locator('#scene-list > li')).toHaveCount(1, { timeout: 15_000 })
    for (const [width, height] of [[1280, 900], [1000, 600], [800, 600]]) {
      await page.setViewportSize({ width, height })
      await expect(control(page)).toHaveAccessibleName('Your AI: Claude, Sonnet 5.6, Extra high. Change')
      await expect(page.getByRole('button', { name: 'Ask', exact: true })).toBeInViewport({ ratio: 1 })
      expect(await page.locator('#ask-row').evaluate((el) => el.scrollWidth <= el.clientWidth + 1), `ask ${width}`).toBe(true)
      if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, `editor-${width}.png`) })
    }
  } finally {
    await app.close()
    rmSync(root, { recursive: true, force: true, maxRetries: 10 })
  }
})
