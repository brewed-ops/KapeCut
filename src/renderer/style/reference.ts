import type { Size } from '../viewer/project'

/** One still of the user's reference (#84). time: seconds into the video, 0 for a picture. */
export type Still = { file: string; time: number }
/** The Style the user's Agent wrote from the stills, before the user said yes. scene: its sample, by its path in the Project. problems: why it cannot be used yet. */
export type Sample = { name: string | null; scene: string | null; size: Size | null; problems: string[] }
/** A video or picture whose look the user wants, as the stills KapeCut made of it (ADR 0011). */
export type Reference = { kind: 'video' | 'picture'; width: number; height: number; seconds: number; stills: Still[]; sample: Sample | null }

/** Where the stills are in the Project. */
export const REFERENCE = '.kapecut/reference'
