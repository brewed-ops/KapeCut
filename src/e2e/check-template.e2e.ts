import { expect, test } from '@playwright/test'
import { execFileSync, spawnSync } from 'node:child_process'
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir, userInfo } from 'node:os'
import { join } from 'node:path'
import { brotliCompressSync, brotliDecompressSync } from 'node:zlib'

// `npm run template:check`, the one command that says if a Template is ready (docs/agents/template-from-video.md). Every
// test spoils a copy of the stand-in, which is a good one.
const home = userInfo().homedir // ready-env's temp home breaks a browser's launch, as in skill-final-check.e2e.ts
const node = (...args: string[]) => {
  const r = spawnSync('node', args, { encoding: 'utf8', timeout: 170_000, env: { ...process.env, USERPROFILE: home, HOME: home } })
  return { code: r.status, out: `${r.stdout}${r.stderr}` }
}
const check = (dir: string, ...more: string[]) => node('scripts/check-template.mjs', dir, ...more)
const temp = () => mkdtempSync(join(tmpdir(), 'kapecut-check-'))

function template() {
  const dir = join(temp(), 'paper')
  cpSync('src/e2e/fixtures/templates/stand-in', dir, { recursive: true })
  const at = (file: string) => join(dir, file)
  return {
    dir,
    at,
    /** Changes a file's text; what must be in it once. */
    edit(file: string, what: string, to: string) {
      const text = readFileSync(at(file), 'utf8').replaceAll('\r\n', '\n')
      expect(text.split(what), `${file} holds "${what}" once`).toHaveLength(2)
      writeFileSync(at(file), text.replace(what, () => to))
    },
    json(file: string, change: object) {
      writeFileSync(at(file), JSON.stringify({ ...JSON.parse(readFileSync(at(file), 'utf8')), ...change }))
    },
  }
}
const testVideo = (file: string) => execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=red:s=64x64:r=30:d=0.2', '-pix_fmt', 'yuv420p', '-f', 'mp4', file], { timeout: 30_000 })

test('a good Template passes, and its clip and still are made from its own Scenes', () => {
  test.setTimeout(200_000)
  const t = template()
  // What stood there before is replaced, whatever it was: a source video under the clip's name never stays.
  testVideo(t.at('clip.mp4'))
  rmSync(t.at('still.jpg'))
  const { code, out } = check(t.dir)
  expect(out).toContain('READY')
  expect(out).not.toContain('FAIL')
  expect(code).toBe(0)
  const size = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=width,height,nb_frames', '-of', 'csv=p=0', t.at('clip.mp4')], { encoding: 'utf8', timeout: 30_000 })
  expect(size.trim()).toBe('540,960,192')
  expect(existsSync(t.at('still.jpg'))).toBe(true)
})

test('a missing piece, a broken Scene and a Scene with no Parts each fail by file and reason, and no clip is made', () => {
  const t = template()
  rmSync(t.at('motion.js'))
  t.json('template.json', { bring: '' })
  const missing = check(t.dir)
  expect(missing.out).toMatch(/FAIL motion\.js: is missing/)
  expect(missing.out).toMatch(/FAIL template\.json: bring must be text/)
  expect(missing.out).toMatch(/FAIL examples\/scene-1\.html: .*motion is not defined/)
  expect(missing.out).toMatch(/NOT READY/)
  expect(missing.code).toBe(1)

  const u = template()
  const before = readFileSync(u.at('clip.mp4'))
  u.edit('examples/scene-1.html', 'motion.words(', 'motion.gone(')
  // It draws the same without kcParts, which would have made its window.PARTS.
  u.edit('examples/scene-2.html', 'kcParts([', '((list, draw) => (t) => draw(t, Object.fromEntries(list.map((p) => [p.id, { ...p, on: true, enter: () => 1 }]))))([')
  u.edit('examples/scene-3.html', "lane: 'type'", "lane: 'words'")
  cpSync(u.at('examples/scene-3.html'), u.at('examples/scene-4.html')) // not in project.json
  const broken = check(u.dir)
  expect(broken.out).toMatch(/FAIL examples\/scene-1\.html: .*motion\.gone is not a function/)
  expect(broken.out).toMatch(/FAIL examples\/scene-2\.html: has no Parts/)
  expect(broken.out).toMatch(/FAIL examples\/scene-3\.html: .*lane must be one of/)
  expect(broken.out).toMatch(/FAIL examples\/scene-4\.html: is not in project\.json/)
  expect(broken.code).toBe(1)
  expect(readFileSync(u.at('clip.mp4')).equals(before)).toBe(true)
})

