import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { execFileSync, spawnSync } from 'node:child_process'
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir, userInfo } from 'node:os'
import { basename, delimiter, join, resolve } from 'node:path'
import { findOnPath, withInstallDirs } from '../main/setup-checks'
import { standInTools } from '../main/stand-in-tools'
import { answerSave, launch } from './launch'

// The video tools (#121) on a computer that has none: fetched from a server on this one, which hands over this machine's own ffmpeg.
type Server = Awaited<ReturnType<typeof standInTools>>
type On = { page: Page; app: ElectronApplication; server: Server; root: string; dir: string; data: () => string[] }

const real = (name: string) => {
  const choco = `C:\\ProgramData\\chocolatey\\lib\\ffmpeg\\tools\\ffmpeg\\bin\\${name}.exe` // what is on PATH there only starts this one
  if (process.platform === 'win32' && existsSync(choco)) return choco
  const found = findOnPath(name) ?? findOnPath(name, { PATH: withInstallDirs('', homedir()) })
  if (!found) throw new Error(`${name} must be on PATH for this test`)
  return realpathSync(found)
}

/** fill: what is in the Project before it opens. */
async function without(how: Parameters<Server['set']>[0], fill: (dir: string) => void, run: (on: On) => Promise<unknown>, onLaunch?: (root: string) => (app: ElectronApplication) => unknown) {
  const root = mkdtempSync(join(tmpdir(), 'kapecut-tools-e2e-'))
  const [dir, user, bin] = ['Film', 'user', 'bin'].map((n) => join(root, n))
  for (const d of [dir, bin]) mkdirSync(d)
  const server = await standInTools(root, { ffmpeg: real('ffmpeg'), ffprobe: real('ffprobe') })
  try {
    server.set(how)
    fill(dir)
    const standIn = resolve('src/main/stand-in-agent.mjs')
    if (process.platform === 'win32') writeFileSync(join(bin, 'claude.cmd'), `@ECHO off\r\n"${process.execPath}" "${standIn}" %*\r\n`)
    else (writeFileSync(join(bin, 'claude'), `#!/bin/sh\nexec "${process.execPath}" "${standIn}" "$@"\n`), chmodSync(join(bin, 'claude'), 0o755))
    const env = { KAPECUT_TOOLS_SOURCE: JSON.stringify({ ...server.source, ignoreOwn: true }), PATH: bin + delimiter + process.env.PATH, STAND_IN: 'film' }
    const { app, page } = await launch({ project: dir, userData: user, waitForExport: false, env, onLaunch: onLaunch?.(root) })
    try {
      await run({ page, app, server, root, dir, data: () => readdirSync(user).filter((f) => f.startsWith('video-tools')) })
    } finally {
      await app.close().catch(() => {})
    }
  } finally {
    await server.close()
    rmSync(root, { recursive: true, force: true, maxRetries: 10 })
  }
}
const line = (page: Page) => page.locator('#video-tools')
const scene = (dir: string) => {
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ name: 'Film', size: { w: 200, h: 200 }, fps: 30, scenes: ['a.html'] }))
  writeFileSync(join(dir, 'a.html'), '<canvas id="c"></canvas><script>const c = document.getElementById("c"); c.width = c.height = 2 * Math.round((200 * (new URLSearchParams(location.search).get("scale") || 1)) / 2); window.TOTAL = 0.2; window.renderAt = () => c.getContext("2d").fillRect(0, 0, c.width, c.height)</script>')
}

test('a new Project goes on while they are fetched: a clip waits and Start with it, and both go on by themselves', async () => {
  await without('slow', () => {}, async ({ page, app, server, root, dir, data }) => {
    await expect(line(page)).toContainText('Getting the video tools', { timeout: 15_000 })
    await page.getByRole('button', { name: /^From scratch/ }).click()
    await page.getByRole('textbox', { name: 'What is your video about?' }).fill('My bakery opens at 7')
    const clip = join(root, 'bread.mp4')
    execFileSync(real('ffmpeg'), ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc=s=320x240:r=30:d=1', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', clip], { timeout: 60_000 })
    await app.evaluate(({ dialog }, clip) => void (dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [clip] })) as typeof dialog.showOpenDialog), clip)
    const box = page.getByRole('group', { name: 'Your files', exact: true })
    await box.getByRole('button', { name: 'Add your files' }).click()
    await expect(box).toContainText('Waiting for the video tools, then it adds bread.mp4')
    await page.getByRole('button', { name: 'Start', exact: true }).click()
    await expect(page.locator('#follow-why')).toHaveText('Your film starts when your files are in.')
    expect(existsSync(join(dir, 'got.json'))).toBe(false)

    server.goOn()
    await expect(page.locator('#run-stop')).toBeVisible({ timeout: 30_000 })
    await expect(line(page)).toBeHidden()
    expect(readdirSync(join(dir, 'footage')).filter((f) => f.endsWith('.mp4'))).toEqual(['bread.mp4'])
    expect(data()).toEqual(['video-tools'])
  })
})

