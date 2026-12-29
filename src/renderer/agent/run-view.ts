import type { AgentNews } from '../../main/agent-bridge'
import type { AgentName, End } from '../../main/agents'
import { nameOf } from '../connect/words'

// What the user is told of a Run (ADR 0016), from its news. Pure; run-ui.ts shows it.

/** did: the last thing the AI did that says something to the user, '' before the first. from: ms, when it began. */
export type RunView = { run: number; agent: AgentName; from: number; did: string; end: End | null }
/** What the user may do after a Run: the same again, sign in, or with another AI. */
export type Next = 'go-on' | 'sign-in' | 'another'

const titleOf = (page: string) => page.replace(/^.*\//, '').replace(/\.html$/, '').replace(/[-_]+/g, ' ').trim()

/** Only what it really did, once it did it: an Agent says so after the work, never before. */
function didSays({ what, file }: Extract<AgentNews, { kind: 'does' }>) {
  if (!file) return ''
  if (what === 'reads') {
    if (file === '.kapecut/brief.json') return 'Read what you wrote'
    if (file === '.kapecut/footage.json' || file.startsWith('footage/')) return 'Looked at your clips'
    if (file.startsWith('style/')) return 'Learned the look you picked'
  }
  if (what === 'writes' && /^[^.].*\.html$/.test(file)) return `Drew “${titleOf(file)}”`
  return ''
}

export function heard(view: RunView | null, news: AgentNews): RunView {
  const now = view?.run === news.run ? view : { run: news.run, agent: news.agent, from: news.at, did: '', end: null }
  if (news.kind === 'started' || news.kind === 'says' || news.kind === 'step') return now
  if (news.kind === 'does') return { ...now, did: didSays(news) || now.did }
  return { ...now, end: news }
}

/** film: whether there is a Scene to see. */
export function runSays({ agent, end }: RunView, film: boolean): { text: string; next: Next[] } {
  const name = nameOf(agent)
  if (!end) return { text: `${name} is making your film.`, next: [] }
  if (end.kind === 'done') return film ? { text: 'Your film is ready. Watch it once before you post it.', next: [] } : { text: `${name} ended without a film. Try again.`, next: ['go-on'] }
  return { text: end.message, next: nextAfter(end) }
}
/** The way on after a Run that did not get done. */
export const nextAfter = (end: End): Next[] => (end.kind === 'needs-sign-in' ? ['sign-in'] : end.kind === 'plan-used-up' ? ['go-on', 'another'] : end.kind === 'failed' && end.reason === 'wrong-plan' ? ['another'] : ['go-on'])

export const lastedSays = (ms: number) => (ms < 60_000 ? '' : `${Math.floor(ms / 60_000)} min`)
