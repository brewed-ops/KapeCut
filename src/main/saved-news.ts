import { HANDSHAKES } from '../renderer/agent/status'
import { PLAN } from '../renderer/agent/film'
import { fileKind, isHalf, isHidden } from '../renderer/files/kind'
import { REFERENCE } from '../renderer/style/reference'
import { FILM } from './film/files'
import { SEEN, WEB } from './hands/hands'
import { SMALL } from './footage'
import { SKILLS } from './skills'
import { ownTemp } from './owned-writes'
import { WAVES } from './voice-wave'

/** Who saved it. user: added or changed through the app, by their hand or for them. ai: anyone beside KapeCut, as nobody can tell them apart. */
export type By = 'user' | 'ai' | 'kapecut'
/** A saved, changed or deleted file of the open Project, as the page hears of it. What it is was decided here, once, for every listener. */
export type Saved = {
  file: string
  by: By
  what: 'project' | 'notes' | 'plan' | 'handshake' | 'style' | 'reference' | 'file'
  /** The film may look different now. A sound never says so: whether it is on the Timeline only the page knows. */
  drawn: boolean
  /** A dotfile or a package: the Library never lists it, and saving it is no work on the film. */
  hidden: boolean
}

/** What KapeCut keeps for itself: of a film in the making (#118), of voices and of pictures, what the AI saw (ADR 0037), the film's skills (ADR 0038), the Notes' pictures, an Export's or a Style copy's scratch. */
const isKept = (file: string) => [FILM, WAVES, SMALL, WEB, SEEN, SKILLS].some((home) => file.startsWith(`${home}/`)) || /^notes\/note-\d+\.png/.test(file) || /(^|\/)\.kapecut-(export|style)-/.test(file)

function whatIs(file: string): Saved['what'] {
  if (file === 'project.json') return 'project'
  if (file === 'notes.json') return 'notes'
  if (file === PLAN) return 'plan'
  if (HANDSHAKES.some((h) => h === file || h.startsWith(`${file}/`))) return 'handshake' // its folder too: deleted, that is all there is told
  if (file === 'style' || file.startsWith('style/')) return 'style'
  if (file.startsWith(`${REFERENCE}/`)) return 'reference'
  return 'file'
}

/** The news of a saved file, null when it is none. asked: a page asked for that file, so a Scene may be made of it. */
export function savedNews(file: string, by: By, asked = false): Saved | null {
  if (isHalf(file) || isKept(file) || ownTemp(file)) return null
  const kind = fileKind(file)
  // KapeCut's own is a film it exported, which a Scene may show, or a page on its way to the trash: opened again, that would flash its error.
  const used = asked && !file.startsWith('.kapecut/') && kind !== 'audio' && (by !== 'kapecut' || kind === 'video')
  return { file, by, what: whatIs(file), drawn: used || file === 'project.json' || file === 'edits.json', hidden: isHidden(file) }
}
