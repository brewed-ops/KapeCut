import { describe, expect, it } from 'vitest'
import { createAudio, loadLanes, pathBetween, peaks, peaksBetween, strongestHit, wavePath } from './audio'

// An AudioContext stand-in that records what each source was asked to do. Its clock is set by hand.
function fakeContext() {
  const sources: { buffer: unknown; started?: [number, number]; len?: number; stopped: boolean; volume: number }[] = []
  const gain = () => ({ gain: { value: 1 }, connect: (n: unknown) => n, disconnect() {} })
  const ctx = {
    currentTime: 10,
    state: 'running',
    destination: {},
    createGain: gain,
    createBufferSource() {
      const s = { buffer: null as unknown, started: undefined as [number, number] | undefined, len: undefined as number | undefined, stopped: false, volume: 1 }
      sources.push(s)
      return {
        set buffer(b: unknown) {
          s.buffer = b
        },
        connect: (g: { gain: { value: number } }) => ((s.volume = g.gain.value), g),
        disconnect() {},
        start: (when: number, offset: number, len?: number) => void ((s.started = [when, offset]), (s.len = len)),
        stop: () => void (s.stopped = true),
      }
    },
  }
  return { ctx, sources }
}

const lane = (start: number, duration: number, volume = 1) => ({ file: 'a.wav', start, volume, buffer: { duration } as AudioBuffer })

