import { clipName } from '../viewer/clip-name'
import { kapecut, type Editable } from '../bridge'
import { $, toast } from '../dom'
import { menusChanged, provide, type Command } from '../menus/commands'
import { inTurn } from '../menus/turn'
import type { EditChanges } from '../viewer/edits'
import { projectUrl, type Audio, type SceneEntry } from '../viewer/project'
import { frameAt, frameCount, tidy } from '../viewer/project-time'
import { isSoftSound, isVoiceOf, playSound, type Placed } from '../viewer/sounds'
import { fileOf, plainEntry, stripOf, type Join } from '../viewer/strips'
import { copied, edited, isVoice, keepsLocked, moved, nearestCut, placed, removed, type Clip, type Film, type Row } from './film-edits'
import type { PartEdits } from './part-edits'
import { all, alone, count, follow, has, joined, KINDS, NONE, only, pickedOf, together, toggled, upTo, type Alone, type Kind, type Lists, type Selection, type Thing, type Together } from './selection'
import { faded, freed, leftAlone, louder, loudest, pointAdded, pointAt, pointMoved, pointRemoved, slipped, split as splitSound, trimmed as trimmedSound, trimRange, voiceLike, type End } from './sound-edits'
import { split, trimmed, unjoined, type Edge, type TimeShift } from './strip-edits'

const MAC = document.documentElement.dataset.platform === 'darwin'
type Keys = { shiftKey: boolean; ctrlKey: boolean; metaKey: boolean }
/** What Split and the trims to the playhead do to what is picked of one kind: the lists it changes, the places picked then and how many things it cut, or why not. */
type Cut = { change: Partial<Film>; places: readonly number[]; n: number; seek?: number; solo?: number[] } | string
/** What the keys do with a thing that is picked alone, by its place: a join (join-ui.ts), an effect over the film (stretch-lane.ts). says: how it is read out. */
type Hands = { says(at: number): string; remove(at: number): void; nudge(at: number, frames: number, hold: string): void }
const NO_EFFECTS: never[] = []
const some = (n: number, one: string) => (n === 1 ? one : `${n} ${one}s`)
/** What an edit of these is called, for Undo: "Remove clip", "Move 2 sounds". */
const named = (verb: string, strips: number, sounds: number, parts = 0) => {
  const kinds = [[strips, 'clip'], [sounds, 'sound'], [parts, 'Part']].filter(([n]) => n) as [number, string][]
  return `${verb} ${kinds.length === 1 ? some(...kinds[0]) : `${strips + sounds + parts} things`}`
}
/** Text marked outside a text field: Copy is for that. */
const marked = () => {
  const text = getSelection()
  return !!text && !text.isCollapsed && !!text.toString().trim()
}

/**
 * The selection of the Timeline and the commands on it (#94): Cut, Copy, Paste at the playhead, Duplicate, Remove, Nudge,
 * Select all and nothing; Split and the trims at the playhead, and the picked end of a Strip (#96); Slip and Fade of a sound (#99). timeline-ui.ts and
 * marquee.ts tell it of clicks and drags and draw what is picked. While text is typed the same items and keys are the text's own (commands.ts).
 * A copy is kept here, in the page, until it reloads: nothing is written to the system's clipboard, and what lies there is never read.
 */
