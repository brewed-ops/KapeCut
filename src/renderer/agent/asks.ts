import { sceneText } from './connect-prompt'

// What KapeCut's own buttons ask the user's AI for, in a film begun here (#122). change.md names these words and says how each is done, so a change here
// is one there too (asks.test.ts). The user reads them in the list of what was asked.
export const ASKS = {
  notes: 'Fix my open Notes.',
  editable: 'Make every Part of my film one I can change by hand.',
  redraw: 'Redraw my film in the look it has now.',
  look: 'Write down the look of my film, so I can save it as a Template.',
}
export const BROKEN = 'does not work any more. Put it right.'
/** error: the page's own words, on one line and cut short. */
export const brokenAsk = (file: string, error: string) => `${file} ${BROKEN} KapeCut shows: ${sceneText(error)}`

/** In the menus. */
export const ASK_LABELS = { notes: 'Ask your AI to fix the open Notes', editable: 'Ask your AI to make all Parts editable', redraw: 'Ask your AI to redraw the film in its look' }
