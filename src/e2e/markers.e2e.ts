import { expect, test, type Page } from '@playwright/test'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { boxOf } from './box'
import { launch } from './launch'
import { item, open, pick } from './menu'

// Markers (#95): named moments of the film, in project.json's `markers`. Two Scenes of 5 s at 30 fps.
const START = { name: 'Markers', size: { w: 192, h: 108 }, fps: 30, scenes: ['a.html', 'b.html'], mine: { kept: true } }
async function withFilm(run: (page: Page, dir: string) => Promise<void>, more: object = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'kapecut-markers-'))
  for (const f of START.scenes) writeFileSync(join(dir, f), `<canvas id="c" width="192" height="108"></canvas><script>const g = document.getElementById('c').getContext('2d'); window.TOTAL = 5; window.renderAt = (t) => { g.fillStyle = 'rgb(' + Math.round(t * 40) + ',80,120)'; g.fillRect(0, 0, 192, 108) }</script>`)
  save(dir, { ...START, ...more })
  const { app, page } = await launch({ project: dir })
  try {
    await page.setViewportSize({ width: 1440, height: 900 })
    await expect.poll(() => page.locator('#tl-scroll').evaluate((el) => Math.abs(document.getElementById('tl-track')!.getBoundingClientRect().width - (el.clientWidth - 28)))).toBeLessThan(1)
    await run(page, dir)
  } finally {
    await app.close()
    rmSync(dir, { recursive: true, force: true, maxRetries: 10 })
  }
}
const read = (dir: string) => JSON.parse(readFileSync(join(dir, 'project.json'), 'utf8'))
const save = (dir: string, json: unknown) => writeFileSync(join(dir, 'project.json'), JSON.stringify(json))
const markers = (page: Page) => page.locator('#marker-lane button')
const field = (page: Page) => page.getByRole('textbox', { name: 'Marker name' })
const seek = (page: Page, t: number) => page.locator('#scrub').evaluate((el: HTMLInputElement, t) => ((el.value = String(t)), el.dispatchEvent(new Event('input'))), t)
const frame = (page: Page) => page.locator('#frame-no')
const xOf = async (page: Page, t: number) => {
  const track = await boxOf(page.locator('#tl-track'))
  return track.x + (track.width * t) / 10
}

test('Shift+M puts a marker at the playhead, again names it; it is moved, jumped to and removed, each one step to undo', async () => {
  await withFilm(async (page, dir) => {
    await expect(page.locator('#marker-lane')).toBeHidden()
    const thumbs = () => page.locator('#scene-list').innerHTML()
    const before = await thumbs()
    const states: unknown[] = [read(dir)]
    const made = async (markers: unknown) => {
      await expect.poll(() => read(dir)).toEqual({ ...START, markers })
      states.push(read(dir))
    }
    await seek(page, 2)
    await page.keyboard.press('Shift+M')
    await expect(markers(page)).toHaveCount(1)
    await expect(page.locator('#tl-labels')).toContainText('markers')
    await made([{ id: 'm1', time: 2 }])
    await expect(field(page)).toBeHidden()

    await page.keyboard.press('Shift+M')
    await expect(field(page)).toBeFocused()
    await field(page).fill('  the drop ')
    await page.keyboard.press('Enter')
    await expect(field(page)).toBeHidden()
    await expect(markers(page)).toHaveText('the drop')
    await made([{ id: 'm1', time: 2, name: 'the drop' }])

    // A second one, from the menu.
    await seek(page, 6)
    await pick(page, 'Edit', 'Add marker')
    await made([{ id: 'm1', time: 2, name: 'the drop' }, { id: 'm2', time: 6 }])

    // Dragged near the cut it catches there; the click that ends a drag does not jump.
    const box = await boxOf(markers(page).nth(1))
    await page.mouse.move((await xOf(page, 6)) + 3, box.y + 8)
    await page.mouse.down()
    await page.mouse.move((await xOf(page, 5)) + 3 + 5, box.y + 8, { steps: 5 })
    await expect(page.locator('#snap-at')).toBeVisible()
    await expect(page.locator('#snap-at')).toHaveText('Cut')
    await page.mouse.up()
    await expect(page.locator('#snap-at')).toBeHidden()
    await made([{ id: 'm1', time: 2, name: 'the drop' }, { id: 'm2', time: 5 }])
    await expect(frame(page)).toHaveText('F 180')
    expect(Math.abs((await boxOf(markers(page).nth(1))).x + 1 - (await xOf(page, 5)))).toBeLessThan(1.5)

    // By keyboard: a held arrow is one step, and it keeps the focus.
    await markers(page).nth(1).focus()
    for (let i = 0; i < 3; i++) await page.keyboard.down('ArrowRight')
    await page.keyboard.up('ArrowRight')
    await made([{ id: 'm1', time: 2, name: 'the drop' }, { id: 'm2', time: 153 / 30 }])
    await expect(markers(page).nth(1)).toBeFocused()

    // Jumped to by a click, by Enter and from the menu.
    await markers(page).nth(0).click()
    await expect(frame(page)).toHaveText('F 60')
    await markers(page).nth(1).focus()
    await page.keyboard.press('Enter')
    await expect(frame(page)).toHaveText('F 153')
    await pick(page, 'Edit', 'Go to marker', 'the drop, 2.00s')
    await expect(frame(page)).toHaveText('F 60')

    // Removed by key, and with the button beside its name.
    await markers(page).nth(1).focus()
    await page.keyboard.press('Delete')
    await made([{ id: 'm1', time: 2, name: 'the drop' }])
    await markers(page).first().dblclick()
    await expect(field(page)).toHaveValue('the drop')
    await page.locator('#marker-remove').click()
    await made([])
    await expect(page.locator('#marker-lane')).toBeHidden()
    expect(await thumbs()).toBe(before) // the pictures of the Scenes know nothing of them

    for (const s of states.slice(0, -1).reverse()) {
      await page.keyboard.press('ControlOrMeta+z')
      await expect.poll(() => read(dir)).toEqual(s)
    }
    await expect(markers(page)).toHaveCount(0)
    for (const s of states.slice(1)) {
      await page.keyboard.press('Shift+ControlOrMeta+z')
      await expect.poll(() => read(dir)).toEqual(s)
    }
  })
})

