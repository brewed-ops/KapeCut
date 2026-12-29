import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { PLAN } from '../../renderer/agent/film'
import { readBrief } from '../brief'
import { readFootage } from '../footage'
import { run } from '../study/ffmpeg'
import { sourceOf } from '../study/study'
import { readTeardown } from '../teardown'
import { linesOfWords } from '../../renderer/captions/captions'
import { wordsIn } from '../captions'
import { FILM, filmPath, putFile, putJson, readJson } from './files'
import { digestOf, planOf, type Planned } from './plan'

// What KapeCut lays ready before the AI starts on a film (#118), so it neither works that out nor needs a command for it.

const SIDE = 270 // pixels, the shorter side of one still of a clip
const MOST_CLIPS = 12
const SHORTEST = 0.25 // seconds somebody must speak to count

/** The Parts helper beside the Scenes: on Windows the AI could only copy it by writing all of it out. */
export async function takeHelper(project: string, skill: string) {
  const to = join(project, 'kc-parts.js')
  if (!existsSync(to)) await putFile(to, await readFile(join(skill, 'kc-parts.js')))
}

/** When it is not silent, in seconds. */
async function speaksIn(file: string, seconds: number, stop: AbortSignal) {
  let said = ''
  await run('ffmpeg', ['-v', 'error', '-nostdin', '-protocol_whitelist', 'file', '-f', 'flac', '-i', file, '-af', 'silencedetect=noise=-38dB:d=0.35,ametadata=mode=print:file=-', '-f', 'null', '-'], { stop, behind: true, each: (d) => (said += d) })
  const quiet: [number, number][] = []
  for (const [, which, at] of said.matchAll(/silence_(start|end)=(-?[\d.]+)/g)) which === 'start' ? quiet.push([Math.max(0, Number(at)), seconds]) : quiet.length && (quiet.at(-1)![1] = Number(at))
  const loud: number[][] = []
  let at = 0
  for (const [from, to] of [...quiet, [seconds, seconds]]) {
    if (from - at >= SHORTEST) loud.push([at, from].map((t) => Math.round(t * 100) / 100))
    at = Math.max(at, to)
  }
  return loud
}

/** One picture of each of the user's clips, Frames of it in order of time, when somebody speaks in it and, once KapeCut heard it, what. An AI cannot watch or hear one. */
export async function prepareClips(project: string, stop: AbortSignal) {
  const found = (await readFootage(project)).slice(0, MOST_CLIPS)
  if (!found.length) return
  const clips = []
  const words = await wordsIn(project)
  for (const [i, { file, voice, seconds, width, height }] of found.entries()) {
    const wide = width > height
    const count = Math.max(4, Math.min(12, Math.round(seconds / 1.5)))
    const times = Array.from({ length: count }, (_, n) => Math.round(((n + 0.5) * seconds * 100) / count) / 100)
    const k = Math.min(1, SIDE / Math.min(width, height))
    const [w, h] = [width * k, height * k].map((v) => 2 * Math.max(1, Math.round(v / 2)))
    const cols = wide ? 3 : 6
    const picture = `clip-${i + 1}.jpg`
    try {
      const { input = [] } = await sourceOf(join(project, file))
      const scaled = times.map((_, n) => `[${n}:V:0]scale=${w}:${h},setsar=1,format=yuvj420p[s${n}]`).join(';')
      const spots = times.map((_, n) => `${(n % cols) * (w + 6)}_${Math.floor(n / cols) * (h + 6)}`).join('|')
      const out = filmPath(project, picture)
      await putJson(project, 'clips.json', { version: 1, clips }) // makes the folder
      await run('ffmpeg', ['-v', 'error', '-y', '-nostdin', ...times.flatMap((t) => ['-ss', String(t), ...input, '-i', join(project, file)]), '-filter_complex', `${scaled};${times.map((_, n) => `[s${n}]`).join('')}xstack=inputs=${count}:layout=${spots}:fill=white`, '-frames:v', '1', '-q:v', '4', out], { stop, behind: true })
      clips.push({ file, voice, seconds, width, height, picture: `${FILM}/${picture}`, times, ...(voice && { ...(Object.hasOwn(words, voice) && { says: linesOfWords(words[voice], { w: 1080, h: 1920 }).map((l) => ({ from: l[0][1], to: l.at(-1)![2], text: l.map(([w]) => w).join(' ') })) }), speaks: await speaksIn(join(project, voice), seconds, stop) }) })
    } catch (e) {
      stop.throwIfAborted()
      console.error('[kapecut] A clip could not be shown to the AI:', e)
      clips.push({ file, voice, seconds, width, height }) // it is still there to use
    }
  }
  await putJson(project, 'clips.json', { version: 1, clips })
}

/** The plan of a film that follows a video, null for any other. */
export async function planFor(project: string): Promise<{ plan: Planned[]; fps: number; write: () => Promise<void> } | null> {
  const brief = await readBrief(project)
  if (brief?.way !== 'follow' || !brief.studied || !brief.follow) return null
  const teardown = await readTeardown(project, join(project, brief.follow.file))
  if (!teardown?.done) return null
  const fps = (await readJson(join(project, 'project.json')))?.fps === 60 ? 60 : 30
  const plan = planOf(teardown, fps)
  return {
    plan,
    fps,
    write: async () => {
      const { film, scenes } = digestOf(teardown, plan)
      await putJson(project, 'follow.json', film)
      for (const s of scenes) await putJson(project, `follow-${s.scene}.json`, s)
      // How long each will be shows at once; the AI gives them names.
      if (!existsSync(join(project, PLAN))) await putFile(join(project, PLAN), `${JSON.stringify({ version: 1, scenes: plan.map((s) => ({ seconds: s.seconds })) }, null, 1)}\n`)
    },
  }
}
