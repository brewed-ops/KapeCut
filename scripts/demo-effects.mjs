// Makes a film that shows every join, effect and look with its name (ADR 0032). Usage: node scripts/demo-effects.mjs <new folder> [--fps=60] [--4k]
// For a look at all of them at once, and for npm run measure:play. All of its pictures are drawn here.
import { mkdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { EFFECTS, LOOKS } from '../skills/kapecut/effects.mjs'
import { JOINS } from '../skills/kapecut/strips.mjs'

const [folder, ...flags] = process.argv.slice(2)
if (!folder) {
  console.error('Usage: node scripts/demo-effects.mjs <new folder> [--fps=60] [--4k]')
  process.exit(2)
}
const fps = Number(flags.find((f) => f.startsWith('--fps='))?.slice(6) ?? 30)
const [w, h] = flags.includes('--4k') ? [3840, 2160] : [1920, 1080]
const dir = resolve(folder)
mkdirSync(dir) // a new one: it writes over nothing

// Six places, drawn 1920 x 1080 at Scene time t. rnd(i): the same number for the same i, 0 to 1.
const PLACES = `
const rnd = (i) => { const x = Math.sin(i * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x) }
const sky = (g, stops) => { const s = g.createLinearGradient(0, 0, 0, 1080); stops.forEach((c, i) => s.addColorStop(i / (stops.length - 1), c)); g.fillStyle = s; g.fillRect(0, 0, 1920, 1080) }
const ridge = (g, colour, y, high, seed, shift, step = 60) => { g.fillStyle = colour; g.beginPath(); g.moveTo(-100, 1080); for (let x = -100; x <= 2020; x += step) { const u = (x + shift) / 300 + seed * 9; g.lineTo(x, y - high * (0.5 + 0.32 * Math.sin(u) + 0.2 * Math.sin(u * 2.7 + 1) + 0.1 * Math.sin(u * 6.1))) } g.lineTo(2020, 1080); g.fill() }
const disc = (g, x, y, r, colour) => { g.fillStyle = colour; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill() }
const halo = (g, x, y, r, rgb, a) => { const s = g.createRadialGradient(x, y, 0, x, y, r); s.addColorStop(0, 'rgba(' + rgb + ',' + a + ')'); s.addColorStop(1, 'rgba(' + rgb + ',0)'); g.fillStyle = s; g.fillRect(x - r, y - r, 2 * r, 2 * r) }
const PLACES = {
  hills(g, t) {
    sky(g, ['#27365e', '#b8627a', '#f3b36a', '#f9dca0'])
    halo(g, 1240, 560, 620, '255,226,160', 0.8); disc(g, 1240, 560, 92, '#fff3cf')
    ridge(g, '#8d5f7d', 760, 330, 1, t * 14); ridge(g, '#5f4668', 840, 280, 2, t * 30); ridge(g, '#38304f', 930, 240, 3, t * 60, 30); ridge(g, '#1c1c30', 1040, 170, 4, t * 110, 24)
  },
  city(g, t) {
    sky(g, ['#070b1e', '#16224a', '#3a2f66', '#7a3f6d'])
    for (let i = 0; i < 90; i++) disc(g, rnd(i) * 1920, rnd(i + 200) * 420, 1 + rnd(i + 9) * 1.8, 'rgba(255,255,255,' + (0.35 + 0.5 * rnd(i + 5)) + ')')
    for (const [layer, colour, low, wide] of [[0, '#141a38', 420, 150], [1, '#0a0e20', 560, 210]]) for (let i = -1; i < 16; i++) {
      const x = i * wide - ((t * (14 + 26 * layer)) % wide), top = low + rnd(i + layer * 40 + 3) * 260
      g.fillStyle = colour; g.fillRect(x, top, wide * 0.86, 1080 - top)
      for (let a = 0; a < 5; a++) for (let b = 0; b < 14; b++) if (rnd(i * 71 + a * 13 + b * 7 + layer) > 0.55) { g.fillStyle = rnd(a + b * 3 + i) > 0.3 ? '#ffd27a' : '#8fd4ff'; g.fillRect(x + wide * (0.09 + a * 0.15), top + 26 + b * 40, wide * 0.08, 18) }
    }
    g.fillStyle = '#05070f'; g.fillRect(0, 960, 1920, 120)
    for (let i = 0; i < 9; i++) { const x = ((i * 260 + t * 520) % 2300) - 200; halo(g, x, 1010, 70, '255,240,200', 0.9); halo(g, 1920 - x, 1050, 60, '255,60,50', 0.9) }
  },
  beach(g, t) {
    sky(g, ['#2f8fd0', '#8fd0ee', '#e2f4f2'])
    disc(g, 1500, 210, 80, '#fffbe6'); halo(g, 1500, 210, 340, '255,250,220', 0.6)
    for (let i = 0; i < 4; i++) for (let n = 0; n < 5; n++) disc(g, 180 + i * 520 + n * 52 + t * 12, 230 + rnd(i) * 130 - Math.sin(n / 1.3) * 26, 44 + 14 * rnd(n + i), 'rgba(255,255,255,0.85)')
    g.fillStyle = '#12749a'; g.fillRect(0, 560, 1920, 520)
    for (let k = 0; k < 9; k++) { g.strokeStyle = 'rgba(255,255,255,' + (0.16 + k * 0.05) + ')'; g.lineWidth = 2 + k * 0.9; g.beginPath(); for (let x = 0; x <= 1920; x += 20) g.lineTo(x, 585 + k * k * 3.6 + Math.sin(x / (50 + k * 14) + t * 2.2 + k) * (2 + k)); g.stroke() }
    g.fillStyle = '#ecd2a0'; g.beginPath(); g.moveTo(0, 1080); for (let x = 0; x <= 1920; x += 20) g.lineTo(x, 890 + Math.sin(x / 260 + t * 0.9) * 18); g.lineTo(1920, 1080); g.fill()
    g.save(); g.translate(520, 930); g.rotate(-0.14); g.fillStyle = '#7a4a2c'; g.fillRect(-6, -330, 12, 380); for (let i = 0; i < 6; i++) { g.fillStyle = i % 2 ? '#f6efe0' : '#d8432f'; g.beginPath(); g.moveTo(0, -350); g.arc(0, -230, 260, Math.PI * (1.08 + i * 0.14), Math.PI * (1.08 + (i + 1) * 0.14)); g.fill() } g.restore()
  },
  table(g, t) {
    sky(g, ['#3b231a', '#6b3a24', '#a35f34'])
    for (let i = 0; i < 16; i++) halo(g, rnd(i) * 1920, 120 + rnd(i + 30) * 400, 60 + rnd(i + 7) * 70, i % 3 ? '255,196,110' : '255,130,80', 0.5)
    g.fillStyle = '#5a3018'; g.fillRect(0, 780, 1920, 300)
    for (let i = 0; i < 26; i++) { g.fillStyle = 'rgba(30,12,4,' + 0.16 * rnd(i) + ')'; g.fillRect(0, 780 + i * 12, 1920, 2 + 4 * rnd(i + 3)) }
    g.fillStyle = 'rgba(0,0,0,0.35)'; g.beginPath(); g.ellipse(960, 900, 380, 46, 0, 0, 7); g.fill()
    g.fillStyle = '#f0e6d2'; g.beginPath(); g.ellipse(960, 880, 330, 42, 0, 0, 7); g.fill()
    const cup = g.createLinearGradient(740, 0, 1180, 0); cup.addColorStop(0, '#c4552f'); cup.addColorStop(0.4, '#ef8a55'); cup.addColorStop(1, '#8b3218')
    g.strokeStyle = '#c4552f'; g.lineWidth = 34; g.beginPath(); g.ellipse(1185, 700, 74, 84, 0, -1.7, 1.7); g.stroke()
    g.fillStyle = cup; g.beginPath(); g.moveTo(750, 560); g.bezierCurveTo(760, 830, 850, 870, 960, 870); g.bezierCurveTo(1070, 870, 1160, 830, 1170, 560); g.fill()
    g.fillStyle = '#f6d9ba'; g.beginPath(); g.ellipse(960, 560, 210, 46, 0, 0, 7); g.fill(); g.fillStyle = '#3a1c10'; g.beginPath(); g.ellipse(960, 564, 188, 36, 0, 0, 7); g.fill()
    for (let k = 0; k < 3; k++) { g.strokeStyle = 'rgba(255,240,220,0.3)'; g.lineWidth = 24; g.lineCap = 'round'; g.beginPath(); for (let y = 0; y < 280; y += 14) g.lineTo(880 + k * 80 + Math.sin(y / 46 - t * 2.4 + k) * (8 + y / 9), 520 - y); g.stroke() }
  },
  forest(g, t) {
    sky(g, ['#d8ecb8', '#8fc08a', '#2f6a4a'])
    for (const [n, colour, wide, slow] of [[22, '#6fa67a', 26, 10], [15, '#3f7a58', 46, 26], [9, '#17402f', 84, 60]]) for (let i = -1; i < n + 1; i++) { const x = (i + rnd(i + n)) * (1920 / n) - ((t * slow) % (1920 / n)); g.fillStyle = colour; g.fillRect(x, 0, wide, 1080); for (let b = 0; b < 6; b++) { g.beginPath(); g.ellipse(x + wide / 2 + (rnd(i * 9 + b + n) - 0.5) * wide * 5, rnd(i * 5 + b) * 360, wide * 2.2, wide * 0.9, 0, 0, 7); g.fill() } }
    for (let i = 0; i < 5; i++) { g.fillStyle = 'rgba(255,250,205,' + (0.1 + 0.05 * Math.sin(t * 1.2 + i)) + ')'; g.beginPath(); g.moveTo(300 + i * 330, 0); g.lineTo(460 + i * 330, 0); g.lineTo(140 + i * 330, 1080); g.lineTo(-120 + i * 330, 1080); g.fill() }
    ridge(g, '#0e2a1f', 1060, 130, 5, t * 90, 18)
  },
  road(g, t) {
    sky(g, ['#1f5f8f', '#8cc4d6', '#f7d9a8', '#f4b06a'])
    ridge(g, '#b4623c', 640, 260, 6, t * 8, 90); ridge(g, '#8f4326', 660, 140, 7, t * 14, 50)
    g.fillStyle = '#d89a5a'; g.fillRect(0, 620, 1920, 460); g.fillStyle = '#3d3a40'; g.beginPath(); g.moveTo(915, 620); g.lineTo(1005, 620); g.lineTo(1700, 1080); g.lineTo(220, 1080); g.fill()
    for (let i = 0; i < 9; i++) { const z = ((i + t * 2.2) % 9) / 9, p = z * z * z, y = 620 + p * 460; g.fillStyle = '#f6e7b8'; g.fillRect(960 - 2 - p * 13, y, 4 + p * 26, 4 + p * 70); for (const s of [-1, 1]) { const x = 960 + s * (120 + p * 1500); g.fillStyle = '#7a5a34'; g.fillRect(x, y - 20 - p * 380, 3 + p * 22, 20 + p * 380) } }
  },
}`
const page = (place, small, name) => `<!doctype html><meta charset="utf-8"><style>body{margin:0;background:#000}</style><canvas id="c"></canvas><script>${PLACES}
const k = ${w / 1920} * Number(new URLSearchParams(location.search).get('scale') ?? 1)
const c = Object.assign(document.getElementById('c'), { width: 2 * Math.round(960 * k), height: 2 * Math.round(540 * k) }), g = c.getContext('2d')
window.TOTAL = 3
window.renderAt = (t) => {
  g.setTransform(k, 0, 0, k, 0, 0)
  PLACES['${place}'](g, t)
  g.textAlign = 'center'; g.fillStyle = '#fff'; g.shadowColor = 'rgba(0,0,0,0.75)'; g.shadowBlur = 28 * k
  g.font = '700 30px Helvetica'; g.letterSpacing = '6px'; g.fillText(${JSON.stringify(small.toUpperCase())}, 960, 150)
  g.font = '900 88px Helvetica'; g.letterSpacing = '0px'; g.fillText(${JSON.stringify(name)}, 960, 246)
  g.shadowBlur = 0
}
</script>`
const NAMES = Object.keys(JOINS).map((k) => [k, ({ dip: 'Dip to black', push: 'Push', 'zoom-out': 'Zoom out', zoom: 'Zoom through', whip: 'Whip', burn: 'Film burn', page: 'Page turn', paper: 'Torn paper', clock: 'Clock', blur: 'Blur over', fade: 'Cross fade', flash: 'Flash' })[k] ?? k[0].toUpperCase() + k.slice(1)])
const places = ['hills', 'city', 'beach', 'table', 'forest', 'road']
const scenes = []
const add = (id, small, name, more) => {
  const file = `${id}.html`
  writeFileSync(join(dir, file), page(places[scenes.length % places.length], small, name))
  scenes.push({ file, ...more })
}
const LONG = { fade: 0.6, dip: 0.6, page: 0.9, paper: 0.9, ink: 1, burn: 0.9, clock: 0.8, whip: 0.45, spin: 0.6, glitch: 0.5, flash: 0.5 }
add('start', 'joins, effects and looks', 'All of them', { from: 0.5, to: 2 })
for (const [kind, name] of NAMES) add(`join-${kind}`, 'transition', name, { from: 0.6, to: 2.2, join: { kind, length: LONG[kind] ?? 0.7 } })
for (const [kind, { name }] of Object.entries(EFFECTS)) add(`effect-${kind}`, 'effect', name, { from: 0.4, to: 2.4, effects: [{ kind, from: 0.9 }] })
for (const [look, name] of Object.entries(LOOKS)) add(`look-${look}`, 'look', name, { from: 0.5, to: 1.8, color: { look, strength: 0.8 } })
writeFileSync(join(dir, 'project.json'), JSON.stringify({ name: 'all-effects', size: { w, h }, fps, scenes }, null, 2))
console.log(`${dir}: ${scenes.length} Scenes, ${scenes.reduce((n, s) => n + s.to - s.from, 0).toFixed(1)}s, ${w} x ${h} at ${fps}`)
