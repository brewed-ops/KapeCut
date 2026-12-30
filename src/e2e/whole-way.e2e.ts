import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, delimiter, join, resolve } from 'node:path'
import { standInSpeech } from '../main/stand-in-speech'
import { answerSave, launch } from './launch'
import { native, pick } from './menu'

// Both ways in, from the first start to an exported film (#122), with the stand-ins: no account, nothing real. On every screen: no word a person who
// never made a film cannot know. KAPECUT_WALK=<folder> keeps a picture of each.
const STAND_IN = resolve('src/main/stand-in-agent.mjs')
const WALK = process.env.KAPECUT_WALK
const HARD = /\b(agents?|prompts?|terminal|json|ffmpeg|ffprobe|codex|claude code|cli)\b/i

type On = { page: Page; app: ElectronApplication; dir: string; says: string; out: string; put: (file: string, text?: string) => void; seen: (name: string) => Promise<void> }

/** All a person reads or hears on the page now: text, names, titles and what stands in empty fields. The JSON view of the study is one the owner asked for. */
const words = (page: Page) =>
  page.evaluate(() => {
    const said: string[] = []
    const own = (el: Element) => el.closest('#study .study-tabs, #study pre, #files-path, #project')
    for (const el of document.querySelectorAll<HTMLElement>('body *')) {
      if (own(el) || !el.checkVisibility({ visibilityProperty: true })) continue
      for (const n of el.childNodes) if (n.nodeType === 3 && n.textContent!.trim() && !['SCRIPT', 'STYLE'].includes(el.tagName)) said.push(n.textContent!.trim())
      for (const a of ['title', 'aria-label', 'aria-description', 'placeholder', 'data-label', 'aria-valuetext']) if (el.getAttribute(a)) said.push(el.getAttribute(a)!)
    }
    return said
  })

// got.json is what the stand-in noted: no AI writes that.
async function plain(app: ElectronApplication, page: Page, where: string) {
  const menus = (await Promise.all(['File', 'Edit', 'Scene', 'Sound', 'Crew'].map((m) => native(app, m)))).flat().map((i) => i.label)
  expect([...(await words(page)), ...menus].filter((t) => HARD.test(t.replaceAll(/\bg?o?t\.json\b/g, ''))), where).toEqual([])
}

