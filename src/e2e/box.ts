import { expect, type Locator, type Page } from '@playwright/test'

/** The on-screen box of the element `at` finds. A relayout replaces elements (Audio lane blocks, Scene and Files rows):
 * one measured as it goes has no box, so it is found and measured again (#130). */
export async function boxOf(at: Locator) {
  let b: Awaited<ReturnType<Locator['boundingBox']>> = null
  await expect.poll(async () => (b = await at.boundingBox())).not.toBeNull()
  return b!
}

/** The same for the first element a selector finds, scrolled into view and once it rests (two frames in one place). It is looked for
 * in every frame: Playwright's own scroll keeps to the element it found, which a relayout meanwhile takes away. */
export const restingBoxOf = (page: Page, selector: string) =>
  page.evaluate(async (selector) => {
    for (let was: DOMRect | undefined; ; ) {
      const el = document.querySelector(selector)
      el?.scrollIntoView({ block: 'nearest' })
      const now = el?.getBoundingClientRect()
      if (now && was && now.x === was.x && now.y === was.y && now.width === was.width) return now.toJSON() as DOMRect
      was = now
      await new Promise(requestAnimationFrame)
    }
  }, selector)

/** The boxes of the first element each selector finds, read in one go: two reads could straddle a relayout and mix an
 * old layout with a new one (#130). */
export async function boxesOf(page: Page, ...selectors: string[]) {
  let boxes: DOMRect[] | null = null
  const read = (list: string[]) => {
    const els = list.map((s) => document.querySelector(s))
    return els.every(Boolean) ? els.map((el) => el!.getBoundingClientRect().toJSON() as DOMRect) : null
  }
  await expect.poll(async () => (boxes = await page.evaluate(read, selectors))).not.toBeNull()
  return boxes!
}
