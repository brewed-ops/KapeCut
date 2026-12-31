import { expect, test, type Page } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join, resolve } from 'node:path'
import { fakeAgent } from './fake-agent'
import { answerSave, launch } from './launch'

// Soft sounds (ADR 0039): a stand-in AI makes a film whose Scenes say what happens when, and KapeCut puts the sounds in.
type Entry = { file: string; start: number; volume: number; scene?: string }
const scene = (color: string, events: object[]) =>
  `<canvas id="c"></canvas><script>const k = Number(new URLSearchParams(location.search).get('scale')) || 1, c = document.querySelector('#c'), g = c.getContext('2d'); c.width = 108 * k; c.height = 192 * k; window.TOTAL = 3; window.EVENTS = ${JSON.stringify(events)}; window.renderAt = (t) => { g.setTransform(k, 0, 0, k, 0, 0); g.fillStyle = '${color}'; g.fillRect(0, 0, 108, 192); g.fillStyle = '#fff'; g.fillRect(10, 10 + 20 * t, 40, 40); g.font = '80px sans-serif'; g.fillText('tea', 0, 180) }</script>`
const STEPS = [
  { write: 'first-pour.html', text: scene('#6b2f1f', [{ name: 'cup lands', t: 1, kind: 'tap' }]) },
  { write: 'name.html', text: scene('#1f4b6b', [{ name: 'name rests', t: 1, kind: 'bell' }]) },
  { write: 'project.json', text: JSON.stringify({ size: { w: 108, h: 192 }, fps: 30, scenes: ['first-pour.html', 'name.html'] }) },
]
async function withFilm(run: (on: { page: Page; dir: string; out: string }) => Promise<unknown>, before?: (page: Page) => Promise<unknown>) {
  const root = mkdtempSync(join(tmpdir(), 'kapecut-soft-e2e-'))
  const [dir, bin, streams, out] = [join(root, 'Film'), join(root, 'bin'), join(root, 'streams'), join(root, 'out.mp4')]
  for (const d of [dir, bin, streams]) mkdirSync(d)
  fakeAgent(bin, resolve('src/main/stand-in-agent.mjs'))
  writeFileSync(join(streams, 'live.json'), JSON.stringify(STEPS))
  const { app, page } = await launch({ project: dir, waitForExport: false, onLaunch: answerSave(out), env: { PATH: bin + delimiter + process.env.PATH, STAND_IN: 'live', STAND_IN_STREAMS: streams } })
  try {
    await page.getByRole('button', { name: /^From scratch/ }).click({ timeout: 15_000 })
    await page.getByRole('textbox', { name: 'What is your video about?' }).fill('Tea')
    await before?.(page)
    await page.getByRole('button', { name: 'Start', exact: true }).click()
    await expect(page.locator('#run-text')).toContainText(/ready/i, { timeout: 60_000 })
    await run({ page, dir, out })
  } finally {
    await app.close()
    rmSync(root, { recursive: true, force: true, maxRetries: 10 })
  }
}
const audio = (dir: string): Entry[] => JSON.parse(readFileSync(join(dir, 'project.json'), 'utf8')).audio ?? []
/** The loudest of the film between two moments, in dBFS. */
const loud = (file: string, from: number, to: number) => {
  const pcm = execFileSync('ffmpeg', ['-v', 'error', '-nostdin', '-i', file, '-af', `atrim=${from}:${to}`, '-ac', '1', '-f', 's16le', 'pipe:1'], { timeout: 30_000, maxBuffer: 1 << 26 })
  let most = 1
  for (let i = 0; i + 1 < pcm.length; i += 2) most = Math.max(most, Math.abs(pcm.readInt16LE(i)))
  return 20 * Math.log10(most / 32768)
}

