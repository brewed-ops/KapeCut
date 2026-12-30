import { expect, it } from 'vitest'
import { covered, freeArea, freeOutline, isNineSixteen, PLATFORMS, readPlatforms } from './zone'

const SIZE = { w: 1080, h: 1920 }
// What is free, from the ticket's table (#88): px at 1080 x 1920.
const free = (...ids: Parameters<typeof freeArea>[0]) => freeArea(ids, SIZE).map((r) => [r.x, r.y, r.x + r.w, r.y + r.h])

it('each platform leaves free what its own numbers say, every one with a source and a date', () => {
  expect(PLATFORMS.map((p) => p.name)).toEqual(['TikTok', 'Instagram Reels', 'Facebook Reels', 'YouTube Shorts'])
  expect(free('instagram-reels')).toEqual([[65, 269, 1015, 1248]])
  expect(free('facebook-reels')).toEqual([[65, 269, 1015, 1248]])
  expect(free('youtube-shorts')).toEqual([[48, 288, 888, 1248]])
  for (const p of PLATFORMS) {
    expect(p.source, p.name).not.toBe('')
    expect(p.date, p.name).toMatch(/^\d{4}-\d\d-\d\d$/)
  }
  expect(PLATFORMS.filter((p) => p.secondHand).map((p) => p.id)).toEqual(['facebook-reels']) // Meta's own page did not open
})

it("TikTok's right side is wider from y 840 down", () => {
  expect(free('tiktok')).toEqual([[120, 240, 960, 840], [120, 840, 780, 1260]])
})

it('with several, only what all of them leave free is free', () => {
  expect(free('tiktok', 'youtube-shorts')).toEqual([[120, 288, 888, 840], [120, 840, 780, 1248]])
  expect(free('youtube-shorts', 'instagram-reels')).toEqual([[65, 288, 888, 1248]])
})

it('follows the Design size of any 9:16 film; no platform, or another shape, has no zone', () => {
  expect(freeArea(['tiktok'], { w: 720, h: 1280 }).map((r) => [r.x, r.y, r.w, r.h].map(Math.round))).toEqual([[80, 160, 560, 400], [80, 560, 440, 280]])
  expect(free()).toEqual([])
  for (const size of [{ w: 1920, h: 1080 }, { w: 1080, h: 1080 }, { w: 1080, h: 1350 }]) {
    expect(isNineSixteen(size)).toBe(false)
    expect(freeArea(['tiktok'], size)).toEqual([])
    expect(covered({ x: 0, y: 0, w: 10, h: 10 }, ['tiktok'], size)).toEqual([])
  }
})

it('the outline goes once round the free area, step included', () => {
  expect(freeOutline(['tiktok'], SIZE)).toEqual([[960, 240], [960, 840], [780, 840], [780, 1260], [120, 1260], [120, 840], [120, 840], [120, 240]])
  expect(freeOutline([], SIZE)).toEqual([])
})

it('names the platforms and the sides a box reaches into', () => {
  const at = (x: number, y: number, w: number, h: number) => covered({ x, y, w, h }, ['tiktok', 'youtube-shorts'], SIZE)
  expect(at(120, 288, 660, 960)).toEqual([]) // touching the edge is inside
  expect(at(700, 700, 200, 100)).toEqual([{ name: 'YouTube Shorts', sides: ['right'] }]) // above TikTok's step
  expect(at(700, 700, 180, 300)).toEqual([{ name: 'TikTok', sides: ['right'] }]) // across it
  expect(at(60, 100, 400, 300)).toEqual([{ name: 'TikTok', sides: ['top', 'left'] }, { name: 'YouTube Shorts', sides: ['top'] }])
  expect(at(200, 1700, 700, 100)).toEqual([{ name: 'TikTok', sides: ['bottom'] }, { name: 'YouTube Shorts', sides: ['bottom'] }])
})

it('reads the list of a project.json, and says what is wrong with a bad one', () => {
  expect(readPlatforms(['youtube-shorts', 'tiktok', 'tiktok'])).toEqual(['tiktok', 'youtube-shorts'])
  expect(readPlatforms([])).toEqual([])
  expect(() => readPlatforms('tiktok')).toThrow('project.json: "platforms" must be a list of tiktok, instagram-reels, facebook-reels, youtube-shorts')
  expect(() => readPlatforms(['myspace'])).toThrow('"platforms" must be a list of')
})

it('YouTube is for wide films: a Platform with no numbers, so it shades nothing in any shape', () => {
  expect(readPlatforms(['youtube', 'tiktok'])).toEqual(['tiktok', 'youtube'])
  for (const size of [SIZE, { w: 1920, h: 1080 }]) {
    expect(freeArea(['youtube'], size)).toEqual([])
    expect(covered({ x: 0, y: 0, w: 10, h: 10 }, ['youtube'], size)).toEqual([])
  }
  expect(free('tiktok', 'youtube')).toEqual(free('tiktok'))
})
