/** Says it, in place of what this one said before; '' takes that off again, and never what another said. */
export type Say = (text: string) => void

/** ms: how long a message is there at least, unless it is over before. */
export const readTime = (text: string) => 2000 + 60 * text.length

/**
 * What the app has to tell the user, on one line: why something did not happen, or what did. Everyone who has something to say has
 * a teller of their own. The newest message shows. It stays until its teller takes it off, another is said, the user closes it, or
 * they go on: `touched`, a press or a key, after there was time to read it. show: draws the line; '' is none.
 */
export function createMessages(show: (text: string) => void, now: () => number) {
  type Message = { text: string; since: number; stays: boolean }
  const said = new Map<Say, Message>() // the newest last
  const newest = () => [...said.values()].at(-1)
  const drop = (gone: (m: Message) => boolean) => {
    const was = newest()
    for (const [who, m] of said) if (gone(m)) said.delete(who)
    if (newest() !== was) show(newest()?.text ?? '')
  }
  return {
    /** stays: what it says is a state, such as a file that cannot be read. Presses do not end it, and it is there again after a newer message. */
    teller({ stays = false } = {}): Say {
      const say: Say = (text) => {
        const mine = said.get(say)
        if (!text) return drop((m) => m === mine)
        for (const [who, m] of said) if (who === say || !m.stays) said.delete(who)
        said.set(say, { text, since: now(), stays })
        show(text)
      }
      return say
    },
    touched: () => drop((m) => !m.stays && now() - m.since >= readTime(m.text)),
    close: () => drop((m) => m === newest()),
  }
}
