import { kapecut } from '../bridge'

/** The line on the start screens that says which Brand the film gets (ADR 0041), with the others and none in its list. Hidden for who has no Brand. wrong: hears why one could not be used. */
export function brandLine(wrong: (e: unknown) => void) {
  const el = Object.assign(document.createElement('label'), { className: 'speaks brand-line', hidden: true })
  const list = document.createElement('select')
  el.append('Brand:', list)
  const draw = async () => {
    const [{ all }, name] = await Promise.all([kapecut.brands.list(), kapecut.brands.ofNew()])
    // One that was changed or deleted since the film got it is still the film's
    const own = name !== null && !all.some((b) => b.name === name)
    list.replaceChildren(...(own ? [new Option(name, name)] : []), ...all.map((b) => new Option(b.name, b.id)), new Option('None', ''))
    list.selectedIndex = [...list.options].findIndex((o) => o.text === (name ?? 'None') && (name !== null || !o.value))
    el.hidden = !all.length && name === null
  }
  list.addEventListener('change', async () => {
    list.disabled = true // Start waits for no copy, so nothing else is picked meanwhile
    await kapecut.brands.pick(list.value || null).catch(wrong)
    list.disabled = false
    await draw().catch(wrong)
    list.focus()
  })
  return { el, draw: () => draw().catch(wrong) }
}
