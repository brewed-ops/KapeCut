import { expect, test } from 'vitest'
import type { Choice } from './agents'
import { agentArgs, effortEnv, meaning } from './agents'
import { agyModels, claudeModels, codexModels, modelChoices, readChoices, type Model } from './models'

// ADR 0036. The answers are as the programs gave them on 2026-12-31, shortened.
const LEVELS = ['low', 'medium', 'high', 'xhigh', 'max']
const claude = { models: [
  { value: 'default', resolvedModel: 'claude-opus-5-6', displayName: 'Default (recommended)', supportsEffort: true, supportedEffortLevels: LEVELS },
  { value: 'opus', resolvedModel: 'claude-opus-5-6', displayName: 'Opus 5.6', supportsEffort: true, supportedEffortLevels: LEVELS },
  { value: 'haiku', resolvedModel: 'claude-haiku-5-5', displayName: 'Haiku 5.5', supportsEffort: true, supportedEffortLevels: LEVELS },
  { value: 'claude-haiku-4-5-20251001', resolvedModel: 'claude-haiku-4-5-20251001', displayName: 'Haiku 4.5' },
  { value: '--dangerously', displayName: 'No' },
] }

test('Claude: each model by its full name, and which one it takes by itself', () => {
  expect(claudeModels(claude)).toEqual([
    { id: 'claude-opus-5-6', name: 'Opus 5.6', efforts: LEVELS, effort: 'medium', auto: true },
    { id: 'claude-haiku-5-5', name: 'Haiku 5.5', efforts: LEVELS, effort: 'medium' },
    { id: 'claude-haiku-4-5-20251001', name: 'Haiku 4.5', efforts: [] },
  ])
  expect(claudeModels(null)).toEqual([])
})
test('ChatGPT: none it hides, and no effort that never ends', () => {
  const data = [
    { model: 'gpt-6.3-astra', displayName: 'GPT-6.3-Astra', hidden: false, isDefault: true, defaultReasoningEffort: 'medium', supportedReasoningEfforts: ['low', 'medium', 'ultra', 'persistent'].map((reasoningEffort) => ({ reasoningEffort })) },
    { model: 'gpt-reserve', displayName: 'GPT-Reserve', hidden: true },
  ]
  expect(codexModels({ data })).toEqual([{ id: 'gpt-6.3-astra', name: 'GPT-6.3-Astra', efforts: ['low', 'medium', 'ultra'], effort: 'medium', auto: true }])
})
test('Google: one model for all its efforts, the first of them its own', () => {
  expect(agyModels('Fetching available models...\ngemini-helium-high\tGemini Helium (High)\r\ngemini-helium-low\tGemini Helium (Low)\ngemini-plain\tGemini Plain\n')).toEqual([
    { id: 'gemini-helium', name: 'Gemini Helium', efforts: ['high', 'low'], effort: 'high' },
    { id: 'gemini-plain', name: 'Gemini Plain', efforts: [] },
  ])
})

test('a pick is kept for its account, and only one that account has', async () => {
  let saved: Record<string, Choice> = {}
  let folder: string | null = null
  const models: Model[] = claudeModels(claude)
  const it = modelChoices({ saved: () => saved, save: async (all) => (saved = all), folder: () => folder, ask: async (agent) => (agent === 'agy' ? agyModels('g-high\tG (High)\ng-low\tG (Low)') : models) })
  await it.choose('claude', 'claude-haiku-5-5', 'max')
  expect(it.chosen('claude', null)).toEqual({ model: 'claude-haiku-5-5', effort: 'max' })
  folder = '/data/accounts/0f8fad5b-d9cb-469f-a165-70867728950e'
  expect(it.chosen('claude', folder)).toEqual({})
  await it.choose('claude', null, 'high')
  expect(saved).toEqual({ claude: { model: 'claude-haiku-5-5', effort: 'max' }, 'claude:0f8fad5b-d9cb-469f-a165-70867728950e': { effort: 'high' } })
  expect(readChoices(saved)).toEqual(saved)
  await expect(it.choose('claude', 'gpt-6.3-astra', null)).rejects.toThrow('does not have that model')
  await expect(it.choose('claude', 'claude-haiku-4-5-20251001', 'max')).rejects.toThrow('does not have that effort')
  await expect(it.choose('key', null, null)).rejects.toThrow()
  await it.choose('claude', null, null)
  expect(Object.keys(saved)).toEqual(['claude'])
  folder = null
  await it.choose('agy', 'g', null)
  expect(it.chosen('agy', null)).toEqual({ model: 'g', effort: 'high' })
})
test('what is no name of a model or an effort is not read from Settings', () => {
  expect(readChoices({ claude: { model: '--settings', effort: 'a b' }, codex: { model: 'ok', effort: 1 }, other: { model: 'x' }, '../x': { model: 'x' } })).toEqual({ codex: { model: 'ok' } })
  expect(readChoices('no')).toEqual({})
})

test('each program is started with it, and as before without', () => {
  const can = { project: '/p', tmp: '/t', reads: [], tools: [] }
  const pick = { model: 'm', effort: 'high' }
  expect(agentArgs('claude', 'mac', 's', 'film', undefined, pick).slice(-2)).toEqual(['--model', 'm'])
  expect(agentArgs('codex', 'mac', 's', 'ask', undefined, pick).join(' ')).toMatch(/--model m .*model_reasoning_effort=high/)
  expect(agentArgs('codex', 'mac', 's', 'ask').join(' ')).toContain('model_reasoning_effort=low')
  expect(agentArgs('agy', 'mac', 's', 'film', can, pick).at(-1)).toBe('--model=m-high')
  expect(agentArgs('agy', 'mac', 's', 'film', can).join(' ')).not.toContain('--model')
  expect([effortEnv('ask', 'max'), effortEnv('study', 'max'), effortEnv('ask'), effortEnv('study')]).toEqual([{ CLAUDE_CODE_EFFORT_LEVEL: 'max' }, { CLAUDE_CODE_EFFORT_LEVEL: 'max' }, { CLAUDE_CODE_EFFORT_LEVEL: 'low' }, {}])
})
test('a model the account does not have is said as that', () => {
  expect(meaning('claude', "There's an issue with the selected model (x). It may not exist or you may not have access to it.")).toMatchObject({ kind: 'failed', reason: 'model' })
  expect(meaning('codex', "The 'x' model is not supported when using Codex with a ChatGPT account.")).toMatchObject({ reason: 'model' })
})
