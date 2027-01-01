import type { Beat } from '../viewer/events'

// What main and the page tell each other while the user's AI makes or changes a film (#118).

/**
 * A change the user asked for in plain words. scene: what was on the Stage. picked: what the user had picked, for the AI. answer: the AI's own words once it is done. made: the AI made it, with these words, and only its
 * voice is still to come; fit: the Scenes that have their new voice and not yet its times.
 */
export type Ask = { id: number; text: string; at: number; state: 'waiting' | 'working' | 'done'; answer?: string; made?: { said: string; fit: string[] }; scene?: string; sceneTime?: number; picked?: string }
export const MAX_ASK = 2000

/** What KapeCut found wrong in a Scene by drawing it. why: for the AI. */
export const FAULTS = ['broken', 'blank', 'past', 'zone', 'over', 'voice', 'cut'] as const
export type Fault = { kind: (typeof FAULTS)[number]; scene: string; why: string }
/** One Scene as KapeCut drew it. jumps: the Scene times asked about at which the picture really jumps. picture: Frames of it side by side, a JPEG. beats: of its Scene, said once. */
export type Seen = { file: string; total: number | null; frames: number; faults: Fault[]; notes: string[]; jumps: number[]; picture: Uint8Array | null; beats?: Beat[] }
/** jumps: where to look for a cut inside a Scene, by its place in the film. */
export type Look = { jumps: number[][]; pictures: boolean }

/** What main asks the page about the film (film/page.ts). */
export type PageAsk = { kind: 'look'; look: Look } | { kind: 'list' }

/** The film as the AI hears of it for one change. */
export type FilmList = { scene: string; from: number; seconds: number; parts: { id?: string; lane: string; name: string; from: number; to: number; 'by hand'?: string[] }[] }[]

/** What a Run is doing, beside its events: KapeCut draws and checks the film, the AI fixes what was found, does a change that was asked for, or KapeCut has the voice made. Of many clips: KapeCut looks through them, the AI goes through what it saw and picks, the user sees the picks, and once KapeCut cut those the AI adds the rest a chapter at a time. */
export type Doing = 'film' | 'looks' | 'fixes' | 'ask' | 'voice' | 'clips' | 'moments' | 'picks' | 'choose' | 'chapters'
/** What is done before a film has a Scene. */
export const BEFORE: readonly (Doing | undefined)[] = [undefined, 'film', 'clips', 'moments', 'picks', 'choose']
/** What was left undone: how far the film is, or a change that waits. null too once the user closed the line about it. */
export type Left = 'film' | 'look' | 'asks' | null

/** The Scenes of a film in the making, in order, from .kapecut/plan.json. file null: not named yet. */
export type Plan = { file: string | null; seconds: number; says: string }[]
export const PLAN = '.kapecut/plan.json'

/** Anyone can write that file: only what can be shown is taken. */
export function readPlan(json: unknown): Plan {
  const scenes = (json as { scenes?: unknown } | null)?.scenes
  if (!Array.isArray(scenes)) return []
  return scenes.slice(0, 200).flatMap((s) => {
    const { file, seconds, says } = (s ?? {}) as Record<string, unknown>
    if (typeof seconds !== 'number' || !(seconds > 0) || seconds > 600) return []
    return [{ file: typeof file === 'string' && file ? file : null, seconds, says: typeof says === 'string' ? says.replace(/\s+/g, ' ').trim().slice(0, 80) : '' }]
  })
}
/** Those that are not in the film yet, each with its number and where it will start. A film begins where the last one ends. */
export function toCome(plan: Plan, film: string[], end: number) {
  let at = end
  return plan.flatMap((s, i) => {
    // One without a name yet is there once the film has as many.
    if (s.file ? film.includes(s.file) : i < film.length) return []
    const from = at
    at += s.seconds
    return [{ n: i + 1, from, to: at, says: s.says, ...(s.file && { file: s.file }) }]
  })
}
