// Screenshots of the editor in the states a visual change must be checked in, not only the happy path.
// Usage: npm run shot:states -- [outDir]   (default: test-results/states). Works on a copy of examples/three-scenes.
// Writes: default.png (with the click.wav Audio lane, its name above the waveform; the narrow viewer's Scene name),
// small-window.png (the minimum window: the Timeline shrinks and scrolls, the picture keeps its room),
// files.png (the Library, one file of each kind), files-copied.png (a tile's path copied: its check), drop-overlay.png (files from disk over the window), export-progress.png
// (the stage paused: "Exporting", play and step off)
// and exported.png (Export filling its button, then done: the amber status), timeline-drop.png (an audio file dragged over the Timeline), notes-done.png (a done Note: check, dimmed; Copy Prompt amber, 2 open),
// notes-done-{light,coffee,glass}.png (the same in Light, Coffee and Glass: its marks on that theme's accent, #125),
// notes-copied.png (Copy Prompt clicked: the toast, the button reads Copied with a check), notes-hidden.png
// (Hide done on), notes-flagged.png (a Note past its shortened Scene), zoomed.png (Timeline zoomed in, mid Scene 2),
// playing.png (Pause showing), muted.png (mute on), broken.png (Scene 2 fails to open, largest usable resolution picked, Export refused,
// with SCENE ERROR and its Copy fix prompt on the stage), scene-error-copied.png (Copy fix prompt clicked: the toast),
// audio-broken.png (a missing Audio file errors on its own lane), many-lanes.png and many-lanes-scrolled.png (12 Audio
// lanes at 1920x1080: the Timeline stops at its cap, then its lanes scrolled to the last),
// narrow.png (15 Scenes: narrow strips, a full Scenes grid), notes-long.png (15 Notes: the list scrolls, Copy
// Prompt stays at the foot), note-pop.png (a point Note's popover open at its Mark), stroke-draft.png (a pencil stroke
// waiting for its text), notes.png (a done point Note, a span across a cut, a stroke: Frame marks and Timeline markers),
// span-flagged.png (Scenes re-ordered to b, c, a: the span moved with a.html and is flagged, its cut is gone),
// hand-lost.png (a save from outside took hand edits: which, Keep it, Put mine back),
// setup.png and setup-files.png (Set-up state: an empty folder, then four files copied in), prompt-copied.png (Connect
// your agent clicked: the "Prompt copied" toast), agent-active.png and agent-active-narrow.png (the Agent's handshake lands:
// the pill turns active, Connect reads "copy again"; again at 1024 px wide), settings-narrow.png (Settings open at 1024 px,
// one recent Project), settings-{general,appearance,setup,updates}-{dark,light,coffee,glass}.png (each Settings section in each theme),
// settings-update-{off,idle,checking,latest,available,downloading,ready,out,error}.png (each Update status, as main sends it;
// out is the Mac's),
// default-{light,coffee,glass}.png (the editor in Light, Coffee and Glass; Glass shot hidden shows no desktop behind it). default.png opens with a handshake: idle pill.
// scene-delete-hover.png (a Scene tile's trash on hover) and scene-delete-confirm.png (its confirm, then cancelled).
// setup-window.png and setup-window-pass.png (the Setup window: ffmpeg, an Agent and the skill missing, then all set),
// setup-window-prompt.png and setup-window-prompt-copied.png (an Agent found, ffmpeg missing: Copy Prompt beside
// Re-check, then clicked: its toast), setup-window-stale.png (all pass, the skill copy edited: the notice),
// setup-window-mac.png (a Mac with nothing installed: Homebrew first, Run on each row).
// menu-{file,edit,scene,sound,crew}.png, menu-file-{light,coffee,glass}.png, menu-small.png (the minimum window) and
// menu-empty.png (no Project: greyed): the window menus (#67), File and Sound with a list open.
// guide.png, guide-min.png and guide-keys.png (a first launch: the Guide opens by itself; at the minimum window; its keys), empty-editor.png
// (the Guide closed: the empty editor's model warning line), guide-{light,coffee,glass}.png (the Guide from the Crew menu).
// markers.png, volume.png (a sound picked: its volume line and points), joins.png (a dip picked, its window), stage-edit.png (a Part
// picked, its times changed by hand) and range.png (In and Out set, Loop on): editing on the Timeline and the Stage (#109).
// silences.png (the pauses found, one left in), silences-cut.png (out, each to put back), cut-out.png (the still and its question),
// cut-out-done.png and next-ai.png (Settings: who goes on when an AI is used up). Settings > Brand has a script of its own: shot-brand.mjs.
import { execFileSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { runnerImport } from 'vite'
import { wav } from '../src/e2e/wav.ts'
import { standInSpeech } from '../src/main/stand-in-speech.ts'
import { launch } from './launch.mjs'


const out = resolve(process.argv[2] ?? 'test-results/states')
mkdirSync(out, { recursive: true })
const dir = mkdtempSync(join(tmpdir(), 'kapecut-states-'))
const userData = mkdtempSync(join(tmpdir(), 'kapecut-shot-'))
const exportDir = mkdtempSync(join(tmpdir(), 'kapecut-shot-out-')) // the MP4 goes outside the Project
cpSync(resolve('examples/three-scenes'), dir, { recursive: true })
// The Agent's handshake: the Agent status pill shows connected.
const handshake = (folder) => {
  mkdirSync(join(folder, '.kapecut'), { recursive: true })
  writeFileSync(join(folder, '.kapecut', 'agent.json'), JSON.stringify({ version: 1, connected: new Date().toISOString() }))
}
handshake(dir) // opened with it: idle
// A copy button writes the system clipboard: give back what the user had on it.
const keepClipboard = async (app, copy) => {
  const had = await app.evaluate(({ clipboard }) => clipboard.readText())
  try {
    await copy()
  } finally {
    await app.evaluate(({ clipboard }, text) => clipboard.writeText(text), had)
  }
}
// Opens a window menu, and the list of one of its items.
const openMenu = async (page, menu, list) => {
  await page.locator('#menus').getByRole('menuitem', { name: menu, exact: true }).click()
  if (list) await page.locator('#menus').getByRole('menuitem', { name: list, exact: true }).hover()
  await page.waitForTimeout(100)
}
const pick = async (page, menu, name) => {
  await openMenu(page, menu)
  await page.locator('#menus').getByRole('menuitem', { name, exact: true }).click()
}
const closeMenu = (page) => page.locator('#menus').getByRole('menuitem', { name: 'File', exact: true }).press('Escape')
const shoot = async (page, name) => (await page.screenshot({ path: join(out, `${name}.png`) }), console.log(join(out, `${name}.png`)))
// Mid-animation is not a state: wait until the element's transitions (and its children's) have run out.
const settled = (page, selector) => page.locator(selector).evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished.catch(() => {})))) // a cancelled one rejects

