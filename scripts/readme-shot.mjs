// The README's pictures, all from the demo Project of scripts/replay-demo.mjs in the built app, at 2x and in a hidden window:
//   npm run shot:readme           docs/images/kapecut.png, the window in the middle of a Replay build
//   npm run film:readme           docs/media/kapecut-replay.mp4 (the finished film in KapeCut, its Replay build, then the film
//                                 itself as KapeCut exports it) and docs/media/kapecut-replay.webp, the moving preview
// The film is taken Frame by Frame, so a busy computer changes nothing but the time it takes (some minutes, about 1 GB in the temp folder).
// It needs ffmpeg, and img2webp from Google's WebP tools (brew install webp).
import { _electron as electron } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { makeSound } from '../src/renderer/crew/sounds.ts'
import readyEnv from './ready-env.mjs'
import { makeDemo } from './replay-demo.mjs'

delete process.env.ELECTRON_RUN_AS_NODE // VS Code's terminal sets it to 1, and Electron then starts as plain Node
const film = process.argv[2] === 'film'
const STILL = 3.5 // seconds into the Replay build
const POSTER = 4.45 // the time of the film that the finished window shows first: GitHub takes the first Frame as the poster
const [REST, PRESS, WAIT, BUILD] = [42, 9, 24, 573] // Frames: the finished film, Replay build pressed, the empty window, the build until the film plays (replay.ts, PLAY_AT)
const RATE = 48000

const dropEnv = readyEnv()
const work = mkdtempSync(join(tmpdir(), 'kapecut-readme-'))
const dir = join(work, 'your-cut-is-served')
const frames = join(work, 'frames')
mkdirSync(frames)
makeDemo(dir)
const ffmpeg = (...args) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args], { stdio: ['ignore', 'inherit', 'inherit'] })
const made = (file) => console.log(`${file}  ${(statSync(file).size / 1e6).toFixed(2)} MB`)

let plan
// sRGB, whatever screen the hidden window is on: on a wide-gamut one the pictures would hold that screen's own numbers, and the film would be dull
const app = await electron.launch({ args: ['.', '--force-color-profile=srgb', `--user-data-dir=${join(work, 'user')}`], env: { ...process.env, KAPECUT_PROJECT: dir } })
try {
  const page = await app.firstWindow()
  // 16:9, so the finished film fills the window to its edges at the end of the build
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 810, deviceScaleFactor: 2, mobile: false })
  await page.locator('#replay:enabled').waitFor({ timeout: 90_000 })
  if (film) {
    await app.evaluate(({ dialog }, filePath) => void (dialog.showSaveDialog = async () => ({ canceled: false, filePath })), join(work, 'film.mp4'))
    await page.locator('#resolution').selectOption('1080p')
    await page.locator('#export').click()
    await page.locator('#export-status.done').waitFor({ timeout: 600_000 })
    await page.reload()
    await page.locator('#replay:enabled').waitFor({ timeout: 90_000 })
  }
  const scrub = (to) => page.locator('#scrub').evaluate((el, t) => ((el.value = String(t)), el.dispatchEvent(new Event('input'))), to)
  await scrub(film ? POSTER : 0)
  await page.waitForTimeout(3000) // the Frame and the thumbnails settle
  await page.locator('#files-path').evaluate((el) => (el.textContent = '~/Videos/your-cut-is-served')) // not this machine's path
  let n = 0
  const shoot = () => page.screenshot({ path: join(frames, `${String(n++).padStart(4, '0')}.jpg`), type: 'jpeg', quality: 93 })
  const pass = (count) => page.evaluate(async (count) => {
    for (let i = 0; i < count; i++) {
      await new Promise(requestAnimationFrame)
      window.kapecutCrew.frame(1 / 60)
    }
  }, count)
  if (film) {
    await shoot()
    await page.locator('#replay').hover()
    await page.mouse.down()
    await page.waitForTimeout(400)
    await shoot()
    await page.mouse.move(700, 400) // let go beside the button: the build starts from the film's first Frame, below
    await page.mouse.up()
    await scrub(0)
    await page.waitForTimeout(1500)
  }
  await page.evaluate(() => window.kapecutCrew.hold(true)) // from here on the build moves only when a Frame is asked for
  await page.locator('#replay').click()
  const key = page.locator('#replay-stage .key')
  await key.waitFor()
  await page.waitForTimeout(12_000) // every picture of the film is drawn, none has a stand-in
  await pass(100)
  if (film) for (let i = 0; i < WAIT; i++) await pass(1), await shoot()
  await key.click()
  if (film) for (let i = 0; i < BUILD; i++) await pass(1), await shoot()
  else {
    await pass(Math.round(STILL * 60))
    await page.screenshot({ path: resolve('docs/images/kapecut.png') })
    made(resolve('docs/images/kapecut.png'))
  }
  plan = JSON.parse(await page.evaluate(() => JSON.stringify(window.kapecutReplay())))
} finally {
  await app.close()
}

