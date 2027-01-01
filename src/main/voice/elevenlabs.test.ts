import { expect, test, vi } from 'vitest'
import { elevenLabs, NoVoice } from './elevenlabs'

const answer = (status: number, body: object) => new Response(JSON.stringify(body), { status })
const at = (answers: ((url: string, init: RequestInit) => Response)[], key: string | null = 'sk_secret') => {
  const asked: { url: string; init: RequestInit }[] = []
  const it = elevenLabs({ key: async () => key, pause: async () => {}, fetch: async (url, init) => (asked.push({ url, init }), answers[Math.min(asked.length, answers.length) - 1](url, init)) })
  return { it, asked }
}
const stop = new AbortController().signal

test('the user’s own voices come first, and an odd entry is left out', async () => {
  const { it } = at([() => answer(200, { voices: [{ voice_id: 'a1', name: 'Sarah', category: 'premade', is_owner: true, labels: { accent: 'american', gender: 'female' } }, { voice_id: '../x', name: 'Bad' }, { voice_id: 'b2', name: ' Me ', category: 'professional', is_owner: true, labels: { accent: 'en-filipino' } }, { voice_id: 'c3', name: 'Other', category: 'professional', is_owner: false }] })])
  expect(await it.speakers()).toEqual([{ id: 'b2', name: 'Me', own: true, says: 'Filipino' }, { id: 'a1', name: 'Sarah', own: false, says: 'American, female' }, { id: 'c3', name: 'Other', own: false, says: '' }])
})
test('a line goes with the ones around it, and comes back as sound with the time of each word', async () => {
  const { it, asked } = at([() => answer(200, { audio_base64: 'QUJD', alignment: { characters: ['H', 'i'], character_start_times_seconds: [0, 0.1], character_end_times_seconds: [0.1, 0.2] } })])
  expect(await it.say('a1', { text: 'Hi', before: 'Before.' }, stop)).toEqual({ sound: Buffer.from('ABC'), words: [['Hi', 0, 0.2]] })
  expect(JSON.parse(String(asked[0].init.body))).toEqual({ text: 'Hi', model_id: 'eleven_v4', previous_text: 'Before.' })
  expect(asked[0].url).not.toContain('sk_secret')
})
test.each([
  [401, { detail: { status: 'invalid_api_key' } }, /does not take your key/, true],
  [401, { detail: { status: 'quota_exceeded' } }, /no characters left/, false],
  [401, { detail: { status: 'missing_permissions' } }, /not allowed .*text to speech, reading your voices, and reading your account/, true],
  [404, { detail: { status: 'voice_not_found' } }, /not in your ElevenLabs account/, false],
  [500, {}, /busy/, false],
])('%i %j is said in plain words, and the key is in none of them', async (status, body, says, key) => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  const e = await at([() => answer(status, { ...body, message: 'sk_secret' })]).it.say('a1', { text: 'Hi' }, stop).catch((e) => e)
  expect(e).toBeInstanceOf(NoVoice)
  expect(e.message).toMatch(says)
  expect(e.key).toBe(key)
  expect(JSON.stringify(log.mock.calls)).not.toContain('sk_secret')
  log.mockRestore()
})
test('busy is tried again, no internet and no key are said, and a Stop is no trouble of the voice', async () => {
  const { it, asked } = at([() => answer(429, {}), () => answer(200, { character_count: 10, character_limit: 50 })])
  expect(await it.left()).toBe(40)
  expect(asked).toHaveLength(2)
  await expect(at([() => { throw new TypeError('fetch failed') }]).it.left()).rejects.toThrow(/could not reach/)
  await expect(at([], null).it.left()).rejects.toMatchObject({ key: true })
  const over = AbortSignal.abort()
  await expect(at([() => { throw new Error('aborted') }]).it.say('a1', { text: 'Hi' }, over)).rejects.not.toBeInstanceOf(NoVoice)
})
test('a line whose answer does not come in time is asked for once, and it is said that it may be paid', async () => {
  let asked = 0
  const slow = (answers: boolean) => elevenLabs({ key: async () => 'k', silence: 20, pause: async () => {}, fetch: async (_url, { signal }) => {
    asked++
    if (answers) return new Response(new ReadableStream({ start: (c) => signal!.addEventListener('abort', () => c.error(new Error('gone'))) })) // it began and went silent
    return new Promise((_, no) => signal!.addEventListener('abort', () => no(signal!.reason)))
  } })
  for (const answers of [false, true]) await expect(slow(answers).say('a1', { text: 'Hi' }, stop)).rejects.toMatchObject({ why: 'late', message: expect.stringContaining('may have taken the characters') })
  expect(asked).toBe(2)
  await expect(slow(false).left()).rejects.toMatchObject({ why: 'offline' }) // that one takes nothing
})
test('a sample is fetched without the key, and only of a voice the account has', async () => {
  const { it, asked } = at([() => answer(200, { voices: [{ voice_id: 'a1', name: 'A', preview_url: 'https://x.test/a.mp3' }, { voice_id: 'b1', name: 'B', preview_url: 'http://x.test/b.mp3' }] }), () => new Response('ABC')])
  await it.speakers()
  expect(await it.sample('a1')).toEqual(new Uint8Array([65, 66, 67]))
  expect(asked[1].init.headers).toBeUndefined()
  await expect(it.sample('b1')).rejects.toThrow(NoVoice)
  await expect(it.sample('zz')).rejects.toThrow(NoVoice)
})
