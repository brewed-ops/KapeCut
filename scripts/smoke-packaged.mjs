// Smoke test of the packaged app on Windows or macOS (npm run dist first): a home with another skill -> Setup says
// so -> Update skill copies it out of the package -> Home opens examples/hello
// -> the Connect prompt points at the packaged SKILL.md -> shot in each theme. Usage: npm run smoke:packaged
// Another build, as one for this Mac's processor alone: node scripts/smoke-packaged.mjs <path to the .app or .exe>
// shortcut: Windows and macOS only; Linux CI would need a virtual display.
import { execFileSync } from 'node:child_process'
import { setTimeout as wait } from 'node:timers/promises'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { launch } from './launch.mjs'

// electron-builder unpacks to win-unpacked, or mac-universal holding the .app
const given = process.argv[2]
const exe = resolve(given ? (given.endsWith('.app') ? join(given, 'Contents/MacOS/KapeCut') : given) : process.platform === 'darwin' ? 'release/mac-universal/KapeCut.app/Contents/MacOS/KapeCut' : 'release/win-unpacked/KapeCut.exe')
const home = process.env.HOME // ready-env points HOME and USERPROFILE at the same temp home
writeFileSync(join(home, '.claude', 'skills', 'kapecut', 'SKILL.md'), 'an older one') // what still opens the Setup window: a missing Agent or tool does not (#113, #121)
const userData = mkdtempSync(join(tmpdir(), 'kapecut-pkg-'))
// A packaged app takes no Project and no "the Guide was seen" from the environment (src/main/switches.ts): they are where a user's own would be.
writeFileSync(join(userData, 'recent-projects.json'), JSON.stringify([resolve('examples/hello')]))
writeFileSync(join(userData, 'settings.json'), JSON.stringify({ version: 2, guideSeen: true }))
writeFileSync(join(userData, 'updates.json'), JSON.stringify({ used: JSON.parse(readFileSync('package.json', 'utf8')).version })) // no What's new over the editor
const ok = (cond, what) => console.log(cond ? 'PASS' : 'FAIL', what) || cond || (process.exitCode = 1)

const app = await launch('', { userData, exe })
const had = await app.evaluate(({ clipboard }) => clipboard.readText()) // given back at the end
try {
  // The runner is Apple silicon, so only the binary itself shows the Intel half is there (#16)
  if (process.platform === 'darwin' && !given) ok(execFileSync('lipo', ['-archs', exe], { encoding: 'utf8' }).trim().split(' ').sort().join(' ') === 'arm64 x86_64', 'the Mac app runs on Intel and Apple silicon')
  const page = await app.firstWindow()
  ok((await app.evaluate(({ app }) => app.isPackaged)), 'runs as the packaged app')
  const update = page.getByRole('button', { name: 'Update skill' })
  await update.waitFor({ timeout: 15_000 })
  ok(true, 'Setup shows Update skill for another skill')
  await app.evaluate(({ dialog }) => void (dialog.showMessageBox = async () => ({ response: 0, checkboxChecked: false })))
  await update.click()
  await page.locator('#setup').waitFor({ state: 'hidden', timeout: 15_000 })
  ok(readFileSync(join(home, '.claude', 'skills', 'kapecut', 'SKILL.md'), 'utf8') === readFileSync('skills/kapecut/SKILL.md', 'utf8'), 'Update skill copied SKILL.md from the package')
  // The real video tools, fetched and tried on the sample out of the package (ADR 0044)
  const ready = join(userData, 'ready.json')
  for (let i = 0; i < 300 && !existsSync(ready); i++) await wait(1000)
  ok(existsSync(ready), `the video tools came and read the sample (${existsSync(ready) ? readFileSync(ready, 'utf8') : await page.locator('#ready').innerText()})`)
  await page.locator('#home-films .film .open').first().click() // KapeCut opens on Home
  await page.locator('#export').waitFor({ state: 'visible', timeout: 15_000 })
  await page.locator('#export:not([disabled])').waitFor({ timeout: 15_000 })
  ok(true, 'editor opened examples/hello, Export enabled')
  await page.locator('#menus').getByRole('menuitem', { name: 'Crew', exact: true }).click()
  await page.locator('#menus').getByRole('menuitem', { name: 'Connect my AI program' }).click()
  await page.locator('#toast').waitFor({ timeout: 5_000 })
  const skill = join(await app.evaluate(({ app }) => app.getAppPath()), 'skills', 'kapecut', 'SKILL.md')
  const first = (await app.evaluate(({ clipboard }) => clipboard.readText())).split('\n')[0]
  ok(first.includes(`\`${skill}\``) && existsSync(skill), `the Connect prompt points at the packaged SKILL.md (${first})`)
  mkdirSync('.scratch', { recursive: true })
  for (const theme of ['dark', 'light', 'coffee', 'glass']) {
    // Through Settings, as a user picks it (the page's bridge is taken once, by the app)
    await page.locator('#menus').getByRole('menuitem', { name: 'File', exact: true }).click()
    await page.locator('#menus').getByRole('menuitem', { name: 'Settings...', exact: true }).click()
    await page.locator('#settings-panel nav button[data-section="appearance"]').click()
    await page.locator(`input[name="theme"][value="${theme}"]`).click()
    await page.keyboard.press('Escape')
    await page.waitForTimeout(800) // the panel shrinks shut
    await page.screenshot({ path: `.scratch/packaged-${process.platform}-${theme}.png` })
  }
} catch (e) {
  ok(false, String(e))
} finally {
  await app.evaluate(({ clipboard }, text) => clipboard.writeText(text), had).catch(() => {})
  await app.close()
}
