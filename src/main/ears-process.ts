import { utilityProcess, type UtilityProcess } from 'electron'
import { cpus } from 'node:os'
import { join } from 'node:path'
import type { Hear } from './captions'
import type { EarsFiles } from './speech/ears'
import type { FromEars, ToEars } from './speech/hear'
import type { Piece } from './speech/words'

/** The ears (speech/hear.ts) in a process of their own, there from the first sound until over(). */
export function earsProcess(files: () => EarsFiles) {
  let child: UtilityProcess | undefined
  const over = () => (child?.kill(), (child = undefined))
  const ask = <T>(what: Pick<ToEars, 'only' | 'sound'>, stop: AbortSignal, progress: (done: number) => void, answer: (news: FromEars) => T | undefined) =>
    new Promise<T>((done, fail) => {
      stop.throwIfAborted()
      const mine = (child ??= utilityProcess.fork(join(__dirname, 'hear.js'), [], { serviceName: 'KapeCut captions', stdio: 'inherit' }))
      const end = (then: () => void) => {
        mine.off('message', on)
        mine.off('exit', gone)
        stop.removeEventListener('abort', stopped)
        then()
      }
      const on = (news: FromEars) => {
        if ('done' in news) progress(news.done)
        else end(() => ('failed' in news ? fail(new Error(news.failed)) : done(answer(news)!)))
      }
      const gone = (code: number) => {
        if (child === mine) child = undefined
        end(() => fail(new Error(`it ended by itself (${code})`)))
      }
      const stopped = () => (end(() => fail(stop.reason)), over())
      mine.on('message', on)
      mine.on('exit', gone)
      stop.addEventListener('abort', stopped, { once: true })
      // Half of the processor at most, and of a large one four: more is hardly faster. The graphics only where they are known to be right: Apple's own.
      const all: ToEars = { ...what, files: files(), gpu: process.platform === 'darwin' && process.arch === 'arm64', threads: Math.max(2, Math.min(4, Math.floor(cpus().length / 2))) }
      mine.postMessage(all)
    })
  const hear: Hear = (sound, stop, progress) => ask({ sound }, stop, progress, (news) => ('words' in news ? news.words : undefined))
  /** Only where somebody speaks. Not from the same one that hears: a process does the one or the other. */
  const find = (sound: Uint8Array, stop: AbortSignal): Promise<Piece[]> => ask({ only: 'speech', sound }, stop, () => {}, (news) => ('speech' in news ? news.speech : undefined))
  return { hear, find, over }
}
