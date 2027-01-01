import { expect, test, type Page } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ownPage } from '../main/own-page'
import { standInCutOut } from '../main/stand-in-cut-out'
import { answerSave, launch } from './launch'

// "Cut out the speaker" (ADR 0033), with a stand-in that takes red for the person. The clip: a red box on green that goes from the left to the right in 8 s.
const read = (dir: string, file = 'project.json') => JSON.parse(readFileSync(join(dir, file), 'utf8'))
function film(clip = 'color=lime:s=360x640:r=30:d=8[g];color=red:s=120x400:r=30:d=8[p];[g][p]overlay=x=30*t:y=120') {
  const dir = mkdtempSync(join(tmpdir(), 'kapecut-cut-'))
  mkdirSync(join(dir, 'footage'))
  mkdirSync(join(dir, '.kapecut'))
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=8', '-filter_complex', clip, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-an', join(dir, 'footage/talk.mp4'), '-map', '0:a', join(dir, 'footage/talk.voice.flac')])
  writeFileSync(join(dir, '.kapecut/footage.json'), JSON.stringify({ version: 1, clips: [{ file: 'footage/talk.mp4', voice: 'footage/talk.voice.flac', name: 'talk.mp4', seconds: 8, width: 360, height: 640 }] }))
  writeFileSync(join(dir, 'talk.html'), ownPage({ file: 'footage/talk.mp4', width: 360, height: 640, seconds: 8 }, 'talk', { w: 360, h: 640 }))
  writeFileSync(join(dir, 'kc-parts.js'), readFileSync('skills/kapecut/kc-parts.js'))
  // Two Strips of one clip: only the one that is picked loses its background.
  const audio = [{ file: 'footage/talk.voice.flac', scene: 'talk.html', part: 'clip', start: 0, volume: 0.4, soft: true }]
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ size: { w: 360, h: 640 }, fps: 30, scenes: [{ file: 'talk.html', from: 2, to: 4 }, { file: 'talk.html', from: 4, to: 6 }], audio }))
  writeFileSync(join(dir, 'edits.json'), JSON.stringify({ version: 1, scenes: { 'talk.html': { ground: { color: '#0000ff' }, clip: { flip: '' } } } }))
  return dir
}
/** The colour of the film at parts of its width and height. */
const colour = (page: Page, x: number, y = 0.5) =>
  page.frameLocator('#stage iframe.current').locator('#c').evaluate((c: HTMLCanvasElement, [x, y]) => [...c.getContext('2d')!.getImageData(c.width * x, c.height * y, 1, 1).data.slice(0, 3)].map((n) => (n > 200 ? 'F' : n < 60 ? '0' : '-')).join(''), [x, y]).catch(() => '')
const seek = (page: Page, t: number) => page.locator('#scrub').evaluate((el: HTMLInputElement, t) => ((el.step = 'any'), (el.value = String(t)), el.dispatchEvent(new Event('input'))), t)
const pick = async (page: Page, strip: number) => {
  await page.locator('#strips > *').nth(strip).click()
  await expect(page.getByRole('button', { name: 'Swap for another' })).toBeVisible()
}
const names = (dir: string) => read(dir).scenes.map((s: { file: string }) => s.file)

