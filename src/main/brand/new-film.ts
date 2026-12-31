import { changeBrief, readBrief } from '../brief'
import { noScenes } from '../film/files'
import { brandOf } from './files'
import type { brandStore } from './store'

/** Which Brand a film that is only begun gets (ADR 0041): the one Settings names, until the user picks another or none. */
export function newFilmBrand(brands: Pick<ReturnType<typeof brandStore>, 'list' | 'giveTo'>) {
  /** The one Settings names, where the film has none and nobody said that it should have none. */
  const toCome = async (project: string) => {
    if ((await brandOf(project)) || !(await noScenes(project)) || (await readBrief(project))?.brand === false) return
    const { all, used } = await brands.list()
    return all.find((b) => b.id === used)
  }
  return {
    /** What it is called, null for none: the film's own, or the one it gets when it begins. */
    name: async (project: string) => ((await brandOf(project)) ?? (await toCome(project)))?.name ?? null,
    pick: async (project: string, id: unknown) => {
      await brands.giveTo(project, id)
      await changeBrief(project, { brand: id === null ? false : undefined })
    },
    /** The film is about to be made: from here on it has its copy. */
    begin: async (project: string) => {
      const brand = await toCome(project)
      if (brand) await brands.giveTo(project, brand.id)
    },
  }
}
