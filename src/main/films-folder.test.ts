import { homedir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { filmsFolder } from './films-folder'

it('is in Videos, also on a computer that has no path for that folder', () => {
  expect(filmsFolder({ getPath: () => join('/v', 'Videos') })).toBe(join('/v', 'Videos', 'KapeCut'))
  const none = () => {
    throw new Error("Failed to get 'videos' path.")
  }
  expect(filmsFolder({ getPath: none })).toBe(join(homedir(), process.platform === 'darwin' ? 'Movies' : 'Videos', 'KapeCut'))
})
