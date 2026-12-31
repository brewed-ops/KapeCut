import { kapecut } from '../bridge'
import { $, errorText, lockConfirm } from '../dom'
import type { Brands } from './brand'
import { filmBrand } from './film-brand'

/** What of the film a Brand would change: how many words and shapes, and whether there are captions. */
type There = { over: number; captions: boolean }
const things = ({ over, captions }: There) => [over && `${over} ${over > 1 ? 'words and shapes' : 'thing'} on top`, captions && 'the captions'].filter(Boolean).join(' and ')

/**
 * The film's Brand in its own controls (ADR 0041): which one it has, or the user's to give it one. What is in the film already is changed only after a question.
 * give: change is whether what is there gets it too. Styles: film-brand.css.
 */
export function wireGiveBrand(o: { there(): There; give(id: string, change: boolean): Promise<void>; paused(): boolean; say(text: string): void }) {
  const [row, now, open] = [$('film-brand'), $('film-brand-now'), $('film-brand-give')]
  const [dialog, which, text, detail, status, keep, ok] = [$('give-brand') as HTMLDialogElement, $('give-brand-which') as HTMLSelectElement, ...['text', 'detail', 'status', 'keep', 'ok'].map((id) => $(`give-brand-${id}`))]
  let brands: Brands | undefined
  const draw = () => {
    const has = filmBrand()
    row.hidden = !has && !brands?.all.length
    now.textContent = now.title = has?.name ?? 'None'
    open.hidden = !!has
  }
  const read = async () => {
    brands = await kapecut.brands.list().catch(() => undefined)
    draw()
  }
  open.addEventListener('click', async () => {
    if (o.paused()) return o.say('Change the film once the Export is done')
    await read()
    if (!brands?.all.length) return
    which.replaceChildren(...brands.all.map((b) => Object.assign(document.createElement('option'), { value: b.id, textContent: b.name })))
    which.value = brands.used ?? brands.all[0].id
    const there = o.there()
    const what = things(there)
    text.textContent = what ? `Change ${what} to its fonts and colours too?` : 'Its logo, colours and fonts come first when you add something.'
    detail.textContent = what ? 'Your clips stay as they are. Undo takes all of it back.' : 'The film gets its own copy. It stays the same when you change the brand in Settings.'
    keep.hidden = !what
    keep.textContent = there.over + Number(there.captions) > 1 ? 'Keep them' : 'Keep it'
    ok.textContent = what ? 'Change' : 'Use it'
    status.textContent = ''
    dialog.showModal()
  })
  const give = async (change: boolean) => {
    lockConfirm(dialog, true)
    try {
      await o.give(which.value, change)
      dialog.close()
    } catch (e) {
      status.textContent = errorText(e)
    } finally {
      lockConfirm(dialog, false)
    }
  }
  $('give-brand-cancel').addEventListener('click', () => dialog.close())
  keep.addEventListener('click', () => void give(false))
  ok.addEventListener('click', () => void give(true))
  $('settings-panel').addEventListener('close', () => void read()) // where they are made
  void read()
  return { draw }
}
