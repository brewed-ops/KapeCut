import { kapecut } from '../bridge'
import { $, errorText, lockConfirm } from '../dom'
import { sharePack } from './pack-ui'
import { MAX_NAME, type ListedTemplate } from './template'

const PAGE = `<dialog class="confirm" id="rename-template" aria-labelledby="rename-template-title" closedby="any">
  <form><h2 class="eyebrow" id="rename-template-title">Rename the Template</h2>
  <input id="rename-template-name" aria-label="Name" required maxlength="${MAX_NAME}" autocomplete="off" />
  <p class="detail">Films made with it keep their look.</p>
  <p id="rename-template-status" role="status"></p>
  <div class="row"><button type="button" id="rename-template-cancel">Cancel</button><button class="primary" id="rename-template-ok">Rename</button></div></form>
</dialog>
<dialog class="confirm" id="delete-template" aria-labelledby="delete-template-title" closedby="any">
  <form><h2 class="eyebrow" id="delete-template-title">Delete the Template</h2>
  <p id="delete-template-text"></p>
  <p class="detail">It moves to the trash. Films made with it keep their look.</p>
  <p id="delete-template-status" role="status"></p>
  <div class="row"><button type="button" id="delete-template-cancel">Cancel</button><button class="primary" id="delete-template-ok">Delete</button></div></form>
</dialog>`

/** Opens one of the two, and calls back once main has done it. A refusal shows in it, still open. */
function ask(id: 'rename-template' | 'delete-template', act: () => Promise<void>, done: () => unknown) {
  if (document.querySelector('dialog[open]')) return
  const dialog = $(id) as HTMLDialogElement
  const status = $(`${id}-status`)
  status.textContent = ''
  dialog.querySelector('form')!.onsubmit = async (e) => {
    e.preventDefault()
    lockConfirm(dialog, true)
    try {
      await act()
    } catch (e) {
      return void (status.textContent = errorText(e))
    } finally {
      lockConfirm(dialog, false)
    }
    dialog.close()
    await done()
  }
  $(`${id}-cancel`).onclick = () => dialog.close()
  dialog.showModal()
}

/**
 * Share, Rename and Delete under the picked Template, in host, for one the user saved (#85). changed: the list on disk is another now.
 * Returns what shows them for a Template, or hides them.
 */
export function ownTemplateActions(host: HTMLElement, changed: () => unknown) {
  if (!document.getElementById('rename-template')) document.body.insertAdjacentHTML('beforeend', PAGE)
  const row = Object.assign(document.createElement('div'), { className: 'tpl-own', hidden: true })
  const [share, rename, remove] = ['Share', 'Rename', 'Delete'].map((textContent) => Object.assign(document.createElement('button'), { textContent }))
  row.append(share, rename, remove)
  host.append(row)
  let t: ListedTemplate | undefined
  share.onclick = () => void sharePack(t!)
  rename.onclick = () => {
    const { id, name } = t!
    const input = $('rename-template-name') as HTMLInputElement
    input.value = name
    ask('rename-template', () => kapecut.templates.rename(id, input.value), changed)
    input.select()
  }
  remove.onclick = () => {
    const { id, name } = t!
    $('delete-template-text').textContent = `Delete ${name}?`
    ask('delete-template', () => kapecut.templates.delete(id), changed)
  }
  return (now: ListedTemplate | undefined) => {
    t = now
    row.hidden = !now?.own
  }
}
