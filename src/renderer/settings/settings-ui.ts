import type { Settings, Theme } from '../../main/settings'
import { kapecut } from '../bridge'
import { setIdleMinutes } from '../agent/status-ui'
import { ais, lookAis, onAis } from '../connect/ais'
import { connect } from '../connect/connect-ui'
import { opensAis } from '../connect/pick-ui'
import { wireAccounts } from '../connect/accounts-ui'
import { wireNext } from '../connect/next-ui'
import { accountSays, pickSays } from '../connect/words'
import { $, errorText } from '../dom'
import { icon } from '../icons'
import { provide } from '../menus/commands'
import { probeH264 } from '../viewer/probe'
import { osOf, setupRows } from '../setup/setup'
import { updateView, type Run } from './updates'

/** Draws Settings' copy of the recent Projects (General), again whenever one leaves the list (#18). */
export const showSettingsRecent = (recent: HTMLElement[]) =>
  $('settings-recent').replaceChildren(...(recent.length ? recent : [Object.assign(document.createElement('span'), { textContent: 'None yet' })]))

/**
 * Settings, File > Settings, a modal panel (#114): General (the AI, idle minutes, whether the film is built live, recent Projects,
 * buttons the caller built), Appearance (the theme), Setup (the encoder and tool checks) and Updates (the version, the
 * launch check's result and its one button). Values are saved in settings.json by main, which checks them.
 */
