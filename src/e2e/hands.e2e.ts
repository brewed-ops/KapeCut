import { expect, test } from '@playwright/test'
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { createServer, type RequestListener } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { delimiter, join, resolve } from 'node:path'
import { fakeAgent } from './fake-agent'
import { launch } from './launch'

// What the AI can do beside its files (ADR 0037), with the stand-in for the AI and a server of the test's own for the web.
const LOGO = '<svg class="logo" viewBox="0 0 40 20" width="80" height="40"><use href="#mark"/></svg><svg style="display:none"><symbol id="mark"><rect class="in" width="40" height="20"/></symbol></svg>'
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')
const HOME = `<!doctype html><title>Coffee</title><meta name="description" content="We roast"><meta property="og:image" content="/share.png"><link rel="icon" href="/icon.png">
<style>body { margin: 0; background: #6b2f1a; color: #ffeedd; font-family: Georgia } .in { fill: #00ff00 }</style>
<header><a href="/">${LOGO}</a></header><h1>Fresh beans</h1><a href="/about">About us</a>
<div style="height: 1500px"></div><p id="late"></p><div style="height: 900px; background: #0000ff"></div>
<script>
  new IntersectionObserver(([e]) => e.isIntersecting && (late.textContent = 'Came in late')).observe(late)
  alert('hello'); open('/popup'); Notification.requestPermission().then((p) => fetch('/asked-' + p))
  const a = Object.assign(document.createElement('a'), { href: '/file.zip', download: 'file.zip' }); document.body.append(a); a.click()
  for (const at of PRIVATE) { fetch(at + '/fetch', { mode: 'no-cors' }).catch(() => {}); new Image().src = at + '/img'; document.body.append(Object.assign(document.createElement('iframe'), { src: at + '/frame' })) }
</script>`

async function withRun(steps: object[], run: (o: { project: string; reached: string[]; answers: () => { isError: boolean; content: { text: string }[] }[]; news: () => Promise<{ kind: string; what?: string; file?: string }[]>; windows: () => Promise<string[]>; colour: (file: string) => Promise<number[]>; size: (file: string) => Promise<object> }) => Promise<unknown>) {
  const reached: string[] = []
  const inside: string[] = [] // what got to this computer by a name or number that is closed
  let port = 0
  const answer: RequestListener = (q, r) => {
    const host = q.headers.host ?? ''
    if (!host.endsWith('.test')) return inside.push(host + q.url), void r.end('private')
    reached.push(host + q.url)
    if (q.url === '/to-private') return void r.writeHead(302, { location: `http://127.0.0.1:${port}/secret` }).end()
    if (q.url === '/slow') return void r.writeHead(200, { 'content-type': 'text/html' }).write('<title>Slow</title><p>There is something')
    if (q.url === '/file.zip') return void r.writeHead(200, { 'content-type': 'application/zip', 'content-disposition': 'attachment' }).end('PK')
    if (q.url === '/logo.png') return void r.writeHead(200, { 'content-type': 'text/plain' }).end(PNG)
    if (q.url !== '/') return void r.writeHead(404).end()
    r.writeHead(200, { 'content-type': 'text/html' }).end(HOME.replace('PRIVATE', JSON.stringify([`http://127.0.0.1:${port}`, `http://localhost:${port}`, `http://[::ffff:127.0.0.1]:${port}`])))
  }
  const server = createServer(answer)
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  port = (server.address() as AddressInfo).port
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'kapecut-hands-')))
  const [project, bin, streams] = ['film', 'bin', 'streams'].map((d) => (mkdirSync(join(root, d)), join(root, d)))
  writeFileSync(join(project, 'project.json'), JSON.stringify({ size: { w: 200, h: 200 }, fps: 30, scenes: [] }))
  writeFileSync(join(streams, 'live.json'), JSON.stringify(steps))
  fakeAgent(bin, resolve('src/main/stand-in-agent.mjs'))
  const { app } = await launch({ project, waitForExport: false, env: { PATH: bin + delimiter + process.env.PATH, STAND_IN: 'live', STAND_IN_STREAMS: streams, KAPECUT_WEB: JSON.stringify({ 'coffee.test': `127.0.0.1:${port}` }) } })
  try {
    // Main's own side of the bridge: which screen starts a Run is another test's
    const ended = app.evaluate(({ ipcMain, BrowserWindow }) => {
      const win = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().startsWith('kapecut://app/index.html'))!
      const send = win.webContents.send.bind(win.webContents)
      const all: any[] = ((globalThis as any).news = [])
      const done = new Promise<void>((over) => (win.webContents.send = (channel: string, ...args: any[]) => (channel === 'agent:news' && (all.push(args[0]), ['done', 'failed'].includes(args[0].kind) && over()), send(channel, ...args))))
      const start = (ipcMain as any)._invokeHandlers.get('agent:start')
      start({ senderFrame: win.webContents.mainFrame, returnValue: undefined }, 'claude', 'Make a film about coffee.test')
      return done
    })
    await ended
    await run({
      project, reached,
      answers: () => readFileSync(join(project, 'hands.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l)),
      news: () => app.evaluate(() => (globalThis as any).news),
      colour: (file) => app.evaluate(({ nativeImage }, path) => { // of a pixel in the middle, red green blue
        const { width, height } = nativeImage.createFromPath(path).getSize()
        const [b, g, r] = nativeImage.createFromPath(path).crop({ x: width / 2, y: height / 2, width: 1, height: 1 }).toBitmap()
        return [r, g, b]
      }, join(project, file)),
      size: (file) => app.evaluate(({ nativeImage }, path) => nativeImage.createFromPath(path).getSize(), join(project, file)),
      windows: () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().map((w) => w.getTitle())),
    })
    expect(inside).toEqual([])
  } finally {
    await app.close()
    server.closeAllConnections()
    server.close()
  }
}

