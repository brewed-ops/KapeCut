import type { Heard } from '../../renderer/captions/captions'
import type { Speaker } from '../../renderer/voice/voice'
import { fieldsOf } from '../film/files'
import type { Fetch } from '../key/chat'
import { wordsOf } from './lines'

// ElevenLabs by the user's own key (ADR 0030). Read on 2026-12-31 at elevenlabs.io/docs: text-to-speech/convert-with-timestamps, voices/search, user/subscription.

const API = 'https://api.elevenlabs.io'
export const MODEL = 'eleven_v4' // the one that speaks Tagalog as well as English
/** The user's own pages there. */
export const PAGES = { clone: 'https://elevenlabs.io/app/voice-lab', keys: 'https://elevenlabs.io/app/settings/api-keys' }
const PAUSES = [2, 5, 10] // s between tries while it is busy
const SILENCE = 90_000 // ms
const MOST_PREVIEW = 10 * 2 ** 20

/** Why there is no voice, in words for the user. key: another one would help. */
export class NoVoice extends Error {
  constructor(message: string, readonly key = false) {
    super(message)
  }
}
const WHY = {
  key: 'ElevenLabs does not take your key. Press Voice in the Sound menu and put in another one.',
  may: 'Your ElevenLabs key may not do this. On their page, let it read voices and the account, and use text to speech. Then put it in again.',
  used: 'Your ElevenLabs account has no characters left for this. Go on when it has, or pick another voice.',
  voice: 'That voice is not in your ElevenLabs account any more. Press Voice in the Sound menu and pick another one.',
  busy: 'ElevenLabs is busy right now. Try again in a few minutes.',
  offline: 'KapeCut could not reach ElevenLabs. Check your connection, then try again.',
  unknown: 'ElevenLabs could not make the voice.',
}

export type Said = { sound: Buffer; words: Heard }
/** key: asked for each time, so a new one counts at once. address: another place, for the tests. */
export function elevenLabs(o: { key: () => Promise<string | null>; fetch: Fetch; address?: string; pause?: (ms: number) => Promise<unknown> }) {
  const pause = o.pause ?? ((ms) => new Promise((r) => setTimeout(r, ms)))
  const ask = async (path: string, stop?: AbortSignal, body?: object, key?: string) => {
    key ??= (await o.key()) ?? undefined
    if (!key) throw new NoVoice(WHY.key, true)
    for (let i = 0; ; i++) {
      const signal = AbortSignal.any([AbortSignal.timeout(SILENCE), ...(stop ? [stop] : [])])
      const res = await o
        .fetch((o.address ?? API) + path, { signal, headers: { 'xi-api-key': key, ...(body && { 'content-type': 'application/json' }) }, ...(body && { method: 'POST', body: JSON.stringify(body) }) })
        .catch(() => (stop?.throwIfAborted(), Promise.reject(new NoVoice(WHY.offline))))
      if (res.ok) return fieldsOf(await res.json().catch(() => Promise.reject(new NoVoice(WHY.offline))))
      const { detail } = fieldsOf(await res.json().catch(() => null))
      const what = `${fieldsOf(detail).status ?? ''} ${fieldsOf(detail).code ?? ''}`
      if ((res.status === 429 || res.status === 503) && i < PAUSES.length) {
        await pause(PAUSES[i] * 1000)
        stop?.throwIfAborted()
        continue
      }
      console.error(`[kapecut] ElevenLabs said no: ${res.status} ${what.trim()}`) // never its words: they may hold some of the key
      if (/quota|credit|payment/.test(what) || res.status === 402) throw new NoVoice(WHY.used)
      if (/permission/.test(what)) throw new NoVoice(WHY.may, true)
      if (res.status === 401) throw new NoVoice(WHY.key, true)
      if (/voice/.test(what) || res.status === 404) throw new NoVoice(WHY.voice)
      throw new NoVoice(res.status === 429 || res.status >= 500 ? WHY.busy : WHY.unknown)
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
          all.push({ id, name: name.trim().slice(0, 100), own, says: [accent, gender, descriptive].filter((s) => typeof s === 'string' && s).map((s) => String(s).replace(/[_-]+/g, ' ')).join(', ') })
        }
        if (has_more !== true || typeof next_page_token !== 'string' || all.length >= 500) break
        next = next_page_token
      }
      return all.sort((a, b) => Number(b.own) - Number(a.own))
    },
    /** The characters the account still has, null when the key may not say. */
    async left(): Promise<number | null> {
      const { character_count, character_limit } = await ask('/v1/user/subscription').catch((e) => (e instanceof NoVoice && e.message === WHY.may ? {} : Promise.reject(e))) as Record<string, unknown>
      return typeof character_count === 'number' && typeof character_limit === 'number' ? Math.max(0, character_limit - character_count) : null
    },
    /** The sample the account has of a voice: hearing it takes no characters. */
    async sample(id: string): Promise<Uint8Array> {
      const url = samples.get(id)
      if (!url || !(o.address || url.startsWith('https://'))) throw new NoVoice('There is nothing to hear of this voice yet.')
      const res = await o.fetch(url, { signal: AbortSignal.timeout(SILENCE) }).catch(() => Promise.reject(new NoVoice(WHY.offline))) // without the key: it is a page anyone can open
      const data = res.ok ? new Uint8Array(await res.arrayBuffer()) : null
      if (!data?.length || data.length > MOST_PREVIEW) throw new NoVoice('There is nothing to hear of this voice right now.')
      return data
    },
    /** Says one line. before, after: the lines around it, so it sounds like one talk. They cost nothing. */
    async say(id: string, { text, before, after }: { text: string; before?: string; after?: string }, stop: AbortSignal): Promise<Said> {
      const { audio_base64, alignment } = await ask(`/v1/text-to-speech/${encodeURIComponent(id)}/with-timestamps?output_format=mp3_44100_128`, stop, { text, model_id: MODEL, ...(before && { previous_text: before }), ...(after && { next_text: after }) })
      const { characters: c, character_start_times_seconds: from, character_end_times_seconds: to } = fieldsOf(alignment)
      const fine = typeof audio_base64 === 'string' && audio_base64 && [c, from, to].every(Array.isArray) && (c as string[]).length === (from as number[]).length && (c as string[]).length === (to as number[]).length
      if (!fine) throw new NoVoice(WHY.unknown)
      return { sound: Buffer.from(audio_base64, 'base64'), words: wordsOf(c as string[], from as number[], to as number[]) }
    },
  }
}
export type ElevenLabs = ReturnType<typeof elevenLabs>
