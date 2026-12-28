import { kapecut } from '../bridge'
import { $, errorText, lockConfirm } from '../dom'
import type { ListedTemplate } from './template'

/**
 * Makes a Template the Project's Style (#83). When the files of the Style it has were edited, the confirm asks first. True
 * once it is in; false when the user kept the old one. Throws what main refused.
 */
export async function useTemplate(t: ListedTemplate): Promise<boolean> {
  if ((await kapecut.templates.use(t.id, false)) === 'done') return true
  const dialog = $('replace-style') as HTMLDialogElement
  const [status, ok, cancel] = [$('replace-style-status'), $('replace-style-ok'), $('replace-style-cancel')]
  if (dialog.open) return false
  $('replace-style-text').textContent = `Replace this Project's Style with ${t.name}?`
  status.textContent = ''
  dialog.showModal()
  return new Promise((answer) => {
    let done = false
    ok.onclick = async () => {
      lockConfirm(dialog, true)
      try {
        await kapecut.templates.use(t.id, true)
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