/** A computer with one stand-in AI, a clip that speaks and a video to follow, from a first start: nothing is open. */
async function walk(way: string, standIn: string, run: (on: On) => Promise<unknown>) {
  const root = mkdtempSync(join(tmpdir(), 'kapecut-walk-'))
  const [videos, bin, userData, says] = ['videos', 'bin', 'user', 'says'].map((name) => join(root, name))
  for (const d of [videos, bin, says]) mkdirSync(d)
  if (process.platform === 'win32') writeFileSync(join(bin, 'claude.cmd'), `@ECHO off\r\n"${process.execPath}" "${STAND_IN}" %*\r\n`)
  else (writeFileSync(join(bin, 'claude'), `#!/bin/sh\nexec "${process.execPath}" "${STAND_IN}" "$@"\n`), chmodSync(join(bin, 'claude'), 0o755))
  const ff = (...args: string[]) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args], { timeout: 60_000 })
  const shot = (colour: string, x: number) => ['-f', 'lavfi', '-i', `color=${colour}:s=270x480:r=30:d=0.8,drawbox=x=${x}:y=90:w=110:h=190:c=0xf3e3c8:t=fill`]
  ff(...shot('0x6b2f1f', 20), ...shot('0x27443c', 90), ...shot('0xe0b04a', 140), '-filter_complex', 'concat=n=3', '-pix_fmt', 'yuv420p', join(root, 'nice.mp4'))
  ff('-f', 'lavfi', '-i', 'gradients=s=270x480:r=30:d=5:c0=0x27443c:c1=0xd98c4a:speed=0.02', '-f', 'lavfi', '-i', 'sine=d=5:f=300', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', join(root, 'my-shop.mp4'))
  const speech = await standInSpeech()
  const out = join(root, 'film.mp4')
  const { app, page } = await launch({
    userData,
    waitForExport: false,
    onLaunch: answerSave(out),
    env: { ...speech.env, KAPECUT_GUIDE_SEEN: '', PATH: bin + delimiter + process.env.PATH, STAND_IN: standIn, ...(standIn === 'study' && { STAND_IN_DIR: says }) },
  })
  let n = 0
  const dir = join(videos, 'KapeCut', 'New video')
  const seen = async (name: string) => {
    await plain(app, page, name)
    if (!WALK) return
    mkdirSync(WALK, { recursive: true })
    await page.waitForTimeout(500) // what fades in is there
    await page.screenshot({ path: join(WALK, `${way}-${String(++n).padStart(2, '0')}-${name}.png`) })
  }
  try {
    await app.evaluate(({ app }, videos) => app.setPath('videos', videos), videos)
    await run({ page, app, dir, says, out, seen, put: (file, text = '') => writeFileSync(join(dir, file), text) })
  } finally {
    await app.close()
    await speech.close()
    rmSync(root, { recursive: true, force: true, maxRetries: 10 })
  }
}
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' })
const drop = async ({ page, app, dir }: On, box: string, file: string) => {
  await app.evaluate(({ dialog }, file) => void (dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [file] })) as typeof dialog.showOpenDialog), join(dir, '..', '..', '..', file))
  await page.locator(`[data-box="${box}"] .drop`).click()
  await expect(page.locator(`[data-box="${box}"].has:not(.busy)`)).toBeVisible({ timeout: 30_000 })
}
/** From the first start to the question how to begin. */
async function first({ page, seen }: On) {
  await expect(page.locator('#guide-panel')).toBeVisible({ timeout: 20_000 })
  await seen('guide')
  await page.keyboard.press('Escape')
  await expect(page.locator('#ask-bar')).toBeHidden() // no film to change yet
  await seen('first start')
  await button(page, 'New project').click()
  await expect(page.locator('#new')).toBeVisible({ timeout: 15_000 })
  await seen('where will you post it')
}
/** From Start to the film as a file. */
async function film(on: On) {
  const { page, seen, put, dir, out } = on
  await expect(button(page, 'Stop')).toBeVisible({ timeout: 30_000 })
  await expect(page.locator('.set-up h2')).toHaveText('Making your film.')
  await seen('making')
  // Start takes an earlier plan away before the AI begins, so one written too soon goes with it (a slow computer): written until it shows.
  await expect(async () => {
    put('.kapecut/plan.json', JSON.stringify({ version: 1, scenes: [{ file: 'first-pour.html', seconds: 2, says: 'The first cup' }, { file: 'end.html', seconds: 3, says: 'Opening day' }] }))
    await expect(page.locator('#to-come-first > li')).toHaveCount(2, { timeout: 3000 })
  }).toPass({ timeout: 30_000 })
  await seen('what is to come')
  put('go-on.txt')
  await expect(page.locator('#scene-list > li')).toHaveCount(1, { timeout: 20_000 })
  await seen('the film grows')
  put('end.txt')
  await expect(page.locator('#run-text')).toHaveText(/^Your film is ready/, { timeout: 40_000 })
  await expect(page.locator('#play')).not.toHaveClass(/playing/, { timeout: 15_000 })
  await seen('ready')
  await page.getByRole('textbox', { name: 'Ask for a change' }).fill('Make the words bigger')
  await button(page, 'Ask').click()
  await expect(page.locator('#run-text')).toHaveText('Done: Make the words bigger', { timeout: 30_000 })
  await seen('a change')
  await page.getByRole('tab', { name: 'Notes', exact: true }).click()
  await page.keyboard.press('n')
  await page.locator('#marks').click({ position: { x: 60, y: 60 } })
  await page.getByRole('textbox', { name: 'Note text' }).fill('Warmer')
  await page.keyboard.press('Enter')
  await expect(page.locator('#note-list > li')).toHaveCount(1)
  await seen('a note')
  await page.getByRole('tab', { name: 'Templates' }).click()
  await seen('templates')
  await pick(page, 'File', 'Settings...')
  await seen('settings')
  await page.keyboard.press('Escape')
  await button(page, 'Export').click()
  await expect(page.locator('#export-status')).toHaveText(`Exported ${basename(out)}`, { timeout: 60_000 })
  expect(readFileSync(out).subarray(4, 8).toString()).toBe('ftyp')
  await seen('exported')
  expect(existsSync(join(dir, 'first-pour.html'))).toBe(true)
}

