// Copies resources/wispy/wispy.js, the one source of Wispy, over the copy in each Template that has one: npm run wispy:copy
// A new Template that draws Wispy: put the file in it once by hand, from then on this keeps it. A unit test
// (src/main/package-files.test.ts) fails while a copy differs. Then make the clips again (npm run template:check).
import { copyFileSync, existsSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const at = (path) => fileURLToPath(new URL(`../${path}`, import.meta.url))
for (const d of readdirSync(at('skills/templates'))) {
  const copy = at(`skills/templates/${d}/wispy.js`)
  if (!existsSync(copy)) continue
  copyFileSync(at('resources/wispy/wispy.js'), copy)
  console.log(`skills/templates/${d}/wispy.js`)
}
