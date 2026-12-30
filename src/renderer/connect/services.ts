// The services KapeCut works with by the user's own API key (ADR 0028). Each address, model and page is from the maker's own pages, read on
// 2026-12-31; look again before a release:
// - DeepSeek: api-docs.deepseek.com/quick_start/pricing and /guides/vision. Of its models only the first sees pictures.
// - Gemini: aistudio.google.com/docs/openai, /docs/models and /docs/pricing (only the first has free use, and what Google does with that)
// - OpenRouter: openrouter.ai/docs/api_reference. The model is a name of its own that always means the newest of its kind.
// - Grok: docs.grok.com/developers/models

/** models: the first is the one to begin with. says: how it differs, where there are two. blind: it cannot look at pictures. */
type Told = { id: string; name: string; address: string; models: { id: string; says?: string; blind?: true }[]; keys: string; pays: string }
export const SERVICES = [
  { id: 'deepseek', name: 'DeepSeek', address: 'https://api.deepseek.com', models: [{ id: 'deepseek-flash', says: 'Sees pictures, costs little' }, { id: 'deepseek-v4-pro', says: 'Thinks harder, cannot see pictures', blind: true }], keys: 'https://platform.deepseek.com/api_keys', pays: 'What it does is paid per use, to DeepSeek.' },
  { id: 'gemini', name: 'Gemini', address: 'https://generativelanguage.googleapis.com/v1beta/openai', models: [{ id: 'gemini-helium', says: 'Quick, with some free use' }, { id: 'gemini-4-neon', says: 'Stronger, paid from the start' }], keys: 'https://aistudio.google.com/apikey', pays: 'A key is free to make and has some free use, in which Google may use what you send to improve its products. Beyond that it is paid per use, to Google.' },
  { id: 'openrouter', name: 'OpenRouter', address: 'https://openrouter.ai/api/v1', models: [{ id: '~anthropic/claude-sonnet-latest' }], keys: 'https://openrouter.ai/keys', pays: 'Many AIs with one key. What they do is paid per use, to OpenRouter.' },
  { id: 'grok', name: 'Grok', address: 'https://api.grok.com/v1', models: [{ id: 'grok-4.7' }], keys: 'https://console.x.ai/team/default/api-keys', pays: 'What it does is paid per use, to xAI.' },
  { id: 'other', name: 'Another one', address: '', models: [], keys: '', pays: 'What it does may be paid per use, to that service. One on this computer, like Ollama or LM Studio, needs no key.' },
] as const satisfies Told[]
export type ServiceId = (typeof SERVICES)[number]['id']
export const serviceOf = (id: unknown): (Told & { id: ServiceId }) | undefined => SERVICES.find((s) => s.id === id)

/** What the page may know of the key that is kept: never the key. sees: whether the model can look at pictures. kept: false when it goes with KapeCut's end. */
export type KeyInfo = { service: ServiceId; name: string; model: string; sees: boolean; kept: boolean }
/** Why a key was not taken. address: not one it may be sent to. unknown: anything else the service said no to. */
export type KeyProblem = 'key' | 'credit' | 'limit' | 'model' | 'tools' | 'busy' | 'offline' | 'address' | 'unknown'
