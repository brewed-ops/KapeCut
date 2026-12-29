// Screenshots of the style screen (#80), and how smoothly its wall scrolls with 60 Templates.
// Usage: npm run shot:style -- [outDir]   (default: test-results/style)
// Writes: one.png (the shipped collection), used.png (the Set-up state with its Style), sixty.png, sixty-hover.png (two play),
// sixty-scrolled.png, sixty-kind.png (a kind picked), sixty-none.png (nothing fits), refused.png (a style folder is there
// already), sixty-{light,coffee,glass}.png and one-min.png, sixty-min.png (the minimum window). The Templates tab (#83):
// tab-one, tab-one-min, tab-sixty, tab-sixty-min, tab-changed, tab-changed-min, tab-ask (an edited Style), tab-{light,coffee,glass}.
import { _electron as electron } from '@playwright/test'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { manyTemplates } from './many-templates.mjs'
import readyEnv from './ready-env.mjs'

delete process.env.ELECTRON_RUN_AS_NODE // VS Code's terminal sets it to 1, and Electron then starts as plain Node
const out = resolve(process.argv[2] ?? 'test-results/style')
mkdirSync(out, { recursive: true })
const work = mkdtempSync(join(tmpdir(), 'kapecut-shot-'))
const many = manyTemplates(60)
const dropEnv = readyEnv()
const session = async (name, templates, body) => {
  const project = join(work, name)
  mkdirSync(project)
  const app = await electron.launch({ args: ['.', `--user-data-dir=${join(work, 'user')}`], env: { ...process.env, KAPECUT_PROJECT: project, KAPECUT_TEMPLATES: templates } })
  try {
    const page = await app.firstWindow()
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.locator("#new [data-way='scratch']").click({ timeout: 30_000 }) // past the first screen of a new Project
    await page.locator('#look-pick').click()
    await page.locator('#pick video.on').first().waitFor({ timeout: 30_000 })
    await page.mouse.move(700, 60) // off the tiles: the machine's own pointer may be over one
    await page.waitForTimeout(900) // fonts and the picked tile's spring settle
    await body(page, project)
  } finally {
    await app.close()
  }
}
const shoot = async (page, name) => (await page.screenshot({ path: join(out, `${name}.png`) }), console.log(join(out, `${name}.png`)))
const small = async (page, name) => {
  await page.setViewportSize({ width: 1000, height: 600 })
  await page.waitForTimeout(500)
  await shoot(page, name)
  await page.setViewportSize({ width: 1440, height: 900 })
}
try {
  await session('one_key', '', async (page) => {
    await shoot(page, 'one')
    await small(page, 'one-min')
    await page.locator('#pick-use').click()
    await page.locator('#pick').waitFor({ state: 'hidden' })
    await page.locator('#toast').waitFor({ state: 'hidden' })
    await page.waitForTimeout(400)
    await shoot(page, 'used')
  })
  await session('sixty', many, async (page, project) => {
    await shoot(page, 'sixty')
    await page.locator('.tile').nth(2).hover()
    await page.locator('#pick video.on').nth(1).waitFor()
    await shoot(page, 'sixty-hover')
    // Frame gaps while the wheel turns, two clips playing.
    const gaps = page.evaluate(() => new Promise((done) => {
      const seen = []
      let last = performance.now()
      const step = (now) => (seen.push(now - last), (last = now), seen.length < 150 ? requestAnimationFrame(step) : done(seen.slice(1).sort((a, b) => a - b)))
      requestAnimationFrame(step)
    }))
    for (let i = 0; i < 40; i++) (await page.mouse.wheel(0, 90), await page.waitForTimeout(16))
    const g = await gaps
    console.log(`Scrolling 60: median ${g[g.length >> 1].toFixed(1)} ms a frame, 95% under ${g[Math.floor(g.length * 0.95)].toFixed(1)}, worst ${g.at(-1).toFixed(1)}`)
    await page.waitForTimeout(400)
    await shoot(page, 'sixty-scrolled')
    await page.getByRole('button', { name: 'story', exact: true }).click()
    await page.waitForTimeout(700)
    await shoot(page, 'sixty-kind')
    await page.locator('#pick-search').fill('zebra')
    await shoot(page, 'sixty-none')
    await page.locator('#pick-search').fill('')
    await page.getByRole('button', { name: 'All', exact: true }).click()
    mkdirSync(join(project, 'style'))
    await page.locator('#pick-use').click()
    await page.locator('#pick-status:not(:empty)').waitFor()
    await page.waitForTimeout(500)
    await shoot(page, 'refused')
    await small(page, 'sixty-min')
    for (const theme of ['light', 'coffee', 'glass']) {
      await page.evaluate((theme) => (document.documentElement.dataset.theme = theme), theme)
      await page.waitForTimeout(400)
      await shoot(page, `sixty-${theme}`)
    }
  })
  // The tab, on a film drawn with the stand-in. Nothing goes to the machine's own trash.
  const film = async (name, templates, body) => {
    const project = join(work, name)
    mkdirSync(project)
    cpSync('src/e2e/fixtures/templates/stand-in', join(project, 'style'), { recursive: true })
    for (const n of [1, 2, 3]) writeFileSync(join(project, `scene-${n}.html`), readFileSync(`src/e2e/fixtures/templates/stand-in/examples/scene-${n}.html`, 'utf8').replaceAll('src="../', 'src="style/'))
    writeFileSync(join(project, 'project.json'), JSON.stringify({ name, size: { w: 1080, h: 1920 }, fps: 30, scenes: [1, 2, 3].map((n) => `scene-${n}.html`) }))
    const app = await electron.launch({ args: ['.', `--user-data-dir=${join(work, 'user')}`], env: { ...process.env, KAPECUT_PROJECT: project, KAPECUT_TEMPLATES: templates } })
    try {
      await app.evaluate(({ shell }, bin) => void (shell.trashItem = async (path) => process.getBuiltinModule('node:fs').renameSync(path, `${bin}-${Date.now()}`)), join(work, 'bin'))
      const page = await app.firstWindow()
      await page.setViewportSize({ width: 1440, height: 900 })
      await page.locator('#export:enabled').waitFor({ timeout: 30_000 })
      await page.getByRole('tab', { name: 'Templates' }).click()
      await page.locator('#templates video.on').first().waitFor()
      await page.mouse.move(700, 20)
      await page.waitForTimeout(500)
      await body(page, project)
    } finally {
      await app.close()
    }
  }
  await film('tab_one', 'src/e2e/fixtures/templates', async (page) => {
    await shoot(page, 'tab-one')
    await small(page, 'tab-one-min')
  })
  await film('tab_sixty', many, async (page) => {
    await shoot(page, 'tab-sixty')
    await small(page, 'tab-sixty-min')
    // The stand-in is not in this collection, so its Style counts as edited: asked first.
    await page.locator('#templates-use').click()
    await page.locator('#replace-style[open]').waitFor()
    await page.waitForTimeout(400)
    await shoot(page, 'tab-ask')
    await page.locator('#replace-style-ok').click()
    await page.locator('#templates-status:not(:empty)').waitFor()
    await page.waitForTimeout(500)
    await shoot(page, 'tab-changed')
    await small(page, 'tab-changed-min')
    for (const theme of ['light', 'coffee', 'glass']) {
      await page.evaluate((theme) => (document.documentElement.dataset.theme = theme), theme)
      await page.waitForTimeout(400)
      await shoot(page, `tab-${theme}`)
    }
  })
} finally {
  rmSync(work, { recursive: true, force: true, maxRetries: 10 })
  rmSync(many, { recursive: true, force: true })
  dropEnv()
}
