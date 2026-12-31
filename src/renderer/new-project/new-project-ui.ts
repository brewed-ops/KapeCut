import { kapecut } from '../bridge'
import { $, errorText } from '../dom'
import { focusFirst } from '../menus/commands'
import { PLATFORMS, WIDE_PLATFORMS, type PlatformId } from '../zone/zone'
import type { Way } from './brief'
import { FIRST, SHAPES, withPlatform, zoneSays, type Choice, type Shape } from './choice'
import { wirePreview } from './preview'

const PAGE = `
  <div class="shape"><canvas aria-hidden="true"></canvas><p id="new-zone" role="status"></p></div>
  <div class="ask">
    <h2 id="new-title" tabindex="-1">Where will you post it?</h2>
    <div class="pick" id="new-platforms" role="group" aria-labelledby="new-title"></div>
    <h3 id="new-size">Size</h3>
    <div class="pick" id="new-shapes" role="radiogroup" aria-labelledby="new-size"></div>
    <h3 id="new-how">How do you want to start?</h3>
    <div class="ways" role="group" aria-labelledby="new-how">
      <button data-way="follow"><b>Follow a video</b><span>Drop in a video you like and your own files. No writing needed.</span></button>
      <button data-way="scratch"><b>From scratch</b><span>Say what you want in your own words. Add photos, a logo or music if you like.</span></button>
      <button data-way="hand"><b>Edit it myself</b><span>Put your clips, photos and music in and cut them by hand. No AI needed.</span></button>
    </div>
    <button class="own-agent" data-way="agent">Use my own AI program</button>
    <p id="new-status" role="alert"></p>
  </div>`

/**
 * The first screen of a new Project (#113, the approved mockup): where the film will be posted, its shape and how to start, in
 * the editor's place, which is hidden meanwhile (new-project.css). A way in writes the choice into project.json, then calls
 * started. Nothing is written before.
 */
export function wireNewProject(started: (choice: Choice, way: Way) => unknown) {
  const screen = $('new')
  screen.innerHTML = PAGE
  const preview = wirePreview(screen.querySelector('canvas')!, $('new-zone'))
  const ways = [...screen.querySelectorAll<HTMLButtonElement>('[data-way]')]
  let choice = FIRST

  const platforms = [...[...PLATFORMS, ...WIDE_PLATFORMS].map((p) => ({ id: p.id as PlatformId | null, name: p.name })), { id: null, name: 'Somewhere else' }].map(({ id, name }) => {
    const button = Object.assign(document.createElement('button'), { textContent: name })
    button.addEventListener('click', () => set(withPlatform(choice, id)))
    $('new-platforms').append(button)
    return { id, button }
  })
  const shapes = SHAPES.map(({ id, name, ratio }) => {
    const label = document.createElement('label')
    const radio = Object.assign(document.createElement('input'), { type: 'radio', name: 'new-shape', value: id })
    radio.addEventListener('change', () => set({ ...choice, shape: id as Shape }))
    label.append(radio, name, Object.assign(document.createElement('small'), { textContent: ratio }))
    $('new-shapes').append(label)
    return { id, radio }
  })
  const set = (next: Choice) => {
    choice = next
    for (const { id, button } of platforms) button.setAttribute('aria-pressed', String(id ? choice.platforms.includes(id) : !choice.platforms.length))
    for (const { id, radio } of shapes) radio.checked = id === choice.shape
    preview.show(choice)
    const says = zoneSays(choice)
    if ($('new-zone').textContent !== says) $('new-zone').textContent = says // read out once per change
  }

  const show = (on: boolean) => {
    screen.hidden = !on
    screen.classList.toggle('open', on)
    preview.play(on)
  }
  const busy = (on: boolean) => ways.forEach((b) => (b.disabled = on))
  const start = async (way: Way) => {
    if (ways[0].disabled) return
    busy(true)
    $('new-status').textContent = ''
    try {
      await kapecut.project.start(choice)
      show(false)
      await started(choice, way)
    } catch (e) {
      $('new-status').textContent = errorText(e)
    } finally {
      busy(false)
    }
  }
  for (const b of ways) b.addEventListener('click', () => void start(b.dataset.way as Way))

  return {
    /** Asks, from this choice on. */
    open(from: Choice = FIRST) {
      set(from)
      show(true)
      focusFirst($('new-title')) // the question is read out; Tab goes on to the first answer
    },
    showing: () => !screen.hidden,
    start,
  }
}
