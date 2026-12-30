import { expect, it } from 'vitest'
import { asChoice, FIRST, saysOf, SHAPES, withPlatform, zoneSays, type Choice } from './choice'

const after = (from: Choice, ...picks: Parameters<typeof withPlatform>[1][]) => picks.reduce(withPlatform, from)

it('starts at the most common answer: TikTok, tall', () => {
  expect(FIRST).toEqual({ platforms: ['tiktok'], shape: 'tall' })
  expect(SHAPES.map((s) => [s.name, s.ratio, s.size])).toEqual([['Tall', '9:16', { w: 1080, h: 1920 }], ['Wide', '16:9', { w: 1920, h: 1080 }], ['Square', '1:1', { w: 1080, h: 1080 }]])
})

it('several tall Platforms go together, in one order, and one always stays', () => {
  expect(after(FIRST, 'youtube-shorts', 'instagram-reels')).toEqual({ platforms: ['tiktok', 'instagram-reels', 'youtube-shorts'], shape: 'tall' })
  expect(after(FIRST, 'youtube-shorts', 'tiktok')).toEqual({ platforms: ['youtube-shorts'], shape: 'tall' })
  expect(after(FIRST, 'tiktok')).toEqual(FIRST)
})

it('YouTube is wide and alone; a tall one after it makes the film tall again', () => {
  expect(after(FIRST, 'instagram-reels', 'youtube')).toEqual({ platforms: ['youtube'], shape: 'wide' })
  expect(after(FIRST, 'youtube', 'facebook-reels')).toEqual({ platforms: ['facebook-reels'], shape: 'tall' })
})

it('Somewhere else names no Platform and leaves the size as it is', () => {
  expect(after({ platforms: ['tiktok'], shape: 'square' }, null)).toEqual({ platforms: [], shape: 'square' })
  expect(after(FIRST, 'youtube', null)).toEqual({ platforms: [], shape: 'wide' })
  expect(after(FIRST, null, 'tiktok')).toEqual(FIRST)
})

it('taking one of several away does not undo a size the user picked', () => {
  expect(withPlatform({ platforms: ['tiktok', 'instagram-reels'], shape: 'square' }, 'tiktok')).toEqual({ platforms: ['instagram-reels'], shape: 'square' })
})

it('a press on the only one picked changes nothing, nor the size the user picked', () => {
  expect(withPlatform({ platforms: ['tiktok'], shape: 'square' }, 'tiktok')).toEqual({ platforms: ['tiktok'], shape: 'square' })
  expect(withPlatform({ platforms: ['youtube'], shape: 'square' }, 'youtube')).toEqual({ platforms: ['youtube'], shape: 'square' })
})

it('says what the dashed line is, or why there is none', () => {
  expect(zoneSays(FIRST)).toBe('Tall 9:16. The dashed line is what TikTok leaves free.')
  expect(zoneSays(after(FIRST, 'instagram-reels'))).toBe('Tall 9:16. The dashed line is what TikTok and Instagram Reels leave free.')
  expect(zoneSays(after(FIRST, 'instagram-reels', 'facebook-reels'))).toBe('Tall 9:16. The dashed line is what all 3 apps leave free.')
  expect(zoneSays(after(FIRST, 'youtube'))).toBe('Wide 16:9. No safe zone: the apps give no numbers for this shape.')
  expect(zoneSays({ platforms: ['tiktok'], shape: 'square' })).toBe('Square 1:1. No safe zone: the apps give no numbers for this shape.')
  expect(zoneSays(after(FIRST, null))).toBe('Tall 9:16. No safe zone: that depends on the app.')
  expect(zoneSays({ platforms: ['youtube'], shape: 'tall' })).toBe('Tall 9:16. No safe zone: YouTube gives no numbers for this shape.')
})

it('says a choice in a few words, and reads one back from a size', () => {
  expect(saysOf(after(FIRST, 'instagram-reels'))).toBe('Tall 9:16, for TikTok and Instagram Reels')
  expect(saysOf({ platforms: [], shape: 'square' })).toBe('Square 1:1')
  expect(asChoice({ size: { w: 1920, h: 1080 }, platforms: ['youtube'] })).toEqual({ platforms: ['youtube'], shape: 'wide' })
  expect(asChoice({ size: { w: 720, h: 1280 } })).toEqual({ platforms: [], shape: 'tall' })
  expect(asChoice({ size: { w: 1000, h: 1000 } }).shape).toBe('square')
})
