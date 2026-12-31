import { existsSync } from 'node:fs'
import { mkdir, readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import type { Fault, Seen } from '../../renderer/agent/film'
import { PLAN } from '../../renderer/agent/film'
import type { Heard } from '../../renderer/captions/captions'
import { readVoice, takesSays, type Voice } from '../../renderer/voice/voice'
import { readBrief } from '../brief'
import { wordsIn } from '../captions'
import { staysUnder } from '../file-under'
import { fieldsOf, FILM, filmPath, putFile, putJson, readJson, scenesNow } from '../film/files'
import { readFlac } from '../flac-part'
import { forgetCopied, markCopied, moveInto } from '../owned-writes'
import { captionLook } from '../brand/files'
import { saveCaptions, saveSounds } from '../project-files'
import { run } from '../study/ffmpeg'
import { MODEL, MOST, NoVoice, type ElevenLabs } from './elevenlabs'
import { FOLDER, inScene, linesOf, placed, soundOf, type Line, type Spoken } from './lines'

// The voice of a film (ADR 0030): the AI writes the lines in the plan, KapeCut has them said, each once, and puts them in the film. What it made
// is in .kapecut/film/voice.json, where the AI reads how long each Scene is and when each word is said.

const KEPT = 'voice.json'
const LOUD = -16 // LUFS, as films for phones have it
const PEAK = -1.5 // dB
const MANY = 1500 // characters: more than that is asked about, as a Scene can press what the user can (ADR 0024)

type Speaking = Extract<Voice, { by: 'elevenlabs' }>
/** by: the voice they are said in. */
const readKept = async (project: string): Promise<{ by?: Voice; lines: Spoken[] }> => {
  const { scenes, voice } = fieldsOf(await readJson(filmPath(project, KEPT)))
  return { by: readVoice(voice), lines: (Array.isArray(scenes) ? scenes : []).filter((s) => typeof s?.scene === 'string' && typeof s.line === 'string' && (s.sound === undefined || (typeof s.sound === 'string' && s.sound.startsWith(`${FOLDER}/`) && Number.isFinite(s.start) && Number.isFinite(s.until)))) }
}
const readLines = async (project: string) => linesOf(await readJson(join(project, PLAN)))

/** As loud as every other line, whatever the service gave: the same gain for all of it, so nothing pumps. Two channels, as all voices of KapeCut's own have. */
async function level(from: string, to: string, stop: AbortSignal) {
  let said = ''
  const input = ['-v', 'error', '-y', '-nostdin', '-protocol_whitelist', 'file', '-f', 'mp3', '-i', from]
  await run('ffmpeg', [...input, '-af', 'ebur128=peak=true:metadata=1,ametadata=mode=print:file=-', '-f', 'null', '-'], { stop, each: (d) => (said = (said + d).slice(-4000)) })
  const last = (name: string) => Number([...said.matchAll(new RegExp(`${name}=(-?[\\d.]+)`, 'g'))].at(-1)?.[1])
  const [loud, peak] = [last('lavfi.r128.I'), 20 * Math.log10(Math.max(last('lavfi.r128.true_peaks_ch0'), 1e-6))]
  const gain = loud > -60 ? Math.min(LOUD - loud, PEAK - peak) : 0 // too short or too soft to measure
  await run('ffmpeg', [...input, '-af', `volume=${(Number.isFinite(gain) ? gain : 0).toFixed(2)}dB`, '-ac', '2', '-sample_fmt', 's16', '-c:a', 'flac', '-f', 'flac', to], { stop })
}

export type FilmVoice = ReturnType<typeof filmVoice>
/** many: may this film use so many characters? video: resolves once ffmpeg can be used. heard: keeps when each word of a sound is said. turned: KapeCut changed project.json. */
export function filmVoice(o: { labs: Pick<ElevenLabs, 'say' | 'left'>; many: (says: string) => Promise<boolean>; video: (stop: AbortSignal) => Promise<unknown>; heard: (project: string, file: string, words: Heard) => Promise<unknown>; turned: () => void }) {
  /** The voice KapeCut has speak this film, null for none and for a recording of the user's own. */
  const of = async (project: string): Promise<Speaking | null> => {
    const voice = (await readBrief(project))?.voice
    return voice?.by === 'elevenlabs' ? voice : null
  }

  /** The sound of each line, made only when it is not there. */
  async function sounds(project: string, voice: Speaking, lines: Line[], files: string[], stop: AbortSignal, says: (text: string) => void) {
    const has = await wordsIn(project)
    const there = (file: string) => existsSync(join(project, file)) && Object.hasOwn(has, file)
    const todo = lines.flatMap((l, i) => (l.line && !there(files[i]) && files.indexOf(files[i]) === i ? [i] : []))
    if (todo.length) {
      if (!staysUnder(project, join(project, FOLDER))) throw new NoVoice({ says: 'The folder "voice" of this film leads out of it, so KapeCut puts nothing there.' })
      const long = todo.find((i) => lines[i].line.length > MOST)
      if (long !== undefined) throw new NoVoice({ says: `What the voice says in “${lines[long].scene}” is longer than ElevenLabs takes at once, so nothing was said. Ask your AI for a shorter line there.` })
      const chars = todo.reduce((sum, i) => sum + [...lines[i].line].length, 0)
      const left = await o.labs.left()
      stop.throwIfAborted()
      says(takesSays(chars, left))
      if (left !== null && left < chars) throw new NoVoice({ says: `The voice needs ${chars} characters and your ElevenLabs account has ${left} left. Go on when it has more, or pick another voice.` })
      if (chars > MANY && !(await o.many(takesSays(chars, left)))) throw new NoVoice({ says: 'No voice was made, as you said. Ask for a shorter film, or go on without a voice.' })
      await o.video(stop)
      await mkdir(join(project, FOLDER), { recursive: true })
    }
    for (const i of todo) {
      const spoken = await o.labs.say(voice.id, { text: lines[i].line, before: lines[i - 1]?.line, after: lines[i + 1]?.line }, stop)
      const [raw, flac, to] = [filmPath(project, 'line.mp3'), filmPath(project, 'line.flac'), join(project, files[i])]
      try {
        await putFile(raw, spoken.sound)
        await level(raw, flac, stop)
        markCopied(to)
        await moveInto(flac, to)
      } finally {
        forgetCopied(to)
        await Promise.all([raw, flac].map((f) => rm(f, { force: true, maxRetries: 5 })))
      }
      await o.heard(project, files[i], spoken.words) // last: with these it counts as made
    }
    const words = todo.length ? await wordsIn(project) : has
    return Promise.all(lines.map(async (l, i) => {
      if (!l.line) return null
      const flac = await readFlac(join(project, files[i]))
      if (!flac) throw new NoVoice({ says: 'A line of the voice could not be read back. Try again.' })
      return { sound: files[i], seconds: flac.samples / flac.rate, words: words[files[i]] ?? [] }
    }))
  }

  /** Puts the voice into the Scenes that are there, and the captions with it the first time. */
  async function place(project: string) {
    const { by, lines: kept } = await readKept(project)
    const scenes = await scenesNow(project)
    if (!kept.length || !scenes.length) return
    let after = kept
    const changed = await saveSounds(project, (audio) => {
      const next = placed(audio, kept, scenes)
      after = next.lines
      return next.audio
    })
    const first = !kept.some((l) => l.placed) && after.some((l) => l.placed)
    if (JSON.stringify(after) !== JSON.stringify(kept)) await keep(project, by, after)
    if (first && (await readBrief(project))?.captions === undefined) await saveCaptions(project, true, await captionLook(project))
    if (changed || first) o.turned()
  }
  const keep = (project: string, voice: Voice | undefined, scenes: Spoken[]) => putJson(project, KEPT, { version: 1, voice, scenes })

  return {
    of,
    place,
    /** Whether the plan has something to say. */
    written: async (project: string) => (await readLines(project)).some((l) => l.line),
    /**
     * Has what is new in the plan said, and writes down how long each Scene is now. cuts: seconds each Scene of a video to follow has at least. anew: all of it, in
     * the voice that is picked now; otherwise the film keeps the one it has, or one new line would be somebody else's. When the account does not have that one any more, all of it is said in the one that is picked. says: how many characters it takes, before it takes them.
     * Resolves to the Scenes whose voice is another one. Throws NoVoice in words for the user.
     */
    async make(project: string, { cuts, anew, stop, says }: { cuts?: number[]; anew: boolean; stop: AbortSignal; says: (text: string) => void }): Promise<string[]> {
      const [picked, { by, lines: kept }, film, plan] = [await of(project), await readKept(project), await scenesNow(project), await readJson(join(project, PLAN))]
      if (!picked) return []
      const all = linesOf(plan)
      if (!all.length) return [] // no plan, or a broken one: what was made stays known
      let voice = !anew && by?.by === 'elevenlabs' ? by : picked
      const lines = kept.length && film.length ? all.filter((l) => film.includes(l.scene) || !kept.some((k) => k.placed && k.scene === l.scene)) : all // a Scene the user deleted is not said again
      const old = new Map(kept.map((k) => [k.scene, k]))
      const said = () => sounds(project, voice, lines, lines.map((l) => soundOf(l.scene, l.line, `elevenlabs ${voice.id} ${MODEL}`)), stop, says)
      if (!anew && kept.length === lines.length && lines.every((l) => old.get(l.scene)?.line === l.line)) return []
      if (!lines.some((l) => l.line) && !kept.length) return []
      const made = await said().catch((e) => {
        if (!(e instanceof NoVoice && e.why === 'voice') || voice.id === picked.id) throw e
        voice = picked
        return said()
      })
      const fps = fieldsOf(await readJson(join(project, 'project.json'))).fps === 60 ? 60 : 30
      const last = film.length ? lines.findIndex((l) => l.scene === film.at(-1)) : lines.length - 1
      const next = lines.map((l, i): Spoken => {
        const was = old.get(l.scene)
        const mine = made[i]
        if (!mine) return { ...l, seconds: cuts?.[all.indexOf(l)] ?? l.seconds, ...(was?.placed && { placed: was.placed }) }
        return { ...inScene(l, mine, { last: i === last, fps, least: cuts?.[all.indexOf(l)] }), ...(was?.placed && { placed: was.placed }) }
      })
      await keep(project, voice, next)
      const seconds = new Map(next.map((l) => [l.scene, l.seconds]))
      const { scenes, ...rest } = fieldsOf(plan)
      await putFile(join(project, PLAN), `${JSON.stringify({ ...rest, scenes: (scenes as unknown[]).map((s) => { const has = fieldsOf(s); return seconds.has(String(has.file)) ? { ...has, seconds: seconds.get(String(has.file)) } : s }) }, null, 1)}\n`)
      return next.filter((l) => l.sound !== old.get(l.scene)?.sound).map((l) => l.scene)
    },
    /** Scenes that end before their voice does. */
    async faults(project: string, seen: Seen[]): Promise<Fault[]> {
      if (!(await of(project))) return []
      return (await readKept(project)).lines.flatMap((l) => {
        const total = seen.find((s) => s.file === l.scene)?.total
        return l.sound && total && total < l.until! - 0.02 ? [{ kind: 'voice' as const, scene: l.scene, why: `The voice in this Scene ends at ${l.until} s and the Scene at ${total} s. Set window.TOTAL to ${l.seconds} and its things to the times of the words in ${FILM}/${KEPT}` }] : []
      })
    },
    /** What the AI is told for Scenes whose voice is new. */
    fit: async (skill: string | undefined, changed: string[]) => `${skill ? await readFile(join(skill, 'voice-fit.md'), 'utf8') : ''}\nThe Scenes: ${JSON.stringify(changed)}`,
  }
}
