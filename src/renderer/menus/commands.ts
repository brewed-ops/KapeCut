import type { EditRole, MenuEntry, MenuModel } from '../../main/menu'
import { ASK_LABELS } from '../agent/asks'
import { inTurn } from './turn'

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
  /** It works on the film as it is, so it waits for an undo on its way (turn.ts). What only picks, plays or shows does not. */
  edits?: true
  /** The OS runs it in the focused text field, its key included. With code of its own (Undo, Redo), that runs elsewhere. */
  role?: EditRole
  /** It has that command's keys too, and goes first while it can run and wants the press (takesKey). */
  instead?: string
  /** Not in the menus until it has code, instead of greyed. */
  late?: true
}
const LIST = [
  {
    label: 'File',
    items: [
      { id: 'home', label: 'Home' },
      { id: 'new-project', label: 'New project' },
      { id: 'new-from-template', label: 'New from template...' },
      { id: 'save-template', label: 'Save as Template...' },
      { id: 'open-folder', label: 'Open folder...', keys: ['Mod+O'] },
      { id: 'recent', label: 'Recent Projects' },
      { id: 'remove-recent', label: 'Remove from Recent Projects' },
      '-',
      { id: 'add-files', label: 'Add files...' },
      { id: 'rename-project', label: 'Rename Project...', edits: true },
      { id: 'save', label: 'Save (KapeCut does it by itself)', keys: ['Mod+S'] },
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
      { id: 'cut', label: 'Cut', keys: ['Mod+X'], role: 'cut', edits: true },
      { id: 'copy', label: 'Copy', keys: ['Mod+C'], role: 'copy', edits: true },
      { id: 'paste', label: 'Paste', keys: ['Mod+V'], role: 'paste', edits: true },
      { id: 'duplicate', label: 'Duplicate', keys: ['Mod+D'], edits: true },
      { id: 'remove', label: 'Remove from the Timeline', instead: 'delete-scene', edits: true },
      { id: 'select-all', label: 'Select all', keys: ['Mod+A'], role: 'selectAll' },
      { id: 'select-none', label: 'Select nothing', keys: ['Escape'] },
      '-',
      { id: 'nudge-back', label: 'Nudge a Frame earlier', keys: [','], repeat: true, edits: true },
      { id: 'nudge-on', label: 'Nudge a Frame later', keys: ['.'], repeat: true, edits: true },
      { id: 'nudge-back-10', label: 'Nudge 10 Frames earlier', keys: ['Shift+Comma'], repeat: true, edits: true },
      { id: 'nudge-on-10', label: 'Nudge 10 Frames later', keys: ['Shift+Period'], repeat: true, edits: true },
      { id: 'part-edit', label: 'Edit the Part' },
      { id: 'part-point', label: 'Add or remove a point of the Part here', keys: ['Shift+K'], edits: true },
      { id: 'part-back', label: "Put Part back to the clip's values", edits: true },
      '-',
      { id: 'split', label: 'Split at the playhead', keys: ['Mod+B'], edits: true },
      { id: 'trim-start', label: 'Cut before the playhead', keys: ['Alt+BracketLeft', 'Q'], edits: true },
      { id: 'trim-end', label: 'Cut after the playhead', keys: ['Alt+BracketRight', 'W'], edits: true },
      { id: 'pick-start', label: 'Pick the start of the clip', keys: ['Shift+BracketLeft'] },
      { id: 'pick-end', label: 'Pick the end of the clip', keys: ['Shift+BracketRight'] },
      '-',
      { id: 'note', label: 'New Note', keys: ['N'] },
      { id: 'pen', label: 'Pencil Note', keys: ['P'] },
      { id: 'hide-done', label: 'Hide done Notes' },
      { id: 'fix-prompt', label: ASK_LABELS.notes },
      '-',
      { id: 'marker', label: 'Add marker', keys: ['Shift+M'], edits: true },
      { id: 'remove-marker', label: 'Remove marker', edits: true },
      { id: 'go-to-marker', label: 'Go to marker' },
      { id: 'snapping', label: 'Snapping', keys: ['Shift+N'] },
    ],
  },
  {
    label: 'Clip',
    items: [
      { id: 'play', label: 'Play', keys: ['Space'] },
      { id: 'previous-frame', label: 'Previous Frame', keys: ['ArrowLeft'], repeat: true },
      { id: 'next-frame', label: 'Next Frame', keys: ['ArrowRight'], repeat: true },
      { id: 'play-back', label: 'Play backward', keys: ['J'] },
      { id: 'stop', label: 'Stop', keys: ['K'] },
      { id: 'play-forward', label: 'Play forward', keys: ['L'] },
      '-',
      { id: 'range-start', label: 'Start the range here', keys: ['I'] },
      { id: 'range-end', label: 'End the range here', keys: ['O'] },
      { id: 'range-clear', label: 'Clear the range', keys: ['Shift+X'] },
      { id: 'loop', label: 'Loop', keys: ['Shift+L'] },
      '-',
      { id: 'previous-scene', label: 'Previous clip' },
      { id: 'next-scene', label: 'Next clip' },
      { id: 'move-earlier', label: 'Move clip earlier', keys: ['Alt+ArrowLeft'], edits: true },
      { id: 'move-later', label: 'Move clip later', keys: ['Alt+ArrowRight'], edits: true },
      { id: 'delete-scene', label: 'Delete clip...', keys: ['Delete', 'Backspace'], edits: true },
      { id: 'put-back', label: 'Put a removed clip back', edits: true },
      '-',
      { id: 'speed', label: 'Speed...', keys: ['Shift+F'], edits: true },
      { id: 'hold', label: 'Hold the picture at the playhead', keys: ['H'], edits: true },
      { id: 'scene-off', label: 'Turn clip off', keys: ['V'], edits: true },
      { id: 'cut-silences', label: 'Cut the silences...', edits: true },
      { id: 'join', label: 'Join at the cut', edits: true },
      { id: 'join-fade', label: 'Cross fade at the cut', keys: ['Shift+J'], edits: true },
      { id: 'effects', label: 'Transitions, effects and colour', keys: ['E'] },
      '-',
      // A Frame at a time, ten with Shift. One key rolls the cut that is picked, or with no end picked slides the Scene.
      { id: 'roll-back', label: 'Roll the cut a Frame earlier', keys: ['Alt+Comma', 'Shift+Alt+Comma'], repeat: true, edits: true },
      { id: 'roll-on', label: 'Roll the cut a Frame later', keys: ['Alt+Period', 'Shift+Alt+Period'], repeat: true, edits: true },
      { id: 'slide-back', label: 'Slide clip a Frame earlier', instead: 'roll-back', repeat: true, edits: true },
      { id: 'slide-on', label: 'Slide clip a Frame later', instead: 'roll-on', repeat: true, edits: true },
      { id: 'slip-scene-back', label: 'Slip clip a Frame earlier', instead: 'slip-back', repeat: true, edits: true },
      { id: 'slip-scene-on', label: 'Slip clip a Frame later', instead: 'slip-on', repeat: true, edits: true },
      '-',
      { id: 'post-to', label: 'Post to', edits: true },
      { id: 'safe-zone', label: 'Show safe zone', keys: ['S'] },
      '-',
      { id: 'parts-prompt', label: 'Copy Parts prompt', late: true },
      { id: 'editable-prompt', label: ASK_LABELS.editable },
      { id: 'restyle-prompt', label: ASK_LABELS.redraw },
      { id: 'part-lanes', label: 'Show Part Lanes' },
      { id: 'zoom-in', label: 'Zoom in on the Timeline', keys: ['+', 'Mod++'], repeat: true },
      { id: 'zoom-out', label: 'Zoom out of the Timeline', keys: ['-', 'Mod+-'], repeat: true },
      { id: 'zoom-fit', label: 'Fit the Timeline', keys: ['Shift+Z'] },
    ],
  },
  {
    label: 'Sound',
    items: [
      { id: 'voice', label: 'Voice...' },
      { id: 'add-audio', label: 'Add audio at the playhead', edits: true },
      { id: 'mute', label: 'Mute audio', keys: ['M'] },
      { id: 'sound-follows', label: 'Sound follows the clips', edits: true },
      '-',
      { id: 'slip-back', label: 'Slip sound a Frame earlier', keys: ['BracketLeft'], repeat: true, edits: true },
      { id: 'slip-on', label: 'Slip sound a Frame later', keys: ['BracketRight'], repeat: true, edits: true },
      { id: 'fade-in', label: 'Fade in up to the playhead', edits: true },
      { id: 'fade-out', label: 'Fade out from the playhead', edits: true },
      '-',
      { id: 'louder', label: 'Louder', keys: ['Alt+ArrowUp'], repeat: true, edits: true },
      { id: 'quieter', label: 'Quieter', keys: ['Alt+ArrowDown'], repeat: true, edits: true },
      { id: 'add-point', label: 'Add volume point at the playhead', edits: true },
      { id: 'remove-point', label: 'Remove volume point at the playhead', edits: true },
      '-',
      { id: 'free-sound', label: 'Take the sound off its clip', edits: true },
      { id: 'mute-sound', label: 'Mute selected sounds', edits: true },
      { id: 'solo-sound', label: 'Solo selected sounds (listening only)' },
      { id: 'lock-sound', label: 'Lock selected sounds', edits: true },
    ],
  },
  {
    label: 'Crew',
    items: [
      { id: 'connect', label: 'Connect my AI program' },
      { id: 'your-crew', label: 'Your Crew' },
      { id: 'panels-back', label: 'Put the panels back' },
      { id: 'live-cursors', label: 'Live cursors' },
      { id: 'crew-sounds', label: 'Crew sounds' },
      { id: 'replay-build', label: 'Replay build', keys: ['R'] },
      { id: 'guide', label: 'Guide' },
      { id: 'keys', label: 'Keys' },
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
  /** True leaves it out of the menus. */
  gone?(): boolean
  /** Makes it a toggle. */
  checked?(): boolean
  /** Makes it a list, greyed while empty; run gets the picked row's arg. */
  items?(): { arg: string; label: string; enabled?: boolean; checked?: boolean }[]
}
const commands: Partial<Record<string, Command>> = {}
/** The text action a command is while text is typed. */
export const roleOf = (id: string) => rows.find((r) => r.id === id)?.role

/** Gives commands of the list their code. */
export function provide(some: Partial<Record<CommandId, Command>>) {
  Object.assign(commands, some)
  menusChanged()
}

const can = (c: Command | undefined) => !!c && (c.enabled?.() ?? true) && (!c.items || c.items().length > 0)

let ask = (_id: string) => true
/** Asked before a command runs, from a menu or its key; false drops it. For a Replay build, which has the window meanwhile. */
export const askFirst = (f: typeof ask) => void (ask = f)

const turn = (id: string, run: () => void) => (rows.find((r) => r.id === id)?.edits ? inTurn(run) : run())

/** Runs a command from a menu; nothing when it, or the row picked, is greyed or gone. */
export const runCommand = (id: string, arg?: string) =>
  turn(id, () => {
    const c = commands[id]
    if (!c || !can(c)) return
    if (c.items && !c.items().some((r) => r.arg === arg && r.enabled !== false)) return
    if (ask(id)) c.run(arg)
  })

/** Whether a command wants this press; one not provided yet leaves it alone. */
export const takesKey = (id: CommandId, e: KeyboardEvent) => !!commands[id] && (commands[id].takesKey?.(e) ?? true)

/** Runs a command from its key. */
export function runKey(id: CommandId, e?: KeyboardEvent) {
  if (e?.repeat && !rows.find((r) => r.id === id)?.repeat) return // holding Space would flicker play / pause
  turn(id, () => {
    const c = commands[id]
    if (!can(c)) c?.refused?.()
    else if (ask(id)) c?.run(undefined, e)
  })
}

// Keys named by their place, so they answer whatever the layout or Shift makes of them. Any other key is its character.
const PLACES: Record<string, string[]> = {
  Space: ['Space'],
  ArrowLeft: ['ArrowLeft'],
  ArrowRight: ['ArrowRight'],
  ArrowUp: ['ArrowUp'],
  ArrowDown: ['ArrowDown'],
  Delete: ['Delete'],
  Backspace: ['Backspace'],
  Escape: ['Escape'],
  Comma: ['Comma'],
  Period: ['Period'],
  BracketLeft: ['BracketLeft'], // Option makes other characters of these on a Mac
  BracketRight: ['BracketRight'],
  '+': ['Equal', 'NumpadAdd'],
  '-': ['Minus', 'NumpadSubtract'],
}

/** The command a key press outside a text field asks for. The OS answers the text actions' keys itself. */
export function commandFor(e: KeyboardEvent, mac: boolean): CommandId | undefined {
  const [mod, other] = mac ? [e.metaKey, e.ctrlKey] : [e.ctrlKey, e.metaKey]
  if (other) return
  const pressed = (shift: boolean) => (full: string) => {
    if (full.startsWith('Shift+') !== shift) return false
    const key = full.replace('Shift+', '')
    const bare = key.replace(/^(Mod|Alt)\+/, '')
    return mod === key.startsWith('Mod+') && e.altKey === key.startsWith('Alt+') && (PLACES[bare]?.includes(e.code) ?? e.key.toLowerCase() === bare.toLowerCase())
  }
  const find = (shift: boolean) => rows.find((r) => (!r.role || commands[r.id]) && r.keys?.some(pressed(shift)))?.id
  // Shift counts only where a command names it: + needs it on some keyboards, and the full stop on a French one.
  const id = (e.shiftKey && !/^[,.]$/.test(e.key) && find(true)) || find(false)
  const first = id && rows.find((r) => r.instead === id && can(commands[r.id]) && takesKey(r.id as CommandId, e))
  return (first ? first.id : id) as CommandId | undefined
}

/** Whether a key pressed on this element is text being typed. */
export const isTyping = (el: EventTarget | null) =>
  el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && !['range', 'radio', 'checkbox', 'button'].includes(el.type))

const MAC_KEYS: Record<string, string> = { Mod: '\u2318', Shift: '\u21e7', Alt: '\u2325', Delete: '\u232b' }
const SIGNS: Record<string, string> = { Comma: ',', Period: '.', BracketLeft: '[', BracketRight: ']' }
const ARROWS: Record<string, string> = { ArrowLeft: '\u2190', ArrowRight: '\u2192', ArrowUp: '\u2191', ArrowDown: '\u2193' }
const keyText = (key: string, mac: boolean) => {
  const parts = key.split(/\+(?=.)/).map((k) => ARROWS[k] ?? SIGNS[k] ?? (mac ? MAC_KEYS[k] : k === 'Mod' ? 'Ctrl' : undefined) ?? k)
  return parts.join(mac ? '' : '+')
}

/** The keys of a command as they are written on this keyboard. */
export const keysOf = (id: CommandId, mac: boolean) => {
  const row = rows.find((r) => r.id === id)!
  return (row.keys ?? rows.find((r) => r.id === row.instead)?.keys ?? []).map((k) => keyText(k, mac)).join(' or ')
}

/** Every command with a key, menu by menu, for the Guide: from the list itself, so it has them all. */
export const keyList = (mac: boolean) =>
  MENUS.map((m) => ({
    label: m.label,
    items: m.items.flatMap((i) => {
      const keys = i === '-' ? undefined : (i.keys ?? rows.find((r) => r.id === i.instead)?.keys)
      return i !== '-' && keys ? [{ label: i.label, keys: keys.map((k) => keyText(k, mac)) }] : []
    }),
  })).filter((m) => m.items.length)

/** The menus as they are now. typing: a text field has the focus, so the text actions are the OS's. */
export const menuModel = (mac: boolean, typing = false): MenuModel =>
  MENUS.map((m) => ({
    label: m.label,
    items: m.items.filter((i) => i === '-' || !(commands[i.id] ? commands[i.id]!.gone?.() : i.late)).map((i): MenuEntry => {
      if (i === '-') return { type: 'separator' }
      const c = i.role && typing ? undefined : commands[i.id]
      const key = (i.keys ?? rows.find((r) => r.id === i.instead)?.keys)?.[0]
      return {
        id: i.id,
        label: c?.label?.() ?? i.label,
        ...(key && { key: keyText(key, mac) }),
        ...(/^(Shift\+)?Mod\+/.test(key ?? '') && { accelerator: key!.replace('Mod', 'CmdOrCtrl') }),
        ...(i.role && !c && { role: i.role }),
        enabled: can(c),
        ...(c?.checked && { checked: c.checked() }),
        ...(c?.items && { items: c.items().map((r) => ({ ...r, enabled: r.enabled !== false })) }),
      }
    }),
  }))

let changed = () => {}
/** What the menus show may have changed. Cheap to call often: watchers hear once per batch, and only of a real change. */
export const menusChanged = () => changed()

/** A command as a button beside a menu has it. */
export const commandNow = (id: CommandId) => ({ label: commands[id]?.label?.() ?? rows.find((r) => r.id === id)!.label, enabled: can(commands[id]) && !commands[id]?.gone?.(), checked: commands[id]?.checked?.() })
const also: (() => void)[] = []
/** Called when what the menus show has changed. */
export const watchCommands = (f: () => void) => void also.push(f)

let behind = (_el: HTMLElement) => false
/** Focuses what a screen starts with. Under an open menu it waits: the menu stays, and the focus goes there after it. */
export const focusFirst = (el: HTMLElement) => void (behind(el) || el.focus())
export const watchFirst = (f: typeof behind) => void (behind = f)

/** Calls seen with the menus now (soon), then on every change. */
export function watchMenus(mac: boolean, seen: (model: MenuModel) => void, typing = () => false) {
  let last = ''
  let waiting = false
  changed = () => {
    if (waiting) return
    waiting = true
    queueMicrotask(() => {
      waiting = false
      const model = menuModel(mac, typing())
      const now = JSON.stringify(model)
      if (now === last) return
      last = now
      seen(model)
      for (const f of also) f()
    })
  }
  changed()
}
