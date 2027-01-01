import type { Clip } from '../footage/footage'
import type { Voice } from '../voice/voice'

/** How the user goes on from the first screen: with a video to follow, with their own words, by hand without an AI (ADR 0031), or with an Agent they run themselves. */
export const WAYS = ['follow', 'scratch', 'hand', 'agent'] as const
export type Way = (typeof WAYS)[number]

/** The video to follow (#115). It never says what the user's own file is called, as that may name its maker (ADR 0011). */
export type Followed = Omit<Clip, 'name'>

/** What the user told a new Project (GLOSSARY: Brief). captions: absent until they were asked. voice: who speaks the film (ADR 0030), absent until it was picked. sounds: soft sounds in the film (ADR 0039), absent in films from before them, which stay silent. music: the film's music goes down under a voice unless its entry says otherwise (ADR 0043), absent in films from before that. brand: the user wants none in this film (ADR 0041); which one it has is in its folder. studied: the teardown of this very video is whole (ADR 0019). */
export type Brief = { way: Way | null; notes: string; captions?: boolean; voice?: Voice; sounds?: boolean; music?: true; brand?: false; follow: Followed | null; studied?: true }

export const MAX_NOTES = 5000
