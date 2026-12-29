import type { AgentNews } from '../../main/agent-bridge'
import { PLAN } from '../agent/film'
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
/** says: what it is doing. at: ms, when that was heard. goes: what it says once that is a while ago. look: a file another cursor looks at meanwhile. */
export type Work = { run: number; id: CursorId; bench: Bench; says: string; at: number; goes: string; look?: { id: CursorId; file: string }; /** The place of the change that was asked for: the work is there unless it is heard to be elsewhere. */ home: Bench }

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

const FILM: Bench = { on: 'film' }
const working = (on: Bench) => (on.on === 'scene' ? `working on “${short(pageName(on.file))}”` : 'working on your film')

/** After one more event; null while no Run goes on. scenes: the files of the film now. */
export function heardWork(was: Work | null, news: AgentNews, scenes: readonly string[]): Work | null {
  if (ENDS.includes(news.kind)) return null
  const now: Work = was?.run === news.run ? { ...was, look: undefined } : { run: news.run, id: 'timeline-scenes', bench: FILM, home: FILM, says: 'getting to work', at: news.at, goes: 'working on your film' }
  const says = (text: string, bench: Bench = now.bench): Work => ({ ...now, bench, says: text, at: news.at, goes: working(bench) })
  const scene = (file: string): Bench => (scenes.includes(file) ? { on: 'scene', file } : { on: 'space' })
  if (news.kind === 'says') {
    const file = named(news.text, scenes)
    return file ? says(`working on “${short(pageName(file))}”`, scene(file)) : says(working(now.home), now.home)
  }
  if (news.kind === 'does') {
    const { what, file } = news
    if (what === 'runs') return says('running a command')
    if (!file) return now
    if (what === 'reads') {
      if (file === '.kapecut/brief.json') return says('reading your notes')
      if (file.startsWith('.kapecut/film/look/')) return says('looking at the film', now.home)
      if (file.startsWith('footage/')) return { ...says('looking at your clips'), look: { id: 'stage-layout', file } }
      if (file === '.kapecut/footage.json') return says('looking at your clips')
      if (file.startsWith('style/')) return says('learning the look')
      if (isPage(file)) return says(`reading “${short(pageName(file))}”`, scene(file))
      return file === 'project.json' ? says('looking at the film', now.home) : now
    }
    if (isPage(file)) return says(`drawing “${short(pageName(file))}”`, scene(file))
    if (file === PLAN) return says('planning your film', FILM)
    return file === 'project.json' || file === 'edits.json' ? says('changing the film', now.home) : now
  }
  if (news.kind !== 'step') return now
  // What is done from here on, by the AI or by KapeCut itself
  const { doing, scene: about } = news
  const home = doing === 'ask' && about && scenes.includes(about) ? scene(about) : FILM
  return { ...says(doing === 'looks' ? 'looking at the film' : doing === 'fixes' ? 'putting it right' : working(home), home), home }
}

export const saysNow = (work: Work, now: number) => (now - work.at < FRESH ? work.says : work.goes)

export type Rect = { left: number; top: number; right: number; bottom: number }
/**
 * Where in its place a hand at work is: it looks here, then there, stays for a moment, now and then it presses. Uneven in time
 * and in place, and no round of it comes back. Asked on every Frame with the ms; touch is called for a press.
 */
export function createWander(seed: number, touch: () => void) {
  let [n, next, spot] = [seed * 17, -Infinity, { x: 0.5, y: 0.5 }]
  const uneven = () => {
    const x = Math.sin(++n * 91.7 + 3.1) * 43758.5453
    return x - Math.floor(x)
  }
  return (now: number, rect: Rect, still: boolean) => {
    const [w, h] = [rect.right - rect.left, rect.bottom - rect.top]
    if (!still && now >= next) {
      // Mostly a little further, sometimes to the other end of it
      const far = uneven() < 0.22 ? 1 : Math.min(1, 90 / Math.max(1, w))
      const to = spot.x + (uneven() - 0.5) * 2 * far
      spot = { x: to < 0 ? -to : to > 1 ? 2 - to : to, y: uneven() }
      if (next > 0 && uneven() < 0.4) touch()
      next = now + 700 + 2600 * uneven() ** 1.6
    }
    return { x: rect.left + w * Math.min(1, Math.max(0, spot.x)), y: rect.top + h * spot.y }
  }
}