test('Start, Back and Start again while it waits: the film is started once', async () => {
  await without('slow', () => {}, async ({ page, app, server, root }) => {
    await page.getByRole('button', { name: /^From scratch/ }).click({ timeout: 15_000 })
    await page.getByRole('textbox', { name: 'What is your video about?' }).fill('My bakery opens at 7')
    const clip = join(root, 'bread.mp4')
    execFileSync(real('ffmpeg'), ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc=s=320x240:r=30:d=1', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', clip], { timeout: 60_000 })
    await app.evaluate(({ dialog, ipcMain }, clip) => {
      dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [clip] })) as typeof dialog.showOpenDialog
      const all = (ipcMain as unknown as { _invokeHandlers: Map<string, (...a: unknown[]) => unknown> })._invokeHandlers
      const start = all.get('agent:start')!
      all.set('agent:start', (...a) => ((globalThis as { starts?: number }).starts = ((globalThis as { starts?: number }).starts ?? 0) + 1, start(...a)))
    }, clip)
    const box = page.getByRole('group', { name: 'Your files', exact: true })
    await box.getByRole('button', { name: 'Add your files' }).click()
    const start = page.getByRole('button', { name: 'Start', exact: true })
    await start.click()
    await page.locator('#follow .back').click()
    await page.getByRole('button', { name: /^From scratch/ }).click()
    await expect(start).toBeEnabled()
    await start.click()
    server.goOn()
    await expect(page.locator('#run-stop')).toBeVisible({ timeout: 30_000 })
    await expect(page.locator('#follow')).toBeHidden()
    expect(await app.evaluate(() => (globalThis as { starts?: number }).starts)).toBe(1)
  })
})

test('Export waits for them, can be cancelled meanwhile, and then exports', async () => {
  let out = ''
  await without('slow', scene, async ({ page, server }) => {
    const button = page.locator('#export')
    await expect(button).toBeEnabled({ timeout: 15_000 })
    await button.click()
    await expect(page.locator('#export-status')).toHaveText('Waiting for the video tools')
    await expect(button).toHaveText('Cancel')
    await button.click()
    await expect(page.locator('#export-status')).toHaveText('Export cancelled')
    await expect(button).toHaveText('Export')
    await button.click()
    await expect(button).toHaveText('Cancel')
    server.goOn()
    await expect(page.locator('#export-status')).toHaveText(`Exported ${basename(out)}`, { timeout: 30_000 })
    expect(readFileSync(out).subarray(4, 8).toString()).toBe('ftyp')
  }, (root) => answerSave((out = join(root, 'out.mp4'))))
})

test('taken off the computer while KapeCut is open, they are fetched again and the Export waits for them', async () => {
  let out = ''
  await without('fine', scene, async ({ page, app, server, dir, data }) => {
    await expect(page.locator('#export')).toBeEnabled({ timeout: 15_000 })
    await expect.poll(data, { timeout: 30_000 }).toEqual(['video-tools'])
    await expect(line(page)).toBeHidden()
    rmSync(join(dir, '..', 'user', 'video-tools'), { recursive: true })
    await app.evaluate(() => void (process.env.PATH = '')) // and this machine's own out of sight
    server.set('slow')
    await page.locator('#export').click()
    await expect(page.locator('#export-status')).toHaveText('Waiting for the video tools')
    server.goOn()
    await expect(page.locator('#export-status')).toHaveText(`Exported ${basename(out)}`, { timeout: 30_000 })
  }, (root) => answerSave((out = join(root, 'out.mp4'))))
})

