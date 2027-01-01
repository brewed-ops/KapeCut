import { appendFileSync, mkdtempSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join, relative } from 'node:path'
import { runAgent, type Run } from './agent-run'
import { accountsNow, agentArgs, agentEnv, agyGoesOn, agyOld, agySays, agyWall, agyWeb, CALLED, claudeSettings, claudeWeb, effortEnv, failed, type Choice, logLine, readsLimited, PROGRAMS, realFolders, RUNNABLE, scrub, sharedTools, signInNames, spentOf, toolFolders, WEB_TOKEN, type AgentAside, type AgentEvent, type AgentName, type End, type InUse, type Reach, type Spent } from './agents'
import { handle } from './app-sender'
import { readBrief } from './brief'
import { stateOf, versionOf } from './connect'
import { nextAi, type Passed } from './next-ai'
import { openAsks, putState, readState, scenesNow, type Asks } from './film/files'
import { inside } from './file-under'
import { openHands, type CutSilences, type Hands, type See } from './hands/hands'
import type { Web } from './hands/web'
import type { Fetch } from './key/chat'
import { fileTools } from './key/files'
import { runKey } from './key/run'
import type { Service } from './key/store'
import { inner, work, type Job, type Work } from './film/run'
import type { FilmSounds } from './soft-sounds/film-sounds'
import type { FilmVoice } from './voice/film-voice'
import { MAX_ASK, type Ask, type Doing, type Fault, type Left } from '../renderer/agent/film'
import { findOnPath, findProgram } from './setup-checks'
import { HOST } from './terminal'

/**
 * An event as the page hears it. run: which one since KapeCut opened. n: its place in the run, from 0. at: ms, as Date.now().
 * One run is all that a press of a button led to, though the AI's program may be started several times for it (film/run.ts): it has one `started`
 * and one end. `step`: what is done from here on; scene: the one a change is asked about; says: more of it, for the user. On the end: about: a film or only a change of
 * one; spent: the accounts that cannot go on, used up or of a plan that does not work here, each by its id in accounts.json, null for the first one; passed: those of the user's list that could not go on (ADR 0042); said: the AI's last words for the user; alive: something came from its program that says nothing else, at most once a second; faults: what KapeCut still finds wrong in the film; unchecked: it could not look.
 */
export type AgentNews = (AgentEvent | AgentAside | { kind: 'alive' } | { kind: 'step'; doing: Doing; ask?: number; scene?: string; says?: string } | TakesOver) & { run: number; n: number; at: number; agent: AgentName; about?: 'film' | 'ask'; said?: string; faults?: Fault[]; unchecked?: true; spent?: Spent[]; passed?: Passed[] }
/** Another AI goes on, as `from` is used up (ADR 0042). passed: those of the list that could not. */
type TakesOver = { kind: 'takes-over'; from: AgentName; passed: Passed[] }

const MAX_TEXT = 256 * 1024
const MAX_LOG = 256 * 1024
const KEPT = 2000 // events a page loaded again hears
const TOGETHER = 80 // ms of a page's text that go to the window as one
const ALIVE = 1000 // ms without other news after which a sign of life is told

const real = (path: string) => {
  try {
    return realpathSync.native(path)
  } catch {
    return path
  }
}

/** What Google's AI is told first: it is not started in the Project, takes full paths only and has nothing to list a folder with. */
async function agyBegins(project: string, reads: string[], web: boolean) {
  const use = fileTools({ project, reads, sees: () => false })
  const [mine, ours] = await Promise.all([use('Glob', { pattern: '**' }), ...reads.map((path) => use('Glob', { pattern: '*', path }))])
  return `You work on the files of one folder: ${project}
A path below without a beginning slash is in that folder, and your tools need it in full. ${web ? 'You have tools for files, a web search, and the tools of the server kapecut (open_page, save_from_web, see_clip, cut_silences). Nothing else: a command and any file elsewhere are refused.' : 'You have tools for files and nothing else: a command, a website and any file elsewhere are refused.'} Where the instructions name a command, do the same with files, or leave it out when they say so. Nobody can answer a question, so decide by yourself. In the folder now:
${mine.text}${ours ? `\nTo read, not to change:\n${ours.text}` : ''}`
}

