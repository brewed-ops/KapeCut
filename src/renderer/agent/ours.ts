// Which way the open Project is made (#122): begun on KapeCut's own screens, where KapeCut runs the user's AI and a button asks it, or by a program
// the user runs beside KapeCut, which gets prompts to copy. One place, so no screen offers the one in the other.

let now = true // as index.html's body says
const heard = new Set<() => void>()
/** True for a film begun in KapeCut, and while nothing is begun yet. */
export const isOurs = () => now
export function setOurs(on: boolean) {
  now = on
  document.body.toggleAttribute('data-ours', on)
  heard.forEach((cb) => cb())
}
/** Said where a broken project.json stops something. then: what to do once it is mended. */
export const brokenSays = (then: string) => (now ? `Something in your film is broken. Ask your AI to fix it, then ${then}` : `project.json has an error. Fix it, save, then ${then}`)
/** Called now and on every change. */
export const onOurs = (cb: () => void) => (heard.add(cb), cb())
