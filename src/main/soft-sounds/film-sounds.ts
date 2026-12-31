import { existsSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import { join } from 'node:path'
import type { Seen } from '../../renderer/agent/film'
import { parseProject } from '../../renderer/viewer/project'
import { sceneLayout } from '../../renderer/viewer/scene-layout'
import { SOFT_FOLDER } from '../../renderer/viewer/sounds'
import { stripOf } from '../../renderer/viewer/strips'
import { changeBrief, readBrief } from '../brief'
import { staysUnder } from '../file-under'
import { fieldsOf, filmPath, putFile, putJson, readJson } from '../film/files'
import { saveSounds } from '../project-files'
import { soundFile } from './make'
import { madeAs, withSoftSounds, type Laid } from './place'

// The soft sounds of a film (ADR 0039): its Scenes say what kind of beat is when, KapeCut makes the sounds and puts them in.

const LAID = 'soft-sounds.json'
const ASKED = 'soft-sounds-on.json' // the AI writes `true` there when the user asks for them in a film without

export type FilmSounds = ReturnType<typeof filmSounds>
/** turned: KapeCut changed project.json. */
export function filmSounds(o: { turned: () => void }) {
  const readLaid = async (project: string): Promise<Laid[]> => {
    const { sounds } = fieldsOf(await readJson(filmPath(project, LAID)))
    return (Array.isArray(sounds) ? sounds : []).filter((s) => typeof s?.beat === 'string' && typeof s.entry?.file === 'string')
  }
  return {
    /** Puts them in, by the beats of the film as it was just drawn. Nothing without the user's word for it. */
    async lay(project: string, seen: Seen[]) {
      if ((await readBrief(project))?.sounds !== true) return
      const film = parseProject(await readJson(join(project, 'project.json')))
      const totals = new Map(seen.map((s) => [s.file, s.total]))
      const strips = film.scenes.map((s) => ({ ...stripOf(s), total: totals.get(stripOf(s).file) ?? undefined }))
      if (strips.some((s) => !s.off && s.total === undefined)) return // a Scene is broken, so nobody knows when the later ones begin
      const layout = sceneLayout(strips, film.fps)
      const [was, beats] = [await readLaid(project), new Map(seen.flatMap((s) => (s.beats ? [[s.file, s.beats] as const] : [])))]
      const { laid } = withSoftSounds(film.audio, was, beats, layout, film.fps)
      if (!staysUnder(project, join(project, SOFT_FOLDER))) throw new Error(`${SOFT_FOLDER} links outside the Project`)
      for (const file of new Set(laid.map((l) => l.entry.file))) {
        const made = madeAs(file)
        if (made && !existsSync(join(project, file))) await putFile(join(project, file), soundFile(made.kind, made.variant))
      }
      let now = laid
      const changed = await saveSounds(project, (audio) => {
        const next = withSoftSounds(audio, was, beats, layout, film.fps)
        now = next.laid
        return next.audio
      }, 'Add soft sounds')
      if (JSON.stringify(now) !== JSON.stringify(was)) await putJson(project, LAID, { version: 1, sounds: now })
      if (changed) o.turned()
    },
    /** The user asked for them in words: from now on this film has them, also where they were taken out before. */
    async asked(project: string) {
      const file = filmPath(project, ASKED)
      if ((await readJson(file)) !== true) return
      await changeBrief(project, { sounds: true })
      await putJson(project, LAID, { version: 1, sounds: [] })
      await rm(file, { force: true })
    },
  }
}
