import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { programs } from './programs'

// Whisper's own programs, as KapeCut runs them on Windows (#120). Here two scripts stand in for them, which a Mac and Linux can run by name.

let dir: string
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'kc programs é '))))
afterEach(() => rmSync(dir, { recursive: true, force: true }))

/** says: what it prints. It keeps how it was called and what it was given. */
const program = (name: string, says: string, code = 0) => {
  writeFileSync(join(dir, name), `#!${process.execPath}\nconst fs = require('fs')\nconst sound = fs.readFileSync(0)\nfs.writeFileSync(${JSON.stringify(join(dir, 'asked.json'))}, JSON.stringify({ args: process.argv.slice(2), cwd: process.cwd(), riff: sound.toString('latin1', 0, 4), rate: sound.readUInt32LE(24), samples: [...new Int16Array(sound.buffer.slice(sound.byteOffset + 44, sound.byteOffset + sound.length))] }))\nprocess.stdout.write(${JSON.stringify(says)})\nprocess.exitCode = ${code}`)
  chmodSync(join(dir, name), 0o755)
}
const asked = () => JSON.parse(readFileSync(join(dir, 'asked.json'), 'utf8'))
const ours = () => programs({ engine: join(dir, 'whisper-cli.exe'), model: join(dir, 'model.bin'), voice: join(dir, 'voice.bin') }, 3)
const sound = new Int16Array([1, -2, 300])

it.skipIf(process.platform === 'win32')('says where somebody speaks', async () => {
  program('whisper-vad-speech-segments.exe', '\nDetected 2 speech segments:\nSpeech segment 0: start = 29.00, end = 221.50\nSpeech segment 1: start = 330.00, end = 377.00\n\n')
  expect(await ours().speech(sound)).toEqual([{ t0: 29, t1: 221.5 }, { t0: 330, t1: 377 }])
  expect(asked().args.join(' ')).not.toContain('-vt')
  await ours().speech(sound, 0.3)
  expect(asked().args.join(' ')).toContain('-vt 0.3')
  expect(asked()).toMatchObject({ riff: 'RIFF', rate: 16_000, samples: [1, -2, 300] })
})

it.skipIf(process.platform === 'win32')('gives the tokens that are words, with their times in milliseconds', async () => {
  const token = (text: string, t_dtw: number, p = 1) => ({ text, id: 1, p, t_dtw })
  program('whisper-cli.exe', JSON.stringify({ result: { language: 'tl' }, transcription: [{ text: ' Magandang umaga', tokens: [token('[_BEG_]', -1), token(' Mag', 42), token('andang', 80), token(' umaga', 131, Math.exp(-2)), token('[_TT_90]', -1)] }] }))
  const [heard] = await ours().said(sound)
  expect(heard.tokens).toEqual([{ text: ' Mag', tDtw: 420 }, { text: 'andang', tDtw: 800 }, { text: ' umaga', tDtw: 1310 }])
  expect(heard.avgLogprob).toBeCloseTo(-2 / 3)
  // Names only: a folder with an é in it would not reach the program whole.
  expect(asked().args.join(' ')).toMatch(/-m model\.bin .*-f - .*-l auto/)
  expect(asked().args.join(' ')).not.toContain('é')
})

it.skipIf(process.platform === 'win32')('tells when a program fails or gives nothing that can be read', async () => {
  program('whisper-cli.exe', '', 3)
  await expect(ours().said(sound)).rejects.toThrow('whisper-cli.exe ended with 3')
  program('whisper-cli.exe', 'usage: nothing')
  await expect(ours().said(sound)).rejects.toThrow()
  program('whisper-vad-speech-segments.exe', 'usage: nothing')
  await expect(ours().speech(sound)).rejects.toThrow('gave no answer')
})
