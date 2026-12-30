import { $ } from '../dom'

const PAGE = `<dialog class="confirm" id="rename-project" aria-labelledby="rename-project-title" closedby="any">
  <form><h2 class="eyebrow" id="rename-project-title">Rename the Project</h2>
  <input id="rename-project-name" aria-label="Name" required maxlength="60" autocomplete="off" />
  <p class="detail">The name of your film, also of the video you export. Its folder on this computer, and the list of Recent Projects, keep the name they have.</p>
  <div class="row"><button type="button" id="rename-project-cancel">Cancel</button><button class="primary">Rename</button></div></form>
</dialog>`

/** Asks for another name for the open Project. The folder keeps its own: the user's AI works in it by that path. */
export function askName(now: string, rename: (name: string) => void) {
  if (document.querySelector('dialog[open]')) return
  if (!document.getElementById('rename-project')) document.body.insertAdjacentHTML('beforeend', PAGE)
  const dialog = $('rename-project') as HTMLDialogElement
  const input = $('rename-project-name') as HTMLInputElement
  input.value = now
  dialog.querySelector('form')!.onsubmit = (e) => {
    e.preventDefault()
    const name = input.value.trim()
    if (name && name !== now) rename(name)
    dialog.close()
  }
  $('rename-project-cancel').onclick = () => dialog.close()
  dialog.showModal()
  input.select()
}
