import { relative, sep } from 'node:path'
import type { Picks, Shown, Still } from '../../renderer/agent/picks'
import { readAssets, readFootage } from '../footage'
import { lookedAt, picturesOf } from './clip-looks'

// The picks wait for the user (#152, ADR 0045): they may take some out, move or hear them, or ask for others. Somebody who does nothing gets the film all the same.

type Answer = { picks: Picks; ask?: string }

/** A small picture of each pick, by its clip and second. What KapeCut looked at already has them, so nothing is read from a clip. */
async function stillsOf(project: string, { chapters }: Picks) {
  const [clips, files] = [await readFootage(project), await readAssets(project)]
  const stills: Record<string, Still> = {}
  for (const { file, from, to } of chapters.flatMap((c) => c.picks)) {
    const photo = files.find((f) => f.file === file)
    if (photo?.kind === 'image') {
      stills[`${file} ${from}`] = { url: photo.small ?? photo.file, tall: photo.height > photo.width }
      continue
    }
    const clip = clips.find((c) => c.file === file)
    const looked = clip && (await lookedAt(project, clip))
    if (!looked) continue
    const off = (at: number) => Math.abs(at - (from + to) / 2)
    const row = looked.stretches.reduce((best, s, i, all) => (off(s.at) < off(all[best].at) ? i : best), 0)
    stills[`${file} ${from}`] = { url: relative(project, picturesOf(project, file)).split(sep).join('/'), row, rows: looked.stretches.length, tall: clip.height > clip.width }
  }
  const voices = Object.fromEntries(clips.flatMap((c) => (c.voice ? [[c.file, c.voice]] : [])))
  return { stills, voices }
}

/** waits: ms until the film is made by itself when nobody does anything. */
export function choosing(waits: number) {
  let now: { project: string; picks: Picks; until: number | null; timer?: NodeJS.Timeout; done: (a: Answer) => void; kept: boolean } | undefined
  const wait = (ms: number) => {
    if (!now) return
    clearTimeout(now.timer)
    now.until = Date.now() + ms
    now.timer = setTimeout(() => now?.done({ picks: now.picks }), ms)
  }
  return {
    /** Resolves to what the user wants, or to the picks as they are once nobody did anything for a while. */
    choose: (project: string) => (picks: Picks, stop: AbortSignal) =>
      new Promise<Answer>((resolve, reject) => {
        const end = () => (clearTimeout(now?.timer), (now = undefined), stop.removeEventListener('abort', stopped))
        const stopped = () => (end(), reject(stop.reason))
        if (stop.aborted) return reject(stop.reason)
        stop.addEventListener('abort', stopped, { once: true })
        now = { project, picks, until: null, kept: false, done: (a) => (end(), resolve(a)) }
        wait(waits)
      }),
    /** For the page, also one that loaded again. */
    shown: async (project: string | null): Promise<Shown | null> => {
      const its = now
      if (!its || its.project !== project) return null
      const stills = await stillsOf(its.project, its.picks)
      return { picks: its.picks, wait: its.until && Math.max(0, its.until - Date.now()), ...stills }
    },
    /** Somebody is there: it waits anew. Once they changed something it waits for their word. Resolves to the ms it still waits, null for that. */
    touch: (picks?: Picks): number | null => {
      if (!now) return null
      if (picks) {
        clearTimeout(now.timer)
        Object.assign(now, { picks, until: null, kept: true })
      } else if (!now.kept) wait(waits)
      return now.until && now.until - Date.now()
    },
    go: (picks: Picks, ask?: string) => now?.done({ picks, ...(ask && { ask }) }),
  }
}
