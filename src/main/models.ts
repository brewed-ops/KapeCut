import { basename } from 'node:path'
import { endAll } from './agent-run'
import { itsEnv, launchLine, type AgentName, type Choice, type ProgramName } from './agents'
import { run, type Env } from './connect'
import { findProgram } from './setup-checks'
import { HOST } from './terminal'

// Which models an account may use, and how hard each can think (ADR 0036). Each program says so itself: no name of a model is written in KapeCut,
// so a new one is there the day its maker brings it. Asking uses nothing of the plan.

/** efforts: how hard it can be told to think, as its maker calls it. effort: the one it has when none was picked. auto: the one that works when no model was picked. */
export type Model = { id: string; name: string; efforts: string[]; effort?: string; auto?: true; /** How it differs, for the services KapeCut names. */ says?: string }
/** Of the AI in use. chosen: what the user picked, {} for nothing. */
export type Models = { agent: AgentName | null; models: Model[]; chosen: Choice }

const obj = (o: unknown) => (o && typeof o === 'object' ? (o as Record<string, any>) : {})
const list = (o: unknown): any[] => (Array.isArray(o) ? o : [])
const ID = /^[A-Za-z0-9][\w.:/[\]-]{0,99}$/ // it goes on a command line
const EFFORT = /^[a-z]{2,20}$/
const NOT_EFFORT = 'persistent' // Codex goes on working by itself with it, and a Run is to end
const efforts = (all: unknown[]) => all.filter((e): e is string => typeof e === 'string' && EFFORT.test(e) && e !== NOT_EFFORT)
const fits = (m: Model) => ID.test(m.id) && !!m.name && m.name.length <= 60

