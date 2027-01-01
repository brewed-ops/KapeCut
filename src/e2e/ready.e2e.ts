import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { chmodSync, existsSync, mkdtempSync, mkdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { delimiter, join, resolve } from 'node:path'
import { findOnPath, withInstallDirs } from '../main/setup-checks'
import { standInTools } from '../main/stand-in-tools'
import { launch } from './launch'
import { pick } from './menu'

// The window that gets KapeCut ready (ADR 0044). Every other e2e passes it by (KAPECUT_READY in scripts/ready-env.mjs).
type Server = Awaited<ReturnType<typeof standInTools>>
type On = { page: Page; app: ElectronApplication; server: Server; user: string }

const real = (name: string) => {
  const choco = `C:\\ProgramData\\chocolatey\\lib\\ffmpeg\\tools\\ffmpeg\\bin\\${name}.exe` // what is on PATH there only starts this one
  if (process.platform === 'win32' && existsSync(choco)) return choco
  const found = findOnPath(name) ?? findOnPath(name, { PATH: withInstallDirs('', homedir()) })
  if (!found) throw new Error(`${name} must be on PATH for this test`)
  return realpathSync(found)
}
async function started(how: Parameters<Server['set']>[0], run: (on: On) => Promise<unknown>, o: { own?: boolean; before?: (root: string, user: string) => Record<string, string> | void } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'kapecut-ready-e2e-'))
  const user = join(root, 'user')
  mkdirSync(user)
  const server = await standInTools(root, { ffmpeg: real('ffmpeg'), ffprobe: real('ffprobe') })
  try {
    server.set(how)
    const env = { KAPECUT_READY: '', KAPECUT_TOOLS_SOURCE: JSON.stringify({ ...server.source, ignoreOwn: !o.own }), ...o.before?.(root, user) }
    const { app, page } = await launch({ userData: user, waitForExport: false, env })
    try {
      await run({ page, app, server, user })
    } finally {
      await app.close().catch(() => {})
    }
  } finally {
    await server.close()
    rmSync(root, { recursive: true, force: true, maxRetries: 10 })
  }
}
const box = (page: Page) => page.locator('#ready')
const step = (page: Page, id: string) => page.locator(`#ready li[data-step="${id}"]`)
/** How often KapeCut asked for a folder to open. */
const asked = (app: ElectronApplication) =>
  app.evaluate(({ dialog }) => {
    const on = globalThis as { folders?: number }
    if (on.folders === undefined) (on.folders = 0), (dialog.showOpenDialog = (async () => (on.folders!++, { canceled: true, filePaths: [] })) as typeof dialog.showOpenDialog)
    return on.folders
  })
const press = (page: Page, name: string) => box(page).getByRole('button', { name, exact: true }).click()

test('the first start shows what comes, lets the user look around, and lets no film begin before it works', async () => {
  await started('slow', async ({ page, app, server, user }) => {
    await expect(box(page)).toBeVisible({ timeout: 15_000 })
    await expect(step(page, 'computer')).toHaveClass('ok')
    await expect(step(page, 'tools')).toContainText(/Downloading, \d+%/)
    await expect(step(page, 'tools').locator('progress')).toBeVisible()
    await expect(step(page, 'video')).toHaveClass('wait')
    await expect(step(page, 'ai').getByRole('button', { name: 'Connect' })).toBeVisible()
    await press(page, 'Look around')
    await expect(box(page)).toBeHidden()
    expect(await asked(app)).toBe(0)
    await pick(page, 'File', 'Open folder...')
    await expect(box(page)).toBeVisible()
    expect(await asked(app)).toBe(0)

    server.goOn()
    await expect(page.locator('#ready-title')).toHaveText('KapeCut is ready.', { timeout: 60_000 })
    await page.screenshot({ path: '/tmp/kc-ez/ready.png' })
    for (const id of ['computer', 'tools', 'video']) await expect(step(page, id)).toHaveClass('ok')
    await expect.poll(() => existsSync(join(user, 'ready.json'))).toBe(true)
    await press(page, 'Start')
    await expect(box(page)).toBeHidden()
    await page.reload()
    await expect(page.locator('#menus').getByRole('menuitem', { name: 'File', exact: true })).toBeVisible()
    await pick(page, 'File', 'Open folder...')
    await expect.poll(() => asked(app)).toBe(1)
    await expect(box(page)).toBeHidden()
  })
})

test('without internet it says so, and one press goes on', async () => {
  await started('cut', async ({ page, server }) => {
    await expect(step(page, 'tools')).toContainText('KapeCut cannot reach the internet', { timeout: 15_000 })
    await expect(step(page, 'tools')).toHaveClass('no')
    server.set('fine')
    await press(page, 'Try again')
    await expect(page.locator('#ready-title')).toHaveText('KapeCut is ready.', { timeout: 60_000 })
  })
})

// An ffmpeg of the user's that names all KapeCut needs and then reads no video.
const broken = (root: string) => {
  const bin = join(root, 'old')
  mkdirSync(bin)
  for (const name of ['ffmpeg', 'ffprobe']) {
    writeFileSync(join(bin, name), `#!/bin/sh\ncase "$*" in *sample.mp4*) echo "Function not implemented" >&2; exit 1;; esac\nexec "${real(name)}" "$@"\n`)
    chmodSync(join(bin, name), 0o755)
  }
  return { PATH: bin + delimiter + process.env.PATH }
}

test("a user's own ffmpeg that reads no video is not used: KapeCut gets its own, and nobody who had films before is asked", async () => {
  test.skip(process.platform === 'win32', 'the stand-in is a shell script')
  await started('fine', async ({ page, user }) => {
    await expect.poll(() => existsSync(join(user, 'ready.json')), { timeout: 60_000 }).toBe(true)
    expect(existsSync(join(user, 'video-tools'))).toBe(true)
    await expect(box(page)).toBeHidden()
  }, { own: true, before: (root, user) => (writeFileSync(join(user, 'recent-projects.json'), JSON.stringify([resolve('examples/hello')])), broken(root)) })
})

test('when it does not work it says why, gives the details to send, and locks nobody out', async () => {
  test.skip(process.platform === 'win32', 'the stand-in is a shell script')
  await started('cut', async ({ page, app }) => {
    await expect(step(page, 'video')).toHaveClass('no', { timeout: 60_000 })
    await expect(step(page, 'video')).toContainText('Function not implemented')
    const had = await app.evaluate(({ clipboard }) => {
      const was = clipboard.readText()
      clipboard.writeText = async (text) => void ((globalThis as { copied?: string }).copied = text)
      return was
    })
    expect(typeof had).toBe('string')
    await press(page, 'Copy details')
    await expect.poll(() => app.evaluate(() => (globalThis as { copied?: string }).copied)).toContain('Video test: failed, Function not implemented')
    await press(page, 'Go on anyway')
    await expect(box(page)).toBeHidden()
    await asked(app)
    await pick(page, 'File', 'Open folder...')
    await expect.poll(() => asked(app)).toBe(1)
    await expect(box(page)).toBeHidden()
  }, { own: true, before: broken })
})
