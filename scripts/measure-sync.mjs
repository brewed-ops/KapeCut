// How far a clip's voice is from its picture (ADR 0017) over a long film, in playback and in the exported file.
// Usage: node scripts/measure-sync.mjs [seconds] [--no-play]   (after npm run build; default 300, playback takes as long as the film)
// The clip is made here: turned, at 29.97 fps with uneven gaps, a white picture and a click together about each second. The app
// itself copies it in and makes its voice. Prints the worst and the last distance of a flash and its click.
import { _electron as electron } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import readyEnv from './ready-env.mjs'

const seconds = Number(process.argv.find((a) => /^\d+$/.test(a)) ?? 300)
const dropEnv = readyEnv()
const dir = mkdtempSync(join(tmpdir(), 'kapecut-sync-'))
const user = mkdtempSync(join(tmpdir(), 'kapecut-sync-user-'))
const out = join(user, 'out.mp4')
const ffmpeg = (...args) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args], { maxBuffer: 1 << 30 })

const flat = join(user, 'flat.mp4')
ffmpeg('-f', 'lavfi', '-i', `color=black:s=160x120:r=30000/1001:d=${seconds},format=yuv420p,drawbox=c=white:t=fill:enable='eq(mod(n,30),15)',select='eq(n,0)+eq(mod(n,30),15)+eq(mod(n,30),16)+gt(random(1),0.4)'`,
  '-f', 'lavfi', '-i', `aevalsrc='if(lt(mod(t+0.5005,1.001),0.004),0.9,0)':s=48000:d=${seconds}`, '-fps_mode', 'vfr', '-c:v', 'libx264', '-preset', 'ultrafast', '-c:a', 'aac', flat)
const clip = join(user, 'clip.mov')
ffmpeg('-display_rotation', '90', '-i', flat, '-c', 'copy', clip)

const project = (more) => writeFileSync(join(dir, 'project.json'), JSON.stringify({ name: 'Sync', size: { w: 192, h: 108 }, fps: 30, ...more }))
writeFileSync(join(dir, 'clip.html'), `<canvas id="c"></canvas><script src="/kc-video.js"></script><script>
  const k = Number(new URLSearchParams(location.search).get('scale') ?? 1)
  const c = Object.assign(document.getElementById('c'), { width: 2 * Math.round(96 * k), height: 2 * Math.round(54 * k) })
  const video = kcVideo('footage/clip.mov')
  window.TOTAL = ${seconds}
  window.ready = video.ready
  window.renderAt = async (t) => c.getContext('2d').drawImage(await video.frameAt(t), 0, 0, c.width, c.height)
</script>`)
writeFileSync(join(dir, 'plain.html'), '<canvas id="c" width="192" height="108"></canvas><script>window.TOTAL = 1; window.renderAt = () => {}</script>')
project({ scenes: ['plain.html'] })

