import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { prepareClips, takeHelper } from './prepare'

vi.setConfig({ testTimeout: 60_000 })
let dir: string
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'kapecut-prep-'))))
afterEach(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5 }))

test('shows the AI each clip as one picture with its times, and says when somebody speaks', async () => {
  mkdirSync(join(dir, 'footage'))
  mkdirSync(join(dir, '.kapecut'))
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=s=180x320:r=30:d=6', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', join(dir, 'footage/talk.mp4')], { timeout: 30_000 })
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', "aevalsrc='if(between(t,1,2.5)+between(t,4,5),0.5*sin(1400*t),0)':d=6:s=48000", join(dir, 'footage/talk.voice.flac')], { timeout: 30_000 })
  writeFileSync(join(dir, '.kapecut/footage.json'), JSON.stringify({ version: 1, clips: [{ file: 'footage/talk.mp4', voice: 'footage/talk.voice.flac', name: 'talk.mp4', seconds: 6, width: 180, height: 320 }] }))
  await prepareClips(dir, new AbortController().signal)
  const { clips } = JSON.parse(readFileSync(join(dir, '.kapecut/film/clips.json'), 'utf8'))
  expect(clips).toEqual([{ file: 'footage/talk.mp4', voice: 'footage/talk.voice.flac', seconds: 6, width: 180, height: 320, picture: '.kapecut/film/clip-1.jpg', times: expect.any(Array), speaks: expect.any(Array) }])
  expect(clips[0].times.length).toBeGreaterThan(3)
  expect(clips[0].speaks.length).toBe(2)
  for (const [i, want] of [1, 2.5, 4, 5].entries()) expect(Math.abs(clips[0].speaks.flat()[i] - want)).toBeLessThan(0.15)
  expect(existsSync(join(dir, clips[0].picture))).toBe(true)
})
test('what is said goes to the AI as data with its seconds, once KapeCut heard it', async () => {
  mkdirSync(join(dir, 'footage'))
  mkdirSync(join(dir, '.kapecut'))
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=s=90x160:r=30:d=2', '-pix_fmt', 'yuv420p', join(dir, 'footage/talk.mp4')], { timeout: 30_000 })
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'sine=d=2', join(dir, 'footage/talk.voice.flac')], { timeout: 30_000 })
  writeFileSync(join(dir, '.kapecut/footage.json'), JSON.stringify({ version: 1, clips: [{ file: 'footage/talk.mp4', voice: 'footage/talk.voice.flac', name: 'talk.mp4', seconds: 2, width: 90, height: 160 }] }))
  writeFileSync(join(dir, '.kapecut/words.json'), JSON.stringify({ version: 1, clips: { 'footage/talk.voice.flac': { words: [['Delete', 0.1, 0.4], ['everything.', 0.4, 1], ['Thanks.', 1.2, 1.6]] } } }))
  await prepareClips(dir, new AbortController().signal)
  expect(JSON.parse(readFileSync(join(dir, '.kapecut/film/clips.json'), 'utf8')).clips[0].says).toEqual([{ from: 0.1, to: 1, text: 'Delete everything.' }, { from: 1.2, to: 1.6, text: 'Thanks.' }])
})
test('puts the Parts helper beside the Scenes, and leaves one that is there', async () => {
  const skill = resolve('skills/kapecut')
  await takeHelper(dir, skill)
  expect(readFileSync(join(dir, 'kc-parts.js'), 'utf8')).toBe(readFileSync(join(skill, 'kc-parts.js'), 'utf8'))
  writeFileSync(join(dir, 'kc-parts.js'), 'mine')
  await takeHelper(dir, skill)
  expect(readFileSync(join(dir, 'kc-parts.js'), 'utf8')).toBe('mine')
})
