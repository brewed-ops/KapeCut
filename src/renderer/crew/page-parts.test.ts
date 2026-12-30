import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { expect, test } from 'vitest'
import { drawings, drawnNow, partsWritten } from './page-parts'

// What a page says of its Parts while it is still being written.

const page = `<!doctype html>
<script>
// { id: 'no', lane: 'type', text: 'a comment', from: 0 }
window.TOTAL = 12.5
const parts = [
  { id: 'ground', lane: 'light', label: 'night', from: 0, color: '#5b36b8' },
  { id: 'title', lane: 'type', text: 'It\\'s\\nopen, { now }', from: 0.32, to: 2.2, x: 240, y: 730, w: 1440, h: 162, size: 150 }, // the words
  { id: 'cup', lane: 'layout', label: "cup", from: 1, to: 9, ...box(1, 2, [3], { a: 4 }), side: \`#fff\` },
]
const draw = {}
draw.ground = (ground) => { g.fillStyle = ground.color }
`
const ids = (text: string) => partsWritten(text).parts.map((p) => p.id)

test('each entry is there once it is whole, and never before', () => {
  expect(ids(page.slice(0, page.indexOf("{ id: 'ground'")))).toEqual([])
  expect(ids(page.slice(0, page.indexOf("'#5b36b8'") + 9))).toEqual([])
  expect(ids(page.slice(0, page.indexOf("'#5b36b8' }") + 11))).toEqual(['ground'])
  let had: (string | undefined)[] = []
  for (let n = 0; n <= page.length; n++) {
    const { parts } = partsWritten(page.slice(0, n))
    const now = parts.map((p) => p.id)
    expect(now.slice(0, had.length)).toEqual(had) // one that came stays
    had = now
  }
  expect(had).toEqual(['ground', 'title', 'cup'])
})

test('it has the lane, the words, the times and the box; one without an end stays until the Scene ends', () => {
  const { parts, whole } = partsWritten(page)
  expect(whole).toBe(true)
  expect(parts).toEqual([
    { id: 'ground', lane: 'light', label: 'night', from: 0, to: 12.5 },
    { id: 'title', lane: 'type', label: "It's open, { now }", from: 0.32, to: 2.2, box: { x: 240, y: 730, w: 1440, h: 162 } },
    { id: 'cup', lane: 'layout', label: 'cup', from: 1, to: 9 },
  ])
})

test('the list is found in each way a page may have it', () => {
  const entry = "{ id: 'a', lane: 'type', text: 'A', from: 0, to: 1 }"
  for (const at of [`window.PARTS = [${entry}`, `window.renderAt = kcParts([${entry}`, `kcParts(\n  [\n ${entry}`, `const parts = [${entry}`]) expect(ids(at), at).toEqual(['a'])
  expect(ids(`const bits = [${entry}`)).toEqual([])
  expect(ids(`const parts = []\nkcParts([${entry}`)).toEqual(['a'])
})

test('what cannot be read is left out, and what comes after it is read', () => {
  const list = (...entries: string[]) => ids(`window.TOTAL = 5\nkcParts([${entries.join(', ')}, { id: 'last', lane: 'type', text: 'L', from: 0 }]`)
  expect(list("{ id: 'a', lane: 'type', text: 'A', from: start + 1, to: 3 }")).toEqual(['last'])
  expect(list("{ id: 'a', lane: 'type', text: 'A', from: 1, to: TOTAL - 1 }")).toEqual(['last']) // its end is not known
  expect(list("{ id: 'a', lane: 'nowhere', text: 'A', from: 1 }")).toEqual(['last'])
  expect(list("{ id: 'a', lane: 'type', from: 1 }")).toEqual(['last'])
  expect(list("{ id: 'a', lane: 'type', text: `${name}`, from: 1 }")).toEqual(['last'])
  expect(list("{ id: 'a', lane: 'type', text: 'A', from: 7 }")).toEqual(['last']) // after the Scene
  expect(list('...more', 'made(1, { b: 2 })', '/* } ] */ null')).toEqual(['last'])
  expect(list("{ 'id': 'b', \"lane\": 'type', text: 'B', from: .5, to: 1e0, }")).toEqual(['b', 'last'])
})

