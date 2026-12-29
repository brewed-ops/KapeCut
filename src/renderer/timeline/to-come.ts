import type { toCome } from '../agent/film'

// The Scenes of a film in the making that are not there yet (#118): where each will be, how long, and what it will show. They are no part of the
// film: nothing plays, exports or edits them.
export type Coming = ReturnType<typeof toCome>[number]

const items = (list: Coming[]) =>
  list.map(({ n, from, to, says, file }) => {
    const li = document.createElement('li')
    if (file) li.dataset.file = file
    li.append(Object.assign(document.createElement('span'), { textContent: says || `Scene ${n}` }), Object.assign(document.createElement('span'), { className: 'len', textContent: `${(to - from).toFixed(1)}s` }))
    li.title = `Still to come: ${says || `Scene ${n}`}, ${(to - from).toFixed(1)} seconds`
    return li
  })

/** On the Timeline, after the last Scene. */
export function wireToCome(box: HTMLElement, strips: HTMLElement) {
  let list: Coming[] = []
  return {
    set(next: Coming[]) {
      list = next
      box.hidden = !list.length
      box.replaceChildren(...items(list))
    },
    place(px: number) {
      if (list.length) Object.assign(box.style, { top: `${strips.offsetTop}px`, height: `${strips.offsetHeight}px` })
      list.forEach(({ from, to }, i) => Object.assign((box.children[i] as HTMLElement).style, { left: `${from * px + 2}px`, width: `${Math.max(0, (to - from) * px - 4)}px` }))
    },
  }
}
/** Before the film has a Scene: the same, as wide as each is long. */
export function showFirst(box: HTMLElement, list: Coming[]) {
  box.hidden = !list.length
  box.replaceChildren(...items(list))
  list.forEach(({ from, to }, i) => ((box.children[i] as HTMLElement).style.flexGrow = String(to - from)))
}