/** From Claude's answer to `initialize`. Its first row is no model but the one it takes by itself. */
export function claudeModels(answer: unknown): Model[] {
  const all = list(obj(answer).models).map(obj)
  const own = all.find((m) => m.value === 'default')?.resolvedModel
  const seen = new Set<string>()
  return all.flatMap((m): Model[] => {
    // By its full name: a short one, `opus`, is another model once a newer one is out
    const id = String(/\[/.test(m.value) ? m.value : (m.resolvedModel ?? m.value))
    if (m.value === 'default' || seen.has(id)) return []
    seen.add(id)
    const can = m.supportsEffort ? efforts(list(m.supportedEffortLevels)) : []
    const model: Model = { id, name: String(m.displayName ?? ''), efforts: can, ...(can.includes('medium') && { effort: 'medium' }), ...(id === own && { auto: true }) } // medium: effortEnv
    return fits(model) ? [model] : []
  })
}
/** From Codex's answer to `model/list`. */
export const codexModels = (result: unknown): Model[] =>
  list(obj(result).data).map(obj).flatMap((m): Model[] => {
    const can = efforts(list(m.supportedReasoningEfforts).map((e) => obj(e).reasoningEffort))
    const model: Model = { id: String(m.model ?? m.id), name: String(m.displayName ?? ''), efforts: can, ...(can.includes(m.defaultReasoningEffort) && { effort: m.defaultReasoningEffort }), ...(m.isDefault === true && { auto: true }) }
    return m.hidden === true || !fits(model) ? [] : [model]
  })
/** From `agy models`: a line for each model and effort, `gemini-x-high<tab>Gemini X (High)`. Which one it takes by itself it does not say. */
export function agyModels(out: string): Model[] {
  const found = new Map<string, Model>()
  for (const line of out.split(/\r?\n/)) {
    const [whole, says] = line.split('\t')
    if (!says) continue
    const [, name, how] = /^(.*?)(?: \(([A-Za-z]+)\))?$/.exec(says.trim())!
    const effort = how?.toLowerCase()
    const id = effort && whole.endsWith(`-${effort}`) ? whole.slice(0, -effort.length - 1) : whole
    const model = found.get(id) ?? { id, name: id === whole ? says.trim() : name, efforts: [] }
    if (id !== whole) model.efforts.push(...efforts([effort])), (model.effort ??= model.efforts[0])
    if (fits(model)) found.set(id, model)
  }
  return [...found.values()]
}

const PAGES = 20 // at most, of a list that never ends
/** Asks the program itself. [] when it is not there, is too old to say or did not answer in time. Never rejects. folder: of which account, the one in use when not given. */
export async function modelsOf(agent: ProgramName, env: Env = process.env, folder?: string | null, patience = 20_000): Promise<Model[]> {
  const program = findProgram(agent, env)
  if (!program) return []
  let found: Model[] = []
  let rest = ''
  const send = (message: object) => asked.child()?.stdin?.write(`${JSON.stringify(message)}\n`)
  const hear = (text: string) => {
    const lines = (rest + text).split('\n')
    rest = lines.pop()!
    for (const line of lines) {
      let said: Record<string, any> = {}
      try {
        said = obj(JSON.parse(line))
      } catch {} // a word on stderr
      if (agent === 'claude' && said.type === 'control_response') (found = claudeModels(obj(said.response).response)), void endAll(asked.child())
      if (agent === 'codex' && said.id === 0) send({ method: 'initialized' }), send({ method: 'model/list', id: 1, params: {} })
      if (agent === 'codex' && said.id >= 1) {
        found.push(...codexModels(said.result))
        const next = obj(said.result).nextCursor // a long list comes in pages
        if (typeof next === 'string' && next && said.id < PAGES) send({ method: 'model/list', id: said.id + 1, params: { cursor: next } })
        else void endAll(asked.child())
      }
    }
  }
  const args = {
    claude: ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--setting-sources', '', '--strict-mcp-config', '--disable-slash-commands', '--no-chrome'],
    codex: ['app-server'],
    agy: ['models'],
  }[agent]
  const talks = agent !== 'agy'
  const asked = run(launchLine(program, args, HOST, env), itsEnv(agent, env, folder), talks ? 'pipe' : 'ignore', talks ? hear : undefined)
  if (agent === 'claude') send({ type: 'control_request', request_id: '1', request: { subtype: 'initialize' } })
  if (agent === 'codex') send({ method: 'initialize', id: 0, params: { clientInfo: { name: 'kapecut', title: 'KapeCut', version: '1' } } })
  const late = setTimeout(() => void endAll(asked.child()), patience)
  const { out } = await asked.ended
  clearTimeout(late)
  return talks ? found : agyModels(out)
}

const KEPT = 10 * 60_000 // ms
/** What the user picked for each account, and what each may pick from. saved, save: the picks in Settings. */
export function modelChoices(o: { saved: () => Record<string, Choice>; save: (all: Record<string, Choice>) => Promise<unknown>; folder: (agent: ProgramName) => string | null; ask?: typeof modelsOf; /** The model of the API key: which there are, and another one with the same key. */ key?: { all: () => Pick<Models, 'models' | 'chosen'>; use: (model: string) => Promise<void> } }) {
  const keyOf = (agent: ProgramName, folder: string | null) => (folder ? `${agent}:${basename(folder)}` : agent) // a plan has models of its own
  const known = new Map<string, { at: number; models: Promise<Model[]> }>()
  const models = (agent: ProgramName, folder: string | null) => {
    const key = keyOf(agent, folder)
    const last = known.get(key)
    if (last && Date.now() - last.at < KEPT) return last.models
    const asked = (o.ask ?? modelsOf)(agent, process.env, folder)
    known.set(key, { at: Date.now(), models: asked })
    void asked.then((m) => m.length || known.delete(key))
    return asked
  }
  /** What a Run of it is told. */
  const chosen = (agent: AgentName, folder: string | null): Choice => (agent === 'key' ? {} : (o.saved()[keyOf(agent, folder)] ?? {}))
  return {
    chosen,
    async all(agent: AgentName | null): Promise<Models> {
      if (agent === 'key' && o.key) return { agent, ...o.key.all() }
      if (!agent || agent === 'key') return { agent, models: [], chosen: {} }
      const folder = o.folder(agent)
      return { agent, models: await models(agent, folder), chosen: chosen(agent, folder) }
    },
    /** model, effort: null for what KapeCut and the program take by themselves. Only what the account has is kept. */
    async choose(agent: unknown, model: unknown, effort: unknown): Promise<Models> {
      if (agent === 'key' && o.key) {
        if (!o.key.all().models.some((m) => m.id === model)) throw new Error('KapeCut does not know that model of this service')
        await o.key.use(model as string)
        return this.all('key')
      }
      const its = (['claude', 'codex', 'agy'] as const).find((a) => a === agent)
      if (!its) throw new Error('That AI has no models to pick from')
      const folder = o.folder(its)
      const all = await models(its, folder)
      const picked = model === null ? undefined : all.find((m) => m.id === model)
      if (model !== null && !picked) throw new Error('This account does not have that model')
      const of = picked ?? all.find((m) => m.auto)
      if (effort !== null && !of?.efforts.includes(effort as string)) throw new Error('That model does not have that effort')
      const how = effort === null ? (its === 'agy' ? picked?.effort : undefined) : (effort as string) // Google's has no model without one
      const next: Choice = { ...(picked && { model: picked.id }), ...(how && { effort: how }) }
      const { [keyOf(its, folder)]: _was, ...rest } = o.saved()
      await o.save(next.model || next.effort ? { ...rest, [keyOf(its, folder)]: next } : rest)
      return this.all(its)
    },
  }
}
export type ModelChoices = ReturnType<typeof modelChoices>

/** As kept in Settings. */
export const readChoices = (all: unknown): Record<string, Choice> =>
  Object.fromEntries(
    Object.entries(obj(all)).flatMap(([key, c]) => {
      const { model, effort } = obj(c)
      const kept: Choice = { ...(ID.test(model) && { model }), ...(EFFORT.test(effort) && { effort }) }
      return /^(claude|codex|agy)(:[0-9a-f-]{36})?$/.test(key) && (kept.model || kept.effort) ? [[key, kept]] : []
    }),
  )
