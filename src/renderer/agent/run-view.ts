import type { AgentNews } from '../../main/agent-bridge'
import type { AgentName, End } from '../../main/agents'
import { nameOf } from '../connect/words'
import type { Doing, Fault, Left } from './film'

// What the user is told of a Run (ADR 0016), from its news. Pure; run-ui.ts shows it.

/** did: the last thing the AI did that says something to the user, '' before the first. from: ms, when it began. doing: left out while it makes the film. */
export type RunView = { run: number; agent: AgentName; from: number; did: string; end: (End & Pick<AgentNews, 'about' | 'said' | 'faults' | 'at' | 'unchecked'>) | null; doing?: Exclude<Doing, 'film'> }
/** What the user may do after a Run: the same again, sign in, get the newest one, or with another AI. */
export type Next = 'go-on' | 'sign-in' | 'update' | 'another'

const titleOf = (page: string) => page.replace(/^.*\//, '').replace(/\.html$/, '').replace(/[-_]+/g, ' ').trim()

/** Only what it really did, once it did it: an Agent says so after the work, never before. */
function didSays({ what, file }: Extract<AgentNews, { kind: 'does' }>, doing?: Doing) {
  if (!file) return ''
  if (what === 'reads') {
    if (file === '.kapecut/brief.json') return 'Read what you wrote'
    if (file.startsWith('.kapecut/film/follow')) return 'Went through the video you follow'
    if (file === '.kapecut/footage.json' || file.startsWith('footage/') || file.startsWith('.kapecut/small/')) return 'Looked at your files'
    if (file.startsWith('.kapecut/film/clip')) return 'Looked at your clips'
    if (file.startsWith('style/')) return 'Learned the look you picked'
  }
  if (what === 'writes' && /^[^.].*\.html$/.test(file)) return `${doing ? 'Changed' : 'Drew'} “${titleOf(file)}”`
  if (what === 'writes' && file === '.kapecut/plan.json') return 'Planned your film'
  return ''
}

export function heard(view: RunView | null, news: AgentNews): RunView {
  const now = view?.run === news.run ? { ...view, agent: news.agent } : { run: news.run, agent: news.agent, from: news.at, did: '', end: null }
  if (news.kind === 'started' || news.kind === 'says' || news.kind === 'begins' || news.kind === 'types' || news.kind === 'thinks') return now // begun is not done
  if (news.kind === 'step') return { ...now, did: '', doing: news.doing === 'film' ? undefined : news.doing }
  if (news.kind === 'does') return { ...now, did: didSays(news, now.doing) || now.did }
  return { ...now, end: news }
}

const AT_WORK = { looks: () => 'KapeCut is checking your film.', fixes: (name: string) => `${name} is looking over your film.`, ask: (name: string) => `${name} is changing your film.` }
/** film: whether there is a Scene to see. answer: what the AI said to the last thing that was asked for. other: the other AI is signed in. */
export function runSays({ agent, end, doing }: RunView, film: boolean, answer = '', other = false): { text: string; next: Next[] } {
  const name = nameOf(agent)
  if (!end && doing) return { text: AT_WORK[doing](name), next: [] }
  if (!end) return { text: `${name} is making your film.`, next: [] }
  if (end.kind === 'done' && end.unchecked && film) return { text: `${end.about === 'ask' ? `${answer || 'Done.'} ` : ''}${leftSays('look')} Press Go on to check it.`, next: ['go-on'] }
  if (end.kind === 'done' && end.about === 'ask') return { text: answer || 'Done.', next: [] }
  if (end.kind === 'done') return film ? { text: 'Your film is ready. Watch it once before you post it.', next: [] } : { text: `${name} ended without a film. Press Go on to try once more.`, next: ['go-on'] }
  return { text: end.message, next: nextAfter(end, other) }
}
/** The way on after a Run that did not get done. other: the other AI is signed in, so it can go on at once where this one cannot. */
export const nextAfter = (end: End, other = false): Next[] => (end.kind === 'needs-sign-in' ? (other ? ['another', 'sign-in'] : ['sign-in']) : end.kind === 'plan-used-up' ? (other ? ['another', 'go-on'] : ['go-on', 'another']) : end.kind === 'failed' && end.reason === 'wrong-plan' ? ['another'] : end.kind === 'failed' && end.reason === 'old' ? ['update', 'another'] : end.kind === 'failed' && end.reason === 'settings' ? ['another', 'go-on'] : ['go-on'])

export const lastedSays = (ms: number) => (ms < 60_000 ? '' : `${Math.floor(ms / 60_000)} min`)

const FAULT: Record<Fault['kind'], (scene: string) => string> = {
  broken: (s) => `${s} does not play.`,
  blank: (s) => `${s} shows nothing.`,
  past: (s) => `Some words in ${s} go out of the picture.`,
  zone: (s) => `Some words in ${s} may lie under an app’s buttons.`,
  over: (s) => `Some words in ${s} lie over each other.`,
  voice: (s) => `In ${s} the voice and the picture are apart.`,
  cut: (s) => `A cut in ${s} is not where your video has it.`,
}
/** What is still wrong once the AI is done, '' for nothing. */
export function faultsSay(faults: Fault[] = []) {
  const all = [...new Set(faults.map((f) => FAULT[f.kind](`“${titleOf(f.scene)}”`)))]
  if (!all.length) return ''
  return `${all.slice(0, 2).join(' ')}${all.length > 2 ? ` And ${all.length - 2} more like that.` : ''} Ask for it below, or change it by hand.`
}
/** Whether something is left undone after a Run: closing the line about it then means the film stays as it is. */
export const undone = (end: RunView['end']) => !!end && (end.kind !== 'done' || !!end.unchecked)
/** What KapeCut finds undone as it opens. */
export const leftSays = (left: Exclude<Left, null>) => (left === 'asks' ? 'A change you asked for is still to be made.' : left === 'look' ? 'Your film was not checked to the end.' : 'Your film is not finished yet.')
