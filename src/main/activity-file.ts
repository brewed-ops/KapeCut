import { open, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { ACTIVITY, splitLines, type Activity } from '../renderer/crew/activity'
import { staysUnder } from './file-under'

const MAX_READ = 256 * 1024 // about 2,000 steps, ten times what the Crew log keeps

/**
 * The whole lines added to the Project's activity log since byte `from`, where the last read ended (ADR 0010); null, the
 * first read, takes those already there. A shorter file starts over, a missing one is empty. Of more than MAX_READ only the
 * end is read, whatever its size. Never a link out of the Project, nor what is no plain file: opening a pipe would wait for ever.
 */
export async function readActivity(dir: string, from: unknown): Promise<Activity> {
  if (from !== null && !(Number.isSafeInteger(from) && (from as number) >= 0)) throw new Error('Not a place in the activity log')
  const file = join(dir, ACTIVITY)
  for (let i = 0; ; i++) {
    try {
      const found = await stat(file).catch((e) => (e.code === 'ENOENT' || e.code === 'ENOTDIR' ? null : Promise.reject(e)))
      if (!found?.isFile() || !staysUnder(dir, file)) return { lines: [], next: 0 }
      const last = from === null || (from as number) > found.size ? 0 : (from as number)
      const start = Math.max(last, found.size - MAX_READ)
      const bytes = Buffer.alloc(found.size - start)
      const handle = await open(file)
      const { bytesRead } = await handle.read(bytes, 0, bytes.length, start).finally(() => handle.close())
      let added = bytes.subarray(0, bytesRead)
      const skip = start > last ? added.indexOf(10) + 1 : 0 // cut in the middle of a line, most likely
      added = added.subarray(skip)
      const { lines, used } = splitLines(added)
      return { lines, next: start + skip + used }
    } catch (e) {
      // On Windows a file another program has open can refuse a read for a moment (owned-writes.ts)
      if (i >= 20 || !['EPERM', 'EBUSY', 'EACCES'].includes((e as NodeJS.ErrnoException).code ?? '')) throw e
      await sleep(50)
    }
  }
}
