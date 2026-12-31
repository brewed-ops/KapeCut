import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, statSync, truncateSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { launch } from './launch'

// A film that is opened again plays from the pictures of the last time (ADR 0025), and only from those that are what it would draw now. Each Scene takes 60 ms
// for a picture and loads one more file, which gives it its blue: 60 as it was, 200 once that file is another one. Its red is its own number.
const [W, H, FPS, LONG] = [320, 240, 30, 0.5]
const scene = (red: number, load: string, blue: string) => `<canvas id="c"></canvas><script src="kc-parts.js"></script>${load}<script>
  const k = Number(new URLSearchParams(location.search).get('scale') ?? 1)
  const c = Object.assign(document.getElementById('c'), { width: 2 * Math.round(${W / 2} * k), height: 2 * Math.round(${H / 2} * k) })
  const g = c.getContext('2d')
  window.TOTAL = ${LONG}
  window.renderAt = kcParts([{ id: 'card', lane: 'layout', label: 'card', from: 0, x: 0, y: 0, w: 100, h: 100 }], async (t, { card }) => {
    const blue = await (${blue})(t)
    for (const till = performance.now() + 60; performance.now() < till; );
    g.fillStyle = 'rgb(' + (${red} + card.x) + ',' + Math.round(20 + 100 * t) + ',' + blue + ')'
    g.fillRect(0, 0, c.width, c.height)
  })
</script>`
/** The blue of what a picture or a clip shows. */
const read = `(what) => { const o = new OffscreenCanvas(1, 1).getContext('2d'); o.drawImage(what, 0, 0, 1, 1); return o.getImageData(0, 0, 1, 1).data[2] }`
const svg = (blue: number) => `<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"><rect width="4" height="4" fill="rgb(0,0,${blue})"/></svg>`
const clip = (file: string, blue: number) => execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', `color=c=0x0000${blue.toString(16)}:s=64x64:r=30:d=1`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', file], { timeout: 60_000 })
const FONTS = ['geist-mono-latin', 'archivo-black-latin'].map((f) => `src/renderer/styles/fonts/${f}.woff2`)

type Kind = { file: string; page: (red: number) => string; put: (path: string, blue: 60 | 200) => void }
const text = (what: (blue: number) => string) => (path: string, blue: number) => writeFileSync(path, what(blue))
const KINDS: Record<string, Kind> = {
  script: { file: 'shared.js', page: (red) => scene(red, '<script src="shared.js"></script>', '() => shared'), put: text((b) => `const shared = ${b}`) },
  module: { file: 'lib/deep.js', page: (red) => scene(red, `<script type="module">import('./lib/deep.js').then((m) => (window.deep = m.blue))</script><script>window.ready = new Promise((r) => { const at = setInterval(() => 'deep' in window && (clearInterval(at), r()), 5) })</script>`, '() => deep'), put: text((b) => `export const blue = ${b}`) },
  picture: { file: 'cup.svg', page: (red) => scene(red, `<script>const cup = new Image(); cup.src = 'cup.svg'; window.ready = cup.decode()</script>`, `() => (${read})(cup)`), put: text(svg) },
  clip: { file: 'clip.mp4', page: (red) => scene(red, `<script src="/kc-video.js"></script><script>const video = kcVideo('clip.mp4'); window.ready = video.ready</script>`, `async (t) => ((${read})(await video.frameAt(t)) > 130 ? 200 : 60)`), put: clip },
  font: { file: 'face.woff2', page: (red) => scene(red, `<style>@font-face { font-family: face; src: url(face.woff2) }</style><script>window.ready = document.fonts.load('20px face')</script>`, `() => (g.font = '100px face', g.measureText('iiii').width > 200 ? 60 : 200)`), put: (path, blue) => copyFileSync(FONTS[blue === 60 ? 0 : 1], path) },
  Style: { file: 'style/look.css', page: (red) => scene(red, '<link rel="stylesheet" href="style/look.css">', `() => getComputedStyle(document.documentElement).getPropertyValue('--blue').trim()`), put: text((b) => `:root { --blue: ${b} }`) },
  root: { file: 'top.js', page: (red) => scene(red, '<script src="/project/top.js"></script>', '() => top_'), put: text((b) => `const top_ = ${b}`) },
  worker: { file: 'paint.js', page: (red) => scene(red, `<script>let own; const w = new Worker('paint.js'); window.ready = new Promise((r) => (w.onmessage = (e) => ((own = e.data), r())))</script>`, '() => own'), put: text((b) => `postMessage(${b})`) },
}
const kinds = Object.values(KINDS)
const red = (i: number) => 20 + 30 * i