test('a still first, then the picked clip loses its background in step with its sound, one Undo brings it back, and the next time it is there at once', async () => {
  const [dir, server] = [film(), await standInCutOut({ wrongCard: true })]
  const { app, page } = await launch({ project: dir, env: server.env })
  try {
    const before = read(dir)
    await seek(page, 1) // second 3 of the clip: the box is at 90 to 210 of 360
    await expect.poll(() => colour(page, 0.9)).toBe('0F0')
    await pick(page, 0)
    await page.getByRole('button', { name: 'Cut out the speaker' }).click()
    const dialog = page.locator('#cut-out')
    await expect(dialog.locator('#cut-out-text')).toHaveText(/^This takes about .+ on this computer\. A calm background works best\.$/, { timeout: 60_000 })
    const still = dialog.locator('#cut-out-still')
    await expect(still).toBeVisible()
    expect(await still.evaluate((el: HTMLImageElement) => el.style.background)).toBe('rgb(0, 0, 255)')
    expect(read(dir)).toEqual(before)
    await dialog.getByRole('button', { name: 'Go on' }).click()
    await expect(dialog).toBeHidden()
    await expect(page.locator('#cut-out-line-text')).toHaveText('The speaker of talk.mp4 is cut out. Undo brings the background back.', { timeout: 60_000 })

    // The box is where it was, on the colour of the ground, and the green is gone. The other Strip has it still.
    await expect.poll(() => names(dir)).toEqual(['talk.cut-out.html', 'talk.html'])
    await expect(page.locator('#scene-list .name')).toHaveText(['01  talk', '02  talk'])
    await seek(page, 1)
    await expect.poll(() => colour(page, 0.9)).toBe('00F')
    expect(await Promise.all([0.2, 0.3, 0.55, 0.62].map((x) => colour(page, x)))).toEqual(['00F', 'F00', 'F00', '00F'])
    await seek(page, 3)
    await expect.poll(() => colour(page, 0.9)).toBe('0F0')
    const after = read(dir)
    expect(after.scenes[0]).toMatchObject({ from: 2, to: 4 })
    expect(after.audio).toEqual([before.audio[0], { ...before.audio[0], scene: 'talk.cut-out.html' }])
    const [cut] = read(dir, '.kapecut/footage.json').cutOuts
    expect(cut).toMatchObject({ file: 'footage/talk.cut-out.webm', of: 'footage/talk.mp4' })
    expect(Math.abs(cut.from - 1) + Math.abs(cut.to - 5)).toBeLessThan(0.1) // only what the film uses, and a second more
    expect(existsSync(join(dir, '.kapecut/cut-out'))).toBe(false)

    await page.locator('#cut-out-line-do').click()
    await expect(page.locator('#cut-out-line')).toBeHidden()
    await page.locator('#stage-well').focus()
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => names(dir)).toEqual(['talk.html', 'talk.html'])
    await pick(page, 0)
    await page.getByRole('button', { name: 'Cut out the speaker' }).click()
    await expect.poll(() => names(dir)).toEqual(['talk.cut-out-2.html', 'talk.html'])
    expect(readdirSync(join(dir, 'footage')).filter((f) => f.endsWith('.webm'))).toHaveLength(1)
    await pick(page, 0)
    await page.getByRole('button', { name: 'Put the background back' }).click()
    await expect.poll(() => names(dir)).toEqual(['talk.with-background.html', 'talk.html'])
    await seek(page, 1)
    await expect.poll(() => colour(page, 0.9)).toBe('0F0')
    await expect(page.locator('#scene-list .name')).toHaveText(['01  talk', '02  talk'])
    await expect(page.locator('#spare-scenes')).toBeHidden() // the pages of before are the same clip, not clips nobody uses
  } finally {
    await app.close()
    await server.close()
  }
})

/** The clip in the two pieces that are left once its silence is cut, from 3 to 5 s. Where somebody speaks is known, as after the cut. */
const PIECES = [{ file: 'talk.html', to: 3 }, { file: 'talk.html', from: 5 }]
function spoken(scenes: (string | object)[]) {
  const dir = film()
  const VOICE = 'footage/talk.voice.flac'
  mkdirSync(join(dir, '.kapecut/film'))
  writeFileSync(join(dir, '.kapecut/film/speech.json'), JSON.stringify({ version: 1, voices: { [VOICE]: { bytes: statSync(join(dir, VOICE)).size, length: 8, speech: [[0, 2.7], [5.3, 8]] } } }))
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ ...read(dir), scenes }))
  return dir
}