describe('createAudio', () => {
  it('starts each Audio file at its place in Project time: mid-file, later, or not at all once it has ended', () => {
    const { ctx, sources } = fakeContext()
    const audio = createAudio(ctx as unknown as AudioContext)
    audio.setLanes([lane(1, 3), lane(5, 2, 0.5), lane(0, 1)])
    audio.play(2)
    expect(sources.map((s) => s.started)).toEqual([
      [10, 1], // 1 s into the file, now
      [13, 0], // from its start, 3 s from now
    ])
    expect(sources.map((s) => s.volume)).toEqual([1, 0.5])
  })

  it('stop stops every source; play again starts fresh ones at the new time (a seek)', () => {
    const { ctx, sources } = fakeContext()
    const audio = createAudio(ctx as unknown as AudioContext)
    audio.setLanes([lane(0, 5)])
    audio.play(1)
    audio.stop()
    expect(sources[0].stopped).toBe(true)
    audio.play(3)
    expect(sources[1].started).toEqual([10, 3])
    audio.play(4) // playing again without a stop never leaves the old source sounding
    expect(sources[1].stopped).toBe(true)
  })

  it('says which Project time is heard now, by the clock of the sound card; nothing without a sound', () => {
    const { ctx } = fakeContext()
    // What leaves the speaker is 0.05 s behind, and was read 0.01 s ago.
    const audio = createAudio(Object.assign(ctx, { outputLatency: 0.05, getOutputTimestamp: () => ({ contextTime: ctx.currentTime - 0.06, performanceTime: performance.now() - 10 }) }) as unknown as AudioContext)
    expect(audio.heard()).toBeUndefined()
    audio.setLanes([lane(0, 60)])
    audio.play(3)
    expect(audio.heard()).toBeCloseTo(3, 2)
    ctx.currentTime += 20
    expect(audio.heard()).toBeCloseTo(23, 2)
    audio.stop()
    expect(audio.heard()).toBeUndefined()
    audio.setLanes([lane(0, 2)])
    audio.play(30) // nothing plays from there on
    expect(audio.heard()).toBeUndefined()
  })

  it('with stretches of the film left out the lanes are in the shorter film: it begins there, and says the time in the film as it is', () => {
    const { ctx, sources } = fakeContext()
    const audio = createAudio(Object.assign(ctx, { getOutputTimestamp: () => ({ contextTime: ctx.currentTime, performanceTime: performance.now() }) }) as unknown as AudioContext)
    audio.leaveOut([{ from: 1, to: 2 }, { from: 5, to: 7 }])
    audio.setLanes([lane(0, 60)])
    audio.play(3)
    expect(sources[0].started).toEqual([10, 2])
    expect(audio.heard()).toBeCloseTo(3, 2)
    ctx.currentTime += 3
    expect(audio.heard()).toBeCloseTo(8, 2) // 3 s on, and the two that are left out
    audio.leaveOut([])
    audio.play(3)
    expect(sources[1].started).toEqual([13, 3])
  })

  it('skips a lane with no buffer (a bad file) and plays the others', () => {
    const { ctx, sources } = fakeContext()
    const audio = createAudio(ctx as unknown as AudioContext)
    audio.setLanes([{ file: 'bad.wav', start: 0, volume: 1, error: 'not found' }, lane(0, 5)])
    audio.play(0)
    expect(sources).toHaveLength(1)
  })

  it('starts that much further into each file as the output lags, so what is heard matches the Frame on screen', () => {
    const { ctx, sources } = fakeContext()
    Object.assign(ctx, { outputLatency: 0.04 })
    const audio = createAudio(ctx as unknown as AudioContext)
    audio.setLanes([lane(0, 5), lane(3, 1)])
    audio.play(1)
    expect(sources[0].started![1]).toBeCloseTo(1.04)
    expect(sources[1].started![0]).toBeCloseTo(11.96)
  })

  it('plays only the piece a sound is cut to, from the middle of it too, and not once that is over', () => {
    const { ctx } = fakeContext()
    const calls: number[][] = []
    const make = ctx.createBufferSource
    ctx.createBufferSource = () => ({ ...make(), start: (...args: number[]) => void calls.push(args) }) as unknown as ReturnType<typeof make>
    const audio = createAudio(ctx as unknown as AudioContext)
    audio.setLanes([{ ...lane(3, 10), from: 2, to: 6 }])
    audio.play(1)
    audio.play(4)
    audio.play(7)
    expect(calls).toEqual([
      [12, 2, 4], // 2 s from now, 2 s into the file, for 4 s
      [10, 3, 3],
    ])
  })

  it('a fade is a line from where it is now to where it ends', () => {
    const { ctx } = fakeContext()
    const set: [string, number, number][] = []
    ctx.createGain = () => ({ gain: { value: 1, setValueAtTime: (g: number, t: number) => set.push(['at', g, t]), linearRampToValueAtTime: (g: number, t: number) => set.push(['to', g, t]) }, connect: (n: unknown) => n, disconnect() {} })
    const audio = createAudio(ctx as unknown as AudioContext)
    audio.setLanes([{ ...lane(0, 10, 0.5), fadeIn: 2, fadeOut: 1 }])
    audio.play(1)
    expect(set).toEqual([['at', 0.25, 10], ['to', 0.5, 11], ['to', 0.5, 18], ['to', 0, 19]])
  })

  it('a voice of which only a stretch is decoded plays that far, and the next one joins it to the sample, with nothing else begun anew', () => {
    const { ctx, sources } = fakeContext()
    const audio = createAudio(ctx as unknown as AudioContext)
    const voice = { seconds: 3600, rate: 48000, peaks: [], parts: [{ at: 0, buffer: { duration: 365 } as AudioBuffer }] }
    const hour = { file: 'a.voice.flac', start: 0, volume: 1, voice }
    audio.setLanes([hour, lane(0, 900)])
    audio.play(100)
    expect(sources.map(({ started, len }) => [started, len])).toEqual([[[10, 100], 265], [[10, 100], 800]])
    audio.join() // nothing new yet
    ctx.currentTime = 200 // 290 s of the film
    voice.parts = [{ at: 235, buffer: { duration: 490 } as AudioBuffer }]
    audio.join()
    expect(sources).toHaveLength(3)
    expect([sources[2].started, sources[2].len]).toEqual([[275, 130], 360])
    audio.join()
    expect(sources).toHaveLength(3)
    // Gone to a place of which nothing is there yet: it comes in where the film is by then.
    voice.parts = []
    audio.play(2000)
    expect(sources).toHaveLength(3)
    ctx.currentTime = 203
    voice.parts = [{ at: 1800, buffer: { duration: 490 } as AudioBuffer }]
    audio.join()
    expect([sources[3].started, sources[3].len]).toEqual([[203, 203], 287])
  })
  it('solo plays only the sounds picked for it, by their place, and none picked plays all', () => {
    const { ctx, sources } = fakeContext()
    const audio = createAudio(ctx as unknown as AudioContext)
    audio.setLanes([lane(0, 5, 0.1), lane(0, 5, 0.2), lane(0, 5, 0.3)], [1])
    audio.play(0)
    expect(sources.map((s) => s.volume)).toEqual([0.2])
    audio.setSolo([])
    audio.play(0)
    expect(sources.slice(1).map((s) => s.volume)).toEqual([0.1, 0.2, 0.3])
  })

  it('mute silences the editor and unmute brings it back', () => {
    const { ctx } = fakeContext()
    const audio = createAudio(ctx as unknown as AudioContext)
    audio.mute(true)
    expect(audio.master.gain.value).toBe(0)
    audio.mute(false)
    expect(audio.master.gain.value).toBe(1)
  })
})

