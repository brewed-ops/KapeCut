// Who speaks a film (ADR 0030), as main and the page both know it.

/** none: the film has no voice. me: a recording of the user's own, among their files. */
export type Voice = { by: 'none' } | { by: 'me' } | { by: 'elevenlabs'; id: string; name: string }
/** A voice of the user's account. own: made from their own voice. says: what kind it is, as the account has it. */
export type Speaker = { id: string; name: string; own: boolean; says: string }
/** The user's account. left: the characters it still has, null when their key may not say. */
export type Account = { kind: 'none' } | { kind: 'ready'; speakers: Speaker[]; left: number | null } | { kind: 'problem'; says: string; /** Another key would help. */ key: boolean }
/** picked: of this Project, or else the last one picked for any. */
export type VoiceNow = { picked: Voice | null; account: Account }

/** Anyone can write the brief and the settings: only what can be used is taken. */
export function readVoice(v: unknown): Voice | undefined {
  const { by, id, name } = (typeof v === 'object' && v !== null ? v : {}) as Record<string, unknown>
  if (by === 'none' || by === 'me') return { by }
  if (by === 'elevenlabs' && typeof id === 'string' && /^\w{1,64}$/.test(id) && typeof name === 'string' && name.trim()) return { by, id, name: name.trim().slice(0, 100) }
}

/** What the button for a film that is there already asks for (src/main/film/run.ts knows it by these words). */
export const SPEAK = 'Speak my film with the voice I picked.'
const PER_SECOND = 11 // characters for each second of a film, pauses too: measured in one English and one Taglish film
const count = (n: number) => n.toLocaleString('en-US')
/** What a film will take of the account, before there is one. */
export const usesSays = (left: number | null) => `A film of 20 seconds uses about ${count(PER_SECOND * 20)} characters.${left === null ? '' : ` You have ${count(left)} left.`} KapeCut says the exact number before it uses them. ElevenLabs gets the words that are spoken, and none of your pictures or videos.`
/** The same once the lines are written. Short: it has one line under the Stage. */
export const takesSays = (chars: number, left: number | null) => `It takes ${count(chars)} ${left === null ? '' : `of your ${count(left)} `}characters.`
export const pickedSays = (v: Voice | null) => (v?.by === 'elevenlabs' ? `Voice: ${v.name}` : v?.by === 'me' ? 'Voice: my recording' : 'No voice.')
