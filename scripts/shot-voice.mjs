// Screenshots of who speaks a film (ADR 0030). Usage: npm run build && node scripts/shot-voice.mjs [outDir]   (default: test-results/voice)
// Writes, in dark and light, at 1280 x 900 and at 1000 x 600 (-min): line (on the From scratch screen), follow (on the other one), connect (no account yet), voices, refused (a key that is no good any more),
// film (made, with the voice on the Timeline) and change (another voice for it). The AI and the service that speaks are stand-ins; no account is used.
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join, resolve } from 'node:path'
import { fakeAgent } from '../src/e2e/fake-agent.ts'
import { standInVoice } from '../src/main/stand-in-voice.ts'
import { launch } from './launch.mjs'

const out = resolve(process.argv[2] ?? 'test-results/voice')
mkdirSync(out, { recursive: true })
const bin = mkdtempSync(join(tmpdir(), 'kapecut-voice-bin-'))
let dir // of the film at hand, a new one for each launch
fakeAgent(bin, resolve('src/main/stand-in-agent.mjs'))
const voice = await standInVoice()
const run = async (key, does) => {
  dir = mkdtempSync(join(tmpdir(), 'kapecut-voice-film-'))
  const app = await launch(dir, { args: ['--use-mock-keychain'], env: { PATH: bin + delimiter + process.env.PATH, STAND_IN: 'film', KAPECUT_VOICE: JSON.stringify({ address: voice.address, key }) } })
  try {
    const page = await app.firstWindow()
    await page.setViewportSize({ width: 1280, height: 900 })
    await does(page, async (name) => {
      for (const [size, width, height] of [['-min', 1000, 600], ['', 1280, 900]]) {
        await page.setViewportSize({ width, height })
        for (const theme of ['light', 'dark']) {
          await page.evaluate((t) => (document.documentElement.dataset.theme = t), theme)
          await page.waitForTimeout(400)
          await page.screenshot({ path: join(out, `${name}-${theme}${size}.png`) })
        }
      }
      console.log(name)
    })
  } finally {
    await app.close()
  }
}
const begin = async (page, way) => {
  await page.locator('#new').waitFor({ timeout: 15_000 })
  await page.getByRole('button', { name: way }).click()
  await page.locator('#follow').waitFor()
}
try {
  await run(undefined, async (page, all) => {
    await begin(page, /^Follow a video/)
    await all('follow')
    await page.getByRole('button', { name: 'Back' }).click()
    await begin(page, /^From scratch/)
    await page.locator('#brief-notes').fill('Our coffee shop opens on Saturday at 7. First 50 cups are free.')
    await all('line')
    await page.locator('#voice-pick').click()
    await page.locator('#voice-key.connect').waitFor()
    await all('connect')
  })
  await run('an-old-key', async (page, all) => {
    await begin(page, /^From scratch/)
    await page.locator('#voice-pick').click()
    await page.locator('#voice-status', { hasText: 'does not take' }).waitFor()
    await all('refused')
  })
  await run(voice.key, async (page, all) => {
    await begin(page, /^From scratch/)
    await page.locator('#brief-notes').fill('Slow coffee, all day')
    await page.locator('#voice-pick').click()
    await page.getByRole('radio', { name: /^My voice/ }).check()
    await all('voices')
    await page.locator('#voice-use').click()
    for (const file of ['go-on.txt', 'end.txt']) writeFileSync(join(dir, file), '')
    await page.locator('#scratch-start:enabled').click()
    await page.locator('#run-text', { hasText: 'Your film is ready' }).waitFor({ timeout: 60_000 })
    await all('film')
    await page.locator('#menus').getByRole('menuitem', { name: 'Sound', exact: true }).click()
    await page.locator('#menus').getByRole('menuitem', { name: 'Voice...', exact: true }).click()
    await page.getByRole('radio', { name: /^Lily/ }).check()
    await all('change')
  })
} finally {
  await voice.close()
}
