import type { ProgramName } from '../../main/agents'

// The services KapeCut works with by the user's own API key (ADR 0028). Each address, model and page is from the maker's own pages, read on
// 2026-12-31; look again before a release:
// - DeepSeek: api-docs.deepseek.com/quick_start/pricing and /guides/vision. Of its models only the first sees pictures.
// - Gemini: aistudio.google.com/docs/openai, /docs/models and /docs/pricing (the first two have free use, and what Google does with that)
// - OpenRouter: openrouter.ai/docs/api_reference. The model is a name of its own that always means the newest of its kind.
// - Grok: docs.grok.com/developers/models
// - Qwen: alibabacloud.com/help/en/model-studio, /models, /text-generation-model (both see pictures and use tools), /model-pricing and /new-free-quota (Singapore only).
//   A workspace has an address of its own too; this one needs no name of it and works as usual, says their page.

/** models: the first is the one to begin with. says: how it differs, where there are two. blind: it cannot look at pictures. */
type Told = { id: string; name: string; address: string; models: { id: string; says?: string; blind?: true }[]; keys: string; pays: string }
export const SERVICES = [
  { id: 'deepseek', name: 'DeepSeek', address: 'https://api.deepseek.com', models: [{ id: 'deepseek-flash', says: 'Sees pictures, costs little' }, { id: 'deepseek-v4-pro', says: 'Thinks harder, cannot see pictures', blind: true }], keys: 'https://platform.deepseek.com/api_keys', pays: 'What it does is paid per use, to DeepSeek.' },
  { id: 'gemini', name: 'Gemini', address: 'https://generativelanguage.googleapis.com/v1beta/openai', models: [{ id: 'gemini-helium', says: 'Quick, with some free use' }, { id: 'gemini-4-hydrogen', says: 'Everyday, some free use' }, { id: 'gemini-4-neon', says: 'Stronger, paid' }, { id: 'gemini-4-carbon', says: 'Strongest, paid' }], keys: 'https://aistudio.google.com/apikey', pays: 'A key is free to make and has some free use, in which Google may use what you send to improve its products. Beyond that it is paid per use, to Google.' },
  { id: 'openrouter', name: 'OpenRouter', address: 'https://openrouter.ai/api/v1', models: [{ id: '~anthropic/claude-sonnet-latest', says: 'Claude' }, { id: 'qwen/qwen4-max', says: 'Qwen' }], keys: 'https://openrouter.ai/keys', pays: 'Many AIs with one key. What they do is paid per use, to OpenRouter.' },
  { id: 'grok', name: 'Grok', address: 'https://api.grok.com/v1', models: [{ id: 'grok-4.7' }], keys: 'https://console.x.ai/team/default/api-keys', pays: 'What it does is paid per use, to xAI.' },
  { id: 'qwen', name: 'Qwen', address: 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1', models: [{ id: 'qwen4-max', says: 'Strongest' }, { id: 'qwen3.8-flash', says: 'Quick, costs little' }], keys: 'https://modelstudio.console.alibabacloud.com/ap-southeast-1/model/settings/api-key', pays: 'From Alibaba Cloud. Make the key in the Singapore region. A new account has some free use for 90 days, then it is paid per use.' },
  { id: 'other', name: 'Another one', address: '', models: [], keys: '', pays: 'What it does may be paid per use, to that service. One on this computer, like Ollama or LM Studio, needs no key.' },
] as const satisfies Told[]
/** Speaks a film (ADR 0030), and is no AI that makes one: its key is a second one, typed in the same window. Read at elevenlabs.io on 2026-12-31. */
const SPEAKS = { id: 'elevenlabs', name: 'ElevenLabs', address: 'https://api.elevenlabs.io', models: [{ id: 'voice' }], keys: 'https://elevenlabs.io/app/developers/api-keys', pays: 'Let the key read voices and the account, and use text to speech. What a film says is taken from the characters of your account there.' } as const satisfies Told
export type ServiceId = (typeof SERVICES)[number]['id'] | 'elevenlabs'
export const serviceOf = (id: unknown): (Told & { id: ServiceId }) | undefined => [...SERVICES, SPEAKS].find((s) => s.id === id)

/** What the page may know of the key that is kept: never the key. address: where it is used. sees: whether the model can look at pictures. kept: false when it goes with KapeCut's end. maker: see makerOf. */
export type KeyInfo = { service: ServiceId; name: string; address: string; model: string; sees: boolean; kept: boolean; maker?: ProgramName }
/** The program of the same maker as the model a key reaches, when KapeCut starts one of it (ADR 0042). By the address and the name of the model, so rather once too often: gpt-oss alone is a model anybody runs. */
export function makerOf({ service, address, model }: { service: ServiceId; address: string; model: string }): ProgramName | undefined {
  if (service === 'gemini') return 'agy'
  const words = `${URL.parse(address)?.hostname} ${model}`
  return /anthropic|claude/i.test(words) ? 'claude' : /openai|codex|chatgpt|\bgpt-(?!oss)|\bo[1-9]\b/i.test(words) ? 'codex' : /google|gemini/i.test(words) ? 'agy' : undefined
}
/** Those whose maker documents how it says that credit or the use of the day is over (usedUp in main/key/chat.ts). */
export const SAYS_USED_UP: readonly ServiceId[] = ['deepseek', 'gemini', 'openrouter', 'qwen']
/** Why a key was not taken. address: not one it may be sent to. may: it is a key, but not for this. unknown: anything else the service said no to. */
export type KeyProblem = 'may' | 'key' | 'credit' | 'limit' | 'model' | 'tools' | 'busy' | 'offline' | 'address' | 'unknown'
