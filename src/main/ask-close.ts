import type { MessageBoxOptions } from 'electron'

/** What is asked before KapeCut closes while an Export runs. agent: the AI at work too, by its name. */
export const closeQuestion = (agent?: string): MessageBoxOptions => ({
  type: 'question',
  buttons: ['Stop and close', 'Keep working'],
  defaultId: 1,
  cancelId: 1,
  message: agent ? `The Export is not done yet, and ${agent} is still working on this film. Stop both and close KapeCut?` : 'The Export is not done yet. Stop it and close KapeCut?',
  detail: `${agent ? `What ${agent} finished is kept. ` : ''}The film stays as it is, but there is no video file of it until you export again.`,
})

/** The one question before the window closes or the app quits, both of which would throw a running Export away. ask: true to stop it. */
export function askClose(o: { exporting(): boolean; ask(): Promise<boolean> }) {
  let asking = false
  let sure = false
  return {
    /** The window is closing or the app is quitting. again: does it once more, after a yes. */
    leaving(e: { preventDefault(): void }, again: () => void) {
      if (sure || !o.exporting()) return
      e.preventDefault()
      if (asking) return
      asking = true
      void o.ask().then((yes) => yes && ((sure = true), again())).finally(() => (asking = false))
    },
    /** The computer shuts down or the user logs out: a question would stop that. Something else may, so not for good. */
    shutdown() {
      sure = true
      setTimeout(() => (sure = false), 60_000).unref()
    },
  }
}
