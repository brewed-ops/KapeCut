import { changeBrief, readBrief } from '../brief'
import { noScenes } from '../film/files'
import { brandOf, isTheirs } from './files'
import type { brandStore } from './store'

/** Which Brand a film that is only begun gets (ADR 0041): the one Settings names, until the user picks another or none. */
export function newFilmBrand(brands: Pick<ReturnType<typeof brandStore>, 'list' | 'giveTo'>) {
  // A folder of the user's own may be called brand, and have any brand.json in it
  const own = async (project: string) => ((await isTheirs(project)) ? brandOf(project).catch(() => null) : brandOf(project))
  const give = async (project: string, id: unknown) => {
    if (await isTheirs(project)) throw new Error('This film has a folder called brand with files of yours in it, so a Brand cannot go there. Give that folder another name, or pick None')
    await brands.giveTo(project, id)
  }
  /** The one Settings names, where the film has none and nobody said that it should have none. */
  const toCome = async (project: string) => {
    if ((await own(project)) || !(await noScenes(project)) || (await readBrief(project))?.brand === false) return
    const { all, used } = await brands.list()
    return all.find((b) => b.id === used)
  }
  return {
    /** What it is called, null for none: the film's own, or the one it gets when it begins. */
    name: async (project: string) => ((await own(project)) ?? (await toCome(project)))?.name ?? null,
    /** null: none. A folder of the user's called brand is left as it is then: it is no Brand. */
    pick: async (project: string, id: unknown) => {
      if (id !== null || !(await isTheirs(project)) || (await own(project))) await give(project, id)
      await changeBrief(project, { brand: id === null ? false : undefined })
    },
    /** The film is about to be made: from here on it has its copy. */
    begin: async (project: string) => {
      const brand = await toCome(project)
      if (brand) await give(project, brand.id)
    },
  }
}