test('without internet it says so, and one click finishes it; Stop leaves nothing half', async () => {
  await without('cut', scene, async ({ page, server, data }) => {
    await expect(line(page)).toContainText('KapeCut cannot reach the internet', { timeout: 15_000 })
    expect(data()).toEqual([])
    server.set('slow')
    await line(page).getByRole('button', { name: 'Try again' }).click()
    await expect(line(page)).toContainText('Getting the video tools')
    await expect.poll(data).toHaveLength(1)
    await line(page).getByRole('button', { name: 'Stop' }).click()
    await expect(line(page)).toContainText('The video tools are not here yet')
    expect(data()).toEqual([])
    server.set('fine')
    await line(page).getByRole('button', { name: 'Get them' }).click()
    await expect(line(page)).toBeHidden({ timeout: 30_000 })
    expect(data()).toEqual(['video-tools'])
  })
})

test('quitting in the middle leaves nothing half', async () => {
  await without('slow', scene, async ({ app, data }) => {
    await expect.poll(data, { timeout: 15_000 }).toHaveLength(1)
    await app.close()
    expect(data()).toEqual([])
  })
})

test('Settings names their licence and opens its page and the source code', async () => {
  await without('fine', scene, async ({ page, app }) => {
    await app.evaluate(({ shell }) => void (shell.openExternal = async (url: string) => void ((globalThis as { opened?: string[] }).opened ??= []).push(url)))
    await page.locator('#menus').getByRole('menuitem', { name: 'File', exact: true }).click({ timeout: 15_000 })
    await page.locator('#menus').getByRole('menuitem', { name: 'Settings...', exact: true }).click()
    await page.locator('#settings-panel nav button[data-section="setup"]').click()
    const about = page.locator('#ffmpeg-about')
    await expect(about).toContainText('GNU GPL, version 3 or later')
    await about.getByRole('button', { name: 'Licence' }).click()
    await about.getByRole('button', { name: 'Source code' }).click()
    await expect.poll(() => app.evaluate(() => (globalThis as { opened?: string[] }).opened)).toEqual(['https://www.gnu.org/licenses/gpl-3.0.html', 'https://github.com/jellyfin/jellyfin-ffmpeg/tree/v8.1.4-1'])
  })
})

test("the skill's checker measures a sound with KapeCut's own ffprobe when an Agent started outside KapeCut has none", () => {
  const root = mkdtempSync(join(tmpdir(), 'kapecut-tools-e2e-'))
  try {
    const [dir, home] = ['Film', 'home'].map((n) => join(root, n))
    const own = join(home, process.platform === 'darwin' ? 'Library/Application Support' : '', 'KapeCut', 'video-tools')
    for (const d of [dir, own]) mkdirSync(d, { recursive: true })
    scene(dir)
    execFileSync(real('ffmpeg'), ['-v', 'error', '-f', 'lavfi', '-i', 'sine=d=1', join(dir, 'tone.wav')], { timeout: 60_000 })
    writeFileSync(join(dir, 'project.json'), JSON.stringify({ size: { w: 200, h: 200 }, fps: 30, scenes: ['a.html'], audio: [{ file: 'tone.wav', start: 0, from: 5 }] }))
    // Chrome and Edge need the real home on Windows (homedir() is ready-env's), where KapeCut's folder is not under it.
    const env = { ...process.env, ...(process.platform === 'darwin' ? { HOME: home } : { USERPROFILE: userInfo().homedir }), APPDATA: home, XDG_CONFIG_HOME: home, Path: undefined, PATH: process.platform === 'win32' ? 'C:\\Windows\\System32' : '/usr/bin:/bin' }
    const check = () => spawnSync(process.execPath, [resolve('skills/kapecut/check-scenes.mjs'), dir, join(root, 'stills')], { encoding: 'utf8', timeout: 60_000, env })
    const without = check()
    expect(without.stdout + without.stderr).toContain('PASS a.html')
    expect(without.stdout).not.toContain('warning: audio')
    const ffprobe = real('ffprobe')
    if (process.platform === 'win32') copyFileSync(ffprobe, join(own, 'ffprobe.exe'))
    else (writeFileSync(join(own, 'ffprobe'), `#!/bin/sh\nexec "${ffprobe}" "$@"\n`), chmodSync(join(own, 'ffprobe'), 0o755))
    expect(check().stdout).toContain('warning: audio tone.wav')
  } finally {
    rmSync(root, { recursive: true, force: true, maxRetries: 10 })
  }
})