test('the pieces of a clip whose silences are cut lose their background together, in one step; back from twice the speed it can be made again', async () => {
  const [dir, server] = [spoken(PIECES.map((p) => ({ ...p, speed: 2 }))), await standInCutOut()]
  const { app, page } = await launch({ project: dir, env: server.env })
  try {
    await pick(page, 1)
    await page.getByRole('button', { name: 'Cut out the speaker' }).click()
    await page.locator('#cut-out').getByRole('button', { name: 'Go on' }).click({ timeout: 60_000 })
    await expect.poll(() => names(dir), { timeout: 60_000 }).toEqual(['talk.cut-out.html', 'talk.cut-out.html'])
    expect(read(dir, '.kapecut/footage.json').cutOuts).toMatchObject([{ fps: 15 }])
    await page.locator('#stage-well').focus()
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => names(dir)).toEqual(['talk.html', 'talk.html'])
    await page.keyboard.press('ControlOrMeta+Shift+z')
    await expect.poll(() => names(dir)).toEqual(['talk.cut-out.html', 'talk.cut-out.html'])
    await expect(page.locator('#toast')).toHaveText('Redid Cut out the speaker') // the film shows it: a pick before that goes with the clip that was there

    await pick(page, 0)
    const again = page.getByRole('button', { name: 'Cut out the speaker' })
    await expect(page.getByRole('button', { name: 'Put the background back' })).toBeVisible()
    await expect(again).toBeHidden()
    await page.locator('#strips > *').nth(0).click()
    await page.keyboard.press('Shift+F')
    await page.locator('#speed-pop input').fill('1')
    await page.keyboard.press('Enter')
    await expect.poll(() => read(dir).scenes[0].speed ?? 1).toBe(1)
    await pick(page, 0)
    await expect(again).toBeVisible()
  } finally {
    await app.close()
    await server.close()
  }
})

test('silences that are cut while the speaker is cut out: each piece loses its background', async () => {
  const [dir, server] = [spoken(['talk.html']), await standInCutOut()]
  const { app, page } = await launch({ project: dir, env: server.env })
  try {
    await pick(page, 0)
    await page.getByRole('button', { name: 'Cut out the speaker' }).click()
    const go = page.locator('#cut-out').getByRole('button', { name: 'Go on' })
    await expect(go).toBeVisible({ timeout: 60_000 })
    writeFileSync(join(dir, 'project.json'), JSON.stringify({ ...read(dir), scenes: PIECES }))
    await expect(page.locator('#strips > *')).toHaveCount(2)
    await go.click()
    await expect.poll(() => names(dir), { timeout: 60_000 }).toEqual(['talk.cut-out.html', 'talk.cut-out.html'])
  } finally {
    await app.close()
    await server.close()
  }
})

test('a clip without a person: it says so, and nothing is made', async () => {
  const [dir, server] = [film('color=lime:s=360x640:r=30:d=8'), await standInCutOut()]
  const { app, page } = await launch({ project: dir, env: server.env })
  try {
    await pick(page, 0)
    await page.getByRole('button', { name: 'Cut out the speaker' }).click()
    await expect(page.locator('#cut-out-text')).toHaveText('KapeCut found no person in this clip.', { timeout: 60_000 })
    await expect(page.locator('#cut-out-go')).toBeHidden()
    await page.locator('#cut-out-cancel').click()
    await expect(page.locator('#cut-out')).toBeHidden()
    expect([names(dir), readdirSync(join(dir, 'footage')).length]).toEqual([['talk.html', 'talk.html'], 2])
  } finally {
    await app.close()
    await server.close()
  }
})

test('without internet it says so and offers to try again', async () => {
  const dir = film()
  const { app, page } = await launch({ project: dir })
  try {
    await pick(page, 0)
    await page.getByRole('button', { name: 'Cut out the speaker' }).click()
    await expect(page.locator('#cut-out-text')).toHaveText('KapeCut cannot reach the internet. It needs it only this once.', { timeout: 30_000 })
    await expect(page.locator('#cut-out-go')).toHaveText('Try again')
    await page.keyboard.press('Escape')
    await expect(page.locator('#cut-out')).toBeHidden()
  } finally {
    await app.close()
  }
})

