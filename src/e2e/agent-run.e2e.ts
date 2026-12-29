import { expect, test, type ElectronApplication } from '@playwright/test'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join, resolve } from 'node:path'
import { launch } from './launch'

// What needs the real app: the question before another Project opens, the page's reload and quitting. No screen has the runner
// yet (#112, #117), so the test asks main as the page would. The Agent is the stand-in.
const STAND_IN = resolve('src/main/stand-in-agent.mjs')

const ask = (app: ElectronApplication, channel: string, ...args: unknown[]) =>
  app.evaluate(
    ({ BrowserWindow, ipcMain }, [channel, args]) =>
      (ipcMain as unknown as { _invokeHandlers: Map<string, (e: object, ...a: unknown[]) => unknown> })._invokeHandlers.get(channel)!({ senderFrame: BrowserWindow.getAllWindows()[0].webContents.mainFrame }, ...args),
    [channel, args] as const,
  )
const alive = (pid: number) => {
  try {
    return process.kill(pid, 0)
  } catch {
    return false
  }
}

test('an Agent KapeCut started: another Project asks first, a reload keeps it, quitting ends it and what it started', async () => {
  const root = mkdtempSync(join(tmpdir(), 'kapecut-run-e2e-'))
  const bin = join(root, 'bin')
  const [film, other] = ['Film & Tea', 'Other'].map((name) => {
    const dir = join(root, name)
    mkdirSync(dir)
    writeFileSync(join(dir, 'stand-in.txt'), 'children')
    return dir
  })
  mkdirSync(bin)
  if (process.platform === 'win32') writeFileSync(join(bin, 'claude.cmd'), `@ECHO off\r\n"${process.execPath}" "${STAND_IN}" %*\r\n`)
  else {
    writeFileSync(join(bin, 'claude'), `#!/bin/sh\nexec "${process.execPath}" "${STAND_IN}" "$@"\n`)
    chmodSync(join(bin, 'claude'), 0o755)
  }
  const { app, page } = await launch({ project: film, waitForExport: false, env: { PATH: bin + delimiter + process.env.PATH } })
  let pids: number[] = []
  try {
    await expect.poll(async () => ((await ask(app, 'project:state')) as { current: string | null }).current, { timeout: 15_000 }).toBe(film)
    const answer = (response: number) =>
      app.evaluate(({ dialog }, [response, dir]) => {
        dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [dir] })) as typeof dialog.showOpenDialog
        dialog.showMessageBox = (async () => ({ response, checkboxChecked: false })) as typeof dialog.showMessageBox
      }, [response, other] as const)
    const begin = async (dir: string) => {
      await ask(app, 'agent:start', 'claude', 'Make a film')
      await expect.poll(() => existsSync(join(dir, 'children.json')), { timeout: 15_000 }).toBe(true)
      await expect.poll(async () => ((await ask(app, 'agent:news')) as object[]).length).toBe(1)
      return JSON.parse(readFileSync(join(dir, 'children.json'), 'utf8')) as number[]
    }

    pids = await begin(film)
    await page.reload()
    expect(await ask(app, 'agent:news')).toEqual([expect.objectContaining({ run: 1, n: 0, agent: 'claude', kind: 'started' })])

    await answer(1) // Keep working
    expect(await ask(app, 'project:choose')).toBe('Your AI is still working on this film')
    expect(pids.every(alive)).toBe(true)
    await answer(0) // Stop and close
    await ask(app, 'project:choose')
    expect(((await ask(app, 'project:state')) as { current: string }).current).toBe(other)
    await expect.poll(() => pids.filter(alive)).toEqual([])

    pids = await begin(other)
    expect(pids.every(alive)).toBe(true)
    await app.close()
    await expect.poll(() => pids.filter(alive)).toEqual([])
  } finally {
    await app.close().catch(() => {})
    for (const pid of pids.filter(alive)) process.kill(pid, 'SIGKILL')
    rmSync(root, { recursive: true, force: true, maxRetries: 10 })
  }
})
