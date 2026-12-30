import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from 'vitest'

// The tools of docs/agents/template-from-video.md, run the way it says to, on a film whose every timing is known: it is
// painted here Frame by Frame, with its own copy of each curve.
const temp = () => mkdtempSync(join(tmpdir(), 'kapecut-video-'))
const run = (...args: string[]) => {
  const r = spawnSync('node', ['scripts/template-video.mjs', ...args], { encoding: 'utf8', timeout: 90_000, maxBuffer: 64 << 20 })
  return { code: r.status, out: r.stdout, err: r.stderr }
}
const [W, H, FPS] = [540, 960, 30]
const clamp = (x: number) => Math.min(1, Math.max(0, x))

/** Three Scenes, cut at Frames 60 and 120. Times are Frames: a move begins after `from` and rests from `from + long`. */
const KNOWN = {
  length: 180,
  cuts: [60, 120],
  moves: [
    { what: 'opens', from: 5, long: 16, curve: 'out-4' },
    { what: 'slides', from: 30, long: 12, curve: 'out-3' },
    { what: 'fades', from: 70, long: 20, curve: 'linear' },
    { what: 'slides', from: 100, long: 14, curve: 'in-out-3' },
    { what: 'pops', from: 130, long: 18, curve: 'back' },
  ],
  sounds: [5 / FPS, 2, 3.5],
}