/** The same film with its first Strip cut out already, as it comes from another computer. The cut-out is ffmpeg's: the box alone, for seconds 1 to 5 of the clip. change: what an AI writes into the page. */
function cutFilm(change = (page: string) => page) {
  const dir = film()
  const cut = { file: 'footage/talk.cut-out.webm', from: 1, to: 5 }
  const box = 'color=black@0:s=360x640:r=30:d=4,format=yuva420p[g];color=red:s=120x400:r=30:d=4,format=yuva420p[p];[g][p]overlay=x=30*(t+1):y=120:format=auto'
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-filter_complex', box, '-c:v', 'libvpx-vp9', '-pix_fmt', 'yuva420p', '-auto-alt-ref', '0', '-b:v', '2M', '-output_ts_offset', '1', join(dir, cut.file)])
  const listed = read(dir, '.kapecut/footage.json')
  writeFileSync(join(dir, '.kapecut/footage.json'), JSON.stringify({ ...listed, cutOuts: [{ ...cut, of: 'footage/talk.mp4' }] }))
  writeFileSync(join(dir, 'talk.cut-out.html'), change(ownPage({ file: 'footage/talk.mp4', width: 360, height: 640, seconds: 8, cut }, 'talk', { w: 360, h: 640 })))
  const { scenes, audio, ...rest } = read(dir)
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ ...rest, scenes: [{ ...scenes[0], file: 'talk.cut-out.html' }, scenes[1]], audio: [audio[0], { ...audio[0], scene: 'talk.cut-out.html' }] }))
  const { version, scenes: edits } = read(dir, 'edits.json')
  writeFileSync(join(dir, 'edits.json'), JSON.stringify({ version, scenes: { ...edits, 'talk.cut-out.html': edits['talk.html'] } }))
  return dir
}

test('a cut-out clip is split, trimmed, sped up and gets captions as any other, on a computer that never had the model', async () => {
  const dir = cutFilm()
  const SAID = ['Good', 'morning', 'to', 'all', 'of', 'you.'].map((w, i) => [w, 2.1 + i * 0.3, 2.35 + i * 0.3])
  const VOICE = 'footage/talk.voice.flac'
  writeFileSync(join(dir, '.kapecut/words.json'), JSON.stringify({ version: 1, clips: { [VOICE]: { bytes: statSync(join(dir, VOICE)).size, words: SAID } } }))
  const { app, page } = await launch({ project: dir }) // its files for a cut-out are at a dead address (scripts/ready-env.mjs)
  const box = () => Promise.all([0.1, 0.3, 0.9].map((x) => colour(page, x)))
  try {
    await seek(page, 1)
    await expect.poll(box).toEqual(['00F', 'F00', '00F']) // second 3 of the clip: the box is at 90 to 210 of 360
    await pick(page, 0)
    await seek(page, 1)
    await page.keyboard.press('ControlOrMeta+b')
    await expect.poll(() => read(dir).scenes.slice(0, 2)).toEqual([{ file: 'talk.cut-out.html', from: 2, to: 3 }, { file: 'talk.cut-out.html', from: 3, to: 4 }])
    await expect.poll(box).toEqual(['00F', 'F00', '00F'])
    await seek(page, 1.5)
    await page.keyboard.press('Alt+BracketRight')
    await expect.poll(() => read(dir).scenes[1]).toEqual({ file: 'talk.cut-out.html', from: 3, to: 3.5 })
    await page.locator('#strips > *').nth(0).click()
    await page.keyboard.press('Shift+F')
    await page.locator('#speed-pop input').fill('2')
    await page.keyboard.press('Enter')
    await expect.poll(() => read(dir).scenes[0]).toMatchObject({ speed: 2, from: 2, to: 3 })
    await seek(page, 0.4) // second 2.8 now: 84 to 204
    await expect.poll(async () => [await colour(page, 0.2), await colour(page, 0.26), await colour(page, 0.55), await colour(page, 0.6)]).toEqual(['00F', 'F00', 'F00', '00F'])

    await page.getByRole('tab', { name: 'Captions' }).first().click()
    await page.getByRole('button', { name: /^Put captions on/ }).click()
    const line = page.locator('#captions-body ol input').first()
    await expect(line).toHaveValue(/^Good morning/)
    await line.fill('Good evening')
    await line.press('Enter')
    await expect.poll(() => Object.values(read(dir, 'edits.json').scenes['talk.cut-out.html']).some((v) => (v as { text?: string }).text === 'Good evening')).toBe(true)

    // The background back on a clip that was cut and corrected: only it changes.
    const was = read(dir)
    await pick(page, 0)
    await page.getByRole('button', { name: 'Put the background back' }).click()
    await expect.poll(() => names(dir)[0]).toBe('talk.with-background.html')
    expect(read(dir).scenes.slice(1)).toEqual(was.scenes.slice(1))
    expect(read(dir).scenes[0]).toEqual({ ...was.scenes[0], file: 'talk.with-background.html' })
    await expect.poll(() => read(dir, 'edits.json').scenes['talk.with-background.html']).toEqual(read(dir, 'edits.json').scenes['talk.cut-out.html'])
    await seek(page, 0.4)
    await expect.poll(() => colour(page, 0.9)).toBe('0F0')
    await page.locator('#stage-well').focus()
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => read(dir).scenes).toEqual(was.scenes)
    await expect.poll(() => colour(page, 0.9)).toBe('00F')
  } finally {
    await app.close()
  }
})

