// Screenshot of the built app on a Project, for PR evidence and visual checks.
// Usage: npm run shot -- [projectDir] [out.png] [WxH]   (defaults: examples/three-scenes, test-results/shot.png, 1440x900)
import { resolve } from 'node:path'
import { launch } from './launch.mjs'


const [dir = 'examples/three-scenes', out = 'test-results/shot.png', size = '1440x900'] = process.argv.slice(2)
const [width, height] = size.split('x').map(Number)
const app = await launch(resolve(dir))
try {
  const page = await app.firstWindow()
  await page.setViewportSize({ width, height })
  await page.locator('#export:enabled').waitFor({ timeout: 30_000 }) // every Scene has opened
  await page.locator('#encoder b').first().waitFor({ state: 'attached', timeout: 30_000 }) // encoder check reported (in Settings)
  await page.waitForTimeout(500) // fonts and the ResizeObserver fit settle
  await page.screenshot({ path: out })
  console.log(resolve(out))
} finally {
  await app.close()
}
