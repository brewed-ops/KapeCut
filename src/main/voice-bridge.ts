import { shell } from 'electron'
import { readVoice, type Account, type Voice, type VoiceNow } from '../renderer/voice/voice'
import { handle } from './app-sender'
import { changeBrief, readBrief } from './brief'
import { NoVoice, PAGES, type ElevenLabs } from './voice/elevenlabs'

/** The key of the user's account, all this part knows of it. has: asks nobody. ask: has the user type one where no Scene can read it (ADR 0028). */
export type VoiceKey = { has: () => boolean; get: () => Promise<string | null>; ask: () => Promise<boolean> }

/** The page's side of the voice (ADR 0030): it names a voice, never a key, a file or an address. last: the one picked last, in Settings. */
export function handleVoice(o: { project: () => string | null; labs: ElevenLabs; key: VoiceKey; last: () => Voice | undefined; keep: (voice: Voice) => Promise<unknown> }) {
  const account = async (): Promise<Account> => {
    if (!o.key.has()) return { kind: 'none' }
    try {
      const [speakers, left] = await Promise.all([o.labs.speakers(), o.labs.left()])
      return { kind: 'ready', speakers, left }
    } catch (e) {
      if (!(e instanceof NoVoice)) throw e
      return { kind: 'problem', says: e.message, key: e.key }
    }
  }
  handle('voice:look', async (): Promise<VoiceNow> => {
    const project = o.project()
    return { picked: (project && (await readBrief(project))?.voice) || o.last() || null, account: await account() }
  })
  handle('voice:pick', async (_e, given: unknown) => {
    const [voice, project] = [readVoice(given), o.project()]
    if (!voice) throw new Error('KapeCut does not know that voice')
    if (project) await changeBrief(project, { voice })
    await o.keep(voice)
  })
  handle('voice:sample', (_e, id: unknown) => o.labs.sample(String(id)))
  handle('voice:key', () => o.key.ask())
  handle('voice:page', () => void shell.openExternal(PAGES.clone))
}
