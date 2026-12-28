import type { ListedTemplate } from './template'

/** Every kind the Templates name, the most used first, then by name. */
export function kindsOf(all: readonly ListedTemplate[]) {
  const count = new Map<string, number>()
  for (const kind of all.flatMap((t) => t.kinds)) count.set(kind, (count.get(kind) ?? 0) + 1)
  return [...count].sort(([a, m], [b, n]) => n - m || a.localeCompare(b)).map(([kind]) => kind)
}

const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

/** The Templates of a kind ('' is any) with every word of the search somewhere on their card, in their order. */
export function find(all: readonly ListedTemplate[], kind: string, search: string) {
  const words = plain(search).split(/\s+/).filter(Boolean)
  return all.filter((t) => {
    const card = plain([t.name, t.line, t.goodFor, t.bring, ...t.kinds].join(' '))
    return (!kind || t.kinds.includes(kind)) && words.every((w) => card.includes(w))
  })
}
