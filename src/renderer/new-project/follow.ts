import { unheardSays, type Into, type Own, type Taken } from '../footage/footage'

// What the second screen of a new Project says (#115), and where a file goes that was dropped beside the boxes. Pure.

export function lengthSays(seconds: number) {
  const s = Math.max(1, Math.round(seconds))
  if (s < 60) return s === 1 ? '1 second' : `${s} seconds`
  return `${Math.floor(s / 60)} min${s % 60 ? ` ${s % 60} s` : ''}`
}

/** What one of the user's files is, under its name. */
export function detailSays(own: Own) {
  if (!('kind' in own)) return `Clip, ${lengthSays(own.seconds)}`
  if (own.kind === 'image') return own.logo ? 'Logo' : 'Picture'
  return own.kind === 'sound' ? `Sound, ${lengthSays(own.seconds)}` : `Font, ${own.family}`
}

/** Whether a file on its way in can be the video to follow, by its name. */
export const isVideo = (name: string) => /\.(mp4|mov|m4v|webm|mkv|avi|wmv|flv|mpe?g|m2?ts|3gp)$/i.test(name)

const MOST_NAMED = 3 // refused files: a folder may hold hundreds
/** What the box says after files came in: only what the user cannot see for themselves. */
export function refusedSays({ added, already, refused, unheard }: Taken): string {
  if (unheard) return [refusedSays({ added, already, refused, stopped: false }), ...unheardSays({ unheard }).map((s) => `${s}.`)].filter(Boolean).join(' ')
  if (refused.length === 1) return `${refused[0].name} was not added: ${refused[0].why}.`
  if (refused.length) return `${refused.length} files were not added. ${refused.slice(0, MOST_NAMED).map((r) => `${r.name}: ${r.why}.`).join(' ')}${refused.length > MOST_NAMED ? ` And ${refused.length - MOST_NAMED} more.` : ''}`
  if (added.length || !already.length) return ''
  return already.length === 1 ? `${already[0].name} is here already.` : 'These files are here already.'
}

/** The line beside the button that goes on. adding: the box a video is coming into. seconds: how long the one to follow is. */
export function whySays({ follow, adding, seconds = 0 }: { follow: boolean; adding: Into | null; seconds?: number }) {
  if (!follow) return adding === 'follow' ? 'Your video is coming in. You can write your notes meanwhile.' : 'Add the video to follow first.'
  if (adding === 'footage') return 'Your files are still coming in. You can go on.'
  if (seconds <= 90) return ''
  // Measured with Claude: 10 s a moment. One lasts about 4.5 s where there are few cuts, and there are 120 at most (study/moments.ts).
  const minutes = (Math.min(120, seconds / 4.5) * 10) / 60
  return `Studying a video this long takes about ${Math.max(5, Math.round(minutes / 5) * 5)} minutes and uses more of your plan. A short part works as well.`
}

/** The box for files over neither, or pasted. follow: that one is taken. */
export const boxFor = ({ follow, count }: { follow: boolean; count: number }): Into => (follow || count > 1 ? 'footage' : 'follow')

export const isLink = (text: string) => /^(https?:\/\/|www\.)\S+$/i.test(text.trim())

/** What helps to begin when nobody knows what to write (#119). begins: the user goes on from it; else it is a whole wish. */
export const TAPS = [
  { name: 'Sell something', text: 'I want to sell ', begins: true },
  { name: 'Teach something', text: 'I want to show people how to ', begins: true },
  { name: 'Tell a story', text: 'This is the story of ', begins: true },
  { name: 'Announce something', text: 'I want to announce ', begins: true },
  { name: 'Use my website', text: 'Use my website: ', begins: true },
  { name: '15 seconds long', text: 'Make it 15 seconds long.', begins: false },
  { name: 'Funny', text: 'Make it funny.', begins: false },
] as const
type Tap = (typeof TAPS)[number]

/** Where a tap puts its words and where the user writes on. It only ever adds: a line of its own, nothing that is there already. */
export function withTap(text: string, tap: Tap): { at: number; put: string; caret: number } {
  // A beginning nobody finished yet: the end of its line.
  let open = -1
  let end = 0
  for (const line of text.split('\n')) {
    end += line.length
    if (TAPS.some((t) => t.begins && line.trimEnd().endsWith(t.text.trimEnd()) && (tap.begins ? t === tap : true))) open = end
    end++
  }
  const at = text.length
  const put = (tap.begins ? open >= 0 : text.includes(tap.text)) ? '' : (text && !/\n$/.test(text) ? '\n' : '') + tap.text
  return { at, put, caret: open >= 0 ? open : at + put.length }
}

/** The line beside Start. starting: it was pressed. */
export function scratchSays({ words, adding, starting }: { words: boolean; adding: boolean; starting: boolean }) {
  if (!words) return 'Write a few words first.'
  if (!adding) return ''
  return starting ? 'Your film starts when your files are in.' : 'Your files are still coming in. You can press Start.'
}