test('Escape leaves the name as it was, an empty one takes it off, a click elsewhere keeps what was typed', async () => {
  await withFilm(async (page, dir) => {
    const edit = async (text: string) => (await page.keyboard.press('Shift+M'), await field(page).fill(text))
    await seek(page, 2)
    await edit('other')
    await page.keyboard.press('Escape')
    await expect(field(page)).toBeHidden()
    expect(read(dir).markers).toEqual([{ id: 'm1', time: 2, name: 'one' }])
    await edit('two')
    await page.locator('#project').click()
    await expect(field(page)).toBeHidden()
    await expect.poll(() => read(dir).markers).toEqual([{ id: 'm1', time: 2, name: 'two' }])
    await edit('')
    await page.keyboard.press('Enter')
    await expect.poll(() => read(dir).markers).toEqual([{ id: 'm1', time: 2 }])
  }, { markers: [{ id: 'm1', time: 2, name: 'one' }] })
})

test("the Agent's markers show as it saves them; one past the end waits there; playing, Shift+M marks without stopping", async () => {
  await withFilm(async (page, dir) => {
    save(dir, { ...START, markers: [{ time: 1, name: '<b>bold</b>' }, { time: 40, name: 'after the end' }] })
    await expect(markers(page)).toHaveText(['<b>bold</b>', 'after the end'])
    const [track, late] = [await boxOf(page.locator('#tl-track')), await boxOf(markers(page).nth(1))]
    expect(late.x + late.width).toBeLessThanOrEqual(track.x + track.width + 2) // it hangs back, so the view never scrolls for it
    // Dragged from there it goes along under the pointer.
    await page.mouse.move(late.x + late.width - 3, late.y + 6)
    await page.mouse.down()
    await page.mouse.move((await xOf(page, 8)) - 3, late.y + 6, { steps: 5 })
    const held = await boxOf(markers(page).nth(1))
    expect(Math.abs(held.x + held.width - 1 - (await xOf(page, 8)))).toBeLessThan(5) // a Frame is 3 px here
    await page.mouse.up()
    await expect.poll(() => read(dir).markers[1].time).toBeCloseTo(8, 1)

    await seek(page, 3)
    await page.keyboard.press('Space')
    await page.keyboard.press('Shift+M')
    await expect(page.locator('#play-state')).toHaveText('Playing')
    await expect.poll(() => read(dir).markers.length).toBe(3)
    await page.keyboard.press('Space')
    const { id, time } = read(dir).markers[2]
    expect(id).toBe('m1')
    expect(time).toBeGreaterThanOrEqual(3)
    expect(time * 30).toBeCloseTo(Math.round(time * 30), 6)

    // A broken list is said, as for any other key, and the film plays on.
    save(dir, { ...START, markers: [{ name: 'when?' }] })
    await expect(page.locator('#stage .error')).toContainText('markers[0].time')
    save(dir, START)
    await expect(page.locator('#stage .error')).toBeHidden()
    await expect(page.locator('#marker-lane')).toBeHidden()
    await open(page, 'Edit')
    await expect(item(page, 'Go to marker')).toHaveAttribute('aria-disabled', 'true')
  })
})

