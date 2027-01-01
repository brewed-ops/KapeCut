import { expect, test } from '@playwright/test'
import { execFileSync, spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir, userInfo } from 'node:os'
import { join, resolve } from 'node:path'
import { wav } from './wav'

// The skill's Final check is check-scenes.mjs, run by users' Agents with plain node (#25). This runs it the way
// skills/kapecut/SKILL.md says to, so a broken checker fails here instead of in someone's install.
const skill = readFileSync('skills/kapecut/SKILL.md', 'utf8')
const finalCheck = /## Final check[\s\S]*?```sh\r?\n([\s\S]*?)```/.exec(skill)?.[1] ?? ''
// ready-env's temp home breaks Edge's launch ("requires a non-default data directory"): give it the real one.
const home = userInfo().homedir
// An empty global npm folder, so a Playwright installed globally on this machine never answers for "not installed".
const noGlobal = mkdtempSync(join(tmpdir(), 'kapecut-npm-'))

function run(script: string, project: string, cwd = process.cwd(), extra: string[] = []) {
  const r = spawnSync('node', [script, project, ...extra], { cwd, encoding: 'utf8', timeout: 110_000, env: { ...process.env, USERPROFILE: home, HOME: home, npm_config_prefix: noGlobal, NODE_PATH: '' } })
  return { code: r.status, out: `${r.stdout}${r.stderr}` }
}

function project(scenes: Record<string, string>) {
  const dir = mkdtempSync(join(tmpdir(), 'kapecut-final-'))
  cpSync('examples/hello/hello.html', join(dir, 'hello.html'))
  for (const [name, html] of Object.entries(scenes)) writeFileSync(join(dir, name), html)
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ size: { w: 1080, h: 1920 }, fps: 30, scenes: ['hello.html', ...Object.keys(scenes)] }))
  return dir
}
const scene = (body: string, head = '') => `<!doctype html><canvas id="c" width="1080" height="1920"></canvas>${head}<script>${body}</script>`

test('SKILL.md makes the checker the Final check', () => {
  expect(finalCheck).toContain('node <this skill folder>/check-scenes.mjs <project folder>')
  expect(skill).toMatch(/Done when every Scene passes/)
})

test('the checker passes good Scenes and fails broken ones, with the error and exit 1', () => {
  test.setTimeout(300_000) // two checker runs of up to 110 s each
  const script = resolve('skills/kapecut/check-scenes.mjs')
  const good = project({})
  const stills = mkdtempSync(join(tmpdir(), 'kapecut-stills-'))
  const pass = run(script, good, process.cwd(), [stills, '--at=1.5'])
  expect(pass.out).toContain('PASS hello.html')
  expect(pass.code).toBe(0)
  expect(existsSync(join(stills, 'scene-1-end.png'))).toBe(true)
  expect(existsSync(join(stills, 'scene-1-t1.5.png'))).toBe(true)

  // A Scene that draws a Video file: KapeCut's /kc-video.js is missing here, the stand-in draws it, no error.
  const broken = project({
    'throws.html': scene('window.TOTAL = 3; window.renderAt = () => {}; kc.missing()'),
    'no-total.html': scene('window.renderAt = () => {}'),
    'bad-render.html': scene("window.TOTAL = 3; window.renderAt = () => { throw new Error('boom') }"),
    'video.html': scene("const g = document.getElementById('c').getContext('2d'); const s = kcVideo('speaker.mp4'); window.TOTAL = 1; window.ready = s.ready; window.renderAt = async (t) => g.drawImage(await s.frameAt(t), 0, 0, 1080, 1920)", '<script src="/kc-video.js"></script>'),
  })
  const json = JSON.parse(readFileSync(join(broken, 'project.json'), 'utf8'))
  json.scenes.push('../outside.html')
  json.audio = [{ file: 'gone.mp3', start: 0 }]
  writeFileSync(join(broken, 'project.json'), JSON.stringify(json))
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=red:s=64x64:r=30:d=1', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', join(broken, 'speaker.mp4')], { timeout: 30_000 })
  const { code, out } = run(script, broken)
  expect(out).toMatch(/FAIL throws\.html\r?\n {2}.*kc/)
  expect(out).toMatch(/FAIL no-total\.html\r?\n {2}.*TOTAL/)
  expect(out).toMatch(/FAIL bad-render\.html\r?\n {2}.*boom/)
  expect(out).toContain('PASS video.html')
  expect(out).toMatch(/FAIL \.\.\/outside\.html\r?\n {2}.*inside the Project folder/)
  expect(out).toMatch(/FAIL audio gone\.mp3\r?\n {2}.*is missing/)
  expect(out).toContain('5 failed')
  expect(code).toBe(1)
})