type Unnumbered<T> = T extends unknown ? Omit<T, 'run' | 'n' | 'at' | 'agent'> : never
const STOPPED = (agent: AgentName) => failed(agent, 'stopped')
/** An AI the user picked, with the account of it that was in use then. */
type Picked = { agent: AgentName; accounts: InUse }
/** What may have changed the film or the Project. */
const changes = (e: AgentEvent) => (e.kind === 'does' || e.kind === 'begins') && ['writes', 'runs', 'gets', 'cuts'].includes(e.what)

/**
 * The page's side of the runner (ADR 0016): one run at a time, on the open Project. The page names an Agent and gives a text,
 * never a path, a flag or a program. data: KapeCut's app data. reads: what the Agent may read outside the Project. ask: may
 * the run of the Agent the user knows by that name be ended? studying: the video to follow is being studied, which runs it too.
 * skill: the folder of the instructions. page: draws and lists the film. heard: waits a while for what is said in the clips and sound files. voice: speaks the film (ADR 0030). sounds: puts soft sounds in it (ADR 0039). refused: the user's No took the captions out. told: what was asked for changed. edited: KapeCut changed edits.json.
 * chosen: the model the user picked for an account (ADR 0036). key: the service the user has an API key of, for the AI that has no program (ADR 0028), and how it is reached.
 * next: the user's list of who goes on when one is used up, none while that is off (ADR 0042).
 * web: opens the web for one Run (ADR 0037); without it the AI has its files only. see: draws a Scene of a Project for it. silences: cuts the pauses of a clip in it (ADR 0040).
 */
