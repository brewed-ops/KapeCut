import { afterEach, describe, expect, it } from 'vitest'
import type { PlacedLane } from './audio'
import { asVoice, decodePart, fillVoices, heardAround, missingSpans, partWith, type Part, type Voice } from './voices'

const part = (at: number, seconds: number) => ({ at, buffer: { duration: seconds } as AudioBuffer })
const voice = (parts: Part[] = [], seconds = 1200): Voice => ({ seconds, rate: 48000, peaks: [], parts })
const lane = (of: Voice, from: number, to: number, file = 'a.voice.flac'): PlacedLane => ({ file, start: 0, volume: 1, from, to, voice: of })

describe('what of a voice is decoded', () => {
  it('only what is heard, with some more on both sides, never past its ends; pieces that meet are one', () => {
    expect(missingSpans([[100, 103]], voice())).toEqual([[95, 108]])
    expect(missingSpans([[1198, 1200], [2, 4]], voice())).toEqual([[0, 9], [1193, 1200]])
    expect(missingSpans([[100, 103], [110, 112], [101, 102], [300, 301]], voice())).toEqual([[95, 117], [295, 306]])
  })
  it('nothing for a trim inside the margin, and more for one past it', () => {
    const has = voice([part(95, 13)])
    expect(missingSpans([[96, 107.9]], has)).toEqual([])
    expect(missingSpans([[96, 109]], has)).toEqual([[91, 114]])
  })
  it('is as long as the page has it when it decodes the whole file, also at another rate', () => {
    expect(asVoice({ samples: 96001, rate: 48000, peaks: [0, 32768, 16384] }, 48000)).toEqual({ seconds: 96001 / 48000, rate: 48000, peaks: [0, 1, 0.5], parts: [] })
    expect(asVoice({ samples: 96001, rate: 48000, peaks: [] }, 44100).seconds).toBe(88200 / 44100)
  })
})

describe('fillVoices', () => {
  it('decodes what is not there yet, keeps what still is heard and lets go of the rest', async () => {
    const [a, b] = [voice([part(0, 20), part(500, 20)]), voice()]
    const asked: unknown[] = []
    const decode = async (file: string, _: Voice, [from, to]: [number, number]) => (asked.push([file, from, to]), part(from, to - from))
    const placed = [lane(a, 5, 8), lane(a, 700, 701), lane(b, 10, 11, 'b.voice.flac'), { file: 'music.wav', start: 0, volume: 1, buffer: { duration: 9 } as AudioBuffer }]
    expect(await fillVoices(placed, decode, async () => undefined)).toBe(true)
    expect(asked).toEqual([['a.voice.flac', 695, 706], ['b.voice.flac', 5, 16]])
    expect([a, b].map((v) => v.parts.map((p) => p.at))).toEqual([[0, 695], [5]])
    expect(await fillVoices(placed, decode, async () => undefined)).toBe(false)
    expect(asked).toHaveLength(2)
  })
  it('of an hour only what lies around the playhead, and nothing new until that has moved on', async () => {
    const hour = voice([], 3600)
    const asked: number[][] = []
    const decode = async (_f: string, _v: Voice, [from, to]: [number, number]) => (asked.push([from, to]), part(from, to - from))
    const fill = (at: number) => fillVoices([{ ...lane(hour, 0, 3600), start: 10 }], decode, async () => undefined, at)
    expect(await fill(0)).toBe(true)
    expect(await fill(100)).toBe(false)
    expect(await fill(1810)).toBe(true)
    expect(asked).toEqual([[0, 365], [1675, 2165]])
    expect(hour.parts.map((p) => p.at)).toEqual([1675])
    expect(heardAround({ from: 0, len: 599 }, 300)).toEqual([0, 599]) // ten minutes are decoded whole
  })
  it('one that cannot be read in parts is decoded whole; one that cannot be read at all has nothing', async () => {
    const [a, b] = [voice([], 60), voice([], 60)]
    const buffer = { duration: 60 } as AudioBuffer
    await fillVoices([lane(a, 30, 31), lane(b, 30, 31, 'b')], () => Promise.reject(new Error('could not be read')), async (file) => (file === 'b' ? undefined : buffer))
    expect(partWith(a.parts, 30, 31)).toEqual({ at: 0, buffer })
    expect(b.parts).toEqual([])
  })
})

describe('decodePart', () => {
  const real = globalThis.fetch
  afterEach(() => void (globalThis.fetch = real))
  // A file of 100 samples a second whose sample n is n (right: `right(n)`), served in blocks of 7.
  const setUp = (right: (n: number) => number, ctxRate = 100) => {
    const asked: string[] = []
    const buffer = (channels: number, length: number) => {
      const data = Array.from({ length: channels }, () => new Float32Array(length))
      return { numberOfChannels: channels, length, duration: length / ctxRate, sampleRate: ctxRate, getChannelData: (c: number) => data[c], copyToChannel: (from: Float32Array, c: number, at = 0) => data[c].set(from, at) }
    }
    globalThis.fetch = (async (url: string) => {
      asked.push(url)
      const { searchParams } = new URL(url, 'http://x')
      const [a, b] = [Math.floor((Number(searchParams.get('from')) * 100) / 7) * 7, Math.min(10_000, Math.ceil((Number(searchParams.get('to')) * 100) / 7) * 7)]
      return { ok: a < b, headers: new Headers({ 'x-from': String(a / 100) }), arrayBuffer: async () => [a, b] }
    }) as unknown as typeof fetch
    const ctx = {
      sampleRate: ctxRate,
      createBuffer: buffer,
      decodeAudioData: async ([a, b]: [number, number]) => {
        const got = buffer(2, b - a)
        for (let i = 0; i < b - a; i++) (got.getChannelData(0)[i] = a + i), (got.getChannelData(1)[i] = right(a + i))
        return got
      },
    } as unknown as BaseAudioContext
    return { ctx, asked }
  }
  it('puts slices together sample for sample, in one channel while both are the same', async () => {
    const { ctx, asked } = setUp((n) => n)
    const { at, buffer } = await decodePart(ctx, 'v', 100, [1, 95])
    expect(asked).toHaveLength(4)
    expect([at, buffer.numberOfChannels]).toEqual([0.98, 1])
    expect([...buffer.getChannelData(0)]).toEqual(Array.from({ length: 9500 - 98 }, (_, i) => 98 + i))
  })
  it('has two channels from the first slice where they differ, with all that came before', async () => {
    const { ctx } = setUp((n) => (n > 7000 ? -n : n))
    const { buffer } = await decodePart(ctx, 'v', 100, [0, 100])
    expect(buffer.numberOfChannels).toBe(2)
    expect([...buffer.getChannelData(1)]).toEqual(Array.from({ length: 10_000 }, (_, n) => (n > 7000 ? -n : n)))
    expect(buffer.getChannelData(0)[9999]).toBe(9999)
  })
  it('is one slice when the sound card has another rate, so no seam is heard', async () => {
    const { ctx, asked } = setUp((n) => n, 99)
    await decodePart(ctx, 'v', 100, [0, 100])
    expect(asked).toHaveLength(1)
  })
  it('says so when it is not there', async () => {
    const { ctx } = setUp((n) => n)
    await expect(decodePart(ctx, 'v', 100, [200, 210])).rejects.toThrow()
  })
})