test('the checker names each bad Part of a Scene and why, and passes good ones (ADR 0009)', () => {
  const dir = project({
    'parts.html': scene("window.TOTAL = 2; window.renderAt = () => {}; window.PARTS = [{ lane: 'type', label: 'headline', from: 0.2, to: 1, box: { x: 0, y: 0, w: 1080, h: 200 }, ease: 'pop' }]"),
    'bad-parts.html': scene("window.TOTAL = 2; window.renderAt = () => {}; window.PARTS = [{ lane: 'type', label: 'good', from: 0, to: 1 }, { lane: 'text', label: 'headline', from: 0, to: 1 }, { lane: 'light', label: 'late', from: 2.5, to: 3 }]"),
    'parts-throw.html': scene("window.TOTAL = 2; window.renderAt = () => {}; Object.defineProperty(window, 'PARTS', { get() { throw new Error('boom') } })"),
  })
  const { code, out } = run(resolve('skills/kapecut/check-scenes.mjs'), dir)
  expect(out).toContain('PASS parts.html')
  expect(out).toMatch(/FAIL bad-parts\.html\r?\n {2}Part 2 "headline": lane must be one of layout, type, camera, light\r?\n {2}Part 3 "late": it is outside the Scene, which is 2 s long\r?\n/)
  expect(out).toMatch(/FAIL parts-throw\.html\r?\n {2}PARTS could not be read/)
  expect(out).toContain('2 failed')
  expect(code).toBe(1)
})

test('a type Part under what a chosen platform covers is a warning, never a failure (ADR 0012)', () => {
  test.setTimeout(300_000) // three checker runs
  const part = (lane: string, label: string, y: number) => `{ lane: '${lane}', label: '${label}', from: 0, to: 1, box: { x: 200, y: ${y}, w: 640, h: 200 } }`
  // 900: inside every platform's box but across TikTok's wider right side. 100: under the top of both. A picture may go there.
  const dir = project({
    'zone.html': scene(`window.TOTAL = 2; window.renderAt = () => {}; window.PARTS = [${part('type', 'free', 500)}, ${part('type', 'low', 900)}, ${part('type', 'high', 100)}, ${part('layout', 'photo', 100)}]`),
  })
  const set = (platforms: unknown) => writeFileSync(join(dir, 'project.json'), JSON.stringify({ size: { w: 1080, h: 1920 }, fps: 30, scenes: ['zone.html'], platforms }))
  const check = () => run(resolve('skills/kapecut/check-scenes.mjs'), dir)
  set(['tiktok', 'youtube-shorts'])
  const { code, out } = check()
  expect(out).toMatch(/PASS zone\.html\r?\n {2}warning: type Part "low" reaches into what TikTok \(right\) covers\r?\n {2}warning: type Part "high" reaches into what TikTok \(top\) and YouTube Shorts \(top\) cover\r?\n/)
  expect(out.match(/warning:/g)).toHaveLength(2)
  expect(code).toBe(0)
  set(undefined) // an older Project
  expect(check().out).not.toContain('warning:')
  set(['myspace']) // KapeCut refuses it too
  const bad = check()
  expect(bad.out).toContain('project.json: "platforms" must be a list of tiktok')
  expect(bad.code).toBe(2)
})

