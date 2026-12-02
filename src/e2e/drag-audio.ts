import type { Page } from '@playwright/test'

/** Drags `file` from the Files panel over the Timeline's Scene strips at `t` s of a 1.5 s Project, and drops it unless `drop` is false. */
export async function dragAudio(page: Page, file: string, t: number, drop = true) {
  const track = (await page.locator('#tl-track').boundingBox())!
  const strips = (await page.locator('#strips').boundingBox())!
  const at = { file, x: track.x + (track.width * t) / 1.5, y: strips.y + strips.height / 2, drop }
  await page.evaluate(({ file, x, y, drop }) => {
    const item = document.querySelector(`#file-list li[data-file="${file}"]`)
    const over = document.getElementById('tl-scroll')
    if (!item || !over) throw new Error(`${file} in Files or #tl-scroll missing from the page`)
    const dt = new DataTransfer()
    item.dispatchEvent(new DragEvent('dragstart', { dataTransfer: dt, bubbles: true }))
    for (const type of ['dragenter', 'dragover', ...(drop ? ['drop'] : [])])
      over.dispatchEvent(new DragEvent(type, { dataTransfer: dt, bubbles: true, cancelable: true, clientX: x, clientY: y }))
    if (drop) item.dispatchEvent(new DragEvent('dragend', { dataTransfer: dt, bubbles: true }))
  }, at)
}
