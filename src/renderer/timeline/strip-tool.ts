import { isTyping } from '../menus/commands'

/**
 * What a drag of a Strip's end does: a trim, or with its key held one of these: its speed (#98), a roll of the cut; or of the whole Strip, a slip or a slide (#97). The key is a letter, as Alt skips
 * snapping, Shift and Mod pick, and Ctrl with a click is a Mac's right click. A new one is a row here, its look in trim.css or adjust.css under
 * [data-tool], what it says in `hint` and what it does where timeline-ui.ts begins a drag of an end.
 */
const KEYS = { speed: 'F', roll: 'T', slip: 'Y', slide: 'U' } as const // the last three side by side
export type StripTool = 'trim' | keyof typeof KEYS
/** It takes a Strip anywhere, not by an end. */
export const takesWhole = (tool: StripTool): tool is 'slip' | 'slide' => tool === 'slip' || tool === 'slide'

/**
 * Which one it is now. While a key is held the track has it in data-tool, so every end shows it before a drag, and
 * `hint` has the end (or the Strip) under the pointer say it; `idle` when that is over. The drag keeps the one it began with.
 */
export function wireStripTool(o: { track: HTMLElement; strips: HTMLElement; busy(): boolean; hint(tool: StripTool, end: Element): void; idle(): void }) {
  let held: { tool: Exclude<StripTool, 'trim'>; code: string } | undefined
  let hinting = false
  const show = () => {
    if (o.busy()) return
    const end = held && o.strips.querySelector(takesWhole(held.tool) ? ':scope > :hover' : '.edge:hover')
    if (end) o.hint(held!.tool, end)
    else if (hinting) o.idle()
    hinting = !!end
  }
  const set = (next: typeof held) => {
    held = next
    if (next) o.track.dataset.tool = next.tool
    else delete o.track.dataset.tool
    show()
  }
  window.addEventListener('keydown', (e) => {
    if (e.repeat || held || e.ctrlKey || e.metaKey || e.shiftKey || isTyping(e.target) || document.querySelector('dialog[open], :popover-open')) return
    const tool = (Object.keys(KEYS) as (keyof typeof KEYS)[]).find((t) => e.key.toUpperCase() === KEYS[t] || (e.altKey && e.code === `Key${KEYS[t]}`)) // Option makes other characters on a Mac
    if (tool) set({ tool, code: e.code })
  })
  window.addEventListener('keyup', (e) => e.code === held?.code && set(undefined))
  window.addEventListener('blur', () => held && set(undefined)) // its keyup goes to another window
  o.strips.addEventListener('pointerover', show)
  o.strips.addEventListener('pointerleave', show)
  return { now: (): StripTool => held?.tool ?? 'trim', show }
}
