import type { AgentNews } from '../../main/agent-bridge'
import type { AgentName } from '../../main/agents'
import { nameOf, tookSays } from '../connect/words'
import { pageName } from '../crew/show'
import { fileKind } from '../files/kind'
import { PLAN, type Doing } from './film'

// What the user's AI is doing now and what it did (ADR 0027), from the news of its Run: only what was heard, in words for somebody who never saw code.
// Pure; telling-ui.ts shows it, and the line under the Stage and the Crew's cursor say the same.

/**
 * One step. files: what it reads, writes, gets or looks at, null for one outside the Project; of a page on the web its host. lines: of the page, so far. edits: a page that was there. words: the AI's own for
 * it. n, of: the Scene KapeCut checks. cut: it was not done when it ended. doing: what the Run was at.
 */
type Act = { does: 'starts' | 'reads' | 'thinks' | 'readies' | 'runs' | 'writes' | 'checks' | 'voices' | 'takes' | Hand; files: (string | null)[]; from: number; to?: number; lines?: number; edits?: true; words?: string; n?: number; of?: number; cut?: true; doing?: Doing; /** Of another AI that went on (ADR 0042), whole. */ took?: string }
type Hand = (typeof HANDS)[number]
/** heard: ms, when anything last came. now: null once the Run is over. words: the last ones of the AI's own. past: oldest first. */
export type Telling = { run: number; agent: AgentName; doing: Doing; now: Act | null; past: Act[]; heard: number; words?: { text: string; at: number }; waits?: 'offline' | 'busy' }

const HANDS = ['opens', 'searches', 'gets', 'sees', 'cuts'] as const
const isHand = (what: string): what is Hand => (HANDS as readonly string[]).includes(what)
const BREATH = 1500 // ms: a thought as short as that is no step
const LONG = 30_000 // ms after which it is "still"
const MOST_PAST = 200
const FOUND = '.kapecut/found.md' // SKILL.md, Find out
const ENDS = ['needs-sign-in', 'plan-used-up', 'done', 'failed']
const isPage = (file: string) => /^[^.].*\.html?$/i.test(file) && !file.startsWith('style/')