test('a film from scratch gets soft sounds on its beats: moved by hand and undone on the Timeline, and in the Export in time', async () => {
  test.setTimeout(120_000)
  await withFilm(async ({ page, dir, out }) => {
    await expect.poll(() => audio(dir)).toEqual([{ file: 'soft-sounds/tap-1.wav', start: 1, volume: 1, scene: 'first-pour.html' }, { file: 'soft-sounds/bell-1.wav', start: 1, volume: 1, scene: 'name.html' }])
    const tap = page.getByRole('button', { name: /^soft-sounds\/tap-1\.wav, a soft sound/ })
    await expect(tap).toBeVisible()
    await expect(page.locator('#export')).toBeEnabled({ timeout: 15_000 })
    // A drag moves it, over the cut it goes with the other clip, and Undo brings it back.
    const drag = async (seconds: number) => {
      let found: Awaited<ReturnType<typeof tap.boundingBox>> = null
      await expect.poll(async () => (found = await tap.boundingBox())).not.toBeNull() // drawn again after an Undo
      const [box, strips] = [found!, (await page.locator('#strips').boundingBox())!]
      const [x, y, second] = [box.x + box.width / 2, box.y + box.height / 2, strips.width / 6]
      await page.mouse.move(x, y)
      await page.mouse.down()
      await page.mouse.move(x + (seconds * second) / 2, y, { steps: 4 })
      await page.mouse.move(x + seconds * second, y, { steps: 4 })
      await page.mouse.up()
    }
    await drag(1)
    await expect.poll(() => audio(dir)[0]).toMatchObject({ scene: 'first-pour.html', start: expect.closeTo(2, 0) })
    await page.locator('body').press('ControlOrMeta+z')
    await expect.poll(() => audio(dir)[0].start).toBe(1)
    await drag(4)
    await expect.poll(() => audio(dir)[0]).toMatchObject({ scene: 'name.html', start: expect.closeTo(2, 0) })
    await page.locator('body').press('ControlOrMeta+z')
    await expect.poll(() => audio(dir)[0]).toMatchObject({ scene: 'first-pour.html', start: 1 })

    await page.locator('#export').click()
    await expect(page.locator('#export-status')).toHaveText('Exported out.mp4', { timeout: 60_000 })
    for (const at of [1, 4]) {
      expect(loud(out, at - 0.5, at - 0.05)).toBeLessThan(-60)
      expect(loud(out, at, at + 0.2)).toBeGreaterThan(-30)
      expect(loud(out, at, at + 0.2)).toBeLessThan(-9)
    }

    // Quieter and taken out by hand: a later change by the AI leaves both as they are.
    await page.getByRole('button', { name: /^soft-sounds\/bell-1\.wav, a soft sound/ }).click()
    await page.getByRole('button', { name: 'Mute', exact: true }).click()
    await expect.poll(() => (audio(dir)[1] as { muted?: boolean }).muted).toBe(true)
    await tap.click()
    await page.getByRole('button', { name: 'Remove', exact: true }).click()
    await expect.poll(() => audio(dir).length).toBe(1)
    const left = audio(dir)
    await page.locator('#ask-text').fill('Make the words bigger')
    await page.locator('#ask-text').press('Enter')
    await expect(page.locator('#run-text')).toContainText('Done: Make the words bigger', { timeout: 30_000 })
    expect(readFileSync(join(dir, 'first-pour.html'), 'utf8')).toContain('107px')
    expect(audio(dir)).toEqual(left)
  })
})

test('No sound is kept with the film, and it gets none', async () => {
  await withFilm(
    async ({ page, dir }) => {
      expect(JSON.parse(readFileSync(join(dir, '.kapecut/brief.json'), 'utf8')).sounds).toBe(false)
      await expect(page.locator('#export')).toBeEnabled({ timeout: 15_000 })
      expect(audio(dir)).toEqual([])
      expect(existsSync(join(dir, 'soft-sounds'))).toBe(false)
    },
    async (page) => {
      const sound = page.getByRole('group', { name: 'Sound', exact: true })
      await expect(sound).toContainText('Soft sounds.')
      await sound.getByRole('button', { name: 'No sound' }).click()
      await expect(sound).toContainText('No sound.')
    },
  )
})
