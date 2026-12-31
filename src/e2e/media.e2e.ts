import { expect, test } from '@playwright/test'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launch } from './launch'
import { wav } from './wav'

// What the left tabs have to choose from (docs/design/editor-by-hand.md, 2)
const film = (files: string[]) => {
  const dir = mkdtempSync(join(tmpdir(), 'kapecut-media-'))
  writeFileSync(join(dir, 'a.html'), '<canvas id="c" width="1080" height="1920"></canvas><script>window.TOTAL = 3; window.renderAt = () => {}</script>')
  writeFileSync(join(dir, 'project.json'), JSON.stringify({ name: 'Media', size: { w: 1080, h: 1920 }, fps: 30, scenes: ['a.html'] }))
  for (const f of files) writeFileSync(join(dir, f), f.endsWith('.wav') ? wav(1) : 'x')
  return launch({ project: dir })
}

test('Media has what can go into the film, and the rest of the folder on a click', async () => {
  const { app, page } = await film(['cup.png', 'song.wav', 'brief.md', 'tool.js', 'face.woff2'])
  try {
    const tile = (file: string) => page.locator(`#file-list > [data-file="${file}"]`)
    for (const file of ['cup.png', 'song.wav']) await expect(tile(file)).toBeVisible()
    for (const file of ['brief.md', 'tool.js', 'face.woff2']) await expect(tile(file)).toBeHidden()
    await expect(page.locator('#files-path')).toBeHidden()
    await page.getByRole('button', { name: 'All files' }).click()
    for (const file of ['cup.png', 'brief.md', 'tool.js', 'face.woff2']) await expect(tile(file)).toBeVisible()
    await expect(page.locator('#files-path')).toBeVisible()
    await page.getByRole('tab', { name: 'Sound' }).click()
    await expect(tile('song.wav')).toBeVisible()
    for (const file of ['cup.png', 'brief.md']) await expect(tile(file)).toBeHidden()
    await expect(page.locator('#sound-empty')).toBeHidden()
  } finally {
    await app.close()
  }
})

test('a film without sounds says in Sound what to do; a tall film keeps its size, its rate and Paused, and nine effects in sight', async () => {
  const { app, page } = await film(['cup.png'])
  try {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.getByRole('tab', { name: 'Sound' }).click()
    await expect(page.getByRole('button', { name: 'Add a sound' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Add a voice' })).toBeVisible()
    await page.locator('#clock').hover()
    await expect(page.locator('#clock')).toHaveAttribute('title', /Frame 0, Paused\. 1080 x 1920, 30 fps$/m)
    await expect(page.locator('#play-state')).toBeVisible()
    await page.getByRole('tab', { name: 'Effects' }).click()
    await expect(page.locator('.fx-tile').first()).toBeVisible()
    expect(await page.locator('.fx-scroll').evaluate((box) => {
      const b = box.getBoundingClientRect()
      return [...box.querySelectorAll('.fx-tile')].filter((el) => el.getBoundingClientRect().bottom <= b.bottom && el.getBoundingClientRect().height > 0).length
    })).toBeGreaterThanOrEqual(9)
    await page.getByRole('tab', { name: 'Sound' }).click()
  } finally {
    await app.close()
  }
})
