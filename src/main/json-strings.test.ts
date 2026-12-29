import { expect, test } from 'vitest'
import { jsonStrings } from './json-strings'

/** What comes of a text that arrives in pieces of n characters, joined by name. */
const read = (text: string, n: number) => {
  const got: Record<string, string> = {}
  const whole: string[] = []
  const feed = jsonStrings((name, piece, done) => {
    got[name] = (got[name] ?? '') + piece
    if (done) whole.push(name)
  })
  for (let i = 0; i < text.length; i += n) feed(text.slice(i, i + n))
  return { got, whole }
}

test('the strings of an object as they come in, however the text is cut', () => {
  const input = { replace_all: false, n: -1.5e3, file_path: '/films/Coffee & "Tea"/a.html', old_string: '', content: '<p>\n\t"Caffè" ☕ \\ </p>\u2028😀' }
  const escaped = JSON.stringify(input).replace('☕', '\\u2615').replace('😀', '\\ud83d\\ude00')
  const { replace_all: _, n: __, ...strings } = input
  for (const text of [JSON.stringify(input), escaped, JSON.stringify(input, null, 2)])
    for (const n of [1, 2, 3, 7, 1000]) expect(read(text, n)).toEqual({ got: strings, whole: ['file_path', 'old_string', 'content'] })
})

test('a string is there before its end is, and a half escape waits for its rest', () => {
  const { got, whole } = read('{"content": "one\\ntwo\\u00', 5)
  expect(got).toEqual({ content: 'one\ntwo' })
  expect(whole).toEqual([])
})

test('what is no flat object ends it: nothing is guessed', () => {
  expect(read('{"a": {"content": "x"}, "content": "y"}', 4).got).toEqual({})
  expect(read('{"a": ["x"], "content": "y"}', 4).got).toEqual({})
  expect(read('[1, "x"]', 4).got).toEqual({})
  expect(read('garbage "x": "y"', 4).got).toEqual({})
})
