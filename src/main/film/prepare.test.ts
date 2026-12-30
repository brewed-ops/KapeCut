import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { dropOldPlan, prepareClips, takeHelper } from './prepare'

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
test('tells the AI which seconds of a clip have a whole picture, when not all of them do', async () => {
  mkdirSync(join(dir, 'footage'))
  mkdirSync(join(dir, '.kapecut'))
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', "testsrc2=s=180x320:r=30:d=3,drawbox=c=black:t=fill:enable='gt(t,2)'", '-pix_fmt', 'yuv420p', join(dir, 'footage/end.mp4')], { timeout: 30_000 })
  writeFileSync(join(dir, '.kapecut/footage.json'), JSON.stringify({ version: 1, clips: [{ file: 'footage/end.mp4', voice: null, name: 'end.mp4', seconds: 3, width: 180, height: 320 }] }))
  await prepareClips(dir, new AbortController().signal)
  const { whole } = JSON.parse(readFileSync(join(dir, '.kapecut/film/clips.json'), 'utf8')).clips[0]
  expect(whole).toEqual([[0, expect.any(Number)]])
  expect(Math.abs(whole[0][1] - 2)).toBeLessThan(0.15)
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
test('more clips than it makes pictures of: the rest are there too, with what is said in them, and it says how many', async () => {
  mkdirSync(join(dir, 'footage'))
  mkdirSync(join(dir, '.kapecut'))
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=s=90x160:r=10:d=1', '-pix_fmt', 'yuv420p', join(dir, 'footage/1.mp4')], { timeout: 30_000 })
  const clips = Array.from({ length: 14 }, (_, i) => ({ file: `footage/${i + 1}.mp4`, voice: null as string | null, name: `${i + 1}.mp4`, seconds: 1, width: 90, height: 160 }))
  for (const c of clips.slice(1)) copyFileSync(join(dir, 'footage/1.mp4'), join(dir, c.file))
  clips[13].voice = 'footage/14.voice.flac'
  writeFileSync(join(dir, clips[13].voice), 'x')
  writeFileSync(join(dir, '.kapecut/footage.json'), JSON.stringify({ version: 1, clips }))
  writeFileSync(join(dir, '.kapecut/words.json'), JSON.stringify({ version: 1, clips: { 'footage/14.voice.flac': { words: [['Hello.', 0.1, 0.4]] } } }))
  await prepareClips(dir, new AbortController().signal)
  const json = JSON.parse(readFileSync(join(dir, '.kapecut/film/clips.json'), 'utf8'))
  expect(json.withoutPicture).toBe(2)
  expect(json.clips.map((c: { file: string }) => c.file)).toEqual(clips.map((c) => c.file))
  expect(json.clips.filter((c: { picture?: string }) => c.picture)).toHaveLength(12)
  expect(json.clips[13]).toEqual({ file: 'footage/14.mp4', voice: 'footage/14.voice.flac', seconds: 1, width: 90, height: 160, says: [{ from: 0.1, to: 0.4, text: 'Hello.' }] })
})
test('a sound file somebody speaks in is there with what they say and when, without any clip; and whether captions come', async () => {
  for (const d of ['footage', '.kapecut']) mkdirSync(join(dir, d))
  const put = (name: string, json: object) => writeFileSync(join(dir, '.kapecut', name), JSON.stringify({ version: 1, ...json }))
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', "aevalsrc='if(between(t,1,2),0.5*sin(1400*t),0)':d=3:s=48000", join(dir, 'footage/me.m4a')], { timeout: 30_000 })
  put('footage.json', { clips: [], files: [{ kind: 'sound', file: 'footage/me.m4a', name: 'me.m4a', seconds: 3, voice: true }, { kind: 'sound', file: 'footage/me.m4a', name: 'song', seconds: 3, voice: false }] })
  const read = async () => (await prepareClips(dir, new AbortController().signal), JSON.parse(readFileSync(join(dir, '.kapecut/film/clips.json'), 'utf8')))
  expect((await read()).captions).toMatch(/^not known/)
  put('words.json', { clips: { 'footage/me.m4a': { words: [['Come', 1, 1.3], ['in.', 1.3, 1.9]] } } })
  const json = await read()
  expect(json).toMatchObject({ clips: [], captions: 'yes', voices: [{ file: 'footage/me.m4a', seconds: 3, says: [{ from: 1, to: 1.9, text: 'Come in.' }] }] })
  expect(json.voices).toHaveLength(1)
  expect(json.voices[0].speaks[0][0]).toBeCloseTo(1, 0)
  put('brief.json', { way: 'scratch', notes: '', captions: false })
  expect((await read()).captions).toMatch(/^no: the user/)
  put('brief.json', { way: 'scratch', notes: '', captions: true })
  put('words.json', { clips: { 'footage/me.m4a': { words: [] } } })
  expect((await read()).captions).toMatch(/^no: nobody speaks/)
})
test('without any clip left, what was laid ready of those that are gone goes, and nothing else does', async () => {
  mkdirSync(join(dir, '.kapecut/film'), { recursive: true })
  for (const f of ['clips.json', 'clip-1.jpg', 'clip-12.jpg', 'clip-mine.jpg', 'run.json', 'follow.json']) writeFileSync(join(dir, '.kapecut/film', f), '{}')
  await prepareClips(dir, new AbortController().signal)
  expect(readdirSync(join(dir, '.kapecut/film')).sort()).toEqual(['clip-mine.jpg', 'follow.json', 'run.json'])
})
test('what was worked out for an earlier video goes at Start, while there are no Scenes; the same video keeps its plan', async () => {
  const film = { seconds: 6, pace: {}, scenes: [] }
  const lay = (scenes: string[]) => {
    mkdirSync(join(dir, '.kapecut/film'), { recursive: true })
    writeFileSync(join(dir, 'project.json'), JSON.stringify({ scenes }))
    writeFileSync(join(dir, '.kapecut/plan.json'), '{}')
    for (const [f, json] of [['follow.json', film], ['follow-1.json', {}], ['follow-3.json', {}], ['run.json', {}], ['asks.json', {}]] as const) writeFileSync(join(dir, '.kapecut/film', f), JSON.stringify(json))
  }
  const there = () => [existsSync(join(dir, '.kapecut/plan.json')), readdirSync(join(dir, '.kapecut/film')).sort()]
  const all = [true, ['asks.json', 'follow-1.json', 'follow-3.json', 'follow.json', 'run.json']]
  lay([])
  await dropOldPlan(dir, film)
  expect(there()).toEqual(all)
  await dropOldPlan(dir, { ...film, seconds: 7 })
  expect(there()).toEqual([false, ['asks.json', 'run.json']])
  lay([])
  await dropOldPlan(dir) // from scratch now
  expect(there()).toEqual([false, ['asks.json', 'run.json']])
  lay(['a.html'])
  await dropOldPlan(dir)
  expect(there()).toEqual(all)
  writeFileSync(join(dir, 'project.json'), '{"scenes": [')
  await dropOldPlan(dir) // nobody knows whether there are Scenes
  expect(there()).toEqual(all)
})
test('puts the Parts helper beside the Scenes, and leaves one that is there', async () => {
  const skill = resolve('skills/kapecut')
  await takeHelper(dir, skill)
  expect(readFileSync(join(dir, 'kc-parts.js'), 'utf8')).toBe(readFileSync(join(skill, 'kc-parts.js'), 'utf8'))
  writeFileSync(join(dir, 'kc-parts.js'), 'mine')
  await takeHelper(dir, skill)
  expect(readFileSync(join(dir, 'kc-parts.js'), 'utf8')).toBe('mine')
})
