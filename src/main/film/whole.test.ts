import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import { wholeIn } from './whole'

vi.setConfig({ testTimeout: 60_000 })
let dir: string
beforeAll(() => void (dir = mkdtempSync(join(tmpdir(), 'kapecut-whole-'))))
afterAll(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5 }))

const W = 270
const H = 480
/** What is found in a 4 second clip made by this ffmpeg graph, coded as a phone does. */
async function look(graph: string, seconds = 4) {
  const file = join(dir, 'clip.mp4')
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-filter_complex', `${graph},setsar=1,format=yuv420p`, '-t', String(seconds), '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '26', file], { timeout: 30_000 })
  return wholeIn(file, ['-f', 'mov'], { seconds, width: W, height: H }, new AbortController().signal)
}
const film = `testsrc2=s=${W}x${H}:r=30`
/** The film over a ground of one colour, smaller and smaller from second 3 on. */
const shrinks = (colour: string) => `color=${colour}:s=${W}x${H}:r=30[bg];${film},scale=w='${W}*if(gt(t,3),1-0.5*(t-3),1)':h='${H}*if(gt(t,3),1-0.5*(t-3),1)':eval=frame[in];[bg][in]overlay=x=(W-w)/2:y=(H-h)/2`

it('says nothing of a clip that is whole from start to end', async () => expect(await look(film)).toBeNull())

it.each(['black', 'white', '0x305080'])('finds the last second, in which the picture shrinks into a %s frame', async (colour) => {
  const found = await look(shrinks(colour))
  expect(found!.crop).toBeUndefined()
  expect(found!.whole).toHaveLength(1)
  const [from, to] = found!.whole[0]
  expect(from).toBe(0)
  expect(to).toBeGreaterThan(2.7)
  expect(to).toBeLessThanOrEqual(3.1)
})

it('finds where it is black altogether, at the start and in the middle', async () => {
  const { whole } = (await look(`${film},drawbox=c=black:t=fill:enable='lt(t,1)+between(t,2,3)'`))!
  expect(whole).toHaveLength(2)
  for (const [i, want] of [1, 2, 3, 4].entries()) expect(Math.abs(whole.flat()[i] - want), String(whole)).toBeLessThan(0.16)
})

it('a clip that is black for good has no whole second, and no place to crop to', async () => {
  expect(await look(`color=black:s=${W}x${H}:r=30`)).toEqual({ whole: [] })
})

it('bars that never move: no whole second, and where the picture is', async () => {
  const { whole, crop } = (await look(`testsrc2=s=270x152:r=30,pad=${W}:${H}:0:164:black`))!
  expect(whole).toEqual([])
  expect(crop!.x).toBe(0)
  expect(crop!.w).toBe(W)
  expect(crop!.y).toBeGreaterThanOrEqual(164)
  expect(crop!.y).toBeLessThan(176)
  expect(crop!.y + crop!.h).toBeLessThanOrEqual(316)
  expect(crop!.h).toBeGreaterThan(130)
})

const night = `color=0x030303:s=${W}x${H}:r=30`
it.each([
  ['a dark room with noise', `${film},eq=brightness=-0.42:contrast=0.25,noise=alls=6:allf=t`],
  ['a lamp in a room that is black around it', `${night}[n];color=0xd98c4a:s=60x60:r=30,format=rgba,geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':a='if(lt(hypot(X-30,Y-30),28),255,0)'[lamp];[n][lamp]overlay=x=60+20*t:y=200`],
  ['a black night sky over lights on the ground', `${night}[n];testsrc2=s=${W}x120:r=30,format=rgba,geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':a='if(gt(Y,60+50*sin(X/12)),255,0)'[town];[n][town]overlay=y=360`],
  ['somebody before a plain white wall', `color=white:s=${W}x${H}:r=30[n];testsrc2=s=120x340:r=30,format=rgba,geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':a='if(lt(hypot(X-60,Y-60),50)+gt(Y,110),255,0)'[body];[n][body]overlay=x=70+4*t:y=140`],
])('a clip that is dark or plain but whole is not flagged: %s', async (_name, graph) => expect(await look(graph)).toBeNull())
