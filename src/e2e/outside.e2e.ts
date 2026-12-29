import { expect, test, type Page } from '@playwright/test'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launch } from './launch'

// Scenes load only files of the Project, and get no camera, microphone or anything else of the computer (ADR 0024).
const DRAWS = "window.TOTAL = 1; window.renderAt = () => { const g = document.getElementById('c').getContext('2d'); g.fillStyle = '#00ff00'; g.fillRect(0, 0, 200, 200) }"
const page_ = (head: string, script: string) => `<!doctype html>${head}<canvas id="c" width="200" height="200"></canvas><script>${DRAWS};${script}</script>`

async function withScene(html: (address: string) => string, run: (page: Page, reached: string[]) => Promise<unknown>, waitForExport: boolean) {
  const reached: string[] = []
  const server = createServer((q, r) => (reached.push(q.url!), r.writeHead(200, { 'access-control-allow-origin': '*' }).end('x')))
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  const dir = mkdtempSync(join(tmpdir(), 'kapecut-outside-'))
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ size: { w: 200, h: 200 }, fps: 30, scenes: ['one.html'] }))
  writeFileSync(join(dir, 'own.js'), 'window.own = 7')
  writeFileSync(join(dir, 'one.html'), html(`http://127.0.0.1:${(server.address() as AddressInfo).port}`))
  const { app, page } = await launch({ project: dir, waitForExport })
  try {
    await run(page, reached)
  } finally {
    await app.close()
    server.close()
    rmSync(dir, { recursive: true, force: true, maxRetries: 10 })
  }
}

test('a Scene that needs something from the internet says so in plain words, and nothing leaves', () =>
  withScene(
    (at) =>
      page_(
        `<link rel="stylesheet" href="${at}/font.css"><script src="${at}/lib.js"></script>`,
        `fetch('${at}/fetch', { method: 'POST', body: 'notes', mode: 'no-cors' }).catch(() => {}); navigator.sendBeacon('${at}/beacon', 'x'); new Image().src = '${at}/img'
         const f = document.createElement('iframe'); f.src = '${at}/frame'; document.body.append(f)
         const form = Object.assign(document.createElement('form'), { method: 'post', action: '${at}/form', target: 'x' }); document.body.append(form); form.submit()`,
      ),
    async (page, reached) => {
      await expect(page.locator('#stage .error p')).toContainText('This Scene needs something from the internet (127.0.0.1:', { timeout: 15_000 })
      await expect(page.locator('#stage .error p')).toContainText('KapeCut opens only files that are in the Project')
      expect(await page.evaluate(() => fetch('/project/one.html').then((r) => r.headers.get('content-security-policy')))).toContain("default-src 'self'")
      // A frame of a Scene cannot be sent to another address either.
      await page.evaluate((to) => void (document.querySelector('iframe')!.contentWindow!.location.href = to), await page.evaluate(() => /http:[^"]+/.exec(document.querySelector('iframe')!.contentDocument!.documentElement.outerHTML)![0]))
      await page.waitForTimeout(1000)
      expect(reached).toEqual([])
    },
    false,
  ))

test('what Scenes use still works: files of the Project, scripts in the page, eval, a worker, WASM, data and blob addresses', () =>
  withScene(
    () =>
      page_(
        '<style>#c { color: rgb(1, 2, 3) }</style><script src="own.js"></script>',
        `window.got = {}
         const png = document.createElement('canvas').toDataURL()
         window.ready = (async () => {
           got.own = window.own
           got.style = getComputedStyle(document.getElementById('c')).color
           got.eval = new Function('return eval("1 + 1")')()
           got.worker = await new Promise((r, no) => { const w = new Worker(URL.createObjectURL(new Blob(['postMessage(5)']))); w.onmessage = (e) => r(e.data); w.onerror = no })
           got.wasm = !!(await WebAssembly.instantiate(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0])))
           for (const src of [png, URL.createObjectURL(await (await fetch(png)).blob())]) await Object.assign(new Image(), { src }).decode()
           got.pictures = 2
           // With a real camera or microphone Chromium may never answer: that is not given either.
           const given = (what) => Promise.race([what.then(() => true, () => false), new Promise((r) => setTimeout(r, 2000, false))])
           got.given = [await given(navigator.mediaDevices.getUserMedia({ video: true, audio: true })), await given(navigator.clipboard.readText())]
           got.asks = [Notification.permission, (await navigator.permissions.query({ name: 'geolocation' })).state]
         })()`,
      ),
    async (page) => {
      await expect(page.locator('#stage .error')).toHaveCount(0)
      const got = await page.evaluate(() => (document.querySelector('iframe')!.contentWindow as any).got)
      expect(got).toEqual({ own: 7, style: 'rgb(1, 2, 3)', eval: 2, worker: 5, wasm: true, pictures: 2, given: [false, false], asks: ['denied', 'denied'] })
    },
    true,
  ))
