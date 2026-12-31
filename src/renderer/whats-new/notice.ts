import type { UpdateStatus } from '../../main/update-status'
import { firstOf, sectionsOf } from './changelog'

export type Act = 'download' | 'install' | 'byLine' | 'later' | 'hide' | 'all'
export type NoticeView = {
  title: string
  /** What is new in it, a few words each. */
  leads: string[]
  text: string
  /** 0 to 100 while it is fetched. */
  percent?: number
  /** The first is the main one. */
  buttons: { label: string; act: Act }[]
}

const LEADS = 3
const LATER = { label: 'Later', act: 'later' } as const
const BY_LINE = { label: 'Copy the line and open Terminal', act: 'byLine' } as const
export const BY_LINE_SAYS = 'In Terminal press Command + V, then Return. KapeCut closes and opens again as the new one.'

/** What the notice, and the top of What's new, say about a newer version. null: nothing the user has to know. A check that failed is not: without internet KapeCut is silent. */
export function noticeView(s: UpdateStatus): NoticeView | null {
  if (!('version' in s) || !s.version) return null
  const name = `KapeCut ${s.version}`
  const leads = firstOf(sectionsOf(s.notes ?? ''), LEADS)
  switch (s.state) {
    case 'available': return { title: `${name} is out`, leads, text: '', buttons: [{ label: 'Update now', act: 'download' }, LATER, { label: 'See all', act: 'all' }] }
    case 'out': return { title: `${name} is out`, leads, text: `${s.why ? `${s.why} ` : ''}Terminal can put the new one in. ${BY_LINE_SAYS}`, buttons: [BY_LINE, LATER, { label: 'See all', act: 'all' }] }
    case 'downloading':
      return s.percent < 100
        ? { title: `Getting ${name}`, leads: [], text: 'You can go on working.', percent: s.percent, buttons: [{ label: 'Hide', act: 'hide' }] }
        : { title: `Getting ${name}`, leads: [], text: 'Downloaded. KapeCut checks it now, which can take a minute.', percent: 100, buttons: [{ label: 'Hide', act: 'hide' }] }
    case 'ready': return { title: `${name} is ready`, leads: [], text: 'KapeCut closes and opens again as the new one. Your film is saved, and it is there when KapeCut is back.', buttons: [{ label: 'Restart to update', act: 'install' }, LATER] }
    case 'error': return { title: 'The update did not work', leads: [], text: `${s.message.replace(/\.?$/, '.')} This KapeCut still works as before.${s.byLine ? ` Or let Terminal put the new one in. ${BY_LINE_SAYS}` : ''}`, buttons: [{ label: 'Try again', act: 'download' }, ...(s.byLine ? [{ label: 'Use Terminal', act: 'byLine' as const }] : []), LATER] }
  }
}

/** Whether the notice comes by itself, once nothing else is in the way. */
export const comesUp = (s: UpdateStatus) => noticeView(s) !== null && !('quiet' in s && s.quiet)
