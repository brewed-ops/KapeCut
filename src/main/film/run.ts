import { existsSync } from 'node:fs'
import { readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { PLAN, type Ask, type Doing, type Fault, type FilmList, type Look, type Seen } from '../../renderer/agent/film'
import { freeArea, readPlatforms, type PlatformId } from '../../renderer/zone/zone'
import { brokenAsk } from '../../renderer/agent/asks'
import { frameNear } from '../../renderer/viewer/project-time'
import type { AgentEvent, End } from '../agents'
import { changeBrief, readBrief } from '../brief'
import { roundBegins, roundEnds, saveCaptions, saveHandEdit, scenesByAi } from '../project-files'
import { readHandEdits } from '../hand-edits'
import { fieldsOf, FILM, filmPath, noScenes, putFile, putJson, putState, readJson, readState, scenesNow, type Asks, type State } from './files'
import { cutsOff, type Planned } from './plan'
import { mend } from './mend'
import { SPEAK } from '../../renderer/voice/voice'
import { NoVoice } from '../voice/elevenlabs'
import type { FilmSounds } from '../soft-sounds/film-sounds'
import type { FilmVoice } from '../voice/film-voice'
import { linesOf, type Line } from '../voice/lines'
import { skillsSay } from '../skills'
import { dropOldPlan, planFor, prepareClips, takeHelper } from './prepare'
import { isMuch, lookedThrough, type Asset, type Clip } from '../../renderer/footage/footage'
import { allOf, PICKS, type Picks } from '../../renderer/agent/picks'
import { wordsIn } from '../captions'
import { readAssets, readFootage } from '../footage'
import type { Mine } from '../own-page'
import { chaptersOf, dropChapters, LOOK, putChapters, readChapters, type Chapter } from './chapters'
import { dropGroup, groupsOf, layGroup, layPieces, linesOf as linesOfClips, saidIn } from './clip-index'
import { lookAtClips } from './clip-looks'
import { dropMoments, momentsFile, MOST_MOMENTS, putMoments, readMoments, type Moment } from './moments'
import { atMost, dropPicks, meantFor, mendPicks, MOST_PICKS, picksOf, putPicks, readPicks, wrongWith } from './picks'

// One press of Start, Go on or Ask, from the first to the last thing the AI does for it (#118, ADR 0020). The AI cannot see what it draws
// (no browser starts inside its sandbox, and on Windows it has no commands), so KapeCut draws the film, checks it and hands over pictures and faults.

/** How often the AI is asked to look at a film it made, and to put right what a change of one broke. */
const LOOKS = { film: 2, ask: 1 }
/** How often it is asked to mend a project.json that KapeCut cannot read. */
const MENDS = 2

export type Job = 'film' | 'look' | 'ask'
export type Work = {
  project: string
  /** The folder of KapeCut's instructions. */
  skill?: string
  /** Runs the AI once. said: its last words. */
  round: (job: Job, text: string) => Promise<{ end: End; said: string }>
  /** Cuts these pieces of the user's clips and photos out as Scenes, into a film that has none, without an AI. */
  cut?: (pieces: Mine[]) => Promise<unknown>
  /** Shows the picks to the user. Resolves to those they want, or to what they ask for in place of some. Without it the film is made from them at once. */
  choose?: (picks: Picks, stop: AbortSignal) => Promise<{ picks: Picks; ask?: string }>
  /** The page draws and checks the film, or lists what is in it. null: it could not. */
  look: (look: Look) => Promise<Seen[] | null>
  list: () => Promise<FilmList | null>
  /** Waits a while for the words of the user's clips and sound files (#120), for many clips longer. */
  heard?: (stop: AbortSignal, much: boolean) => Promise<void>
  /** The AI gave the film captions, and the user's No took them out again: they are told. */
  refused?: () => void
  /** Speaks the film, when the user picked a voice for it (ADR 0030). */
  voice?: FilmVoice
  /** Puts soft sounds on the beats of the film, when the user wants them (ADR 0039). */
  sounds?: FilmSounds
  doing: (doing: Doing, ask?: Ask, says?: string) => void
  /** edits.json was changed for the AI: the page reads it again. */
  edited: () => void
  asks: Asks
  stop: AbortSignal
}
/** faults: what is still wrong. unchecked: the page could not look at the film, so nobody knows. */
type Over = { end: End; said: string; faults: Fault[]; unchecked?: true }

const DONE: End = { kind: 'done' }

/** prompt: makes the film, or goes on with it; null: only what was asked for. */
export async function work(given: Work, prompt: string | null): Promise<Over> {
  const { project, asks, skill } = given
  // Every start of the AI for this film hears of its skills as they are then, so one that was added meanwhile too (ADR 0038)
  const o: Work = { ...given, round: async (job, text) => given.round(job, text + (await skillsSay(project, async () => (skill ? readFile(join(skill, 'skills.md'), 'utf8') : '')))) }
  const kept = await readState(project)
  let state: State = kept ?? { step: 'done', faults: [] }
  const put = (to: Partial<State>) => putState(project, (state = { ...state, ...to }))
  let said = ''
  const over = (end: End): Over => ({ end, said, faults: state.faults })
  const follow = await planFor(project).catch((e) => (console.error('[kapecut] What happens in the video to follow could not be read:', e), null))

  await mended() // by an earlier run, or an older KapeCut that did not look
  if (prompt !== null) {
    // Go on: a film that was made already is only looked at. An older KapeCut did not write down that a change of one was not looked at yet.
    const made = kept && kept.step !== 'film' && (await scenesNow(project)).length > 0
    if (made) {
      if (kept.step !== 'look') await put({ changed: true })
    } else {
      await put({ step: 'film', faults: [] })
      const begun = (await scenesNow(project)).length ? await chaptersNow(project) : null // cut from picks already
      if (!begun) await ready(o, follow)
      o.stop.throwIfAborted()
      const found = await readFootage(project)
      const seen = !begun && isMuch(found) ? await goThrough(found) : null
      if (seen && 'kind' in seen) return over(seen)
      const cuts = begun ?? (seen && o.cut && !follow && !(await o.voice?.of(project)) && (await noScenes(project)) ? await cutOut(found, seen.text) : null)
      if (cuts && 'kind' in cuts) return over(cuts)
      if (cuts) {
        const end = await addChapters(cuts)
        if (end) return over(end)
      } else {
        if (seen) o.doing('film')
        const many = seen ? `\nThe user's clips are many. The good moments of all of them are in \`${seen.text}\`: read that in place of pictures of the clips.` : ''
        let text = prompt + many
        if (await o.voice?.of(project)) {
          if (!(await o.voice!.written(project))) {
            const { end } = await round('film', (await linesPrompt(o)) + many)
            if (end.kind !== 'done') return over(end)
          }
          const spoken = await speak(!(await scenesNow(project)).length)
          if ('kind' in spoken) return over(spoken)
          if (await o.voice!.written(project)) text += '\nThe film has a voice, which is made already: follow "A film with a voice" in the instructions.'
        }
        const { end, said: last } = await round('film', text)
        if (end.kind !== 'done') return over(end)
        said = last
        const cut = await readable()
        if (cut) return over(cut)
        if (!(await scenesNow(project)).length) return over(DONE)
        if (await captionsAsTold(project)) o.refused?.()
      }
      await put({ step: 'look' })
    }
  }

  for (;;) {
    for (let ask = asks.next(); ask; ask = asks.next()) {
      o.stop.throwIfAborted()
      await asks.change(ask.id, { state: 'working' })
      o.doing('ask', ask)
      // Stopped before it even began, or ended in any other way: it waits again, never lost.
      const back = () => asks.change(ask.id, { state: 'waiting' })
      const captions = await captionsNow(project)
      const anew = ask.text === SPEAK && !!(await o.voice?.of(project))
      const done = async (): Promise<{ end: End; said: string }> => {
        // The words are there already, or the change was made and only its voice was not: nothing to ask the AI first
        const first = ask.made ? { end: DONE, said: ask.made.said } : anew && (await o.voice!.written(project)) ? { end: DONE, said: '' } : await o.round('ask', await (anew ? linesPrompt(o) : askPrompt(o, ask)))
        await mended()
        if (first.end.kind !== 'done' || !o.voice) return first
        const made = (fit: string[]) => asks.change(ask.id, { made: { said: first.said, fit } })
        await tellCaptions(project, captions) // now, as they are no news any more once this goes on
        await made(ask.made?.fit ?? [])
        const now = await speak(anew)
        if ('kind' in now) return { end: now, said: '' }
        const spoken = [...new Set([...(ask.made?.fit ?? []), ...now])]
        if (!spoken.length) return first
        await made(spoken)
        o.doing('ask', ask)
        const then = await o.round('ask', await o.voice.fit(o.skill, spoken))
        await mended()
        await o.voice.place(project)
        return { end: then.end, said: first.said || then.said }
      }
      const { end, said: last } = await done().catch(async (e) => (await back(), Promise.reject(e)))
      if (end.kind !== 'done') {
        await back()
        return over(end)
      }
      await put({ changed: true })
      await tellCaptions(project, captions)
      await noteByAi(project)
      await o.sounds?.asked(project).catch(noSounds)
      const problem = await takeHand(project, o.edited)
      await asks.change(ask.id, { state: 'done', answer: problem || last || 'Done.', made: undefined })
    }
    const how = state.step === 'look' ? await lookOver(LOOKS.film, true) : state.changed ? await lookOver(LOOKS.ask, false) : 'looked'
    if (typeof how === 'object') return over(how)
    if (!asks.next()) return { ...over(DONE), ...(how === 'not looked' && { unchecked: true }) }
  }

  /** Looks through many clips, then has the AI write down the good moments of each group it did not go through yet (#152). Resolves to where they are, or to how it ended. */
  async function goThrough(found: Clip[]): Promise<{ text: string } | End> {
    const clips = lookedThrough(found)
    const heard = o.heard?.(o.stop, true).catch((e) => (o.stop.throwIfAborted(), console.error('[kapecut] What is said in the clips could not be waited for:', e)))
    const looked = await lookAtClips(project, clips, o.stop, (n) => o.doing('clips', undefined, n < clips.length ? `${n + 1} of ${clips.length}.` : ''))
    if (heard) o.doing('clips', undefined, 'It listens to what is said in them.')
    await heard
    o.stop.throwIfAborted()
    const [words, groups] = [await wordsIn(project), groupsOf(clips, linesOfClips(clips, looked))]
    await dropMoments(project, groups)
    const moments: Moment[] = []
    for (const [i, group] of groups.entries()) {
      for (let tries = 0; ; tries++) {
        const has = await readMoments(project, clips, group)
        if (has || tries > 1) {
          moments.push(...(has ?? [])) // twice nothing came of it: the film is made from the others
          break
        }
        o.doing('moments', undefined, groups.length > 1 ? `Part ${i + 1} of ${groups.length}.` : '')
        const laid = await layGroup(project, clips, looked, words, group, o.stop)
        const { end } = await round('film', await instructions(skill, 'clips.md', JSON.stringify({ part: i + 1, of: groups.length, ...laid, write: momentsFile(group), most: MOST_MOMENTS })))
        if (end.kind !== 'done') return end
      }
    }
    await dropGroup(project)
    return { text: await putMoments(project, clips, moments, words, (file) => looked.get(file)?.filmed) }
  }
  /** Has the AI pick moments, shows them to the user and cuts the film from them, without an AI (#152). Resolves to its chapters, to how it ended, or to null when nothing came of the picks: then the AI makes the film as any other. */
  async function cutOut(found: Clip[], moments: string): Promise<Chapter[] | End | null> {
    await dropChapters(project)
    const photos = (await readAssets(project)).filter((f) => f.kind === 'image' && !f.logo) as Extract<Asset, { kind: 'image' }>[]
    const names = photos.map((f) => f.file)
    const words = await wordsIn(project)
    const of = meantFor((await readBrief(project))?.notes ?? '', [...found.map((c) => c.file), ...names])
    /** asked: what the user wants in place of some. */
    const pick = async (asked?: string): Promise<Picks | End | null> => {
      let [wrong, best]: [string, Picks | null] = ['', null]
      if (!asked) await dropPicks(project)
      for (let tries = 0; tries < 2; tries++) {
        o.stop.throwIfAborted()
        o.doing('picks')
        const { end } = await round('film', await instructions(skill, 'picks.md', JSON.stringify({ moments, write: PICKS, most: MOST_PICKS, ...(photos.length && { photos: names }), ...(wrong && { wrong }), ...(asked && { asked }) })))
        const wrote = await readPicks(project, found, names)
        const now = wrote && mendPicks(wrote, found, words)
        wrong = wrongWith(now)
        if (now && allOf(now).length) await putPicks(project, (best = now), of)
        if (end.kind !== 'done' && !(end.kind === 'plan-used-up' && best && !wrong)) return end // with good picks the film can be cut all the same
        if (!wrong) break
      }
      return best
    }
    let picks = await readPicks(project, found, names, of) // those of a run that was cut short
    if (!picks) {
      const now = await pick()
      if (!now || 'kind' in now) return now
      picks = now
    }
    while (o.choose) {
      o.stop.throwIfAborted()
      o.doing('choose')
      const { picks: wants, ask } = await o.choose(picks, o.stop)
      await putPicks(project, (picks = mendPicks(picksOf(wants, found, names) ?? picks, found, words)), of)
      if (ask) {
        const now = await pick(ask)
        if (now && 'kind' in now) return now
        picks = now ?? picks
      } else if (allOf(picks).length) break
    }
    o.stop.throwIfAborted()
    picks = atMost(picks)
    const sizes = new Map([...photos.map((f) => ({ ...f, seconds: 0 })), ...found].map(({ file, width, height, seconds }) => [file, { file, width, height, seconds }]))
    await o.cut!(allOf(picks).map(({ file, from, to, silent }) => ({ ...sizes.get(file)!, from, to, silent })))
    const chapters = chaptersOf(picks, await scenesNow(project))
    await putChapters(project, chapters)
    if (await captionsAsTold(project)) o.refused?.()
    return chapters
  }
  /** Has the AI make more than cuts of each chapter it did not do yet. Resolves to how it ended when it was not done: the film plays as it is. */
  async function addChapters(chapters: Chapter[]): Promise<End | null> {
    for (const [i, chapter] of chapters.entries()) {
      if (chapter.done) continue
      o.stop.throwIfAborted()
      const there = await scenesNow(project)
      const scenes = chapter.scenes.filter((s) => there.includes(s.scene)) // the user may have taken some out
      if (scenes.length) {
        o.doing('chapters', undefined, chapters.length > 1 ? `Chapter ${i + 1} of ${chapters.length}: ${chapter.name}.` : '')
        const { end, said: last } = await round('film', await chapterPrompt(o, { ...chapter, scenes }, i + 1, chapters.length))
        if (end.kind !== 'done') return end
        said = last || said
        const cut = await readable()
        if (cut) return cut
      }
      chapter.done = true
      await putChapters(project, chapters)
    }
    await dropGroup(project)
    return null
  }
  /** Has the lines of the plan said that are new. Resolves to the Scenes that have another voice now, or to how it ended when it could not be. */
  async function speak(anew: boolean): Promise<string[] | End> {
    let told = false
    try {
      const changed = await o.voice!.make(project, { cuts: follow?.plan.map((s) => s.seconds), anew, stop: o.stop, says: (text) => ((told = true), o.doing('voice', undefined, text)) })
      await o.voice!.place(project)
      return changed
    } catch (e) {
      o.stop.throwIfAborted()
      if (e instanceof NoVoice) return { kind: 'failed', reason: 'voice', message: e.message }
      throw e
    } finally {
      if (told) o.doing('film')
    }
  }
  /** A round in which nobody asked for a change of the user's own: what the AI took of it comes back (ADR 0015), however the round ended. */
  async function round(job: Job, text: string) {
    await roundBegins(project, await noScenes(project))
    try {
      return await o.round(job, text)
    } finally {
      await mended()
      if (await roundEnds(project).catch((e) => (console.error('[kapecut] Hand edits could not be put back:', e), false))) o.edited()
      await o.voice?.place(project).catch((e) => console.error('[kapecut] The voice could not be put in the film:', e))
      await noteByAi(project)
    }
  }

  /** What is still wrong with project.json, once what KapeCut can put right is. */
  function mended() {
    return mend(project).catch((e) => (console.error('[kapecut] project.json could not be looked at:', e), null))
  }
  /** Has the AI mend a project.json that KapeCut cannot read, as nothing of the film shows till then. Resolves to how it ended when it was not done. */
  async function readable(): Promise<End | null> {
    for (let i = 0; i < MENDS; i++) {
      const why = await mended()
      if (!why) return null
      o.stop.throwIfAborted()
      o.doing('fixes')
      const { end } = await round('ask', await askPrompt(o, { text: brokenAsk('project.json', why) }))
      if (end.kind !== 'done') return end
    }
    return null
  }

  /** all: the AI sees every Scene, else only when there is a fault that was not there before. Resolves to how it ended when it was not done. What is to be done next changes only once it is. */
  async function lookOver(rounds: number, all: boolean): Promise<End | 'looked' | 'not looked'> {
    const whole = state.step === 'look' || state.step === 'done' // else Scenes are missing, and their cuts with them
    const known = new Set(state.faults.map(same))
    for (let i = 0; ; i++) {
      o.stop.throwIfAborted()
      const cut = await readable()
      if (cut) return cut
      if (all || i) o.doing('looks')
      const seen = await o.look({ jumps: follow ? follow.plan.map((s) => s.cuts) : [], pictures: true })
      o.stop.throwIfAborted()
      if (!seen) return 'not looked' // the page could not: it is still to be done
      const faults = [...seen.flatMap((s) => s.faults), ...((await o.voice?.faults(project, seen)) ?? []), ...(follow && whole ? cutFaults((await o.voice?.of(project)) ? { ...follow, plan: longer(follow.plan, linesOf(await readJson(join(project, PLAN)))) } : follow, seen) : [])]
      const news = all ? faults : faults.filter((f) => !known.has(same(f)))
      if (i >= rounds || (!news.length && (!all || i))) return await put({ faults, changed: undefined, ...(all && { step: 'done' }) }), await o.sounds?.lay(project, seen).catch(noSounds), 'looked'
      const ours = new Set((all ? await readChapters(project) : null)?.flatMap((c) => c.scenes.map((s) => s.scene)) ?? []) // cut by KapeCut: a look at each of a hundred costs the user, and shows their own clips
      const only = all && !i ? (ours.size ? new Set([...seen.map((s) => s.file).filter((f, at) => !at || !ours.has(f)), ...faults.map((f) => f.scene)]) : null) : new Set(news.map((f) => f.scene))
      await layOut(project, seen, faults, only)
      o.doing('fixes')
      const { end, said: last } = await round('look', await instructions(o.skill, 'look.md', `This is look ${i + 1} of at most ${rounds}.${news.length ? ` KapeCut found ${news.length} fault${news.length > 1 ? 's' : ''}.` : ' KapeCut found no fault.'}${all ? '' : ' Only a small change was asked for: put right what it broke, skip step 3, and end with one short sentence.'}`))
      if (end.kind !== 'done') return end
      if (all && last) said = last
    }
  }
}
/** The chapters of a film that was cut from picks, also when KapeCut was closed right after the cut. */
async function chaptersNow(project: string): Promise<Chapter[] | null> {
  const has = await readChapters(project)
  if (has) return has
  const [clips, photos, scenes] = [await readFootage(project), (await readAssets(project)).map((f) => f.file), await scenesNow(project)]
  const picks = await readPicks(project, clips, photos)
  return picks && allOf(picks).length === scenes.length ? chaptersOf(picks, scenes) : null
}
const noSounds = (e: unknown) => console.error('[kapecut] The soft sounds could not be put in the film:', e) // it is a film without them, too
const same = (f: Fault) => `${f.kind} ${f.scene}`

async function ready(o: Work, follow: Awaited<ReturnType<typeof planFor>>) {
  const failed = (what: string) => (e: unknown) => {
    o.stop.throwIfAborted()
    console.error(`[kapecut] ${what} could not be laid ready:`, e)
  }
  if (o.skill) await takeHelper(o.project, o.skill).catch(failed('The Parts helper'))
  await dropOldPlan(o.project, follow?.film).catch(failed('What was worked out for an earlier video'))
  await follow?.write().catch(failed('The video to follow'))
  if (!isMuch(await readFootage(o.project))) await o.heard?.(o.stop, false).catch(failed('What is said in the clips'))
  await prepareClips(o.project, o.stop).catch(failed('The clips'))
}

/** Captions are on or off as the user said, whatever the AI made of it (#120). True: it had made some, and they are out. */
async function captionsAsTold(project: string) {
  const told = (await readBrief(project))?.captions
  const had = (await captionsNow(project))?.startsWith('{') ?? false
  if (told !== undefined) await saveCaptions(project, told).catch((e) => console.error('[kapecut] The captions could not be turned on or off:', e))
  return had && told === false
}

/** So a cut or a fade the AI wrote is not taken for one of the user's after KapeCut was closed. */
const noteByAi = async (project: string) => {
  const scenes = await scenesByAi(project)
  if (scenes) await putJson(project, 'by-ai.json', { version: 1, scenes }).catch((e) => console.error('[kapecut] What the AI wrote could not be noted:', e))
}
/** null: project.json cannot be read now. */
const captionsNow = async (project: string): Promise<string | null> => {
  const json = await readJson(join(project, 'project.json'))
  return json === null ? null : (JSON.stringify(fieldsOf(json).captions) ?? '')
}
/** A change that turned the captions on or off is the user's newer word on them. was: captionsNow before it. */
async function tellCaptions(project: string, was: string | null) {
  const now = await captionsNow(project)
  if (now !== null && was !== null && now !== was && (await readBrief(project))) await changeBrief(project, { captions: now.startsWith('{') }).catch((e) => console.error('[kapecut] What was said of the captions could not be kept:', e))
}

/** The cuts of the video to follow once a line took longer than its Scene: all after it is later by as much. */
function longer(plan: Planned[], lines: Line[]) {
  let late = 0
  return plan.map((s, i) => {
    const more = Math.max(0, (lines[i]?.seconds ?? 0) - s.seconds)
    const moved = { ...s, from: s.from + late, seconds: s.seconds + more }
    late += more
    return moved
  })
}
function cutFaults({ plan, fps }: { plan: Planned[]; fps: number }, seen: Seen[]): Fault[] {
  if (seen.some((s) => s.total === null)) return [] // its length is not known, and that is a fault already
  let at = 0
  const film = seen.flatMap((s, i) => {
    const from = at
    at += s.frames
    return [...(i ? [from] : []), ...s.jumps.map((t) => from + frameNear(t, fps))]
  })
  return cutsOff(plan, film, fps).map(({ at, off }) => {
    // A cut where a Scene begins is the end of the one before it: that one's length is what is wrong.
    const i = Math.max(0, plan.filter((s) => s.from < at - 1e-3).length - 1)
    const scene = seen[Math.min(i, seen.length - 1)]?.file ?? ''
    return { kind: 'cut' as const, scene, why: `The video to follow cuts at ${at} s. ${off === null ? 'The film has no cut there' : `The film's cut is ${off} Frames off`}. Scene ${plan[i].n} lasts ${plan[i].seconds} s there${plan[i].cuts.length ? `, with cuts at ${plan[i].cuts.join(', ')} s inside it` : ''}. When the user's notes ask for another length, leave it.` }
  })
}

/** Puts what KapeCut saw where the AI reads it. only: these Scenes, null: all. */
async function layOut(project: string, seen: Seen[], faults: Fault[], only: Set<string> | null) {
  await rm(filmPath(project, 'look'), { recursive: true, force: true, maxRetries: 5 })
  const scenes = []
  for (const [i, s] of seen.entries()) {
    if (only && !only.has(s.file)) continue
    const name = `look/${i + 1}.jpg`
    if (s.picture) await putFile(filmPath(project, name), s.picture)
    scenes.push({ scene: s.file, seconds: s.total, ...(s.picture && { picture: `${FILM}/${name}` }), faults: faults.filter((f) => f.scene === s.file).map(({ kind, why }) => `${kind}: ${why}`), notes: s.notes })
  }
  await putJson(project, 'look/look.json', { version: 1, ...(await freeOf(project)), scenes })
}
/** The film's size and the area its Platforms leave free. */
async function freeOf(project: string) {
  const { platforms, size } = fieldsOf(await readJson(join(project, 'project.json')))
  const { w, h } = fieldsOf(size)
  if (typeof w !== 'number' || typeof h !== 'number') return {}
  try {
    const free = freeArea(readPlatforms(platforms ?? []) as PlatformId[], { w, h })
    return { size: { w, h }, ...(free.length && { free }) }
  } catch {
    return {}
  }
}

const instructions = async (skill: string | undefined, file: string, more: string) => `${skill ? await readFile(join(skill, file), 'utf8') : ''}\n${more}`

/** All of a change on standard input, so the AI can begin with the page itself. What the user wrote is JSON at the end: data, on no command line. */
async function askPrompt(o: Work, ask: Pick<Ask, 'text' | 'scene' | 'sceneTime' | 'picked'>) {
  await rm(filmPath(o.project, 'hand.json'), { force: true })
  const film = await o.list()
  const about = { ...(await freeOf(o.project)), ...(film ? { film } : { film: await scenesNow(o.project) }), ...(ask.scene && { 'on screen': { scene: ask.scene, second: ask.sceneTime } }), ...(ask.picked && { picked: ask.picked }) }
  return instructions(o.skill, 'change.md', `${o.skill ? `KapeCut's instructions: ${o.skill.replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, '?')}\n` : ''}The film now: ${JSON.stringify(about)}\n\nThe request: ${JSON.stringify(ask.text)}`)
}

/** All that one chapter needs to know, so the AI reads nothing of the others (#152). */
async function chapterPrompt(o: Work, { name, scenes }: Chapter, n: number, of: number) {
  const [film, words, clips, files] = [await o.list(), await wordsIn(o.project), await readFootage(o.project), await readAssets(o.project)]
  const pictures = await layPieces(o.project, clips, scenes, o.stop).catch((e) => (o.stop.throwIfAborted(), console.error('[kapecut] A chapter goes without its pictures:', e), []))
  const about = {
    chapter: n, of, name, ...(n === of && { last: true }),
    ...(await freeOf(o.project)),
    captions: (await captionsNow(o.project))?.startsWith('{') ?? false,
    look: { file: LOOK, there: existsSync(join(o.project, LOOK)) },
    music: files.flatMap((f) => (f.kind === 'sound' && !f.voice ? [{ file: f.file, seconds: f.seconds }] : [])),
    'the film lasts': film ? round2(film.reduce((end, s) => Math.max(end, s.from + s.seconds), 0)) : undefined,
    ...(pictures.length && { pictures }),
    scenes: scenes.map(({ scene, file, from, to, why }, i) => {
      const at = film?.find((s) => s.scene === scene)
      const voice = clips.find((c) => c.file === file)?.voice
      const says = voice && Object.hasOwn(words, voice) ? saidIn(words[voice], from, to) : ''
      return { n: i + 1, scene, file, from, to, ...(at && { at: round2(at.from), until: round2(at.from + at.seconds) }), why, ...(says && { says }) }
    }),
  }
  return instructions(o.skill, 'chapter.md', `${o.skill ? `KapeCut's instructions: ${o.skill.replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, '?')}\n` : ''}${JSON.stringify(about)}`)
}
const round2 = (t: number) => Math.round(t * 100) / 100

/** Has the AI write what the voice says, and nothing else yet: how long it takes to say sets how long each Scene is. */
const linesPrompt = (o: Work) => instructions(o.skill, 'voice.md', o.skill ? `KapeCut's instructions: ${o.skill.replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, '?')}` : '')

/** Makes the changes of hand edits the AI wrote down (change.md): only of values the user set or of a caption, which is KapeCut's own Part, and as one step for Undo. Says what went wrong, for the user. */
async function takeHand(project: string, edited: () => void): Promise<string> {
  const list = await readJson(filmPath(project, 'hand.json'))
  if (!Array.isArray(list)) return ''
  try {
    const has = (await readHandEdits(project)).edits.scenes
    const scenes = await scenesNow(project)
    const changes: Record<string, Record<string, Record<string, unknown>>> = {}
    for (const c of list) {
      const [scene, part, value] = [c?.scene, c?.part, c?.value].map(String)
      const byHand = Object.hasOwn(has, scene) && Object.hasOwn(has[scene], part) && Object.hasOwn(has[scene][part], value)
      const caption = part.startsWith('says-') && value === 'text' && typeof c?.to === 'string' && scenes.includes(scene)
      if (c?.to === undefined || !(byHand || caption)) continue
      ;((changes[scene] ??= {})[part] ??= {})[value] = c.to
    }
    if (Object.keys(changes).length) await saveHandEdit(project, { name: 'Change by your AI', changes }), edited()
    return ''
  } catch (e) {
    console.error('[kapecut] A change of a hand edit was not made:', e)
    return 'That could not be changed. Try it by hand, or ask in other words.'
  } finally {
    await rm(filmPath(project, 'hand.json'), { force: true })
  }
}

/** What an event of the AI's program is for the page: only the first begins a Run, and only the last ends it. */
export const inner = (e: AgentEvent) => e.kind === 'says' || e.kind === 'does' || e.kind === 'begins'