test('a type Part on a path is looked at where it is in each Frame, not in all it goes over (#106)', () => {
  const part = (id: string) => `{ id: '${id}', lane: 'type', text: '${id}', from: 0.5, x: 200, y: 500, w: 200, h: 200 }`
  const dir = project({ 'moving.html': scene(`window.TOTAL = 2; window.renderAt = kcParts([${part('clear')}, ${part('high')}], () => {})`, '<script src="kc-parts.js"></script>') })
  cpSync('skills/kapecut/kc-parts.js', join(dir, 'kc-parts.js'))
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ size: { w: 1080, h: 1920 }, fps: 30, scenes: ['moving.html'], platforms: ['tiktok'] }))
  // clear: from the right down to the left, past the corner TikTok's buttons are in. high: up under the top and back.
  const edits = { clear: { x: { points: [[0, 700], [1, 200]] }, y: { points: [[0, 500], [1, 900]] } }, high: { y: { points: [[0, 500], [0.5, 60], [1, 500]] } } }
  writeFileSync(join(dir, 'edits.json'), JSON.stringify({ version: 1, scenes: { 'moving.html': edits } }))
  const { code, out } = run(resolve('skills/kapecut/check-scenes.mjs'), dir)
  expect(out).toMatch(/PASS moving\.html\r?\n {2}warning: type Part "high" reaches into what TikTok \(top\) covers\r?\n/)
  expect(out.match(/warning:/g)).toHaveLength(1)
  expect(code).toBe(0)
})

test('a join has a still of its middle, drawn as KapeCut draws it, and says when it cannot be as asked (ADR 0013)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'kapecut-final-'))
  for (const [f, colour] of [['a.html', '#f00'], ['b.html', '#00f']])
    writeFileSync(join(dir, f), `<canvas id="c" width="64" height="64"></canvas><script>const g = c.getContext('2d'); window.TOTAL = 1; window.renderAt = () => { g.fillStyle = '${colour}'; g.fillRect(0, 0, 64, 64) }</script>`)
  const fade = (length: number) => ({ kind: 'fade', length })
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ size: { w: 64, h: 64 }, fps: 30, scenes: [{ file: 'a.html', join: fade(0.2) }, { file: 'b.html', join: fade(0.1) }, { file: 'a.html', join: fade(3) }] }))
  const stills = join(mkdtempSync(join(tmpdir(), 'kapecut-stills-')), 'new')
  const { code, out } = run(resolve('skills/kapecut/check-scenes.mjs'), dir, process.cwd(), [stills])
  expect(code).toBe(0)
  expect(out).toContain('the join into a.html, number 1 in the film: no Scene comes before it, so nothing is drawn')
  expect(out).toContain('the join into a.html, number 3 in the film: it is 1.00s long and not 3.00s, as it takes at most half of each Scene')
  expect(out).not.toContain('number 2 in the film')
  // Three Frames, the middle one half and half.
  const [r, g, b] = execFileSync('ffmpeg', ['-v', 'error', '-i', join(stills, 'join-2-middle.png'), '-vf', 'scale=1:1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { timeout: 30_000 })
  for (const [is, want] of [[r, 128], [g, 0], [b, 128]]) expect(Math.abs(is - want)).toBeLessThan(4)
})

