import type { Page } from '@playwright/test'

/** Drags `file` from the Files panel over the Timeline's Scene strips at `t` s of a 1.5 s Project, and drops it unless `drop` is false. */
export async function dragAudio(page: Page, file: string, t: number, drop = true) {
  // Measured in the same step as the drop: after a resize the Timeline may still lay itself out.
  await page.evaluate(({ file, t, drop }) => {
    const item = document.querySelector(`#file-list li[data-file="${file}"]`)
    const over = document.getElementById('tl-scroll')
    if (!item || !over) throw new Error(`${file} in Files or #tl-scroll missing from the page`)
    const [track, strips] = ['tl-track', 'strips'].map((id) => document.getElementById(id)!.getBoundingClientRect())
    const [x, y] = [track.x + (track.width * t) / 1.5, strips.y + strips.height / 2]
    const dt = new DataTransfer()
    item.dispatchEvent(new DragEvent('dragstart', { dataTransfer: dt, bubbles: true }))
    for (const type of ['dragenter', 'dragover', ...(drop ? ['drop'] : [])])
      over.dispatchEvent(new DragEvent(type, { dataTransfer: dt, bubbles: true, cancelable: true, clientX: x, clientY: y }))
    if (drop) item.dispatchEvent(new DragEvent('dragend', { dataTransfer: dt, bubbles: true }))
  }, { file, t, drop })
}
