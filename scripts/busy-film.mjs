// A long and busy film for scripts/measure-timeline.mjs and scripts/shot-busy.mjs (#108): 40 Strips, 12 sounds, 300 Parts, with every kind
// of edit: cut, split, faster, slower, held, off, joins, fades, volume points, markers and Parts with points.
import { cpSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const LANES = ['layout', 'type', 'type', 'camera', 'light', 'layout', 'type', 'light', 'camera']
const COLOURS = ['#d98e2b', '#7ccf9b', '#8fb8de', '#d9a5b3', '#c9b458', '#9aa7d8']

// A mono 16-bit WAV at 8 kHz: `s` seconds of a tone that swells.
function wav(s, pitch) {
  const n = Math.round(8000 * s)
  const b = Buffer.alloc(44 + n * 2)
  b.write('RIFF', 0), b.writeUInt32LE(36 + n * 2, 4), b.write('WAVEfmt ', 8), b.writeUInt32LE(16, 16), b.writeUInt16LE(1, 20), b.writeUInt16LE(1, 22)
  b.writeUInt32LE(8000, 24), b.writeUInt32LE(16000, 28), b.writeUInt16LE(2, 32), b.writeUInt16LE(16, 34), b.write('data', 36), b.writeUInt32LE(n * 2, 40)
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin(i / pitch) * 9000 * Math.abs(Math.sin(i / 3000))), 44 + i * 2)
  return b
}

/** Scene page n, 3 s long, w x h, with `count` Parts that can be edited. */
const scene = (n, w, h, count) => {
  const u = Math.min(w, h) / 100
  const parts = Array.from({ length: count }, (_, i) => {
    const lane = LANES[i % LANES.length]
    const from = +((i * 0.31) % 1.6).toFixed(2)
    const box = { x: Math.round((6 + ((i * 17) % 50)) * (w / 100)), y: Math.round((8 + ((i * 23) % 70)) * (h / 100)), w: Math.round(w * 0.36), h: Math.round(h * 0.12) }
    return {
      id: `p${i}`, lane, from, to: +(from + 1.2).toFixed(2), color: COLOURS[(n + i) % COLOURS.length], ease: 'settle', opacity: 1, turn: 0, ...box,
      ...(lane === 'type' ? { text: `Line ${i + 1} of ${n + 1}`, size: Math.round(6 * u) } : { label: `${lane} ${i + 1}` }),
    }
  })
  return `<!doctype html><canvas id="c"></canvas><script src="kc-parts.js"></script><script>
const c = document.getElementById('c'), k = Number(new URLSearchParams(location.search).get('scale') ?? 1)
c.width = 2 * Math.round(${w} * k / 2); c.height = 2 * Math.round(${h} * k / 2)
const g = c.getContext('2d'); g.scale(k, k)
window.TOTAL = 3
window.EVENTS = [{ name: 'hit', t: 0.6 }, { name: 'whoosh', t: 2 }]
window.renderAt = kcParts(${JSON.stringify(parts)}, (t, parts) => {
  g.globalAlpha = 1; g.fillStyle = '${['#201c18', '#26303a', '#2f2622', '#1d2a26'][n % 4]}'; g.fillRect(0, 0, ${w}, ${h})
  for (const p of Object.values(parts)) if (p.on) {
    g.save(); g.globalAlpha = p.opacity * p.enter(0.4)
    g.translate(p.x + p.w / 2, p.y + p.h / 2); g.rotate(p.turn * Math.PI / 180); g.translate(-p.w / 2, -p.h / 2)
    g.fillStyle = p.color
    if (p.text === undefined) { g.fillRect(0, 0, p.w, p.h) } else { g.font = '700 ' + p.size + 'px sans-serif'; g.fillText(p.text, 0, p.h * 0.7) }
    g.restore()
  }
})
</script>`
}

/** Writes the film into dir. Returns how much of each it has. */
export function busyFilm(dir, { w = 1920, h = 1080, skill = 'skills/kapecut' } = {}) {
  const pages = 36 // four of them are in the film twice, after a split
  const file = (n) => `scene-${String(n + 1).padStart(2, '0')}.html`
  const twice = [4, 12, 20, 28]
  // 300 clips over 40 Strips: 7 or 8 in each.
  const counts = Array.from({ length: pages }, (_, n) => (twice.includes(n) || n % 2 ? 8 : 7))
  const total = () => counts.reduce((sum, c, n) => sum + c * (twice.includes(n) ? 2 : 1), 0)
  for (let n = 0; total() !== 300; n = (n + 1) % pages) if (!twice.includes(n)) counts[n] += Math.sign(300 - total())
  counts.forEach((count, n) => writeFileSync(join(dir, file(n)), scene(n, w, h, count)))
  cpSync(join(skill, 'kc-parts.js'), join(dir, 'kc-parts.js'))
  const scenes = Array.from({ length: pages }, (_, n) => {
    if (twice.includes(n)) return [{ file: file(n), to: 2.2 }, { file: file(n), from: 0.2 }]
    if (n === 2) return [{ file: file(n), speed: 1.5 }]
    if (n === 7) return [{ file: file(n), speed: 0.5 }]
    if (n === 9) return [{ file: file(n), hold: 1.2, length: 2 }]
    if (n === 15) return [{ file: file(n), off: true }]
    const join = { 3: { kind: 'fade', length: 0.6 }, 6: { kind: 'push', length: 0.5 }, 18: { kind: 'wipe', length: 0.5 }, 24: { kind: 'dip', length: 0.6 } }[n]
    return [join ? { file: file(n), from: 0.4, join } : file(n)]
  }).flat()
  const audio = Array.from({ length: 12 }, (_, i) => {
    const name = `sound-${String(i + 1).padStart(2, '0')}.wav`
    const length = i ? 6 + i : 110
    writeFileSync(join(dir, name), wav(length, 3 + i))
    if (!i) return { file: name, start: 0, volume: 0.6, fadeIn: 1, fadeOut: 2, points: Array.from({ length: 24 }, (_, p) => ({ time: 2 + p * 4.5, volume: p % 2 ? 0.2 : 0.7 })) }
    return { file: name, start: i * 8.5, volume: 0.5, ...(i % 3 === 0 && { from: 1, fadeIn: 0.5 }), ...(i % 4 === 0 && { fadeOut: 1 }), ...(i === 5 && { muted: true }), ...(i === 7 && { locked: true }) }
  })
  const markers = Array.from({ length: 8 }, (_, i) => ({ id: `m${i}`, time: 5 + i * 12, name: `beat ${i + 1}` }))
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ name: 'busy', size: { w, h }, fps: 30, scenes, audio, markers }, null, 2))
  writeFileSync(join(dir, 'edits.json'), JSON.stringify({ version: 1, scenes: { [file(0)]: { p1: { text: 'Fresh bread' }, p0: { x: { points: [[0, 100], [0.6, 700], [1.1, 300]] }, y: { points: [[0, 100], [0.6, 300], [1.1, 500]] } } } } }))
  return { strips: scenes.length, sounds: audio.length, parts: total() }
}
