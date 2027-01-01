import { expect, test } from 'vitest'
import { write } from './dom'

/** An element with these child nodes, as far as `write` looks at it. */
function element(...nodes: { nodeType: number; data: string }[]) {
  const el = {
    nodes,
    get firstChild() {
      return el.nodes[0] ?? null
    },
    get lastChild() {
      return el.nodes.at(-1) ?? null
    },
    set textContent(data: string) {
      el.nodes = data ? [{ nodeType: 3, data }] : []
    },
  }
  return el
}

test('a text that changes with every Frame is changed in place: another node would cost the whole page its styles', () => {
  const time = element({ nodeType: 3, data: '0.00s' })
  const [node] = time.nodes
  write(time as never, '0.03s')
  expect(time.nodes).toEqual([{ nodeType: 3, data: '0.03s' }])
  expect(time.nodes[0]).toBe(node)
})

test('an element that is empty, is to be, or holds more than a text gets it all the same', () => {
  const [empty, full, mixed] = [element(), element({ nodeType: 3, data: 'a' }), element({ nodeType: 1, data: '' }, { nodeType: 3, data: 'a' })]
  write(empty as never, 'b')
  write(full as never, '')
  write(mixed as never, 'b')
  expect([empty.nodes, full.nodes, mixed.nodes]).toEqual([[{ nodeType: 3, data: 'b' }], [], [{ nodeType: 3, data: 'b' }]])
})