/** The Replay build's own sounds, from its own plan, as a stereo file: what the speakers play, which no recording of the window holds. */
function sounds(file) {
  const all = new Float32Array(Math.ceil((BUILD / 60) * RATE) * 2)
  const sfx = {}
  const side = (x) => (!x ? 0 : x.on === 'clip' ? -0.75 + (0.95 * plan.clips[x.i].start) / plan.film.duration : x.on === 'card' || x.on === 'mark' ? 0.55 : x.on === 'code' ? -0.2 : 0)
  for (const c of plan.cues) {
    const x = (sfx[c.sfx] ??= makeSound(c.sfx, RATE))
    const [from, turn] = [Math.round((c.at / 60) * RATE), ((side(c.x) + 1) * Math.PI) / 4]
    for (let i = 0; from + i < all.length / 2; i++) {
      const k = Math.floor(i * c.rate)
      if (k + 1 >= x.length) break
      const v = (x[k] + (x[k + 1] - x[k]) * (i * c.rate - k)) * c.gain
      all[2 * (from + i)] += v * Math.cos(turn)
      all[2 * (from + i) + 1] += v * Math.sin(turn)
    }
  }
  writeFileSync(file, Buffer.from(all.buffer))
}

try {
  if (film) {
    const keep = process.env.KEEP // a folder that gets the parts of the film, to encode them again without a new recording
    sounds(join(work, 'build.f32'))
    const at = (i) => join(frames, `${String(i).padStart(4, '0')}.jpg`)
    const held = [[at(0), REST], [at(1), PRESS]].flatMap(([f, c]) => Array(c).fill(f))
    writeFileSync(join(work, 'list.txt'), [...held, ...Array.from({ length: WAIT + BUILD }, (_, i) => at(i + 2))].map((f) => `file '${f}'\nduration ${1 / 60}`).join('\n'))
    const lead = Math.round(((REST + PRESS + WAIT) / 60) * 1000)
    const all = join(keep ?? work, 'whole.mkv')
    ffmpeg('-f', 'concat', '-safe', '0', '-i', join(work, 'list.txt'), '-i', join(work, 'film.mp4'), '-f', 'f32le', '-ar', String(RATE), '-ac', '2', '-i', join(work, 'build.f32'),
      '-filter_complex', `[0:v]fps=60,scale=1920:1080:flags=lanczos:in_range=pc:out_range=tv:in_color_matrix=bt601:out_color_matrix=bt709,format=yuv420p,setsar=1[a];[1:v]fps=60,scale=1920:1080,format=yuv420p,setsar=1[b];[a][b]concat=n=2:v=1[v];[2:a]lowpass=f=5200,volume=0.88,alimiter=limit=0.85:level=false,afade=t=out:st=${BUILD / 60 - 0.12}:d=0.12,adelay=${lead}:all=1,apad=whole_dur=${(REST + PRESS + WAIT + BUILD) / 60}[x];[1:a]aformat=sample_rates=${RATE}:channel_layouts=stereo[y];[x][y]concat=n=2:v=0:a=1[s]`,
      '-map', '[v]', '-map', '[s]', '-c:v', 'libx264', '-crf', '8', '-preset', 'veryfast', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-c:a', 'flac', all)

    // GitHub's free plan takes at most 10 MB for a film in a README: two passes, so that the busy build gets the most of it
    const mp4 = resolve('docs/media/kapecut-replay.mp4')
    const x264 = ['-c:v', 'libx264', '-preset', 'slow', '-b:v', '2750k', '-maxrate', '9M', '-bufsize', '12M', '-pix_fmt', 'yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-passlogfile', join(work, 'pass')]
    ffmpeg('-i', all, ...x264, '-pass', '1', '-an', '-f', 'null', '-')
    ffmpeg('-i', all, ...x264, '-pass', '2', '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', mp4)
    made(mp4)

    // The preview: 6 s round the end of the build. Its last 0.6 s go over into what comes just before its first Frame, so the loop has no jump.
    const still = join(work, 'preview')
    mkdirSync(still)
    ffmpeg('-ss', '4.6', '-to', '11.2', '-i', all, '-filter_complex', '[0:v]fps=20,scale=1200:-2:flags=lanczos:in_color_matrix=bt709,format=gbrp,setpts=PTS-STARTPTS,split[a][b];[a]trim=0.6,setpts=PTS-STARTPTS[m];[b]trim=0:0.6,setpts=PTS-STARTPTS[h];[m][h]xfade=transition=fade:duration=0.6:offset=5.4,format=rgb24', join(still, '%03d.png'))
    const webp = resolve('docs/media/kapecut-replay.webp')
    const shots = readdirSync(still).sort().map((f) => join(still, f))
    for (let q = 40; q >= 20; q -= 4) {
      execFileSync('img2webp', ['-loop', '0', '-lossy', '-q', String(q), '-m', '4', '-d', '50', ...shots, '-o', webp], { stdio: ['ignore', 'ignore', 'inherit'] })
      if (statSync(webp).size < 4.9e6) break
    }
    made(webp)
  }
} finally {
  if (process.env.KEEP && film) execFileSync('cp', [join(work, 'film.mp4'), join(work, 'build.f32'), process.env.KEEP])
  rmSync(work, { recursive: true, force: true, maxRetries: 10 })
  dropEnv()
}
