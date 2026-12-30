import type { AgentName } from '../../main/agents'
import type { Problem, Progress, State } from '../../main/connect'
import type { Connected } from '../../main/connect-bridge'

// What Connect your AI says (#112), in plain words: no program, terminal or command is named.

/**
 * The two choices, the first shown first. Read on the makers' own pages on READ; look again before a release:
 * - ChatGPT: help.openai.com/en/articles/11369540 has Codex, its command line too, in every plan with Free; the price list
 *   (learn.chatgpt.com/docs/pricing) names only the desktop app for Free. So a free account may work, and no more is said.
 * - Claude: code.claude.com/docs/en/setup: "The free claude.ai plan does not include Claude Code access."
 */
export const READ = '2026-12-29'
export const CHOICES: { agent: AgentName; name: string; needs: string }[] = [
  { agent: 'codex', name: 'ChatGPT', needs: 'A free account may be enough.' },
  { agent: 'claude', name: 'Claude', needs: 'Needs a paid plan, not the free one.' },
]
export const nameOf = (agent: AgentName) => CHOICES.find((c) => c.agent === agent)!.name
export const readOn = new Date(`${READ}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })

const NOT: Record<Exclude<State, 'ready'>, string> = { missing: 'not signed in', 'signed-out': 'not signed in', 'wrong-plan': 'needs another plan' }
/** The control that names the AI that will work. now: null while nobody knows yet. not: why that one cannot start. */
export function pickSays(now: Connected | null): { name: string; not?: string; act: 'Change' | 'Pick' | 'Connect' } {
  if (!now) return { name: 'Your AI', act: 'Pick' }
  if (now.used) return { name: nameOf(now.used), act: 'Change' }
  if (now.picked) return { name: nameOf(now.picked), not: NOT[now.states[now.picked] as keyof typeof NOT] ?? NOT.missing, act: 'Change' }
  return CHOICES.some((c) => now.states[c.agent] === 'ready') ? { name: 'Not picked yet', act: 'Pick' } : { name: 'None connected yet', act: 'Connect' }
}
/** The rows of its list. on: the one in use. */
export const listSays = (now: Connected | null) =>
  CHOICES.map(({ agent, name }) => ({ agent, name, state: !now ? 'Checking' : now.states[agent] === 'ready' ? 'Signed in' : 'Connect', on: !!now && (now.picked ?? now.used) === agent }))
/** The other one, when it can start at once. */
export const otherReady = (now: Connected | null, agent: AgentName) => CHOICES.find((c) => c.agent !== agent && now?.states[c.agent] === 'ready')?.agent ?? null
/** After a pick while one works. '' when nothing changes for what is being made. */
export const switchedSays = (to: AgentName, atWork: AgentName | null) => (atWork && atWork !== to ? `${nameOf(to)} works from the next thing you ask for.` : '')

/** What goes to the maker of the user's AI, for beside Start. By what main lays ready (film/prepare.ts) and what the AI can open. */
export const seesSays = (name = 'Your AI') => `Your videos and sounds stay on this computer. ${name} gets what you write, your photos and logo, still pictures from your videos and, for captions, the words you say in them.`

/** What ChatGPT can read here beyond the film (ADR 0024), '' when it is kept to that. */
export const readsSays = (now: Connected | null) =>
  !now?.readsAll ? '' : `${now.readsAll === 'windows' ? 'On Windows, ChatGPT' : 'This version of ChatGPT'} can read every file you can open on this computer, not only your film.`

/** step: which of the three it is at, from 0. */
export function progressView(agent: AgentName, p: Progress): { step: number; title: string; text: string; status: string; button?: string } {
  const name = nameOf(agent)
  if (p.kind === 'signing-in')
    return {
      step: 2,
      title: `Sign in to ${name}`,
      text: 'Sign in on the page that opened in your browser. KapeCut goes on by itself when you are done. It never sees your password.',
      status: 'Closed the page?',
      button: 'Open it again',
    }
  return {
    step: p.kind === 'downloading' ? 0 : 1,
    title: `Getting ${name} ready`,
    text: 'This can take a few minutes. A sign-in page opens next.',
    status: p.kind === 'setting-up' ? 'Setting it up' : p.mb ? `Downloading, ${p.mb} MB so far` : 'Downloading',
  }
}

/** One sentence and one button. pick: back to the two choices; again: the same one once more. */
export function problemView(agent: AgentName, why: Problem): { title: string; text: string; button: string; does: 'again' | 'pick' } {
  const name = nameOf(agent)
  return {
    offline: { title: 'No internet', text: 'KapeCut could not reach the internet, so check your connection and try again.', button: 'Try again', does: 'again' },
    blocked: { title: 'Not allowed here', text: `This computer or its network does not allow ${name} to be installed.`, button: 'Pick another', does: 'pick' },
    full: { title: 'No room left', text: `There is not enough free space on this computer for ${name}, so make some room and try again.`, button: 'Try again', does: 'again' },
    install: { title: 'Not finished', text: `${name} could not be made ready on this computer.`, button: 'Try again', does: 'again' },
    'sign-in': { title: 'Not signed in yet', text: `The sign-in to ${name} was not finished.`, button: 'Open the page again', does: 'again' },
    'wrong-plan': {
      title: 'This plan does not work here',
      text: agent === 'claude' ? 'Claude needs a paid plan, and this account does not show one.' : 'This ChatGPT account’s plan does not work here.',
      button: 'Pick another',
      does: 'pick',
    },
  }[why] as ReturnType<typeof problemView>
}
