export type Kind = 'comment' | 'word' | 'value'
/** A piece of the text to colour: from `from` up to `to`. */
export type Piece = { from: number; to: number; kind: Kind }

// Anyone can write the file, so no pattern may take more than one pass over it: every repeat is capped or cannot fail.
const STRING = String.raw`"[^"\\\n]*(?:\\[\s\S][^"\\\n]*)*"?|'[^'\\\n]*(?:\\[\s\S][^'\\\n]*)*'?`
const COMMENT = String.raw`\/\*[\s\S]*?(?:\*\/|$)`
const NUMBER = String.raw`(?<![\w$.#-])(?:0x[\da-fA-F]+|\d*\.?\d+(?:e[+-]?\d+)?)`
const WORDS = 'async|await|break|case|catch|class|const|continue|default|delete|do|else|export|extends|false|finally|for|from|function|if|import|in|instanceof|let|new|null|of|return|static|super|switch|this|throw|true|try|typeof|undefined|var|void|while|yield'
// A slash starts a regular expression only where a value can start; elsewhere it divides.
const REGEX = String.raw`(?<=(?:^|[=(,:;!&|?{}\[\n]|=>|\breturn)[ \t]{0,20})\/(?![*\/])(?:\\.|\[(?:\\.|[^\]\\\n]){1,200}\]|[^\/\\\n\[]){1,200}\/[a-z]*`
// shortcut: a template string is one value up to its next backtick, its ${} too; one nested inside it colours in pieces.
const JS = new RegExp(String.raw`(?<comment>\/\/.*|${COMMENT})|(?<value>${REGEX}|${STRING}|\`[^\`\\]*(?:\\[\s\S][^\`\\]*)*\`?|${NUMBER})|(?<word>(?<![\w$.])(?:${WORDS})(?![\w$]))`, 'g')
const CSS = new RegExp(String.raw`(?<comment>${COMMENT})|(?<value>${STRING}|#[\da-f]{3,8}(?![\w-])|${NUMBER}(?:%|[a-z]+)?)|(?<word>@[\w-]+)`, 'gi')
const HTML = /(?<comment><!--[\s\S]*?(?:-->|$))|(?<word><\/?(?<tag>[a-z][\w-]*))(?<attributes>(?:"[^"]*"|'[^']*'|[^'">]+)*)>?/gi
const ATTRIBUTE = /(?<value>"[^"]*"|'[^']*')/g

function* scan(text: string, pattern: RegExp, at: number): Generator<Piece> {
  for (const { 0: found, index, groups } of text.matchAll(pattern)) {
    const kind: Kind = groups!.comment !== undefined ? 'comment' : groups!.value !== undefined ? 'value' : 'word'
    yield { from: at + index, to: at + index + found.length, kind }
  }
}

/**
 * The coloured pieces of a Scene page, in order: HTML, with its scripts and styles in their own words. A light colouring,
 * not a parser: what it cannot tell stays plain. It reads only as far as it is asked, so the top of a long file is ready
 * at once.
 */
export function* colour(page: string): Generator<Piece> {
  const html = new RegExp(HTML)
  for (let m; (m = html.exec(page)); ) {
    const { comment, word, tag, attributes } = m.groups!
    const start = m.index
    if (comment !== undefined) {
      yield { from: start, to: start + comment.length, kind: 'comment' }
      continue
    }
    yield { from: start, to: start + word.length, kind: 'word' }
    if (attributes) yield* scan(attributes, ATTRIBUTE, start + word.length)
    const inside = word[1] === '/' ? undefined : { script: JS, style: CSS }[tag.toLowerCase()]
    if (!inside) continue
    const close = new RegExp(`</${tag}`, 'gi')
    close.lastIndex = html.lastIndex
    const end = close.exec(page)?.index ?? page.length
    yield* scan(page.slice(html.lastIndex, end), inside, html.lastIndex)
    html.lastIndex = end
  }
}
