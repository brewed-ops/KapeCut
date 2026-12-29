import type { MenuItemConstructorOptions } from 'electron'

/** The text actions the OS runs itself in a text field. */
export const EDIT_ROLES = ['undo', 'redo', 'cut', 'copy', 'paste', 'selectAll'] as const
export type EditRole = (typeof EDIT_ROLES)[number]

/** One row of a list item (a recent Project, an Export size). */
export type MenuRow = { arg: string; label: string; enabled: boolean; checked?: boolean }
export type MenuEntry =
  | { type: 'separator' }
  | {
      id: string
      label: string
      /** The key as the user reads it. */
      key?: string
      /** The same key for the native menu: only one held with Ctrl or Cmd. */
      accelerator?: string
      /** Set while the OS runs it. Undo and Redo have it only while text is typed: else they are the film's (#91). */
      role?: EditRole
      enabled: boolean
      checked?: boolean
      items?: MenuRow[]
    }
/** The menus as the page has them now (src/renderer/menus/commands.ts), sent to main on every change. */
export type MenuModel = { label: string; items: MenuEntry[] }[]

/** Runs a command in the page. byKey: its accelerator was pressed, so the page ignores it while the user types. */
export type RunFromMenu = (id: string, arg: string | undefined, byKey: boolean) => void

const plain = (label: string) => label.replaceAll('&', '&&') // one & marks a mnemonic

/**
 * The native menu: the window menus' items, then what only the OS side has (the app menu, close or quit, reload, devtools,
 * the Window menu). Shown on a Mac; elsewhere hidden with the frame, where it still answers accelerators. No page zoom
 * (#52): zoomed, the panels left the picture no room. sheet: a Mac's own open or save panel is over the window, and has
 * undo for the text typed there. exporting: a reload would throw the Export away.
 */
export function menuTemplate(model: MenuModel, mac: boolean, run: RunFromMenu, sheet = false, exporting = false): MenuItemConstructorOptions[] {
  const clicks = (id: string, arg?: string): MenuItemConstructorOptions['click'] => (_item, _win, e) => run(id, arg, !!e?.triggeredByAccelerator)
  const item = (i: MenuEntry): MenuItemConstructorOptions => {
    if ('type' in i) return { type: 'separator' }
    const role = i.role ?? (sheet ? (['undo', 'redo'] as const).find((r) => r === i.id) : undefined)
    if (role) return { role, label: i.label }
    return {
      label: plain(i.label),
      enabled: i.enabled,
      // A bare key as an accelerator would take the letter from a text field on a Mac: the page answers it, a tooltip names it.
      ...(i.accelerator ? { accelerator: i.accelerator } : i.key && { toolTip: `Key: ${i.key}` }),
      ...(i.checked !== undefined && { type: 'checkbox' as const, checked: i.checked }),
      ...(i.items
        ? { submenu: i.items.map((r) => ({ label: plain(r.label), enabled: r.enabled, click: clicks(i.id, r.arg), ...(r.checked !== undefined && { type: 'checkbox' as const, checked: r.checked }) })) }
        : { click: clicks(i.id) }),
    }
  }
  return [
    ...(mac ? [{ role: 'appMenu' as const }] : []),
    ...model.map((m, n) => ({
      label: m.label,
      submenu: [...m.items.map(item), ...(n ? [] : [{ type: 'separator' as const }, { role: mac ? ('close' as const) : ('quit' as const) }])],
    })),
    { label: 'View', submenu: [{ role: 'reload', enabled: !exporting }, { role: 'forceReload', enabled: !exporting }, { role: 'toggleDevTools' }, { type: 'separator' }, { role: 'togglefullscreen' }] },
    { role: 'windowMenu' },
  ]
}
