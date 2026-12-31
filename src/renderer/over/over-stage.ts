import { errorText } from '../dom'
import type { SceneEdits } from '../viewer/edits'
import { frameAt } from '../viewer/project-time'
import type { Size } from '../viewer/project'
import { sceneFrame, type SceneFrame } from '../viewer/scene-frame'
import type { Scene } from '../viewer/scene-pages'
import { OVER, OVER_PAGE, OVER_TOTAL, readOver, type OverItem } from './over'

/**
 * What lies over the film on the Stage (ADR 0031): one page of KapeCut's own, see-through, over whatever the Scenes, a join or a picture drawn ahead show.
 * It is there once the film has such a thing. Its Parts are given and changed as a Scene's are, under the name OVER.
 */
export function wireOverStage(o: { stage: HTMLElement; size: Size; fps: number; entries(): unknown; edits(): SceneEdits; time(): number; fit(frame: HTMLElement): void; taken(): boolean; opened(): void; trouble(): void }) {
  let items: OverItem[] = []
  let problems: string[] = []
  let read: unknown
  let slot: Scene<SceneFrame> | undefined
  let opening: Promise<void> | undefined
  let v = 0
  const look = () => {
    if (read === (read = o.entries())) return
    ;({ items, problems } = readOver(read))
  }
  const open = async () => {
    const page = sceneFrame(OVER, o.size, () => ({ edits: o.edits(), captions: items }), OVER_PAGE)
    page.frame.className = 'over'
    delete page.frame.dataset.scene // it is none
    o.stage.querySelector('#stage-join')!.after(page.frame)
    o.fit(page.frame)
    const mine: Scene<SceneFrame> = (slot = { file: OVER, page, v: ++v })
    try {
      const { total } = await page.open(0)
      if (slot !== mine) return
      Object.assign(mine, { total, ...page.give(total) })
    } catch (e) {
      if (slot !== mine) return
      mine.error = errorText(e)
      return o.trouble()
    }
    o.opened()
  }
  const over = {
    /** Its page, as a Scene has one; undefined while nothing lies over the film. */
    get slot() {
      return slot
    },
    items: () => (look(), items),
    problems: () => (look(), problems),
    /** Hands the page what lies over the film now, with the hand edits as they are, and opens it for the first one, or again when it could not be opened. */
    give() {
      look()
      if (slot?.error) (slot.page.close(), (slot = undefined))
      if (!slot) return void (items.length && (opening = open()))
      if (slot.total !== undefined) Object.assign(slot, slot.page.give(OVER_TOTAL))
    },
    /** A file one of them shows was saved: the page reads it again. */
    saved(files: readonly string[]) {
      if (!slot || !items.some((i) => i.file && files.includes(i.file))) return
      slot.page.close()
      slot = undefined
      over.give()
    },
    /** Draws them at Project time t. What went wrong is on the slot, as for a Scene. */
    draw(t: number): unknown {
      if (!slot || slot.total === undefined || slot.error || o.taken()) return
      const mine = slot
      const failed = (e: unknown) => {
        mine.drawError = errorText(e)
        o.trouble()
      }
      try {
        const later = mine.page.draw(frameAt(t, o.fps) / o.fps)
        if (mine.drawError) (delete mine.drawError, o.trouble())
        return later && Promise.resolve(later).catch(failed)
      } catch (e) {
        failed(e)
      }
    },
    /** Once the page is there and has drawn the Frame on the Stage. */
    async there() {
      await opening
      await over.draw(o.time())
    },
    /** This picture of the film with what lies over it now, for a copy of the Stage. */
    onto(picture: HTMLCanvasElement): HTMLCanvasElement {
      const mine = items.length && slot?.total !== undefined && !slot.error ? slot.page.canvas() : null
      if (!mine) return picture
      const both = Object.assign(document.createElement('canvas'), { width: picture.width, height: picture.height })
      const g = both.getContext('2d')!
      g.drawImage(picture, 0, 0)
      g.drawImage(mine, 0, 0, both.width, both.height)
      return both
    },
  }
  return over
}
export type OverStage = ReturnType<typeof wireOverStage>
