import { utilityProcess, type UtilityProcess } from 'electron'
import { cpus } from 'node:os'
import { join } from 'node:path'
import type { Hear } from './captions'
import type { EarsFiles } from './speech/ears'
import type { FromEars, ToEars } from './speech/hear'

/** The ears (speech/hear.ts) in a process of their own, there from the first sound until over(). */
export function earsProcess(files: () => EarsFiles) {
  let child: UtilityProcess | undefined
  const over = () => (child?.kill(), (child = undefined))
  const hear: Hear = (sound, stop, progress) =>
    new Promise((done, fail) => {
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
        else end(() => ('words' in news ? done(news.words) : fail(new Error(news.failed))))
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
      const ask: ToEars = { files: files(), gpu: process.platform === 'darwin' && process.arch === 'arm64', threads: Math.max(2, Math.min(4, Math.floor(cpus().length / 2))), sound }
      mine.postMessage(ask)
    })
  return { hear, over }
}
