import { existsSync } from 'node:fs'
import { readdir, readFile, rm, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { PLAN } from '../../renderer/agent/film'
import { readBrief } from '../brief'
import { readFootage, readVoices } from '../footage'
import { kindOf } from '../footage-kinds'
import { run } from '../study/ffmpeg'
import { sourceOf } from '../study/study'
import { readTeardown } from '../teardown'
import { MOST_SEEN } from '../../renderer/footage/footage'
import { linesOfWords, type Words } from '../../renderer/captions/captions'
import { nobodySpeaks, wantsCaptions, wordsIn } from '../captions'
import { fieldsOf, FILM, filmPath, noScenes, putFile, putJson, readJson } from './files'
import { linesOf } from '../voice/lines'
import { digestOf, planOf, type Planned } from './plan'
import { wholeIn } from './whole'

// What KapeCut lays ready before the AI starts on a film (#118), so it neither works that out nor needs a command for it.

const SIDE = 270 // pixels, the shorter side of one still of a clip
const SHORTEST = 0.25 // seconds somebody must speak to count
const LOOKS = 30_000 // ms for all clips together to find where their picture is not whole; those there was no time for are not told of

/** The Parts helper beside the Scenes: on Windows the AI could only copy it by writing all of it out. */
export async function takeHelper(project: string, skill: string) {
  const to = join(project, 'kc-parts.js')
  if (!existsSync(to)) await putFile(to, await readFile(join(skill, 'kc-parts.js')))
}

/** When it is not silent, in seconds. */
async function speaksIn(file: string, seconds: number, stop: AbortSignal) {
  let said = ''
  const kind = await kindOf(file)
  if (!kind || !('reader' in kind)) throw new Error('This is no sound')
  await run('ffmpeg', ['-v', 'error', '-nostdin', '-protocol_whitelist', 'file', '-f', kind.reader, '-i', file, '-af', 'silencedetect=noise=-38dB:d=0.35,ametadata=mode=print:file=-', '-f', 'null', '-'], { stop, behind: true, each: (d) => (said += d) })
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

/** Takes KapeCut's own files of these names out of the film's hidden folder. */
async function dropFrom(project: string, own: RegExp) {
  for (const f of await readdir(filmPath(project, '')).catch(() => [])) if (own.test(f)) await rm(filmPath(project, f), { force: true, maxRetries: 5 })
}

/** One picture of each of the user's clips, Frames of it in order of time, in which seconds its picture is whole when it is not all the time, when somebody speaks in it and, once KapeCut heard it, what. An AI cannot watch or hear one. The same of each sound file somebody speaks in, and whether there will be captions. Those past MOST_SEEN are named only: each picture is time before the AI starts and one more it has to read. */
export async function prepareClips(project: string, stop: AbortSignal) {
  const [found, voices] = [await readFootage(project), await readVoices(project)]
  if (!found.length && !voices.length) return dropFrom(project, /^clip(s\.json|-\d+\.jpg)$/) // the user took them all out: no AI looks for them
  const clips = []
  const words = await wordsIn(project)
  const inTime = AbortSignal.any([stop, AbortSignal.timeout(LOOKS)])
  const saysOf = (voice: string | null) => (voice && Object.hasOwn(words, voice) ? { says: linesOfWords(words[voice], { w: 1080, h: 1920 }).map((l) => ({ from: l[0][1], to: l.at(-1)![2], text: l.map(([w]) => w).join(' ') })) } : {})
  for (const [i, { file, voice, seconds, width, height }] of found.slice(0, MOST_SEEN).entries()) {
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
      const whole = inTime.aborted ? null : await wholeIn(join(project, file), input, { seconds, width, height }, inTime).catch((e) => (stop.throwIfAborted(), console.error('[kapecut] Where a clip is whole is not known:', e), null))
      clips.push({ file, voice, seconds, width, height, picture: `${FILM}/${picture}`, times, ...whole, ...saysOf(voice), ...(voice && { speaks: await speaksIn(join(project, voice), seconds, stop) }) })
    } catch (e) {
      stop.throwIfAborted()
      console.error('[kapecut] A clip could not be shown to the AI:', e)
      clips.push({ file, voice, seconds, width, height }) // it is still there to use
    }
  }
  const rest = found.slice(MOST_SEEN).map(({ file, voice, seconds, width, height }) => ({ file, voice, seconds, width, height, ...saysOf(voice) }))
  const spoken = []
  for (const { file, seconds, clip } of voices) {
    if (clip) continue
    const speaks = await speaksIn(join(project, file), seconds, stop).catch((e) => (stop.throwIfAborted(), console.error('[kapecut] When somebody speaks is not known:', e), undefined))
    spoken.push({ file, seconds, ...saysOf(file), ...(speaks && { speaks }) })
  }
  await putJson(project, 'clips.json', { version: 1, clips: [...clips, ...rest], ...(rest.length && { withoutPicture: rest.length }), ...(spoken.length && { voices: spoken }), ...(voices.length && { captions: captionsSay((await wantsCaptions(project)).told, voices, words) }) })
}

/** Whether captions will be there, for the AI, which would else tell the user of some that are not. */
function captionsSay(told: boolean | undefined, voices: { file: string }[], words: Words) {
  if (told === false) return 'no: the user said No to them'
  if (nobodySpeaks(voices, words)) return 'no: nobody speaks in these files'
  return voices.every(({ file }) => Object.hasOwn(words, file)) ? 'yes' : 'not known: KapeCut has not heard all of the voices yet'
}

/** While the film has no Scenes: takes away what was worked out for an earlier video, or an earlier idea, so no AI follows that. film: the overview of the video to follow
 *  now. When it is the same one its plan stays, with the names the AI gave it. So does one with lines for the voice (ADR 0030) that is newer than what the user told: those may be paid for. */
export async function dropOldPlan(project: string, film?: object) {
  if (!(await noScenes(project))) return
  if (film && JSON.stringify(await readJson(filmPath(project, 'follow.json'))) === JSON.stringify(film)) return
  const written = async (file: string) => (await stat(join(project, file)).catch(() => null))?.mtimeMs ?? 0
  if (linesOf(await readJson(join(project, PLAN))).some((l) => l.line) && (await written(PLAN)) > (await written('.kapecut/brief.json'))) return
  await dropFrom(project, /^follow(-\d+)?\.json$/)
  await rm(join(project, PLAN), { force: true, maxRetries: 5 })
}

/** The plan of a film that follows a video, null for any other. */
export async function planFor(project: string): Promise<{ plan: Planned[]; fps: number; film: object; write: () => Promise<void> } | null> {
  const brief = await readBrief(project)
  if (brief?.way !== 'follow' || !brief.studied || !brief.follow) return null
  const teardown = await readTeardown(project, join(project, brief.follow.file))
  if (!teardown?.done) return null
  const fps = fieldsOf(await readJson(join(project, 'project.json'))).fps === 60 ? 60 : 30
  const plan = planOf(teardown, fps)
  const { film, scenes } = digestOf(teardown, plan)
  return {
    plan,
    fps,
    film,
    write: async () => {
      await putJson(project, 'follow.json', film)
      for (const s of scenes) await putJson(project, `follow-${s.scene}.json`, s)
      // How long each will be shows at once; the AI gives them names.
      if (!existsSync(join(project, PLAN))) await putFile(join(project, PLAN), `${JSON.stringify({ version: 1, scenes: plan.map((s) => ({ seconds: s.seconds })) }, null, 1)}\n`)
    },
  }
}
