import type { Ready } from '../../main/getting-ready'
import { TROUBLE } from '../video-tools/words'

// What the window that gets KapeCut ready says (ADR 0044). Plain words: no program is named but in ffmpeg's own reason.

/** ok: done. now: at work. wait: not its turn yet. no: it did not work. opt: can be left out. */
export type Row = { id: 'computer' | 'tools' | 'video' | 'ai'; name: string; is: 'ok' | 'now' | 'wait' | 'no' | 'opt'; says: string; done?: number }

/** "macOS 27.3, arm64" as people call it. */
export const computerSays = (computer: string) => computer.replace(/, arm64$/, ', Apple chip').replace(/^(macOS.*), x64$/, '$1, Intel chip').replace(/^Windows 10\.0\.(\d+), x64$/, (_, build) => `Windows ${build >= 22000 ? 11 : 10}`)

/** ai: who is signed in, null while nobody is. */
export function rowsOf({ computer, tools, video }: Ready, ai: string | null): Row[] {
  const full = tools.kind === 'problem' && tools.why === 'full'
  const has = tools.kind === 'ready'
  return [
    full ? { id: 'computer', name: 'Your computer', is: 'no', says: TROUBLE.full } : { id: 'computer', name: 'Your computer', is: 'ok', says: computerSays(computer) },
    {
      id: 'tools',
      name: 'Video tools',
      ...(has ? { is: 'ok', says: 'They are here' }
        : tools.kind === 'getting' ? { is: 'now', says: `Downloading, ${Math.round(tools.done * 100)}%. Only once`, done: tools.done }
        : tools.kind === 'problem' && !full ? { is: 'no', says: TROUBLE[tools.why] }
        : tools.kind === 'stopped' ? { is: 'no', says: 'The download was stopped' }
        : { is: 'wait', says: 'They read your clips and make your video' }),
    },
    {
      id: 'video',
      name: 'Video test',
      ...(!has || video.kind === 'waiting' ? { is: 'wait', says: 'KapeCut reads a short video of its own, as it will read yours' }
        : video.kind === 'testing' ? { is: 'now', says: 'Reading a short video' }
        : video.kind === 'fine' ? { is: 'ok', says: 'Videos can be read and made here' }
        : { is: 'no', says: `KapeCut could not read its own short video here: ${video.why}` }),
    },
    { id: 'ai', name: 'Your AI', ...(ai ? { is: 'ok', says: ai } : { is: 'opt', says: 'Not connected yet. You can also edit by hand' }) },
  ]
}

/** Something did not work, and nothing is under way. */
export const isStuck = ({ tools, video }: Ready) => tools.kind === 'problem' || tools.kind === 'stopped' || (tools.kind === 'ready' && video.kind === 'failed')
