import { expect, test, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join, resolve } from 'node:path'
import { failed } from '../main/agents'
import { fakeAgent } from './fake-agent'
import { launch } from './launch'

// Every error a user can meet between Start and the finished film (#122), on the real screens: one plain sentence and a control that helps. What a
// stand-in can do, it does; what it cannot (an hour of silence, a full disk) main says instead, in its own words. KAPECUT_WALK=<folder> keeps a picture and a
// line of the table for each, played: true for a real one.
const STAND_IN = resolve('src/main/stand-in-agent.mjs')
const WALK = process.env.KAPECUT_WALK
const HARD = /\b(agents?|prompts?|terminal|json|ffmpeg|ffprobe|codex|claude code|cli|path|undefined|null|errno|enoent|h\.264)\b/i

type On = { page: Page; app: ElectronApplication; root: string; dir: string; says: string; met: Met }
/** Holds what is on screen now to the rule and keeps it. at: the sentence. help: the controls that help, by name. */
type Met = (what: string, at: Locator, sentence: string | RegExp, help: { in: Locator; named: string[] }, played?: boolean) => Promise<void>

async function withApp(area: string, o: { way: 'scratch' | 'follow'; standIn: string }, run: (on: On) => Promise<unknown>) {
  const root = mkdtempSync(join(tmpdir(), 'kapecut-errors-'))
  const [dir, bin, says] = ['Film', 'bin', 'says'].map((name) => join(root, name))
  for (const d of [dir, bin, says]) mkdirSync(d)
  fakeAgent(bin, STAND_IN)
  const { app, page } = await launch({ project: dir, waitForExport: false, env: { PATH: bin + delimiter + process.env.PATH, STAND_IN: o.standIn, ...(o.standIn === 'study' && { STAND_IN_DIR: says }) } })
  const met: Met = async (what, at, sentence, help, played = true) => {
    await expect(at, what).toHaveText(sentence, { timeout: 20_000 })
    const said = (await at.innerText()).trim()
    expect(said, what).not.toMatch(HARD)
    for (const name of help.named) await expect(help.in.getByRole('button', { name, exact: true }).first(), what).toBeEnabled()
    if (!WALK) return
    mkdirSync(WALK, { recursive: true })
    const picture = `${area}-${what.replace(/\W+/g, '-')}.png`
    await page.waitForTimeout(400)
    await page.screenshot({ path: join(WALK, picture) })
    writeFileSync(join(WALK, picture.replace('.png', '.row.json')), JSON.stringify({ area, what, sentence: said, buttons: help.named, played, picture }))
  }
  try {
    await page.getByRole('button', { name: o.way === 'scratch' ? /^From scratch/ : /^Follow a video/ }).click({ timeout: 20_000 })
    await run({ page, app, root, dir, says, met })
  } finally {
    await app.close()
    rmSync(root, { recursive: true, force: true, maxRetries: 10 })
  }
}
const send = (app: ElectronApplication, channel: string, news: unknown) => app.evaluate(({ BrowserWindow }, [channel, news]) => BrowserWindow.getAllWindows()[0].webContents.send(channel as string, news), [channel, news])
const pickFile = async ({ app, page }: On, box: string, file: string) => {
  await app.evaluate(({ dialog }, file) => void (dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [file] })) as typeof dialog.showOpenDialog), file)
  await page.locator(`[data-box="${box}"] .drop`).click()
}
const ff = (...args: string[]) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args], { timeout: 60_000 })
const USED_UP = 'Your Claude plan is used up for now. Go on when it is back, or use another AI.'
/** How a run ends, the words of the user's AI for it, and what may be done. */
const ENDS: [play: string, what: string, sentence: string, named: string[]][] = [
  ['crash', 'it broke off', 'Claude stopped before it was done. Press Go on to go on where it was.', ['Go on']],
  ['offline', 'no internet', 'Claude could not reach the internet. Check your connection, then press Go on.', ['Go on']],
  ['used-up', 'plan used up', USED_UP, ['Go on', 'Use another AI']],
  ['hook', 'set up in a way that stops it', 'Claude cannot work with the way it is set up on this computer. Use another AI, or ask the person who looks after this computer.', ['Use another AI', 'Go on']],
  ['old', 'too old', 'This version of Claude is too old for KapeCut. Get the new one, or use another AI.', ['Get the new one', 'Use another AI']],
  ['wrong-plan', 'wrong plan', 'Your Claude account’s plan does not work here. Use another account or another AI.', ['Use another AI']],
  ['no-sign-in', 'signed out', 'Sign in to Claude to go on.', ['Sign in']],
]

