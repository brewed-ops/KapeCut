import type { EditRole, MenuEntry, MenuModel } from '../../main/menu'

/**
 * Every action of the app, once (#67). The window menus (menus-ui.ts), the native menu bar (src/main/menu.ts) and the
 * shortcuts all read this list.
 *
 * To add a command: put a row in LIST, then call provide({ '<id>': { run } }) where its code lives. Until then it is
 * greyed. Call menusChanged() when what its enabled(), label(), checked() or items() answers may have changed.
 */
type Row = {
  id: string
  label: string
  /** The first is shown. 'Mod' is Cmd on a Mac, Ctrl elsewhere, 'Alt' the Mac's Option; the rest are names in PLACES or a character. */
  keys?: readonly string[]
  /** Held down, its key runs it again and again. */
  repeat?: true
  /** The OS runs it in the focused text field, its key included. */
  role?: EditRole
}
const LIST = [
  {
    label: 'File',
    items: [
      { id: 'new-from-template', label: 'New from template...' },
      { id: 'save-template', label: 'Save as Template...' },
      { id: 'open-folder', label: 'Open folder...', keys: ['Mod+O'] },
      { id: 'recent', label: 'Recent Projects' },
      { id: 'remove-recent', label: 'Remove from Recent Projects' },
      '-',
      { id: 'add-files', label: 'Add files...' },
      '-',
      { id: 'export', label: 'Export...', keys: ['Mod+E'] },
      { id: 'cancel-export', label: 'Cancel Export' },
      { id: 'export-size', label: 'Export size' },
      '-',
      { id: 'settings', label: 'Settings...', keys: ['Mod+,'] },
    ],
  },
  {
    label: 'Edit',
    items: [
      { id: 'undo', label: 'Undo', keys: ['Mod+Z'], role: 'undo' },
      { id: 'redo', label: 'Redo', keys: ['Shift+Mod+Z'], role: 'redo' },
      '-',
      { id: 'cut', label: 'Cut', keys: ['Mod+X'], role: 'cut' },
      { id: 'copy', label: 'Copy', keys: ['Mod+C'], role: 'copy' },
      { id: 'paste', label: 'Paste', keys: ['Mod+V'], role: 'paste' },
      { id: 'select-all', label: 'Select all', keys: ['Mod+A'], role: 'selectAll' },
      '-',
      { id: 'note', label: 'New Note', keys: ['N'] },
      { id: 'pen', label: 'Pencil Note', keys: ['P'] },
      { id: 'hide-done', label: 'Hide done Notes' },
      { id: 'fix-prompt', label: 'Copy Fix prompt' },
    ],
  },
  {
    label: 'Scene',
    items: [
      { id: 'play', label: 'Play', keys: ['Space'] },
      { id: 'previous-frame', label: 'Previous Frame', keys: ['ArrowLeft'], repeat: true },
      { id: 'next-frame', label: 'Next Frame', keys: ['ArrowRight'], repeat: true },
      '-',
      { id: 'previous-scene', label: 'Previous Scene' },
      { id: 'next-scene', label: 'Next Scene' },
      { id: 'move-earlier', label: 'Move Scene earlier', keys: ['Alt+ArrowLeft'] },
      { id: 'move-later', label: 'Move Scene later', keys: ['Alt+ArrowRight'] },
      { id: 'delete-scene', label: 'Delete Scene...', keys: ['Delete', 'Backspace'] },
      '-',
      { id: 'post-to', label: 'Post to' },
      { id: 'safe-zone', label: 'Show safe zone', keys: ['S'] },
      '-',
      { id: 'parts-prompt', label: 'Copy Parts prompt' },
      { id: 'restyle-prompt', label: 'Copy Restyle prompt' },
      { id: 'part-lanes', label: 'Show Part Lanes' },
      { id: 'zoom-in', label: 'Zoom in on the Timeline', keys: ['+'], repeat: true },
      { id: 'zoom-out', label: 'Zoom out of the Timeline', keys: ['-'], repeat: true },
      { id: 'zoom-fit', label: 'Fit the Timeline' },
    ],
  },
  {
    label: 'Sound',
    items: [
      { id: 'add-audio', label: 'Add audio at the playhead' },
      { id: 'mute', label: 'Mute audio', keys: ['M'] },
    ],
  },
  {
    label: 'Crew',
    items: [
      { id: 'connect', label: 'Connect your agent' },
      { id: 'live-cursors', label: 'Live cursors' },
      { id: 'replay-build', label: 'Replay build', keys: ['R'] },
      { id: 'guide', label: 'Guide' },
    ],
  },
] as const satisfies readonly { label: string; items: readonly (Row | '-')[] }[]

export type CommandId = Exclude<(typeof LIST)[number]['items'][number], '-'>['id']
export const MENUS: readonly { label: string; items: readonly (Row | '-')[] }[] = LIST
const rows: Row[] = MENUS.flatMap((m) => m.items.filter((i) => i !== '-'))