// What an AI adds to the page for "put a picture and words behind me": Parts drawn after the ground and before the clip.
const behind = (page: string) =>
  page
    .replace("      window.renderAt = kcParts(parts, async (t, { ground, clip: it }) => {", `      const wall = new Image()
      wall.src = 'footage/wall.png'
      window.ready = Promise.all([window.ready, wall.decode()])
      parts.splice(1, 0, { id: 'words', lane: 'type', label: 'BIG', from: 0, text: 'BIG', x: 0, y: 240, size: 190, color: '#ffffff' })
      window.renderAt = kcParts(parts, async (t, { ground, words, clip: it }) => {`)
    .replace('        const all = it.on', `        g.drawImage(wall, 0, 0, W, H)
        g.fillStyle = words.color
        g.font = \`900 \${words.size}px sans-serif\`
        g.fillText(words.text, words.x, words.y + words.size * 0.8)
        const all = it.on`)

test('a film with a picture and words behind the speaker: the Frames of the Export are those of the Stage', async () => {
  const dir = cutFilm(behind)
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'gradients=s=360x640:c0=navy:c1=teal:x0=0:y0=0:x1=360:y1=640', '-frames:v', '1', join(dir, 'footage/wall.png')])
  const out = join(mkdtempSync(join(tmpdir(), 'kapecut-cut-out-')), 'out.mp4')
  const { app, page } = await launch({ project: dir, onLaunch: answerSave(out) })
  try {
    const frames = [0, 7, 30, 59, 60] // from 60 on the second Strip, which has its background
    const stage: Buffer[] = []
    for (const n of frames) {
      await seek(page, n / 30)
      await expect(page.locator('#frame-no')).toHaveText(`F ${n}`)
      const seen = () => page.frameLocator('#stage iframe.current').locator('#c').evaluate((c: HTMLCanvasElement) => {
        const g = Object.assign(document.createElement('canvas'), { width: 360, height: 640 }).getContext('2d', { willReadFrequently: true })!
        g.imageSmoothingQuality = 'high'
        g.drawImage(c, 0, 0, 360, 640)
        const { data } = g.getImageData(0, 0, 360, 640)
        return (Uint8Array.from({ length: 691_200 }, (_, i) => data[i + Math.floor(i / 3)]) as unknown as { toBase64(): string }).toBase64() // without alpha
      })
      let last = ''
      await expect.poll(async () => ((now) => (now === last ? true : ((last = now), false)))(await seen()), { intervals: [300] }).toBe(true) // it stands still
      stage.push(Buffer.from(last, 'base64'))
      if (process.env.SHOTS && n === 30) await page.screenshot({ path: join(process.env.SHOTS, 'behind-stage.png') })
    }
    await page.locator('#export').click()
    await expect(page.locator('#export-status')).toHaveText(/^Exported /, { timeout: 60_000 })
    const all = [...frames, 33]
    const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', out, '-vf', `select=${all.map((n) => `eq(n\\,${n})`).join('+')},scale=360:640:flags=area`, '-fps_mode', 'passthrough', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: 1 << 26 })
    const film = (n: number) => raw.subarray([...all].sort((a, b) => a - b).indexOf(n) * 691_200).subarray(0, 691_200) // 360 x 640, three colours
    const apart = (a: Buffer, b: Buffer) => a.reduce((sum, v, i) => sum + Math.abs(v - b[i]), 0) / a.length
    /** Where the box begins and ends, on a row under the words. */
    const box = (p: Buffer) => ((red) => [red.indexOf(true), red.lastIndexOf(true)])(Array.from({ length: 360 }, (_, x) => p[(500 * 360 + x) * 3] > 128))
    expect(frames.map((n) => box(film(n)))).toEqual(stage.map(box))
    expect(Math.max(...frames.map((n, i) => apart(stage[i], film(n))))).toBeLessThan(2.5) // what the encoder does to edges and colours
    // 3 Frames later is another picture, and both measures see it. By how much depends on the encoder, which is another one on Windows.
    expect(box(film(33))).not.toEqual(box(stage[2]))
    expect(apart(stage[2], film(33))).toBeGreaterThan(apart(stage[2], film(30)))
  } finally {
    await app.close()
  }
})

