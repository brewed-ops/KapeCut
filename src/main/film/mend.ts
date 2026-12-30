import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { parseProject, parseStart } from '../../renderer/viewer/project'
import { FIELDS } from '../../renderer/viewer/strips'
import { staysUnder } from '../file-under'
import { overSaves, readText, unlessHalf, writeAtomic } from '../owned-writes'
import { fieldsOf } from './files'

// An AI now and then writes something into project.json that KapeCut refuses, and then the whole film cannot be shown. What has one clear
// answer is put right here, without the AI; the rest it is asked to mend (run.ts).

/** Why KapeCut cannot show this film, in its own words. null: it can. */
function wrong(json: unknown): string | null {
  try {
    if (!parseStart(json)) parseProject(json)
    return null
  } catch (e) {
    return (e as Error).message
  }
}

/**
 * The film without the settings of a Scene that KapeCut does not know. A sound written into a Scene goes where sounds are, as that Scene's own (ADR 0017).
 * there: whether the Project has that file, as one that is missing would stop the Export.
 */
export function withoutOdd(json: Record<string, unknown>, there: (file: string) => boolean): Record<string, unknown> {
  if (!Array.isArray(json.scenes)) return json
  let audio = json.audio
  const scenes = json.scenes.map((entry) => {
    if (typeof entry !== 'object' || !entry || Object.keys(entry).every((k) => FIELDS.includes(k))) return entry
    for (const sound of [entry.audio ?? []].flat()) {
      const { file, ...more } = typeof sound === 'string' ? { file: sound } : fieldsOf(sound)
      if (typeof file !== 'string' || !there(file) || (audio !== undefined && !Array.isArray(audio))) continue
      const has: unknown[] = audio ?? []
      const next = [...has, { file, start: 0, ...more, scene: entry.file }]
      const known = has.some((a) => fieldsOf(a).file === file && [undefined, entry.file].includes(fieldsOf(a).scene as string | undefined))
      if (!known && !wrong({ size: { w: 2, h: 2 }, scenes: ['a.html'], audio: [next.at(-1)] })) audio = next
    }
    return Object.fromEntries(Object.entries(entry).filter(([k]) => FIELDS.includes(k)))
  })
  return { ...json, scenes, ...(audio !== undefined && { audio }) }
}

/** Puts right what it can in the film's project.json. Resolves to what is still wrong with it, null when the film can be shown or there is none yet. */
export async function mend(project: string): Promise<string | null> {
  const file = join(project, 'project.json')
  if (!existsSync(file)) return null
  if (!staysUnder(project, file)) return 'project.json links outside the Project'
  return overSaves(async () => {
    const text = await readText(file)
    let json: unknown
    try {
      json = JSON.parse(text)
    } catch (e) {
      await unlessHalf(file, text)
      return `project.json: ${(e as Error).message}`
    }
    const why = wrong(json)
    if (!why) return null
    const next = withoutOdd(fieldsOf(json), (f) => staysUnder(project, join(project, f)) && existsSync(join(project, f)))
    if (wrong(next)) return why
    console.error('[kapecut] Put right after the AI:', why)
    await writeAtomic(file, `${JSON.stringify(next, null, 2)}\n`, text) // not as the app's own write: the page has to read it again
    return null
  })
}
