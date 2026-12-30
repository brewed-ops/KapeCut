import { expect, test } from '@playwright/test'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join, resolve } from 'node:path'
import { launch } from './launch'

// KapeCut checks the film the AI changed in a hidden window of its own (ADR 0021), so nothing of it is felt in the editor.
const STAND_IN = resolve('src/main/stand-in-agent.mjs')
const page = (body: string) => `<!doctype html><canvas id="c" width="1080" height="1920"></canvas><script>
const g = document.getElementById('c').getContext('2d')
window.TOTAL = 2
window.renderAt = (t) => { g.fillStyle = '#234'; g.fillRect(0, 0, 1080, 1920); g.fillStyle = '#fff'; g.font = '80px sans-serif'; ${body} }
</script>`
/** Takes 150 ms for each picture, but only where it is checked. */
const SLOW = `if (location.search.includes('look=')) for (const end = performance.now() + 150; performance.now() < end; );`

test('the check says which Scene it is at and finds what is wrong, while the editor never waits for a picture', async () => {
  const root = mkdtempSync(join(tmpdir(), 'kapecut-look-e2e-'))
  const [dir, bin] = ['Film', 'bin'].map((n) => join(root, n))
  for (const d of [join(dir, '.kapecut'), bin]) mkdirSync(d, { recursive: true })
  if (process.platform === 'win32') writeFileSync(join(bin, 'claude.cmd'), `@ECHO off\r\n"${process.execPath}" "${STAND_IN}" %*\r\n`)
  else (writeFileSync(join(bin, 'claude'), `#!/bin/sh\nexec "${process.execPath}" "${STAND_IN}" "$@"\n`), chmodSync(join(bin, 'claude'), 0o755))
  writeFileSync(join(dir, '.kapecut', 'brief.json'), JSON.stringify({ version: 1, way: 'scratch', notes: 'coffee' }))
  writeFileSync(join(dir, 'first-pour.html'), page(`${SLOW} g.fillText('Half of this is out', 200, 600)`))
  writeFileSync(join(dir, 'spills.html'), page(`if (!t && location.search.includes('look=')) console.error('the cup is gone'); g.fillText('Fine', 200, 600)`))
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ name: 'Pour', size: { w: 1080, h: 1920 }, fps: 30, scenes: ['first-pour.html', 'spills.html'] }))
  const { app, page: editor } = await launch({ project: dir, env: { PATH: bin + delimiter + process.env.PATH } })
  try {
    await app.evaluate(({ BrowserWindow }) => {
      const contents = BrowserWindow.getAllWindows()[0].webContents
      const [send, at] = [contents.send.bind(contents), ((globalThis as any).at = [] as unknown[])]
      contents.send = (channel, ...news) => (channel === 'agent:look' && at.push(news[0]), send(channel, ...news))
    })
    await editor.evaluate(() => {
      // How long the editor stood still, each time. Not from 'longtask': a hidden window on a Mac may report none.
      const stood = ((window as any).stood = [] as number[])
      const { port1, port2 } = new MessageChannel()
      let was = performance.now()
      port1.onmessage = () => {
        const now = performance.now()
        stood.push(Math.round(now - was))
        was = now
        setTimeout(() => port2.postMessage(0), 4)
      }
      port2.postMessage(0)
    })
    const box = editor.getByRole('textbox', { name: 'Ask for a change' })
    await box.fill('put it at the edge')
    await box.press('Enter')
    await expect.poll(() => existsSync(join(dir, 'looks.jsonl')), { timeout: 30_000 }).toBe(true)
    const [look] = readFileSync(join(dir, 'looks.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l).look)
    expect(look.scenes).toMatchObject([{ scene: 'first-pour.html', faults: [expect.stringMatching(/^past: .*goes out of the picture/)] }, { scene: 'spills.html', faults: ['broken: the cup is gone'] }])
    expect(await app.evaluate(() => (globalThis as any).at.slice(0, 2))).toEqual([{ file: 'first-pour.html', n: 1, of: 2 }, { file: 'spills.html', n: 2, of: 2 }])
    // Waiting for the pictures would be once for each of them. One pause may be the computer's own: GitHub's Mac had one of 218 ms.
    const stood = await editor.evaluate(() => (window as any).stood as number[])
    expect(stood.length).toBeGreaterThan(100)
    expect(stood.filter((ms) => ms >= 150).length, stood.filter((ms) => ms >= 50).join()).toBeLessThanOrEqual(1)
    // Nothing of it is left once it is done.
    await expect(editor.locator('#run-text')).toHaveText(/^Done/, { timeout: 30_000 })
    await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length), { timeout: 30_000 }).toBe(1) // the one that draws for Play goes too, once it is done
  } finally {
    await app.close()
    rmSync(root, { recursive: true, force: true, maxRetries: 10 })
  }
})

test('a Scene that makes each letter soft for every picture is told to the AI as heavy to play', async () => {
  test.setTimeout(180_000) // a computer without a graphics card draws each of these pictures for over a second
  const root = mkdtempSync(join(tmpdir(), 'kapecut-heavy-e2e-'))
  const [dir, bin] = ['Film', 'bin'].map((n) => join(root, n))
  for (const d of [join(dir, '.kapecut'), bin]) mkdirSync(d, { recursive: true })
  if (process.platform === 'win32') writeFileSync(join(bin, 'claude.cmd'), `@ECHO off\r\n"${process.execPath}" "${STAND_IN}" %*\r\n`)
  else (writeFileSync(join(bin, 'claude'), `#!/bin/sh\nexec "${process.execPath}" "${STAND_IN}" "$@"\n`), chmodSync(join(bin, 'claude'), 0o755))
  writeFileSync(join(dir, '.kapecut', 'brief.json'), JSON.stringify({ version: 1, way: 'scratch', notes: 'coffee' }))
  writeFileSync(join(dir, 'first-pour.html'), page(`g.fillText('Half of this is out', 200, 600); g.filter = 'blur(4px)'; for (let i = 0; i < 40; i++) g.fillText('o', 100 + (i % 10) * 60, 900 + 90 * Math.floor(i / 10)); g.filter = 'none'`))
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ name: 'Pour', size: { w: 1080, h: 1920 }, fps: 30, scenes: ['first-pour.html'] }))
  const { app, page: editor } = await launch({ project: dir, env: { PATH: bin + delimiter + process.env.PATH } })
  try {
    const box = editor.getByRole('textbox', { name: 'Ask for a change' })
    await box.fill('put it at the edge')
    await box.press('Enter')
    const file = join(dir, 'looks.jsonl')
    await expect.poll(() => existsSync(file), { timeout: 120_000 }).toBe(true)
    const { scenes } = JSON.parse(readFileSync(file, 'utf8').split('\n')[0]).look
    expect(scenes[0].notes).toContainEqual(expect.stringMatching(/^Heavy to play: it draws 40 things with `filter`/))
  } finally {
    await app.close()
    rmSync(root, { recursive: true, force: true, maxRetries: 10 })
  }
})