test('effects, colour and a newer join have stills too, and too many flashes are said (ADR 0032)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'kapecut-final-'))
  for (const [f, colour] of [['a.html', '#f00'], ['b.html', '#00f']])
    writeFileSync(join(dir, f), `<canvas id="c" width="64" height="64"></canvas><script>const g = c.getContext('2d'); window.TOTAL = 2; window.renderAt = () => { g.fillStyle = '${colour}'; g.fillRect(0, 0, 64, 64) }</script>`)
  const film = { size: { w: 64, h: 64 }, fps: 30, scenes: [{ file: 'a.html', color: { look: 'mono' }, effects: [{ kind: 'flash', bpm: 170 }] }, { file: 'b.html', join: { kind: 'doors', length: 0.4 } }], effects: [{ kind: 'flash', start: 0.5, end: 1.5 }] }
  const save = (more = {}) => writeFileSync(join(dir, 'project.json'), JSON.stringify({ ...film, ...more }))
  save()
  const stills = mkdtempSync(join(tmpdir(), 'kapecut-stills-'))
  const { code, out } = run(resolve('skills/kapecut/check-scenes.mjs'), dir, process.cwd(), [stills])
  expect(out).not.toContain('no still of it')
  expect(out).toContain('more than three flashes within a second')
  expect(code).toBe(0)
  const rgb = (file: string, crop: string) => [...execFileSync('ffmpeg', ['-v', 'error', '-i', join(stills, file), '-vf', `${crop},scale=1:1`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { timeout: 30_000 })]
  const [r, g, b] = rgb('strip-1-effects.png', 'crop=32:32')
  expect(Math.max(r, g, b) - Math.min(r, g, b)).toBeLessThan(6) // black and white
  const [middle, edge] = [rgb('join-2-middle.png', 'crop=8:32:28:16'), rgb('join-2-middle.png', 'crop=6:32:0:16')]
  expect(middle[2]).toBeGreaterThan(200) // the new one, between the doors
  expect(edge[2]).toBeLessThan(middle[2] / 2) // the old one, on them, in black and white
  expect(Math.abs(edge[0] - edge[2])).toBeLessThan(6)
  expect(existsSync(join(stills, 'effect-1-middle.png'))).toBe(true)
  save({ effects: [{ kind: 'sparkle', start: 0, end: 1 }] })
  expect(run(resolve('skills/kapecut/check-scenes.mjs'), dir, process.cwd(), [stills])).toMatchObject({ code: 2, out: expect.stringContaining('"effects" must each have a "kind"') })
})

test('a Scene of several Strips is checked once, with stills of what each shows; one it got too short for is a warning (ADR 0013)', () => {
  test.setTimeout(300_000)
  const dir = project({ 'cut.html': scene('window.TOTAL = 2; window.renderAt = () => {}') })
  const set = (scenes: unknown[]) => writeFileSync(join(dir, 'project.json'), JSON.stringify({ size: { w: 1080, h: 1920 }, fps: 30, scenes }))
  const stills = mkdtempSync(join(tmpdir(), 'kapecut-stills-'))
  const check = () => run(resolve('skills/kapecut/check-scenes.mjs'), dir, process.cwd(), [stills])
  set(['hello.html', { file: 'cut.html', to: 1, speed: 2 }, { file: 'cut.html', from: 2.5 }, { file: 'cut.html', off: true }])
  const { code, out } = check()
  expect(out.match(/PASS/g)).toHaveLength(2)
  expect(out).toMatch(/PASS cut\.html\r?\n {2}warning: its Strip, number 3 in the film: It should start at 2\.50s, but cut\.html is only 2\.00s long now, so it shows one Frame\r?\n/)
  expect(out).toContain('All 2 Scenes pass')
  expect(code).toBe(0)
  expect(['scene-1-start', 'scene-2-middle', 'strip-2-start', 'strip-2-end', 'strip-3-middle', 'strip-1-start', 'strip-4-start'].map((f) => existsSync(join(stills, `${f}.png`)))).toEqual([true, true, true, true, true, false, false])
  set(['hello.html', { file: 'cut.html', speed: 9 }])
  const bad = check()
  expect(bad.out).toContain('Scene 2 (cut.html): "speed" must be from 0.25 to 4')
  expect(bad.code).toBe(2)
})

