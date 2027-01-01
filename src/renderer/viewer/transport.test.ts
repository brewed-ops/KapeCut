import { describe, expect, it } from 'vitest'
import { createTransport, MAX_SPEED } from './transport'

// A hand-driven clock: tick(ms) advances time and runs the queued animation frame.
function fakeClock() {
  let now = 0
  let queued: (() => void) | null = null
  return {
    now: () => now,
    raf: (cb: () => void) => void (queued = cb),
    tick(ms: number) {
      now += ms
      const cb = queued
      queued = null
      cb?.()
    },
  }
}

function setup(total = 3, fps = 30) {
  const drawn: number[] = []
  const clock = fakeClock()
  const tr = createTransport({ fps, total, draw: (t) => void drawn.push(t), now: clock.now, raf: clock.raf })
  return { tr, drawn, clock }
}

describe('transport', () => {
  it('starts at the time it is given, once the length is known', async () => {
    const drawn: number[] = []
    const tr = createTransport({ fps: 30, total: 0, start: 1.5, draw: (t) => void drawn.push(t), raf: () => {} })
    await tr.reload(async (t) => (drawn.push(t), { total: 3 }))
    expect(drawn).toEqual([1.5, 1.5])
  })

  it('goes to a moment while Scenes load, and stands there once they are in', async () => {
    const { tr, drawn } = setup(3)
    let loaded = (_: { total: number }) => {}
    const loading = tr.reload(() => new Promise((done) => (loaded = done)))
    tr.seek(4)
    expect(drawn).toEqual([]) // into a half-loaded page nothing is drawn
    loaded({ total: 6 })
    await loading
    expect(tr.time).toBe(4)
    expect(drawn.at(-1)).toBe(4)
    tr.seek(9)
    expect(tr.frame).toBe(179) // the last one there is
  })

  it('says that it starts before the first picture, at any speed, and not while Scenes load', async () => {
    const [heard, clock] = [[] as string[], fakeClock()]
    const tr = createTransport({ fps: 30, total: 3, draw: () => void heard.push('picture'), onStart: () => void heard.push(`start ${tr.playing}`), now: clock.now, raf: clock.raf })
    tr.play()
    expect(heard).toEqual(['start true'])
    clock.tick(16)
    expect(heard).toEqual(['start true', 'picture'])
    heard.length = 0
    tr.play(-2)
    expect(heard).toEqual(['start true'])
    tr.pause()
    heard.length = 0
    await tr.reload(async () => (tr.play(), { total: 3 }))
    expect(heard).toEqual(['picture'])
  })

  it('plays past what is left out without standing still, and keeps to the sound after it', () => {
    const clock = fakeClock()
    let sound = 0
    const plays: number[] = []
    const past = (t: number) => (t >= 1 && t < 2 ? t + 1 : t)
    const tr = createTransport({ fps: 30, total: 4, draw: () => {}, past, onPlay: (t) => void plays.push(t), heard: () => past(sound), now: clock.now, raf: clock.raf })
    tr.seek(0.9)
    tr.play()
    const seen: number[] = []
    for (let i = 1; i <= 30; i++) ((sound = i < 7 ? 0.9 + i / 60 : 1.9 + i / 60), clock.tick(1000 / 60), seen.push(tr.time))
    expect(seen.filter((t) => t >= 1 && t < 2)).toEqual([])
    expect(tr.time).toBeCloseTo(2.4, 2) // half a second of playing, and the second between
    expect(plays).toEqual([0.9]) // the sound was not begun anew
  })

  it('steps exactly one Frame and draws Frame f at f / fps', () => {
    const { tr, drawn } = setup()
    tr.step(1)
    tr.step(1)
    tr.step(-1)
    expect(drawn).toEqual([1 / 30, 2 / 30, 1 / 30])
    expect(tr.frame).toBe(1)
    expect(tr.time).toBe(1 / 30)
  })

  it('never steps before Frame 0 or past the last Frame', () => {
    const { tr } = setup(1, 30)
    tr.step(-1)
    expect(tr.frame).toBe(0)
    tr.seek(1)
    tr.step(1)
    expect(tr.frame).toBe(29) // a 1 s Scene at 30 fps has Frames 0..29
  })

  it('scrubbing draws the chosen Scene time and reports its Frame', () => {
    const { tr, drawn } = setup()
    tr.seek(1.5)
    expect(drawn).toEqual([1.5])
    expect(tr.frame).toBe(45)
  })

  it('plays at real speed and stops on the last Frame', () => {
    const { tr, drawn, clock } = setup(1, 30)
    tr.toggle()
    expect(tr.playing).toBe(true)
    clock.tick(500)
    expect(drawn.at(-1)).toBeCloseTo(0.5)
    clock.tick(2000)
    expect(drawn.at(-1)).toBe(29 / 30)
    expect(tr.playing).toBe(false)
    clock.tick(16)
    expect(drawn.at(-1)).toBe(29 / 30)
  })

  it('pause holds the current Scene time', () => {
    const { tr, clock } = setup()
    tr.toggle()
    clock.tick(250)
    tr.toggle()
    clock.tick(1000)
    expect(tr.playing).toBe(false)
    expect(tr.time).toBeCloseTo(0.25)
  })

  it('play from the last Frame starts over at 0', () => {
    const { tr, drawn, clock } = setup(1, 30)
    tr.seek(1)
    tr.toggle()
    clock.tick(100)
    expect(drawn.at(-1)).toBeCloseTo(0.1)
  })

  it('reload keeps the current Scene time and redraws it in the new Scene', async () => {
    const { tr, drawn } = setup()
    tr.seek(1.5)
    let opened = -1
    await tr.reload(async (t) => ((opened = t), { total: 4 }))
    expect(opened).toBe(1.5)
    expect(drawn.at(-1)).toBe(1.5)
    expect(tr.time).toBe(1.5)
  })

  it('ignores play and step while a reload is in flight', async () => {
    const { tr, drawn, clock } = setup()
    tr.seek(1)
    let finish!: () => void
    const reloading = tr.reload(() => new Promise((r) => (finish = () => r({ total: 3 }))))
    tr.step(1)
    tr.toggle()
    clock.tick(100)
    expect(tr.playing).toBe(false)
    expect(drawn).toEqual([1])
    finish()
    await reloading
    expect(drawn).toEqual([1, 1])
  })

  it('stays usable after a reload fails', async () => {
    const { tr } = setup()
    await expect(tr.reload(() => Promise.reject(new Error('broken')))).rejects.toThrow('broken')
    tr.step(1)
    expect(tr.frame).toBe(1)
  })

  it('tells the audio when play starts (at which time) and when it stops, by pause, step, the end or a reload', async () => {
    const calls: (number | 'stop')[] = []
    const clock = fakeClock()
    const tr = createTransport({ fps: 30, total: 1, draw: () => {}, now: clock.now, raf: clock.raf, onPlay: (t) => calls.push(t), onStop: () => calls.push('stop') })
    tr.seek(0.5)
    tr.play()
    tr.pause()
    tr.pause() // already stopped: no second call
    tr.play()
    tr.step(1)
    tr.play()
    clock.tick(2000) // runs past the end
    tr.play()
    await tr.reload(async () => ({ total: 1 }))
    expect(calls).toEqual([0.5, 'stop', 0.5, 'stop', 16 / 30, 'stop', 0, 'stop'])
  })

  it('reload of a shorter Scene clamps to its new last Frame', async () => {
    const { tr } = setup(3, 30)
    tr.seek(2.5)
    await tr.reload(async () => ({ total: 1 }))
    expect(tr.time).toBe(29 / 30)
  })

  it('plays faster with each press of the same way up to the limit, and starts at 1x the other way', () => {
    const { tr } = setup()
    const speeds = [1, 1, 1, 1, 1, -1, -1, 1].map((way) => (tr.shuttle(way as 1 | -1), tr.speed))
    expect(speeds).toEqual([1, 2, 4, 8, 8, -1, -2, 1])
    expect(MAX_SPEED).toBe(8)
    tr.pause()
    expect([tr.speed, tr.playing]).toEqual([0, false])
    tr.shuttle(1)
    expect(tr.speed).toBe(1)
  })

  it('at 4x four seconds pass in one, from where it was when the speed changed', () => {
    const { tr, clock } = setup(20)
    tr.shuttle(1)
    clock.tick(1000)
    tr.shuttle(1)
    tr.shuttle(1)
    clock.tick(1000)
    expect(tr.time).toBeCloseTo(5)
  })

  it('plays backward to the first Frame and stops there; from it, it goes on from the last', () => {
    const { tr, clock } = setup(3)
    tr.seek(1)
    tr.shuttle(-1)
    clock.tick(400)
    expect(tr.time).toBeCloseTo(0.6)
    clock.tick(1000)
    expect([tr.time, tr.playing]).toEqual([0, false])
    tr.shuttle(-1)
    clock.tick(100)
    expect(tr.time).toBeCloseTo(89 / 30 - 0.1)
  })

  it('the audio plays at normal speed forward only', () => {
    const calls: (number | 'stop')[] = []
    const clock = fakeClock()
    const tr = createTransport({ fps: 30, total: 9, draw: () => {}, now: clock.now, raf: clock.raf, onPlay: (t) => calls.push(t), onStop: () => calls.push('stop') })
    tr.seek(3)
    tr.shuttle(1)
    expect(tr.sounds).toBe(true)
    tr.shuttle(1)
    expect(tr.sounds).toBe(false)
    tr.shuttle(-1)
    expect(tr.sounds).toBe(false)
    tr.shuttle(1)
    expect(calls).toEqual([3, 'stop', 3])
  })

  describe('with a loop from 1 to 2 s', () => {
    function looping(at: number, loop: () => { start: number; end: number } | undefined = () => ({ start: 1, end: 2 })) {
      const calls: (number | 'stop')[] = []
      const clock = fakeClock()
      const tr = createTransport({ fps: 30, total: 5, draw: () => {}, now: clock.now, raf: clock.raf, loop, onPlay: (t) => calls.push(+t.toFixed(3)), onStop: () => calls.push('stop') })
      tr.seek(at)
      return { tr, clock, calls }
    }

    it('goes on from its start past its last Frame, again and again, the audio with it', () => {
      const { tr, clock, calls } = looping(1.5)
      tr.play()
      clock.tick(490)
      expect(tr.frame).toBe(59) // the last Frame of the range has its whole time
      clock.tick(110)
      expect(tr.time).toBeCloseTo(1.1)
      clock.tick(1000)
      expect(tr.time).toBeCloseTo(1.1)
      expect(tr.playing).toBe(true)
      expect(calls).toEqual([1.5, 1.1, 1.1])
    })

    it('goes on from its end when played backward', () => {
      const { tr, clock } = looping(1.5)
      tr.shuttle(-1)
      clock.tick(600)
      expect(tr.time).toBeCloseTo(1.9)
      expect(tr.playing).toBe(true)
    })

    it('starts inside it when the playhead is not', () => {
      for (const at of [0, 2, 4]) {
        const { tr } = looping(at)
        tr.play()
        expect(tr.time).toBe(1)
      }
      const { tr } = looping(4)
      tr.shuttle(-1)
      expect(tr.frame).toBe(59)
    })

    it('follows a range that changes while it plays', () => {
      let range: { start: number; end: number } | undefined
      const { tr, clock } = looping(3, () => range)
      tr.play()
      range = { start: 1, end: 2 }
      clock.tick(100)
      expect(tr.time).toBeGreaterThanOrEqual(1)
      expect(tr.time).toBeLessThan(2)
      range = undefined
      clock.tick(9000)
      expect([tr.frame, tr.playing]).toEqual([149, false])
    })
  })
})

