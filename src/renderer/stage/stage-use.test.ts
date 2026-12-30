import { expect, it } from 'vitest'
import { stageUse, type Exporting } from './stage-use'

const yes = [true, false]
const QUESTIONS = ['work', 'draw', 'give', 'lead', 'lend', 'drawAhead'] as const

// Every state the Stage can be in: who has it, and what is allowed then. A play ends before pages load, and an Export ends both a play and a Replay build.
const TABLE: [who: string, exporting: Exporting, replay: 'covers' | 'plays' | undefined, playing: boolean, may: string][] = [
  ['the film stands still', undefined, undefined, false, 'work draw give lead lend drawAhead'],
  ['the film plays', undefined, undefined, true, 'work draw give drawAhead'],
  ['a Replay build has its pictures over the film', undefined, 'covers', false, 'work give drawAhead'],
  ['a Replay build plays the film', undefined, 'plays', true, 'work draw give drawAhead'],
  ['a Replay build whose film was stopped', undefined, 'plays', false, 'work draw give drawAhead'],
  ['an Export waits, or a Template is saved', 'waits', undefined, false, 'draw give'],
  ['an Export draws', 'draws', undefined, false, ''],
]

it.each(TABLE)('%s', (_who, exporting, replay, playing, answer) => {
  for (const peeking of yes)
    for (const loading of playing ? [false] : yes)
      for (const checking of yes) {
        const may = stageUse(() => exporting, () => ({
          replay: { running: () => !!replay, covers: () => replay === 'covers' },
          playing: () => playing, peeking: () => peeking, loading: () => loading, checking: () => checking,
        }))
        // A drag shows another moment, so nothing is laid over the playhead's. Loading or a check has the graphics card.
        const want = answer.split(' ').filter((q) => q && !(q === 'lend' && peeking) && !(q === 'drawAhead' && (loading || checking)))
        expect(QUESTIONS.filter((q) => may[q]()), JSON.stringify({ peeking, loading, checking })).toEqual(want)
      }
})
