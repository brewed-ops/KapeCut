import type { UtilityProcess } from 'electron'
import { openEars, type EarsFiles } from './ears.ts'
import type { Word } from './words.ts'

// The process that hears (#120): what runs in it may take a gigabyte and all of a processor, and could crash. KapeCut starts it when there is a
// clip to hear and ends it after.

export type ToEars = { files: EarsFiles; gpu: boolean; threads: number; sound: Uint8Array }
export type FromEars = { done: number } | { words: Word[] } | { failed: string }

const port = (process as unknown as { parentPort?: { on(name: 'message', cb: (e: { data: ToEars }) => void): void; postMessage: UtilityProcess['postMessage'] } }).parentPort
let ears: ReturnType<typeof openEars> | undefined
port?.on('message', async ({ data: { files, gpu, threads, sound } }) => {
  const tell = (news: FromEars) => port.postMessage(news)
  try {
    const hear = await (ears ??= openEars(files, { gpu, threads }))
    tell({ words: await hear(new Int16Array(sound.slice().buffer), (done) => tell({ done })) })
  } catch (e) {
    tell({ failed: e instanceof Error ? e.message : String(e) })
  }
})
