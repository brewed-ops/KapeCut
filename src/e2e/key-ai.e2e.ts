import { expect, test } from '@playwright/test'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { says, standInChat, uses } from '../main/stand-in-chat'
import { launch } from './launch'
import { openSettings } from './menu'

// An AI by API key (ADR 0028), with a stand-in service on this computer: no account, no internet, nothing paid.
const KEY = 'stand-in-key-0123456789abcdef'
const SCENE = `<!doctype html><canvas id="c" width="1080" height="1920"></canvas><script>
window.TOTAL = 2
window.seek = (t) => { const x = document.getElementById('c').getContext('2d'); x.fillStyle = '#27443c'; x.fillRect(0, 0, 1080, 1920); x.fillStyle = '#f3e3c8'; x.fillRect(200, 300 + t * 100, 600, 400) }
window.seek(0)
</script>`

test('a key is put in, tried and kept sealed; it makes a film; then it is taken out again', async () => {
  test.setTimeout(120_000)
  const root = mkdtempSync(join(tmpdir(), 'kapecut-key-e2e-'))
  const [dir, userData] = ['Film', 'user'].map((d) => join(root, d))
  mkdirSync(dir)
  let takes = false
  const chat = await standInChat((body) => {
    const text = JSON.stringify(body.messages)
    if (!takes) return { status: 401, body: { error: { message: 'no such key' } } }
    if (text.includes('Which colour')) return { status: 400, body: { error: { message: 'image input is not supported' } } }
    if (text.includes('the word yes')) return says('yes')
    if (body.messages.length > 2 || text.includes('This is look')) return says('Your film is there.')
    return uses([['Write', { file_path: 'scene-1.html', content: SCENE }], ['Write', { file_path: 'project.json', content: JSON.stringify({ size: { w: 1080, h: 1920 }, scenes: ['scene-1.html'] }) }]])
  })
  const { app, page } = await launch({ project: dir, userData, waitForExport: false })
  try {
    await page.getByRole('button', { name: /^From scratch/ }).click({ timeout: 15_000 })
    await page.getByRole('textbox', { name: 'What is your video about?' }).fill('coffee shop opening')
    await page.getByRole('button', { name: 'Start', exact: true }).click()
    const dialog = page.locator('#connect-ai')
    await dialog.getByRole('button', { name: /^Use an API key/ }).click({ timeout: 15_000 })
    await expect(dialog.getByRole('button', { name: 'Make a key at DeepSeek' })).toBeVisible()
    await expect(dialog).toContainText('paid per use')
    const [use, status] = [dialog.getByRole('button', { name: 'Check and use it' }), dialog.locator('#connect-ai-status')]
    await use.click()
    await expect(status).toHaveText('Paste your key first.')
    await expect(dialog.getByLabel('Address')).toBeHidden()
    await dialog.getByLabel('Service').selectOption('Another one')
    await dialog.getByLabel('Address').fill(chat.address)
    await dialog.getByRole('textbox', { name: 'Model' }).fill('small-model')
    await dialog.getByLabel('Key', { exact: true }).fill(KEY)
    await use.click()
    await expect(status).toContainText('did not take this key', { timeout: 15_000 })
    takes = true
    await page.keyboard.press('Enter')
    await expect(dialog.getByRole('heading')).toHaveText('small-model is ready', { timeout: 15_000 })
    await expect(dialog).toContainText('cannot see pictures')
    await dialog.getByRole('button', { name: 'Go on' }).click()

    await expect(page.locator('#run-text')).toHaveText(/^Your film is ready/, { timeout: 60_000 })
    await expect(page.locator('#scene-list > li')).toHaveCount(1)
    expect(existsSync(join(dir, 'scene-1.html'))).toBe(true)
    expect(chat.asked.at(-1)!.headers.authorization).toBe(`Bearer ${KEY}`)
    const kept = JSON.parse(readFileSync(join(userData, 'api-key.json'), 'utf8'))
    expect(kept).toMatchObject({ address: chat.address, sees: false, sealed: expect.any(String) })
    const files = [root].flatMap((r) => readdirSync(r, { recursive: true, withFileTypes: true })).filter((f) => f.isFile()).map((f) => join(f.parentPath, f.name))
    expect(files.filter((f) => readFileSync(f).includes(KEY))).toEqual([])
    expect(await page.evaluate(() => document.documentElement.outerHTML + JSON.stringify({ ...localStorage, ...sessionStorage }) + [...document.querySelectorAll('input')].map((i) => i.value))).not.toContain(KEY)

    await openSettings(page)
    const settings = page.getByRole('dialog', { name: 'Settings' })
    await expect(settings.locator('#your-ai')).toHaveText('small-model, with your key', { timeout: 15_000 })
    await settings.locator('#change-key').click()
    await dialog.getByRole('button', { name: 'Take the key for small-model out' }).click()
    await expect(status).toContainText('The key is out of KapeCut')
    await dialog.getByRole('button', { name: 'Not now' }).click()
    await expect(settings.locator('#your-key')).toContainText('None')
    expect(existsSync(join(userData, 'api-key.json'))).toBe(false)
  } finally {
    await app.close()
    await chat.close()
    rmSync(root, { recursive: true, force: true, maxRetries: 10 })
  }
})
