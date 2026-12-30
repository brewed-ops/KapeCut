import { kapecut } from '../bridge'
import { $ } from '../dom'
import { menusChanged } from '../menus/commands'
import { isOurs, onOurs } from './ours'
import { agentStatus, HANDSHAKES, IDLE_MS } from './status'

const LABEL = { none: 'AI not connected', active: 'AI active', idle: 'AI idle' }
/** What the header shows after its fixed "AI": the state, short. */
const FACE = { none: 'not connected', active: 'active', idle: 'idle', working: 'working' }

// A file there but unreadable right now (mid-write) answers 500: it exists.
const exists = (file: string) => fetch(`/project/${file}`, { method: 'HEAD', cache: 'no-store' }).then((r) => r.status !== 404, () => false)
const hasHandshake = async () => (await Promise.all(HANDSHAKES.map(exists))).includes(true)

let idleMs = IDLE_MS
let connected = false
let running = false
/** True once the Agent's handshake is in the open Project. */
export const isConnected = () => connected
let redraw = () => {} // the status's own redraw, once it is wired
let active = () => {} // and what counts as activity
let rest = () => {} // and its end
const LATE = 2000 // ms: the folder's watch tells of a file a moment after it was saved
let over = -Infinity // when the last Run ended: what is heard right after it was still the Run's
const late = () => Date.now() < over + LATE

/** "AI working" in place of the status, while the Crew shows what the Agent saves (#76). The live text keeps the status: the
 * Crew log reads out the work. */
export const showWorking = (on: boolean) => {
  if (on && !late()) active() // a line in the activity log is no saved file, but it is work
  $('agent-status').toggleAttribute('data-working', on)
}

/** KapeCut runs the Agent itself (ADR 0016): it is connected and active, whatever the files say so far, and at rest once the Run ends. */
export function setRunning(on: boolean) {
  if (running === on) return
  running = on
  over = on ? -Infinity : Date.now()
  if (!on) rest(), $('agent-status').removeAttribute('data-working')
  redraw()
}

/** Sets the idle time (Settings), before or after the status is wired; then it follows at once. */
export function setIdleMinutes(minutes: number) {
  idleMs = minutes * 60_000
  redraw()
}

/**
 * The header's Agent status for the open Project (ADR 0005), and the Connect bar under the Stage, shown until
 * the Agent is connected. Activity is every
 * file event main forwards that the app did not write itself, and pointer, key or wheel input in the window (Scene
 * frames take none). opened: which open of the Project this is, so the page's own reloads (Set-up state turning into
 * the editor) keep the last activity, and opening the Project again starts idle.
 */
export async function wireAgentStatus(opened: number) {
  const box = $('agent-status')
  // One face per state, stacked, so a change cross-fades in place (app.css); the live text stays the one label read out.
  $('agent-status-faces').replaceChildren(
    ...Object.entries(FACE).map(([face, label]) => {
      const span = document.createElement('span')
      Object.assign(span.dataset, { face, label })
      return span
    }),
  )
  const key = `agent-activity:${opened}`
  let last = Number(sessionStorage.getItem(key)) || -Infinity
  let timer: ReturnType<typeof setTimeout> | undefined
  const show = () => {
    const now = Date.now()
    const status = running ? 'active' : agentStatus(connected, last, now, idleMs)
    clearTimeout(timer)
    if (status === 'active' && !running) timer = setTimeout(show, last + idleMs - now) // the exact idle moment
    // A film begun here has nothing to connect by hand: KapeCut asks for the AI when it needs one.
    box.hidden = status === 'none' && isOurs()
    $('connect-bar').hidden = connected || running || isOurs()
    if (box.dataset.s === status) return // the live region speaks only on a change
    box.dataset.s = status
    $('agent-status-text').textContent = box.title = LABEL[status]
    menusChanged() // Crew names it by the same state
  }
  const activity = () => {
    last = Date.now()
    sessionStorage.setItem(key, String(last))
    show()
  }
  // Only the newest check counts: a write and a delete in quick succession may answer out of order.
  let checks = 0
  const check = async () => {
    const n = ++checks
    const found = await hasHandshake()
    if (n === checks) connected = found
  }
  // Listening before the first check, so a handshake written meanwhile is not missed. Deleting it (or its folder)
  // disconnects; the skill leaves one handshake, deleting an old claude.json once it writes agent.json.
  kapecut.onFileSaved(async (file, own) => {
    const ofRun = late()
    if (HANDSHAKES.some((h) => file === h || h.startsWith(file + '/'))) await check()
    if (own || ofRun) show()
    else activity()
  })
  for (const type of ['pointerdown', 'keydown', 'wheel']) window.addEventListener(type, activity, { capture: true, passive: true })
  await check()
  setInterval(show, 60_000) // also catches a timer the OS held back while asleep
  redraw = show
  active = activity
  rest = () => (sessionStorage.removeItem(key), (last = -Infinity))
  if (late()) rest(), show() // a Run that ended while the page loaded
  onOurs(show) // only now: never a flash of the wrong state before the check
}