// The Setup window: an empty PATH and a home whose skill is another one (setup-window.png), as a missing tool no longer opens it (#113, #121),
// then PATH back, Update skill pressed and its question answered (setup-window-pass.png).
const bare = mkdtempSync(join(tmpdir(), 'kapecut-home-bare-'))
mkdirSync(join(bare, '.claude', 'skills', 'kapecut'), { recursive: true })
writeFileSync(join(bare, '.claude', 'skills', 'kapecut', 'SKILL.md'), 'an older one')
const pathKey = Object.keys(process.env).find((k) => k.toUpperCase() === 'PATH') ?? 'PATH' // Windows spells it Path
const gate = await launch('', { env: { USERPROFILE: bare, HOME: bare, [pathKey]: '' } })
try {
  const page = await gate.firstWindow()
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.locator('#setup li[data-check="skill"].opt').waitFor({ timeout: 30_000 })
  await page.waitForTimeout(1000) // fonts settle
  await shoot(page, 'setup-window')
  await gate.evaluate((_e, path) => void (process.env.PATH = path), process.env.PATH)
  await gate.evaluate(({ dialog }) => void (dialog.showMessageBox = async () => ({ response: 0, checkboxChecked: false })))
  await page.getByRole('button', { name: 'Update skill' }).click()
  await page.locator('#setup-status', { hasText: 'All set' }).waitFor({ timeout: 15_000 })
  await shoot(page, 'setup-window-pass')
} finally {
  await gate.close()
}
// Only ready-env's dummy Agent on PATH: ffmpeg missing, so Copy Prompt shows (setup-window-prompt.png), then its click
// (setup-window-prompt-copied.png).
// shortcut: off Windows main appends Homebrew's dirs to PATH, so a brew ffmpeg hides this state (and setup-window.png's
// ffmpeg row): only Windows shoots it and the next one.
if (process.platform === 'win32') {
  const agentOnly = await launch('', { env: { KAPECUT_TOOLS_SOURCE: '{"none":true}', [pathKey]: process.env.KAPECUT_DUMMY_BIN } })
  try {
    const page = await agentOnly.firstWindow()
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.locator('#setup-prompt:not([hidden])').waitFor({ timeout: 30_000 })
    await page.waitForTimeout(1000) // fonts settle
    await shoot(page, 'setup-window-prompt') // also warms capture: a window's first shot took 3 s, past the toast's HOLD
    await keepClipboard(agentOnly, async () => {
      await page.locator('#setup-prompt').click()
      await page.locator('#toast', { hasText: 'Prompt copied' }).waitFor()
      await shoot(page, 'setup-window-prompt-copied')
    })
  } finally {
    await agentOnly.close()
  }

  // The same empty PATH as a Mac sees it (navigator.platform faked, main finds no brew on Windows): Homebrew first, then
  // the brew rows, each with Run (setup-window-mac.png).
  const mac = await launch('', { env: { KAPECUT_TOOLS_SOURCE: '{"none":true}', [pathKey]: '' } })
  try {
    const page = await mac.firstWindow()
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.addInitScript(() => Object.defineProperty(navigator, 'platform', { get: () => 'MacIntel' }))
    await page.reload()
    await page.locator('#setup li[data-check="brew"]').waitFor({ timeout: 30_000 })
    await page.waitForTimeout(1000) // fonts settle
    await shoot(page, 'setup-window-mac')
  } finally {
    await mac.close()
  }
}

// Every check passing but the skill copy edited: the once-a-launch notice over the editor (setup-window-stale.png).
const staleHome = mkdtempSync(join(tmpdir(), 'kapecut-home-stale-'))
cpSync(resolve('skills/kapecut'), join(staleHome, '.claude', 'skills', 'kapecut'), { recursive: true })
writeFileSync(join(staleHome, '.claude', 'skills', 'kapecut', 'SKILL.md'), 'my own edit')
const stale = await launch('', { env: { USERPROFILE: staleHome, HOME: staleHome } })
try {
  const page = await stale.firstWindow()
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.locator('#setup li[data-check="skill"].opt').waitFor({ timeout: 30_000 })
  await page.waitForTimeout(1000) // fonts settle
  await shoot(page, 'setup-window-stale')
} finally {
  await stale.close()
}

