import type { KeyProblem, ServiceId } from '../../renderer/connect/services'
import type { Service } from './store'

// One question to a chat completions service, and its answer as it comes (ADR 0028). Whatever a service sends along with its answer that is not
// known here goes back to it as it was: some need their model's thoughts returned between the calls of a tool, each under a name of its own.

type Any = Record<string, any>
export type Message = Any & { role: string }
export type Call = Any & { id: string; function: { name: string; arguments: string } }
export type Answer = { message: Message & { content: string | null; tool_calls?: Call[] }; finish: string; /** Tokens it read and wrote, 0 when it does not say. */ tokens: number }
export type Fetch = (url: string, init: RequestInit) => Promise<Response>

/** why: also `long`, more than the model can hold, and `pictures`, it cannot look at any. words, status: the service's own. */
export class Refused extends Error {
  constructor(readonly why: KeyProblem | 'long' | 'pictures', readonly words = '', readonly status = 0) {
    super(why)
  }
}

const PAUSES = [2, 4, 8, 15, 30, 30, 60, 60] // s between tries
const MOST_WAIT = 5 * 60 // s a service may ask us to wait
const SILENCE = 5 * 60_000 // ms without a byte: a model may think for minutes, and some say nothing meanwhile

const obj = (v: unknown): Any => (v && typeof v === 'object' ? v : {})
const str = (v: unknown) => (typeof v === 'string' ? v : '')

/** What an error answer says: makers wrap it in different ways, Google in a list, xAI as a bare text. */
export function wordsOf(body: string): string {
  try {
    const json = JSON.parse(body)
    const { error, code, message } = obj(Array.isArray(json) ? json[0] : json)
    const { message: says, metadata, status, code: kind, details } = obj(error)
    // Which of its limits it was, Google says only there: the one of a minute and the one of the day have the same message
    const limits = (Array.isArray(details) ? details : []).flatMap((d) => (Array.isArray(obj(d).violations) ? obj(d).violations : [])).map((v: unknown) => str(obj(v).quotaId))
    return [str(error) || str(says) || str(message), ...limits, str(kind), str(status), str(code), metadata ? JSON.stringify(metadata) : ''].filter(Boolean).join(' ').slice(0, 2000)
  } catch {
    return body.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 2000)
  }
}

/** Its words name a limit of the day: waiting some minutes is no help. */
export const ofTheDay = (words: string) => /per.?day|daily/i.test(words)

const FREE_IS_OVER = /AllocationQuota\.FreeTierOnly/ // Qwen's
/** Whether its credit or its use of the day is over for certain: only as the maker's own pages say it (ADR 0042, read on 2027-01-01). Those of SAYS_USED_UP: Grok's name no answer for it, and of a service of the user's own nobody knows. */
export function usedUp(service: ServiceId, { why, words, status }: Refused) {
  if (service === 'qwen') return FREE_IS_OVER.test(words) // its insufficient_quota is also too much in one minute
  if (service === 'openrouter') return status === 402 && !/in_flight|weight_exceeds|guardrail/.test(words) // these come with credit left
  if (service === 'gemini') return status === 402 || (why === 'limit' && ofTheDay(words))
  return service === 'deepseek' && status === 402
}

/** Why a service said no, by its status and its words: a wrong key is a 401 at some and a 400 at others. */
export function whyRefused(status: number, words: string): Refused['why'] {
  if (status === 401) return 'key'
  if (status === 402 || FREE_IS_OVER.test(words) || /insufficient.{0,20}(balance|credit|quota|funds)|out of credit|credits?\b.{0,40}(deplet|exhaust|too low|used up)/i.test(words)) return 'credit'
  if (status === 429) return ofTheDay(words) ? 'limit' : 'busy'
  if (status >= 500 || status === 408 || status === 425) return 'busy'
  if (status === 413 || /context.{0,20}(length|window|size)|(prompt|input|request|message)s?.{0,30}too (long|large)|exceed.{0,60}(token|context)|too many tokens/i.test(words)) return 'long'
  if (/(api|provided|valid|incorrect|leaked).{0,12}\bkey\b|authenticat|unauthori[sz]ed/i.test(words)) return 'key'
  if (/\btools?\b|function.?call/i.test(words) && /support|endpoints|not (available|allowed|enabled)/i.test(words)) return 'tools'
  if (/image|vision|multimodal|picture/i.test(words)) return 'pictures'
  if (status === 404 || /model.{0,80}(not (found|exist|available|supported)|does not exist|unknown|invalid)|(invalid|unknown|no such) model|no endpoints/i.test(words)) return 'model'
  return 'unknown'
}

