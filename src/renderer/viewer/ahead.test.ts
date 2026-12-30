import { describe, expect, it } from 'vitest'
import { createAhead, type Moment } from './ahead'
import type { AheadAnswer } from './ahead-job'

type Asked = { file: string; v: number; given: string; at?: number; judge?: number[] }

/** A film of Scenes a.html, b.html..., 10 Frames each at 10 fps. Each picture says what it was drawn from. */
function film(files = ['a.html', 'b.html'], more: Partial<{ light: string[]; most: number; no: (file: string, at: number) => boolean }> = {}) {
  const order = [...files]
  const states = new Map(files.map((f) => [f, { v: 1, given: 'own' }]))
  const asked: Asked[] = []
  const at = { frame: 0, speed: 0, loop: undefined as { from: number; to: number } | undefined }
  let [piece, closed]: [number | null, number] = [0, 0]
  let shape = {}
  let gate: Promise<void> | undefined
  const ahead = createAhead<string>({
    fps: 10,
    most: more.most ?? 1e9,
    settle: 0,
    film: () => shape,
    frames: () => order.length * 10,
    moments: (f): Moment[] => [{ scene: Math.floor(f / 10), file: order[Math.floor(f / 10)], at: (f % 10) / 10 }],
    state: (file) => states.get(file),
    now: () => at,
    piece: () => piece,
    ask: async (what) => {
      const { v, given } = what
      asked.push({ ...what })
      await gate
      if ('judge' in what) return { light: !!more.light?.includes(what.file) }
      if (more.no?.(what.file, what.at)) return { no: 'threw' }
      return { picture: new TextEncoder().encode(`${what.file} ${v} ${given} ${what.at}`) as Uint8Array<ArrayBuffer> } satisfies AheadAnswer
    },
    keep: (bytes) => new TextDecoder().decode(bytes),
    close: () => void closed++,
  })
  const near = (f: number) => ahead.near(f, 1)[0]?.pictures.join()
  const done = async () => (ahead.look(), await ahead.idle())
  return {
    ahead, asked, at, states, near, done, order,
    closed: () => closed,
    hold: (on: boolean) => (piece = on ? null : 0),
    relaid: () => (shape = {}),
    gated: () => {
      let open = () => {}
      gate = new Promise((r) => (open = () => ((gate = undefined), r())))
      return () => open()
    },
    drawn: () => asked.filter((a) => a.at !== undefined).map((a) => `${a.file[0]}${Math.round(a.at! * 10)}`),
  }
}

describe('drawing ahead', () => {
  it('has a picture of every Frame, each asked for once, and then does nothing more', async () => {
    const f = film()
    expect(f.near(3)).toBeUndefined()
    await f.done()
    expect(f.near(3)).toBe('a.html 1 own 0.3')
    expect(f.near(19)).toBe('b.html 1 own 0.9')
    expect(f.drawn()).toHaveLength(20)
    expect(f.closed()).toBe(1)
    await f.done()
    expect(f.asked).toHaveLength(22) // and each Scene was judged once
  })

  it('begins at the playhead and goes round', async () => {
    const f = film()
    f.at.frame = 15
    await f.done()
    expect(f.drawn().slice(0, 7)).toEqual(['b5', 'b6', 'b7', 'b8', 'b9', 'a0', 'a1'])
  })

  it('goes the way the film plays, past what is over, and stays in a loop first', async () => {
    const f = film()
    Object.assign(f.at, { frame: 5, speed: -1 })
    await f.done()
    expect(f.drawn().slice(0, 4)).toEqual(['a4', 'a3', 'a2', 'a1'])
    const g = film()
    Object.assign(g.at, { frame: 5, speed: 1, loop: { from: 3, to: 8 } })
    await g.done()
    expect(g.drawn().slice(0, 6)).toEqual(['a6', 'a7', 'a3', 'a4', 'a5', 'a8'])
  })

  it('draws nothing of a Scene that plays in time by itself, nor of one that will not open small', async () => {
    const f = film(['a.html', 'b.html'], { light: ['a.html'] })
    await f.done()
    expect(f.near(3)).toBeUndefined()
    expect(f.near(13)).toBe('b.html 1 own 0.3')
    expect(f.drawn()).toHaveLength(10)
  })

  it('opens the next Scene before the film is there, so it does not wait at the cut', async () => {
    const f = film()
    f.at.frame = 2
    await f.done()
    expect(f.asked.slice(0, 2).map((a) => a.judge && a.file)).toEqual(['a.html', 'b.html'])
  })

  it('says that a picture is on its way only while one is', async () => {
    const f = film(['a.html', 'b.html'], { light: ['b.html'], no: (_, at) => at === 0 })
    expect(f.ahead.comes(3)).toBe(false) // not known yet: the Scene may well be light
    const seen: boolean[] = []
    f.hold(true)
    f.done()
    f.hold(false)
    while (!f.drawn().length) await new Promise((r) => setTimeout(r, 1)), seen.push(f.ahead.comes(9))
    await f.ahead.idle()
    expect(f.ahead.comes(0)).toBe(false) // it threw
    expect(f.ahead.comes(13)).toBe(false) // light
    f.states.set('a.html', { v: 1, given: 'moved' })
    expect(f.ahead.comes(3)).toBe(true)
    f.hold(true)
    expect(f.ahead.comes(3)).toBe(false) // nothing is drawn now
  })

  it('asks once for a moment that throws, and has no picture of it', async () => {
    const f = film(['a.html'], { no: () => true })
    await f.done()
    await f.done()
    expect(f.drawn()).toHaveLength(10)
    expect(f.near(3)).toBeUndefined()
  })

  it('gives the last picture there is while the newest is on its way, never one of another Scene or of long ago', async () => {
    const f = film(['a.html', 'b.html'], { no: (file, at) => file === 'b.html' || at > 0.35 })
    await f.done()
    expect([3, 4, 6, 7].map((n) => f.ahead.near(n, 1)[0]?.frame)).toEqual([3, 3, 3, undefined])
    const g = film(['a.html', 'b.html'], { no: (file) => file === 'b.html' })
    await g.done()
    expect([9, 10].map((n) => g.ahead.near(n, 1)[0]?.frame)).toEqual([9, undefined])
    expect(g.ahead.near(10, -1)).toEqual([])
    expect(g.ahead.near(7, 1, 3).map((n) => n.frame)).toEqual([7, 8, 9]) // and those that are due next
  })
})