type Shown = { frame: number; rgb: number[] }
type Film = { dir: string; user: string; page: () => Page; again: (change?: () => void) => Promise<void>; drawn: () => Promise<void>; made: () => Promise<number>; kept: () => string[] }
async function withFilm(run: (f: Film) => Promise<void>) {
  const root = mkdtempSync(join(tmpdir(), 'kapecut-again-'))
  const [dir, user] = [join(root, 'Film'), join(root, 'user')]
  mkdirSync(dir)
  const scenes = kinds.map((_, i) => `s${i}.html`)
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ size: { w: W, h: H }, fps: FPS, scenes }))
  cpSync('skills/kapecut/kc-parts.js', join(dir, 'kc-parts.js'))
  kinds.forEach((k, i) => (mkdirSync(dirname(join(dir, k.file)), { recursive: true }), k.put(join(dir, k.file), 60), writeFileSync(join(dir, scenes[i]), k.page(red(i)))))
  let on: { app: ElectronApplication; page: Page } | undefined
  const start = async () => {
    on = await launch({
      project: dir, userData: user,
      onLaunch: (app) => app.evaluate(({ app }) => {
        const seen = ((globalThis as any).ahead = { made: 0, open: 0 })
        app.on('browser-window-created', (_e, win) => win.webContents.on('did-finish-load', () => {
          if (!win.webContents.getURL().endsWith('/ahead.html')) return
          seen.made++
          seen.open++
          win.on('closed', () => seen.open--)
        }))
      }),
    })
    await on.page.evaluate(() => {
      const canvas = document.getElementById('stage-join') as HTMLCanvasElement
      const g = canvas.getContext('2d')!
      const own = g.drawImage.bind(g) as (...a: unknown[]) => void
      const small = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true })!
      const shown = ((window as any).shown = [] as Shown[])
      g.drawImage = (...a: unknown[]) => {
        own(...a)
        small.drawImage(canvas, 0, 0, 1, 1)
        shown.push({ frame: Number(document.getElementById('frame-no')!.textContent!.slice(2)), rgb: [...small.getImageData(0, 0, 1, 1).data].slice(0, 3) })
      }
    })
  }
  const windows = () => on!.app.evaluate(() => ({ ...(globalThis as any).ahead }) as { made: number; open: number })
  try {
    await start()
    await run({
      dir, user,
      page: () => on!.page,
      again: async (change) => (await on!.app.close(), change?.(), await start()),
      drawn: () => expect.poll(async () => { const w = await windows(); return w.made > 0 && !w.open }, { timeout: 30_000 }).toBe(true),
      made: async () => (await windows()).made,
      kept: () => { const at = join(user, 'drawn-ahead'); return existsSync(at) ? readdirSync(at).flatMap((d) => readdirSync(join(at, d)).map((f) => join(at, d, f))) : [] },
    })
  } finally {
    await on?.app.close()
    rmSync(root, { recursive: true, force: true, maxRetries: 10 })
  }
}
/** Plays the film from its start to its end, and gives what the Stage got. */
async function play(page: Page): Promise<Shown[]> {
  await page.evaluate(() => {
    ;(window as any).shown.length = 0
    const el = document.getElementById('scrub') as HTMLInputElement
    el.value = '0'
    el.dispatchEvent(new Event('input'))
  })
  await page.keyboard.press('Space')
  // That it plays, not that it does so from pictures: on a slow computer none may be there yet, and the Scenes draw
  await expect.poll(() => page.evaluate(() => Number(document.getElementById('frame-no')!.textContent!.slice(2))), { timeout: 15_000 }).toBeGreaterThan(0)
  await expect(page.locator('#play')).not.toHaveClass(/playing/, { timeout: 20_000 })
  return page.evaluate(() => [...(window as any).shown] as Shown[])
}
/** Which Scenes were seen with which blue. */
const blues = (shown: Shown[]) => {
  const all = new Map<string, Set<number>>()
  for (const { rgb } of shown) {
    const i = kinds.findIndex((_, i) => Math.abs(rgb[0] - red(i)) <= 6)
    const kind = Object.keys(KINDS)[i] ?? `red ${rgb[0]}`
    all.set(kind, (all.get(kind) ?? new Set()).add(Math.abs(rgb[2] - 60) <= 8 ? 60 : Math.abs(rgb[2] - 200) <= 8 ? 200 : rgb[2]))
  }
  return Object.fromEntries([...all].map(([kind, seen]) => [kind, [...seen]]))
}
const each = (blue: number) => Object.fromEntries(Object.keys(KINDS).map((kind) => [kind, [blue]]))