export const headersOf = (s: Pick<Service, 'key'>) => ({ 'content-type': 'application/json', ...(s.key && { authorization: `Bearer ${s.key}` }) })

/** Puts the pieces of an answer together. tell: hears them in the shape of Claude's stream, which agents.ts reads. */
function gather(tell: (event: Any) => void) {
  const message: Any = { role: 'assistant', content: '' }
  const calls: Any[] = []
  const places = new Map<number, number>() // the call that an index stands for now
  let [finish, tokens, thinking] = ['', 0, false]
  const delta = (index: number, delta: Any) => tell({ type: 'content_block_delta', index, delta })
  const stop = () => {
    if (thinking) tell({ type: 'content_block_stop', index: 0 })
    thinking = false
  }
  const join = (into: Any, more: Any, but: string[]) => {
    for (const [name, v] of Object.entries(more)) {
      if (but.includes(name) || v === null || v === undefined) continue
      if (typeof v === 'string' && typeof into[name] === 'string') into[name] += v
      else if (Array.isArray(v) && Array.isArray(into[name])) into[name].push(...v)
      else if (typeof v === 'object' && !Array.isArray(v)) into[name] = { ...obj(into[name]), ...v }
      else into[name] = v
    }
  }
  const call = (c: Any) => {
    const indexed = Number.isInteger(c.index)
    let at = (indexed ? places.get(c.index) : c.id ? calls.findIndex((x) => x.id === c.id) : calls.length - 1) ?? -1
    // Some give each call the same index: a new id with a name is a new call
    if (at < 0 || (c.id && calls[at].id && c.id !== calls[at].id && obj(c.function).name)) at = calls.length
    if (indexed) places.set(c.index, at)
    const mine = (calls[at] ??= { id: '', type: 'function', function: { name: '', arguments: '' } })
    if (c.id) mine.id = c.id
    join(mine, c, ['index', 'id', 'type', 'function'])
    const { name, arguments: more, ...rest } = obj(c.function)
    join(mine.function, rest, [])
    if (name && !mine.function.name) {
      mine.function.name = name
      stop()
      tell({ type: 'content_block_start', index: at + 1, content_block: { type: 'tool_use', name } })
    }
    if (str(more)) (mine.function.arguments += more), delta(at + 1, { type: 'input_json_delta', partial_json: more })
  }
  return {
    chunk: (json: Any) => {
      if (json.usage) tokens = (Number(json.usage.prompt_tokens) || 0) + (Number(json.usage.completion_tokens) || 0)
      const choice = obj(json.choices?.[0])
      const d = obj(choice.delta)
      const thought = str(d.reasoning_content) || str(d.reasoning)
      if (thought) {
        if (!thinking) tell({ type: 'content_block_start', index: 0, content_block: { type: 'thinking' } })
        thinking = true
        delta(0, { type: 'thinking_delta', thinking: thought })
      }
      message.content += str(d.content)
      join(message, d, ['role', 'content', 'tool_calls'])
      for (const c of Array.isArray(d.tool_calls) ? d.tool_calls : []) call(obj(c))
      if (choice.finish_reason) finish = String(choice.finish_reason)
    },
    done: (): Answer => {
      stop()
      const made = calls.filter((c) => c.function.name).map((c, i) => ({ ...c, id: c.id || `call_${i}` }))
      return { message: { ...message, content: message.content || (made.length ? null : ''), ...(made.length && { tool_calls: made }) } as Answer['message'], finish, tokens }
    },
  }
}

/**
 * Asks once, and again by itself when the service is busy or cannot be reached. Throws Refused, or what the signal was aborted with. tell: the answer as it comes;
 * waits: it will try again; heard: anything came. pause: ms, for the tests.
 */
