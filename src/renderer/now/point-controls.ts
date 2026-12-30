import type { PartEdits } from '../timeline/part-edits'
import { easeAt, eased, kindsOf, pointNear, pointTimes, type PointKind } from '../timeline/point-edits'
import { inTurn } from '../menus/turn'
import type { PointEase } from '../viewer/edits'
import type { FilmPart } from '../viewer/parts'

const NAMES: Record<PointKind, string> = { place: 'Place', size: 'Size', turn: 'Turn', opacity: 'Opacity' }
const EASES: [PointEase, string][] = [['smooth', 'smooth, slow at both ends'], ['even', 'even, one speed'], ['calm', 'calm, slows down'], ['settle', 'settle, fast then still'], ['pop', 'pop, shoots past'], ['spring', 'spring, swings in']]

/**
 * The points of the picked Part (#106), a row of the Motion panel: a switch for each kind of value, on where there is a point at the
 * playhead; the way to the point before and after; and how the Part gets to the one here. Styles: part-controls.css.
 */
export function pointRow(hand: PartEdits, part: () => FilmPart) {
  const make = <K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = '') => Object.assign(document.createElement(tag), { className, textContent: text })
  const button = (text: string, run: () => void) => {
    const el = Object.assign(make('button', '', text), { type: 'button' as const })
    el.addEventListener('click', run)
    return el
  }
  const el = make('div', 'row points')
  const [head, controls, kinds, way] = [make('div', 'head'), make('div'), make('div', 'kinds'), make('label', 'way', 'Gets here')]
  head.append(make('span', '', 'Points'))
  kinds.role = 'group'
  kinds.ariaLabel = 'Points at the playhead'
  const switches = kindsOf(hand.values(part()) ?? {}).map((kind) => {
    const b = button(NAMES[kind], () => inTurn(() => hand.togglePoint(part(), kind)))
    b.dataset.kind = kind
    return { kind, b }
  })
  const go = (to: number) => {
    const times = pointTimes(hand.values(part()) ?? {})
    const { s, near } = hand.moment(part())
    const t = to < 0 ? times.filter((t) => t < s - near).at(-1) : times.find((t) => t > s + near)
    if (t !== undefined) hand.goToPoint(part(), t)
  }
  const [back, on] = [button('\u2039', () => go(-1)), button('\u203a', () => go(1))]
  ;[back.ariaLabel, on.ariaLabel] = [back.title, on.title] = ['Point before', 'Point after']
  kinds.append(back, on, ...switches.map((s) => s.b))
  const pick = Object.assign(make('select'), { ariaLabel: 'How it gets to this point' })
  pick.append(...EASES.map(([value, text]) => Object.assign(make('option', '', text), { value })))
  way.append(pick)
  pick.addEventListener('change', () => {
    const ease = pick.value as PointEase
    inTurn(() => {
      const values = hand.values(part())
      const { s, near } = hand.moment(part())
      const t = values && pointNear(values, s, near)
      if (t !== undefined && hand.mayEdit()) hand.save('Change easing of point', hand.change(part(), eased(values!, t, ease)))
    })
  })
  controls.append(kinds)
  el.append(head, controls)

  return {
    el,
    update() {
      const values = hand.values(part())
      if (!values) return
      const { s, near, on: there } = hand.moment(part())
      const times = pointTimes(values)
      const t = there ? pointNear(values, s, near) : undefined
      for (const { kind, b } of switches) {
        const is = there && pointNear(values, s, near, kind) !== undefined
        b.ariaPressed = String(is)
        b.disabled = !there
        b.classList.toggle('some', pointTimes(values, kind).length > 0)
        b.title = !there ? 'Put the playhead on this Part first' : is ? `Take out the point of its ${NAMES[kind].toLowerCase()} here` : `Put a point of its ${NAMES[kind].toLowerCase()} here`
      }
      back.disabled = !times.some((t) => t < s - near)
      on.disabled = !times.some((t) => t > s + near)
      if (t === undefined || t === times[0]) return way.remove() // nothing comes before the first
      if (!way.parentNode) controls.append(way) // once, or it would lose the focus
      pick.value = easeAt(values, t)
    },
  }
}
