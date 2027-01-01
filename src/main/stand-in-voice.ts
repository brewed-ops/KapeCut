import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

/** A stand-in for ElevenLabs on this computer (ADR 0030), for the tests and shots: it says a tone, a tenth of a second for each letter. */
export async function standInVoice(key = 'stand-in-voice-key') {
  const said: { voice: string; text: string }[] = []
  let used = 0
  const dir = mkdtempSync(join(tmpdir(), 'kapecut-voice-service-'))
  const tone = (seconds: number, volume: number) => {
    const file = join(dir, 'tone.mp3')
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', `sine=f=300:d=${seconds}`, '-af', `volume=${volume}dB`, file])
    return readFileSync(file)
  }
  const server = createServer(async (req, res) => {
    const answer = (status: number, body: object) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
    let text = ''
    for await (const chunk of req) text += chunk
    const { pathname } = new URL(req.url!, 'http://x')
    if (pathname === '/sample.mp3') return void res.end(tone(3, -90)) // a test is never heard
    if (req.headers['xi-api-key'] === 'not-allowed') return void answer(401, { detail: { status: 'missing_permissions' } })
    if (req.headers['xi-api-key'] !== key) return void answer(401, { detail: { status: 'invalid_api_key' } })
    if (pathname === '/v2/voices') {
      const voice = (voice_id: string, name: string, category: string, labels: object) => ({ voice_id, name, category, is_owner: category === 'professional', labels, preview_url: `${at}/sample.mp3` })
      return void answer(200, { has_more: false, voices: [voice('sarah1', 'Sarah - Calm, Clear', 'premade', { accent: 'american', gender: 'female' }), voice('george1', 'George - Warm Storyteller', 'premade', { accent: 'british', gender: 'male' }), voice('lily1', 'Lily - Bright, Friendly', 'premade', { accent: 'filipino', gender: 'female' }), voice('mine1', 'My voice', 'professional', { accent: 'en-filipino' })] })
    }
    if (pathname === '/v1/user/subscription') return void answer(200, { character_count: used, character_limit: 30_000 })
    const voice = /^\/v1\/text-to-speech\/(\w+)\/with-timestamps$/.exec(pathname)?.[1]
    if (!voice) return void answer(404, {})
    const line: string = JSON.parse(text).text
    said.push({ voice, text: line })
    used += line.length
    const letters = [...line]
    answer(200, { audio_base64: tone(letters.length / 10, -20).toString('base64'), alignment: { characters: letters, character_start_times_seconds: letters.map((_, i) => i / 10), character_end_times_seconds: letters.map((_, i) => (i + 1) / 10) } })
  })
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  const at = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  return { address: at, key, said, close: () => (server.closeAllConnections(), new Promise<void>((done) => server.close(() => (rmSync(dir, { recursive: true, force: true }), done())))) }
}
