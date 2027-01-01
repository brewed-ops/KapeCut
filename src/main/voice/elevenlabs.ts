import type { Heard } from '../../renderer/captions/captions'
import type { Speaker } from '../../renderer/voice/voice'
import { fieldsOf } from '../film/files'
import type { Fetch } from '../key/chat'
import { wordsOf } from './lines'

// ElevenLabs by the user's own key (ADR 0030). Read on 2026-12-31 at elevenlabs.io/docs: text-to-speech/convert-with-timestamps, voices/search, user/subscription, overview/models.

const API = 'https://api.elevenlabs.io'
export const MODEL = 'eleven_v4' // the one that speaks Tagalog as well as English
export const MOST = 10_000 // characters it takes in one question
/** Where the user makes a voice. */
export const PAGES = { clone: 'https://elevenlabs.io/app/voice-lab' }
const PAUSES = [2, 5, 10] // s between tries while it is busy
const SILENCE = 90_000 // ms
const LONGER = 100 // ms more for each character that is said: it answers once all of it is made
const MOST_PREVIEW = 10 * 2 ** 20

const WHY = {
  key: 'ElevenLabs does not take your key. Press Voice in the Sound menu and put in another one.',
  may: 'Your ElevenLabs key is right, but it is not allowed everything KapeCut needs: text to speech, reading your voices, and reading your account (user). On their page, allow it all three or make a new one. Then press Voice in the Sound menu and put it in again.',
  used: 'Your ElevenLabs account has no characters left for this. Go on when it has, or pick another voice.',
  voice: 'That voice is not in your ElevenLabs account any more. Press Voice in the Sound menu and pick another one.',
  busy: 'ElevenLabs is busy right now. Try again in a few minutes.',
  offline: 'KapeCut could not reach ElevenLabs. Check your connection, then try again.',
  late: 'ElevenLabs did not answer in time. It may have taken the characters of that line already, and saying it again takes them once more. KapeCut does not do that by itself: go on when you want it said again.',
  unknown: 'ElevenLabs could not make the voice.',
}
/** Why there is no voice, in words for the user. */
export class NoVoice extends Error {
  readonly why?: keyof typeof WHY
  constructor(why: keyof typeof WHY | { says: string }) {
    super(typeof why === 'string' ? WHY[why] : why.says)
    if (typeof why === 'string') this.why = why
  }
  /** Another key would help. */
  get key() {
    return this.why === 'key' || this.why === 'may'
  }
}