test('a drag of a marker says its time and the change, and Escape leaves it where it was, with no jump to it', async () => {
  await withFilm(async (page, dir) => {
    const box = await boxOf(markers(page))
    await page.mouse.move((await xOf(page, 2)) + 3, box.y + 8)
    await page.mouse.down()
    await page.mouse.move((await xOf(page, 3)) + 3, box.y + 8, { steps: 5 })
    await expect(page.locator('#edge-at')).toBeVisible()
    await expect(page.locator('#edge-at')).toHaveText('3.00s  +1.00s')
    await page.keyboard.press('Escape')
    await expect(page.locator('#edge-at')).toBeHidden()
    await page.mouse.move((await xOf(page, 2)) + 3, box.y + 8)
    await page.mouse.up()
    await expect(frame(page)).toHaveText('F 0')
    expect(read(dir).markers).toEqual([{ id: 'm1', time: 2 }])
  }, { markers: [{ id: 'm1', time: 2 }] })
})

test('Delete held down on a marker removes that one, not the ones that get its place', async () => {
  const list = [1, 3, 5, 7].map((time, i) => ({ id: `m${i + 1}`, time }))
  await withFilm(async (page, dir) => {
    await markers(page).nth(1).focus()
    await page.keyboard.down('Delete')
    await expect(markers(page)).toHaveCount(3)
    for (let i = 0; i < 4; i++) await page.keyboard.down('Delete') // it repeats
    await page.keyboard.up('Delete')
    await page.waitForTimeout(300)
    expect(read(dir).markers).toEqual([list[0], list[2], list[3]])
  }, { markers: list })
})

test('the menu removes the marker at the playhead, and is greyed where there is none', async () => {
  const list = [{ id: 'm1', time: 1 }, { id: 'm2', time: 3 }]
  await withFilm(async (page, dir) => {
    await open(page, 'Edit')
    await expect(item(page, 'Remove marker')).toHaveAttribute('aria-disabled', 'true')
    await page.keyboard.press('Escape')
    await seek(page, 3)
    await pick(page, 'Edit', 'Remove marker')
    await expect.poll(() => read(dir).markers).toEqual([list[0]])
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => read(dir).markers).toEqual(list)
  }, { markers: list })
})

test("a marker dragged while the Agent's save puts another before it is the one that moves; one it took out is said", async () => {
  const [one, two] = [{ id: 'm1', time: 2, name: 'one' }, { id: 'm2', time: 6, name: 'two' }]
  await withFilm(async (page, dir) => {
    const other = { id: 'm3', time: 0.5, name: 'new' }
    const hold = async (n: number, from: number, to: number) => {
      const box = await boxOf(markers(page).nth(n))
      await page.mouse.move((await xOf(page, from)) + 3, box.y + 8)
      await page.mouse.down()
      await page.mouse.move((await xOf(page, to)) + 3, box.y + 8, { steps: 5 })
    }
    // The page has read the save once the title says so; the markers wait for the drag.
    const saved = async (name: string, list: object[]) => {
      save(dir, { ...START, name, markers: list })
      await expect(page.locator('#project')).toContainText(name)
    }
    await hold(1, 6, 8)
    await saved('Second', [other, one, two])
    await page.mouse.up()
    await expect.poll(() => read(dir).markers).toEqual([other, one, { ...two, time: expect.closeTo(8, 1) }])
    await expect(markers(page)).toHaveText(['new', 'one', 'two'])

    await hold(1, 2, 3)
    await saved('Third', [other])
    await page.mouse.up()
    await expect(page.locator('#files-status')).toContainText('Your AI changed this marker while you dragged')
    expect(read(dir).markers).toEqual([other])
  }, { markers: [one, two] })
})