test('making the film: every way it can end early', async () => {
  test.setTimeout(180_000)
  await withApp('film', { way: 'scratch', standIn: 'crash' }, async ({ page, app, dir, met }) => {
    const [text, next] = [page.locator('#run-text'), page.locator('#run-next')]
    await page.getByRole('textbox', { name: 'What is your video about?' }).fill('my cat')
    await page.getByRole('button', { name: 'Start', exact: true }).click()
    const again = async (play: string) => {
      writeFileSync(join(dir, 'stand-in.txt'), play)
      const on = next.getByRole('button', { name: 'Go on', exact: true })
      if (await on.isVisible()) return on.click()
      await page.getByRole('button', { name: 'Change where you post it and the size' }).click()
      await page.getByRole('button', { name: /^From scratch/ }).click()
      await page.getByRole('button', { name: 'Start', exact: true }).click()
    }
    for (const [i, [play, what, sentence, named]] of ENDS.entries()) {
      if (i) await again(play)
      // Without an AI the film can be made by hand (ADR 0031).
      const used = sentence === USED_UP
      await met(what, text, used ? `${sentence} You can also make the film yourself.` : sentence, { in: next, named: used ? [...named, 'Go on by hand'] : named })
    }
    await again('done')
    await met('ended without a film', text, 'Claude ended without a film. Press Go on to try once more.', { in: next, named: ['Go on'] })
    await again('hang')
    await page.getByRole('button', { name: 'Stop', exact: true }).click()
    await met('stopped by the user', text, 'Claude was stopped. What it finished is kept.', { in: next, named: ['Go on'] })
    for (const [n, [reason, what, sentence]] of ([['silent', 'says nothing for long', /^Claude said nothing for a long time/], ['not-installed', 'taken off the computer', /^Claude is not installed/]] as const).entries()) {
      await send(app, 'agent:news', { run: 900 + n, n: 0, at: Date.now(), agent: 'claude', kind: 'started' })
      await send(app, 'agent:news', { run: 900 + n, n: 1, at: Date.now(), agent: 'claude', ...failed('claude', reason) })
      await met(what, text, sentence, { in: next, named: ['Go on'] }, false)
    }
  })
})

test('the study: the same ends, and a video that is gone or broken', async () => {
  test.setTimeout(180_000)
  await withApp('study', { way: 'follow', standIn: 'study' }, async (on) => {
    const { page, root, dir, says, met } = on
    const nice = join(root, 'nice.mp4')
    const shot = (colour: string, x: number) => ['-f', 'lavfi', '-i', `color=${colour}:s=180x320:r=30:d=0.8,drawbox=x=${x}:y=60:w=70:h=120:c=white:t=fill`]
    // Each try ends after one more moment, so there are more of them than ways to end.
    ff(...Array.from({ length: 10 }, (_, i) => shot(['red', 'blue', 'green'][i % 3], 10 + 45 * (i % 3))).flat(), '-filter_complex', 'concat=n=10', '-pix_fmt', 'yuv420p', nice)
    // What the box for the video to follow does not take: only a video can be followed.
    ff('-f', 'lavfi', '-i', 'sine=d=1', join(root, 'song.mp4'))
    ff('-f', 'lavfi', '-i', 'color=red:s=64x64:d=0.04', '-frames:v', '1', join(root, 'picture.png'))
    for (const [what, file, why] of [['only sound', 'song.mp4', 'it has only sound, no picture'], ['a picture', 'picture.png', 'it is a picture, not a video']]) {
      await pickFile(on, 'follow', join(root, file))
      await met(`${what} to follow`, page.locator('[data-box="follow"] [role=status]').first(), new RegExp(`${why}\\.$`), { in: page.locator('[data-box="follow"]'), named: [] })
    }
    await pickFile(on, 'follow', nice)
    await expect(page.locator('[data-box="follow"].has:not(.busy)')).toBeVisible({ timeout: 30_000 })
    const [why, acts] = [page.locator('#study-why'), page.locator('.study-acts')]
    const again = async (how: string) => {
      writeFileSync(join(says, 'how.txt'), how)
      const on = acts.getByRole('button', { name: /^(Go on|Try again)$/ })
      if (await on.isVisible()) return on.click()
      await page.locator('#study').getByRole('button', { name: 'Back', exact: true }).click()
      await page.getByRole('button', { name: 'Study the video' }).click()
    }
    for (const [i, [play, what, sentence, named]] of ENDS.entries()) {
      if (i) await again(play)
      else {
        writeFileSync(join(says, 'how.txt'), play)
        await page.getByRole('button', { name: 'Study the video' }).click()
      }
      await met(what, why, sentence, { in: acts, named })
    }
    const file = join(dir, JSON.parse(execFileSync(process.execPath, ['-p', `JSON.stringify(JSON.parse(require('fs').readFileSync(${JSON.stringify(join(dir, '.kapecut/brief.json'))},'utf8')).follow)`], { encoding: 'utf8' })).file)
    writeFileSync(file, 'not a video at all, only words')
    await again('ok')
    await met('the video is broken', why, /cannot be read. Use an MP4, MOV or WebM\.?$/, { in: page.locator('#study'), named: ['Try again', 'Back'] })
    rmSync(file)
    await again('ok')
    await met('the video is gone', why, /is not there any more\. Press Back and add it again\.?$/, { in: page.locator('#study'), named: ['Try again', 'Back'] })
  })
})