export function wireSettings(recent: HTMLElement[], settings: Settings) {
  let { idleMinutes, theme } = settings
  const panel = $('settings-panel') as HTMLDialogElement
  const input = $('idle-minutes') as HTMLInputElement
  const say = (text: string) => ($('settings-status').textContent = text)
  const open = () => {
    say('') // an old refusal is not news
    panel.showModal()
    void showAi()
  }
  // Which AI KapeCut starts (#112): what was known last, asked again on each opening, as the user may have signed out elsewhere.
  const [change, key] = ['change-ai', 'change-key'].map($)
  key.addEventListener('click', () => void connect({ key: true }))
  const drawAi = () => {
    const now = ais()
    if (!now) return
    const { name, not, act } = pickSays(now)
    $('your-ai').textContent = now.used ? `${name}, ${now.used === 'key' ? 'with your key' : accountSays(now, now.used) || 'signed in'}` : not ? `${name}, ${not}` : name
    change.textContent = act
    $('your-key').textContent = now.key ? now.key.name === now.key.model ? now.key.model : `${now.key.name}, model ${now.key.model}` : 'None. For an AI service where you make a key.'
    key.textContent = now.key ? 'Change' : 'Add'
  }
  const showAi = () => lookAis().catch((e) => ($('your-ai').textContent = `KapeCut could not look: ${errorText(e)}`))
  opensAis(change, { says: say })
  wireAccounts($('accounts'), say)
  wireNext($('next-ai'), say)
  onAis(drawAi)
  drawAi()
  provide({ settings: { run: open } })
  // However it closes (Escape, a click outside, Close, a recent Project), focus goes back to what had it. A click
  // outside (closedby="any") blurs the idle minutes, which saves what was typed, like any field.
  $('settings-close').addEventListener('click', () => panel.close())
  // Escape wherever focus is; capture, so it runs first and is the only thing Escape does (a Note being added stays).
  // It drops what was typed, so the blur saves nothing.
  document.addEventListener(
    'keydown',
    (e) => {
      if (e.key !== 'Escape' || !panel.open) return
      e.stopPropagation()
      e.preventDefault()
      input.value = String(idleMinutes)
      panel.close()
    },
    true,
  )
  // Typing in the panel is not the transport's or the Notes' keys (the panel takes focus from a click on its text).
  panel.addEventListener('keydown', (e) => panel.open && e.stopPropagation()) // not while it fades out, still holding the focus

  const nav = [...panel.querySelectorAll<HTMLButtonElement>('nav button')]
  for (const b of nav)
    b.addEventListener('click', () => {
      for (const n of nav) {
        if (n === b) n.setAttribute('aria-current', 'true')
        else n.removeAttribute('aria-current')
        panel.querySelector<HTMLElement>(`section[data-section="${n.dataset.section}"]`)!.hidden = n !== b
      }
      $('settings-title').textContent = b.textContent
    })

  showSettingsRecent(recent)
  $('settings-recent').addEventListener('click', (e) => e.target instanceof HTMLButtonElement && panel.close()) // the opening says how it went

  input.value = String(idleMinutes)
  setIdleMinutes(idleMinutes)
  input.addEventListener('change', async () => {
    try {
      idleMinutes = await kapecut.settings.setIdleMinutes(input.valueAsNumber) // main refuses all but 1 to 120
      setIdleMinutes(idleMinutes)
      say('')
    } catch (e) {
      input.value = String(idleMinutes)
      say(errorText(e))
    }
  })

  // Whether the AI is asked for steps (ADR 0022): each prompt reads it when it is made, so a Run that goes on is not changed.
  const live = $('live-build')
  const showLive = (on: boolean) => live.setAttribute('aria-checked', String(on))
  showLive(!settings.liveBuildOff)
  live.addEventListener('click', async () => {
    const was = live.getAttribute('aria-checked') === 'true'
    showLive(!was)
    try {
      await kapecut.settings.setSwitch('liveBuildOff', was)
      say(document.body.hasAttribute('data-running') ? 'Your AI is at work. This counts the next time you start it.' : '')
    } catch (e) {
      showLive(was)
      say(errorText(e))
    }
  })

  const radios = panel.querySelectorAll<HTMLInputElement>('input[name="theme"]')
  const showTheme = () => radios.forEach((r) => (r.checked = r.value === theme))
  showTheme()
  for (const r of radios)
    r.addEventListener('change', async () => {
      try {
        theme = await kapecut.settings.setTheme(r.value as Theme) // repaints the page; main refuses an unknown theme
        say('')
      } catch (e) {
        showTheme()
        say(errorText(e))
      }
    })

  // Updates (#138): the version, the launch check's result, and one button for the next step.
  const update = $('update-action') as HTMLButtonElement
  let run: Run | null = null // a bridge method's name: tsc fails if the two drift apart
  update.addEventListener('click', () => run && kapecut.updates[run]().then(() => say(''), (e) => say(errorText(e))))
  kapecut.updates.onStatus((s) => {
    const view = updateView(s)
    $('update-text').textContent = view.text
    update.hidden = !view.button
    update.textContent = view.button
    update.disabled = !view.run
    run = view.run
  })
  void kapecut.updates.version().then((v) => ($('app-version').textContent = `v${v}`))

  for (const b of $('ffmpeg-about').querySelectorAll('button')) b.addEventListener('click', () => void kapecut.videoTools.about(b.dataset.about as 'licence' | 'source'))

  const encoder = $('encoder')
  Promise.all([probeH264(), kapecut.tools()]).then(
    ([h264, tools]) => {
      // "no" is for what stops work. What is optional says why it is not there; one way to H.264 is enough.
      const item = (label: string, ok: boolean, optional?: string | false) =>
        `<span>${label} <b class="${ok || optional ? '' : 'no'}">${ok ? `${icon('checkmark-circle')}yes` : optional || `${icon('dismiss-circle')}no`}</b></span>`
      encoder.innerHTML =
        item('H.264 hardware', h264.hardware, h264.software && 'Not needed') + item('H.264 software', h264.software, h264.hardware && 'Not needed') +
        setupRows(tools, osOf(navigator.platform)).map((r) => item(r.id === 'ffmpeg' ? 'Video tools' : r.name, r.ok, r.optional)).join('')
      console.log('[kapecut] probe', JSON.stringify({ h264, tools }))
    },
    (e) => (encoder.textContent = `Startup check failed: ${e}`),
  )
}