test('from scratch: every screen from the first start to an exported film, in plain words', async () => {
  test.setTimeout(240_000)
  await walk('scratch', 'film', async (on) => {
    const { page, seen } = on
    await first(on)
    await button(page, /^From scratch/).click()
    await seen('what is it about')
    await button(page, 'Sell something').click()
    await page.keyboard.type('coffee beans. We open on Saturday at 7.')
    await seen('words')
    await button(page, 'Pick a look yourself').click()
    await expect(page.locator('#pick')).toBeVisible()
    await seen('pick a look')
    await button(page, 'Back').click()
    await drop(on, 'footage', 'my-shop.mp4')
    await seen('captions asked')
    await button(page, 'No captions').click()
    await button(page, 'Start').click()
    await film(on)
  })
})

test('follow a video: every screen from the first start to an exported film, in plain words', async () => {
  test.setTimeout(240_000)
  await walk('follow', 'study', async (on) => {
    const { page, seen, says } = on
    writeFileSync(join(says, 'wait.txt'), '')
    await first(on)
    await button(page, /^Follow a video/).click()
    await seen('drop in two videos')
    await drop(on, 'follow', 'nice.mp4')
    await drop(on, 'footage', 'my-shop.mp4')
    await page.getByRole('textbox', { name: 'Notes for your AI' }).fill('My shop is called Kape Corner.')
    await button(page, /^Yes/).click()
    await seen('captions on their way')
    await button(page, 'Study the video').click()
    await expect(page.locator('#study-says')).toHaveText(/^Describing what happens/, { timeout: 40_000 })
    writeFileSync(join(says, 'go-1.txt'), '')
    await expect(page.locator('#study li')).toHaveCount(1)
    await seen('studying')
    for (const n of [2, 3]) writeFileSync(join(says, `go-${n}.txt`), '')
    await expect(page.getByRole('heading', { name: 'Ready to make yours.' })).toBeVisible({ timeout: 20_000 })
    await seen('studied')
    await button(page, 'Start').click()
    await film(on)
  })
})

/** What is wrong for who cannot see or use a mouse: the focus is nowhere, hidden or without a sign; a control has no name. */
const deaf = (page: Page) =>
  page.evaluate(() => {
    const wrong: string[] = []
    const active = document.activeElement as HTMLElement | null
    const at = active?.matches('input[type=radio]') ? active.closest('label') : active // the label is what one sees of it
    if (!at || at === document.body) wrong.push('the focus is nowhere')
    else {
      const box = at.getBoundingClientRect()
      if (!at.checkVisibility({ visibilityProperty: true, opacityProperty: true }) || !box.width || box.bottom < 0 || box.top > innerHeight) wrong.push(`the focus is hidden, on ${at.id || at.outerHTML.slice(0, 80)}`)
    }
    const named = (el: Element) => {
      const by = el.getAttribute('aria-labelledby')?.split(' ').map((id) => document.getElementById(id)?.textContent ?? '').join('')
      return [by, el.getAttribute('aria-label'), (el as HTMLInputElement).labels?.[0]?.textContent, el.textContent, el.getAttribute('title')].some((t) => t?.trim())
    }
    const open = document.querySelector('dialog:modal') ?? document
    for (const el of open.querySelectorAll('button, input, textarea, select, a[href], [tabindex="0"]')) if ((el as HTMLElement).checkVisibility({ visibilityProperty: true }) && !named(el)) wrong.push(`no name: ${el.outerHTML.slice(0, 120)}`)
    return wrong
  })