// Set-up state: an empty folder (setup.png), then files copied in from outside (setup-files.png).
const empty = mkdtempSync(join(tmpdir(), 'kapecut-setup-'))
const setUp = await launch(empty, { userData })
try {
  const page = await setUp.firstWindow()
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.locator("#new [data-way='agent']").click({ timeout: 30_000 }) // past the screens of a new Project
  await page.locator('.set-up').waitFor({ timeout: 30_000 })
  await page.waitForTimeout(1000) // fonts settle
  await shoot(page, 'setup')
  for (const f of ['logo.png', 'brief.pdf', 'voice.wav', 'Geist-Black.woff2']) writeFileSync(join(empty, f), f)
  await page.locator('#file-list li[data-file="voice.wav"]').waitFor({ timeout: 15_000 })
  await page.waitForTimeout(300)
  await shoot(page, 'setup-files')
  await keepClipboard(setUp, async () => {
    await page.getByRole('button', { name: 'Connect my AI program' }).click()
    await page.locator('#toast').waitFor()
  })
  await shoot(page, 'prompt-copied')
  handshake(empty)
  await page.locator('#agent-status[data-s="active"]').waitFor({ timeout: 15_000 })
  await settled(page, '#agent-status')
  await page.locator('#toast').waitFor({ state: 'hidden' })
  await shoot(page, 'agent-active')
  await page.setViewportSize({ width: 1024, height: 768 })
  await page.waitForTimeout(300)
  await shoot(page, 'agent-active-narrow')
  await pick(page, 'File', 'Settings...')
  await page.locator('#encoder b').first().waitFor({ state: 'attached' })
  await settled(page, '#settings-panel')
  await shoot(page, 'settings-narrow')
} finally {
  await setUp.close()
}

// A first launch (#27): the Guide opens by itself over the empty editor (guide.png, guide-min.png at the minimum
// window), then the empty editor with its model warning line (empty-editor.png).
const first = await launch('', { env: { KAPECUT_GUIDE_SEEN: '' } })
try {
  const page = await first.firstWindow()
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.locator('#stage .error .model-warning').waitFor({ timeout: 30_000 })
  await page.locator('#guide-panel[open]').waitFor({ timeout: 15_000 })
  await page.waitForTimeout(1000) // fonts settle
  await settled(page, '#guide-panel')
  await shoot(page, 'guide')
  await page.setViewportSize({ width: 1000, height: 600 })
  await page.waitForTimeout(300)
  await shoot(page, 'guide-min')
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.getByRole('tab', { name: 'Keys' }).click()
  await shoot(page, 'guide-keys')
  await page.locator('#guide-close').click()
  await page.locator('#guide-panel').waitFor({ state: 'hidden' })
  await shoot(page, 'empty-editor')
  await openMenu(page, 'File')
  await shoot(page, 'menu-empty')
} finally {
  await first.close()
}

// Editing on the Timeline and the Stage (#109), on a film with a sound, markers, joins and Parts, one changed by hand.
const editDir = mkdtempSync(join(tmpdir(), 'kapecut-shot-film-'))
const editScene = (bg) => `<!doctype html><canvas id="c" width="1920" height="1080"></canvas><script src="kc-parts.js"></script><script>
const g = document.getElementById('c').getContext('2d')
window.TOTAL = 4
window.renderAt = kcParts([
  { id: 'card', lane: 'layout', label: 'card', from: 0, x: 240, y: 270, w: 1440, h: 540, color: '#f4ecd8', ease: 'settle' },
  { id: 'title', lane: 'type', text: 'Fresh bread', from: 0.5, to: 3, x: 620, y: 410, w: 680, h: 130, size: 110, color: '#201c18', ease: 'pop' },
], (t, { card, title }) => {
  g.fillStyle = '${bg}'; g.fillRect(0, 0, 1920, 1080)
  g.fillStyle = card.color; g.fillRect(card.x, card.y, card.w, card.h)
  if (title.on) { g.fillStyle = title.color; g.font = 'bold ' + title.size + 'px sans-serif'; g.textBaseline = 'middle'; g.fillText(title.text, title.x, title.y + title.h / 2) }
})</script>`
for (const [file, bg] of [['bread.html', '#b5541c'], ['cup.html', '#7fa08c'], ['end.html', '#201c18']]) writeFileSync(join(editDir, file), editScene(bg))
cpSync(resolve('skills/kapecut/kc-parts.js'), join(editDir, 'kc-parts.js'))
// A tone that swells, long enough to hold points.
writeFileSync(join(editDir, 'music.wav'), wav(8, (i) => Math.sin(i / 4) * 24000 * Math.sin(i / 3000) ** 2))
writeFileSync(join(editDir, 'edits.json'), JSON.stringify({ version: 1, scenes: { 'bread.html': { title: { from: 1 } } } }))
writeFileSync(join(editDir, 'project.json'), JSON.stringify({
  name: 'bakery', size: { w: 1920, h: 1080 }, fps: 30,
  scenes: ['bread.html', { file: 'cup.html', join: { kind: 'push', length: 1 } }, { file: 'end.html', join: { kind: 'dip', length: 0.6, color: '#c8502a' } }],
  markers: [{ time: 2, name: 'Drop' }, { time: 6 }, { time: 9.5, name: 'Logo' }],
  audio: [{ file: 'music.wav', start: 1, fadeIn: 1, points: [{ time: 2.5, volume: 0.9 }, { time: 4, volume: 0.3 }] }],
}))
const edit = await launch(editDir)
try {
  const page = await edit.firstWindow()
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.locator('#export:enabled').waitFor({ timeout: 30_000 })
  await page.locator('#lanes .lane > svg').waitFor()
  const seek = (t) => page.locator('#scrub').evaluate((el, t) => (Object.assign(el, { step: 'any', value: String(t) }), el.dispatchEvent(new Event('input'))), t)
  const state = async (name) => (await page.waitForTimeout(400), await shoot(page, name)) // the panels have been drawn anew
  await seek(2)
  await state('markers')
  await page.locator('#lanes .lane').click({ position: { x: 60, y: 7 } })
  await state('volume')
  await page.keyboard.press('Escape')
  await page.locator('#joins > [data-at="2"] > .bar').click()
  await page.locator('#controls-title', { hasText: 'Transition' }).waitFor()
  await state('joins')
  await page.keyboard.press('Escape')
  await page.locator('#part-lanes button', { hasText: 'Fresh bread' }).first().click()
  await state('stage-edit')
  await page.keyboard.press('Escape')
  for (const [t, key] of [[3, 'i'], [7, 'o']]) (await seek(t), await page.keyboard.press(key))
  await page.keyboard.press('Shift+L')
  await state('range')
} finally {
  await edit.close()
}

