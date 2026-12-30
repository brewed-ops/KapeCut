import { expect, test } from 'vitest'
import { menuModel } from '../menus/commands'

test('File > Settings starts greyed: picked before wireSettings listens it would open nothing (#150)', () => {
  const settings = menuModel(false).flatMap((m) => m.items).find((i) => 'id' in i && i.id === 'settings')
  expect(settings).toMatchObject({ enabled: false })
})