export async function ask(o: { service: Service; body: Any; fetch: Fetch; signal: AbortSignal; tell?: (event: Any) => void; waits?: (why: 'offline' | 'busy') => void; heard?: () => void; tries?: number; pause?: (ms: number) => Promise<unknown>; silence?: number }): Promise<Answer> {
  const pause = o.pause ?? ((ms) => new Promise<void>((done) => {
    const over = () => (clearTimeout(timer), o.signal.removeEventListener('abort', over), done())
    const timer = setTimeout(over, ms)
    o.signal.addEventListener('abort', over)
  }))
  for (let i = 0; ; i++) {
    o.signal.throwIfAborted()
    let wait = PAUSES[i]
    try {
      return await once((s) => (wait = s))
    } catch (e) {
      o.signal.throwIfAborted()
      const no = e instanceof Refused ? e : new Refused('offline')
      if ((no.why !== 'busy' && no.why !== 'offline') || i >= Math.min(o.tries ?? Infinity, PAUSES.length)) throw no
      if (wait > MOST_WAIT) throw new Refused('limit', no.words, no.status)
      o.waits?.(no.why)
      await pause(wait * 1000)
    }
  }

  async function once(later: (s: number) => void): Promise<Answer> {
    const quiet = new AbortController()
    let timer: NodeJS.Timeout | undefined
    const heard = () => {
      clearTimeout(timer)
      timer = setTimeout(() => quiet.abort(), o.silence ?? SILENCE)
    }
    heard()
    try {
      // redirect: the key goes to this address and no other
      const r = await o.fetch(`${o.service.address}/chat/completions`, { method: 'POST', redirect: 'error', headers: headersOf(o.service), signal: AbortSignal.any([o.signal, quiet.signal]), body: JSON.stringify({ model: o.service.model, stream: true, stream_options: { include_usage: true }, ...o.body }) })
      if (!r.ok || !r.body) {
        const words = wordsOf(await r.text())
        const after = Number(r.headers.get('retry-after'))
        if (after > 0) later(after)
        throw new Refused(whyRefused(r.status, words), words, r.status)
      }
      o.tell?.({ type: 'message_start' })
      const all = gather(o.tell ?? (() => {}))
      const decoder = new TextDecoder()
      let rest = ''
      const line = (text: string) => {
        const data = /^data: ?(.*)/.exec(text.trimEnd())?.[1]
        if (!data || data === '[DONE]') return
        let json: Any
        try {
          json = obj(JSON.parse(data))
        } catch {
          return // not one of its answers
        }
        // Some find out too late: the answer had begun
        const late = Number(obj(json.error).code) || 500
        if (json.error) throw new Refused(whyRefused(late, wordsOf(data)), wordsOf(data), late)
        all.chunk(json)
      }
      const reader = r.body.getReader()
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        heard()
        o.heard?.()
        const lines = (rest + decoder.decode(value, { stream: true })).split('\n')
        rest = lines.pop()!
        lines.forEach(line)
      }
      line(rest)
      const answer = all.done()
      if (!answer.finish) throw new Refused('offline') // cut off in the middle
      if (['error', 'aborted', 'insufficient_system_resource'].includes(answer.finish)) throw new Refused('busy')
      return answer
    } finally {
      clearTimeout(timer)
    }
  }
}

// 64 x 64, all red
const RED = 'iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAIAAAAlC+aJAAAAS0lEQVR42u3PQQkAAAgAsetfWiP4FgYrsKZeS0BAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEDgsqnc8OJg6Ln3AAAAAElFTkSuQmCC'

/** Tries a key with a tiny question: whether the service takes it, knows the model and lets it use tools. sees: whether that model does, null when nobody knows, then a second one finds out. Throws Refused. */
export async function tryKey(service: Service, tools: unknown[], sees: boolean | null, fetch: Fetch, signal: AbortSignal): Promise<{ sees: boolean }> {
  const o = { service, fetch, signal, tries: 1, silence: 90_000 }
  await ask({ ...o, body: { tools, messages: [{ role: 'user', content: 'Answer with the word yes and use no tool.' }] } })
  if (sees !== null) return { sees }
  // Without tools: with them one that sees was found to answer something else now and then
  const content = [{ type: 'text', text: 'Which colour is this picture? Answer with one word.' }, { type: 'image_url', image_url: { url: `data:image/png;base64,${RED}` } }]
  const answer = await ask({ ...o, body: { messages: [{ role: 'user', content }] } }).catch((e) => {
    if (e instanceof Refused && ['pictures', 'unknown', 'model', 'long'].includes(e.why)) return null
    throw e
  })
  return { sees: /\bred\b/i.test(answer?.message.content ?? '') }
}