test('a KapeCut too old for a cut-out says so on the picture and does not export; a film of a newer one is refused in words', async () => {
  const dir = cutFilm((page) => page.replace('<script src="/kc-video.js"></script>', '<script src="/kc-video.js"></script><script>delete window.kcVideo.seeThrough</script>'))
  const out = join(dir, 'out.mp4')
  const { app, page } = await launch({ project: dir, onLaunch: answerSave(out) })
  try {
    const white = () => page.frameLocator('#stage iframe.current').locator('#c').evaluate((c: HTMLCanvasElement) => {
      const { data } = c.getContext('2d')!.getImageData(0, 0, c.width, c.height)
      let n = 0
      for (let i = 0; i < data.length; i += 4) n += Number(data[i] + data[i + 1] + data[i + 2] > 700)
      return n / (data.length / 4)
    }).catch(() => 0)
    await expect.poll(white).toBeGreaterThan(0.01) // words, white on black
    expect(await colour(page, 0.5, 0.9)).toBe('000')
    if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, 'too-old.png') })
    await page.locator('#resolution').selectOption('1080p')
    await page.locator('#export').click()
    await expect(page.locator('#export-status')).toContainText('This KapeCut is too old to show that. Update KapeCut, then open the film again.', { timeout: 30_000 })
    expect(existsSync(out)).toBe(false)

    writeFileSync(join(dir, 'project.json'), JSON.stringify({ ...read(dir), format: 2 }))
    await expect(page.locator('#stage .error p')).toHaveText('This film was made with a newer KapeCut. Update KapeCut, then open it again. Nothing in the film was changed')
    await expect(page.locator('#stage .error .fix')).toHaveCount(0) // no AI is asked to mend it
  } finally {
    await app.close()
  }
})