function film() {
  const at = (f: number, i: number) => clamp((f - KNOWN.moves[i].from) / KNOWN.moves[i].long)
  const pixels: Buffer[] = []
  for (let f = 0; f < KNOWN.length; f++) {
    const scene = f < 60 ? 0 : f < 120 ? 1 : 2
    const ground = [[233, 230, 223], [40, 60, 90], [40, 60, 90]][scene]
    const b = Buffer.alloc(W * H * 3)
    for (let i = 0; i < b.length; i += 3) b.set(ground, i)
    // Edges are blended, so a box can sit between pixels as it does on a canvas.
    const box = (x: number, y: number, w: number, h: number, color: number[], alpha = 1) => {
      for (let py = Math.max(0, Math.floor(y)); py < Math.min(H, y + h); py++)
        for (let px = Math.max(0, Math.floor(x)); px < Math.min(W, x + w); px++) {
          const k = alpha * Math.min(1, px + 1 - x, x + w - px) * Math.min(1, py + 1 - y, y + h - py)
          const i = (py * W + px) * 3
          for (let c = 0; c < 3; c++) b[i + c] = Math.round(b[i + c] * (1 - k) + color[c] * k)
        }
    }
    if (scene === 0) {
      const open = 1 - (1 - at(f, 0)) ** 4
      if (open > 0) box(60, 150, 400 * open, 90, [63, 111, 143])
      box(40 + 300 * (1 - (1 - at(f, 1)) ** 3), 600, 120, 120, [29, 28, 26])
    } else if (scene === 1) {
      box(100, 120, 200, 160, [240, 167, 38], at(f, 2))
      const x = at(f, 3)
      box(60 + 280 * (x < 0.5 ? 4 * x ** 3 : 1 - (2 - 2 * x) ** 3 / 2), 650, 130, 130, [240, 240, 240])
    } else {
      const x = at(f, 4)
      const size = f <= 130 ? 0 : 260 * (1 + 2.70158 * (x - 1) ** 3 + 1.70158 * (x - 1) ** 2)
      box(270 - size / 2, 480 - size / 2, size, size, [230, 90, 70])
    }
    pixels.push(b)
  }
  const file = join(temp(), 'source.mp4')
  const click = KNOWN.sounds.map((s) => `between(t,${s},${s + 0.08})`).join('+')
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${W}x${H}`, '-r', `${FPS}`, '-i', '-', '-f', 'lavfi', '-i', `aevalsrc='0.6*sin(2*PI*440*t)*(${click})':s=48000:d=6`, '-c:v', 'libx264', '-crf', '20', '-pix_fmt', 'yuv420p', '-c:a', 'aac', file], { input: Buffer.concat(pixels), timeout: 60_000 })
  return file
}
let made = ''
const source = () => (made ||= film())

test('cuts, moves and sounds are measured from the Frames, within a Frame of the truth', { timeout: 120_000 }, () => {
  const { code, out, err } = run('measure', source(), '--json')
  expect(err).toBe('')
  expect(code).toBe(0)
  const m = JSON.parse(out)
  expect([m.fps, m.frames, m.width, m.height]).toEqual([FPS, KNOWN.length, W, H])
  expect(m.cuts.map((c: { frame: number }) => c.frame)).toEqual(KNOWN.cuts)
  expect(m.moves).toHaveLength(KNOWN.moves.length)
  KNOWN.moves.forEach((known, i) => {
    const got = m.moves[i]
    const off = `${known.what}: got ${JSON.stringify({ ...got, progress: undefined })}`
    expect(Math.abs(got.start - known.from), off).toBeLessThanOrEqual(1)
    expect(Math.abs(got.long - known.long), off).toBeLessThanOrEqual(1)
    expect(got.curve, off).toBe(known.curve)
  })
  expect(m.sounds).toHaveLength(KNOWN.sounds.length)
  KNOWN.sounds.forEach((s, i) => expect(Math.abs(m.sounds[i].time - s)).toBeLessThanOrEqual(1 / FPS))
})

test('the stand-in measures as its own code says', { timeout: 120_000 }, () => {
  const clip = 'src/e2e/fixtures/templates/stand-in/clip.mp4'
  const all = JSON.parse(run('measure', clip, '--json').out)
  expect(all.frames).toBe(192) // 2 + 2.4 + 2 s
  expect(all.cuts.map((c: { frame: number }) => c.frame)).toEqual([60, 132])
  // Where two things touch, --box looks at one. Starts from the Scenes' code, in Frames; each lasts 0.5 s on out-4 (settle).
  const S = 540
  const known = [
    { thing: 'opening words', start: 4.5, box: [0, 400, S, 115] },
    { thing: 'bar', start: 15, box: [0, 524, S, 14] },
    { thing: 'first marker', start: 60 + 3, box: [56, 320, 44, 90] },
    { thing: 'first line', start: 60 + 5.4, box: [118, 320, 400, 90] },
    { thing: 'block, under its words', start: 132 + 1.5, box: [0, 530, S, 54] },
  ]
  for (const { thing, start, box } of known) {
    const m = JSON.parse(run('measure', clip, '--json', `--box=${box.join(',')}`).out)
    const got = m.moves.find((v: { first: number }) => Math.abs(v.first - start) < 3)
    const said = `${thing}: ${JSON.stringify({ ...got, progress: undefined })}`
    expect(Math.abs(got.start - start), said).toBeLessThanOrEqual(1)
    expect(Math.abs(got.long - 15), said).toBeLessThanOrEqual(1)
    expect(got.curve, said).toBe('out-4')
  }
})

test('measure says it in words, in Frames and in seconds, and owns up to a move it cannot tell apart', { timeout: 60_000 }, () => {
  const known = run('measure', source())
  expect(known.out).toMatch(/Cuts: 2\r?\n.*Frame 60 +2\.000 s/)
  expect(known.out).toMatch(/slides .*300 px.*out-3/)
  expect(known.out).not.toMatch(/not clear/)
  const mixed = run('measure', 'src/e2e/fixtures/templates/stand-in/clip.mp4') // a marker and its line overlap
  expect(mixed.out).toMatch(/not clear.*--box=\d+,\d+,\d+,\d+/)
})

test('a file that is not a video says so in plain words', () => {
  const { code, err } = run('measure', 'package.json')
  expect(code).toBe(2)
  expect(err).toMatch(/package\.json is not a video ffmpeg can read/)
  expect(run('measure', 'gone.mp4').err).toMatch(/gone\.mp4 is not there/)
})

test('nothing taken from a source is ever written inside a git repository', () => {
  const dir = temp()
  mkdirSync(join(dir, '.git'))
  for (const [cmd, ...files] of [['stills', source()], ['compare', source(), source()]]) {
    const { code, err } = run(cmd, ...files, join(dir, 'stills'))
    expect(code).toBe(2)
    expect(err).toMatch(/is inside a git repository/)
  }
})
