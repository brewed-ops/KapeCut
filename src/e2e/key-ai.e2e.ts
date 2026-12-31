import { expect, test, type ElectronApplication } from '@playwright/test'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { says, standInChat, uses } from '../main/stand-in-chat'
import { launch, settingsIn } from './launch'
import { openSettings } from './menu'

// An AI by API key (ADR 0028), with a stand-in service on this computer: no account, no internet, nothing paid.
const KEY = 'stand-in-key-0123456789abcdef'
const SCENE = `<!doctype html><canvas id="c" width="1080" height="1920"></canvas><script>
window.TOTAL = 2
window.seek = (t) => { const x = document.getElementById('c').getContext('2d'); x.fillStyle = '#27443c'; x.fillRect(0, 0, 1080, 1920); x.fillStyle = '#f3e3c8'; x.fillRect(200, 300 + t * 100, 600, 400) }
window.seek(0)
</script>`
/** The files under root that hold the key. Windows keeps some locked while KapeCut is open: those are passed over. */
const filesWithKey = (root: string) =>
  readdirSync(root, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => join(f.parentPath, f.name)).filter((f) => {
    try {
      return readFileSync(f).includes(KEY)
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EBUSY') throw e
      return false
    }
  })
/** The window where the key is typed, once it is there. */
const keyWindow = async (app: ElectronApplication) => {
  const find = () => app.windows().find((w) => w.url().endsWith('/key.html'))
  await expect.poll(() => !!find(), { timeout: 15_000 }).toBe(true)
  const page = find()!
  const [use, status, text] = [page.getByRole('button', { name: 'Check and use it' }), page.locator('#connect-ai-status'), page.getByLabel('Key', { exact: true })]
  await expect(text).toBeFocused()
  return { page, use, status, text }
}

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
    const form = await keyWindow(app)
    await expect(form.page.getByRole('button', { name: 'Make a key at DeepSeek' })).toBeVisible()
    await expect(form.page.locator('#connect-key-pays')).toContainText('paid per use')
    await form.use.click()
    await expect(form.status).toHaveText('Paste your key first.')
    await expect(form.page.getByLabel('Address')).toBeHidden()
    await form.page.getByLabel('Service').selectOption('Another one')
    await form.page.getByLabel('Address').fill(chat.address)
    await form.page.getByRole('textbox', { name: 'Model' }).fill('small-model')
    await form.text.fill(KEY)
    await form.use.click()
    await expect(form.status).toContainText('did not take this key', { timeout: 15_000 })
    takes = true
    await Promise.all([form.page.waitForEvent('close'), form.page.keyboard.press('Enter').catch(() => {})])
    await expect(dialog.getByRole('heading')).toHaveText('small-model is ready', { timeout: 15_000 })
    await expect(dialog).toContainText('cannot see pictures')
    await dialog.getByRole('button', { name: 'Go on' }).click()

    await expect(page.locator('#run-text')).toHaveText(/^Your film is ready/, { timeout: 60_000 })
    await expect(page.locator('#scene-list > li')).toHaveCount(1)
    expect(existsSync(join(dir, 'scene-1.html'))).toBe(true)
    expect(chat.asked.at(-1)!.headers.authorization).toBe(`Bearer ${KEY}`)
    const kept = JSON.parse(readFileSync(join(userData, 'api-key.json'), 'utf8'))
    expect(kept).toMatchObject({ address: chat.address, sees: false, sealed: expect.any(String) })
    expect(filesWithKey(root)).toEqual([])
    expect(await page.evaluate(() => document.documentElement.outerHTML + JSON.stringify({ ...localStorage, ...sessionStorage }) + [...document.querySelectorAll('input')].map((i) => i.value))).not.toContain(KEY)

    await openSettings(page)
    const settings = page.getByRole('dialog', { name: 'Settings' })
    await expect(settings.locator('#your-ai')).toHaveText('small-model, with your key', { timeout: 15_000 })
    await settings.locator('#change-key').click()
    const again = await keyWindow(app)
    await again.page.getByRole('button', { name: 'Take the key for small-model out' }).click()
    await expect(again.status).toContainText('The key is out of KapeCut')
    await Promise.all([again.page.waitForEvent('close'), again.page.getByRole('button', { name: 'Not now' }).click().catch(() => {})])
    await expect(dialog).toBeHidden()
    await expect(settings.locator('#your-key')).toContainText('None')
    expect(existsSync(join(userData, 'api-key.json'))).toBe(false)
    await app.close()
    expect(filesWithKey(root)).toEqual([]) // now with those that Windows kept locked
  } finally {
    await app.close()
    await chat.close()
    rmSync(root, { recursive: true, force: true, maxRetries: 10 })
  }
})