export type Command = {
  /** arg: the row picked, for a command with items(). e: the key press, when one ran it. */
  run(arg?: string, e?: KeyboardEvent): unknown
  /** False greys it. Left out: it can always run. */
  enabled?(): boolean
  /** Its key was pressed while it is greyed: say why. */
  refused?(): void
  /** False leaves this press alone (to a focused button, say). */
  takesKey?(e: KeyboardEvent): boolean
  /** Its label now, when that changes (Play, Pause). */
  label?(): string
  /** Makes it a toggle. */
  checked?(): boolean
  /** Makes it a list, greyed while empty; run gets the picked row's arg. */
  items?(): { arg: string; label: string; enabled?: boolean; checked?: boolean }[]
}
const commands: Partial<Record<string, Command>> = {}

/** Gives commands of the list their code. */
export function provide(some: Partial<Record<CommandId, Command>>) {
  Object.assign(commands, some)
  menusChanged()
}

const can = (c: Command | undefined) => !!c && (c.enabled?.() ?? true) && (!c.items || c.items().length > 0)

let ask = (_id: string) => true
/** Asked before a command runs, from a menu or its key; false drops it. For a Replay build, which has the window meanwhile. */
export const askFirst = (f: typeof ask) => void (ask = f)

/** Runs a command from a menu; nothing when it, or the row picked, is greyed or gone. */
export function runCommand(id: string, arg?: string) {
  const c = commands[id]
  if (!c || !can(c)) return
  if (c.items && !c.items().some((r) => r.arg === arg && r.enabled !== false)) return
  if (ask(id)) c.run(arg)
}

/** Whether a command wants this press; one not provided yet leaves it alone. */
export const takesKey = (id: CommandId, e: KeyboardEvent) => !!commands[id] && (commands[id].takesKey?.(e) ?? true)

/** Runs a command from its key. */
export function runKey(id: CommandId, e?: KeyboardEvent) {
  const c = commands[id]
  if (e?.repeat && !rows.find((r) => r.id === id)?.repeat) return // holding Space would flicker play / pause
  if (!can(c)) c?.refused?.()
  else if (ask(id)) c?.run(undefined, e)
}

// Keys named by their place, so they answer whatever the layout or Shift makes of them. Any other key is its character.
const PLACES: Record<string, string[]> = {
  Space: ['Space'],
  ArrowLeft: ['ArrowLeft'],
  ArrowRight: ['ArrowRight'],
  Delete: ['Delete'],
  Backspace: ['Backspace'],
  '+': ['Equal', 'NumpadAdd'],
  '-': ['Minus', 'NumpadSubtract'],
}

/** The command a key press asks for. The OS answers the text actions' keys itself. */
export function commandFor(e: KeyboardEvent, mac: boolean): CommandId | undefined {
  const [mod, other] = mac ? [e.metaKey, e.ctrlKey] : [e.ctrlKey, e.metaKey]
  if (other) return
  const pressed = (key: string) => {
    const bare = key.replace(/^(Mod|Alt)\+/, '')
    return mod === key.startsWith('Mod+') && e.altKey === key.startsWith('Alt+') && (PLACES[bare]?.includes(e.code) ?? e.key.toLowerCase() === bare.toLowerCase())
  }
  return rows.find((r) => !r.role && r.keys?.some(pressed))?.id as CommandId | undefined
}

/** Whether a key pressed on this element is text being typed. */
export const isTyping = (el: EventTarget | null) =>
  el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && !['range', 'radio', 'checkbox', 'button'].includes(el.type))

const MAC_KEYS: Record<string, string> = { Mod: '\u2318', Shift: '\u21e7', Alt: '\u2325', Delete: '\u232b' }
const ARROWS: Record<string, string> = { ArrowLeft: '\u2190', ArrowRight: '\u2192' }
const keyText = (key: string, mac: boolean) => {
  const parts = key.split(/\+(?=.)/).map((k) => ARROWS[k] ?? (mac ? MAC_KEYS[k] : k === 'Mod' ? 'Ctrl' : undefined) ?? k)
  return parts.join(mac ? '' : '+')
}

/** The menus as they are now. */
export const menuModel = (mac: boolean): MenuModel =>
  MENUS.map((m) => ({
    label: m.label,
    items: m.items.map((i): MenuEntry => {
      if (i === '-') return { type: 'separator' }
      const c = commands[i.id]
      const key = i.keys?.[0]
      return {
        id: i.id,
        label: c?.label?.() ?? i.label,
        ...(key && { key: keyText(key, mac) }),
        ...(key?.startsWith('Mod+') && { accelerator: key.replace('Mod', 'CmdOrCtrl') }),
        ...(i.role && { role: i.role }),
        enabled: can(c),
        ...(c?.checked && { checked: c.checked() }),
        ...(c?.items && { items: c.items().map((r) => ({ ...r, enabled: r.enabled !== false })) }),
      }
    }),
  }))

let changed = () => {}
/** What the menus show may have changed. Cheap to call often: watchers hear once per batch, and only of a real change. */
export const menusChanged = () => changed()

/** Calls seen with the menus now (soon), then on every change. */
export function watchMenus(mac: boolean, seen: (model: MenuModel) => void) {
  let last = ''
  let waiting = false
  changed = () => {
    if (waiting) return
    waiting = true
    queueMicrotask(() => {
      waiting = false
      const model = menuModel(mac)
      const now = JSON.stringify(model)
      if (now === last) return
      last = now
      seen(model)
    })
  }
  changed()
}
