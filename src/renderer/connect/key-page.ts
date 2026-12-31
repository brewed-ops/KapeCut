import { $, errorText } from '../dom'
import type { KeyBridge } from './key-bridge'
import { SERVICES, serviceOf, type KeyInfo, type KeyProblem, type ServiceId } from './services'
import { keyProblemSays } from './words'

// The form for an API key, in a window of its own (ADR 0028, src/main/key/window.ts): which service, the key, and one button that tries it.
const bridge = (window as unknown as { kapecutKey: KeyBridge }).kapecutKey

const form = $('connect-key') as HTMLFormElement
const [service, address, model, key] = ['service', 'address', 'model', 'text'].map((id) => $(`connect-key-${id}`)) as [HTMLSelectElement, HTMLInputElement, HTMLInputElement, HTMLInputElement]
const [models, page, pays, drop] = ['models', 'page', 'pays', 'out'].map((id) => $(`connect-key-${id}`))
const [status, action, later] = ['status', 'action', 'later'].map((id) => $(`connect-ai-${id}`))
const now = () => serviceOf(service.value)!
let kept: KeyInfo | null = null

const draw = () => {
  const s = now()
  const other = s.id === 'other'
  for (const own of form.querySelectorAll<HTMLElement>('[data-own]')) own.hidden = !other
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
const has = (info: KeyInfo | null) => {
  kept = info
  if (info) service.value = info.service
  drop.hidden = !info
  drop.textContent = info ? `Take the key for ${info.name} out` : ''
  draw()
  key.focus()
}
const here = () => /^http:/i.test(address.value.trim())
/** What is in it, or what is still missing. */
const read = (): { service: ServiceId; key: string; address: string; model: string } | string => {
  const s = now()
  const own = s.id === 'other'
  if (own && (!address.value.trim() || !model.value.trim())) return 'Put in the address and the name of the model first.'
  if (!key.value.trim() && !(own && here())) return 'Paste your key first.'
  return { service: s.id, key: key.value.trim(), address: own ? address.value.trim() : '', model: own ? model.value.trim() : (models.querySelector<HTMLInputElement>('input:checked')?.value ?? '') }
}
const take = async () => {
  const given = read()
  if (typeof given === 'string') return void (status.textContent = given)
  status.textContent = 'Checking. This can take a moment.'
  ;(action as HTMLButtonElement).disabled = true
  const how: KeyProblem | 'ready' | { failed: string } = await bridge.take(given).catch((e) => ({ failed: `${errorText(e)}.` }))
  ;(action as HTMLButtonElement).disabled = false
  if (how === 'ready') return void bridge.close()
  status.textContent = typeof how === 'object' ? how.failed : keyProblemSays(how, now().id === 'other' ? 'That service' : now().name, here())
  key.focus()
}

service.onchange = () => ((key.value = ''), draw()) // a key is for one service
page.onclick = () => void bridge.page(now().id)
drop.onclick = async () => {
  await bridge.drop()
  has(null)
  status.textContent = 'The key is out of KapeCut. To end it for good, delete it on the page where you made it.'
}
action.onclick = () => void take()
later.onclick = () => void bridge.close()
form.onsubmit = (e) => e.preventDefault()
addEventListener('keydown', (e) => {
  if (e.key === 'Escape') void bridge.close()
  // The button is not in the form, and with more than one field Return alone sends none
  if (e.key === 'Enter' && e.target instanceof HTMLInputElement && !e.repeat && !(action as HTMLButtonElement).disabled) e.preventDefault(), void take()
})

const all = $('connect-ai')
const { kept: info, refused, only } = await bridge.begin()
service.replaceChildren(...(only ? [serviceOf(only)!] : SERVICES).map((s) => new Option(s.name, s.id)))
service.parentElement!.hidden = !!only
if (only) $('connect-key-title').textContent = `Your key for ${serviceOf(only)!.name}`
has(info)
if (refused && info) status.textContent = `${info.name} does not take the key you have. Put in another one.`
await document.fonts.ready
new ResizeObserver(() => void bridge.tall(all.getBoundingClientRect().height)).observe(all) // the first time shows the window
