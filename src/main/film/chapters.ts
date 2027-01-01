import { rm } from 'node:fs/promises'
import { join } from 'node:path'
import { allOf, type Picks } from '../../renderer/agent/picks'
import { fieldsOf, filmPath, putJson, readJson } from './files'

// A film that KapeCut cut from picks (#152, ADR 0045): which Scenes each chapter has, and which of them the AI made into more than cuts, so a run goes on with the next one.

const FILE = 'chapters.json'
/** How the film looks, as the first chapter set it: each is made by a run that knows nothing of the one before. */
export const LOOK = '.kapecut/look.txt'
/** scenes: the pages KapeCut made, each with its pick. */
export type Chapter = { name: string; scenes: { scene: string; file: string; from: number; to: number; why: string }[]; done?: true }

/** pages: of the picks that are in the film, in order. */
export function chaptersOf(picks: Picks, pages: readonly string[]): Chapter[] {
  let i = 0
  return picks.chapters.flatMap(({ name, picks }) => {
    const scenes = allOf({ seconds: 0, chapters: [{ name, picks }] }).map(({ file, from, to, why }) => ({ scene: pages[i++], file, from, to, why }))
    return scenes.length ? [{ name, scenes }] : []
  })
}
export async function readChapters(project: string): Promise<Chapter[] | null> {
  const { chapters } = fieldsOf(await readJson(filmPath(project, FILE)))
  return Array.isArray(chapters) && chapters.every((c) => typeof c?.name === 'string' && Array.isArray(c.scenes)) ? (chapters as Chapter[]) : null
}
export const putChapters = (project: string, chapters: Chapter[]) => putJson(project, FILE, { version: 1, chapters })
export async function dropChapters(project: string) {
  for (const f of [filmPath(project, FILE), join(project, LOOK)]) await rm(f, { force: true, maxRetries: 5 })
}