test('your files: what cannot be used is named, with why', async () => {
  await withApp('footage', { way: 'scratch', standIn: 'film' }, async (on) => {
    const { page, root, met } = on
    const make = (name: string, text = '') => (writeFileSync(join(root, name), text), join(root, name))
    ff('-f', 'lavfi', '-i', 'color=red:s=64x64:d=1', '-pix_fmt', 'yuv420p', join(root, 'whole.mp4'))
    const half = execFileSync(process.execPath, ['-e', `const f=require('fs');const b=f.readFileSync(${JSON.stringify(join(root, 'whole.mp4'))});process.stdout.write(b.subarray(0,300))`])
    writeFileSync(join(root, 'half.mp4'), half)
    const broken = join(root, 'broken.png')
    writeFileSync(broken, Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.alloc(200)]))
    const [box, says] = [page.locator('[data-box="footage"]'), page.locator('[data-box="footage"] [role=status], [data-box="footage"] [role=alert]').first()]
    for (const [what, file, why] of [
      ['no file for a film', make('list.pdf', 'words'), 'it is not a video, picture, sound or font. Save it as a PNG or JPG, then add that'],
      ['empty', make('empty.mp4'), 'it is empty'],
      ['a broken picture', broken, 'it is broken or not complete'],
      ['a picture that needs another file', make('needs.svg', '<svg xmlns="http://www.w3.org/2000/svg"><image href="https://example.com/a.png"/></svg>'), 'a part of it is in another file. Save it as a PNG, then add that'],
      ['half a file', join(root, 'half.mp4'), 'it is broken or not complete'],
      ['gone', join(root, 'never-there.mp4'), 'it is not there any more'],
    ]) {
      await pickFile(on, 'footage', file)
      await met(what, says, new RegExp(`${why}\\.$`), { in: box, named: [] })
      await expect(box.locator('.drop')).toBeEnabled() // the box itself is the button
    }
  })
})

test('the sign-in, the video tools and the captions: every trouble has its sentence and its button', async () => {
  await withApp('ready', { way: 'scratch', standIn: 'film' }, async ({ page, app, met }) => {
    const dialog = page.locator('#connect-ai')
    for (const [why, title, button] of [
      ['offline', 'No internet', 'Try again'], ['blocked', 'Not allowed here', 'Pick another'], ['full', 'No room left', 'Try again'],
      ['install', 'Not finished', 'Try again'], ['sign-in', 'Not signed in yet', 'Open the page again'], ['wrong-plan', 'This plan does not work here', 'Pick another'],
    ]) {
      await app.evaluate(({ ipcMain }, why) => (ipcMain.removeHandler('connect:begin'), ipcMain.handle('connect:begin', () => why)), why)
      await page.evaluate(() => ((document.title = 'asked'), void (window as any).kapecutConnect({ change: true }).then(() => (document.title = 'answered'))))
      await dialog.getByRole('button', { name: /^Claude/ }).click()
      await expect(dialog.getByRole('heading')).toHaveText(title)
      await met(`sign-in ${why}`, page.locator('#connect-ai-text'), /\.$/, { in: dialog, named: [button, 'Not now'] }, false)
      await dialog.getByRole('button', { name: 'Not now' }).click()
      await expect.poll(() => page.title()).toBe('answered') // its answer comes a moment after it closes
    }
    for (const why of ['offline', 'full', 'blocked', 'failed']) {
      await send(app, 'videoTools:news', { kind: 'problem', why })
      await met(`video tools ${why}`, page.locator('#video-tools-text'), /\.$/, { in: page.locator('#video-tools'), named: ['Try again'] }, false)
    }
    await send(app, 'videoTools:news', { kind: 'stopped' })
    await met('video tools stopped', page.locator('#video-tools-text'), /\.$/, { in: page.locator('#video-tools'), named: ['Get them'] }, false)
    await send(app, 'videoTools:news', { kind: 'ready' })
    const captions = { size: 584, wanted: true, film: true, told: true, waits: true, hearing: null, failed: false, silent: false }
    for (const why of ['offline', 'full', 'blocked', 'failed']) {
      await send(app, 'captions:news', { ...captions, tools: { kind: 'problem', why } })
      await met(`captions ${why}`, page.locator('#captions-line-text'), /\.$/, { in: page.locator('#captions-line'), named: ['Try again'] }, false)
    }
    await send(app, 'captions:news', { ...captions, tools: { kind: 'ready' }, failed: true })
    await met('captions a clip', page.locator('#captions-line-text'), /could not listen to a clip/, { in: page.locator('#captions-line'), named: ['Try again'] }, false)
  })
})

