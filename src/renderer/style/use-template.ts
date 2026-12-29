import { kapecut } from '../bridge'
import { $, errorText, lockConfirm } from '../dom'
import type { ListedTemplate } from './template'

/**
 * Makes a Template the Project's Style (#83). When the files of the Style it has were edited, the confirm asks first. True
 * once it is in; false when the user kept the old one. Throws what main refused.
 */
export const useTemplate = (t: ListedTemplate) => replaceStyle(t.name, (sure) => kapecut.templates.use(t.id, sure))

/** useTemplate for a Style from anywhere: use has main put it in, and asks first when it answers 'edited'. */
export async function replaceStyle(name: string, use: (sure: boolean) => Promise<'done' | 'edited'>): Promise<boolean> {
  if ((await use(false)) === 'done') return true
  const dialog = $('replace-style') as HTMLDialogElement
  const [status, ok, cancel] = [$('replace-style-status'), $('replace-style-ok'), $('replace-style-cancel')]
  if (dialog.open) return false
  $('replace-style-text').textContent = `Replace the look of your film with ${name}?`
  status.textContent = ''
  dialog.showModal()
  return new Promise((answer) => {
    let done = false
    ok.onclick = async () => {
      lockConfirm(dialog, true)
      try {
        await use(true)
        done = true
      } catch (e) {
        status.textContent = errorText(e) // still open: it can be tried again
      } finally {
        lockConfirm(dialog, false)
      }
      if (done) dialog.close()
    }
    cancel.onclick = () => dialog.close()
    dialog.addEventListener('close', () => answer(done), { once: true })
  })
}