export function handleAgent(o: { next?: () => AgentName[]; web?: () => Promise<Web>; chosen?: (agent: AgentName, folder: string | null) => Choice; project: () => string | null; data: string; reads: string[]; tell: (news: AgentNews) => void; ask: (name: string) => Promise<boolean>; studying?: () => boolean; skill?: string; page?: Pick<Work, 'look' | 'list'>; see?: (project: string) => See; silences?: (project: string) => CutSilences; heard?: Work['heard']; voice?: FilmVoice; sounds?: FilmSounds; refused?: () => void; told?: (asks: Ask[]) => void; edited?: () => void; key?: { has: () => boolean; maker?: () => AgentName | undefined; get: () => Promise<Service | null>; fetch: Fetch; shrink?: (data: Buffer, type: string) => Buffer | null } }) {
  /** later: who does what was asked while a run is at work, by the number of the ask: the AI and the account the user had picked by then. */
  let now: { agent: AgentName; stop: () => Promise<unknown>; signal?: AbortSignal; later?: Map<number, Picked> } | undefined
  let count = 0
  let past: { project: string; news: AgentNews[] } | undefined
  let asked: { project: string; asks: Promise<Asks> } | undefined
  const asksOf = (project: string) => {
    if (asked?.project !== project) {
      const mine = (asked = { project, asks: openAsks(project, (all) => o.project() === project && o.told?.(all)) })
      mine.asks.catch(() => asked === mine && (asked = undefined)) // read again the next time
    }
    return asked.asks
  }
  const log = (agent: AgentName, e: AgentEvent | TakesOver) => {
    const file = join(o.data, 'agent-log.jsonl')
    try {
      const full = (statSync(file, { throwIfNoEntry: false })?.size ?? 0) > MAX_LOG
      ;(full ? writeFileSync : appendFileSync)(file, logLine(agent, e))
    } catch (err) {
      console.error('[kapecut] could not write the Agent log:', err)
    }
  }

  handle('agent:found', () => PROGRAMS.filter((a) => findProgram(a)))
  handle('agent:news', () => (past && past.project === o.project() ? past.news : []))
  handle('agent:stop', () => now?.stop())
  handle('agent:asks', async () => {
    const project = o.project()
    return project ? asksOf(project).then((asks) => asks.all(), () => []) : [] // what cannot be read is said once something is asked
  })
  handle('agent:left', async (): Promise<Left> => {
    const project = o.project()
    if (!project || now) return null
    const [state, asks] = await Promise.all([readState(project).catch(() => null), asksOf(project).catch(() => null)])
    const film = !!state && (await scenesNow(project)).length > 0
    if (film && (state.step === 'film' || state.step === 'look')) return state.step
    return asks?.next() ? 'asks' : film && state.changed ? 'look' : null
  })
  /** The user closed the line about what is left: the film is as they want it. No file of it changes, and nothing is made by itself. */
  handle('agent:leave', async () => {
    const project = o.project()
    if (!project || now) return
    const [state, asks] = [await readState(project), await asksOf(project)]
    if (now) return
    if (asks.next()) await asks.leave()
    if (state) await putState(project, { ...state, step: state.step === 'film' ? 'left' : state.step === 'look' ? 'done' : state.step, changed: undefined })
  })
  handle('agent:dropAsk', async (_e, id: unknown) => {
    const project = o.project()
    if (project) await (await asksOf(project)).drop(Number(id))
  })
  /** What can go wrong before anything starts, in a sentence for the user. */
  const ready = (name: unknown) => {
    const agent = RUNNABLE.find((a) => a === name)
    if (!agent) throw new Error('KapeCut cannot start that AI')
    if (now) throw new Error(`${CALLED[now.agent]} is still working`)
    return found(agent)
  }
  const found = (agent: AgentName) => {
    if (agent === 'key') {
      if (!o.key?.has()) throw new Error('KapeCut has no API key for that AI. Put it in once more')
      return { agent, program: '' }
    }
    const program = findProgram(agent)
    if (!program) throw new Error(`${CALLED[agent]} is not installed on this computer`)
    return { agent, program }
  }
  /** The model for the account it works with. */
  const choice = (agent: AgentName, accounts: InUse): Choice => o.chosen?.(agent, (agent === 'agy' || agent === 'key' ? null : accounts[agent]) ?? null) ?? {}
  const settings = join(o.data, 'claude-settings.json') // there while Claude runs: it names the Project
  const webFile = join(o.data, 'claude-web.json') // as that one: where our server is, without its token
  /** Starts the program once. folder: a path without symbolic links, the only place the program may write to. What it may read: ADR 0024. accounts: those of the whole Run (ADR 0035). hands: KapeCut's own tools for it. */
  const begin = async ({ agent, program: named }: ReturnType<typeof ready>, accounts: InUse, folder: string, tmp: string, text: string, job: Job | 'study', chosen: Choice, on: (e: AgentEvent) => void, aside?: (a: AgentAside) => void, alive?: () => void, hands?: Hands): Promise<Run> => {
    const reads = (job === 'study' ? [] : o.reads).map(real)
    const hears = (e: AgentEvent) => (log(agent, e), on(e))
    if (agent === 'key') {
      hands?.begins({ free: true, hears })
      const service = await o.key!.get()
      if (service) return runKey({ service, project: folder, reads, text, job, hands: hands?.use, on: hears, aside, alive, fetch: o.key!.fetch, shrink: o.key!.shrink })
      const end: End = { kind: 'needs-sign-in', message: 'This computer did not give KapeCut your API key. Put it in once more to go on.' }
      hears(end)
      return { ended: Promise.resolve(end), stop: async () => {} }
    }
    const windows = HOST === 'win'
    const program = windows ? named : real(named) // Codex starts itself again inside its sandbox, where the links to it may not be there
    const programs = [program, ...['node', 'ffmpeg', 'ffprobe'].map((name) => findOnPath(name))]
    const can: Reach = { project: folder, tmp, reads, tools: windows ? [] : [...toolFolders(programs, homedir(), real), ...(agent === 'codex' ? sharedTools() : [])] }
    const not = (end: End): Run => (hears(end), { ended: Promise.resolve(end), stop: async () => {} })
    const version = agent === 'claude' ? '' : await versionOf(agent, program)
    // What it can be told is not known then: it is no old one, and ChatGPT would run without its limit (ADR 0024)
    if (agent !== 'claude' && !version) return not(failed(agent, 'silent'))
    const limited = agent === 'codex' && readsLimited(HOST, version, can)
    // One that can read all the user's files opens no address a page could have made it write (ADR 0037)
    hands?.begins({ free: agent !== 'codex' || limited, hears })
    const web = hands && { address: hands.address, file: webFile }
    if (agent === 'agy') {
      if (agyOld(version)) return not(failed(agent, 'old'))
      const own = agentArgs(agent, HOST, settings, job, can, chosen, web)
      agyWeb(hands ?? null)
      const [file, args] = windows ? [program, own] : ['/usr/bin/sandbox-exec', ['-p', agyWall(named, program), program, ...own]] // Windows has no such wall
      return runAgent({ agent, program: file, args, env: agentEnv(agent, process.env, tmp) as NodeJS.ProcessEnv, project: folder, cwd: tmp, text: agySays(`${await agyBegins(folder, reads, !!web)}\n\n${text}`), more: (line) => agyGoesOn(line, folder), on: hears, aside, alive })
    }
    const account = accounts[agent] ?? null
    if (agent === 'claude') {
      writeFileSync(settings, JSON.stringify(claudeSettings(HOST, can, signInNames(agent, process.env, account), !!web), null, 2))
      if (web) writeFileSync(webFile, JSON.stringify(claudeWeb(web.address)))
    }
    const env = { ...agentEnv(agent, process.env, tmp, windows ? [] : realFolders(programs, homedir(), real), account), ...effortEnv(job, chosen.effort), ...(hands && { [WEB_TOKEN]: hands.token }) } as NodeJS.ProcessEnv
    return runAgent({ agent, program, args: agentArgs(agent, HOST, settings, job, limited ? can : undefined, chosen, web), env, project: folder, text, on: hears, aside, alive })
  }
  const temp = () => real(mkdtempSync(join(tmpdir(), 'kapecut-run-')))
  const untemp = (tmp: string) => {
    try {
      for (const file of [settings, webFile]) rmSync(file, { force: true })
      agyWeb(null)
      rmSync(tmp, { recursive: true, force: true, maxRetries: 5 })
    } catch (e) {
      console.error('[kapecut] an Agent’s temp folder stays:', e)
    }
  }
  /** What must hold of the open Project before a film run. By its real path, as the sandbox and the Agent name files. */
  const place = () => {
    const open = o.project()
    if (!open) throw new Error('No Project open')
    if (o.studying?.()) throw new Error('KapeCut is still studying your video')
    // The Agent may write anywhere in the Project folder, so that folder must not contain the home folder or the app's data.
    const project = real(open)
    if ([homedir(), o.data].some((dir) => !relative(project, real(dir)) || inside(project, real(dir)))) throw new Error('This film lies loose among your other files, where your AI must not work. Make a new one with File > New project')
    return { open, project }
  }
  /** One run, as the page knows it. first: the AI it begins with. prompt: for the film; null: only what was asked for. */
  const go = (first: AgentName, { open, project }: ReturnType<typeof place>, prompt: string | null, later = new Map<number, Picked>()) => {
    let agent = first // at work now
    let tmp = temp()
    let its = first // whose temp folder that is
    const ran = new Set<AgentName>()
    const out: Spent[] = [] // those of them that are used up
    const isOut = (agent: AgentName, its: InUse) => ((s) => out.some((o) => o.agent === s.agent && o.account === s.account))(spentOf(agent, its))
    const id = ++count
    const news: AgentNews[] = []
    past = { project: open, news }
    let n = 0
    let toldAt = 0
    const numbered = (e: Unnumbered<AgentNews>) => ({ run: id, n: n++, at: (toldAt = Date.now()), agent, ...e }) as AgentNews
    // The text of the page that is being written goes in batches. A page that loads meanwhile gets all of it so far, as the last thing it hears.
    type Types = Extract<AgentAside, { kind: 'types' }>
    const keep = (told: AgentNews) => {
      if (news.at(-1)?.kind === 'types') news.pop() // it is all there: the file says it from now on
      news.push(told)
      if (news.length > KEPT) news.shift()
    }
    let batch: Types | undefined
    let soon: NodeJS.Timeout | undefined
    const flush = () => {
      clearTimeout(soon)
      soon = undefined
      if (!batch) return
      const told = numbered(batch)
      const last = news.at(-1)
      if (last?.kind === 'types') news[news.length - 1] = { ...told, ...batch, text: last.text + batch.text, ...(last.over !== undefined && { over: last.over }) }
      else news.push(told)
      batch = undefined
      o.tell(told)
    }
    const aside = (a: AgentAside) => {
      if (stop.signal.aborted) return
      if (a.kind !== 'types') {
        flush()
        const told = numbered(a)
        // A page that loads later hears when a thought began and what is said of the one at hand
        if (a.kind === 'thought' && news.at(-1)?.kind === 'thought') news[news.length - 1] = told
        else if (a.kind === 'thought' || (a.kind === 'thinks' && news.at(-1)?.kind !== 'thinks')) keep(told)
        return o.tell(told)
      }
      batch = batch ? { ...batch, text: batch.text + a.text } : a
      soon ??= setTimeout(flush, TOGETHER)
    }
    const tell = (e: Unnumbered<AgentNews>) => {
      flush()
      const told = numbered(e)
      keep(told)
      o.tell(told)
    }
    const alive = () => {
      if (Date.now() - toldAt >= ALIVE && !stop.signal.aborted) o.tell(numbered({ kind: 'alive' }))
    }
    const stop = new AbortController()
    const began = accountsNow()
    let accounts = began // other ones only for what the user asked of another account
    let chosen = choice(first, accounts)
    let took = false // the one at work went on for another, and has changed nothing yet
    let at: Run | undefined
    let hands: Hands | undefined
    const round: Work['round'] = async (job, text) => {
      stop.signal.throwIfAborted()
      // Google's program runs a hooks.json that lies where it starts, so no other AI may have written there
      if (its !== agent) untemp(tmp), (tmp = temp()), (its = agent)
      ran.add(agent)
      let said = ''
      at = await begin(found(agent), accounts, project, tmp, text, job, chosen, (e) => {
        if (e.kind === 'says') said = e.text
        if (changes(e)) took = false
        if (inner(e)) tell(e)
      }, aside, alive, hands)
      if (stop.signal.aborted) await at.stop() // stopped while it was being started
      return { end: await at.ended, said }
    }
    /** Who was picked when that was asked, unless that account is used up since. */
    const whose = (ask: number) => [later.get(ask)].find((a) => a && !isOut(a.agent, a.accounts))
    /** Has the next AI of the user's list go on for `from`. tried: those that went on for it and then could not. Resolves to those that could not when there is none. */
    const takeOver = async (from: AgentName, tried: Passed[]): Promise<Passed[] | null> => {
      stop.signal.throwIfAborted()
      const stopped = new Promise<never>((_, no) => stop.signal.addEventListener('abort', () => no(stop.signal.reason), { once: true })) // a program may take half a minute to say
      stopped.catch(() => {})
      const not = new Set([...out, ...tried].map((a) => a.agent))
      const { to, passed: others } = await nextAi({
        order: o.next?.() ?? [], ran, out: not, maker: o.key?.maker?.(),
        state: async (a) => (a === 'key' ? (o.key?.has() ? 'ready' : 'missing') : Promise.race([stateOf(a, process.env, a === 'agy' ? null : (began[a] ?? null)), stopped])),
      })
      stop.signal.throwIfAborted()
      const passed = [...tried, ...others]
      if (!to) return passed
      first = agent = to
      accounts = began
      took = true
      chosen = choice(to, accounts)
      if (now) now.agent = to
      const e = { kind: 'takes-over' as const, from, passed }
      log(to, e)
      tell(e)
      return null
    }
    const all = (async () => {
      let last: Unnumbered<AgentNews> | undefined
      const about = { about: prompt === null ? ('ask' as const) : ('film' as const) }
      try {
        const asks = await asksOf(open)
        const notes = (await readBrief(project))?.notes ?? '' // now, as the AI can write there later
        const web = await o.web?.().catch((e) => void console.error('[kapecut] The AI goes without the web:', e))
        if (web) hands = await openHands({ project, web, see: o.see?.(open), silences: o.silences?.(open), stop: stop.signal, said: () => [prompt ?? '', notes, ...asks.all().map((a) => a.text)] }).catch((e) => void console.error('[kapecut] The AI goes without KapeCut’s tools:', e))
        const works = () => work(
          { project: open, skill: o.skill, round, asks, stop: stop.signal, heard: o.heard, voice: o.voice, sounds: o.sounds, refused: o.refused, look: async (look) => (await o.page?.look(look)) ?? null, list: async () => (await o.page?.list()) ?? null, edited: () => o.edited?.(), doing: (doing, ask, says) => {
            if (ask) {
              const who = whose(ask.id) // what was picked since counts from here
              if (who) took = false
              agent = who?.agent ?? first
              accounts = who?.accounts ?? began
              chosen = choice(agent, accounts)
            }
            if (now) now.agent = agent
            tell({ kind: 'step', doing, ...(ask && { ask: ask.id, ...(ask.scene && { scene: ask.scene }) }), ...(says && { says }) })
          } },
          prompt,
        )
        let over = await works()
        let passed: Passed[] = []
        let spent: { agent: AgentName; accounts: InUse; end: End } | undefined // the last that was used up
        let tried: Passed[] = [] // went on for it, and were signed out
        // The next one begins as after a press of Go on: from the film as it is on the disk
        while (over.end.kind === 'plan-used-up' || (spent && took && over.end.kind === 'needs-sign-in')) {
          if (over.end.kind === 'plan-used-up') {
            if (!isOut(agent, accounts)) out.push(spentOf(agent, accounts))
            ;(spent = { agent, accounts, end: over.end }), (tried = [])
          } else tried.push({ agent, why: 'signed-out' })
          const none = spent!.end.kind === 'plan-used-up' && spent!.end.sure ? await takeOver(spent!.agent, tried) : []
          if (none) {
            passed = none
            ;({ agent, accounts } = spent!)
            over.end = spent!.end
            break
          }
          const { said } = over
          over = await works()
          over.said ||= said
        }
        const cannot = over.end.kind === 'plan-used-up' ? out : over.end.kind === 'failed' && over.end.reason === 'wrong-plan' ? [spentOf(agent, accounts)] : null
        last = { ...over.end, ...(o.skill && { ...about, ...(over.said && { said: over.said }), ...(over.faults.length && { faults: over.faults }), ...(over.unchecked && { unchecked: true as const }) }), ...(cannot && { spent: cannot }), ...(passed.length && { passed }) }
      } catch (e) {
        if (!stop.signal.aborted) {
          console.error('[kapecut] The run ended:', e)
          last = failed(agent, 'crashed', scrub(e instanceof Error ? e.message : String(e)).slice(0, 300))
        }
      }
      await hands?.close().catch((e) => console.error('[kapecut] The web could not be closed:', e))
      untemp(tmp)
      now = undefined
      last ??= STOPPED(agent)
      news.splice(0, news.length, ...news.filter((e) => e.kind !== 'thought')) // what it thought is not kept
      tell(last)
      // One that was asked for in the very moment the run ended would wait for nothing.
      const next = last.kind === 'done' && (await asksOf(open)).next()
      if (next && !now && o.project() === open) go(whose(next.id)?.agent ?? agent, { open, project }, null, new Map([...later].filter(([, a]) => !isOut(a.agent, a.accounts))))
    })()
    now = { agent, later, signal: stop.signal, stop: async () => (stop.abort(), await at?.stop(), await all) }
    tell({ kind: 'started' })
  }
  handle('agent:start', (_e, name: unknown, text: unknown) => {
    if (!RUNNABLE.some((a) => a === name)) throw new Error('KapeCut cannot start that AI')
    if (typeof text !== 'string' || !text.trim() || text.length > MAX_TEXT) throw new Error('Nothing to do, or too much text')
    const where = place()
    go(ready(name).agent, where, text)
  })
  /** Keeps what the user asks for, then has the AI do it: now, or once it is done with what it is at. */
  handle('agent:ask', async (_e, name: unknown, text: unknown, scene: unknown, sceneTime: unknown, picked: unknown): Promise<'now' | 'waits'> => {
    if (typeof text !== 'string' || !text.trim()) throw new Error('Write what you want changed first')
    if (text.length > MAX_ASK) throw new Error('That is too long. Ask for one thing at a time')
    const where = place()
    const who = now ? null : ready(name)
    const asks = await asksOf(where.open)
    const cut = (said: unknown) => (typeof said === 'string' ? said.slice(0, 300) : '')
    // The same once more while it waits, say a button pressed twice, is one request.
    const twin = asks.all().find((a) => a.state === 'waiting' && a.text === text.trim() && a.scene === (cut(scene) || undefined) && a.picked === (cut(picked) || undefined))
    const kept = twin ? Promise.resolve() : asks.add({ text: text.trim(), ...(cut(scene) && { scene: cut(scene), ...(Number.isFinite(sceneTime) && { sceneTime: Math.round(Number(sceneTime) * 100) / 100 }) }), ...(cut(picked) && { picked: cut(picked) }) })
    const agent = RUNNABLE.find((a) => a === name)
    if (agent) now?.later?.set((twin ?? asks.all().at(-1)!).id, { agent, accounts: { ...accountsNow() } })
    await kept
    if (now || !who) {
      if (!now && who === null) go(ready(name).agent, where, null) // the one it waited for ended meanwhile
      return 'waits'
    }
    go(who.agent, where, null)
    return 'now'
  })

  const stop = async () => {
    await now?.stop()
  }
  return {
    busy: () => !!now,
    /** The name of the Agent at work, as the user knows it. */
    working: () => now && CALLED[now.agent],
    /** Aborted once the user stops the run at work. */
    stopping: () => now?.signal,
    ready,
    /** A run for the study of a video (#117), in a folder made for it, outside the Project. The page hears nothing of it as a run: no film comes of it. accounts: those the study began with. */
    study: (agent: AgentName, accounts: InUse, folder: string, text: string, on: (e: AgentEvent) => void): { ended: Promise<End> } => {
      const tmp = temp()
      const stop = new AbortController()
      const run = begin(ready(agent), accounts, real(folder), tmp, text, 'study', choice(agent, accounts), on)
      const ended = run
        .then(async (r) => (stop.signal.aborted && (await r.stop()), r.ended))
        .catch((e) => (console.error('[kapecut] The study could not start:', e), failed(agent, 'crashed')))
        .then((end) => (untemp(tmp), (now = undefined), end))
      now = { agent, stop: async () => (stop.abort(), await (await run.catch(() => null))?.stop(), await ended) }
      return { ended }
    },
    /** Ends the run, for good, and all it started. */
    stop,
    /** Before the Project closes: true when nothing is at work, or the user said it may end and it did. */
    leave: async () => {
      if (now && !(await o.ask(CALLED[now.agent]))) return false
      await stop()
      return true
    },
  }
}