test('opened again, a film that has not changed plays from the pictures of the last time, and nothing is drawn', async () => {
  test.setTimeout(90_000)
  await withFilm(async ({ page, again, drawn, made, kept, dir }) => {
    await drawn()
    await again()
    // Played again when the whole computer stood still for longer than a Scene lasts (1.4 s, seen on CI's Mac): its pictures are there each time or never.
    await expect(async () => {
      const shown = await play(page())
      expect(blues(shown)).toEqual(each(60))
      expect(shown.length).toBeGreaterThan(0.8 * kinds.length * LONG * FPS) // 16 a second at most without
    }).toPass({ timeout: 45_000 })
    expect(await made()).toBe(0) // in none of them
    expect(kept()).toHaveLength(kinds.length)
    expect(readdirSync(dir).filter((f) => /ahead/.test(f))).toEqual([])
  })
})

test('no picture is old when a file a Scene loads was saved while KapeCut was closed: each kind of file', async () => {
  test.setTimeout(120_000)
  await withFilm(async ({ page, again, drawn, dir }) => {
    await drawn()
    await again(() => kinds.forEach((k) => k.put(join(dir, k.file), 200)))
    const soon = blues(await play(page()))
    expect(Object.values(soon).flat().filter((b) => b !== 200)).toEqual([])
    await drawn()
    expect(blues(await play(page()))).toEqual(each(200))
  })
})

test('nor when the Scene itself or a hand edit was; the other Scenes keep theirs, and a record that is broken is drawn again', async () => {
  test.setTimeout(240_000)
  await withFilm(async ({ page, again, drawn, made, dir, kept }) => {
    await drawn()
    await again(() => {
      writeFileSync(join(dir, 's0.html'), kinds[0].page(red(0) + 210)) // another red
      writeFileSync(join(dir, 'edits.json'), JSON.stringify({ version: 1, scenes: { 's1.html': { card: { x: 180 } } } })) // red 50 + 180
    })
    await drawn()
    const reds = [...new Set((await play(page())).map(({ rgb }) => 10 * Math.round(rgb[0] / 10)))]
    expect(reds).toEqual([230, 80, 110, 140, 170, 200])
    expect(await made()).toBe(1)
    await again(() => kept().forEach((f) => truncateSync(f, Math.round(statSync(f).size / 2))))
    await drawn()
    await expect(async () => expect((await play(page())).length).toBeGreaterThan(0.8 * kinds.length * LONG * FPS)).toPass({ timeout: 45_000 }) // again: the computer may have stood still
    // Whole again. A computer that stood still may have closed KapeCut before the last of them was on the disk: that one is drawn once more
    await expect(async () => {
      await again()
      await play(page())
      if (await made()) await drawn()
      expect(await made()).toBe(0)
    }).toPass({ timeout: 90_000 })
  })
})
