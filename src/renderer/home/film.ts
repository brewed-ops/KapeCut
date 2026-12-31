import type { Edits } from '../viewer/edits'
import type { SceneEntry, Size } from '../viewer/project'

/** A film as Home shows it (ADR 0034). opened: when, in ms; left out for one from before KapeCut noted it. */
export type HomeFilm = {
  dir: string
  name: string
  /** Its folder is not there now: the disk is not plugged in, or it was moved. */
  gone?: true
  /** It has Scenes, so it can get another name. */
  begun?: true
  opened?: number
  /** Where its still answers. Left out: none yet, or it cannot be drawn. */
  still?: string
  /** How long it is. Left out while nobody knows. */
  seconds?: number
}
/** What goes to the trash with a film. */
export type FilmFolder = { folder: string; files: number; bytes: number }

/** What the hidden window is given to make a still from (still-page.ts), and what it gives back. */
export type StillJob = { size: Size; fps: number; scenes: SceneEntry[]; edits: Edits }
export type StillMade = { picture?: Uint8Array; seconds?: number }

const two = (n: number) => String(n).padStart(2, '0')
/** 0:32, 12:05, 1:02:03. */
export function lengthSays(seconds: number) {
  const s = Math.max(1, Math.round(seconds))
  const [h, m] = [Math.floor(s / 3600), Math.floor(s / 60) % 60]
  return h ? `${h}:${two(m)}:${two(s % 60)}` : `${m}:${two(s % 60)}`
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
/** When a film was last opened, by the days on the user's own calendar. */
export function openedSays(opened: number, now = Date.now()) {
  const [then, today] = [new Date(opened), new Date(now)]
  const day = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000
  const ago = day(today) - day(then)
  if (ago <= 0) return 'Opened today'
  if (ago === 1) return 'Opened yesterday'
  if (ago < 7) return `Opened ${ago} days ago`
  return `Opened ${then.getDate()} ${MONTHS[then.getMonth()]}${then.getFullYear() === today.getFullYear() ? '' : ` ${then.getFullYear()}`}`
}

/** 340 MB, 1.2 GB: counted as Finder does. */
export function sizeSays(bytes: number) {
  const mb = bytes / 1e6
  return mb < 1 ? 'less than 1 MB' : mb < 1000 ? `${Math.round(mb)} MB` : `${(mb / 1000).toFixed(1)} GB`
}
