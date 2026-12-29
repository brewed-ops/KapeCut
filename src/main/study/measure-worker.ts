import { parentPort, workerData } from 'node:worker_threads'
import { measure, TooLong, type Measured, type Progress, type Source } from './measure.ts'

// The thread that measures, so the app's own stays free: all of the video's pixels stay in here. study.ts starts it.

export type Job = { source: Source; most: number }
export type News = { progress: Progress } | { done: Measured } | { failed: 'long' | 'broken'; text: string }

const port = parentPort!
const { source, most } = workerData as Job
const stop = new AbortController()
port.once('message', () => stop.abort())
const say = (news: News) => port.postMessage(news)

void measure(source, { stop: stop.signal, most, progress: (progress) => say({ progress }) }).then(
  (done) => say({ done }),
  (e) => say({ failed: e instanceof TooLong ? 'long' : 'broken', text: e instanceof Error ? e.message : String(e) }),
).finally(() => port.close())