test('the AI opens a page: it gets what is there and a picture of it, and the page gets nothing', async () => {
  await withRun([{ hand: 'open_page', input: { url: 'http://coffee.test/' } }], async ({ project, reached, answers, news, windows, colour, size }) => {
    const [{ isError, content }] = answers()
    const said = content[0].text
    expect(isError, said).toBe(false)
    const read = JSON.parse(/<(page-\w+)>\n([\s\S]*)\n<\/\1>/.exec(said)![2])
    expect(read).toMatchObject({ address: 'http://coffee.test/', title: 'Coffee', says: 'We roast', fonts: ['Georgia'] })
    expect(read.text).toContain('Fresh beans')
    expect(read.text).toContain('Came in late')
    expect(read.colours).toEqual(expect.arrayContaining(['#6b2f1a', '#ffeedd']))
    expect(read.links).toEqual(expect.arrayContaining([{ address: 'http://coffee.test/about', text: 'About us' }]))
    expect(read.pictures).toEqual(expect.arrayContaining([expect.objectContaining({ address: 'http://coffee.test/share.png', kind: 'shared' }), expect.objectContaining({ address: 'http://coffee.test/icon.png', kind: 'icon' })]))
    const [r, , b] = await colour('.kapecut/web/coffee.test-1.jpg') // brown at the top, blue further down
    expect(r).toBeGreaterThan(b + 40)
    const drawn = (await size('.kapecut/web/coffee.test-1.jpg')) as { width: number }
    expect(drawn.width).toBeGreaterThanOrEqual(2048) // sharp; 2560 where the screen has room for it
    const [red, , blue] = await colour('.kapecut/web/coffee.test-3.jpg')
    expect(blue).toBeGreaterThan(red + 150)
    expect((await news()).filter((e) => e.kind === 'does')).toMatchObject([{ what: 'opens', file: 'coffee.test' }])
    expect(reached).not.toContain('coffee.test/popup')
    expect(reached).not.toContain('coffee.test/asked-granted')
    expect(await windows()).not.toContain('KapeCut opens a page')
  })
})
test('a page that sends on to this computer, one of this computer, a file and one that never ends', async () => {
  test.setTimeout(60_000)
  const urls = ['http://coffee.test/to-private', 'http://127.0.0.1:1/x', 'http://coffee.test/file.zip', 'http://unknown.test/', 'http://coffee.test/slow']
  await withRun(urls.map((url) => ({ hand: 'open_page', input: { url } })), async ({ answers }) => {
    const said = answers().map((a) => ({ ok: !a.isError, text: a.content[0].text }))
    expect(said.map((s) => s.ok), JSON.stringify(said)).toEqual([false, false, false, false, true])
    expect(said[0].text).toContain('not on the public internet')
    expect(said[1].text).toContain('not on the public internet')
    expect(said[2].text).toContain('That is a file')
    expect(said[4].text).toContain('There is something')
  })
})

