import type { Into, Taken } from '../footage/footage'

// What the second screen of a new Project says (#115), and where a file goes that was dropped beside the boxes. Pure.

export function lengthSays(seconds: number) {
  const s = Math.max(1, Math.round(seconds))
  if (s < 60) return s === 1 ? '1 second' : `${s} seconds`
  return `${Math.floor(s / 60)} min${s % 60 ? ` ${s % 60} s` : ''}`
}

/** What the box says after files came in: only what the user cannot see for themselves. */
export function refusedSays({ added, already, refused }: Taken) {
  if (refused.length === 1) return `${refused[0].name} was not added: ${refused[0].why}.`
  if (refused.length) return `${refused.length} files were not added. ${refused.map((r) => `${r.name}: ${r.why}.`).join(' ')}`
  if (added.length || !already.length) return ''
  return already.length === 1 ? `${already[0].name} is here already.` : 'These clips are here already.'
}

/** The line beside the button that goes on. adding: the box a video is coming into. */
export function whySays({ follow, adding }: { follow: boolean; adding: Into | null }) {
  if (!follow) return adding === 'follow' ? 'Your video is coming in. You can write your notes meanwhile.' : 'Add the video to follow first.'
  return adding === 'footage' ? 'Your clips are still coming in. You can go on.' : ''
}

/** The box for files over neither, or pasted. follow: that one is taken. */
export const boxFor = ({ follow, count }: { follow: boolean; count: number }): Into => (follow || count > 1 ? 'footage' : 'follow')

export const isLink = (text: string) => /^(https?:\/\/|www\.)\S+$/i.test(text.trim())