test('a sound cut past the end of its file is a warning, one KapeCut refuses stops the check (#99)', () => {
  test.setTimeout(300_000)
  const dir = project({})
  writeFileSync(join(dir, 'tone.wav'), wav(2))
  const json = JSON.parse(readFileSync(join(dir, 'project.json'), 'utf8'))
  const check = (audio: unknown[]) => (writeFileSync(join(dir, 'project.json'), JSON.stringify({ ...json, audio })), run(resolve('skills/kapecut/check-scenes.mjs'), dir))
  const { code, out } = check([{ file: 'tone.wav', start: 0, from: 0.5, to: 1.5, fadeOut: 1 }, { file: 'tone.wav', start: 1, from: 3 }])
  expect(out).toContain('warning: audio tone.wav: It should start at 3.00s of the file, but tone.wav is only 2.00s long now, so nothing plays')
  expect(out.match(/warning:/g)).toHaveLength(1)
  expect(code).toBe(0)
  const bad = check([{ file: 'tone.wav', start: 0, from: 2, to: 1 }])
  expect(bad.out).toContain('project.json: audio[0].to must be seconds into the sound file, after "from"')
  expect(bad.code).toBe(2)
})

test("a clip's voice that is not in step with its picture fails its Scene; one that is not heard is a warning (ADR 0017)", () => {
  const clip = (second: string) => scene(`const g = document.getElementById('c').getContext('2d'); const s = kcVideo('footage/me.mp4'); window.TOTAL = 3; window.ready = s.ready; window.renderAt = async (t) => g.drawImage(await s.frameAt(${second}), 0, 0, 1080, 1920)`, '<script src="/kc-video.js"></script>')
  const dir = project({ 'good.html': clip('t + 1'), 'late.html': clip('t + 1.2'), 'fast.html': clip('1 + t * 1.1') })
  mkdirSync(join(dir, 'footage'))
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=red:s=64x64:r=30:d=5', '-f', 'lavfi', '-i', 'sine=d=5', '-map', '0', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', join(dir, 'footage/me.mp4'), '-map', '1', join(dir, 'footage/me.voice.flac')], { timeout: 30_000 })
  const voice = (name: string) => ({ file: 'footage/me.voice.flac', scene: name, start: 0, from: 1, to: 4, volume: 1 })
  const json = JSON.parse(readFileSync(join(dir, 'project.json'), 'utf8'))
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ ...json, audio: ['good.html', 'late.html', 'fast.html', 'gone.html'].map(voice) }))
  const { code, out } = run(resolve('skills/kapecut/check-scenes.mjs'), dir)
  expect(out).toContain('PASS good.html')
  expect(out).toMatch(/FAIL late\.html\r?\n {2}the voice footage\/me\.voice\.flac is not in step: at 0\.00s the Scene draws second 1\.20 of the clip, and the voice is at second 1\.00/)
  expect(out).toMatch(/FAIL fast\.html\r?\n {2}the voice footage\/me\.voice\.flac is not in step/)
  expect(out).toContain('warning: audio footage/me.voice.flac: the film does not show its Scene gone.html, so it is not heard')
  expect(code).toBe(1)
})

test('the stills show the captions of what was heard, and none when they are off (ADR 0023)', () => {
  test.setTimeout(240_000)
  const VOICE = 'footage/talk.voice.flac'
  const still = (captions: unknown) => {
    const dir = project({ 'talk.html': scene("const g = document.getElementById('c').getContext('2d'); window.TOTAL = 2; window.renderAt = kcParts([], () => { g.fillStyle = '#ff0000'; g.fillRect(0, 0, 1080, 1920) })", '<script src="kc-parts.js"></script>') })
    cpSync('skills/kapecut/kc-parts.js', join(dir, 'kc-parts.js'))
    for (const d of ['footage', '.kapecut']) mkdirSync(join(dir, d))
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'sine=d=2', join(dir, VOICE)], { timeout: 30_000 })
    writeFileSync(join(dir, '.kapecut/words.json'), JSON.stringify({ version: 1, clips: { [VOICE]: { bytes: readFileSync(join(dir, VOICE)).length, words: [['Good', 0.5, 1], ['morning.', 1, 1.6]] } } }))
    writeFileSync(join(dir, 'project.json'), JSON.stringify({ size: { w: 1080, h: 1920 }, fps: 30, scenes: ['talk.html'], audio: [{ file: VOICE, scene: 'talk.html', start: 0, from: 0, to: 2 }], captions }))
    const stills = mkdtempSync(join(tmpdir(), 'kapecut-stills-'))
    const { out } = run(resolve('skills/kapecut/check-scenes.mjs'), dir, process.cwd(), [stills, '--at=1.2'])
    expect(out).toContain('PASS talk.html')
    // Of the still made small: how many of its points are not the red ground.
    const rgb = execFileSync('ffmpeg', ['-v', 'error', '-i', join(stills, 'scene-1-t1.2.png'), '-vf', 'scale=108:192:flags=neighbor', '-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1'], { timeout: 30_000 })
    return Array.from({ length: 108 * 192 }, (_, i) => rgb[i * 3]).filter((red) => red < 200).length
  }
  expect(still({})).toBeGreaterThan(50)
  expect(still(false)).toBe(0)
})

