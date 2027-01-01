import type { FetchState, Trouble } from '../../main/fetched'

// What KapeCut says about captions while it gets ready and listens (#120). Plain words: no program is named.

/** film: the film itself has captions, not only what the user told a new one. told: what they answered, absent before they were asked. stopped: they stopped the download in this Project just now. size: of the download, in MB. waits: there are clips nobody listened to yet. hearing: how far it is, 0 to 1. silent: all were heard, and nobody speaks. sounds: a sound file is among them. voiceless: the film has captions, and no file of the user's has a voice. refused: it was to have them, and the user had said No. */
export type CaptionsNews = { tools: FetchState; size: number; wanted: boolean; film: boolean; told?: boolean; stopped?: boolean; waits: boolean; hearing: number | null; failed: boolean; silent: boolean; sounds?: boolean; voiceless?: boolean; refused?: boolean }
export const MB = (bytes: number) => Math.round(bytes / 1e6)

const TROUBLE: Record<Trouble, (size: number) => string> = {
  offline: () => 'The download for captions was cut off. Try again, and it goes on from where it was.',
  full: (size) => `This computer is full. Captions need ${size} MB.`,
  blocked: () => 'This computer does not let KapeCut make captions. Ask the person who looks after it.',
  failed: () => 'What captions need did not come through. Try again.',
}

export type Line = { text: string; button?: string; does?: 'begin' | 'stop' | 'seen'; done?: number }
/** The line under the header, null when there is nothing to say. */
export function lineSays({ tools, size, wanted, film, stopped, waits, hearing, failed, silent, sounds, voiceless, refused }: CaptionsNews): Line | null {
  const files = sounds ? 'files' : 'clips'
  if (!wanted && !(stopped && tools.kind === 'stopped')) return refused ? { text: 'Your film has no captions, as you said No to them. You can still ask for them.', button: 'OK', does: 'seen' } : null
  if (hearing !== null) return { text: `Listening to your ${files} for the captions. You can go on meanwhile.`, done: hearing }
  if (silent) return { text: `Nobody speaks in your ${files}, so there are no captions.`, button: 'OK', does: 'seen' }
  if (failed) return { text: `KapeCut could not listen to a ${sounds ? 'file' : 'clip'}, so its captions are missing.`, button: 'Try again', does: 'begin' }
  if (tools.kind === 'getting') return { text: `Getting ${size} MB for captions, only once. Stop it, and your film is made without them.`, button: 'Stop download', does: 'stop', done: tools.done }
  if (voiceless) return { text: 'No captions: there is no voice in your files. Is one your voice? Say so in the Library.', button: 'OK', does: 'seen' }
  if (!waits) return null
  if (tools.kind === 'problem') return { text: TROUBLE[tools.why](size), button: 'Try again', does: 'begin' }
  if (tools.kind === 'missing' && !film) return null // the Yes on the first screens said it (yesSays)
  if (tools.kind === 'stopped') return { text: `No captions for now. They need ${size} MB, only once. You can add them later too.`, button: 'Get it', does: 'begin' }
  if (tools.kind === 'missing') return { text: `Captions need a download of ${size} MB, only this once.`, button: 'Get it', does: 'begin' }
  return null
}

/** The Yes of the question on the first screens. */
export const yesSays = ({ tools, size }: CaptionsNews) => (tools.kind === 'ready' ? 'Yes' : `Yes, get them (${size} MB, once)`)
