import type { AgentNews } from '../../main/agent-bridge'
import { PLAN } from '../agent/film'
import type { CursorId } from './motion'
import { pageName } from './show'

/**
 * What the user's AI is at right now, from the news of its Run (#118): which cursor works where. Only what was
 * really heard. Pure: live-ui.ts finds the place in the window, and agent/telling.ts has the words.
 */
type Bench =
  /** A Scene's Strip. */
  | { on: 'scene'; file: string }
  /** The film, no Scene of it known: anywhere along the Strips. */
  | { on: 'film' }
  /** Where the next Scene will be: the free end of the Timeline. */
  | { on: 'space' }
/** last: the Scene the last real work was on, where a hand rests while nothing has a place. look: a file another cursor looks at meanwhile. */
export type Work = { run: number; id: CursorId; bench: Bench; last?: string; look?: { id: CursorId; file: string }; /** The page in hand: being written, or just read. */ page?: { file: string; how: 'writes' | 'reads' }; /** The place of the change that was asked for: the work is there unless it is heard to be elsewhere. */ home: Bench }

const ENDS = ['needs-sign-in', 'plan-used-up', 'done', 'failed']
const isPage = (file: string) => /^[^.].*\.html?$/i.test(file) && !file.startsWith('style/')

/** The one Scene a line of the AI names: by its file, or else as people say it. None, or more than one: undefined. */
export function named(text: string, scenes: readonly string[]): string | undefined {
  const pages = new Set(text.match(/[\w./-]+\.html?\b/gi)?.map((p) => scenes.find((s) => s === p || s.endsWith(`/${p}`)) ?? p)) // also one that is not there yet
  if (pages.size) return pages.size === 1 ? [...pages][0] : undefined
  const plain = (s: string) => ` ${s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `
  const said = plain(text)
  const found = scenes.filter((file) => {
    const name = plain(pageName(file))
    return name.trim().length > 3 && said.includes(name)
  })
  return found.length === 1 ? found[0] : undefined
}

const FILM: Bench = { on: 'film' }

/** After one more event; null while no Run goes on. scenes: the files of the film now. */
export function heardWork(was: Work | null, news: AgentNews, scenes: readonly string[]): Work | null {
  if (ENDS.includes(news.kind)) return null
  const mine = was?.run === news.run ? was : null
  if (mine && (news.kind === 'alive' || news.kind === 'thought' || news.kind === 'waits')) return mine
  const now: Work = mine ? { ...mine, id: 'timeline-scenes', look: undefined, page: undefined } : { run: news.run, id: 'timeline-scenes', bench: FILM, home: FILM }
  const goes = (bench: Bench): Work => ({ ...now, bench, ...(bench.on === 'scene' && { last: bench.file }) })
  const scene = (file: string): Bench => (scenes.includes(file) ? { on: 'scene', file } : { on: 'space' })
  if (news.kind === 'types') return mine ? { ...mine, look: undefined } : now // `begins` said which page
  if (news.kind === 'says') {
    const file = named(news.text, scenes)
    return file ? { ...goes(scene(file)), last: file } : goes(now.home)
  }
  if (news.kind === 'begins' && news.what === 'writes') {
    const { file } = news
    if (isPage(file)) return { ...goes(scene(file)), last: file, page: { file, how: 'writes' } }
    if (file === PLAN) return goes(FILM)
    return file === 'project.json' || file === 'edits.json' ? goes(now.home) : now
  }
  if (news.kind === 'does') {
    const { what, file } = news
    if (what === 'runs' || what === 'opens' || what === 'searches' || what === 'gets' || !file) return now // on the web it is nowhere in the film
    if (what === 'sees' || what === 'cuts') return { ...goes(scene(file)), last: file }
    if (what === 'reads') {
      if (file.startsWith('footage/')) return { ...now, look: { id: 'stage-layout', file } }
      if (isPage(file)) return { ...goes(scene(file)), last: file, page: { file, how: 'reads' } }
      return file === 'project.json' || file.startsWith('.kapecut/film/look/') ? goes(now.home) : now
    }
    if (isPage(file)) return { ...goes(scene(file)), last: file }
    if (file === PLAN) return goes(FILM)
    return file === 'project.json' || file === 'edits.json' ? goes(now.home) : now
  }
  if (news.kind !== 'step') return now
  // What is done from here on, by the AI or by KapeCut itself
  const { doing, scene: about } = news
  const home = doing === 'ask' && about && scenes.includes(about) ? scene(about) : FILM
  return { ...goes(home), home }
}

/** KapeCut checks the film itself and is at this Scene, the n-th of so many. */
export type Check = { file: string; n: number; of: number }
export const atCheck = (work: Work, check: Check): Work => ({ ...work, id: 'review', bench: { on: 'scene', file: check.file }, last: check.file, page: undefined, look: undefined })

/** The Scene the work is on, or was last. undefined: it is not in the film yet, or nothing was made. scenes: the files of the film now. */
export const sceneOf = ({ bench, last }: Work, scenes: readonly string[]) => [bench.on === 'scene' ? bench.file : undefined, last].find((f) => f !== undefined && scenes.includes(f))