test('a recording laid over the film has its captions in the stills of the Scene in which each word is said (ADR 0023)', () => {
  test.setTimeout(240_000)
  const REC = 'footage/my-voice.wav'
  const page = scene("const g = document.getElementById('c').getContext('2d'); window.TOTAL = 2; window.renderAt = kcParts([], () => { g.fillStyle = '#ff0000'; g.fillRect(0, 0, 1080, 1920) })", '<script src="kc-parts.js"></script>')
  const dir = project({ 'one.html': page, 'two.html': page })
  cpSync('skills/kapecut/kc-parts.js', join(dir, 'kc-parts.js'))
  for (const d of ['footage', '.kapecut']) mkdirSync(join(dir, d))
  writeFileSync(join(dir, REC), wav(4))
  // Said from second 3 of the film on: second 1 of the second Scene.
  writeFileSync(join(dir, '.kapecut/words.json'), JSON.stringify({ version: 1, clips: { [REC]: { bytes: 1, words: [['Good', 3, 3.4], ['morning.', 3.4, 3.9]] } } }))
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ size: { w: 1080, h: 1920 }, fps: 30, scenes: ['one.html', 'two.html'], audio: [{ file: REC, start: 0 }], captions: {} }))
  const stills = mkdtempSync(join(tmpdir(), 'kapecut-stills-'))
  const { out, code } = run(resolve('skills/kapecut/check-scenes.mjs'), dir, process.cwd(), [stills, '--at=0.5,1.2'])
  expect(out).toContain('PASS two.html')
  expect(code).toBe(0)
  const drawn = (still: string) => {
    const rgb = execFileSync('ffmpeg', ['-v', 'error', '-i', join(stills, still), '-vf', 'scale=108:192:flags=neighbor', '-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1'], { timeout: 30_000 })
    return Array.from({ length: 108 * 192 }, (_, i) => rgb[i * 3]).filter((red) => red < 200).length
  }
  expect(drawn('scene-1-t1.2.png')).toBe(0)
  expect(drawn('scene-2-t0.5.png')).toBe(0)
  expect(drawn('scene-2-t1.2.png')).toBeGreaterThan(50)
})

