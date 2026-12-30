// @ts-expect-error plain JS: it ships in the skill's folder
import { plainLine } from '../../../skills/kapecut/read-parts.mjs'
import { fileKind } from '../files/kind'
import { PART_LANES, type PartLane } from '../viewer/parts'
import { outside } from '../viewer/project'
import { MEMBERS, type Member } from './motion'
import type { Moves, Step } from './steps'

// The activity log (#77, ADR 0010): the file the Agent adds a line to for each step. Any program may write there, so all
// of it is untrusted. main (activity-file.ts) imports this file: keep it free of DOM and Electron.

/** The activity log in the Project. */
export const ACTIVITY = '.kapecut/activity.jsonl'
const MAX_LINE = 2000 // characters: a step is about 120

/** What the page knows of the file: from where main reads on, null before the first read. */
export type Activity = { lines: string[]; next: number }

const parse = (text: string): Record<string, unknown> | undefined => {
  try {
    const json: unknown = JSON.parse(text)
    return typeof json === 'object' && json && !Array.isArray(json) ? (json as Record<string, unknown>) : undefined
  } catch {
    return
  }
}

/**
 * The whole lines in what was added to the file, and how many bytes they take. A half-written last line waits for its rest;
 * one that is whole counts without its line break, as nothing can follow a closed object.
 */
export function splitLines(bytes: Uint8Array): { lines: string[]; used: number } {
  // Windows PowerShell's >> writes UTF-16: without its zero bytes that is the same plain text
  const read = (part: Uint8Array) => new TextDecoder().decode(part).replace(/\0|^\ufffd+/g, '')
  const end = bytes.lastIndexOf(10) + 1
  const rest = read(bytes.subarray(end))
  const lines = read(bytes.subarray(0, end)).split(/\r?\n/)
  const whole = !!parse(rest)
  return { lines: [...lines, ...(whole ? [rest] : [])].filter((l) => l.trim()), used: whole ? bytes.length : end }
}

/** What a line says was done, piece by piece, for the Crew log (rows.ts). at: Scene time. added: it is about the Scene itself. */
export type Told = { action: string; label?: string; scene?: string; at?: number; added?: true }

/** The Step a line of the file is, undefined for a broken one or an unknown member. Its names are only looked up, never opened. */
export function lineStep(text: string): (Step & { told: Told }) | undefined {
  const given = text.length > MAX_LINE ? undefined : parse(text)
  const member = MEMBERS.find((m) => m === given?.agent)
  const action: string = plainLine(given?.action)
  if (!given || !member || !action) return
  const scene = given.scene ?? undefined
  if (scene !== undefined && (typeof scene !== 'string' || !scene || outside(scene))) return
  const label: string | undefined = plainLine(given.label) || undefined
  const did = [action, label && `"${label}"`, scene && `${member === 'scenes' ? '' : 'in '}${plainLine(scene)}`].filter(Boolean).join(' ')
  const at = typeof given.at === 'number' && Number.isFinite(given.at) && given.at >= 0 ? given.at : undefined
  const told: Told = { action, ...(label && { label }), ...(scene && { scene }), ...(at !== undefined && { at }), ...(member === 'scenes' && { added: true as const }) }
  const step = (file: string, moves: Moves) => ({ line: true as const, file, member, did, moves, told })
  if (member === 'sound') {
    const file = label && !outside(label) && fileKind(label) === 'audio' ? label : undefined
    return step(file ?? scene ?? '', file ? { 'timeline-sound': { on: 'sound', file } } : {})
  }
  if (member === 'review') return step(scene ?? 'notes.json', { review: { on: 'note', n: Number(/\bnote (\d{1,6})\b/i.exec(did)?.[1]) || undefined } })
  if (member === 'scenes') return step(scene ?? 'project.json', scene ? { 'timeline-scenes': { on: 'strip', scene } } : {})
  if (!scene) return step('', {})
  if (member === 'code') return step(scene, { code: { on: 'code', scene } })
  const part = { scene, lane: PART_LANES.includes(given.lane as PartLane) ? (given.lane as PartLane) : member, label, at }
  return step(scene, { [`timeline-${member}`]: { on: 'part', ...part }, [`stage-${member}`]: { on: 'box', ...part } })
}