export function wireSelect(o: {
  fps: number
  /** project.json's lists as the page has them, the newest edit in them. */
  film(): Film
  /** The Parts, and the way to change them. */
  parts: PartEdits
  /** Takes out or doubles those of these Parts that lie over the film (ADR 0031), which belong to no Scene. False: none of them does. */
  over(what: 'remove' | 'duplicate', parts: readonly number[]): boolean
  /** Where the Strips of that very list are, or would be with these Scenes. */
  rows(scenes?: SceneEntry[]): Row[]
  /** Project time on screen. */
  time(): number
  /** Seconds a sound file is long, once it is decoded. */
  duration(file: string): number | undefined
  /** Where this sound is heard, in Project time: a clip's voice in every Strip that shows it (sounds.ts). */
  placed(sound: Audio): Placed[]
  /** The way in for an edit; film() has it at once, unless it was refused. seek: go there once the page shows it. */
  edit(name: string, change: Editable, hold?: string, seek?: number): void
  /** Shows Project time t, not playing. */
  seek(t: number): void
  /** True while an Export runs. */
  paused(): boolean
  /** Escape is for something else now: a Note being put in. */
  busy(): boolean
  /** Says why something did not happen; '' when that is over. */
  say(text: string): void
  /** Whether its Volume points are KapeCut's, which follow its volume (ADR 0043). */
  placedMusic(sound: Audio): boolean
  /** Sound `i` was put in: bring its Lane into view. */
  reveal(i: number): void
  /** These sounds, by their place, are the only ones to be heard now; none: all of them. */
  solo(places: readonly number[]): void
}) {
  let picked = NONE
  let solo = NONE // the sounds listened to alone: only in this window, never saved
  const lists = (): Lists => ({ strip: o.film().scenes, sound: o.film().audio, part: o.parts.list(), join: o.film().scenes, effect: o.film().effects ?? NO_EFFECTS })
  let seen = lists() // what `picked` and `solo` are about
  let clip: Clip | undefined
  const watchers: (() => void)[] = []
  const line = $('tl-selected')
  const hands = new Map<Alone, Hands>()
  let end: { edge: Edge; was: number } | undefined // the end of the one Strip picked that the nudge keys trim, and how long that was then

  /** Where the one Strip is that is picked, with nothing else. */
  const edgeStrip = (s: Selection) => (s.strip.length === 1 && count(s) === 1 ? o.rows()[s.strip[0]] : undefined)
  const changed = () => {
    const what = ([['strip', 'clip'], ['sound', 'sound'], ['part', 'Part']] as const).flatMap(([kind, one]) => {
      const n = picked[kind].length
      return n ? [`${n} ${one}${n === 1 ? '' : 's'}`] : []
    })
    const on = end && edgeStrip(picked)
    const one = alone(picked)
    const text = one ? hands.get(one.kind)!.says(one.at) : on ? `${end!.edge === 'start' ? 'Start' : 'End'} of ${clipName(o.film().scenes[picked.strip[0]])}, ${(on.end - on.start).toFixed(2)}s long. Comma and full stop trim it` : what.length ? `${[what.slice(0, -1).join(', '), what.at(-1)].filter(Boolean).join(' and ')} selected` : line.textContent ? 'Nothing selected' : ''
    if (line.textContent !== text) line.textContent = text
    for (const f of watchers) f()
    menusChanged()
  }
  /** `picked` in the lists as they are now. A join is gone when its Strip has none any more. */
  const followed = () => {
    const next = follow(picked, seen, lists())
    return { ...next, join: next.join.filter((at) => stripOf(o.film().scenes[at]).join) }
  }
  /** What is picked in the lists as they are now: another list may have come since the last look (selection.ts, follow). */
  const now = () => {
    const is = lists()
    if (KINDS.some((kind) => is[kind] !== seen[kind])) {
      const before = count(picked)
      picked = followed()
      solo = follow(solo, seen, is)
      seen = is
      if (count(picked) !== before) changed()
    }
    return picked
  }
  const set = (next: Selection) => {
    now()
    end = undefined
    picked = next
    if (count(next) && !alone(next)) letGo('#joins, #stretch-lane')
    changed()
  }

  // What was picked other than by the thing with the focus: that lets go of it, or Delete and the arrows would work on it.
  const letGo = (where: string) => {
    const el = document.activeElement
    if (el instanceof HTMLElement && el.closest(where)) el.blur()
  }

  const { say } = o // the next edit that goes well takes it off
  const LOCKED = 'This sound is locked. Click L beside its Lane to unlock it, then try again'
  const locked = (i: number) => !!o.film().audio[i]?.locked
  const voice = (i: number) => isVoice(o.film().audio[i])
  /** A soft sound the film shows: it goes with its clip as a voice does, but the user can move it (ADR 0039). */
  const soft = (i: number) => isSoftSound(o.film().audio[i]) && o.placed(o.film().audio[i]).length > 0
  const stays = (i: number) => voice(i) && !soft(i)
  /** Why these sounds stay where they are: they are the voices of clips. */
  const withPicture = (places: readonly number[]) => {
    const { scene } = o.film().audio[places.find(voice)!]
    return places.some(soft) ? `This sound goes with ${scene}. Drag it to move it, or take it off its clip first` : `This voice goes with its picture in ${scene}. Change that clip, and the voice comes along`
  }
  /** What of `s` an edit may change: a locked sound stays as it is, whatever else is picked with it. */
  const unlocked = (s: Selection): Selection => ({ ...s, sound: s.sound.filter((i) => !locked(i)) })
  /** After an edit of `s`: says that the locked ones in it stayed. */
  const sayStayed = (n: number) => n && say(n === 1 ? 'The locked sound stayed as it was' : `The ${n} locked sounds stayed as they were`)
  /** Makes an edit and picks the Strips, sounds and Parts of `then`. lanes: it is the mute or the lock itself. solo: where the sounds listened to alone are
   *  after it. False: it was refused, and why is said. */
  const make = (name: string, change: Partial<Film>, then: Selection, { hold, seek, keepEnd, lanes, solo: solos }: { hold?: string; seek?: number; keepEnd?: boolean; lanes?: boolean; solo?: number[] } = {}) => {
    if (change.scenes && o.paused()) return say('Change the clips once the Export is done'), false
    if (change.audio && !lanes && !keepsLocked(o.film().audio, change.audio)) return say(LOCKED), false
    o.edit(name, change, hold, seek)
    const film = o.film()
    if ((change.scenes && film.scenes !== change.scenes) || (change.audio && film.audio !== change.audio)) return false
    solo = solos ? { ...NONE, sound: solos } : follow(solo, seen, lists())
    const one = alone(followed()) // it stays picked, unless the edit picks something
    seen = lists()
    if (!keepEnd) end = undefined
    const next = together(then)
    picked = count(next) || !one ? next : only(one.kind, one.at)
    say('')
    changed()
    return true
  }

  /** Only Parts are picked, which the commands on whole things cannot take: says so. */
  const onlyParts = () => {
    const { strip, sound } = now()
    return !strip.length && !sound.length && (say('A Part belongs to its clip, so it cannot be cut, copied or removed here. What you put over the film can be removed with Delete, and doubled with Duplicate'), true)
  }
  const onlyOver = (what: 'remove' | 'duplicate') => {
    const { strip, sound, part } = now()
    return !strip.length && !sound.length && part.length > 0 && o.over(what, part)
  }
  const remove = (verb: string) => {
    if (verb === 'Remove' && onlyOver('remove')) return true
    if (onlyParts()) return false
    const s = unlocked(now())
    const stay = now().sound.length - s.sound.length
    if (!s.strip.length && !s.sound.length) return say(LOCKED), false
    if (s.strip.length && o.film().scenes.every((entry, i) => s.strip.includes(i) || stripOf(entry).off)) return say(`A film needs at least one clip${s.strip.length < o.film().scenes.length ? ' that is on' : ''}, so these were not ${verb === 'Cut' ? 'cut' : 'removed'}. Leave one of them out, then try again`), false
    const rows = o.rows()
    const cuts = [...s.strip].reverse().map((i) => ({ at: rows[i].start, by: rows[i].start - rows[i].end }))
    const alone = solo.sound.filter((i) => !s.sound.includes(i)).map((i) => i - s.sound.filter((j) => j < i).length)
    const done = make(named(verb, s.strip.length, s.sound.length), edited(o.film(), cuts, (film) => removed(film, s)), NONE, { solo: alone })
    if (done) sayStayed(stay)
    return done
  }
  /** Only the voices of clips are picked, which are copied with their Scenes: says so. */
  const onlyVoices = () => {
    const { strip, sound } = now()
    return !strip.length && sound.length > 0 && sound.every(voice) && (say('A voice is copied together with its picture. Select the clip, then try again'), true)
  }
  const copy = (s = now()) => {
    if (!s.strip.length && !s.sound.length) return
    clip = copied(o.film(), s, o.rows())
    menusChanged()
  }
  const add = (verb: string, what: Clip, at: { index: number; time: number }) => {
    const film = o.film()
    const { selected } = placed(film, what, at)
    const [before, after] = [o.rows(), what.scenes.length ? o.rows(placed(film, what, at).change.scenes) : []]
    const by = (after.at(-1)?.end ?? 0) - (before.at(-1)?.end ?? 0)
    const change = edited(film, what.scenes.length ? [{ at: at.time, by }] : [], (film) => placed(film, what, at).change)
    if (!make(named(verb, what.scenes.length, what.audio.length), change, selected, { solo: [...(now(), solo).sound] })) return // what is put in comes last
    const unknown = film.soundFollows && what.scenes.find((_, i) => after[at.index + i].total === undefined)
    if (unknown) say(`${clipName(unknown)} was not open yet, so the sound after it stayed where it is. Move the sound if it should follow`)
    letGo('#strips, #lanes, #joins, #stretch-lane')
    if (selected.sound.length) o.reveal(selected.sound[0])
  }
  const paste = async () => {
    if (!clip) return
    const what = clip
    // A page or a sound file may have gone to the trash since it was copied.
    const files = [...new Set([...what.scenes.map(fileOf), ...what.audio.map((a) => a.file)])]
    const there = await Promise.all(files.map((f) => fetch(projectUrl(f), { method: 'HEAD', cache: 'no-store' }).then((r) => r.ok, () => false)))
    const gone = files.filter((_, i) => !there[i])
    if (gone.length) return say(`Not pasted: ${gone.join(', ')} ${gone.length === 1 ? 'is' : 'are'} no longer in the Project folder`)
    // Strips have no gap to go into: they go in at the cut nearest to the playhead.
    inTurn(() => add('Paste', what, what.scenes.length ? nearestCut(o.rows(), o.time()) : { index: 0, time: frameAt(o.time(), o.fps) / o.fps }))
  }
  /** The copies come right after what is picked: Strips after the last of them, sounds where the last one ends. */
  const duplicate = () => {
    if (onlyOver('duplicate') || onlyParts() || onlyVoices()) return
    const [s, film, rows] = [now(), o.film(), o.rows()]
    const last = s.strip.at(-1)
    const ends = s.sound.filter((i) => !voice(i)).map((i) => film.audio[i].start + playSound(film.audio[i], o.duration(film.audio[i].file) ?? 1).len)
    add('Duplicate', copied(film, s, rows), last !== undefined ? { index: last + 1, time: rows[last]?.end ?? 0 } : { index: 0, time: frameCount(Math.max(...ends), o.fps) / o.fps })
  }

  /** A soft sound that is to be heard at Project time `time`, as one of the clip that is on then. On a hold no time passes, so there it stands by itself. */
  const inClip = ({ scene: _, ...a }: Audio): Audio => {
    const at = Math.min(a.start, (o.rows().at(-1)?.end ?? 0) - 1 / o.fps)
    const i = o.rows().findIndex((r) => at >= r.start - 1e-6 && at < r.end - 1e-6)
    const strip = stripOf(o.film().scenes[i] ?? '')
    if (i < 0 || strip.hold !== undefined) return { ...a, start: tidy(at) }
    return { ...a, start: tidy((strip.from ?? 0) + (at - o.rows()[i].start) * (strip.speed ?? 1)), scene: strip.file }
  }
  /** The sounds of the film with each soft one at its Project time, where the film shows it. n: at which of its places the one at `lead` is meant. */
  const inTime = (lead = -1, n = 0) => o.film().audio.map((a, i) => (soft(i) ? { ...a, start: o.placed(a)[i === lead ? n : 0]?.start ?? a.start } : a))
  /** Moves the sounds of `s` together, so that the one at `lead` starts at `to`. False when nothing moved. */
  const moveSounds = (places: readonly number[], lead: number, to: number, hold?: string, name?: string, n = 0) => {
    if (locked(lead)) return say(LOCKED), false
    if (stays(lead)) return say(withPicture([lead])), false
    const free = places.filter((i) => !locked(i) && !stays(i))
    const audio = moved({ ...o.film(), audio: inTime(lead, n) }, free, lead, to)?.map((a, i) => (!soft(i) ? a : free.includes(i) ? inClip(a) : o.film().audio[i]))
    const done = !!audio && make(name ?? named('Move', 0, free.length), { audio }, now(), { hold })
    if (done) sayStayed(places.filter(locked).length)
    return done
  }
  let hold = '' // the key press going on
  const nudge = (frames: number): Command => ({
    enabled: () => now().sound.length + now().part.length > 0 || !!edge() || !!alone(now()),
    refused: () => now().strip.length && say('Clips follow each other with no gap, so only sounds are nudged, and Parts inside a clip. Press Shift+[ or Shift+] first to trim the start or the end of a clip; Alt with an arrow key moves one'),
    run: (_row, e) => {
      if (!e?.repeat) hold = crypto.randomUUID()
      const one = alone(now())
      if (one) return hands.get(one.kind)!.nudge(one.at, frames, e ? hold : crypto.randomUUID())
      const on = edge()
      if (on) return void trim(on.at, on.edge, frames, { hold: e && hold, keepEnd: true })
      const audio = inTime()
      const { sound, part } = now()
      const free = unlocked(now()).sound.filter((i) => !stays(i))
      if (!free.length && !part.length) return say(sound.some(stays) ? withPicture(sound) : LOCKED)
      // Both kinds go as one step: the same name and the same press. A menu's pick is a press of its own.
      const [name, press] = [named('Move', 0, free.length, part.length), e ? hold : crypto.randomUUID()]
      if (part.length) o.parts.nudge(part, frames, name, press)
      if (!free.length) return sayStayed(sound.filter(locked).length)
      const lead = free.reduce((a, b) => (audio[b].start < audio[a].start ? b : a))
      // The Frame before or after it: a start between two Frames goes to the nearest one that way.
      const { start } = audio[lead]
      moveSounds(sound, lead, ((frames < 0 ? frameCount(start, o.fps) : frameAt(start, o.fps)) + frames) / o.fps, press, name)
    },
  })

  // Slip and fade (#99) of the sounds picked, and what Split and the trims do to them. What each does to one sound is sound-edits.ts.
  const frameTime = () => frameAt(o.time(), o.fps) / o.fps
  /** A clip's voice as `change` makes it, where it is heard at the playhead or else first. Only how loud it is can change: when and which seconds is its picture's. */
  const voiceAs = (a: Audio, duration: number, change: (a: Audio, duration: number) => Audio[] | undefined) => {
    const pieces = o.placed(a)
    const time = frameTime()
    const long = (p: Placed) => duration / (p.pace ?? 1)
    const { entry: _, pace = 1, ...piece }: Placed = pieces.find((p) => p.start - 1e-6 <= time && time <= p.start + playSound(p, long(p)).len + 1e-6) ?? pieces[0] ?? { ...a, entry: 0 }
    const next = change(piece, duration / pace)
    const louder = next?.length === 1 && voiceLike(a, piece, next[0])
    if (!louder) return
    // The points of one at another speed are at the moments of its copy.
    return [pace !== 1 && louder.points ? { ...louder, points: louder.points.map((p) => ({ ...p, time: Math.round(p.time * pace * 1e6) / 1e6 })) } : louder]
  }
  /** The sound of a clip as a sound of its own, where it is heard now: it can go anywhere, and stays when the clip is cut or taken out (ADR 0031). */
  const freeSound = () => {
    const [s, film] = [now(), o.film()]
    const picked = film.audio.flatMap((a, i) => (isVoice(a) && (s.sound.includes(i) || (!isSoftSound(a) && s.strip.some((n) => isVoiceOf(a, fileOf(film.scenes[n]))))) ? [i] : []))
    if (!picked.length) return say('Click a clip that has a sound, or its sound, then try again')
    if (picked.some(locked)) return say(LOCKED)
    if (picked.some((i) => o.placed(film.audio[i]).some((p) => p.pace))) return say('This clip plays at another speed. Set it to 1x first, take the sound off, then change the speed again')
    const { audio, made } = freed(film.audio, picked, o.placed)
    if (!made.length) return say('This sound is not heard now: its clip is off, holds still or plays at another speed. Turn it on or set it to 1x, then try again')
    if (make('Take sound off its clip', { audio }, { ...NONE, sound: made })) say('The sound stands by itself now. Move it, cut it or remove it')
  }
  /** The sounds picked, each as what `change` gives: undefined when it cannot. undefined: none of them could, which is left to the caller to say. */
  const soundsAs = (film: Film, change: (a: Audio, duration: number) => Audio[] | undefined) => {
    const s = now()
    const [audio, sound]: [Audio[], number[]] = [[], []]
    const alone: number[] = []
    let n = 0
    for (const [i, a] of film.audio.entries()) {
      const duration = s.sound.includes(i) && !a.locked ? o.duration(a.file) : undefined
      const next = duration === undefined ? undefined : isVoice(a) ? voiceAs(a, duration, change) : change(a, duration)
      if (next) n++
      for (const b of next ?? [a]) {
        if (s.sound.includes(i)) sound.push(audio.length)
        if (has(solo, 'sound', i)) alone.push(audio.length)
        audio.push(b)
      }
    }
    return n ? { change: { audio }, places: sound, n, solo: alone } : undefined
  }
  const editSounds = (verb: string, change: (a: Audio, duration: number) => Audio[] | undefined, hold?: string) => {
    const cut = soundsAs(o.film(), change)
    const stay = now().sound.filter(locked).length
    if (cut && make(named(verb, 0, cut.n), cut.change, { ...now(), sound: cut.places, anchor: undefined }, { hold, solo: cut.solo })) sayStayed(stay)
    return !!cut
  }
  /** A command on the sounds picked. why: said when none of them can do it, unless that is because they are locked. times: it
   *  changes when or which part of them is heard, so the voices of clips stay out of it. */
  const onSounds = (run: (e?: KeyboardEvent) => boolean, why: string, times = false): Command => ({
    enabled: () => now().sound.length > 0,
    refused: () => say('Click a sound on the Timeline first, then try again'),
    run: (_row, e) => void (now().sound.every(locked) ? say(LOCKED) : times && now().sound.every(voice) ? say(withPicture(now().sound)) : run(e) || say(why)),
  })
  const fadeSounds = (end: End) => () =>
    editSounds('Fade', (a, d) => {
      const [time, film] = [frameTime(), o.rows().at(-1)?.end ?? 0]
      // A fade out after the film ends is not heard: the sound then ends with the film.
      const b = end === 'end' && a.start + playSound(a, d).len > film + 1e-6 && a.start < film ? trimmedSound(a, d, 'end', film, 1 / o.fps) : a
      const stop = b.start + playSound(b, d).len
      return time < b.start - 1e-6 || time > stop + 1e-6 ? undefined : [faded(b, d, end, end === 'start' ? time - b.start : stop - time)]
    })
  const slipSounds = (frames: number) => (e?: KeyboardEvent) => {
    if (!e?.repeat) hold = crypto.randomUUID()
    return editSounds('Slip', (a, d) => {
      const next = slipped(a, d, frames / o.fps)
      return (next.from ?? 0) === (a.from ?? 0) ? undefined : [next]
    }, e && hold)
  }
  const [offSound, noMore] = ['Put the playhead on the sound you picked, then try again', 'This sound has no more on that side. Trim it first, then slip it']

  // The volume by key and menu (#100). With the playhead on a volume point it is that point's, as after putting one there.
  const LEVEL = 0.05
  const percent = (a: Audio, placed: boolean, n?: number) => `${Math.round(100 * (n === undefined ? loudest(a, placed) : a.points![n].volume))}%`
  const pointHere = (a: Audio, d: number) => pointAt(a, d, frameTime(), 0.5 / o.fps + 1e-6)
  const turn = (by: number) => (e?: KeyboardEvent) => {
    if (!e?.repeat) hold = crypto.randomUUID()
    let text = ''
    const before = o.film().audio
    const done = editSounds('Change volume of', (a, d) => {
      const placed = o.placedMusic(a)
      const n = placed ? undefined : pointHere(a, d)
      const next = n === undefined ? louder(a, by, placed) : pointMoved(a, d, n, a.start + a.points![n].time - (a.from ?? 0), a.points![n].volume + by)
      text ||= n === undefined ? `Volume ${percent(next, placed)}` : `Volume at this point ${percent(next, placed, n)}`
      return JSON.stringify(next) === JSON.stringify(a) ? undefined : [next]
    }, e && hold)
    if (o.film().audio !== before && !now().sound.some(locked)) say(text)
    return done
  }
  const addPoint = () => editSounds('Add volume point to', (a, d) => {
    const next = pointAdded(a, d, frameTime())
    return next && [next]
  })
  const removePoint = () => {
    let text: string | undefined
    const { audio } = o.film()
    const done = editSounds('Remove volume point of', (a, d) => {
      const n = pointHere(a, d)
      if (n === undefined) return
      text ??= leftAlone(a)
      return [pointRemoved(a, n)]
    })
    if (text && o.film().audio !== audio) say(text)
    return done
  }

  // Mute, solo and lock of a sound's Lane (#100). Mute and lock are the sound's own, in project.json; a locked one can be muted.
  const flag = (places: readonly number[], key: 'muted' | 'locked', on: boolean) => {
    const audio = o.film().audio.map((a, i): Audio => {
      if (!places.includes(i) || !!a[key] === on) return a
      const { [key]: _, ...rest } = a
      return on ? { ...rest, [key]: true } : rest
    })
    const verb = key === 'muted' ? (on ? 'Mute' : 'Unmute') : on ? 'Lock' : 'Unlock'
    return make(named(verb, 0, places.length), { audio }, now(), { lanes: true })
  }
  const listen = (places: readonly number[], on: boolean) => {
    now()
    const rest = solo.sound.filter((i) => !places.includes(i))
    solo = { ...NONE, sound: on ? [...rest, ...places].sort((a, b) => a - b) : rest }
    o.solo(solo.sound)
    if (on) say('Solo is for listening only. The Export stays the same')
    else say('')
    changed()
  }
  /** A switch over the sounds picked: on when all of them have it. */
  const onLanes = (is: (i: number) => boolean, set: (places: readonly number[], on: boolean) => unknown): Command => {
    const checked = () => now().sound.length > 0 && now().sound.every(is)
    return { enabled: () => now().sound.length > 0, checked, run: () => set(now().sound, !checked()) }
  }

  /** The end that is picked, and the Strip it is of; gone once anything else is picked. */
  const edge = () => {
    const s = now()
    return end && edgeStrip(s) ? { ...end, at: s.strip[0] } : undefined
  }
  const under = () => {
    const f = frameAt(o.time(), o.fps)
    return o.rows().findIndex((r) => frameAt(r.start, o.fps) <= f && f < frameAt(r.end, o.fps))
  }
  const cannotOpen = (i: number) => `${clipName(o.film().scenes[i])} has not opened, so it cannot be trimmed or split yet`
  /** Strip i with one end `by` Frames later (under 0: earlier), as far as it goes, and what follows the Scenes. A text: why nothing would change. */
  const trimOf = (i: number, edge: Edge, by: number, film = o.film()): Cut => {
    const row = o.rows()[i]
    if (row.total === undefined) return cannotOpen(i)
    if (row.end <= row.start) return `${clipName(film.scenes[i])} is turned off or empty, so there is nothing to trim`
    const next = trimmed(film.scenes[i], row.total, o.fps, edge, by)
    const same = JSON.stringify(plainEntry(next)) === JSON.stringify(plainEntry(film.scenes[i]))
    if (same) return (by < 0) === (edge === 'start') ? `This is where ${clipName(film.scenes[i])} ${edge === 'start' ? 'starts' : 'ends'}: nothing is trimmed off there` : 'A clip keeps at least one Frame. To take it out, remove it'
    return entryAt(i, next, edge, film)
  }
  /** Strip i as `next`, whose `edge` moved: what it adds or takes is at that end. */
  const entryAt = (i: number, next: SceneEntry, edge: Edge, film = o.film()): Exclude<Cut, string> => {
    const scenes = film.scenes.map((s, j) => (j === i ? plainEntry(next) : s))
    const [was, is] = [o.rows()[i], o.rows(scenes)[i]]
    const by = is.end - is.start - (was.end - was.start)
    const at = edge === 'start' ? was.start : Math.min(was.end, is.end)
    return { change: edited(film, [{ at, by }], () => ({ scenes })), places: now().strip, n: 1, seek: edge === 'start' ? is.start : is.end - 1 / o.fps }
  }
  const trim = (i: number, edge: Edge, by: number, more: { hold?: string; keepEnd?: boolean }) => {
    const cut = trimOf(i, edge, by)
    if (typeof cut === 'string') return say(cut), false
    return make('Trim clip', cut.change, now(), { ...more, seek: cut.seek })
  }

  /**
   * What the commands at the playhead do, a function for each kind of thing: `places` are those picked, none when nothing is;
   * with nothing picked they are the Strip's. The sounds are cut first, so `film` has them cut as the Scenes take them along.
   */
  const cuts: Record<'strip' | 'sound', (film: Film, places: readonly number[], what: 'split' | Edge) => Cut> = {
    sound(film, places, what) {
      if (places.every(locked)) return LOCKED
      const time = frameTime()
      if (what === 'split') return soundsAs(film, (a, d) => splitSound(a, d, time)) ?? offSound
      const cut = soundsAs(film, (a, d) => {
        const [least, most] = trimRange(a, d, what, 1 / o.fps)
        const now = a.start + (what === 'start' ? 0 : playSound(a, d).len)
        return time < least - 1e-6 || time > most + 1e-6 || Math.abs(time - now) < 1e-6 ? undefined : [trimmedSound(a, d, what, time, 1 / o.fps)]
      })
      return cut ?? `That sound cannot ${what} at the playhead. Move the playhead, then try again`
    },
    strip(film, places, what) {
      const i = under()
      if (i < 0 || (places.length && !places.includes(i))) return 'The playhead is not on the clip you selected. Move it there, or select nothing, then try again'
      const { start, end, total } = o.rows()[i]
      if (total === undefined) return cannotOpen(i)
      const into = frameAt(o.time(), o.fps) - frameAt(start, o.fps)
      if (!into) return what === 'start' ? `${clipName(film.scenes[i])} already starts at the playhead` : 'The playhead is on the first Frame of this clip. Move it later, then try again'
      if (what === 'start') return trimOf(i, 'start', into, film)
      if (what === 'end') return { ...(trimOf(i, 'end', into - frameCount(end - start, o.fps), film) as Exclude<Cut, string>), seek: undefined }
      const halves = split(film.scenes[i], total, o.fps, into)!
      const later = places.map((n) => (n >= i ? n + 1 : n)) // of the two the second is picked: the one at the playhead
      return { change: { scenes: film.scenes.flatMap((s, j) => (j === i ? halves.map(plainEntry) : [s])) }, places: later, n: 1 }
    },
  }
  const atPlayhead = (what: 'split' | Edge): Command => ({
    run: () => {
      const all = now()
      // A clip's voice is cut with its picture, so for this it is as if the Scene under the playhead was meant.
      const s = { ...all, sound: all.sound.filter((i) => !voice(i)) }
      if (s.part.length && !s.strip.length && !all.sound.length) {
        if (what === 'split') return say('A Part is cut together with its clip. Select the clip, or nothing, then try again')
        if (!o.parts.trim(s.part, what, frameTime())) say(`That Part cannot ${what} at the playhead. Move the playhead, then try again`)
        else say('')
        return
      }
      const kinds: (keyof typeof cuts)[] = s.sound.length ? (s.strip.length ? ['sound', 'strip'] : ['sound']) : ['strip']
      const [then, n] = [{ ...NONE, strip: s.strip, sound: all.sound, part: s.part }, { strip: 0, sound: 0 }]
      let [change, seek, why]: [Partial<Film>, number | undefined, string] = [{}, undefined, '']
      let alone: number[] | undefined
      for (const kind of kinds) {
        const cut = cuts[kind]({ ...o.film(), ...change }, s[kind], what)
        if (typeof cut === 'string') {
          why = cut
          continue
        }
        change = { ...change, ...cut.change }
        then[kind] = [...cut.places]
        n[kind] = cut.n
        seek ??= cut.seek
        alone ??= cut.solo
      }
      if (!n.strip && !n.sound) return say(why)
      const stay = s.sound.filter(locked).length
      if (make(named(what === 'split' ? 'Split' : 'Trim', n.strip, n.sound), change, then, { seek, solo: alone })) sayStayed(stay)
    },
  })
  const pickEdge = (which: Edge): Command => ({
    checked: () => edge()?.edge === which,
    run: () => {
      const s = now()
      const i = edgeStrip(s) ? s.strip[0] : under()
      const row = o.rows()[i]
      if (!row) return
      if (edge()?.edge === which) return (end = undefined), changed()
      if (row.end <= row.start) return say(`${clipName(o.film().scenes[i])} is turned off, so it has no ${which} in the film`)
      set(only('strip', i))
      end = { edge: which, was: row.end - row.start }
      o.seek(which === 'start' ? row.start : row.end - 1 / o.fps)
      say('')
      changed()
    },
  })

  const any = () => count(together(now())) > 0
  const remover = () => {
    const one = alone(now())
    if (one) hands.get(one.kind)!.remove(one.at)
    else remove('Remove')
  }
  provide({
    copy: { run: () => (marked() ? kapecut.menu.edit('copy') : onlyParts() || onlyVoices() || (copy(), toast('Copied'))), enabled: () => marked() || any() },
    cut: { run: () => onlyParts() || onlyVoices() || (copy(unlocked(now())), remove('Cut')), enabled: () => !marked() && any() },
    paste: { run: () => paste().catch((e) => say(String(e))), enabled: () => !!clip },
    duplicate: { run: duplicate, enabled: any },
    remove: { run: remover, enabled: () => count(now()) > 0, takesKey: (e) => !e.shiftKey && (e.target === document.body || $('timeline').contains(e.target as Node) || e.target === $('part-stage') || e.target === $('stage-well')) },
    'select-all': { run: () => set(all(lists())) },
    'select-none': { run: () => set(NONE), enabled: () => count(now()) > 0, takesKey: () => count(now()) > 0 && !o.busy() && !$('main').dataset.replay && !document.querySelector(':popover-open') },
    'slip-back': { ...onSounds(slipSounds(-1), noMore, true), takesKey: () => !o.busy() }, // [ and ] are a Note's while one is put in
    'slip-on': { ...onSounds(slipSounds(1), noMore, true), takesKey: () => !o.busy() },
    'fade-in': onSounds(fadeSounds('start'), offSound, true),
    'fade-out': onSounds(fadeSounds('end'), offSound, true),
    louder: onSounds(turn(LEVEL), 'This sound is at its loudest'),
    quieter: onSounds(turn(-LEVEL), 'This sound is at its quietest'),
    'add-point': onSounds(addPoint, 'Put the playhead on the sound you picked, where it has no volume point yet, then try again'),
    'remove-point': onSounds(removePoint, 'Put the playhead on a volume point of the sound you picked, then try again'),
    'mute-sound': onLanes((i) => !!o.film().audio[i].muted, (places, on) => flag(places, 'muted', on)),
    'solo-sound': onLanes((i) => has(solo, 'sound', i), listen),
    'lock-sound': onLanes(locked, (places, on) => flag(places, 'locked', on)),
    'nudge-back': nudge(-1),
    'nudge-on': nudge(1),
    'nudge-back-10': nudge(-10),
    'nudge-on-10': nudge(10),
    'free-sound': { run: () => void freeSound(), enabled: () => now().sound.some(voice) || now().strip.length > 0 },
    split: atPlayhead('split'),
    'trim-start': atPlayhead('start'),
    'trim-end': atPlayhead('end'),
    'pick-start': pickEdge('start'),
    'pick-end': pickEdge('end'),
    'part-point': { run: () => o.parts.togglePointAt(now().part[0]), enabled: () => now().part.length === 1, refused: () => say('Click one Part on the Timeline or the Stage first, then try again') },
    'part-back': {
      run: () => {
        const parts = o.parts.edited(now().part)
        o.parts.putBack(parts, `Put ${some(parts.length, 'Part')} back`)
      },
      enabled: () => o.parts.edited(now().part).length > 0,
    },
  })
  // Copy is greyed or not by what text is marked; heard only when that changes.
  let was = false
  document.addEventListener('selectionchange', () => was !== marked() && ((was = !was), menusChanged()))

  return {
    /** The places picked, by kind. */
    now,
    /** What is picked, one answer for a panel, a menu or a key; `watch` tells when it is another. */
    what: () => pickedOf(now(), o.parts.list()),
    has: (kind: Kind, at: number) => has(now(), kind, at),
    /** Whether the list still has `file` (of a Part, its name) at that place: what is drawn may be behind it. */
    is(kind: Together, at: number, file: string | undefined) {
      if (kind === 'part') return file !== undefined && o.parts.list()[at] === file
      const entry = kind === 'strip' ? o.film().scenes[at] : o.film().audio[at]
      return entry !== undefined && fileOf(entry) === file
    },
    /** Whether a press with these keys adds to what is picked. */
    adds: (e: Keys) => e.shiftKey || (MAC ? e.metaKey : e.ctrlKey),
    /** A click on a thing, or Enter: it alone, with Mod it too (or no longer), with Shift all up to it. */
    click(kind: Kind, at: number, e: Keys) {
      getSelection()?.removeAllRanges() // Copy is for this now
      set((MAC ? e.metaKey : e.ctrlKey) ? toggled(now(), kind, at) : e.shiftKey ? upTo(now(), kind, at) : only(kind, at))
    },
    /** A drag around things: these, and what `kept` had. */
    around: (things: Thing[], kept: Selection) => set(joined(kept, things)),
    set,
    clear: () => count(now()) && set(NONE),
    busy: o.busy,
    addSound: (file: string, start: number) => make('Add sound', { audio: [...o.film().audio, { file, start, volume: 1 }] }, now(), { keepEnd: true }),
    /** Sound i goes, whatever is picked; that stays picked. */
    removeSound(i: number) {
      const rest = (places: readonly number[]) => places.filter((n) => n !== i).map((n) => (n > i ? n - 1 : n))
      const s = now()
      return make('Remove sound', { audio: o.film().audio.filter((_, n) => n !== i) }, { ...s, sound: rest(s.sound), anchor: undefined }, { keepEnd: true, solo: rest(solo.sound) })
    },
    moveSounds,
    /** Moves sounds and Parts together, as one step: the sound at `lead` to `to`, the Parts by `changes`, which are of `parts` of them. */
    moveBoth(sounds: readonly number[], lead: number, to: number, parts: number, changes: EditChanges) {
      const [name, press] = [named('Move', 0, unlocked({ ...NONE, sound: sounds }).sound.length, parts), crypto.randomUUID()]
      o.parts.save(name, changes, press)
      return moveSounds(sounds, lead, to, press, name)
    },
    /** The sounds listened to alone, by their place. */
    solo: () => (now(), solo.sound),
    /** A row's own switch, whatever is picked: of its one sound, or of all the voices that share it. On, unless all of them have it. */
    lane(places: readonly number[], key: 'muted' | 'locked' | 'solo') {
      now()
      if (key === 'solo') listen(places, !places.every((i) => has(solo, 'sound', i)))
      else flag(places, key, !places.every((i) => o.film().audio[i][key]))
    },
    /** The end of a Strip the nudge keys trim, once one is picked, and how long the Strip was then. */
    edge,
    /** Strip i as `next`, whose `edge` was dragged. False: refused, and why is said. */
    trimTo: (i: number, next: SceneEntry, edge: Edge) => make('Trim clip', entryAt(i, next, edge).change, now()),
    say,
    /** What the keys do with a kind that is picked alone. */
    also: (kind: Alone, does: Hands) => void hands.set(kind, does),
    /** The film is laid out anew: what is picked may read otherwise now, a join by its length. */
    laidOut() {
      const one = alone(now())
      if (one && hands.get(one.kind)!.says(one.at) !== line.textContent) changed()
    },
    /** How Strip i comes in from the one before it: `join`, or a hard cut. False: refused, and why is said. */
    joinTo(i: number, join: Join | undefined, name: string, hold?: string) {
      const { scenes } = o.film()
      const next = join ? { ...stripOf(scenes[i]), join } : unjoined(scenes[i])
      return make(name, { scenes: scenes.map((s, j) => (j === i ? plainEntry(next) : s)) }, now(), { hold })
    },
    film: o.film,
    rows: o.rows,
    time: o.time,
    /** The Strip the playhead is on; -1 when the film has no Frames. */
    under,
    /** An edit whose `shifts`, the last in the film first, sounds and markers follow when they do. `then` is picked after it. False: refused, and why is said. */
    change: (name: string, change: Partial<Film> | ((film: Film) => Partial<Film>), shifts: TimeShift[], then: Selection, seek?: number, more: { hold?: string; keepEnd?: boolean } = {}) => make(name, edited(o.film(), shifts, typeof change === 'function' ? change : () => change), then, { ...more, seek }),
    /** Sound i as it is now, if it is still that file. */
    sound: (i: number, file: string) => (o.film().audio[i]?.file === file ? o.film().audio[i] : undefined),
    /** Sound `i`, which a drag began on as `was`, becomes `next`. False: refused, and why is said. */
    changeSound(i: number, was: Audio, next: Audio, name: string, hold?: string) {
      const { audio } = o.film()
      const said = (a: Audio | undefined) => JSON.stringify(a && Object.entries(a).filter(([, v]) => v !== undefined).sort(([a], [b]) => (a < b ? -1 : 1)))
      if (said(audio[i]) !== said(was)) return say('That sound changed while you dragged it, so your drag was not saved. Look at it, then try again'), false
      return make(name, { audio: audio.map((a, n) => (n === i ? next : a)) }, now(), { hold })
    },
    /** Puts a Scene that is not in the film back in, whole, at the cut nearest to the playhead. */
    putIn: (file: string) => add('Put back', { scenes: [file], audio: [] }, nearestCut(o.rows(), o.time())),
    /** Calls f whenever what is picked changed. */
    watch: (f: () => void) => void watchers.push(f),
  }
}
export type Select = ReturnType<typeof wireSelect>
