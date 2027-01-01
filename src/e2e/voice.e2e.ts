import { expect, test, type Page } from '@playwright/test'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join, resolve } from 'node:path'
import { standInVoice } from '../main/stand-in-voice'
import { fakeAgent } from './fake-agent'
import { launch } from './launch'
import { pick } from './menu'

// Who speaks a film (ADR 0030), with stand-ins for the AI and for the service that speaks: no account, no internet, not a sound.
const dialog = (page: Page) => page.getByRole('dialog', { name: /voice speaks|Who speaks/ })
const row = (page: Page) => page.getByRole('group', { name: 'Voice' })

test('a voice is picked once: it speaks this film, one changed line is said again alone, and the next film has it too', async () => {
  test.setTimeout(150_000)
  const root = mkdtempSync(join(tmpdir(), 'kapecut-voice-e2e-'))
  const [dir, next, bin, userData] = ['Film', 'Next', 'bin', 'user'].map((d) => join(root, d))
  for (const d of [dir, next, bin]) mkdirSync(d)
  fakeAgent(bin, resolve('src/main/stand-in-agent.mjs'))
  const voice = await standInVoice()
  const env = { PATH: bin + delimiter + process.env.PATH, STAND_IN: 'film', KAPECUT_VOICE: JSON.stringify({ address: voice.address }) }
  const json = (file: string) => JSON.parse(readFileSync(join(dir, file), 'utf8'))
  try {
    const { app, page } = await launch({ project: dir, userData, waitForExport: false, env })
    try {
      await page.getByRole('button', { name: /^From scratch/ }).click({ timeout: 15_000 })
      await page.getByRole('textbox', { name: 'What is your video about?' }).fill('Slow coffee')
      await expect(row(page)).toContainText('No voice.')
      await row(page).getByRole('button', { name: 'Add a voice' }).click()
      await expect(dialog(page).getByRole('radio', { name: /^No voice/ })).toBeChecked()
      // The key goes in its own window, which no Scene can read.
      await dialog(page).getByRole('button', { name: 'Connect ElevenLabs' }).click()
      await expect.poll(() => app.windows().some((w) => w.url().endsWith('/key.html')), { timeout: 15_000 }).toBe(true)
      const typing = app.windows().find((w) => w.url().endsWith('/key.html'))!
      await expect(typing.getByRole('heading')).toHaveText('Your key for ElevenLabs')
      await expect(typing.getByLabel('Service')).toBeHidden()
      await typing.getByLabel('Key', { exact: true }).fill('wrong')
      await typing.getByRole('button', { name: 'Check and use it' }).click()
      await expect(typing.locator('#connect-ai-status')).toContainText('did not take this key', { timeout: 15_000 })
      await typing.getByLabel('Key', { exact: true }).fill('not-allowed')
      await typing.getByRole('button', { name: 'Check and use it' }).click()
      await expect(typing.locator('#connect-ai-status')).toContainText('not allowed everything KapeCut needs: text to speech', { timeout: 15_000 })
      await expect(typing.getByRole('button', { name: 'Make a key at ElevenLabs' })).toBeVisible()
      await typing.getByLabel('Key', { exact: true }).fill(voice.key)
      await Promise.all([typing.waitForEvent('close'), typing.getByRole('button', { name: 'Check and use it' }).click().catch(() => {})])

      const mine = dialog(page).getByRole('radio', { name: /^My voice Your own voice/ })
      await expect(mine).toBeVisible({ timeout: 15_000 })
      expect(await dialog(page).getByRole('radio').evaluateAll((all) => all.map((r) => r.closest('label')!.querySelector('b')!.textContent))).toEqual(['No voice', 'My recording', 'My voice', 'Sarah - Calm, Clear', 'George - Warm Storyteller', 'Lily - Bright, Friendly'])
      await expect(dialog(page)).toContainText('You have 30,000 left.')
      await expect(dialog(page)).toContainText('or one you have permission for')
      await dialog(page).getByRole('button', { name: 'Hear My voice' }).click()
      await expect(dialog(page).getByRole('button', { name: 'Stop My voice' })).toBeVisible()
      expect(voice.said).toEqual([]) // hearing a voice takes nothing
      await mine.check()
      await dialog(page).getByRole('button', { name: 'Use this' }).click()
      await expect(dialog(page)).toBeHidden()
      await expect(row(page)).toContainText('Voice: My voice')

      for (const file of ['go-on.txt', 'end.txt']) writeFileSync(join(dir, file), '')
      await page.getByRole('button', { name: 'Start', exact: true }).click()
      await expect(page.locator('#run-text')).toHaveText(/^Your film is ready/, { timeout: 60_000 })
      expect(voice.said).toEqual([{ voice: 'mine1', text: 'Slow coffee' }])
      expect(json('project.json')).toMatchObject({ audio: [{ start: 0.3, scene: 'first-pour.html' }], captions: {} })
      // The captions stand in the Scene as Parts, from the first word of the line on.
      const captions = () =>
        page.evaluate(() => ((document.querySelector<HTMLIFrameElement>('iframe.current')?.contentWindow as any)?.PARTS ?? []).filter((p: any) => /^says-/.test(p.id)).map((p: any) => [p.label, Math.round(p.from * 10) / 10]))
      await expect.poll(captions, { timeout: 15_000 }).toEqual([['Slow coffee', 0.3]])

      const was = json('project.json').audio[0].file
      await page.locator('#ask-text').fill('say: Slow coffee, every day')
      await page.locator('#ask-send').click()
      await expect.poll(() => json('project.json').audio[0].file, { timeout: 30_000 }).not.toBe(was)
      expect(voice.said.slice(1)).toEqual([{ voice: 'mine1', text: 'Slow coffee, every day' }])
      await expect(page.locator('#run-stop')).toBeHidden({ timeout: 30_000 })
      await expect.poll(async () => (await captions()).map(([text]: [string]) => text).join(' '), { timeout: 15_000 }).toBe('Slow coffee, every day')

      // Another voice for the film that is there: all of it, as that is what was asked for.
      await pick(page, 'Sound', 'Voice...')
      await dialog(page).getByRole('radio', { name: /^Lily/ }).check({ timeout: 15_000 })
      await dialog(page).getByRole('button', { name: 'Speak the film with it' }).click()
      await expect.poll(() => voice.said.at(-1), { timeout: 30_000 }).toEqual({ voice: 'lily1', text: 'Slow coffee, every day' })
      await expect(page.locator('#run-stop')).toBeHidden({ timeout: 30_000 })
    } finally {
      await app.close()
    }
    for (const file of ['.kapecut/brief.json', '.kapecut/film/voice.json', '.kapecut/plan.json', 'project.json']) expect(readFileSync(join(dir, file), 'utf8')).not.toContain(voice.key)
    expect(readFileSync(join(userData, 'voice-key.json'), 'utf8')).not.toContain(voice.key)

    const again = await launch({ project: next, userData, waitForExport: false, env })
    try {
      await again.page.getByRole('button', { name: /^From scratch/ }).click({ timeout: 15_000 })
      await expect(row(again.page)).toContainText('Voice: Lily - Bright, Friendly')
      await again.page.getByRole('textbox', { name: 'What is your video about?' }).fill('Tea')
      await expect.poll(() => existsSync(join(next, '.kapecut/brief.json')) && JSON.parse(readFileSync(join(next, '.kapecut/brief.json'), 'utf8')).voice?.id).toBe('lily1')
    } finally {
      await again.app.close()
    }
  } finally {
    await voice.close()
    rmSync(root, { recursive: true, force: true, maxRetries: 10 })
  }
})
