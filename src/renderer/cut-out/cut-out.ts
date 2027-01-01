import type { FetchState, Trouble } from '../../main/fetched'

// "Cut out the speaker" (ADR 0033): what main, the hidden window and the page tell each other, and the words for it. No program is named.

/** The speaker of a clip without what is behind them: a see-through Video file beside the clip, in .kapecut/footage.json, which main alone writes. */
export type CutOut = {
  file: string
  /** The clip it was made from. */
  of: string
  /** Seconds of that clip it has. A picture in it has the same second as in the clip. */
  from: number
  to: number
  /** Pictures a second it was made for, when that was fewer than the clip has: a clip at twice the speed shows every second one. */
  fps?: number
}
/** One clip to cut out. page: the Scene page that shows it. name: for the user. from, to: the seconds the film uses. fps: Frames a second the film needs of it. */
export type CutAsk = { file: string; page: string; name: string; from: number; to: number; fps: number }

/** How it went. seconds: worked out. rough: of them, where the edge jumps. nobody: where no person was found. */
export type CutSeen = { seconds: number; rough: number; nobody: number }
/** still: a PNG of the speaker alone. takes: seconds for all of it on this computer. */
export type CutLook = { still: Uint8Array; takes: number; rough: boolean }

export type CutState =
  | { kind: 'none' }
  | ({ ask: CutAsk } & (
      | { kind: 'getting'; tools: FetchState; size: number }
      | { kind: 'looking' }
      | { kind: 'nobody' }
      | ({ kind: 'asks' } & CutLook)
      /** left: seconds, not there until a few Frames are done. */
      | { kind: 'working'; done: number; left?: number }
      /** made: it was not there already. placed: it is in the film. */
      | { kind: 'done'; cut: CutOut; seen?: CutSeen; placed?: true }
      /** KapeCut closed, or broke down, before it was done. */
      | { kind: 'left' }
      | { kind: 'failed'; why: string }
    ))

/** The dialog is open for these. */
export const inDialog = ({ kind }: CutState) => kind === 'getting' || kind === 'looking' || kind === 'nobody' || kind === 'asks'

export function timeSays(seconds: number): string {
  if (seconds < 50) return `${Math.max(10, Math.ceil(seconds / 10) * 10)} seconds`
  const minutes = Math.round(seconds / 60)
  if (minutes < 60) return minutes <= 1 ? 'a minute' : `${minutes} minutes`
  const hours = Math.round(minutes / 30) / 2
  return hours === 1 ? 'an hour' : `${hours} hours`
}

const TROUBLE: Record<Trouble, (size: number) => string> = {
  offline: () => 'KapeCut cannot reach the internet. It needs it only this once.',
  full: (size) => `This computer is full. This needs ${size} MB.`,
  blocked: () => 'This computer does not let KapeCut do this. Ask the person who looks after it.',
  failed: () => 'What this needs did not come through. Try again.',
}

/** What the dialog says. go: the name of its main button, when it has one. */
export function dialogSays(state: CutState): { text: string; detail?: string; done?: number; go?: string } {
  if (state.kind === 'getting') {
    const { tools, size } = state
    if (tools.kind === 'problem') return { text: TROUBLE[tools.why](size), go: 'Try again' }
    return { text: `Getting what this needs: ${size} MB, only once.`, detail: 'Your video stays on this computer.', ...(tools.kind === 'getting' && { done: tools.done }) }
  }
  if (state.kind === 'looking') return { text: 'Looking at your clip.', detail: 'A still comes first, so you can judge it before the work begins.' }
  if (state.kind === 'nobody') return { text: 'KapeCut found no person in this clip.', detail: 'It can cut out real people only, best when they are near and in good light. Your clip stays as it is.' }
  if (state.kind === 'asks') {
    const takes = `This takes about ${timeSays(state.takes)} on this computer. A calm background works best.`
    return state.rough ? { text: takes, detail: 'The edge is not clean in this clip and will flicker. The background is busy, or a lot moves. Look at the still closely.', go: 'Go on all the same' } : { text: takes, detail: 'You can go on editing meanwhile.', go: 'Go on' }
  }
  return { text: '' }
}

export type CutLine = { text: string; done?: number; buttons: { says: string; does: 'go' | 'stop' }[] }
const ok = [{ says: 'OK', does: 'stop' as const }]
/** The line under the header, null when there is nothing to say. */
export function lineSays(state: CutState): CutLine | null {
  if (state.kind === 'none' || inDialog(state)) return null
  const { name } = state.ask
  if (state.kind === 'working') return { text: `Cutting out the speaker of ${name}. ${state.left === undefined ? 'You can go on meanwhile' : `About ${timeSays(state.left)} left`}.`, done: state.done, buttons: [{ says: 'Stop', does: 'stop' }] }
  if (state.kind === 'left') return { text: `Cutting out the speaker of ${name} was not finished.`, buttons: [{ says: 'Go on', does: 'go' }, { says: 'Leave it', does: 'stop' }] }
  if (state.kind === 'failed') return { text: `The speaker of ${name} is not cut out: ${state.why}`, buttons: ok }
  if (state.kind !== 'done') return null
  const { seen } = state
  const faults = seen
    ? [
        ...(seen.nobody >= 0.5 ? [`for ${timeSays(seen.nobody)} no person was found, so only what is behind shows there`] : []),
        ...(seen.rough >= 1 ? [`the edge flickers for ${seen.rough > seen.seconds * 0.8 ? 'most of it' : `about ${timeSays(seen.rough)}`}`] : []),
      ]
    : []
  return { text: `The speaker of ${name} is cut out${faults.length ? `, but ${faults.join(', and ')}` : ''}. Undo brings the background back.`, buttons: ok }
}

/** What the film uses of a clip: seconds of it, and Frames a second it needs of it. */
export type Used = Pick<CutAsk, 'from' | 'to' | 'fps'>
/** Whether a cut-out has all the film uses of its clip. A Frame may be missing at either end. */
export const covers = (cut: Pick<CutOut, 'from' | 'to' | 'fps'>, used: Used) => cut.from <= used.from + 0.05 && cut.to >= used.to - 0.05 && (cut.fps ?? Infinity) >= used.fps - 0.05
