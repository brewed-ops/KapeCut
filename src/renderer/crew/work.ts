import type { AgentNews } from '../../main/agent-bridge'
import { PLAN } from '../agent/film'
import { isVideo } from '../new-project/follow'
import type { CursorId } from './motion'
import { pageName, short } from './show'

/**
 * What the user's AI is at right now, from the news of its Run (#118): which cursor works where, and in which few words. Only
 * what was really heard; between two events it says no more than that it goes on. Pure: live-ui.ts finds the place in the window.
 */
export type Bench =
  /** A Scene's Strip. */
  | { on: 'scene'; file: string }
  /** The film, no Scene of it known: anywhere along the Strips. */
  | { on: 'film' }
  /** Where the next Scene will be: the free end of the Timeline. */
  | { on: 'space' }
/**
 * says: what it is doing. at: ms, when that was heard. goes: what it says once that is a while ago. holds: it goes on until something else is heard.
 * last: the Scene the last real work was on, where a hand rests while nothing has a place. look: a file another cursor looks at meanwhile.
 */
export type Work = { run: number; id: CursorId; bench: Bench; says: string; at: number; goes: string; holds?: true; last?: string; look?: { id: CursorId; file: string }; /** The page in hand: being written, or just read. */ page?: { file: string; how: 'writes' | 'reads' }; /** The place of the change that was asked for: the work is there unless it is heard to be elsewhere. */ home: Bench }

/** ms the words of one event stay. */
export const FRESH = 7000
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

const THINKS = 'thinking'
const FILM: Bench = { on: 'film' }
const working = (on: Bench) => (on.on === 'scene' ? `working on “${short(pageName(on.file))}”` : 'working on your film')

/** After one more event; null while no Run goes on. scenes: the files of the film now. */
export function heardWork(was: Work | null, news: AgentNews, scenes: readonly string[]): Work | null {
  if (ENDS.includes(news.kind)) return null
  const now: Work = was?.run === news.run ? { ...was, id: 'timeline-scenes', look: undefined, page: undefined, holds: undefined } : { run: news.run, id: 'timeline-scenes', bench: FILM, home: FILM, says: 'getting to work', at: news.at, goes: THINKS }
  const says = (text: string, bench: Bench = now.bench): Work => ({ ...now, bench, says: text, at: news.at, goes: bench.on === 'scene' ? working(bench) : THINKS, ...(bench.on === 'scene' && { last: bench.file }) })
  const scene = (file: string): Bench => (scenes.includes(file) ? { on: 'scene', file } : { on: 'space' })
  if (news.kind === 'types') return was?.run === news.run ? { ...was, look: undefined } : now // `begins` said which page
  if (news.kind === 'thinks') return { ...now, says: THINKS, at: news.at, goes: THINKS }
  if (news.kind === 'says') {
    const file = named(news.text, scenes)
    return file ? { ...says(`working on “${short(pageName(file))}”`, scene(file)), last: file } : says(working(now.home), now.home)
  }
  if (news.kind === 'begins') {
    const { file } = news
    if (isPage(file)) return { ...says(`drawing “${short(pageName(file))}”`, scene(file)), last: file, page: { file, how: 'writes' } }
    if (file === PLAN) return says('planning your film', FILM)
    return file === 'project.json' || file === 'edits.json' ? says('changing the film', now.home) : now
  }
  if (news.kind === 'does') {
    const { what, file } = news
    if (what === 'runs') return { ...says('running a command'), holds: true }
    if (!file) return now
    if (what === 'reads') {
      if (file === '.kapecut/brief.json') return says('reading your notes')
      if (file.startsWith('.kapecut/film/look/')) return says('looking at the film', now.home)
      if (file.startsWith('footage/')) return { ...says(isVideo(file) ? 'looking at your clips' : 'looking at your files'), look: { id: 'stage-layout', file } }
      if (file === '.kapecut/footage.json' || file.startsWith('.kapecut/small/')) return says('looking at your files')
      if (file.startsWith('style/')) return says('learning the look')
      if (isPage(file)) return { ...says(`reading “${short(pageName(file))}”`, scene(file)), last: file, page: { file, how: 'reads' } }
      return file === 'project.json' ? says('looking at the film', now.home) : now
    }
    if (isPage(file)) return { ...says(`drawing “${short(pageName(file))}”`, scene(file)), last: file }
    if (file === PLAN) return says('planning your film', FILM)
    return file === 'project.json' || file === 'edits.json' ? says('changing the film', now.home) : now
  }
  if (news.kind !== 'step') return now
  // What is done from here on, by the AI or by KapeCut itself
  const { doing, scene: about } = news
  const home = doing === 'ask' && about && scenes.includes(about) ? scene(about) : FILM
  return { ...says(doing === 'looks' ? 'looking at the film' : doing === 'fixes' ? 'looking the film over' : working(home), home), home }
}

/** KapeCut checks the film itself and is at this Scene, the n-th of so many. */
export type Check = { file: string; n: number; of: number }
export const checkSays = ({ n, of }: Check) => `Checking Scene ${n} of ${of}`
export const atCheck = (work: Work, check: Check, now: number): Work => ({ ...work, id: 'review', bench: { on: 'scene', file: check.file }, last: check.file, page: undefined, look: undefined, says: checkSays(check).toLowerCase().replace('scene', 'Scene'), at: now, holds: true })

export const saysNow = (work: Work, now: number) => (work.holds || work.page?.how === 'writes' || now - work.at < FRESH ? work.says : work.goes)

/** The Scene the work is on, or was last. undefined: it is not in the film yet, or nothing was made. scenes: the files of the film now. */
export const sceneOf = ({ bench, last }: Work, scenes: readonly string[]) => [bench.on === 'scene' ? bench.file : undefined, last].find((f) => f !== undefined && scenes.includes(f))
