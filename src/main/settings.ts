import { release } from 'node:os'
import { RUNNABLE, type AgentName } from './agents'
import { IDLE_MS } from '../renderer/agent/status'
import { readNow, writeAtomic } from './owned-writes'

export type Theme = 'dark' | 'light' | 'coffee' | 'glass' | 'system'
/** The app-wide Settings, from settings.json in app data: `{ version: 2, idleMinutes, theme, guideSeen }`,
 *  cursorsOff once live cursors are turned off (#76), liveBuildOff once the film is not built live (ADR 0022), crewSoundsOff once its sounds are (ADR 0026), snappingOff once snapping is (#95), safeZone once the safe zone is turned on (#88), agent once the user picked one (#112), and renewed: those KapeCut got the newest of, so the maker's own copy is used. */
export type Settings = { idleMinutes: number; theme: Theme; guideSeen: boolean; cursorsOff?: true; liveBuildOff?: true; crewSoundsOff?: true; snappingOff?: true; safeZone?: true; agent?: AgentName; renewed?: AgentName[] }

/** --bg of each palette in tokens.css (settings.test.ts holds them equal): the window paints it before CSS loads. */
export const BACKGROUND = { dark: '#12100e', light: '#eef1f6', coffee: '#f4efe6', glass: '#0d0b0a' }
/** A clear window ground: the desktop shows through it, blurred by the OS (#20). */
export const CLEAR = '#00000000'
/** Whether the OS can blur the desktop behind a window: Mac vibrancy, Windows 11 22H2 (build 22621) and later acrylic. */
export const blurs = (platform = process.platform, osRelease = release()) =>
  platform === 'darwin' || (platform === 'win32' && Number(osRelease.split('.')[2]) >= 22621)
/** The window's ground for a theme; System takes the OS's. Glass is clear while main blurs, solid ink otherwise. */
export const ground = (theme: Theme, osDark: boolean, blur = false) =>
  theme === 'glass' && blur ? CLEAR : BACKGROUND[theme === 'system' ? (osDark ? 'dark' : 'light') : theme]

const THEMES: unknown[] = ['dark', 'light', 'coffee', 'glass', 'system'] satisfies Theme[]
// 0.0.1 (version 1) called Coffee light and Light glass: renamed on read, and the next write is version 2.
// Its four names only: the identity entries are what let dark and system through, anything else falls to the default.
const RENAMED = new Map<unknown, Theme>([['light', 'coffee'], ['glass', 'light'], ['dark', 'dark'], ['system', 'system']])
const validIdle = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 1 && (n as number) <= 120
const validTheme = (t: unknown): t is Theme => THEMES.includes(t)

const unread = new Set<string>() // held by another program when they were read: what follows is made from the defaults
/** The Settings in file; a missing or bad file gives the defaults, a bad value its own default. */
export function readSettings(file: string): Settings {
  const defaults: Settings = { idleMinutes: IDLE_MS / 60_000, theme: 'dark', guideSeen: false }
  let text: string | null
  try {
    text = readNow(file)
    unread.delete(file)
  } catch {
    unread.add(file)
    return defaults
  }
  try {
    const s = JSON.parse(text ?? 'null')
    if (s?.version !== 1 && s?.version !== 2) return defaults
    const theme = s.version === 1 ? RENAMED.get(s.theme) : s.theme
    return { idleMinutes: validIdle(s.idleMinutes) ? s.idleMinutes : defaults.idleMinutes, theme: validTheme(theme) ? theme : defaults.theme, guideSeen: s.guideSeen === true, ...(s.cursorsOff === true && { cursorsOff: true }), ...(s.liveBuildOff === true && { liveBuildOff: true }), ...(s.crewSoundsOff === true && { crewSoundsOff: true }), ...(s.snappingOff === true && { snappingOff: true }), ...(s.safeZone === true && { safeZone: true }), ...(RUNNABLE.includes(s.agent) && { agent: s.agent }), ...(Array.isArray(s.renewed) && { renewed: RUNNABLE.filter((a) => s.renewed.includes(a)) }) }
  } catch {
    return defaults // broken
  }
}

// Checked here, the one place each range lives (trust boundary; the page's controls only shape the input).
export function withIdleMinutes(settings: Settings, n: unknown): Settings {
  if (!validIdle(n)) throw new Error('Idle minutes must be a whole number, 1 to 120')
  return { ...settings, idleMinutes: n }
}

export function withTheme(settings: Settings, t: unknown): Settings {
  if (!validTheme(t)) throw new Error('Theme must be dark, light, coffee, glass or system')
  return { ...settings, theme: t }
}

export function withLiveCursors({ cursorsOff: _was, ...settings }: Settings, on: unknown): Settings {
  if (typeof on !== 'boolean') throw new Error('Live cursors are on or off')
  return on ? settings : { ...settings, cursorsOff: true }
}

export function withLiveBuild({ liveBuildOff: _was, ...settings }: Settings, on: unknown): Settings {
  if (typeof on !== 'boolean') throw new Error('Build the film live is on or off')
  return on ? settings : { ...settings, liveBuildOff: true }
}

export function withCrewSounds({ crewSoundsOff: _was, ...settings }: Settings, on: unknown): Settings {
  if (typeof on !== 'boolean') throw new Error('Crew sounds are on or off')
  return on ? settings : { ...settings, crewSoundsOff: true }
}

export function withSnapping({ snappingOff: _was, ...settings }: Settings, on: unknown): Settings {
  if (typeof on !== 'boolean') throw new Error('Snapping is on or off')
  return on ? settings : { ...settings, snappingOff: true }
}

export function withSafeZone({ safeZone: _was, ...settings }: Settings, on: unknown): Settings {
  if (typeof on !== 'boolean') throw new Error('The safe zone is on or off')
  return on ? { ...settings, safeZone: true } : settings
}

let last: Promise<unknown> = Promise.resolve()

/** Writes go in turn, so the last change is the one on disk. Resolves to the Settings written. */
export async function writeSettings(file: string, settings: Settings): Promise<Settings> {
  if (unread.has(file)) throw new Error('settings.json could not be read when KapeCut started, so your change was not saved. Restart KapeCut, then try again')
  const write = last.then(() => writeAtomic(file, JSON.stringify({ version: 2, ...settings })))
  last = write.catch(() => {}) // a failed write never blocks the next
  return write.then(() => settings)
}