/** What still moves by itself: each running animation that changes a place, a size or a turn. The film is in frames of its own. */
const moves = (page: Page) =>
  page.evaluate(() =>
    document.getAnimations().filter((a) => a.playState === 'running').flatMap((a) => {
      const effect = a.effect as KeyframeEffect
      const what = effect.getKeyframes().flatMap((k) => Object.keys(k)).filter((k) => /^(transform|translate|scale|rotate|left|top|width|height|offsetDistance)$/.test(k))
      return what.length ? [`${effect.target?.id || effect.target?.className}: ${what[0]}`] : []
    }),
  )

test('all of it with the keyboard alone and with nothing moving: the focus is always somewhere, every control has a name, and what happens is said', async () => {
  test.setTimeout(240_000)
  await walk('keys', 'film', async ({ page, put, out }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    const fine = async (where: string) => {
      await expect.poll(() => deaf(page), { message: where, timeout: 2_000 }).toEqual([]) // a screen may still fade in
      expect(await moves(page), where).toEqual([])
    }
    /** Tab, as often as it takes, to a control with this name; each stop on the way has a focus one can see. */
    const to = async (name: string | RegExp) => {
      const goal = button(page, name).or(page.getByRole('textbox', { name, exact: true })).first()
      for (let i = 0; i < 80; i++) {
        if (await goal.evaluate((el) => el === document.activeElement).catch(() => false)) return
        await page.keyboard.press('Tab')
        await expect.poll(async () => (await deaf(page)).filter((w) => w.startsWith('the focus is hidden')), { message: `on the way to ${name}`, timeout: 2_000 }).toEqual([])
      }
      throw new Error(`Tab never comes to ${name}`)
    }
    await expect(page.locator('#guide-panel')).toBeVisible({ timeout: 20_000 })
    await fine('guide')
    await page.keyboard.press('Escape')
    await expect(page.locator('#guide-panel')).toBeHidden()
    await to('New project')
    await page.keyboard.press('Enter')
    await expect(page.getByRole('heading', { name: 'Where will you post it?' })).toBeFocused({ timeout: 15_000 })
    await fine('where will you post it')
    await to(/^From scratch/)
    await page.keyboard.press('Enter')
    await expect(page.getByRole('textbox', { name: 'What is your video about?' })).toBeFocused()
    await fine('what is it about')
    await page.keyboard.type('coffee beans')
    await to('Pick a look yourself')
    await page.keyboard.press('Enter')
    await expect(page.locator('#pick')).toBeVisible()
    await fine('pick a look')
    await to('Back')
    await page.keyboard.press('Enter')
    await expect(page.locator('#pick')).toBeHidden()
    await fine('back from the looks')
    await to('Start')
    await page.keyboard.press('Enter')
    await expect(page.getByRole('heading', { name: 'Making your film.' })).toBeFocused({ timeout: 20_000 })
    await expect(page.locator('#run-text')).toHaveText('Claude is making your film.')
    expect(await page.locator('#run-text').evaluate((el) => !!el.closest('[role=status], [aria-live]')), 'what the AI does is said').toBe(true)
    await fine('making')
    for (const go of ['go-on.txt', 'end.txt']) put(go)
    await expect(page.locator('#run-text')).toHaveText(/^Your film is ready/, { timeout: 40_000 })
    await fine('ready')
    await to('Ask for a change')
    await page.keyboard.type('Make the words bigger')
    await page.keyboard.press('Enter')
    await expect(page.locator('#run-text')).toHaveText('Done: Make the words bigger', { timeout: 30_000 })
    await fine('a change')
    await to('Export')
    await page.keyboard.press('Enter')
    await expect(page.locator('#export-status')).toHaveText(`Exported ${basename(out)}`, { timeout: 60_000 })
    await fine('exported')
  })
})
