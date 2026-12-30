import type { Pic } from './light'
import type { Plan } from './replay'

/** What a picture is asked for with. sharp: the first Frame, which fills the window. null: it cannot be had now. */
export type Ask = (time: number, sharp: boolean) => Promise<Pic | null>

const EARLY = 8 // pictures of the build come before the sharp one of the first Frame
const AT_ONCE = 2

/**
 * The film's pictures for a Replay build (ADR 0026). They are drawn by the hidden window (ADR 0025), in the order they are needed, while the
 * Crew is at work already: nobody waits for them. What is not there in time has a stand-in: the nearest one that is, else the Scene's small picture.
 */
export function gather(plan: Plan, ask: Ask, small: (scene: number) => Pic | null) {
  const got: (Pic | null)[] = plan.pictures.map(() => null)
  const chosen = new Map<number, Pic | null>() // by view: once it is on screen it stays what it is
  let first: Pic | null = null
  let over = false
  const one = async (i: number) => {
    const [time, sharp] = i < 0 ? [0, true] : [plan.pictures[i], false]
    for (let tries = 0; tries < 2 && !over; tries++) {
      const pic = await ask(time, sharp).catch(() => null)
      if (!pic) continue
      if (over) return void ('close' in pic && pic.close())
      if (sharp) first = pic
      else got[i] = pic
      return
    }
  }
  const run = async () => {
    const order = [...got.keys()]
    order.splice(EARLY, 0, -1)
    const next = async () => {
      while (order.length && !over) await one(order.shift()!)
    }
    await Promise.all(Array.from({ length: AT_ONCE }, next))
  }
  const near = (i: number, not: Pic | null): Pic | null => {
    if (got[i]) return got[i]
    const time = plan.pictures[i]
    const best = [...got.keys()].filter((n) => got[n] && got[n] !== not).sort((a, b) => Math.abs(plan.pictures[a] - time) - Math.abs(plan.pictures[b] - time))[0]
    if (best !== undefined) return got[best]
    return small(plan.film.scenes.findIndex((s) => time >= s.start && time < s.end)) ?? not
  }
  const start = () => plan.pictures.indexOf(Math.min(...plan.pictures))
  return {
    done: run(),
    /** What view v shows. */
    view(v: number): Pic | null {
      if (v < 0 || !plan.views[v]) return null
      let pic = chosen.get(v) ?? null
      if (!pic) chosen.set(v, (pic = near(plan.views[v].picture, chosen.get(v - 1) ?? null)))
      return pic
    },
    picture: (i: number) => near(i, null),
    /** The Frame the film plays from, or one near it. */
    first: () => first ?? near(start(), null),
    any: (n: number) => near(n % got.length, null),
    again: () => chosen.clear(),
    free() {
      over = true
      for (const pic of [...got, first]) if (pic && 'close' in pic) pic.close()
    },
  }
}
