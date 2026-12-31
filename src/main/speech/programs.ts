import { spawn } from 'node:child_process'
import { basename, dirname, join } from 'node:path'
import type { EarsFiles, Listener } from './ears.ts'

// Whisper as its makers' own two programs (#120, ADR 0023), for Windows: the engine the Mac loads is some twelve times slower there. The sound
// goes in and the words come out through pipes, so neither is ever a file.

/** 16 kHz, one channel, 16 bits. */
function wav(sound: Int16Array) {
  const head = Buffer.alloc(44)
  head.write('RIFF', 0), head.writeUInt32LE(36 + sound.byteLength, 4), head.write('WAVEfmt ', 8)
  head.writeUInt32LE(16, 16), head.writeUInt16LE(1, 20), head.writeUInt16LE(1, 22), head.writeUInt32LE(16_000, 24), head.writeUInt32LE(32_000, 28)
  head.writeUInt16LE(2, 32), head.writeUInt16LE(16, 34), head.write('data', 36), head.writeUInt32LE(sound.byteLength, 40)
  return Buffer.concat([head, Buffer.from(sound.buffer, sound.byteOffset, sound.byteLength)])
}

/** What it prints. It runs in its own folder and is given names only: a path with other letters than English ones would not reach it whole. */
const run = (program: string, args: string[], sound: Int16Array) =>
  new Promise<string>((done, fail) => {
    const child = spawn(program, args, { cwd: dirname(program), windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] })
    const out: Buffer[] = []
    let said = ''
    child.stdout.on('data', (d: Buffer) => out.push(d))
    child.stderr.on('data', (d: Buffer) => (said = (said + d).slice(-500)))
    child.stdin.on('error', () => {}) // it ended before it had all: its code says why
    child.on('error', fail)
    child.on('close', (code, signal) => (code === 0 ? done(Buffer.concat(out).toString('utf8')) : fail(new Error(`${basename(program)} ended with ${code ?? signal}: ${said.trim()}`))))
    child.stdin.end(wav(sound))
  })

type Told = { transcription: { tokens: { text: string; p: number; t_dtw: number }[] }[] }

export function programs(files: EarsFiles, threads: number): Listener {
  const [model, voice] = [basename(files.model), basename(files.voice)]
  return {
    async speech(sound, sure) {
      const told = await run(join(dirname(files.engine), 'whisper-vad-speech-segments.exe'), ['-f', '-', '-vm', voice, '-t', `${threads}`, '-vsd', '100', '-vmsd', '27', '-vp', '30', ...(sure === undefined ? [] : ['-vt', `${sure}`]), '-np'], sound)
      if (!/Detected \d+ speech segments/.test(told)) throw new Error('What finds speech gave no answer')
      return [...told.matchAll(/start = ([\d.]+), end = ([\d.]+)/g)].map(([, t0, t1]) => ({ t0: Number(t0), t1: Number(t1) }))
    },
    async said(sound) {
      // The times of the tokens need -nfa. -bs 1: as the engine on the Mac chooses its words.
      const told = await run(files.engine, ['-m', model, '-f', '-', '-of', '-', '-ojf', '-np', '-l', 'auto', '-dtw', 'large.v3.turbo', '-nfa', '-ng', '-sns', '-bs', '1', '-t', `${threads}`], sound)
      const { transcription } = JSON.parse(told.slice(told.indexOf('{'))) as Told
      return transcription.map((s) => {
        const tokens = s.tokens.filter((t) => t.t_dtw >= 0 && !t.text.startsWith('[_'))
        return { avgLogprob: tokens.reduce((sum, t) => sum + Math.log(Math.max(t.p, 1e-9)), 0) / Math.max(1, tokens.length), tokens: tokens.map((t) => ({ text: t.text, tDtw: t.t_dtw * 10 })) }
      })
    },
  }
}
