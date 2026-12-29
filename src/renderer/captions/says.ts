import type { FetchState, Trouble } from '../../main/fetched'

// What KapeCut says about captions while it gets ready and listens (#120). Plain words: no program is named.

/** film: the film itself has captions, not only what the user told a new one. size: of the download, in MB. waits: there are clips nobody listened to yet. hearing: how far it is, 0 to 1. silent: all were heard, and nobody speaks. */
export type CaptionsNews = { tools: FetchState; size: number; wanted: boolean; film: boolean; waits: boolean; hearing: number | null; failed: boolean; silent: boolean }
export const MB = (bytes: number) => Math.round(bytes / 1e6)

const TROUBLE: Record<Trouble, (size: number) => string> = {
  offline: () => 'KapeCut cannot reach the internet, so there are no captions yet.',
  full: (size) => `This computer is full. Captions need ${size} MB.`,
  blocked: () => 'This computer does not let KapeCut make captions. Ask the person who looks after it.',
  failed: () => 'What captions need did not come through. Try again.',
}

export type Line = { text: string; button?: string; does?: 'begin' | 'stop' | 'seen'; done?: number }
/** The line under the header, null when there is nothing to say. */
export function lineSays({ tools, size, wanted, film, waits, hearing, failed, silent }: CaptionsNews): Line | null {
  if (!wanted) return null
  if (hearing !== null) return { text: 'Listening to your clips for the captions. You can go on meanwhile.', done: hearing }
  if (silent) return { text: 'Nobody speaks in your clips, so there are no captions.', button: 'OK', does: 'seen' }
  if (failed) return { text: 'KapeCut could not listen to a clip, so its captions are missing.', button: 'Try again', does: 'begin' }
  if (tools.kind === 'getting') return { text: `Getting ${size} MB for captions, only once. Stop it, and your film is made without them.`, button: 'Stop download', does: 'stop', done: tools.done }
  if (!waits) return null
  if (tools.kind === 'problem') return { text: TROUBLE[tools.why](size), button: 'Try again', does: 'begin' }
  if (tools.kind === 'missing' && !film) return null // the choice on the first screens says it (choiceSays), and Start fetches it
  if (tools.kind === 'stopped') return { text: `No captions for now. They need ${size} MB, only once. You can add them later too.`, button: 'Get it', does: 'begin' }
  if (tools.kind === 'missing') return { text: `Captions need a download of ${size} MB, only this once.`, button: 'Get it', does: 'begin' }
  return null
}

/** Under the choice on the first screens. clips: with a voice. */
export function choiceSays({ tools, size }: CaptionsNews, { on, clips }: { on: boolean; clips: number }): string {
  if (!on || !clips) return ''
  if (tools.kind === 'stopped') return 'You stopped the download, so your film gets no captions for now.'
  return tools.kind === 'ready' ? 'Your words stay on this computer.' : `KapeCut gets ${size} MB for this, only once. Your words stay on this computer.`
}
