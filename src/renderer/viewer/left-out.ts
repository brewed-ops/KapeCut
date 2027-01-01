/** Stretches of the film that are played past, in Project time, in order and apart from each other. */
export type LeftOut = readonly { from: number; to: number }[]

/** The time in the film without them; inside one it is where that one begins. */
export const without = (out: LeftOut, t: number) => t - out.reduce((sum, { from, to }) => sum + Math.max(0, Math.min(t, to) - from), 0)
/** The other way: the time in the film as it is. */
export const withThem = (out: LeftOut, t: number) => out.reduce((t, { from, to }) => (t >= from - 1e-9 ? t + to - from : t), t)
/** The same time, or as far after a stretch as it was into it. */
export const pastThem = (out: LeftOut, t: number) => out.reduce((t, { from, to }) => (t >= from - 1e-9 && t < to - 1e-9 ? t + to - from : t), t)
