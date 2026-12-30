import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { MAC_LINE } from './update-status'

test('the line a Mac updates with is the one the README installs with', () => {
  expect(readFileSync('README.md', 'utf8')).toContain(`   ${MAC_LINE}\n`)
  expect(readFileSync('scripts/install-mac.sh', 'utf8')).toContain(`#   ${MAC_LINE}\n`)
})
