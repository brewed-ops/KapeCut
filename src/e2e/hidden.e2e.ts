import { expect, test, type ElectronApplication } from '@playwright/test'
import { launch } from './launch'
import { execFileSync } from 'node:child_process'

// PowerShell, for window $args[0] and point ($args[1], $args[2]): "<the top-level window a click there goes to>
// <is window a tool window, so out of Alt+Tab and the taskbar: 1 or 0>".
const WINDOW_AT_PS = `
Add-Type 'using System; using System.Runtime.InteropServices; public struct P { public int X; public int Y; } public static class W { [DllImport("user32.dll")] public static extern IntPtr WindowFromPoint(P p); [DllImport("user32.dll")] public static extern IntPtr GetAncestor(IntPtr h, uint f); [DllImport("user32.dll")] public static extern IntPtr GetWindowLongPtr(IntPtr h, int i); }'
$p = New-Object P; $p.X = [int]$args[1]; $p.Y = [int]$args[2]
$tool = ([W]::GetWindowLongPtr([IntPtr][long]$args[0], -20).ToInt64() -band 0x80) -ne 0
"$([W]::GetAncestor([W]::WindowFromPoint($p), 2).ToInt64()) $([int]$tool)"` // -20 = GWL_EXSTYLE, 0x80 = WS_EX_TOOLWINDOW, 2 = GA_ROOT

const windowAt = (hwnd: string, x: number, y: number) =>
  execFileSync('powershell', ['-NoProfile', '-Command', `& { ${WINDOW_AT_PS} }`, hwnd, String(x), String(y)], { encoding: 'utf8', timeout: 30_000 }).trim()
const ignoreMouse = (app: ElectronApplication, ignore: boolean) =>
  app.evaluate(({ BrowserWindow }, ignore) => BrowserWindow.getAllWindows()[0].setIgnoreMouseEvents(ignore), ignore)

test('under e2e the window is see-through, click-through, out of Alt+Tab and never takes focus, and still paints', async () => {
  test.skip(process.env.KAPECUT_HIDDEN !== '1', 'windows shown on purpose (KAPECUT_HIDDEN=0)')
  test.skip(process.platform !== 'win32', 'opacity and the window checks are Windows only')
  const { app, page } = await launch({ waitForExport: false })
  try {
    await expect(page.getByRole('heading', { name: 'KapeCut', exact: true })).toBeVisible()
    const win = await app.evaluate(({ BrowserWindow }) => {
      const w = BrowserWindow.getAllWindows()[0]
      const b = w.getBounds()
      w.setAlwaysOnTop(true) // on top of every window, or the click check would pass on whatever covers it
      return { focused: w.isFocused(), opacity: w.getOpacity(), hwnd: w.getNativeWindowHandle().readBigUInt64LE().toString(), x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height / 2) }
    })
    expect({ focused: win.focused, opacity: win.opacity }).toEqual({ focused: false, opacity: 0 })
    // A click on the window's spot reaches what is under it; the same probe finds the window once it takes the mouse.
    expect(windowAt(win.hwnd, win.x, win.y)).toMatch(new RegExp(`^(?!${win.hwnd} )(?!0 )\\d+ 1$`))
    await ignoreMouse(app, false)
    expect(windowAt(win.hwnd, win.x, win.y)).toBe(`${win.hwnd} 1`)
    await ignoreMouse(app, true)
    // A window Windows counts as hidden can stop its frames: rAF must still tick and a capture must hold the UI, not a
    // blank fill, for motion, shots and Export.
    expect(await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(true)))))).toBe(true)
    const colours = await app.evaluate(async ({ BrowserWindow }) => {
      const bitmap = (await BrowserWindow.getAllWindows()[0].webContents.capturePage()).toBitmap()
      const seen = new Set<number>()
      for (let i = 0; i < bitmap.length; i += 4) seen.add(bitmap.readUInt32LE(i))
      return seen.size
    })
    expect(colours).toBeGreaterThan(50)
  } finally {
    await app.close()
  }
})

test("on a Mac the user's own mouse coming over the window takes no drag from the tests' mouse", async () => {
  test.skip(process.env.KAPECUT_HIDDEN !== '1', 'windows shown on purpose (KAPECUT_HIDDEN=0)')
  test.skip(process.platform !== 'darwin', 'only macOS tells a click-through window of the mouse over it')
  const { app, page } = await launch({ waitForExport: false })
  try {
    // The window goes to the resting cursor, not the cursor to the window: macOS sends the same event.
    const put = (over: boolean) =>
      app.evaluate(({ BrowserWindow, screen }, over) => {
        const w = BrowserWindow.getAllWindows()[0]
        const [at, { width, height }] = [screen.getCursorScreenPoint(), w.getBounds()]
        w.setPosition(over ? Math.round(at.x - width / 2) : at.x + 60, Math.round(at.y - height / 2))
        const b = w.getBounds()
        return at.x > b.x && at.x < b.x + b.width && at.y > b.y && at.y < b.y + b.height
      }, over)
    await app.evaluate(({ BrowserWindow }) => {
      const seen = ((globalThis as unknown as { strays: number[] }).strays = [])
      BrowserWindow.getAllWindows()[0].webContents.on('before-mouse-event', (_e, m) => void ((m.button as string) === 'none' && seen.push(m.x as never)))
    })
    await page.evaluate(() => {
      const [root, w] = [document.documentElement, window as unknown as { heard: string[] }]
      w.heard = []
      root.addEventListener('pointerdown', (e) => root.setPointerCapture(e.pointerId), true)
      for (const type of ['lostpointercapture', 'pointermove', 'pointerup'] as const) root.addEventListener(type, (e) => w.heard.push(`${type} ${e.buttons}`), true)
    })
    await put(false)
    await page.mouse.move(300, 300)
    await page.mouse.down()
    await page.evaluate(() => void ((window as unknown as { heard: string[] }).heard = []))
    const strays = () => app.evaluate(() => (globalThis as unknown as { strays: number[] }).strays.length)
    const before = await strays()
    test.skip(!(await put(true)), 'the cursor is where no window can be, as in the menu bar')
    await expect.poll(strays).toBeGreaterThan(before) // it did come over
    await page.mouse.move(400, 300)
    await page.mouse.up()
    expect(await page.evaluate(() => (window as unknown as { heard: string[] }).heard)).toEqual(['pointermove 1', 'pointerup 0', 'lostpointercapture 0'])
  } finally {
    await app.close()
  }
})