test('a film with a Brand: another font, and a logo that is stretched, drawn anew or nowhere, each fails', () => {
  test.setTimeout(300_000) // two checker runs
  const draws = (body: string, more = '') => scene(`const g = document.getElementById('c').getContext('2d'); const logo = Object.assign(new Image(), { src: 'brand/logo-0123456789ab.svg' }); window.TOTAL = 1; window.ready = Promise.all([logo.decode(), window.brandFonts]); window.renderAt = () => { ${body} }; ${more}`, '<script src="brand/fonts.js"></script>')
  const words = (font: string) => `g.font = '80px ${font}'; g.fillText('Fresh cups', 100, 400);`
  const withBrand = (scenes: Record<string, string>) => {
    const dir = project(scenes)
    mkdirSync(join(dir, 'brand'))
    writeFileSync(join(dir, 'brand/brand.json'), JSON.stringify({ version: 1, name: 'Lola', logos: { dark: { file: 'logo-0123456789ab.svg', clear: true } }, colours: [], fonts: { headline: { family: 'Archivo Black' }, text: { family: 'Archivo Black' } }, captions: '' }))
    writeFileSync(join(dir, 'brand/logo-0123456789ab.svg'), '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="20"><path fill="#ff5722" d="M0 0h40v20H0z"/></svg>')
    cpSync('src/renderer/styles/fonts/archivo-black-latin.woff2', join(dir, 'brand/font.woff2'))
    writeFileSync(join(dir, 'brand/fonts.js'), "{ const f = new FontFace('Archivo Black', 'url(brand/font.woff2)'); document.fonts.add(f); window.brandFonts = f.load() }")
    writeFileSync(join(dir, 'project.json'), JSON.stringify({ size: { w: 1080, h: 1920 }, fps: 30, scenes: Object.keys(scenes) }))
    return dir
  }
  const good = run(resolve('skills/kapecut/check-scenes.mjs'), withBrand({ 'good.html': draws(`${words('"Archivo Black"')} g.drawImage(logo, 100, 600, 800, 400)`) }))
  expect(good.out).toContain('PASS good.html')
  expect(good.code).toBe(0)
  const { out, code } = run(resolve('skills/kapecut/check-scenes.mjs'), withBrand({
    'font.html': draws(words('Georgia')),
    'wide.html': draws('g.drawImage(logo, 100, 600, 800, 200)'),
    'anew.html': draws('g.fillRect(100, 600, 400, 200)', "window.PARTS = [{ lane: 'layout', label: 'Our logo', from: 0, to: 1 }]"),
  }))
  expect(out).toMatch(/FAIL font\.html\r?\n {2}“Fresh cups” is in Georgia/)
  expect(out).toMatch(/FAIL wide\.html\r?\n {2}The logo .* is stretched, 2\.00 times too wide/)
  expect(out).toMatch(/FAIL anew\.html\r?\n {2}“Our logo” is a logo that was drawn anew/)
  expect(code).toBe(1)
  const none = run(resolve('skills/kapecut/check-scenes.mjs'), withBrand({ 'plain.html': draws(words('"Archivo Black"')) }))
  expect(none.out).toMatch(/FAIL brand\r?\n {2}The Brand's logo is nowhere in the film/)
  expect(none.code).toBe(1)
})

test('without Playwright the checker says how to install it and runs the still check', () => {
  test.setTimeout(300_000) // up to 30 s a Scene in the fallback
  // A copy of the skill outside the repo, run from outside it: no node_modules resolves Playwright.
  const root = mkdtempSync(join(tmpdir(), 'kapecut-skill-'))
  cpSync('skills/kapecut', join(root, 'kapecut'), { recursive: true })
  const script = join(root, 'kapecut', 'check-scenes.mjs')

  const pass = run(script, project({}), root)
  expect(pass.out).toContain('npm install playwright')
  expect(pass.out).toContain('PASS hello.html')
  expect(pass.code).toBe(0)

  const broken = project({
    'throws.html': scene('window.TOTAL = 3; window.renderAt = () => {}; kc.missing()'),
    // The stand-in needs Playwright: a video Scene is never a pass here.
    'video.html': scene("kcVideo('speaker.mp4'); window.TOTAL = 1; window.renderAt = () => {}", '<script src="/kc-video.js"></script>'),
    'hangs.html': scene('window.TOTAL = 1; window.renderAt = () => {}; while (true) {}'),
  })
  const { code, out } = run(script, broken, root)
  expect(out).toMatch(/FAIL throws\.html\r?\n {2}.*kc is not defined/)
  expect(out).toMatch(/FAIL video\.html\r?\n {2}.*install Playwright/)
  expect(out).toMatch(/FAIL hangs\.html\r?\n {2}.*did not finish/)
  expect(code).toBe(1)
})
