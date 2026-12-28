import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'

// Lane and Crew colours (#66, docs/design/look.md): eight tokens, readable in every palette. System is Dark or Light.
const CREW = ['scenes', 'layout', 'type', 'camera', 'light', 'sound', 'code', 'review']
const css = readFileSync(new URL('./tokens.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
const block = (selector: string) => {
  const body = css.split(`\n${selector} {`)[1]?.split('}')[0] ?? ''
  return Object.fromEntries([...body.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]))
}
/** A theme's tokens as the page sees them: its own block over :root's. */
const palette = (theme: string) => ({ ...block(':root'), ...block(`:root[data-theme='${theme}']`) })

/** WCAG 2 contrast ratio of two #rrggbb colours. */
const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contrast = (a: string, b: string) => {
  const [dark, light] = [luminance(a), luminance(b)].sort((x, y) => x - y)
  return (light + 0.05) / (dark + 0.05)
}

test('the contrast ratio matches known pairs', () => {
  expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 5)
  expect(contrast('#767676', '#ffffff')).toBeCloseTo(4.54, 2)
})

test.each(['dark', 'light', 'coffee', 'glass'])('%s: eight different colours that carry dark text and stand out on the ground', (theme) => {
  const tokens = palette(theme)
  const colours = CREW.map((member) => tokens[`--crew-${member}`])
  for (const [i, colour] of colours.entries()) {
    expect(colour, CREW[i]).toMatch(/^#[0-9a-f]{6}$/)
    expect(contrast(tokens['--on-crew'], colour), `dark text on ${CREW[i]}`).toBeGreaterThanOrEqual(4.5)
    expect(contrast(tokens['--bg'], colour), `${CREW[i]} on the ground`).toBeGreaterThanOrEqual(3)
  }
  expect(new Set(colours).size).toBe(8)
  expect(luminance(tokens['--on-crew']), 'the text is dark').toBeLessThan(0.02)
})
