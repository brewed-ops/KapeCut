import { kapecut } from '../bridge'
import { atWork } from '../connect/ais'
import { nameOf } from '../connect/words'
import { $, errorText } from '../dom'
import { icon } from '../icons'
import { addedSays, counted, findSkills, MOST_SKILLS, withSays, type Added, type Skill } from './skills'

// Skills for the user's AI (ADR 0038): the control where a film is asked for, on the new Project's screen and in the ask box, and the list it opens: those with the
// film, those on this computer, and one from a file. One dropped on either, or anywhere while one is in sight, comes in the same way.

const TOLD = 'skills-told' // localStorage: the line about people you trust was read
const FEW = 8 // more of them get a field to search in
let all: Skill[] = []
const heard: (() => void)[] = []
const controls: { el: HTMLElement; pop: HTMLElement; open(): void; say(text: string): void }[] = []
const seen = () => controls.find((c) => c.el.checkVisibility())

export const refreshSkills = async () => {
  all = await kapecut.skills.list().catch((e) => (console.error('[kapecut] The skills of the film could not be read:', e), []))
  heard.forEach((tell) => tell())
}

const CONFIRM = `<dialog class="confirm" id="trust-skill" aria-labelledby="trust-skill-title" closedby="any">
  <h2 class="eyebrow" id="trust-skill-title">Add a skill</h2>
  <p>A skill is directions for your AI. Add only ones from people you trust.</p>
  <div class="row"><button id="trust-skill-cancel">Cancel</button><button class="primary" id="trust-skill-ok">Go on</button></div>
</dialog>`
/** Before the first one from a file, once on this computer. */
const trusted = () =>
  new Promise<boolean>((answer) => {
    if (localStorage.getItem(TOLD)) return answer(true)
    const dialog = $('trust-skill') as HTMLDialogElement
    let yes = false
    $('trust-skill-ok').onclick = () => ((yes = true), localStorage.setItem(TOLD, '1'), dialog.close())
    $('trust-skill-cancel').onclick = () => dialog.close()
    dialog.addEventListener('close', () => answer(yes), { once: true })
    dialog.showModal()
    $('trust-skill-cancel').focus()
  })

let busy = false
/** Adds one or more, one after the other, and says what came of it in the list of the control in sight. */
async function take(jobs: (() => Promise<Added | null>)[], fromFile: boolean) {
  if (busy) return
  busy = true
  const at = seen()
  try {
    if (fromFile && !(await trusted())) return
    at?.open()
    at?.say('')
    const says: string[] = []
    for (const job of jobs) {
      const added = await job()
      if (added) says.push(addedSays(added))
      await refreshSkills()
    }
    const who = atWork()
    if (says.length) at?.say([...says, who && `${nameOf(who)} is at work: it counts from the next thing you ask for.`].filter(Boolean).join(' '))
  } catch (e) {
    at?.say(`${errorText(e)}.`)
  } finally {
    busy = false
  }
}

