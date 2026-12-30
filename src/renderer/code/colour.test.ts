import { expect, test } from 'vitest'
import { colour } from './colour'

/** Every coloured piece of the text, as kind:text. */
const pieces = (text: string) => [...colour(text)].map((t) => `${t.kind}:${text.slice(t.from, t.to)}`)

test('a Scene page: tags, attribute values, comments and the script inside', () => {
  const page = `<!-- the cup -->
<canvas id="c" width='1920'></canvas>
<script>
const g = c.getContext('2d') // the "output"
/* const no = 1 */
window.TOTAL = 1.25
</script>
<p>const is a word here, not 'code'</p>`
  expect(pieces(page)).toEqual([
    'comment:<!-- the cup -->',
    'word:<canvas', 'value:"c"', "value:'1920'", 'word:</canvas',
    'word:<script',
    'word:const', "value:'2d'", 'comment:// the "output"', 'comment:/* const no = 1 */', 'value:1.25',
    'word:</script', 'word:<p', 'word:</p',
  ])
})

test('styles: at-rules, comments, strings, numbers with their unit and colours', () => {
  expect(pieces(`<style>@font-face { font-family: 'Geist' } /* big */ p2 { color: #f0a726; margin: .5em 10% }</style>`)).toEqual([
    'word:<style', 'word:@font-face', "value:'Geist'", 'comment:/* big */', 'value:#f0a726', 'value:.5em', 'value:10%', 'word:</style',
  ])
})

test('a quote inside a regular expression or a comment starts no string, and a string ends at its line', () => {
  const js = (code: string) => pieces(`<script>${code}</script>`).slice(1, -1)
  expect(js("s.replace(/['\"`]/g, '') // it's\nlet a = 'open\nlet b")).toEqual(["value:/['\"`]/g", "value:''", "comment:// it's", 'word:let', "value:'open", 'word:let'])
  expect(js('new Function(New)')).toEqual(['word:new'])
  expect(js('const a = w / 2 / h; x.const = `two\n${lines}`')).toEqual(['word:const', 'value:2', 'value:`two\n${lines}`'])
})

test('anyone can write the file: unclosed and huge input ends quickly', () => {
  const big = 'x'.repeat(5_000_000)
  for (const text of [`<script>const a = "${big}"</script>`, `<script>\`${big}`, `<script>/*${big}`, `<!--${big}`, `<a ${big}`, `<img src="${big}">`, '<a "'.repeat(200_000), `<script>${'(/['.repeat(200_000)}`, `<script>${' '.repeat(500_000)}/`]) {
    const start = process.cpuUsage() // its own work: a busy machine makes the clock lie
    let end = 0
    for (const t of colour(text)) {
      expect(t.from).toBeGreaterThanOrEqual(end)
      end = t.to
    }
    expect(process.cpuUsage(start).user / 1000, text.slice(0, 20)).toBeLessThan(3000)
  }
}, 30_000)
