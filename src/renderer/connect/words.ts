import type { AgentName, ProgramName, Spent } from '../../main/agents'
import type { Passed } from '../../main/next-ai'
import type { Problem, Progress, State } from '../../main/connect'
import type { Connected } from '../../main/connect-bridge'
import type { Model, Models } from '../../main/models'
import { SAYS_USED_UP, type KeyInfo, type KeyProblem } from './services'

// What Connect your AI says (#112), in plain words: no program, terminal or command is named.

/**
 * The choices, the first shown first. Read on the makers' own pages on READ; look again before a release:
 * - ChatGPT: help.openai.com/en/articles/11369540 has Codex, its command line too, in every plan with Free; the price list
 *   (learn.chatgpt.com/docs/pricing) names only the desktop app for Free. So a free account may work, and no more is said.
 * - Claude: code.claude.com/docs/en/setup: "The free claude.ai plan does not include Claude Code access."
 * - Google: antigravity.google/docs has the program for a personal account, and its terms allow another program to run it as it is.
 */
export const READ = '2026-12-31'
export const CHOICES: { agent: AgentName; name: string; needs: string }[] = [
  { agent: 'codex', name: 'ChatGPT', needs: 'A free account may be enough.' },
  { agent: 'claude', name: 'Claude', needs: 'Needs a paid plan, not the free one.' },
  { agent: 'agy', name: 'Google Antigravity', needs: 'Gemini, with your own Google account and its plan. Google decides what is allowed with it.' },
  { agent: 'key', name: 'Use an API key', needs: 'DeepSeek, Gemini, Qwen, OpenRouter, Grok or another. Most are paid per use. Gemini has some free use.' },
]
let keyed = 'Your AI'
/** The service of the user's API key, which is what that AI is called. */
export const nameKey = (key: KeyInfo | null) => void (keyed = key?.name ?? 'Your AI')
export const nameOf = (agent: AgentName) => (agent === 'key' ? keyed : CHOICES.find((c) => c.agent === agent)!.name)
export const readOn = new Date(`${READ}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })

/** The account in use, by the name the user gave it, when that AI has more than one here. Else ''. */
export const accountSays = (now: Connected | null, agent: AgentName | null | undefined) => {
  const its = now?.accounts.filter((a) => a.agent === agent) ?? []
  return its.length > 1 ? its.find((a) => a.used)!.name : ''
}

/** What is not in Google's own list and how to have it, '' when it is there. By antigravity.google/docs/models on READ. */
export const planSays = (all: Models | null) => (all?.agent === 'agy' && all.models.length && !all.models.some((m) => /neon/i.test(m.name)) ? 'Google gives stronger models, Gemini Neon and Carbon, with a paid plan: Google AI Pro or Ultra.' : '')
const EFFORTS: Record<string, string> = { none: 'None', low: 'Low', medium: 'Medium', high: 'High', xhigh: 'Extra high', max: 'Max', ultra: 'Ultra' }
/** How hard it thinks, in words. One that is not known here is shown as its maker calls it. */
export const effortSays = (effort: string) => EFFORTS[effort] ?? `${effort[0].toUpperCase()}${effort.slice(1)}`
/** The model that works: the picked one, else the one its maker takes by itself, when it says which. */
export const modelNow = (all: Models | null): Model | undefined => all?.models.find((m) => (all.chosen.model ? m.id === all.chosen.model : m.auto))
/** The model and how hard it thinks, for beside the name of the AI. '' while that is not known. */
export function modelSays(now: Connected | null, all: Models | null): string {
  if (now?.used === 'key') return now.key && now.key.name !== now.key.model ? now.key.model : ''
  const model = modelNow(all)
  const effort = all?.chosen.effort ?? model?.effort
  return [model?.name ?? all?.chosen.model, model?.efforts.length && effort && effortSays(effort)].filter(Boolean).join(', ')
}

const NOT: Record<Exclude<State, 'ready'>, string> = { 'not-here': 'not on this computer', missing: 'not signed in', 'signed-out': 'not signed in', 'wrong-plan': 'needs another plan', unknown: 'could not be checked' }
/** The control that names the AI that will work. now: null while nobody knows yet. not: why that one cannot start. */
export function pickSays(now: Connected | null): { name: string; not?: string; act: 'Change' | 'Pick' | 'Connect' } {
  if (!now) return { name: 'Your AI', act: 'Pick' }
  if (now.used) return { name: nameOf(now.used), act: 'Change' }
  if (now.picked === 'key') return { name: 'Your AI', not: 'has no key', act: 'Change' }
  if (now.picked) return { name: nameOf(now.picked), not: NOT[now.states[now.picked] as keyof typeof NOT] ?? NOT.missing, act: 'Change' }
  return CHOICES.some((c) => now.states[c.agent] === 'ready') ? { name: 'Not picked yet', act: 'Pick' } : { name: 'Connect your AI', act: 'Connect' }
}
/** The choices this computer has. */
export const choices = (now: Connected | null) => CHOICES.filter((c) => now?.states[c.agent] !== 'not-here')
const standsAs = (state: State) => (state === 'unknown' ? 'Could not check' : 'Connect')
/** The rows of its list, one for each account of an AI that has more than one here. on: the one in use. */
export const listSays = (now: Connected | null): { agent: AgentName; account?: string | null; name: string; state: string; on: boolean }[] =>
  choices(now).flatMap(({ agent, name }) => {
    const on = !!now && (now.picked ?? now.used) === agent
    const its = now?.accounts.filter((a) => a.agent === agent) ?? []
    if (its.length > 1) return its.map((a) => ({ agent, account: a.id, name, state: a.state === 'ready' ? a.name : `${a.name}, ${NOT[a.state as keyof typeof NOT]}`, on: on && a.used }))
    if (agent === 'key' && now?.key) name = now.key.name
    return [{ agent, name, state: !now ? 'Checking' : now.states[agent] !== 'ready' ? standsAs(now.states[agent]) : agent === 'key' ? 'With your key' : 'Signed in', on }]
  })
/** Another one, when it can start at once. spent: those that cannot go on. */
export const otherReady = (now: Connected | null, agent: AgentName, spent: Spent[] = []) => CHOICES.find((c) => c.agent !== agent && !spent.some((s) => s.agent === c.agent) && now?.states[c.agent] === 'ready')?.agent ?? null
/** After a pick while one works. '' when nothing changes for what is being made. */
export const switchedSays = (to: AgentName, atWork: AgentName | null) => (atWork && atWork !== to ? `${nameOf(to)} works from the next thing you ask for.` : '')

// The next AI goes on (ADR 0042).
const PASSED: Record<Passed['why'], string> = { missing: 'not on this computer', 'not-here': 'not on this computer', 'signed-out': 'not signed in', 'wrong-plan': 'needs another plan', unknown: 'could not be checked', 'same-maker': 'its maker had a turn already' }
/** Those of the list that could not go on, '' for none. */
export const passedSays = (passed: Passed[] = []) => passed.map(({ agent, why }) => `${nameOf(agent)} was passed over: ${agent === 'key' && why === 'missing' ? 'it has no key' : PASSED[why]}.`).join(' ')
export type Took = { from: AgentName; to: AgentName; at: number; passed: Passed[] }
export const tookSays = ({ from, to, at, passed }: Took) => [`${nameOf(from)} is used up, so ${nameOf(to)} went on at ${new Date(at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}.`, passedSays(passed)].filter(Boolean).join(' ')
/** What the user is to know of one in the list, or before it is put there. */
export function nextSays(now: Connected, agent: AgentName): string {
  const { key } = now
  const name = nameOf(agent)
  const state = now.states[agent]
  return [
    agent === 'key' && (key?.service === 'other' ? 'Each use costs money, unless this service is free.' : `Each use costs you money at ${name}.`),
    agent === 'key' && blindSays(key),
    agent === 'codex' && readsSays(now),
    (agent === 'agy' || (agent === 'key' && !!key && !SAYS_USED_UP.includes(key.service))) && `${name} does not say clearly when it is used up, so no other AI goes on after it.`,
    state !== 'ready' && `It is passed over now: ${PASSED[state]}.`,
  ].filter(Boolean).join(' ')
}
/** Why the AI of the key cannot be in a list that has one of the same maker, '' when it can. */
export const twinSays = (now: Connected, order: AgentName[], agent: AgentName) => {
  const twin = order.find((a) => (agent === 'key' && a === now.key?.maker) || (a === 'key' && agent === now.key?.maker))
  return twin ? `Same maker as ${nameOf(twin)}. The list takes one of each maker, as going from one to the other to get round a limit may be against the maker’s terms.` : ''
}
/** Why the other accounts of an AI are not in the list. */
export const secondSays = 'Not in the list: it takes one account of each maker, the one in use. When that one is used up, this one is one press away.'

/** What goes to the maker of the user's AI, for beside Start. By what main lays ready (film/prepare.ts) and what the AI can open. */
export const seesSays = (name = 'Your AI') => `Your videos and sounds stay on this computer. ${name} gets what you write, your photos and logo, still pictures from your videos and, for captions, the words you say in them. It can also look things up on the web.`

/** What ChatGPT can read here beyond the film (ADR 0024), '' when it is kept to that. */
export const readsSays = (now: Connected | null) =>
  !now?.readsAll ? '' : `${now.readsAll === 'windows' ? 'On Windows, ChatGPT' : 'This version of ChatGPT'} can read every file you can open on this computer, not only your film.`

/** That the model of the user's key has no eyes, '' when it has. */
export const blindSays = (key: KeyInfo | null | undefined) =>
  !key || key.sees ? '' : `${key.name} cannot see pictures${key.name === key.model ? '' : ' with this model'}. It still makes your film, but it does not know what your photos show or how its film looks.`
/** What the user is to know of a key that was just taken, '' for nothing. */
export const takenSays = (key: KeyInfo | null) => [blindSays(key), key && !key.kept ? 'This computer has no safe place for a key, so KapeCut forgets it when you close it.' : ''].filter(Boolean).join(' ')

/** Why a key was not taken, in one sentence. name: the service. here: it is on this computer. */
export const keyProblemSays = (why: KeyProblem, name: string, here = false) =>
  ({
    key: `${name} did not take this key. Copy all of it once more, or make a new one. A new one may need a minute.`,
    may: name === 'ElevenLabs'
      ? 'The key is right, but it is not allowed everything KapeCut needs: text to speech, reading your voices, and reading your account (user). Press “Make a key at ElevenLabs”. There, allow this key all three or make a new one, then try again.'
      : `The key is right, but it is not allowed to do what KapeCut needs. Change that on ${name}’s page or make a new key there, then try again.`,
    credit: `The key is right, but there is no credit at ${name}. Add some on its website, then try again.`,
    limit: `${name} takes no more from this key for now. Try again later.`,
    model: `${name} does not have this model for you.`,
    tools: 'This model cannot work with files, so it cannot make a film. Use another one.',
    busy: `${name} is busy right now. Try again in a minute.`,
    offline: here ? 'Nothing answers there. Is the program open, and its server on?' : `${name} could not be reached. Check your connection and try again.`,
    address: 'KapeCut does not send a key there. The address begins with https://, or http://localhost for this computer.',
    unknown: `${name} said no and did not say why. Try again, or use another model.`,
  })[why]

/** step: which of the three it is at, from 0. adds: one more account of it. */
export function progressView(agent: ProgramName, p: Progress, adds = false): { step: number; title: string; text: string; status: string; button?: string } {
  const name = nameOf(agent)
  if (p.kind === 'signing-in')
    return {
      step: 2,
      title: `Sign in to ${name}`,
      text: adds
        ? 'A page opened in your browser. It may know the account you have here already: change to the other one there first. KapeCut never sees your password.'
        : 'Sign in on the page that opened in your browser. KapeCut goes on by itself when you are done. It never sees your password.',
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

/** One sentence and one button. pick: back to the choices; again: the same one once more. */
export function problemView(agent: ProgramName, why: Problem): { title: string; text: string; button: string; does: 'again' | 'pick' } {
  const name = nameOf(agent)
  return {
    offline: { title: 'No internet', text: 'KapeCut could not reach the internet, so check your connection and try again.', button: 'Try again', does: 'again' },
    blocked: { title: 'Not allowed here', text: `This computer or its network does not allow ${name} to be installed.`, button: 'Pick another', does: 'pick' },
    full: { title: 'No room left', text: `There is not enough free space on this computer for ${name}, so make some room and try again.`, button: 'Try again', does: 'again' },
    install: { title: 'Not finished', text: `${name} could not be made ready on this computer.`, button: 'Try again', does: 'again' },
    'sign-in': { title: 'Not signed in yet', text: `The sign-in to ${name} was not finished.`, button: 'Open the page again', does: 'again' },
    'not-kept': {
      title: 'One more sign-in is needed',
      text: agent === 'agy'
        ? `You did sign in to ${name}, but KapeCut cannot use that sign-in, so sign in once more on a page that may not know you yet, and KapeCut keeps it in a place of its own.`
        : `You did sign in to ${name}, but this computer did not keep it, so sign in once more.`,
      button: 'Open the page again',
      does: 'again',
    },
    unknown: { title: `${name} could not be checked`, text: `${name} did not answer in time, so KapeCut does not know whether you are signed in. This computer may be busy.`, button: 'Try again', does: 'again' },
    'same-account': { title: 'That one is here already', text: `The page signed in the ${name} account that KapeCut has, so change to the other one on that page, or sign out there first.`, button: 'Open the page again', does: 'again' },
    'wrong-plan': {
      title: 'This plan does not work here',
      text: agent === 'claude' ? 'Claude needs a paid plan, and this account does not show one.' : `This ${name} account’s plan does not work here.`,
      button: 'Pick another',
      does: 'pick',
    },
  }[why] as ReturnType<typeof problemView>
}