test('a guide without numbers fails, by the heading that lacks them', () => {
  const t = template()
  const guide = readFileSync(t.at('style.md'), 'utf8')
  writeFileSync(t.at('style.md'), guide.replace(/## Motion[\s\S]*?(?=## Pace)/, '## Motion\n\nSmooth and playful.\n\n').replace(/## Avoid[\s\S]*?(?=## The)/, ''))
  const { code, out } = check(t.dir)
  expect(out).toMatch(/FAIL style\.md: "Motion" holds no number/)
  expect(out).toMatch(/FAIL style\.md: has no "Avoid" heading/)
  expect(out).not.toMatch(/"Pace"/)
  expect(code).toBe(1)
})

test('a format it claims but breaks fails, by Scene and format', () => {
  const t = template()
  // Drawn for a tall picture only: in a wide or square one these words sit under its edge.
  t.edit('examples/scene-1.html', 'y: H / 2 - S * 0.093', 'y: 1500')
  // The box says it fits; the words themselves run out of the side in every shape but the wide one.
  t.edit('examples/scene-3.html', 'motion.words(g, t, closing)', "motion.words(g, t, { ...closing, w: 4000, text: 'Yours goes here and goes on' })")
  const { code, out } = check(t.dir)
  expect(out).toMatch(/FAIL examples\/scene-1\.html: in 16:9, .*"Just a stand-in".*outside the 1920x1080 picture/)
  expect(out).toMatch(/FAIL examples\/scene-1\.html: in 1:1, /)
  expect(out).not.toMatch(/scene-1\.html: in 9:16/)
  expect(out).toMatch(/FAIL examples\/scene-3\.html: in 9:16, the words "Yours goes here and goes on" are cut off/)
  expect(out).not.toMatch(/scene-2/)
  expect(code).toBe(1)

  const u = template()
  u.json('template.json', { formats: ['16:9', '9:16'] })
  expect(check(u.dir).out).toMatch(/FAIL project\.json: is 1080x1920, but the first format in template\.json is 16:9 \(1920x1080\)/)
})

test('a font that cannot be shipped fails: no licence, a closed one, one from the computer or the web', () => {
  const t = template()
  rmSync(t.at('fonts/OFL-geist.txt'))
  t.edit('examples/scene-2.html', 'motion.still()', "motion.still(); const plain = window.renderAt; window.renderAt = (t) => { plain(t); g.font = '40px Georgia'; g.fillText('Hi', left, 200) }")
  t.edit('examples/scene-3.html', '<style>', '<link rel="stylesheet" href="https://fonts.example/css"><style>')
  const { code, out } = check(t.dir)
  expect(out).toMatch(/FAIL fonts\/geist-latin\.woff2: no licence for "Geist"/)
  expect(out).toMatch(/FAIL examples\/scene-2\.html: draws words in "Georgia", which is not in fonts\//)
  expect(out).toMatch(/FAIL examples\/scene-3\.html: loads https:\/\/fonts\.example\/css from the web/)
  expect(code).toBe(1)

  const u = template()
  writeFileSync(u.at('fonts/OFL-geist.txt'), 'Geist. Desktop licence. For one user. Do not share.')
  copyFileSync(u.at('fonts/geist-latin.woff2'), u.at('fonts/other.ttf'))
  u.edit('motion.js', '/** How far a Part', "document.fonts.add(new FontFace('Theirs', 'local(\"Arial\")'))\n  /** How far a Part")
  const closed = check(u.dir).out
  expect(closed).toMatch(/FAIL fonts\/geist-latin\.woff2: no licence for "Geist"/)
  expect(closed).toMatch(/FAIL fonts\/OFL-geist\.txt: is not the full text of an open licence/)
  expect(closed).toMatch(/FAIL fonts\/other\.ttf: must be a \.woff2/)
  expect(closed).toMatch(/FAIL motion\.js: uses a font from the computer/)
})

test('a font whose own data names a closed licence, or forbids passing it on, fails beside an open licence text', () => {
  const t = template()
  const file = t.at('fonts/geist-latin.woff2')
  const font = readFileSync(file)
  const packed = font.readUInt32BE(20) // the length of its one Brotli stream, which ends the file, padded to 4 bytes
  const start = [0, 1, 2, 3].map((pad) => font.length - pad - packed).find((at) => {
    try {
      return brotliDecompressSync(font.subarray(at, at + packed)).length > 0
    } catch {
      return false
    }
  })!
  const data = brotliDecompressSync(font.subarray(start, start + packed))
  const wide = (text: string) => Buffer.from(text, 'utf16le').swap16()
  const link = data.indexOf(wide('https://openfontlicense.org'))
  expect(link).toBeGreaterThan(0)
  wide('https://fonts.example/eula.').copy(data, link)
  data.writeUInt16BE(2, data.indexOf('VRCL') - 50) // OS/2: fsType is 50 bytes before the vendor's id
  const again = brotliCompressSync(data)
  const head = Buffer.from(font.subarray(0, start))
  head.writeUInt32BE(again.length, 20)
  writeFileSync(file, Buffer.concat([head, again, Buffer.alloc((4 - ((start + again.length) % 4)) % 4)]))
  const { code, out } = check(t.dir)
  expect(out).toMatch(/FAIL fonts\/geist-latin\.woff2: cannot be shipped: the font itself names another licence \("https:\/\/fonts\.example\/eula\."\)/)
  expect(out).toMatch(/FAIL fonts\/geist-latin\.woff2: its maker marked it as not to be passed on/)
  expect(code).toBe(1)
})

test('a stray video, still or file fails, also under another name or in a hidden folder', () => {
  const t = template()
  mkdirSync(t.at('.source'))
  testVideo(t.at('.source/take.mov'))
  testVideo(t.at('examples/paper.png')) // a video in disguise
  copyFileSync(t.at('still.jpg'), t.at('f00012-0.400s.jpg'))
  writeFileSync(t.at('.DS_Store'), 'junk') // the Mac's own, never in git's way
  const { code, out } = check(t.dir)
  expect(out).toMatch(/FAIL \.source\/take\.mov: is a video/)
  expect(out).toMatch(/FAIL examples\/paper\.png: is a video/)
  expect(out).toMatch(/FAIL f00012-0\.400s\.jpg: no example Scene loads it/)
  expect(out).not.toContain('.DS_Store')
  expect(code).toBe(1)
})

test('a look with a credit needs the licence of who made it, and that file is not a stray one', () => {
  const t = template()
  t.json('template.json', { credit: 'Somebody, MIT' })
  writeFileSync(t.at('style.md'), '# Paper') // it fails for this too, so it makes no clip
  expect(check(t.dir).out).toMatch(/FAIL LICENSE\.txt: is missing/)
  writeFileSync(t.at('LICENSE.txt'), 'MIT License')
  expect(check(t.dir).out).not.toContain('LICENSE.txt')
})

test('a picture an example loads may stay, and is named for a look', () => {
  test.setTimeout(200_000)
  const t = template()
  copyFileSync(t.at('still.jpg'), t.at('examples/photo.jpg'))
  t.edit('examples/scene-1.html', 'window.ready = motion.ready', "const photo = new Image(); photo.src = 'photo.jpg'\n      window.ready = Promise.all([motion.ready, photo.decode()])")
  const { code, out } = check(t.dir)
  expect(out).toMatch(/Look at .*examples\/photo\.jpg/)
  expect(code).toBe(0)
})

test('what is not a Template folder says so', () => {
  const none = check(join(temp(), 'gone'))
  expect(none.out).toMatch(/is not a folder/)
  expect(none.code).toBe(2)
  const empty = check(temp())
  expect(empty.out).toMatch(/FAIL template\.json: is missing/)
  expect(empty.out).toMatch(/FAIL project\.json: is missing/)
  expect(empty.code).toBe(1)
})

test('stills and compare put the asked Frames on sheets', () => {
  const clip = 'src/e2e/fixtures/templates/stand-in/clip.mp4'
  const stills = join(temp(), 'stills')
  expect(node('scripts/template-video.mjs', 'stills', clip, stills, '--from=0.1', '--to=0.4').code).toBe(0)
  const names = readdirSync(stills).sort()
  expect(names).toHaveLength(11) // Frames 3 to 12, and one sheet
  expect(names[0]).toBe('f00003-0.100s.jpg')
  expect(names.at(-1)).toBe('sheet-01.png')
  const both = join(temp(), 'both')
  const { code, out } = node('scripts/template-video.mjs', 'compare', clip, clip, both, '--at=0.5,1:1.2')
  expect(code).toBe(0)
  expect(out).toMatch(/## Measured\s+- None/)
  expect(readdirSync(both).sort()).toEqual(['differences.md', 'result', 'side-by-side-01.png', 'source'])
  expect(readdirSync(join(both, 'result'))).toEqual(['f00015-0.500s.jpg', 'f00036-1.200s.jpg'])
})