test('without a length the ones that go to the end wait for it', () => {
  expect(ids("kcParts([{ id: 'a', lane: 'type', text: 'A', from: 0 }, { id: 'b', lane: 'type', text: 'B', from: 0, to: 2 }]")).toEqual(['b'])
})

test('nothing of the page is run, and nothing it holds breaks the reading', () => {
  for (const bad of ['', '[', 'kcParts([', 'kcParts([{', "kcParts([{ id: '", 'kcParts([}}}]', 'kcParts([{ a: }, {}, {,}, { b }]', 'kcParts([`${`', '{'.repeat(5000), `kcParts([${'{ a: ['.repeat(3000)}`]) expect(partsWritten(bad).parts).toEqual([])
  expect(ids("kcParts([{ id: (globalThis.ran = 1), lane: 'type', text: 'A', from: 0, to: 1 }]")).toEqual([undefined])
  expect((globalThis as { ran?: number }).ran).toBeUndefined()
})

test('no more of them than KapeCut reads of a Scene', () => {
  expect(ids(`kcParts([${Array.from({ length: 300 }, (_, i) => `{ id: 'p${i}', lane: 'type', text: 'x', from: 0, to: 1 }`).join(',')}]`)).toHaveLength(200)
})

test('the drawing of a Part is known by its name, up to the next one', () => {
  const text = "const draw = {}\ndraw.ground = (p) => { one }\n// draw.cup\ndraw['spark-in'] = (p) => { two }\n</script></html>"
  expect([...drawings(text)]).toEqual([['ground', 'draw.ground = (p) => { one }'], ['spark-in', "draw['spark-in'] = (p) => { two }"]])
  expect(drawnNow(text.slice(0, text.indexOf('one')))).toBe('ground')
  expect(drawnNow(text)).toBe('spark-in')
  expect(drawnNow('draw.cup === 1 || draw.cup')).toBeUndefined()
  expect(drawnNow(page.slice(0, page.indexOf('draw.')))).toBeUndefined()
})

test('a drawing is the same one while only what stands after it changes', () => {
  const one = "draw.cup = () => { a }\n// draw.steam\n// draw.sun\n</script>"
  const two = "draw.cup = () => { a }\ndraw.steam = () => { b }\n// draw.sun\n</script>"
  expect(drawings(two).get('cup')).toBe(drawings(one).get('cup'))
  expect([...drawings(two).keys()]).toEqual(['cup', 'steam'])
})

test('the page the instructions begin a long Scene with is read as it says', () => {
  const [, long] = readFileSync('skills/kapecut/SKILL.md', 'utf8').replaceAll('\r\n', '\n').split('### A long Scene, in steps')
  const text = long.match(/```html\n([^]*?)```/)![1]
  const { parts, whole, total } = partsWritten(text)
  expect({ total, whole, ids: parts.map((p) => p.id) }).toEqual({ total: 14.2, whole: true, ids: ['night', 'push', 'barn', 'headline'] })
  expect([...drawings(text).keys()]).toEqual(['night', 'headline'])
  // Each step runs: drawn with and without what is still to come
  const calls: string[] = []
  const g = new Proxy({}, { get: (_, name) => (...a: unknown[]) => void calls.push(`${String(name)} ${a.length}`), set: () => true })
  const run = (page: string) => {
    const code = page.match(/<script>\n([^]*)<\/script>/)![1]
    const window: Record<string, any> = { location: new URL('kapecut://app/project/scene-1.html'), URL, URLSearchParams, console, kapecutEdits: () => ({ size: { w: 1080, h: 1920 } }) }
    window.window = window.top = window
    window.document = { getElementById: () => ({ width: 1080, height: 1920, getContext: () => g }), fonts: { ready: Promise.resolve() } }
    runInNewContext(`${readFileSync('skills/kapecut/kc-parts.js', 'utf8')}\n;${code}`, window)
    window.renderAt(1)
  }
  run(text)
  const before = calls.length
  run(text.replace('// draw.barn', 'draw.barn = (barn) => { g.barnIsDrawn(barn.x) }'))
  expect(before).toBeGreaterThan(4)
  expect(calls).toContain('barnIsDrawn 1')
})