export type Said = { sound: Buffer; words: Heard }
/** key: asked for each time, so a new one counts at once. address: another place, silence: ms, for the tests. */
export function elevenLabs(o: { key: () => Promise<string | null>; fetch: Fetch; address?: string; silence?: number; pause?: (ms: number) => Promise<unknown> }) {
  const pause = o.pause ?? ((ms) => new Promise((r) => setTimeout(r, ms)))
  /** body: of a line to be said. It is paid for even when its answer does not come, so it is never asked again without a word. */
  const ask = async (path: string, stop?: AbortSignal, body?: { text: string; [more: string]: unknown }, key?: string) => {
    key ??= (await o.key()) ?? undefined
    if (!key) throw new NoVoice('key')
    for (let i = 0; ; i++) {
      const signal = AbortSignal.any([AbortSignal.timeout((o.silence ?? SILENCE) + (body?.text.length ?? 0) * LONGER), ...(stop ? [stop] : [])])
      const res = await o
        .fetch((o.address ?? API) + path, { signal, headers: { 'xi-api-key': key, ...(body && { 'content-type': 'application/json' }) }, ...(body && { method: 'POST', body: JSON.stringify(body) }) })
        .catch(() => (stop?.throwIfAborted(), Promise.reject(new NoVoice(body && signal.aborted ? 'late' : 'offline'))))
      if (res.ok) return fieldsOf(await res.json().catch(() => (stop?.throwIfAborted(), Promise.reject(new NoVoice(body ? 'late' : 'offline')))))
      const { detail } = fieldsOf(await res.json().catch(() => null))
      const what = `${fieldsOf(detail).status ?? ''} ${fieldsOf(detail).code ?? ''}`
      if ((res.status === 429 || res.status === 503) && i < PAUSES.length) {
        await pause(PAUSES[i] * 1000)
        stop?.throwIfAborted()
        continue
      }
      console.error(`[kapecut] ElevenLabs said no: ${res.status} ${what.trim()}`) // never its words: they may hold some of the key
      if (/quota|credit|payment/.test(what) || res.status === 402) throw new NoVoice('used')
      if (/permission/.test(what)) throw new NoVoice('may')
      if (res.status === 401) throw new NoVoice('key')
      if (/voice/.test(what) || res.status === 404) throw new NoVoice('voice')
      throw new NoVoice(res.status === 429 || res.status >= 500 ? 'busy' : 'unknown')
    }
  }
  const samples = new Map<string, string>() // where the sample of a voice is, as the account said

  return {
    /** The voices of the account, the user's own first. key: one that is not kept yet. */
    async speakers(key?: string): Promise<Speaker[]> {
      const all: Speaker[] = []
      for (let next = ''; ; ) {
        const { voices, has_more, next_page_token } = await ask(`/v2/voices?page_size=100${next && `&next_page_token=${encodeURIComponent(next)}`}`, undefined, undefined, key)
        for (const v of Array.isArray(voices) ? voices : []) {
          const { voice_id: id, name, category, is_owner, labels, preview_url } = fieldsOf(v)
          if (typeof id !== 'string' || !/^\w{1,64}$/.test(id) || typeof name !== 'string') continue
          const { accent, gender, descriptive } = fieldsOf(labels)
          if (typeof preview_url === 'string') samples.set(id, preview_url)
          const own = category === 'cloned' || (category !== 'premade' && is_owner === true)
          all.push({ id, name: name.trim().slice(0, 100), own, says: [accent, gender, descriptive].filter((s) => typeof s === 'string' && s).map((s) => String(s).replace(/^en-/, '').replace(/[_-]+/g, ' ')).join(', ').replace(/^./, (c) => c.toUpperCase()) })
        }
        if (has_more !== true || typeof next_page_token !== 'string' || all.length >= 500) break
        next = next_page_token
      }
      return all.sort((a, b) => Number(b.own) - Number(a.own))
    },
    /** The characters the account still has, null when the key may not say. */
    async left(): Promise<number | null> {
      const { character_count, character_limit } = await ask('/v1/user/subscription').catch((e) => (e instanceof NoVoice && e.why === 'may' ? {} : Promise.reject(e))) as Record<string, unknown>
      return typeof character_count === 'number' && typeof character_limit === 'number' ? Math.max(0, character_limit - character_count) : null
    },
    /** The sample the account has of a voice: hearing it takes no characters. */
    async sample(id: string): Promise<Uint8Array> {
      const url = samples.get(id)
      if (!url || !(o.address || url.startsWith('https://'))) throw new NoVoice({ says: 'There is nothing to hear of this voice yet.' })
      const res = await o.fetch(url, { signal: AbortSignal.timeout(SILENCE) }).catch(() => Promise.reject(new NoVoice('offline'))) // without the key: it is a page anyone can open
      const data = res.ok ? new Uint8Array(await res.arrayBuffer()) : null
      if (!data?.length || data.length > MOST_PREVIEW) throw new NoVoice({ says: 'There is nothing to hear of this voice right now.' })
      return data
    },
    /** Says one line. before, after: the lines around it, so it sounds like one talk. They cost nothing. */
    async say(id: string, { text, before, after }: { text: string; before?: string; after?: string }, stop: AbortSignal): Promise<Said> {
      const { audio_base64, alignment } = await ask(`/v1/text-to-speech/${encodeURIComponent(id)}/with-timestamps?output_format=mp3_44100_128`, stop, { text, model_id: MODEL, ...(before && { previous_text: before }), ...(after && { next_text: after }) })
      const { characters: c, character_start_times_seconds: from, character_end_times_seconds: to } = fieldsOf(alignment)
      const fine = typeof audio_base64 === 'string' && audio_base64 && [c, from, to].every(Array.isArray) && (c as string[]).length === (from as number[]).length && (c as string[]).length === (to as number[]).length
      if (!fine) throw new NoVoice('unknown')
      return { sound: Buffer.from(audio_base64, 'base64'), words: wordsOf(c as string[], from as number[], to as number[]) }
    },
  }
}
export type ElevenLabs = ReturnType<typeof elevenLabs>