const app = await electron.launch({ args: ['.', `--user-data-dir=${user}`], env: { ...process.env, KAPECUT_PROJECT: dir } })
const say = (what, off) => {
  const worst = off.reduce((a, b) => (Math.abs(b) > Math.abs(a) ? b : a), 0)
  const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length
  console.log(`${what}: ${off.length} flashes, worst ${worst.toFixed(1)} ms, over a Frame: ${off.filter((ms) => Math.abs(ms) > 1000 / 30 + 0.01).length}; mean of the first 10 ${mean(off.slice(0, 10)).toFixed(1)} ms, of the last 10 ${mean(off.slice(-10)).toFixed(1)} ms`)
}
try {
  await app.evaluate(({ dialog }, { clip, out }) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [clip] })
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: out })
  }, { clip, out })
  const page = await app.firstWindow()
  await page.locator('#files-add').click({ timeout: 30_000 })
  await page.waitForFunction(() => document.getElementById('files-status').textContent.startsWith('Added'), null, { timeout: 120_000 })
  // Split in the middle, so the second half of the voice starts from inside the file.
  const half = Math.round(seconds / 2) + 0.2
  project({ scenes: [{ file: 'clip.html', to: half }, { file: 'clip.html', from: half }], audio: [{ file: 'footage/clip.voice.flac', scene: 'clip.html', start: 0, volume: 1 }] })
  await page.waitForFunction(() => document.querySelectorAll('#strips > div').length === 2 && document.querySelectorAll('#lanes .voice .lane > svg').length === 2 && !document.getElementById('export').disabled, null, { timeout: 60_000 })

  if (!process.argv.includes('--no-play')) {
    const off = await page.evaluate(async (seconds) => {
      const starts = []
      const start = AudioBufferSourceNode.prototype.start
      AudioBufferSourceNode.prototype.start = function (when = 0, from = 0, length = 0) {
        starts.push({ ctx: this.context, when, from, length, file: this.buffer })
        return start.call(this, when, from, length)
      }
      const flashes = []
      const clocks = []
      let white = false
      document.getElementById('play').click()
      const begun = performance.now()
      while (performance.now() - begun < (seconds + 0.5) * 1000) {
        await new Promise(requestAnimationFrame)
        const c = document.querySelector('iframe.current')?.contentDocument?.querySelector('canvas')
        const now = !!c && c.getContext('2d').getImageData(c.width / 2, c.height / 2, 1, 1).data[0] > 128
        if (now && !white) {
          const { contextTime, performanceTime } = starts[0].ctx.getOutputTimestamp()
          flashes.push(performance.now())
          clocks.push(performanceTime - contextTime * 1000) // the two clocks as they are now
        }
        white = now
      }
      const clicks = starts.flatMap(({ when, from, length, file }) => {
        const [data, found] = [file.getChannelData(0), []]
        for (let i = 0, last = -Infinity; i < data.length; i++) {
          if (Math.abs(data[i]) < 0.2) continue
          if (i - last > file.sampleRate / 10) found.push(i / file.sampleRate)
          last = i
        }
        return found.filter((t) => t >= from && t < from + length).map((t) => (when + t - from) * 1000)
      })
      const apart = clocks.at(-1) - clocks[0]
      return { apart, off: flashes.map((f, i) => clicks.reduce((best, c) => (Math.abs(f - c - clocks[i]) < Math.abs(best) ? f - c - clocks[i] : best), Infinity)) }
    }, seconds)
    console.log(`The two clocks went ${off.apart.toFixed(1)} ms apart`)
    say('Playback, flash after click', off.off)
  }

  const began = Date.now()
  await page.locator('#export').click()
  await page.waitForFunction(() => /^Exported /.test(document.getElementById('export-status').textContent), null, { timeout: 1_200_000 })
  console.log(`Exported in ${Math.round((Date.now() - began) / 1000)} s`)
  const grey = ffmpeg('-i', out, '-map', '0:v:0', '-vf', 'scale=1:1:flags=area,format=gray', '-f', 'rawvideo', '-')
  const pcm = ffmpeg('-i', out, '-map', '0:a:0', '-ac', '1', '-ar', '48000', '-f', 's16le', '-')
  const flashes = [...grey].flatMap((v, n) => (v > 128 && !(grey[n - 1] > 128) ? [n / 30] : []))
  const clicks = []
  for (let i = 0, last = -Infinity; i < pcm.length / 2; i++) {
    if (Math.abs(pcm.readInt16LE(2 * i)) < 6000) continue
    if (i - last > 4800) clicks.push(i / 48000)
    last = i
  }
  if (clicks.length !== flashes.length) console.log(`${flashes.length} flashes but ${clicks.length} clicks`)
  say('Export, flash after click', flashes.map((f) => 1000 * clicks.reduce((best, c) => (Math.abs(f - c) < Math.abs(best) ? f - c : best), Infinity)))
} finally {
  await app.close()
  for (const d of [dir, user]) rmSync(d, { recursive: true, force: true, maxRetries: 10 })
  dropEnv?.()
}
