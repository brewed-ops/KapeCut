import type { Trouble } from '../../main/fetched'
import type { ToolsState } from '../../main/video-tools'

// What KapeCut says while it fetches the video tools (#121). Plain words: no program is named.

export const TROUBLE: Record<Trouble, string> = {
  offline: 'KapeCut cannot reach the internet, so the video tools are not here yet.',
  full: 'This computer is full. The video tools need 400 MB.',
  blocked: 'This computer does not let the video tools run. Ask the person who looks after it.',
  failed: 'The video tools did not come through. Try again, or get the newest KapeCut.',
}

/** The line under the header, null when there is nothing to say. does: what its one button does. */
export function barSays(state: ToolsState): { text: string; button: string; does: 'stop' | 'begin' } | null {
  if (state.kind === 'getting') return { text: 'Getting the video tools. You can go on meanwhile.', button: 'Stop', does: 'stop' }
  if (state.kind === 'stopped') return { text: 'The video tools are not here yet. Clips and Export need them.', button: 'Get them', does: 'begin' }
  if (state.kind === 'problem') return { text: TROUBLE[state.why], button: 'Try again', does: 'begin' }
  return null
}

/** What a step that needs them says meanwhile, '' when it need not wait. */
export function waitSays(state: ToolsState): string {
  if (state.kind === 'ready') return ''
  return state.kind === 'problem' ? TROUBLE[state.why] : 'Waiting for the video tools'
}
