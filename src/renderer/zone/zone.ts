import type { Size } from '../viewer/project'
// @ts-expect-error plain JS: it ships in the skill's folder, where the Agent and the final check read the same numbers
import * as zones from '../../../skills/kapecut/safe-zones.mjs'

// The safe zones (ADR 0012): what each app a film is posted on covers with its own buttons and captions.
export type PlatformId = 'tiktok' | 'instagram-reels' | 'facebook-reels' | 'youtube-shorts' | 'youtube'
export type Box = { x: number; y: number; w: number; h: number }

/** secondHand: its numbers were not read on the platform's own page yet. */
export const PLATFORMS: readonly { id: PlatformId; name: string; source: string; date: string; secondHand?: true }[] = zones.PLATFORMS
/** The apps for a wide film: no numbers, so no safe zone. */
export const WIDE_PLATFORMS: readonly { id: PlatformId; name: string }[] = zones.WIDE_PLATFORMS
export const nameOf = (id: PlatformId) => [...PLATFORMS, ...WIDE_PLATFORMS].find((p) => p.id === id)!.name
/** A film's shape in words: 9:16, 16:9, 1:1, 4:5, or its Design size. */
export const ratioOf = ({ w, h }: Size) => ([[9, 16], [16, 9], [1, 1], [4, 5]] as const).filter(([x, y]) => Math.abs(w / h - x / y) < 0.005).map(([x, y]) => `${x}:${y}`)[0] ?? `${w} x ${h}`
/** Whether a film is 9:16, the only shape with a safe zone. */
export const isNineSixteen: (size: Size) => boolean = zones.isNineSixteen
/** project.json's `platforms`, each once. Throws a message fit to show the user. */
export const readPlatforms: (list: unknown) => PlatformId[] = zones.readPlatforms
/** What all these platforms leave free, as boxes in Design size pixels from the top down, touching. */
export const freeArea: (ids: readonly PlatformId[], size: Size) => Box[] = zones.freeArea
/** The platforms that cover some of a box, and on which sides. */
export const covered: (box: Box, ids: readonly PlatformId[], size: Size) => { name: string; sides: string[] }[] = zones.covered

/** The corners of the free area, once round: down the right side, back up the left. */
export function freeOutline(ids: readonly PlatformId[], size: Size): [number, number][] {
  const rows = freeArea(ids, size)
  return [
    ...rows.flatMap((r): [number, number][] => [[r.x + r.w, r.y], [r.x + r.w, r.y + r.h]]),
    ...[...rows].reverse().flatMap((r): [number, number][] => [[r.x, r.y + r.h], [r.x, r.y]]),
  ]
}