// A clip of somebody who talks, with two pauses (#135) and a background to take away (ADR 0033), both with stand-ins: a red box is the person.
const talkDir = mkdtempSync(join(tmpdir(), 'kapecut-shot-talk-'))
for (const d of ['footage', '.kapecut']) mkdirSync(join(talkDir, d))
const [{ module: cutOut }, { module: pages }] = await Promise.all(['cut-out', 'page'].map((n) => runnerImport(resolve(`src/main/${n === 'page' ? 'own-page' : 'stand-in-cut-out'}.ts`))))
execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', "aevalsrc='0.4*sin(2*PI*440*t)*(between(t,0.9,3)+between(t,4.4,6.6)+between(t,8,9.4))':d=10:s=48000", '-filter_complex', 'color=#8fb8a0:s=360x640:r=30:d=10[g];color=red:s=150x420:r=30:d=10[p];[g][p]overlay=x=60+8*t:y=220', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-an', join(talkDir, 'footage/talk.mp4'), '-map', '0:a', join(talkDir, 'footage/talk.voice.flac')])
const talk = { file: 'footage/talk.mp4', width: 360, height: 640, seconds: 10 }
writeFileSync(join(talkDir, '.kapecut/footage.json'), JSON.stringify({ version: 1, clips: [{ ...talk, voice: 'footage/talk.voice.flac', name: 'talk.mp4' }] }))
writeFileSync(join(talkDir, 'talk.html'), pages.ownPage(talk, 'talk', { w: 1080, h: 1920 }))
cpSync(resolve('skills/kapecut/kc-parts.js'), join(talkDir, 'kc-parts.js'))
writeFileSync(join(talkDir, 'project.json'), JSON.stringify({ name: 'talk', size: { w: 1080, h: 1920 }, fps: 30, scenes: ['talk.html'], audio: [{ file: 'footage/talk.voice.flac', scene: 'talk.html', part: 'clip', start: 0, volume: 1, soft: true }] }))
const standIns = await Promise.all([standInSpeech(undefined, true), cutOut.standInCutOut()])
const talking = await launch(talkDir, { env: Object.assign({}, ...standIns.map((s) => s.env)) })
try {
  const page = await talking.firstWindow()
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.locator('#export:enabled').waitFor({ timeout: 30_000 })
  const press = (name) => page.getByRole('button', { name, exact: true }).click()
  await page.locator('#strips > *').first().click()
  await press('Cut out the speaker')
  await page.locator('#cut-out-still').waitFor({ timeout: 60_000 })
  await settled(page, '#cut-out')
  await shoot(page, 'cut-out')
  await page.locator('#cut-out-go').click()
  await page.locator('#cut-out-line-text', { hasText: 'is cut out' }).waitFor({ timeout: 60_000 })
  await page.waitForTimeout(500)
  await shoot(page, 'cut-out-done')
  await page.locator('#cut-out-line-do').click()
  await page.locator('#strips > *').first().click()
  await press('Cut the silences')
  await press('Get it')
  await page.locator('#silence-marks button').nth(1).click({ timeout: 30_000 })
  await page.mouse.move(0, 0)
  await page.waitForTimeout(400)
  await shoot(page, 'silences')
  await press('Cut them out')
  await page.locator('#silences', { hasText: 'Taken out of this clip' }).waitFor()
  await page.waitForTimeout(500)
  await shoot(page, 'silences-cut')
  await pick(page, 'File', 'Settings...')
  await page.getByRole('switch', { name: 'The next AI goes on' }).click()
  for (const button of [/^Add ChatGPT/, /^Add Google/]) await page.locator('#next-ai').getByRole('button', { name: button }).click({ timeout: 15_000 })
  await page.locator('#next-ai').scrollIntoViewIfNeeded()
  await settled(page, '#settings-panel')
  await shoot(page, 'next-ai')
} finally {
  await talking.close()
  await Promise.all(standIns.map((s) => s.close()))
}

