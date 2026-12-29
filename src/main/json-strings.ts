const ESCAPED: Record<string, string> = { n: '\n', t: '\t', r: '\r', b: '\b', f: '\f' }

/**
 * Reads the strings of one flat JSON object while it is still being written: what a tool of the Agent is given comes in pieces, cut anywhere.
 * on: a piece of the string with this name; done with its last one. An object or a list inside it, or anything else, ends the reading.
 */
export function jsonStrings(on: (name: string, piece: string, done: boolean) => void): (more: string) => void {
  let at: 'start' | 'name' | 'named' | 'value' | 'other' | 'string' | 'over' = 'start'
  let [name, escape] = ['', '']
  return (more) => {
    let piece = ''
    for (const c of more.split('')) {
      if (at === 'over') return
      if (at === 'name' || at === 'string') {
        let text = c
        if (escape) {
          escape += c
          if (escape[1] === 'u' && escape.length < 6) continue
          text = escape[1] === 'u' ? String.fromCharCode(parseInt(escape.slice(2), 16) || 0xfffd) : (ESCAPED[c] ?? c)
          escape = ''
        } else if (c === '\\') {
          escape = c
          continue
        } else if (c === '"') {
          if (at === 'name') at = 'named'
          else (on(name, piece, true), (piece = ''), (at = 'other'))
          continue
        }
        if (at === 'name') name += text
        else piece += text
      } else if (/\s/.test(c)) continue
      else if (at === 'start') at = c === '{' ? 'other' : 'over'
      else if (at === 'named') at = c === ':' ? 'value' : 'over'
      else if (at === 'value') at = c === '"' ? 'string' : /[\w-]/.test(c) ? 'other' : 'over'
      else if (c === '"') [at, name] = ['name', '']
      else if (!/[\w.+,-]/.test(c)) at = 'over' // a closing bracket too
    }
    if (piece) on(name, piece, false)
  }
}