/** What the AI said last, as one paragraph of plain text: its marks for bold, code and titles are no words. */
const plain = (text: string) => text.split(/\n\s*\n/).map((p) => p.replace(/\*\*|`|^\s*#+\s+/gm, '').replace(/\s+/g, ' ').trim()).filter(Boolean).at(-1) ?? ''
const firstSentence = (text: string) => /^.+?[.!?](?=\s|$)/.exec(text)?.[0] ?? text

const act = (does: Act['does'], from: number, more: Partial<Act> = {}): Act => ({ does, files: [], from, ...more })
/** Whether it says something to the user once it is over. */
const worth = (a: Act) => a.does !== 'starts' && !(a.does === 'writes' && ![PLAN, FOUND].includes(a.files[0] ?? '') && a.files[0]?.startsWith('.kapecut/')) && a.does !== 'readies' && !(a.does === 'thinks' && !a.words && a.to! - a.from <= BREATH)
/** Ends the step at hand and goes on with the next one. */
function next(t: Telling, then: Act | null, at: number): Telling {
  if (!t.now) return { ...t, now: then }
  const over: Act = { ...t.now, doing: t.doing, to: at, ...(t.now.does === 'writes' && { cut: true as const }) }
  const past = worth(over) ? [...t.past, over].slice(-MOST_PAST) : t.past
  // The same again after no more than a breath is one step
  const last = past.at(-1)
  if (then && last && last === t.past.at(-1) && (then.does === 'reads' || then.does === 'runs' || isHand(then.does)) && last.does === then.does && at - last.to! <= BREATH)
    return { ...t, past: past.slice(0, -1), now: { ...then, files: [...last.files, ...then.files], from: last.from, words: then.words ?? last.words } }
  return { ...t, past, now: then }
}
const checks = (t: Telling) => t.now?.does === 'checks'

/** After one more piece of news. */
export function hearTelling(was: Telling | null, news: AgentNews): Telling {
  const { at } = news
  const t: Telling = was?.run === news.run ? { ...was, agent: news.agent, heard: at } : { run: news.run, agent: news.agent, doing: 'film', now: act('starts', at), past: [], heard: at }
  if (news.kind === 'alive' || news.kind === 'started') return t
  if (news.kind === 'waits') return { ...t, waits: news.why }
  t.waits = undefined
  if (ENDS.includes(news.kind)) return next(news.kind !== 'done' && checks(t) ? { ...t, now: null } : t, null, at)
  if (news.kind === 'takes-over') {
    const over = next(t, act('starts', at), at)
    return { ...over, doing: 'film', words: undefined, past: [...over.past, act('takes', at, { to: at, took: tookSays({ ...news, to: news.agent }) })].slice(-MOST_PAST) }
  }
  if (news.kind === 'step') return { ...next(t, act(news.doing === 'looks' ? 'checks' : news.doing === 'voice' ? 'voices' : 'starts', at), at), doing: news.doing }
  if (!t.now) return t
  if (news.kind === 'thinks') return t.now.does === 'thinks' ? t : next(t, act('thinks', at), at)
  if (news.kind === 'says' || news.kind === 'thought') {
    const text = plain(news.text)
    if (!text) return t
    return { ...t, words: { text, at }, ...(t.now.does === 'thinks' && { now: { ...t.now, words: firstSentence(text) } }) }
  }
  if (news.kind === 'readies') return next(t, act('readies', at), at)
  if ((news.kind === 'begins' || news.kind === 'does') && isHand(news.what)) {
    // Told at its beginning, at its end or at both: it goes on until something else is heard
    if (t.now.does !== news.what) return next(t, act(news.what, at, { files: [news.file] }), at)
    return t.now.files.includes(news.file) ? t : { ...t, now: { ...t.now, files: [...t.now.files, news.file] } }
  }
  if (news.kind === 'begins') return next(t, act('writes', at, { files: [news.file] }), at)
  if (news.kind === 'types') {
    if (t.now.does !== 'writes') return t
    return { ...t, now: { ...t.now, lines: (t.now.lines ?? 1) + news.text.split('\n').length - 1, ...(news.over !== undefined && { edits: true as const }) } }
  }
  if (news.kind !== 'does') return t
  if (news.what === 'reads') return t.now.does === 'reads' ? { ...t, now: { ...t.now, files: [...t.now.files, news.file] } } : next(t, act('reads', at, { files: [news.file] }), at)
  if (news.what === 'runs') return { ...next(t, act('runs', t.now.does === 'readies' ? t.now.from : at, { words: news.why }), at), ...(news.why && { words: { text: news.why, at } }) }
  // Written: it is there. Without its beginning nobody knows how long it took.
  const begun = t.now.does === 'writes' && t.now.files[0] === news.file
  const thinks = act('thinks', at)
  const { past } = begun ? t : next(t, thinks, at)
  const wrote: Act = { ...(begun ? t.now : act('writes', at, { files: [news.file] })), to: at }
  return { ...t, now: thinks, past: worth(wrote) ? [...past, wrote].slice(-MOST_PAST) : past }
}

/** KapeCut checks the film itself and is at this Scene. */
export const checked = (t: Telling | null, { n, of }: { n: number; of: number }, at: number): Telling | null =>
  t?.now ? { ...(checks(t) ? t : next(t, null, at)), heard: at, now: act('checks', checks(t) ? t.now.from : at, { n, of }) } : t

export function howLong(ms: number) {
  const s = Math.floor(ms / 1000)
  return [s >= 60 && `${Math.floor(s / 60)} min`, s % 60 && s < 3600 && `${s % 60} s`].filter(Boolean).join(' ')
}

const sceneSays = (file: string, scenes: readonly string[]) => (scenes.includes(file) ? `clip ${scenes.indexOf(file) + 1}` : `“${pageName(file)}”`)
/** What a file is to the user. */
function topic(file: string | null, scenes: readonly string[]): string {
  if (!file) return ''
  if (file === '.kapecut/brief.json') return 'what you wrote'
  if (file.startsWith('.kapecut/film/follow')) return 'the video you follow'
  if (file.startsWith('.kapecut/film/look/')) return 'pictures of your film'
  if (file.startsWith('.kapecut/film/clip')) return 'your clips'
  if (file === '.kapecut/footage.json' || file.startsWith('footage/') || file.startsWith('.kapecut/small/')) return 'your files'
  if (file.startsWith('.kapecut/web/')) return 'pages on the web'
  if (file.startsWith('from-web/')) return 'what it got from the web'
  if (file === FOUND) return 'what it found'
  const skill = /^\.kapecut\/skills\/([^/]+)\//.exec(file)?.[1]
  if (skill) return `the skill: ${skill}`
  if (file.startsWith('style/')) return 'the look you picked'
  if (file === PLAN) return 'the plan'
  if (file === 'project.json') return 'the film'
  return isPage(file) ? sceneSays(file, scenes) : ''
}
const LOOKS = ['pictures of your film', 'your clips', 'your files', 'pages on the web', 'what it got from the web']
/** What it gets, by the name it gives it. */
const got = (file: string | null) => {
  const name = pageName(file ?? '').replace(/\.\w+$/, '')
  return name === 'logo' ? 'your logo' : name ? `“${name}”` : 'a file from the web'
}
const listed = (some: string[]) => {
  const all = [...new Set(some)]
  return all.length > 2 ? `${all.slice(0, 2).join(', ')} and more` : all.join(' and ')
}
/** At hand: the last one it went to. */
const goneTo = (now: string, did: string, all: string[]): [string, string] => [`${now} ${all.at(-1)}`, `${did} ${listed(all)}`]
/** The step as it goes on, and as it is done. */
function words(a: Act, scenes: readonly string[], doing: Doing = 'film'): [now: string, did: string] {
  const both = (now: string, did: string, rest: string): [string, string] => [`${now} ${rest}`, `${did} ${rest}`]
  if (a.does === 'starts') return ['Getting to work', '']
  if (a.does === 'takes') return ['', a.took!]
  if (a.does === 'voices') return ['Making the voice', 'Made the voice']
  if (a.does === 'thinks') return both('Thinking about', 'Thought about', doing === 'ask' ? 'your change' : 'your film')
  if (a.does === 'readies') return ['Preparing a command', '']
  if (a.does === 'runs') return both('Running', 'Ran', a.files.length > 1 ? `${a.files.length} commands` : 'a command')
  if (a.does === 'checks') return [a.n ? `Checking clip ${a.n} of ${a.of}` : 'Checking your film', 'Checked your film']
  if (a.does === 'reads') {
    const all = a.files.map((f) => topic(f, scenes))
    const known = all.filter(Boolean)
    const rest = listed(known) || 'its instructions and files'
    return LOOKS.includes(known[0]) ? both('Looking at', 'Looked at', rest) : both('Reading', 'Read', rest)
  }
  if (a.does === 'searches') return ['Searching the web', 'Searched the web']
  if (a.does === 'opens') return goneTo('Looking at', 'Looked at', a.files.map((host) => host?.replace(/^www\./, '') || 'a web page'))
  if (a.does === 'gets') return goneTo('Getting', 'Got', a.files.map(got))
  if (a.does === 'cuts') return goneTo('Cutting the pauses in', 'Cut the pauses in', a.files.map((f) => (f ? sceneSays(f, scenes) : 'your film')))
  if (a.does === 'sees') return goneTo('Looking at', 'Looked at', a.files.map((f) => (f ? sceneSays(f, scenes) : 'your film')))
  const file = a.files[0] ?? ''
  if (file === PLAN) return both('Planning', 'Planned', 'your film')
  if (file === 'project.json' || file === 'edits.json') return both('Putting', 'Put', 'the film together')
  if (file.startsWith('style/')) return both('Writing down', 'Wrote down', 'the look')
  if (file === FOUND) return both('Writing down', 'Wrote down', 'what it found')
  if (!isPage(file)) return file.startsWith('.kapecut/') ? both('Keeping', 'Kept', 'notes of its work') : both('Making', 'Made', 'a file for the film')
  const scene = sceneSays(file, scenes)
  const long = !a.edits && a.lines && a.lines > 1 ? `: ${a.lines.toLocaleString('en-US')} lines` : ''
  return a.cut ? ['', `Began to ${a.edits ? 'change' : 'write'} ${scene}`] : a.edits ? both('Changing', 'Changed', scene) : both('Writing', 'Wrote', scene + long)
}

/** A step that is over. words: the AI's own. time: '' when nobody knows or it was nothing. */
export const didSays = (a: Act, scenes: readonly string[], doing?: Doing) => ({ text: words(a, scenes, doing)[1], words: a.words ?? '', time: howLong((a.to ?? a.from) - a.from) })

/**
 * The step at hand, null when no Run goes on. scenes: the pages of the film in order, also those still to come. online: what the computer says of its own
 * connection. note: whether all is well, when that is in doubt. tag: a few words for the cursor. picture: the one it looks at.
 */
export function nowSays({ now, past, agent, doing, heard, waits }: Telling, ms: number, scenes: readonly string[], online: boolean) {
  if (!now) return null
  const name = nameOf(agent)
  const [lasts, silent] = [Math.max(0, ms - now.from), Math.max(0, ms - heard)]
  const ours = now.does === 'checks' || now.does === 'voices' // KapeCut does that, not the AI
  const [thinks, away] = [now.does === 'thinks', now.does === 'runs' || isHand(now.does)] // away: it waits for something else
  const why = ours ? undefined : waits ?? (online ? undefined : 'offline')
  const step = words(now, scenes, doing)[0]
  const label = why === 'offline' ? 'Waiting for the internet' : why === 'busy' ? `Waiting for ${name}` : thinks && lasts >= LONG ? step.replace('Thinking', 'Still thinking') : step
  // Claude is heard every second or two while it thinks and writes. A command, a page on the web, and all that ChatGPT does, may be silent for long and be well.
  const quiet = silent >= (agent === 'claude' && !away ? 15_000 : 60_000)
  const last = howLong(silent)
  const note =
    why === 'offline' ? `${name} cannot be reached. It tries again by itself.`
    : why === 'busy' ? `Its service is busy. It tries again by itself.`
    : ours ? ''
    : silent >= 180_000 ? `Nothing heard from ${name} for ${last}. You can press Stop, then Go on.`
    : agent === 'codex' && thinks && silent >= 20_000 ? `${name} does not tell what it thinks. Last heard ${last} ago.`
    : quiet ? `Nothing heard from ${name} for ${last}.`
    : ''
  const time = howLong(lasts)
  // To open a picture takes no time: it looks at it in the thought that follows
  const before = past.at(-1)
  const looks = thinks && before?.does === 'reads' && before.to === now.from ? before : now
  const picture = looks.does === 'reads' ? looks.files.filter((f): f is string => !!f && fileKind(f) === 'image').at(-1) : undefined
  const tag = !why && thinks ? [lasts >= LONG ? 'still thinking' : 'thinking', time].filter(Boolean).join(', ') : label[0].toLowerCase() + label.replace(/: .*/, '').slice(1) // no line count: it hangs at the line itself
  return { label, time, note, tag, ...(picture && { picture }) }
}