writeFileSync(join(userData, 'recent-projects.json'), JSON.stringify([dir])) // Settings lists a recent Project
const app = await launch(dir, { userData })
try {
  const page = await app.firstWindow()
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.locator('#export:enabled').waitFor({ timeout: 30_000 }) // every Scene has opened
  await page.waitForTimeout(500) // fonts and the ResizeObserver fit settle
  const shot = (name) => shoot(page, name)
  await shot('default')
  // A big window.
  await page.setViewportSize({ width: 1903, height: 1015 })
  await page.waitForTimeout(300)
  await shot('sketch-1903')
  // The minimum window (#52): the Timeline shrinks and scrolls, the picture keeps its room.
  await page.setViewportSize({ width: 1000, height: 600 })
  await page.waitForTimeout(300)
  await shot('small-window')
  await openMenu(page, 'File', 'Export size')
  await shot('menu-small')
  await closeMenu(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.waitForTimeout(300)
  // Settings (#114): each section, in Dark, Light, Coffee and Glass, and the editor in each but Dark.
  const settingsShots = async (theme) => {
    for (const section of ['General', 'Setup', 'Updates', 'Appearance']) { // ends on Appearance: its radios pick the theme, and it reopens there
      await page.getByRole('dialog', { name: 'Settings' }).getByRole('navigation').getByRole('button', { name: section }).click()
      await shot(`settings-${section.toLowerCase()}-${theme}`)
    }
  }
  await pick(page, 'File', 'Settings...')
  await page.locator('#encoder b').first().waitFor({ state: 'attached' })
  await settled(page, '#settings-panel')
  await settingsShots('dark')
  // Each Update status (#138), sent as main sends it: one platform cannot reach both the Mac's and the others'.
  await page.getByRole('dialog', { name: 'Settings' }).getByRole('navigation').getByRole('button', { name: 'Updates' }).click()
  for (const status of [
    { state: 'off' },
    { state: 'idle' },
    { state: 'checking' },
    { state: 'latest' },
    { state: 'available', version: '9.9.9' },
    { state: 'downloading', version: '9.9.9', percent: 42 },
    { state: 'ready', version: '9.9.9' },
    { state: 'out', version: '9.9.9' },
    { state: 'error', message: 'Cannot find latest.yml in the latest release artifacts (https://github.com/brewed-ops/KapeCut/releases/download/v9.9.9/latest.yml): HttpError: 404' },
  ]) {
    await app.evaluate(({ BrowserWindow }, s) => BrowserWindow.getAllWindows()[0].webContents.send('updates:status', s), status)
    await page.locator('#update-text', { hasText: /./ }).waitFor()
    await page.waitForTimeout(100)
    await shot(`settings-update-${status.state}`)
  }
  for (const theme of ['Light', 'Coffee', 'Glass']) {
    const name = theme.toLowerCase()
    await page.getByRole('dialog', { name: 'Settings' }).getByRole('navigation').getByRole('button', { name: 'Appearance' }).click()
    await page.getByRole('radio', { name: theme }).check()
    await page.locator(`html[data-theme="${name}"]`).waitFor({ state: 'attached' })
    await settingsShots(name)
    await page.keyboard.press('Escape')
    await settled(page, '#settings-panel')
    await page.locator('#settings-panel').waitFor({ state: 'hidden' })
    await shot(`default-${name}`)
    await openMenu(page, 'File', 'Export size')
    await shot(`menu-file-${name}`)
    await closeMenu(page)
    await pick(page, 'Crew', 'Guide') // guide-{light,coffee,glass}.png (#27)
    await settled(page, '#guide-panel')
    await shot(`guide-${name}`)
    await page.keyboard.press('Escape')
    await page.locator('#guide-panel').waitFor({ state: 'hidden' })
    await pick(page, 'File', 'Settings...')
  }
  await page.getByRole('radio', { name: 'Dark' }).check() // the later shots as before, Settings on General
  await page.getByRole('dialog', { name: 'Settings' }).getByRole('navigation').getByRole('button', { name: 'General' }).click()
  await page.keyboard.press('Escape')
  await page.locator('#settings-panel').waitFor({ state: 'hidden' })

  // The window menus (#67).
  for (const [menu, list] of [['File', 'Recent Projects'], ['Edit'], ['Scene'], ['Sound', 'Add audio at the playhead'], ['Crew']]) {
    await openMenu(page, menu, list)
    await shot(`menu-${menu.toLowerCase()}`)
    await closeMenu(page)
  }
  await page.mouse.move(0, 0)

  // Deleting a Scene (#17): a tile's trash on hover, then the confirm naming it; cancelled, so the later shots keep b.html.
  await page.locator('#scene-list > li').nth(1).hover()
  await page.locator('#scene-list > li').nth(1).locator('button').first().focus() // shows the trash too: on a Mac the hover alone did not land here
  await page.waitForTimeout(200)
  await shot('scene-delete-hover')
  await page.getByRole('button', { name: 'Delete Scene b.html' }).click()
  await settled(page, '#delete-scene')
  await shot('scene-delete-confirm')
  await page.getByRole('button', { name: 'Cancel' }).click()
  await page.mouse.move(0, 0)

  // Removing a recent Project (#18): File > Remove from Recent Projects, then the warning; cancelled, so the list stays.
  await openMenu(page, 'File', 'Remove from Recent Projects')
  await page.getByRole('menu', { name: 'Remove from Recent Projects', exact: true }).getByRole('menuitem').first().click()
  await settled(page, '#remove-recent')
  await shot('recent-remove-warn')
  await page.locator('#remove-recent-cancel').click()
  await page.mouse.move(0, 0)

  // The Library: one of each kind beside click.wav, then an audio file dragged over the Timeline (the drop line at 3 s).
  mkdirSync(join(dir, 'img'))
  for (const [f, body] of [['img/logo.png', 'png'], ['Geist-Black.woff2', 'font'], ['intro.mp4', 'mp4'], ['lines.json', '{}']]) writeFileSync(join(dir, f), body)
  await page.locator('#file-list li[data-file="lines.json"]').waitFor({ timeout: 15_000 })
  await page.locator('#export:enabled').waitFor({ timeout: 30_000 }) // a new file may be used by any Scene: they reload
  await page.waitForTimeout(500)
  await shot('files')
  await page.getByRole('button', { name: 'Copy the path lines.json' }).click()
  await page.waitForTimeout(300)
  await shot('files-copied')
  await page.evaluate(() => (document.getElementById('files-status').textContent = '')) // the later shots as before
  // Files from disk over the window: the drop overlay, settled (#81).
  const dragFiles = (type) =>
    page.evaluate((type) => {
      const dt = new DataTransfer()
      dt.items.add(new File(['x'], 'x.txt'))
      document.body.dispatchEvent(new DragEvent(type, { dataTransfer: dt, bubbles: true, cancelable: true }))
    }, type)
  await dragFiles('dragover')
  await page.waitForTimeout(700)
  await shot('drop-overlay')
  await dragFiles('dragleave')
  // Export running (the button fills by scaleX, the stage says the preview is paused), then done (the status turns amber).
  await app.evaluate(({ dialog }, filePath) => (dialog.showSaveDialog = async () => ({ canceled: false, filePath })), join(exportDir, 'out.mp4'))
  await page.locator('#export').click()
  await page.locator('#export-progress:not([hidden])').waitFor({ timeout: 30_000 })
  await shot('export-progress')
  await page.locator('#export-status.done').waitFor({ timeout: 60_000 })
  await shot('exported')
  await page.locator('#export-status').evaluate((el) => (Object.assign(el, { textContent: '', className: 'eyebrow' }), (document.getElementById('export-show').hidden = true))) // later shots keep the header as before
  await page.evaluate(() => {
    const [item, trackEl, over] = ['#file-list li[data-file="click.wav"]', '#tl-track', '#tl-scroll'].map((s) => {
      const el = document.querySelector(s)
      if (!el) throw new Error(`${s} missing from the page`)
      return el
    })
    const dt = new DataTransfer()
    item.dispatchEvent(new DragEvent('dragstart', { dataTransfer: dt, bubbles: true }))
    const track = trackEl.getBoundingClientRect()
    over.dispatchEvent(new DragEvent('dragover', { dataTransfer: dt, bubbles: true, cancelable: true, clientX: track.left + track.width / 2, clientY: track.top + 60 }))
  })
  await shot('timeline-drop')
  await page.evaluate(() => document.dispatchEvent(new DragEvent('dragend')))

  // Notes: Claude marks Note 1 done live (a check, dimmed), the filter hides it, then c.html is cut to 1 s so Note 3 is flagged.
  const T = '2026-11-23T10:00:00.000Z'
  const noteJson = (n, text, scene, sceneTime, time, done, point) =>
    ({ n, text, done, scene, sceneTime, time, frame: Math.round(time * 30), point, created: T, updated: T })
  writeFileSync(join(dir, 'notes.json'), JSON.stringify({ version: 1, next: 4, notes: [
    noteJson(1, 'Bigger headline', 'a.html', 0.5, 0.5, true, { x: 540, y: 700 }),
    noteJson(2, 'Warmer background, less blue in the shadows', 'a.html', 0.5, 0.5, false, { x: 300, y: 1400 }),
    noteJson(3, 'Hold the last line longer', 'c.html', 1.5, 5.5, false, { x: 540, y: 1200 }),
  ] }))
  await page.locator('#your-crew').click()
  await page.getByRole('tab', { name: 'Notes', exact: true }).click()
  await page.locator('#note-list .pin.done').waitFor({ timeout: 15_000 })
  await page.locator('#note-list .jump').first().click()
  await page.waitForTimeout(300)
  await shot('notes-done')
  // The same Notes in Light, Coffee and Glass, then back to Dark with Settings on General, so the later shots stay as they were.
  const nav = (section) => page.getByRole('dialog', { name: 'Settings' }).getByRole('navigation').getByRole('button', { name: section }).click()
  const pickTheme = async (name) => {
    await pick(page, 'File', 'Settings...')
    await nav('Appearance')
    await page.getByRole('radio', { name }).check()
    await page.locator(`html[data-theme="${name.toLowerCase()}"]`).waitFor({ state: 'attached' })
  }
  const closeSettings = async () => {
    await page.keyboard.press('Escape')
    await settled(page, '#settings-panel')
    await page.locator('#settings-panel').waitFor({ state: 'hidden' })
  }
  for (const theme of ['Light', 'Coffee', 'Glass']) {
    await pickTheme(theme)
    await closeSettings()
    await shot(`notes-done-${theme.toLowerCase()}`)
  }
  await pickTheme('Dark')
  await nav('General')
  await closeSettings()
  await keepClipboard(app, async () => {
    await page.getByRole('button', { name: /^Copy Prompt/ }).click()
    await page.locator('#toast').waitFor()
  })
  await page.locator('#copy-prompt .ok').evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished.catch(() => null))) /* a cancelled one rejects */) // its check has popped in
  await shot('notes-copied')
  await page.locator('#toast').waitFor({ state: 'hidden' }) // later shots stay as they were
  await page.locator('#hide-done').click()
  await shot('notes-hidden')
  await page.locator('#hide-done').click()
  const c = readFileSync(join(dir, 'c.html'), 'utf8')
  writeFileSync(join(dir, 'c.html'), c.replace('TOTAL = 2', 'TOTAL = 1'))
  await page.locator('#note-list li.flagged').waitFor({ timeout: 15_000 })
  await page.waitForTimeout(500)
  await shot('notes-flagged')
  writeFileSync(join(dir, 'c.html'), c)
  await page.locator('#note-list li.flagged').waitFor({ state: 'detached', timeout: 15_000 })
  // The later states are shot without Notes, as before this state existed. The user owns the list, so delete them in it.
  for (let left = 3; left > 0; left--) {
    await page.locator('#note-list .del').first().click()
    await page.locator('#note-list li').nth(left - 1).waitFor({ state: 'detached', timeout: 15_000 })
  }
  await page.locator('#notes-empty').waitFor({ timeout: 15_000 })
  await page.locator('#scrub').evaluate((el) => ((el.value = '0'), el.dispatchEvent(new Event('input'))))

  await page.locator('#zoom-in').click()
  await page.getByRole('button', { name: /b\.html/ }).click()
  await page.keyboard.press('ArrowRight')
  await page.waitForTimeout(300)
  await shot('zoomed')

  const zoomedAt = await page.locator('#scrub').inputValue()
  await page.keyboard.press('Space')
  await page.waitForTimeout(400) // the play icon's cross-fade settles
  await shot('playing')
  await page.keyboard.press('Space')
  await page.locator('#scrub').evaluate((el, t) => ((el.value = t), el.dispatchEvent(new Event('input'))), zoomedAt) // later shots as before

  await page.locator('#mute').click()
  await page.waitForTimeout(400)
  await shot('muted')

  // Notes: a stroke on the Frame, a done point, a span crossing the a/b cut, markers on the Timeline.
  const marks = page.locator('#marks')
  const onFrame = async (x, y) => {
    const r = await marks.boundingBox()
    return [r.x + x * r.width, r.y + y * r.height]
  }
  const onTimeline = async (f) => {
    const r = await page.locator('#tl-track').boundingBox()
    const s = await page.locator('#strips').boundingBox()
    return [r.x + f * r.width, s.y + s.height / 2]
  }
  const note = async (said) => {
    await page.locator('#note-pop textarea').fill(said)
    await page.keyboard.press('Enter')
    await page.locator('#note-pop').waitFor({ state: 'hidden' }) // saved
  }
  // The popover has grown open from its Mark (#79): shot settled, never mid-spring.
  const popOpen = () => page.locator('#note-pop:not([hidden])').evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished.catch(() => null))) /* a cancelled one rejects */)
  await page.locator('#zoom-fit').click()
  await page.keyboard.press('n')
  await page.mouse.click(...(await onFrame(0.7, 0.2)))
  await popOpen()
  await shot('note-pop')
  await note('Smaller')
  await page.keyboard.press('n')
  await page.mouse.move(...(await onTimeline(0.25)))
  await page.mouse.down()
  await page.mouse.move(...(await onTimeline(0.45)))
  await page.mouse.up()
  await note('Slower here')
  await page.keyboard.press('p')
  await page.mouse.move(...(await onFrame(0.2, 0.4)))
  await page.mouse.down()
  for (let i = 1; i <= 12; i++) await page.mouse.move(...(await onFrame(0.2 + i * 0.05, 0.4 + Math.sin(i / 2) * 0.1)))
  await page.mouse.up()
  await popOpen()
  await shot('stroke-draft')
  await note('Follow this path')
  await page.waitForFunction(() => document.querySelectorAll('#note-list li').length === 3)
  const notesFile = join(dir, 'notes.json')
  const file = JSON.parse(readFileSync(notesFile, 'utf8'))
  file.notes[0].done = true
  writeFileSync(notesFile, JSON.stringify(file))
  await page.locator('#note-list .edit').last().click() // a save picks up Claude's done flag (numbers start after the deleted 1 to 3)
  await note('Follow this path, slower')
  await page.locator('#note-lane .marker.done').waitFor()
  await page.waitForTimeout(300)
  await shot('notes')

  const projectFile = join(dir, 'project.json')
  const original = readFileSync(projectFile, 'utf8')
  writeFileSync(projectFile, JSON.stringify({ ...JSON.parse(original), scenes: ['b.html', 'c.html', 'a.html'] }))
  await page.locator('#note-list li.flagged').waitFor({ timeout: 15_000 })
  await page.waitForTimeout(500)
  await shot('span-flagged')
  writeFileSync(projectFile, original)
  await page.locator('#note-list li.flagged').waitFor({ state: 'detached', timeout: 15_000 })

  // Strips (ADR 0013): trimmed, sped up, held, off, and one its Scene got too short for.
  const b = { file: 'b.html' }
  writeFileSync(projectFile, JSON.stringify({ ...JSON.parse(original), scenes: [{ file: 'a.html', to: 1.2 }, { ...b, speed: 1.5 }, { file: 'c.html', off: true }, { ...b, hold: 1, length: 0.8 }, { ...b, from: 1, to: 9 }] }))
  await page.locator('#strips .badge').waitFor({ timeout: 15_000 })
  await page.waitForTimeout(500)
  await shot('strips')
  writeFileSync(projectFile, original)
  await page.locator('#strips .badge').waitFor({ state: 'detached', timeout: 15_000 })
  // A split by hand that the next save drops (#105): the line that says so, over the Lanes.
  const playhead = (to) => page.locator('#scrub').evaluate((el, to) => { const was = el.value; el.value = to; el.dispatchEvent(new Event('input')); return was }, to)
  const before = await playhead('1')
  await page.keyboard.press('ControlOrMeta+b')
  for (let i = 0; i < 50 && JSON.parse(readFileSync(projectFile, 'utf8')).scenes.length === 3; i++) await page.waitForTimeout(100)
  writeFileSync(projectFile, original)
  await page.locator('#hand-lost').waitFor({ timeout: 15_000 })
  await page.waitForTimeout(300)
  await shot('hand-lost')
  await page.getByRole('button', { name: 'Keep it' }).click()
  await page.locator('#hand-lost').waitFor({ state: 'hidden' })
  await playhead(before) // the later shots as before

  // 12 Audio files, one lane each, at 1080p (#56): the Timeline stops at its cap and scrolls, the viewer keeps the rest.
  const sfx = Array.from({ length: 12 }, (_, i) => `sfx-${i}.wav`)
  for (const f of sfx) cpSync(join(dir, 'click.wav'), join(dir, f))
  writeFileSync(projectFile, JSON.stringify({ ...JSON.parse(original), audio: sfx.map((file, i) => ({ file, start: i * 0.4 })) }))
  await page.locator('#lanes > div').nth(11).waitFor({ timeout: 15_000 })
  await page.setViewportSize({ width: 1920, height: 1080 })
  await page.waitForTimeout(500)
  await shot('many-lanes')
  await page.locator('#tl-scroll').evaluate((el) => { el.scrollTop = el.scrollHeight })
  await page.waitForTimeout(300)
  await shot('many-lanes-scrolled')
  await page.setViewportSize({ width: 1440, height: 900 })
  writeFileSync(projectFile, original)
  await page.locator('#lanes > div').nth(1).waitFor({ state: 'detached', timeout: 15_000 })
  for (const f of sfx) rmSync(join(dir, f), { recursive: true, force: true, maxRetries: 10 }) // the later shots' Library as before; retries need recursive

  writeFileSync(join(dir, 'b.html'), '<canvas id="c" width="300" height="300"></canvas><script>window.TOTAL=2;window.renderAt=()=>{}</script>')
  await page.locator('#strips .badge').waitFor({ timeout: 15_000 })
  await page.locator('#zoom-fit').click()
  await page.locator('#resolution').selectOption((await page.locator('#resolution option:not([disabled])').last().getAttribute('value')) ?? '')
  await page.locator('#export').click() // refused before any save dialog: a long status beside the picker
  await page.waitForTimeout(300)
  await shot('broken')
  // broken.png has that Scene on the stage: its SCENE ERROR's Copy fix prompt (#26) clicked.
  await keepClipboard(app, async () => {
    await page.getByRole('button', { name: 'Copy fix prompt' }).click()
    await page.locator('#toast').waitFor()
    await shot('scene-error-copied')
  })
  await page.locator('#toast').waitFor({ state: 'hidden' })

  const audio = [{ file: 'click.wav', start: 0, volume: 0.6 }, { file: 'gone.wav', start: 2 }]
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ name: 'Three Scenes', size: { w: 1080, h: 1920 }, fps: 30, scenes: ['a.html', 'b.html', 'c.html'], audio }))
  await page.locator('#lanes .badge').waitFor({ timeout: 15_000 })
  await page.waitForTimeout(300)
  await shot('audio-broken')

  const scenes = Array.from({ length: 15 }, (_, i) => 'abc'[i % 3] + '.html')
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ name: 'Narrow', size: { w: 1080, h: 1920 }, fps: 30, scenes }))
  await page.locator('#strips > div').nth(14).waitFor({ timeout: 15_000 })
  await page.waitForTimeout(1500) // every Scene page reloads its thumbnail
  await shot('narrow')

  // A list longer than the window: Claude adds 12 Notes past `next`; the list scrolls, Copy Prompt stays at the foot.
  const long = JSON.parse(readFileSync(notesFile, 'utf8'))
  for (let i = 0; i < 12; i++) long.notes.push(noteJson(long.next + i, `Long list Note ${i + 1}`, 'a.html', 0.5, 0.5, false, { x: 540, y: 700 }))
  long.next += 12
  writeFileSync(notesFile, JSON.stringify(long))
  await page.locator('#note-list li').nth(long.notes.length - 1).waitFor({ timeout: 15_000 })
  await shot('notes-long')
} finally {
  await app.close()
}
