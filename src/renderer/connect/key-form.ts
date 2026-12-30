import { kapecut } from '../bridge'
import { $ } from '../dom'
import { SERVICES, serviceOf, type KeyInfo, type KeyProblem, type ServiceId } from './services'
import { keyProblemSays } from './words'

// The form for an API key in Connect your AI (ADR 0028): which service, the key, and one button of the dialog that tries it.

type Given = { key: [service: ServiceId, key: string, address: string, model: string] }

/** open: Return in a field. out: takes the key that is kept out of KapeCut. */
export function wireKeyForm({ open, out }: { open: () => void; out: () => Promise<void> }) {
  const el = $('connect-key') as HTMLFormElement
  const [service, address, model, key] = ['service', 'address', 'model', 'text'].map((id) => $(`connect-key-${id}`)) as [HTMLSelectElement, HTMLInputElement, HTMLInputElement, HTMLInputElement]
  const [models, page, pays, drop] = ['models', 'page', 'pays', 'out'].map((id) => $(`connect-key-${id}`))
  const now = () => serviceOf(service.value)!
  let kept: KeyInfo | null = null

  const draw = () => {
    const s = now()
    const other = s.id === 'other'
    for (const own of el.querySelectorAll<HTMLElement>('[data-own]')) own.hidden = !other
    page.hidden = other
    page.textContent = `Make a key at ${s.name}`
    pays.textContent = s.pays
    key.placeholder = other ? 'Leave it empty for one on this computer' : ''
    models.hidden = s.models.length < 2
    models.replaceChildren(
      ...(s.models.length < 2 ? [] : s.models).map(({ id, says }, i) => {
        const label = document.createElement('label')
        const radio = Object.assign(document.createElement('input'), { type: 'radio', name: 'connect-key-model', value: id, checked: kept?.service === s.id ? kept.model === id : !i })
        label.append(radio, Object.assign(document.createElement('b'), { textContent: id }), Object.assign(document.createElement('span'), { textContent: says ?? '' }))
        return label
      }),
    )
  }
  service.replaceChildren(...SERVICES.map((s) => new Option(s.name, s.id)))
  service.onchange = () => ((key.value = ''), draw()) // a key is for one service
  page.onclick = () => void kapecut.connect.keyPage(now().id)
  drop.onclick = () => void out()
  el.onsubmit = (e) => e.preventDefault()
  // The button is not in the form, and with more than one field Return alone sends none
  el.onkeydown = (e) => void (e.key === 'Enter' && e.target instanceof HTMLInputElement && !e.repeat && (e.preventDefault(), open()))

  const here = () => /^http:/i.test(address.value.trim())
  const name = () => (now().id === 'other' ? 'That service' : now().name)
  return {
    el,
    begin: (has: KeyInfo | null) => {
      kept = has
      if (has) service.value = has.service
      drop.hidden = !has
      drop.textContent = has ? `Take the key for ${has.name} out` : ''
      draw()
      key.focus()
    },
    /** What is in it, or what is still missing. */
    read: (): Given | string => {
      const s = now()
      if (s.id === 'other' && (!address.value.trim() || !model.value.trim())) return 'Put in the address and the name of the model first.'
      if (!key.value.trim() && !(s.id === 'other' && here())) return 'Paste your key first.'
      const picked = s.id === 'other' ? model.value.trim() : (models.querySelector<HTMLInputElement>('input:checked')?.value ?? '')
      return { key: [s.id, key.value.trim(), address.value.trim(), picked] }
    },
    why: (how: KeyProblem | string) => keyProblemSays(how as KeyProblem, name(), here()) ?? how,
    focus: () => key.focus(),
    /** The key stays in no field. */
    clear: () => void (key.value = ''),
  }
}
