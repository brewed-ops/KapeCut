import { expect, test } from 'vitest'
import { encoderOf, hdrColour, hdrCube } from './convert'

const near = (got: number[], want: number[], by = 0.02) => got.forEach((v, i) => expect(Math.abs(v - want[i]), `${got} is not ${want}`).toBeLessThan(by))

test('an HDR colour: black stays black, greys stay grey, brighter stays brighter, nothing leaves the range', () => {
  for (const kind of ['arib-std-b67', 'smpte2084'] as const) {
    near(hdrColour([0, 0, 0], kind), [0, 0, 0], 0.005)
    let last = -1
    for (let v = 0; v <= 1; v += 0.05) {
      const [r, g, b] = hdrColour([v, v, v], kind)
      near([g, b], [r, r], 0.005)
      expect(r).toBeGreaterThanOrEqual(last)
      last = r
    }
    for (const c of [[1, 0, 0], [0, 1, 0], [0, 0, 1], [1, 1, 1]]) for (const v of hdrColour(c, kind)) expect(v >= 0 && v <= 1).toBe(true)
  }
})

test('an HDR colour comes out as KapeCut on a Mac draws the same HDR clip', () => {
  // Read from the Stage: 10 bit code values in, 8 bit sRGB out.
  const seen = [
    ['arib-std-b67', [260, 260, 260], [44, 44, 44]], ['arib-std-b67', [520, 520, 520], [101, 101, 101]], ['arib-std-b67', [780, 780, 780], [194, 194, 194]],
    ['arib-std-b67', [600, 300, 300], [137, 43, 53]], ['arib-std-b67', [380, 630, 380], [0, 133, 68]],
    ['smpte2084', [390, 390, 390], [71, 74, 72]], ['smpte2084', [520, 520, 520], [137, 137, 137]], ['smpte2084', [650, 650, 650], [217, 217, 217]],
    ['smpte2084', [600, 550, 300], [217, 150, 0]],
  ] as const
  for (const [kind, code, rgb] of seen) near(hdrColour(code.map((v) => v / 1023), kind).map((v) => v * 255), [...rgb], 6)
})

test('the table has the header ffmpeg reads, red first', () => {
  const lines = hdrCube('arib-std-b67').trim().split('\n')
  const size = Number(/^LUT_3D_SIZE (\d+)$/.exec(lines[0])![1])
  expect(lines).toHaveLength(1 + size ** 3)
  const [first, second] = lines.slice(1, 3).map((l) => l.split(' ').map(Number))
  near(first, [0, 0, 0])
  expect(second[0]).toBeGreaterThanOrEqual(second[2])
})

test('the best H.264 encoder an ffmpeg has, null when it has none', () => {
  const list = (...names: string[]) => names.map((n) => ` V....D ${n}   an encoder (codec h264)`).join('\n')
  expect(encoderOf(list('h264_videotoolbox', 'libx264', 'libx264rgb'), 'darwin')).toBe('libx264')
  expect(encoderOf(list('h264_videotoolbox', 'libopenh264'), 'darwin')).toBe('h264_videotoolbox')
  expect(encoderOf(list('h264_mf', 'libopenh264'), 'win32')).toBe('libopenh264')
  expect(encoderOf(list('h264_mf'), 'win32')).toBe('h264_mf')
  expect(encoderOf(list('libx264rgb', 'h264_nvenc'), 'win32')).toBe(null)
})