describe('a picture that is old is never given', () => {
  it('when the Scene was saved, also while it was being drawn', async () => {
    const f = film(['a.html'])
    await f.done()
    f.states.set('a.html', { v: 2, given: 'own' })
    expect(f.near(3)).toBeUndefined()
    const open = f.gated()
    f.ahead.look()
    await new Promise((r) => setTimeout(r, 5))
    f.states.set('a.html', { v: 3, given: 'own' }) // saved again
    open()
    await f.done()
    expect(f.near(3)).toBe('a.html 3 own 0.3')
  })

  it('when a hand edit or a caption is another; the ones from before are there again after an undo', async () => {
    const f = film(['a.html'])
    await f.done()
    f.states.set('a.html', { v: 1, given: 'moved' })
    expect(f.near(3)).toBeUndefined()
    await f.done()
    expect(f.near(3)).toBe('a.html 1 moved 0.3')
    f.states.set('a.html', { v: 1, given: 'own' })
    expect(f.near(3)).toBe('a.html 1 own 0.3')
    expect(f.drawn()).toHaveLength(20)
  })

  it('when the film is cut or put in another order: a moment that is there already is not drawn again', async () => {
    const f = film()
    await f.done()
    f.order.reverse()
    f.relaid()
    expect(f.near(3)).toBe('b.html 1 own 0.3')
    await f.done()
    expect(f.drawn()).toHaveLength(20)
  })

  it('while the Scene is not open', async () => {
    const f = film(['a.html'])
    await f.done()
    f.states.delete('a.html')
    expect(f.near(3)).toBeUndefined()
  })
})

describe('what it takes', () => {
  it('keeps no more than it may, those next to play, and stops there', async () => {
    const one = 'a.html 1 own 0.1'.length
    const f = film(['a.html', 'b.html'], { most: 6 * one })
    f.at.frame = 4
    await f.done()
    expect(f.ahead.bytes()).toBeLessThanOrEqual(6 * one)
    expect([4, 5, 6, 7, 8].map(f.near)).not.toContain(undefined)
    const asked = f.asked.length
    await f.done()
    expect(f.asked).toHaveLength(asked)
    f.at.frame = 14
    await f.done()
    expect([14, 15, 16, 17, 18].map(f.near)).not.toContain(undefined)
    expect(f.ahead.bytes()).toBeLessThanOrEqual(6 * one)
  })

  it('lets go of the pictures of a page that was replaced', async () => {
    const f = film(['a.html'])
    await f.done()
    const bytes = f.ahead.bytes()
    f.states.set('a.html', { v: 2, given: 'own' })
    await f.done()
    expect(f.ahead.bytes()).toBe(bytes)
  })

  it('waits while it is in the way', async () => {
    const f = film()
    f.hold(true)
    f.ahead.look()
    await new Promise((r) => setTimeout(r, 30))
    expect(f.asked).toHaveLength(0)
    f.hold(false)
    await f.ahead.idle()
    expect(f.drawn()).toHaveLength(20)
  })
})
