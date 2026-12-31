// Reads a Template folder's card, template.json, against the files beside it (ADR 0011). KapeCut runs this file for the
// style screen; a checker can run it with Node alone. No imports: it is given what is in the folder and touches no disk.

export const FORMATS = ['9:16', '16:9', '1:1']
/** Every Template has these, whatever its look; its fonts/ are its own business. */
export const FILES = ['style.md', 'project.json', 'motion.js', 'clip.mp4', 'still.jpg']
/** Those only KapeCut's Export makes, when a Style is saved as a Template: a Style an Agent wrote has none. */
export const MADE = ['clip.mp4', 'still.jpg']
// The style screen may load dozens of each.
const MAX_MB = { 'clip.mp4': 8, 'still.jpg': 1 }
/** The longest texts, in characters. */
export const MAX_TEXT = { name: 40, line: 140, goodFor: 140, bring: 140 }
/** Who made the look, when that was not whoever made the Template, and the licence it came under: the only text that may be left out. */
const MAX_CREDIT = 80
const MAX_KINDS = 6
const MAX_KIND = 24
const MAX_COLORS = 8

/** One line of plain text, cut at max: no control characters, and none that turn the reading direction. '' when it is not text. */
export function line(text, max) {
  if (typeof text !== 'string') return ''
  const plain = text.slice(0, 1000).replace(/[\u202a-\u202e\u2066-\u2069]/g, '').replace(/[\s\u0000-\u001f\u007f-\u009f]+/g, ' ').trim()
  return [...plain].slice(0, max).join('')
}

/**
 * The card as a checked copy, or null, and what is wrong with the Template, one line each. Anyone can write one by hand, so
 * the card is untrusted: this never throws, and one bad field makes the whole Template bad.
 * card: template.json, parsed. files: { '<path in the folder>': <bytes> }. Its types are in src/renderer/style/template.ts.
 */
export function readTemplate(card, files) {
  const problems = []
  const list = (value, max) => (Array.isArray(value) && value.length > 0 && value.length <= max ? [...value] : [undefined])
  try {
    if (typeof card !== 'object' || !card) return { template: null, problems: ['template.json must hold an object'] }
    const { version, kinds: givenKinds, colors: givenColors, formats: givenFormats, standIn = false } = card
    if (version !== 1) problems.push('version must be 1')
    const text = {}
    for (const key of Object.keys(MAX_TEXT)) {
      text[key] = line(card[key], MAX_TEXT[key])
      if (!text[key]) problems.push(`${key} must be text`)
    }
    const credit = line(card.credit, MAX_CREDIT)
    if (card.credit !== undefined && !credit) problems.push('credit must be text')
    const kinds = list(givenKinds, MAX_KINDS).map((k) => line(k, MAX_KIND).toLowerCase())
    if (!kinds.every(Boolean)) problems.push(`kinds must be a list of 1 to ${MAX_KINDS} words`)
    const colors = list(givenColors, MAX_COLORS)
    if (!colors.every((c) => typeof c === 'string' && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(c))) problems.push(`colors must be 1 to ${MAX_COLORS} hex colours, like #f0a726`)
    const formats = list(givenFormats, FORMATS.length)
    if (!formats.every((f) => FORMATS.includes(f))) problems.push(`formats must be a list of ${FORMATS.join(', ')}`)
    if (typeof standIn !== 'boolean') problems.push('standIn must be true or false')
    for (const file of FILES) {
      if (!Object.hasOwn(files, file)) problems.push(`${file} is missing`)
      else if (!files[file]) problems.push(`${file} is empty`)
      else if (files[file] > MAX_MB[file] * 2 ** 20) problems.push(`${file} is over ${MAX_MB[file]} MB`)
    }
    if (!Object.keys(files).some((f) => /^examples\/.+\.html$/.test(f))) problems.push('examples/ holds no Scene (.html)')
    if (problems.length) return { template: null, problems }
    return { template: { ...text, ...(credit && { credit }), kinds: [...new Set(kinds)], colors: colors.map((c) => c.toLowerCase()), formats: [...new Set(formats)], standIn }, problems }
  } catch {
    return { template: null, problems: [...problems, 'template.json could not be read'] } // a getter or a proxy threw
  }
}