test('a film that broke is mended by the user’s AI, and an Export that fails says what to do', async () => {
  test.setTimeout(180_000)
  await withApp('editor', { way: 'scratch', standIn: 'film' }, async ({ page, app, dir, met }) => {
    await page.getByRole('textbox', { name: 'What is your video about?' }).fill('my cat')
    await page.getByRole('button', { name: 'Start', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Stop', exact: true })).toBeVisible({ timeout: 20_000 })
    for (const go of ['go-on.txt', 'end.txt']) writeFileSync(join(dir, go), '')
    await expect(page.locator('#run-text')).toHaveText(/^Your film is ready/, { timeout: 40_000 })
    const status = page.locator('#export-status')
    const exports = page.getByRole('button', { name: 'Export', exact: true })
    await app.evaluate(({ dialog }, to) => void (dialog.showSaveDialog = (async () => ({ canceled: false, filePath: to })) as typeof dialog.showSaveDialog), join(dir, '..', 'film.mp4'))
    for (const [what, why] of [['disk full', 'the disk is full. Make some room, then export again'], ['cannot write', 'the MP4 could not be written. Export again, or pick another folder'], ['tools do not start', 'the video tools could not be started. Restart KapeCut, then export again']]) {
      await app.evaluate(({ ipcMain }, why) => (ipcMain.removeHandler('export:finish'), ipcMain.handle('export:finish', () => Promise.reject(new Error(why)))), why)
      await exports.click()
      await met(`export ${what}`, status, `Export failed: ${why}`, { in: page.locator('header'), named: ['Export'] }, false)
    }
    const file = join(dir, 'first-pour.html')
    writeFileSync(file, '<canvas id="c" width="1080" height="1920"></canvas><script>window.TOTAL = 2; window.renderAt = () => { throw new Error("cup is not defined") }</script>')
    const error = page.locator('#stage .error')
    await met('a Scene is broken', error.locator('p'), /\.$/, { in: error, named: ['Ask your AI to fix it'] })
    writeFileSync(join(dir, 'project.json'), '{ "name": "Film", ')
    await page.reload()
    await met('the film is broken', error.locator('p'), 'Something in your film is broken, so it cannot be shown as it is now.', { in: error, named: ['Ask your AI to fix it'] })
    await expect(page.locator('#run-bar')).toBeHidden() // no "Your film is ready" under it
    await error.getByRole('button', { name: 'Ask your AI to fix it' }).click()
    await expect(page.locator('#run-text')).toHaveText(/project\.json does not work any more\. Put it right\./, { timeout: 30_000 }) // the stand-in repeats what it was asked
    writeFileSync(file, readFileSync(file, 'utf8').replace('throw new Error("cup is not defined")', ''))
    await expect(error).toBeHidden()
    // A setting no Scene has, written by the AI: the film shows again once a run begins, with nothing for the AI to mend.
    writeFileSync(join(dir, 'project.json'), JSON.stringify({ size: { w: 1080, h: 1920 }, scenes: [{ file: 'first-pour.html', audio: 'gone.wav' }] }))
    await expect(error.locator('p')).toHaveText('Something in your film is broken, so it cannot be shown as it is now.')
    await error.getByRole('button', { name: 'Ask your AI to fix it' }).click()
    await expect(error).toBeHidden({ timeout: 30_000 })
    await expect.poll(() => readFileSync(join(dir, 'project.json'), 'utf8')).not.toContain('gone.wav')
  })
})