describe('the picture keeps to the sound that is heard', () => {
  /** Plays `minutes` at 60 pictures a second with a sound card whose clock runs `off` times too fast and is heard `late` seconds late. */
  function played(minutes: number, off: number, late = 0) {
    const clock = fakeClock()
    let begun: { t: number; at: number } | undefined
    const heard = () => begun && begun.t + ((clock.now() - begun.at) / 1000) * (1 + off) - late
    const drawn: number[] = []
    const tr = createTransport({ fps: 30, total: minutes * 60 + 60, draw: (t) => void drawn.push(t), now: clock.now, raf: clock.raf, heard, onPlay: (t) => (begun = { t, at: clock.now() }), onStop: () => (begun = undefined) })
    tr.play()
    let worst = 0
    let back = 0
    for (let i = 0; i < minutes * 60 * 60; i++) {
      clock.tick(1000 / 60)
      if (i > 120) worst = Math.max(worst, Math.abs(tr.time - heard()!)) // two seconds to settle
      if (drawn.length > 1 && drawn.at(-1)! < drawn.at(-2)!) back++
    }
    return { worst, back, tr, drawn }
  }

  it('after 10 minutes on a sound card that runs a thousandth off, the two are within a third of a Frame', () => {
    for (const off of [0.001, -0.001]) {
      const { worst, back } = played(10, off)
      expect(worst).toBeLessThan(1 / 90) // alone they would be 0.6 s apart
      expect(back).toBe(0)
    }
  })

  it('a start that is heard later than the computer said is made good, and no picture goes back', () => {
    const { worst, back } = played(0.2, 0, 0.09)
    expect(worst).toBeLessThan(1 / 60)
    expect(back).toBe(0)
  })

  it('a sound that stands still or jumps does not take the picture with it', () => {
    const clock = fakeClock()
    const tr = createTransport({ fps: 30, total: 60, draw: () => {}, now: clock.now, raf: clock.raf, heard: () => 0 })
    tr.play()
    for (let i = 0; i < 600; i++) clock.tick(1000 / 60)
    expect(tr.time).toBeGreaterThan(9)
  })

  it('after the page stood still, the first picture is where the clock says; the sound counts again from the next on', () => {
    const clock = fakeClock()
    const tr = createTransport({ fps: 30, total: 60, draw: () => {}, now: clock.now, raf: clock.raf, heard: () => clock.now() / 1000 - 0.1 })
    tr.play()
    clock.tick(500)
    expect(tr.time).toBe(0.5)
    for (let i = 0; i < 300; i++) clock.tick(1000 / 60)
    expect(Math.abs(tr.time - (clock.now() / 1000 - 0.1))).toBeLessThan(0.01)
  })
})