test('files from the web land in from-web, and the AI sees a Scene while the film is half made', async () => {
  test.setTimeout(60_000)
  const scene = (draws: string) => `<!doctype html><canvas id="c" width="200" height="200"></canvas><script>window.TOTAL = 2; window.renderAt = (t) => { const g = document.getElementById('c').getContext('2d'); g.fillStyle = t < 1 ? '#ff0000' : '#0000ff'; g.fillRect(0, 0, 200, 200); g.fillStyle = '#ffffff'; g.fillRect(20 + t * 40, 10, 40, 40); ${draws} }</script>`
  const film = (scenes: string[]) => ({ write: 'project.json', text: JSON.stringify({ size: { w: 200, h: 200 }, fps: 30, scenes }) })
  const steps = [
    { hand: 'open_page', input: { url: 'http://coffee.test/' } },
    { hand: 'save_from_web', input: { url: 'drawn:coffee.test-1', name: 'logo' } },
    { hand: 'save_from_web', input: { url: 'http://coffee.test/logo.png', name: 'photo' } },
    { hand: 'save_from_web', input: { url: 'http://coffee.test/to-private', name: 'secret' } },
    { hand: 'save_from_web', input: { url: 'http://coffee.test/', name: 'page' } },
    { write: 'one.html', text: scene('') },
    { hand: 'see_clip', input: { file: 'one.html', times: [0.5, 1.5] } }, // no Scene is in the film yet
    film(['one.html']),
    { write: 'two.html', text: scene('nowhere.at()') },
    { hand: 'see_clip', input: { file: 'two.html', times: [1] } },
    { hand: 'see_clip', input: { file: 'one.html', times: [1.5] } },
  ]
  await withRun(steps, async ({ answers, news, colour, windows }) => {
    const [, logo, photo, secret, page, first, broken, again] = answers().map((a) => ({ ok: !a.isError, text: a.content[0].text }))
    expect(JSON.parse(logo.text)).toMatchObject({ file: 'from-web/logo.svg', kind: 'svg', w: 80, h: 40 })
    expect(JSON.parse(photo.text)).toMatchObject({ file: 'from-web/photo.png', kind: 'picture', w: 1, h: 1 })
    expect([secret.ok, page.ok]).toEqual([false, false])
    expect(JSON.parse(first.text)).toMatchObject({ seconds: 2, pictures: [{ time: 0.5, file: '.kapecut/see/one-1.jpg' }, { time: 1.5, file: '.kapecut/see/one-2.jpg' }], wrong: [] })
    const [[red], [, , blue]] = [await colour('.kapecut/see/one-1.jpg'), await colour('.kapecut/see/one-2.jpg')]
    expect(Math.min(red, blue)).toBeGreaterThan(200)
    expect(JSON.parse(broken.text)).toMatchObject({ pictures: [], wrong: [expect.stringContaining('nowhere')] })
    expect(JSON.parse(again.text)).toMatchObject({ pictures: [{ file: '.kapecut/see/one-3.jpg' }], wrong: [] })
    const did = (await news()).filter((e) => ['gets', 'sees'].includes(e.what ?? '')).map((e) => `${e.kind} ${e.what} ${e.file}`)
    expect(did.slice(0, 2)).toEqual(['begins gets logo', 'does gets logo'])
    expect(did.filter((d) => d.startsWith('does sees'))).toEqual(['does sees one.html', 'does sees two.html', 'does sees one.html'])
    expect(await windows()).not.toContain('KapeCut checks the film')
  })
})
