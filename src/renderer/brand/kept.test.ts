import { expect, test } from 'vitest'
import { brandFaults, brandIn, logoMissing, watchBrand } from './kept'

const brand = brandIn({ fonts: { headline: { family: 'Archivo Black' }, text: { family: 'Geist' } }, logos: { dark: { file: 'logo-0123456789ab.png' } } })!
const LOGO = { src: 'kapecut://app/project/brand/logo-0123456789ab.png?v=2', naturalWidth: 400, naturalHeight: 200 }
/** What a page draws, on a canvas that stands in for the browser's. scale: of the canvas, across and down. */
function drawnBy(draw: (g: any) => void, scale = [1, 1], loaded = ['"Archivo Black"', 'Geist']) {
  class CanvasRenderingContext2D {
    font = '10px sans-serif'
    globalAlpha = 1
    getTransform = () => ({ a: scale[0], b: 0, c: 0, d: scale[1] })
    fillText() {}
    strokeText() {}
    drawImage() {}
  }
  const seen = watchBrand({ CanvasRenderingContext2D, document: { fonts: loaded.map((family) => ({ family, status: 'loaded' })) } })
  draw(new CanvasRenderingContext2D())
  return seen.take()
}
const wrong = (draw: (g: any) => void, parts: object[] = [], theirs: string[] = [], ...more: any[]) => brandFaults(brand, drawnBy(draw, ...more), parts, theirs)
const words = (font: string) => (g: any) => ((g.font = font), g.fillText('Fresh cups', 0, 0))

test('words in the Brand’s fonts pass; any other font is named with its words', () => {
  expect(wrong((g) => (words('800 60px "Archivo Black", sans-serif')(g), words('500 30px Geist')(g)))).toEqual([])
  expect(wrong(words('800 60px Georgia, "Archivo Black"'))).toEqual([expect.stringMatching(/^“Fresh cups” is in Georgia, and the Brand's fonts are Archivo Black and Geist/)])
  expect(wrong((g) => g.fillText('  ', 0, 0))).toEqual([])
})
test('the name of the font alone is not enough: its file has to be loaded', () => {
  expect(wrong(words('30px Geist'), [], [], [1, 1], ['"Archivo Black"'])).toEqual([expect.stringContaining('brand/fonts.js')])
})
test('a font the user set by hand, or that of the captions, is theirs', () => {
  expect(wrong(words('700 30px Figtree'), [], ['"Figtree", serif'])).toEqual([])
})
test('a logo is whole and in its own proportions, however large and wherever the canvas is scaled', () => {
  expect(wrong((g) => g.drawImage(LOGO, 0, 0, 800, 400), [{ id: 'logo' }])).toEqual([])
  expect(wrong((g) => g.drawImage(LOGO, 0, 0), [], [], [0.5, 0.5])).toEqual([])
  expect(wrong((g) => g.drawImage(LOGO, 0, 0, 800, 200))).toEqual([expect.stringMatching(/stretched, 2.00 times too wide/)])
  expect(wrong((g) => g.drawImage(LOGO, 0, 0, 400, 200), [], [], [1, 1.2])).toEqual([expect.stringMatching(/1.20 times too high/)])
  expect(wrong((g) => g.drawImage(LOGO, 0, 0, 200, 200, 0, 0, 200, 200))).toEqual([expect.stringMatching(/is cut/)])
  expect(wrong((g) => g.drawImage({ ...LOGO, src: 'kapecut://app/project/footage/cup.png' }, 0, 0, 800, 200))).toEqual([])
})
test('a Part that is a logo with no file of one drawn was drawn anew', () => {
  expect(wrong(words('60px Geist'), [{ id: 'shop-logo', label: 'Our logo' }])).toEqual([expect.stringMatching(/^“Our logo” is a logo that was drawn anew: draw the file brand\/logo-0123456789ab\.png/)])
  expect(wrong((g) => g.drawImage({ ...LOGO, src: 'kapecut://app/project/footage/my%20Logo.png' }, 0, 0), [{ id: 'logo' }])).toEqual([]) // the one the user gave this film
})
test('a film that shows the logo nowhere is told of, and a Brand without one asks for none', () => {
  expect(logoMissing(brand, [])).toMatch(/nowhere in the film/)
  expect(logoMissing(brand, ['footage/cup.png', 'brand/logo-0123456789ab.png'])).toBeUndefined()
  expect(logoMissing({ ...brand, logos: [] }, [])).toBeUndefined()
  expect(brandFaults({ ...brand, logos: [] }, { fonts: [], logos: [] }, [{ id: 'logo' }])).toEqual([])
  expect(brandIn(null)).toBeNull()
})
