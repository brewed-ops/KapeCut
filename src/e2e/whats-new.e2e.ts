import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import type { UpdateStatus } from '../main/update-status'
import { versionsOf } from '../renderer/whats-new/changelog'
import { launch } from './launch'
import { pick } from './menu'

const current = JSON.parse(readFileSync(resolve('package.json'), 'utf8')).version as string
const all = versionsOf(readFileSync(resolve('CHANGELOG.md'), 'utf8')).map((v) => v.version)
const folder = (name: string) => mkdtempSync(join(tmpdir(), `kapecut-${name}-`))
const NOTES = ['- **Titles that move by themselves.** Pick one of twelve.', '- **<img src=x onerror="document.title=1">Bold.** See [the page](https://bad.example/).', '- **A third thing.**', '- **A fourth thing.**']
// As long as a big version gets: eight headings
const LONG = Array.from({ length: 8 }, (_, i) => `### Big thing number ${i + 1}\n\n${'- **What it does.** A sentence or two that says what people can do with it now, in plain words.\n'.repeat(3)}`).join('\n')
// To look at: KAPECUT_WALK=<folder>
const shots = process.env.KAPECUT_WALK
if (shots) mkdirSync(shots, { recursive: true })
const shot = async (page: Page, name: string) => shots && (await page.waitForTimeout(700), await page.screenshot({ path: join(shots, `${name}.png`) }))

function film() {
  const dir = folder('news')
  writeFileSync(join(dir, 'a.html'), '<canvas id="c" width="1920" height="1080"></canvas><script>window.TOTAL = 30; window.renderAt = () => { const x = c.getContext("2d"); x.fillStyle = "#27443c"; x.fillRect(0, 0, 1920, 1080) }</script>')
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ name: 'Coffee shop', size: { w: 1920, h: 1080 }, fps: 30, scenes: ['a.html'] }))
  return dir
}
async function feed(version: string) {
  const server = createServer((req, res) =>
    /^\/latest(-mac|-linux)?\.yml/.test(req.url ?? '')
      ? res.end(`version: ${version}\nfiles:\n  - url: k-${version}.exe\n    sha512: x\n    size: 5\npath: k-${version}.exe\nsha512: x\nreleaseNotes: |\n${NOTES.map((l) => `  ${l}\n`).join('')}releaseDate: '2027-01-01T00:00:00.000Z'\n`)
      : res.writeHead(404).end())
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  const config = join(folder('feed'), 'dev-app-update.yml')
  writeFileSync(config, `provider: generic\nurl: http://127.0.0.1:${(server.address() as AddressInfo).port}/\nupdaterCacheDirName: kapecut-e2e-none\n`)
  return { env: { KAPECUT_UPDATE_CONFIG: config }, close: () => server.close() }
}
const send = (app: ElectronApplication, status: UpdateStatus) => app.evaluate(({ BrowserWindow }, s) => BrowserWindow.getAllWindows()[0].webContents.send('updates:status', s), status)
const notice = (page: Page) => page.locator('#update-notice')
const button = (page: Page) => page.getByRole('button', { name: "What's new", exact: true })
const panel = (page: Page) => page.getByRole('dialog', { name: 'What is new in KapeCut.' })
const versions = (page: Page) => page.locator('#news-list > li').evaluateAll((els) => els.map((el) => (el as HTMLElement).dataset.version))