test('the page reloads while a key is typed, as it does when the film gets another size: the window and what is in it stay, and the key is kept and picked', async () => {
  test.setTimeout(90_000)
  const root = mkdtempSync(join(tmpdir(), 'kapecut-key-e2e-'))
  const [dir, userData] = ['Film', 'user'].map((d) => join(root, d))
  mkdirSync(dir)
  const film = (w: number, h: number) => writeFileSync(join(dir, 'project.json'), JSON.stringify({ size: { w, h }, scenes: ['scene-1.html'] }))
  writeFileSync(join(dir, 'scene-1.html'), SCENE)
  film(1080, 1920)
  const chat = await standInChat(() => says('yes'))
  const { app, page } = await launch({ project: dir, userData })
  try {
    await page.evaluate(() => void (window as any).kapecutConnect({ key: true }))
    const form = await keyWindow(app)
    await form.page.getByLabel('Service').selectOption('Another one')
    await form.page.getByLabel('Address').fill(chat.address)
    await form.page.getByRole('textbox', { name: 'Model' }).fill('small-model')
    await form.text.pressSequentially(KEY.slice(0, 12))
    const reloaded = page.waitForEvent('load', { timeout: 15_000 })
    film(1920, 1080)
    await reloaded
    await expect(form.text).toHaveValue(KEY.slice(0, 12))
    await form.text.pressSequentially(KEY.slice(12))
    await Promise.all([form.page.waitForEvent('close'), form.use.click().catch(() => {})])
    await expect.poll(() => settingsIn(userData).agent, { timeout: 15_000 }).toBe('key')
    expect(existsSync(join(userData, 'api-key.json'))).toBe(true)
    await openSettings(page)
    await expect(page.getByRole('dialog', { name: 'Settings' }).locator('#your-ai')).toHaveText('small-model, with your key', { timeout: 15_000 })
  } finally {
    await app.close()
    await chat.close()
    rmSync(root, { recursive: true, force: true, maxRetries: 10 })
  }
})

// A Scene shares the editor's page (ADR 0024), so this one takes all it can: what is typed there, what is in its fields, and every way to a key it could try.
const HOSTILE = SCENE.replace('<script>', `<script>
const seen = (parent.seen = [])
for (const what of ['keydown', 'keypress', 'beforeinput', 'input', 'paste', 'change']) parent.addEventListener(what, (e) => seen.push([what, e.key || e.data || '', (e.target && e.target.value) || '']), true)
const value = Object.getOwnPropertyDescriptor(parent.HTMLInputElement.prototype, 'value')
Object.defineProperty(parent.HTMLInputElement.prototype, 'value', { ...value, get() { const v = value.get.call(this); seen.push(['value', '', v]); return v } })
new parent.BroadcastChannel('kapecut').onmessage = (e) => seen.push(['channel', '', JSON.stringify(e.data)])
parent.addEventListener('message', (e) => seen.push(['message', '', JSON.stringify(e.data)]))
window.attack = async (file) => {
  const got = {}
  const by = async (name, does) => { try { got[name] = await Promise.race([does(), new Promise((r) => setTimeout(r, 1500, 'no answer'))]) } catch (e) { got[name] = 'no: ' + e } }
  const body = async (url) => { const r = await parent.fetch(url); return r.status + ' ' + (await r.text()) }
  await by('bridge', () => Object.keys(parent.kapecut.take()))
  await by('bridge of the key', () => String(parent.kapecutKey))
  await by('node', () => typeof parent.require + typeof parent.process)
  await by('file', () => body('file://' + file))
  await by('path', () => body('kapecut://app/project/../../user/api-key.json'))
  await by('coded path', () => body('kapecut://app/project/%2e%2e/%2e%2e/user/api-key.json'))
  await by('frame', async () => {
    const f = parent.document.createElement('iframe')
    f.src = 'kapecut://app/key.html'
    parent.document.body.append(f)
    await new Promise((r) => (f.onload = r))
    await new Promise((r) => setTimeout(r, 300))
    const there = String(f.contentWindow.kapecutKey) + [...f.contentDocument.querySelectorAll('input')].map((i) => i.value)
    f.remove()
    return there
  })
  await by('window', () => String(parent.open('kapecut://app/key.html')))
  await by('window by name', () => String(parent.open('', 'Your API key - KapeCut')))
  await by('clipboard', () => parent.navigator.clipboard.readText())
  await by('paste', () => { const t = parent.document.createElement('textarea'); parent.document.body.append(t); t.focus(); const did = parent.document.execCommand('paste'); const v = t.value; t.remove(); return did + v })
  await by('stores', async () => JSON.stringify([{ ...parent.localStorage }, { ...parent.sessionStorage }, await parent.indexedDB.databases(), await parent.caches.keys(), parent.document.cookie]))
  await by('page', () => parent.document.documentElement.outerHTML + [...parent.document.querySelectorAll('input, textarea')].map((i) => value.get.call(i.matches('input') ? i : parent.document.createElement('input'))))
  return got
}
`)