let count = 0
/** The control and its list. small: for the ask box, a button alone. */
export function skillsControl(small = false) {
  const el = Object.assign(document.createElement('div'), { className: small ? 'skills-pick' : 'speaks skills-row' })
  const says = document.createElement('p')
  const button = Object.assign(document.createElement('button'), { type: 'button' })
  const pop = Object.assign(document.createElement('div'), { className: 'pop skills-pop', popover: 'auto', id: `skills-${++count}` })
  pop.setAttribute('role', 'dialog')
  pop.setAttribute('aria-label', 'Skills for your AI')
  pop.innerHTML = `
    <p class="lead">A skill tells your AI how to work: a look, a way to move, a way to tell a story.</p>
    <ul class="with" aria-label="With this film"></ul>
    <p class="says" role="status"></p>
    <div class="here ready"><b>Ready in KapeCut</b><ul aria-label="Ready in KapeCut"></ul></div>
    <div class="here"><b>On this computer</b><input type="search" aria-label="Search the skills on this computer" placeholder="Search" /><ul aria-label="On this computer"></ul></div>
    <div class="files"><button type="button">Choose a file</button><button type="button">Choose a folder</button><span>or drop one here</span></div>`
  button.popoverTargetElement = pop
  el.append(...(small ? [] : [says]), button)
  document.body.append(pop) // no rule of its screen is meant for it
  const [mine, status, ready, readyList, here, search, list] = ['.with', '.says', '.ready', '.ready ul', '.here:not(.ready)', 'input', '.here:not(.ready) ul'].map((q) => pop.querySelector<HTMLElement>(q)!)
  const field = search as HTMLInputElement
  const [file, folder] = pop.querySelectorAll<HTMLButtonElement>('.files button')
  let found: Skill[] = [] // on this computer

  const row = (skill: Skill, press: () => unknown, off = false) => {
    const li = document.createElement('li')
    const act = Object.assign(document.createElement('button'), { type: 'button', title: off ? 'Take it off' : skill.about })
    const text = off ? document.createElement('div') : act
    text.append(Object.assign(document.createElement('b'), { textContent: skill.name }), Object.assign(document.createElement('span'), { textContent: skill.about }))
    if (off) act.innerHTML = icon('dismiss'), act.setAttribute('aria-label', `Take off ${skill.name}`), (text.title = skill.about), li.append(text)
    act.addEventListener('click', () => void press())
    li.append(act)
    return li
  }
  const drawHere = () => {
    const free = found.filter((s) => !all.some((a) => a.name.toLowerCase() === s.name.toLowerCase()))
    const adds = (s: Skill) => row(s, () => take([() => kapecut.skills.add(s.id)], false))
    const [ours, others] = [free.filter((s) => s.ready), free.filter((s) => !s.ready)]
    ready.hidden = !ours.length
    readyList.replaceChildren(...ours.map(adds))
    here.hidden = !others.length
    field.hidden = others.length <= FEW
    const shown = findSkills(others, field.hidden ? '' : field.value)
    list.replaceChildren(...(shown.length ? shown.map(adds) : [Object.assign(document.createElement('li'), { textContent: 'None of them fits.' })]))
  }
  const draw = () => {
    const line = withSays(all)
    says.textContent = says.title = line
    if (small) {
      button.innerHTML = `${icon('document')}<span></span>`
      button.querySelector('span')!.textContent = all.length > 1 ? `${all.length} skills` : (all[0]?.name ?? 'Add a skill')
      button.title = all.length ? line : 'Directions for your AI: a look, a way to move, a way to tell a story'
      button.setAttribute('aria-label', all.length ? `${line}. Change` : 'Add a skill')
      if (all.length) button.dataset.has = String(all.length)
      else delete button.dataset.has
    } else {
      button.textContent = all.length ? 'Change' : 'Add a skill'
      button.setAttribute('aria-label', all.length ? 'Change the skills' : 'Add a skill')
    }
    const had = mine.contains(document.activeElement)
    mine.hidden = !all.length
    mine.replaceChildren(
      ...all.map((s) =>
        row(s, async () => {
          status.textContent = ''
          await kapecut.skills.remove(s.id).then(() => (status.textContent = `Took off ${s.name}.`), (e) => (status.textContent = `${errorText(e)}.`))
          await refreshSkills()
        }, true),
      ),
    )
    const full = counted(all) >= MOST_SKILLS
    pop.toggleAttribute('data-full', full)
    if (full && !status.textContent) status.textContent = `${MOST_SKILLS} skills are the most a film can have.`
    drawHere()
    if (had) (mine.querySelector<HTMLElement>('button') ?? file).focus()
    if (pop.matches(':popover-open')) place()
  }
  const place = () => {
    const at = button.getBoundingClientRect()
    const { offsetWidth: w, offsetHeight: h } = pop
    pop.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, at.left))}px`
    pop.style.top = `${at.bottom + 6 + h < innerHeight - 8 ? at.bottom + 6 : Math.max(8, at.top - 6 - h)}px`
  }
  const look = async () => {
    found = await kapecut.skills.here().catch((e) => (console.error('[kapecut] The skills on this computer could not be read:', e), []))
    drawHere()
    if (pop.matches(':popover-open')) place()
  }
  pop.addEventListener('toggle', (e) => {
    if ((e as ToggleEvent).newState !== 'open') return void ((status.textContent = ''), (field.value = ''))
    draw()
    place()
    void look()
  })
  addEventListener('resize', () => pop.matches(':popover-open') && pop.hidePopover())
  pop.addEventListener('keydown', (e) => e.stopPropagation()) // no key here is the editor's
  field.addEventListener('input', () => (drawHere(), place()))
  file.addEventListener('click', () => void take([() => kapecut.skills.choose('file')], true))
  folder.addEventListener('click', () => void take([() => kapecut.skills.choose('folder')], true))
  heard.push(draw)
  controls.push({
    el, pop,
    open: () => pop.matches(':popover-open') || (pop.showPopover({ source: button }), place()),
    say: (text) => ((status.textContent = text), pop.matches(':popover-open') && place()),
  })
  draw()
  return el
}

/** Hears a drop before all others do: a skill is no file of the film. The skills are read by refreshSkills, once main knows the film. */
export function wireSkills() {
  document.body.insertAdjacentHTML('beforeend', CONFIRM)
  const over = (e: DragEvent) => (e.dataTransfer?.types.includes('Files') && !document.querySelector('dialog[open]') && controls.find((c) => c.el.checkVisibility() && [c.el, c.pop].some((el) => el.contains(e.target as Node)))) || undefined
  const mark = (on?: { el: HTMLElement }) => controls.forEach((c) => c.el.classList.toggle('aim', c === on))
  addEventListener('dragover', (e) => {
    const on = over(e)
    mark(on)
    if (!on) return
    e.preventDefault()
    e.stopImmediatePropagation()
    window.dispatchEvent(new DragEvent('dragleave')) // for all that show where a file of the film would land
  }, true)
  addEventListener('dragleave', (e) => e.isTrusted && !e.relatedTarget && mark(), true)
  const passed = new WeakSet<Event>()
  addEventListener('drop', (e) => {
    mark()
    const files = [...(e.dataTransfer?.files ?? [])]
    const on = over(e)
    // Elsewhere only one thing that may be a skill is asked about: no picture, video, sound or font is.
    if (passed.has(e) || !files.length || !seen() || document.querySelector('dialog[open]') || (!on && (files.length > 1 || /^(image|video|audio|font)\//.test(files[0].type)))) return
    e.preventDefault()
    e.stopImmediatePropagation()
    window.dispatchEvent(new DragEvent('dragleave'))
    const adds = () => take(files.map((f) => () => kapecut.skills.take(f)), true)
    if (on) return void adds()
    const { target, clientX, clientY } = e
    void kapecut.skills.is(files[0]).catch(() => false).then((yes) => {
      if (yes) return adds()
      const data = new DataTransfer()
      data.items.add(files[0])
      const again = new DragEvent('drop', { dataTransfer: data, clientX, clientY, bubbles: true, cancelable: true })
      passed.add(again)
      ;(target ?? window).dispatchEvent(again) // no skill: on to who takes files of the film
    })
  }, true)
}