describe('peaks', () => {
  it('keeps the loudest sample of each bucket', () => {
    expect(peaks([new Float32Array([0.125, -0.5, 0.25, 0.375, 0, -1, 0.25])], 3)).toEqual([0.5, 0.375, 1])
  })

  it('takes the loudest channel, so a file silent on one side still shows', () => {
    expect(peaks([new Float32Array([0, 0]), new Float32Array([0.5, -0.25])], 2)).toEqual([0.5, 0.25])
  })

  it('never makes more buckets than samples', () => {
    expect(peaks([new Float32Array([0.5])], 4)).toEqual([0.5])
  })
})

describe('peaksBetween', () => {
  const p = [0.1, 0.9, 0.2, 0.3, 0.4, 0.8, 0.5]
  it('takes the loudest of each step, and the steps stay where they are as the view moves', () => {
    expect(peaksBetween(p, 0, 7, 4)).toEqual([[0, 0.9], [2, 0.3], [4, 0.8], [6, 0.5]])
    expect(peaksBetween(p, 3, 7, 2)).toEqual([[2, 0.3], [4, 0.8], [6, 0.5]])
  })
  it('of all of it, bucket by bucket, is the whole wave', () => expect(pathBetween(peaksBetween(p, 0, 7, 100), 7)).toBe(wavePath(p)))
})

describe('strongestHit', () => {
  it('finds where a sound gets louder the most, inside the piece only', () => {
    const p = [0, 0.1, 0.9, 0.5, 0.1, 0.6, 0.2]
    expect([strongestHit(p, 0, 7), strongestHit(p, 3, 7)]).toEqual([2, 5])
  })
  it('an even sound has none', () => expect(strongestHit([0.5, 0.52, 0.5, 0.49], 0, 4)).toBeUndefined())
})

describe('wavePath', () => {
  it('outlines the peaks above and below the middle line, one unit per bucket', () => {
    expect(wavePath([0.5, 1])).toBe('M0 0L0 -0.5L1 -0.5L1 -1L2 -1L2 1L1 1L1 0.5L0 0.5Z')
  })
})

it('loadLanes reads and decodes a file once, however many sounds are cut from it', async () => {
  const reads: string[] = []
  const real = globalThis.fetch
  globalThis.fetch = (async (url: string) => (reads.push(url), url === 'gone.wav' ? new Response('', { status: 404 }) : new Response('x'))) as unknown as typeof fetch
  let decodes = 0
  try {
    const ctx = { decodeAudioData: async () => ({ duration: ++decodes }) } as unknown as BaseAudioContext
    const cut = (file: string, start: number) => ({ file, start, volume: 1 })
    const lanes = await loadLanes(ctx, [cut('song.wav', 0), cut('hit.wav', 1), cut('song.wav', 2), cut('gone.wav', 3), cut('song.wav', 4), cut('gone.wav', 5)], (f) => f)
    expect(reads.sort()).toEqual(['gone.wav', 'hit.wav', 'song.wav'])
    expect(decodes).toBe(2)
    expect(lanes.map((l) => [l.start, !!l.buffer, l.error])).toEqual([[0, true, undefined], [1, true, undefined], [2, true, undefined], [3, false, 'gone.wav: not found in the Project'], [4, true, undefined], [5, false, 'gone.wav: not found in the Project']])
    expect(lanes[0].buffer).toBe(lanes[4].buffer)
  } finally {
    globalThis.fetch = real
  }
})