test('a newer version: a notice with its first three things as plain text; See all; Later leaves the dot, and the next launch is quiet', async () => {
  const [from, userData] = [await feed('9.9.9'), folder('user')]
  let { app, page } = await launch({ project: film(), userData, env: from.env })
  try {
    await expect(notice(page)).toBeVisible({ timeout: 15_000 })
    await expect(notice(page).getByRole('heading')).toHaveText('KapeCut 9.9.9 is out')
    await expect(notice(page).getByRole('listitem')).toHaveText(['Titles that move by themselves.', '<img src=x onerror="document.title=1">Bold.', 'A third thing.'])
    expect(await page.locator('#update-notice :is(img, a), #news-panel :is(img, a)').count()).toBe(0)
    expect(await page.evaluate(() => document.hasFocus() && document.activeElement?.closest('#update-notice') !== null)).toBe(false) // it takes no focus
    await shot(page, 'notice-out')

    await notice(page).getByRole('button', { name: 'See all' }).click()
    await expect(panel(page)).toBeVisible()
    await expect(notice(page)).toBeHidden()
    await expect(page.locator('#news-update').getByRole('listitem')).toHaveCount(4)
    expect(await versions(page)).toEqual(all)
    await expect(page.locator('#news-list > li', { hasText: 'You have this one' })).toHaveAttribute('data-version', current)
    await shot(page, 'panel-out')
    await page.keyboard.press('Escape')
    await expect(panel(page)).toBeHidden()

    await expect(notice(page)).toBeVisible()
    await notice(page).getByRole('button', { name: 'Later' }).click()
    await expect(notice(page)).toBeHidden()
    await expect(button(page)).toHaveAccessibleDescription('A new version of KapeCut is out')
    await expect(page.locator('#whats-new i')).toHaveCSS('opacity', '1')
    await app.close()
    ;({ app, page } = await launch({ project: film(), userData, env: from.env }))
    await expect(button(page)).toHaveAccessibleDescription('A new version of KapeCut is out', { timeout: 15_000 })
    await page.waitForTimeout(2500) // longer than the calm it waits for
    await expect(notice(page)).toBeHidden()
  } finally {
    await app.close()
    from.close()
  }
})

test('the notice is never over a film that plays, an open panel, a menu, a drag or an AI at work: it waits, and comes back', async () => {
  const { app, page } = await launch({ project: film() })
  try {
    const there = { state: 'available', version: '9.9.9', notes: NOTES.join('\n') } as const
    const running = (on: boolean) => page.evaluate((on) => document.body.toggleAttribute('data-running', on), on)
    await running(true)
    await send(app, there)
    await expect(button(page)).toHaveAttribute('data-new', '')
    await page.waitForTimeout(2500)
    await expect(notice(page)).toBeHidden()
    await running(false)
    await expect(notice(page)).toBeVisible()

    const cases: [string, () => Promise<unknown>, () => Promise<unknown>][] = [
      ['a film that plays', () => page.locator('#play').click(), () => page.locator('#play').click()],
      ['Settings', () => pick(page, 'File', 'Settings...'), () => page.keyboard.press('Escape')],
      ['a drag', async () => (await page.locator('#ruler').hover(), page.mouse.down()), () => page.mouse.up()],
    ]
    for (const [what, begin, end] of cases) {
      await begin()
      await expect(notice(page), what).toBeHidden()
      await end()
      await expect(notice(page), what).toBeVisible()
    }
  } finally {
    await app.close()
  }
})

test('Update now to Restart: progress, words that would be lost are asked for first, and a failure says what to do', async () => {
  const { app, page } = await launch({ project: film() })
  try {
    await send(app, { state: 'downloading', version: '9.9.9', percent: 42 })
    await expect(notice(page).getByRole('progressbar')).toHaveJSProperty('value', 42)
    await shot(page, 'notice-downloading')
    await notice(page).getByRole('button', { name: 'Hide' }).click()
    await expect(notice(page)).toBeHidden()
    await send(app, { state: 'ready', version: '9.9.9' })
    await expect(notice(page)).toContainText('Your film is saved')
    await shot(page, 'notice-ready')
    await page.evaluate(() => {
      document.getElementById('ask-bar')!.hidden = false
      ;(document.getElementById('ask-text') as HTMLTextAreaElement).value = 'make it blue'
    })
    await notice(page).getByRole('button', { name: 'Restart to update' }).click()
    await expect(notice(page)).toContainText('You typed something that is not sent yet')
    await send(app, { state: 'error', version: '9.9.9', message: 'The connection was lost', byLine: true })
    await expect(notice(page).getByRole('button')).toHaveText(['Try again', 'Use Terminal', 'Later'])
    await expect(notice(page)).toContainText('This KapeCut still works as before.')
    await shot(page, 'notice-failed')
    await send(app, { state: 'error', message: 'net::ERR_INTERNET_DISCONNECTED' })
    await expect(notice(page)).toBeHidden() // without internet: silence
  } finally {
    await app.close()
  }
})

