import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { MAC_LINE } from './update-status'

const read = (file: string) => readFileSync(file, 'utf8').replaceAll('\r\n', '\n') // as Windows checks it out

test('the line a Mac updates with is the one the README installs with', () => {
  expect(read('README.md')).toContain(`   ${MAC_LINE}\n`)
  expect(read('scripts/install-mac.sh')).toContain(`#   ${MAC_LINE}\n`)
})