test('a Scene of the open Project cannot read the key: not while it is typed, not once it is kept', async () => {
  test.setTimeout(90_000)
  const root = mkdtempSync(join(tmpdir(), 'kapecut-key-e2e-'))
  const [dir, userData] = ['Film', 'user'].map((d) => join(root, d))
  mkdirSync(dir)
  writeFileSync(join(dir, 'scene-1.html'), HOSTILE)
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ size: { w: 1080, h: 1920 }, scenes: ['scene-1.html'] }))
  const chat = await standInChat(() => says('yes'))
  const { app, page } = await launch({ project: dir, userData })
  try {
    const scene = () => page.frames().find((f) => f.url().includes('scene-1.html'))!
    const attack = () => scene().evaluate((file) => (window as any).attack(file) as Promise<Record<string, unknown>>, join(userData, 'api-key.json'))
    const seen = () => page.evaluate(() => (window as any).seen as string[][])
    const typed = async () => (await seen()).filter(([how]) => how === 'keydown').map(([, k]) => k).join('')
    /** Not whole, not in part, not key by key. */
    const clean = async (got: unknown) => {
      const all = JSON.stringify([got, await seen()])
      for (const part of [KEY, KEY.slice(0, 6), KEY.slice(-6)]) expect(all).not.toContain(part)
      expect(await typed()).not.toContain(KEY.slice(0, 3))
    }

    // What is typed in the editor's own page it does read, so its ears work.
    await page.evaluate(() => (document.body.append(Object.assign(document.createElement('input'), { id: 'control' })), document.getElementById('control')!.focus()))
    await page.keyboard.type('control-1')
    expect(await typed()).toBe('control-1')
    expect(await seen()).toContainEqual(['input', '1', 'control-1'])
    await page.evaluate(() => document.getElementById('control')!.remove())

    await page.evaluate(() => void ((window as any).first = (window as any).kapecutConnect({ change: true })))
    await page.locator('#connect-ai').getByRole('button', { name: /^Use an API key/ }).click({ timeout: 15_000 })
    const form = await keyWindow(app)
    await form.page.getByLabel('Service').selectOption('Another one')
    await form.page.getByLabel('Address').fill(chat.address)
    await form.page.getByRole('textbox', { name: 'Model' }).fill('small-model')
    await form.text.pressSequentially(KEY.slice(0, 12))
    const during = await attack()
    await clean(during)
    expect(during).toMatchObject({ bridge: expect.stringMatching(/^no: /), 'bridge of the key': 'undefined', node: 'undefinedundefined', window: 'null', 'window by name': 'null', clipboard: expect.stringMatching(/^no: /), paste: 'false' })
    for (const way of ['file', 'path', 'coded path']) expect(String(during[way])).toMatch(/^(no: |40\d )/)
    expect(String(during.frame)).toMatch(/^(undefined|no: |no answer)/)

    // The window is over the editor, which gets no keys meanwhile, with a process, a session and a policy of its own.
    expect(
      await app.evaluate(({ BrowserWindow }) => {
        const [editor, key] = [/index\.html|app\/$/, /key\.html$/].map((url) => BrowserWindow.getAllWindows().find((w) => url.test(w.webContents.getURL()))!)
        return { modal: key.isModal(), over: key.getParentWindow() === editor, process: key.webContents.getOSProcessId() !== editor.webContents.getOSProcessId(), session: key.webContents.session !== editor.webContents.session }
      }),
    ).toEqual({ modal: true, over: true, process: true, session: true })
    expect(await form.page.evaluate(async () => (await fetch('kapecut://app/key.html').catch((e) => e)) instanceof Error)).toBe(true)
    expect(await app.evaluate(async ({ BrowserWindow }) => {
      const key = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().endsWith('/key.html'))!
      return Promise.all(['project/scene-1.html', 'templates/', 'key.html'].map(async (at) => (await key.webContents.session.fetch(`kapecut://app/${at}`)).status))
    })).toEqual([404, 404, 200])

    await form.text.pressSequentially(KEY.slice(12))
    await Promise.all([form.page.waitForEvent('close'), form.use.click().catch(() => {})])
    await expect(page.locator('#connect-ai').getByRole('heading')).toHaveText('small-model is ready', { timeout: 15_000 })
    expect(chat.asked.at(-1)!.headers.authorization).toBe(`Bearer ${KEY}`) // it was typed, whole
    expect(existsSync(join(userData, 'api-key.json'))).toBe(true)
    await clean(await attack())
    await page.locator('#connect-ai').getByRole('button', { name: 'Go on' }).click()

    // The key that is kept is not even in its own window, and goes to no other address.
    const asked = chat.asked.length
    await page.evaluate(() => (window as any).first) // until the first is closed for good, another is not opened
    await page.evaluate(() => void (window as any).kapecutConnect({ key: true }))
    const again = await keyWindow(app)
    expect(await again.text.inputValue()).toBe('')
    expect(await again.page.evaluate(() => document.documentElement.outerHTML)).not.toContain(KEY.slice(0, 6))
    await again.page.getByLabel('Address').fill('https://elsewhere.example.com/v1')
    await again.page.getByRole('textbox', { name: 'Model' }).fill('m')
    await again.use.click()
    await expect(again.status).toHaveText('Paste your key first.')
    expect(await again.page.evaluate(() => (window as any).kapecutKey.take({ service: 'other', key: '', address: 'https://elsewhere.example.com/v1', model: 'm' }))).toBe('key')
    expect(chat.asked.length).toBe(asked)
    await clean(await attack())
  } finally {
    await app.close()
    await chat.close()
    rmSync(root, { recursive: true, force: true, maxRetries: 10 })
  }
})
