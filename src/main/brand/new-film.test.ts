import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeEach, expect, test } from 'vitest'
import { readBrief } from '../brief'
import { brandOf } from './files'
import { newFilmBrand } from './new-film'
import { brandStore } from './store'

let film: string
let brands: ReturnType<typeof brandStore>
let its: ReturnType<typeof newFilmBrand>
const named = async (name: string) => {
  const id = await brands.make()
  await brands.change(id, { name })
  return id
}
beforeEach(() => {
  const at = mkdtempSync(join(tmpdir(), 'kapecut-new-film-'))
  film = join(at, 'film')
  mkdirSync(film)
  brands = brandStore(join(at, 'brands'), async () => {})
  its = newFilmBrand(brands)
})
const scenes = (all: string[]) => writeFileSync(join(film, 'project.json'), JSON.stringify({ size: { w: 1080, h: 1920 }, scenes: all }))

test('a new film uses the Brand that Settings names, as it is when the film begins', async () => {
  const id = await named('Lola')
  expect(await its.name(film)).toBe('Lola')
  expect(await brandOf(film)).toBeNull() // only said so far
  await brands.change(id, { name: 'Lola Cafe' })
  await its.begin(film)
  expect((await brandOf(film))!.name).toBe('Lola Cafe')
  await brands.change(id, { name: 'Later' })
  expect(await its.name(film)).toBe('Lola Cafe') // its own from then on
  await its.begin(film)
  expect((await brandOf(film))!.name).toBe('Lola Cafe')
})

test('the user picks another, or none, and that is kept', async () => {
  await named('Lola')
  const other = await named('Night Market')
  await its.pick(film, other)
  expect(await its.name(film)).toBe('Night Market')
  await its.pick(film, null)
  expect(await its.name(film)).toBeNull()
  await its.begin(film)
  expect(await brandOf(film)).toBeNull()
  expect((await readBrief(film))?.brand).toBe(false)
  await its.pick(film, other)
  expect(await readBrief(film)).not.toHaveProperty('brand')
  await its.begin(film)
  expect((await brandOf(film))!.name).toBe('Night Market')
})

test('no Brand for new films, or a film that has Scenes: nothing is given', async () => {
  const id = await named('Lola')
  scenes(['a.html'])
  expect(await its.name(film)).toBeNull()
  await its.begin(film)
  scenes([])
  await brands.use(null)
  await its.begin(film)
  expect(await brandOf(film)).toBeNull()
  await brands.use(id)
  expect(await its.name(film)).toBe('Lola')
})
