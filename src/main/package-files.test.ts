import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { expect, test } from 'vitest'

const pkg = JSON.parse(readFileSync('package.json', 'utf8'))
const mains = readdirSync('src/main').filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'))

// Main reads skills/ and resources/ by their place beside out/, so the installer must ship them unpacked, in that layout.
test('every repo path main reads ships in the installer, outside an asar', () => {
  const read: string[] = []
  for (const f of mains) {
    const src = readFileSync(`src/main/${f}`, 'utf8')
    const joins = [...src.matchAll(/join\(__dirname, (['"`])([^'"`]+)\1[,)]/g)].map((m) => m[2])
    expect(joins.length, `${f}: every __dirname is a plain join(__dirname, '<path>')`).toBe(src.match(/__dirname/g)?.length ?? 0)
    read.push(...joins.filter((p) => p.startsWith('../../')).map((p) => p.slice(6).split('/').slice(0, 2).join('/')))
  }
  expect([...new Set(read)].sort()).toEqual(['resources/check', 'resources/licences', 'resources/logo', 'resources/skills', 'skills/kapecut', 'skills/templates'])
  expect(pkg.build.asar).toBe(false)
  for (const path of [...read, 'out']) expect(pkg.build.files, path).toContain(`${path}/**`)
})

// One download for every Mac, Intel or Apple silicon (#16)
test('the Mac target is one universal dmg', () => {
  expect(pkg.build.mac.target).toEqual([{ target: 'dmg', arch: ['universal'] }])
})

// Each Template has its own copy, so its Scenes open alone too (ADR 0015). One that lags draws other values there.
test('every Template, the tests\' own too, has the kc-parts.js of the instructions', () => {
  const [ours, ...copies] = ['skills/kapecut', 'src/e2e/fixtures/templates/stand-in', ...readdirSync('skills/templates').map((d) => `skills/templates/${d}`)].map((d) => readFileSync(`${d}/kc-parts.js`, 'utf8'))
  expect(copies.length).toBeGreaterThan(0)
  for (const copy of copies) expect(copy).toBe(ours)
})

// Wispy is drawn once, in resources/wispy, and copied into each Template that uses it: npm run wispy:copy
test('every Template that draws Wispy has the wispy.js of resources/wispy', () => {
  const ours = readFileSync('resources/wispy/wispy.js', 'utf8')
  const copies = readdirSync('skills/templates').map((d) => `skills/templates/${d}/wispy.js`).filter((f) => existsSync(f))
  expect(copies.length).toBeGreaterThan(0)
  for (const f of copies) expect(readFileSync(f, 'utf8') === ours, `${f} is not the source: npm run wispy:copy`).toBe(true)
})

// Only real Templates are on the wall (#82). The placeholder the tests use is in src/e2e/fixtures/templates.
test('no shipped Template only holds a place', () => {
  const cards = readdirSync('skills/templates').map((d) => JSON.parse(readFileSync(`skills/templates/${d}/template.json`, 'utf8')))
  expect(cards.filter((c) => c.standIn).map((c) => c.name)).toEqual([])
})

// The fonts are in the app, and their licence has to go wherever they go.
test('KapeCut’s own licence and that of each font are in the package', () => {
  const at = 'src/renderer/styles/fonts'
  const licences = readdirSync(at).filter((f) => f.startsWith('OFL-'))
  expect(licences.length).toBeGreaterThan(0)
  for (const font of readdirSync(at).filter((f) => f.endsWith('.woff2'))) expect(licences.some((l) => font.toLowerCase().startsWith(l.slice(4, -4))), font).toBe(true)
  for (const f of licences) expect(readFileSync(`resources/licences/fonts/${f}`, 'utf8')).toBe(readFileSync(`${at}/${f}`, 'utf8'))
  expect(pkg.build.files).toContain('LICENSE')
})