test('after an update the first launch shows what came since, once; a first install shows nothing; the button shows all', async () => {
  const userData = folder('user')
  writeFileSync(join(userData, 'updates.json'), JSON.stringify({ used: '0.0.5' }))
  const project = film()
  let { app, page } = await launch({ project, userData })
  try {
    await expect(panel(page)).toBeVisible({ timeout: 15_000 })
    expect(await versions(page)).toEqual(all.slice(0, all.indexOf('0.0.5')))
    await shot(page, 'panel-after-update')
    await page.getByRole('button', { name: 'See all versions' }).click()
    expect(await versions(page)).toEqual(all)
    await page.getByRole('button', { name: "Close What's new" }).click()
    await expect(panel(page)).toBeHidden()
    await app.close()
    ;({ app, page } = await launch({ project, userData }))
    await page.waitForTimeout(2500)
    await expect(panel(page)).toBeHidden()
    await app.close()
    ;({ app, page } = await launch({ project })) // a new profile
    await page.waitForTimeout(2500)
    await expect(panel(page)).toBeHidden()
    await button(page).click()
    await expect(panel(page)).toBeVisible()
    expect(await versions(page)).toEqual(all)
    // The editor's keys are not the panel's.
    await page.keyboard.press('Space')
    await expect(page.locator('#play-state')).toHaveText('Paused')
  } finally {
    await app.close()
  }
})

test('the button, the notice and the list in every theme and in the smallest window', async () => {
  const { app, page } = await launch({ project: film() })
  try {
    await send(app, { state: 'available', version: '9.9.9', notes: NOTES.join('\n') })
    await expect(notice(page)).toBeVisible()
    for (const [width, height] of [[1280, 800], [1000, 600]])
      for (const platform of ['darwin', 'win32'])
        for (const theme of ['dark', 'light', 'coffee', 'glass']) {
          const where = `${theme}-${platform}-${width}`
          await page.setViewportSize({ width, height })
          await page.evaluate(([p, t]) => Object.assign(document.documentElement.dataset, { platform: p, theme: t }), [platform, theme])
          const bad = () => page.evaluate(() => {
            const on = [...document.querySelectorAll<HTMLElement>('header > *')].filter((el) => el.checkVisibility() && el.offsetWidth)
            const over = on.filter((el, i) => (on[i + 1] ? el.getBoundingClientRect().right > on[i + 1].getBoundingClientRect().left + 0.5 : el.getBoundingClientRect().right > innerWidth)).map((el) => el.id || el.tagName)
            const n = document.getElementById('update-notice')!.getBoundingClientRect()
            return [...over, ...(n.left < 0 || n.right > innerWidth || n.bottom > innerHeight ? ['notice'] : [])]
          })
          await expect.poll(bad, { message: where }).toEqual([])
          if (shots && (platform === 'darwin' || width === 1000)) await shot(page, `notice-${where}`)
        }
    await page.evaluate(() => (document.documentElement.dataset.platform = 'darwin'))
    await button(page).click()
    for (const theme of ['dark', 'light', 'coffee', 'glass']) {
      await page.evaluate((t) => (document.documentElement.dataset.theme = t), theme)
      await shot(page, `panel-${theme}-1000`)
    }
    // A long entry: every heading with its lines, and the notice keeps to three
    await send(app, { state: 'available', version: '9.9.9', notes: LONG })
    await expect(page.locator('#news-update h4')).toHaveCount(8)
    await expect(page.locator('#news-update li')).toHaveCount(24)
    await expect(page.locator('#update-notice li')).toHaveText([1, 2, 3].map((n) => `Big thing number ${n}`))
    await expect(page.locator('#news-update').getByRole('button', { name: 'Update now' })).toBeInViewport()
    await shot(page, 'panel-long')
    expect(await page.locator('#news-body').evaluate((el) => el.scrollWidth <= el.clientWidth && el.scrollHeight > el.clientHeight)).toBe(true)
  } finally {
    await app.close()
  }
})
