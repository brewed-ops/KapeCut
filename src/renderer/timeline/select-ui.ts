import { kapecut, type Editable } from '../bridge'
import { $, toast } from '../dom'
import { menusChanged, provide, type Command } from '../menus/commands'
import { projectUrl, type Audio } from '../viewer/project'
import { frameAt, frameCount } from '../viewer/project-time'
import { playSound } from '../viewer/sounds'
import { fileOf } from '../viewer/strips'
import { copied, moved, nearestCut, placed, removed, type Clip, type Film, type Row } from './film-edits'
import type { PartEdits } from './part-edits'
import { all, count, follow, has, joined, KINDS, NONE, only, toggled, upTo, type Kind, type Lists, type Selection, type Thing } from './selection'
import { faded, slipped, split, trimmed, trimRange, type End } from './sound-edits'

const MAC = document.documentElement.dataset.platform === 'darwin'
type Keys = { shiftKey: boolean; ctrlKey: boolean; metaKey: boolean }
const some = (n: number, one: string) => (n === 1 ? one : `${n} ${one}s`)
/** What an edit of these is called, for Undo: "Remove Scene", "Move 2 sounds". */
const named = (verb: string, strips: number, sounds: number, parts = 0) => {
  const kinds = [[strips, 'Scene'], [sounds, 'sound'], [parts, 'Part']].filter(([n]) => n) as [number, string][]
  return `${verb} ${kinds.length === 1 ? some(...kinds[0]) : `${strips + sounds + parts} things`}`
}
/** Text marked outside a text field: Copy is for that. */
const marked = () => {
  const text = getSelection()
  return !!text && !text.isCollapsed && !!text.toString().trim()
}

/**
 * The selection of the Timeline and the commands on it (#94): Cut, Copy, Paste at the playhead, Duplicate, Remove, Nudge,
 * Select all and nothing. timeline-ui.ts and marquee.ts tell it of clicks and drags and draw what is picked. While text is
 * typed the same items and keys are the text's own (commands.ts).
 * A copy is kept here, in the page, until it reloads: nothing is written to the system's clipboard, and what lies there is never read.
 */
export function wireSelect(o: {
  fps: number
  /** project.json's lists as the page has them, the newest edit in them. */
  film(): Film
  /** The Parts, and the way to change them. */
  parts: PartEdits
  /** Where the Strips of that very list are. */
  rows(): Row[]
  /** Project time on screen. */
  time(): number
  /** Seconds a sound file is long, once it is decoded. */
  duration(file: string): number | undefined
  /** The way in for an edit; film() has it at once, unless it was refused. */
  edit(name: string, change: Editable, hold?: string): void
  /** True while an Export runs. */
  paused(): boolean
  /** Escape is for something else now: a Note being put in. */
  busy(): boolean
  /** Says why something did not happen, until the next message. */
  say(text: string): void
  /** Sound `i` was put in: bring its Lane into view. */
  reveal(i: number): void
}) {
  let picked = NONE
  const lists = (): Lists => ({ strip: o.film().scenes, sound: o.film().audio, part: o.parts.list() })
  let seen = lists() // what `picked` is about
  let clip: Clip | undefined
  const watchers: (() => void)[] = []
  const line = $('tl-selected')

  const changed = () => {
    const what = ([['strip', 'Scene'], ['sound', 'sound'], ['part', 'Part']] as const).flatMap(([kind, one]) => {
      const n = picked[kind].length
      return n ? [`${n} ${one}${n === 1 ? '' : 's'}`] : []
    })
    const text = what.length ? `${[what.slice(0, -1).join(', '), what.at(-1)].filter(Boolean).join(' and ')} selected` : line.textContent ? 'Nothing selected' : ''
    if (line.textContent !== text) line.textContent = text
    for (const f of watchers) f()
    menusChanged()
  }
  /** What is picked in the lists as they are now: another list may have come since the last look (selection.ts, follow). */
  const now = () => {
    const is = lists()
    if (KINDS.some((kind) => is[kind] !== seen[kind])) {
      const before = count(picked)
      picked = follow(picked, seen, is)
      seen = is
      if (count(picked) !== before) changed()
    }
    return picked
  }
  const set = (next: Selection) => {
    now()
    picked = next
    changed()
  }

  // What was picked other than by the thing with the focus: that lets go of it, or Delete and the arrows would work on it.
  const letGo = () => {
    const el = document.activeElement
    if (el instanceof HTMLElement && el.closest('#strips, #lanes')) el.blur()
  }

  let said = false // the message showing is one of these: the next edit that goes well clears it
  const say = (text: string) => ((said = !!text), o.say(text))
  /** Makes an edit and picks `then`. False: it was refused, and why is said. */
  const make = (name: string, change: Partial<Film>, then: Selection, hold?: string) => {
    if (change.scenes && o.paused()) return say('Change the Scenes once the Export is done'), false
    o.edit(name, change, hold)
    const film = o.film()
    if ((change.scenes && film.scenes !== change.scenes) || (change.audio && film.audio !== change.audio)) return false
    seen = lists()
    picked = then
    if (said) say('')
    changed()
    return true
  }

  /** Only Parts are picked, which the commands on whole things cannot take: says so. */
  const onlyParts = () => {
    const { strip, sound } = now()
    return !strip.length && !sound.length && (say('A Part belongs to its Scene, so it cannot be cut, copied or removed here. Ask your Agent for that'), true)
  }
  const remove = (verb: string) => {
    if (onlyParts()) return false
    const s = now()
    if (s.strip.length === o.film().scenes.length) return say(`A film needs at least one Scene, so these were not ${verb === 'Cut' ? 'cut' : 'removed'}. Leave one of them out, then try again`), false
    return make(named(verb, s.strip.length, s.sound.length), removed(o.film(), s), NONE)
  }
  const copy = () => {
    clip = copied(o.film(), now(), o.rows())
    menusChanged()
  }
  const add = (verb: string, what: Clip, at: { index: number; time: number }) => {
    const { change, selected } = placed(o.film(), what, at)
    if (!make(named(verb, what.scenes.length, what.audio.length), change, selected)) return
    letGo()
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
    add('Paste', what, what.scenes.length ? nearestCut(o.rows(), o.time()) : { index: 0, time: frameAt(o.time(), o.fps) / o.fps })
  }
  /** The copies come right after what is picked: Strips after the last of them, sounds where the last one ends. */
  const duplicate = () => {
    if (onlyParts()) return
    const [s, film, rows] = [now(), o.film(), o.rows()]
    const last = s.strip.at(-1)
    const ends = s.sound.map((i) => film.audio[i].start + playSound(film.audio[i], o.duration(film.audio[i].file) ?? 1).len)
    add('Duplicate', copied(film, s, rows), last !== undefined ? { index: last + 1, time: rows[last]?.end ?? 0 } : { index: 0, time: frameCount(Math.max(...ends), o.fps) / o.fps })
  }

  /** Moves the sounds of `s` together, so that the one at `lead` starts at `to`. False when nothing moved. */
  const moveSounds = (places: readonly number[], lead: number, to: number, hold?: string, name = named('Move', 0, places.length)) => {
    const audio = moved(o.film(), places, lead, to)
    return !!audio && make(name, { audio }, now(), hold)
  }
  let hold = '' // the key press going on
  const nudge = (frames: number): Command => ({
    enabled: () => now().sound.length + now().part.length > 0,
    refused: () => now().strip.length && say('Scenes follow each other with no gap, so only sounds are nudged, and Parts inside a Scene. Alt with an arrow key moves a Scene'),
    run: (_row, e) => {
      if (!e?.repeat) hold = crypto.randomUUID()
      const { audio } = o.film()
      const { sound, part } = now()
      // Both kinds go as one step: the same name and the same press. A menu's pick is a press of its own.
      const [name, press] = [named('Move', 0, sound.length, part.length), e ? hold : crypto.randomUUID()]
      if (part.length) o.parts.nudge(part, frames, name, press)
      if (!sound.length) return
      const lead = sound.reduce((a, b) => (audio[b].start < audio[a].start ? b : a))
      // The Frame before or after it: a start between two Frames goes to the nearest one that way.
      const { start } = audio[lead]
      moveSounds(sound, lead, ((frames < 0 ? frameCount(start, o.fps) : frameAt(start, o.fps)) + frames) / o.fps, press, name)
    },
  })

  // Trim, split, slip and fade (#99) of the sounds picked. What each does to one sound is sound-edits.ts.
  const frameTime = () => frameAt(o.time(), o.fps) / o.fps
  /** `change` gives what a sound becomes, undefined when it cannot. False: none of them could, which is left to the caller to say. */
  const editSounds = (verb: string, change: (a: Audio, duration: number) => Audio[] | undefined, hold?: string) => {
    const s = now()
    const [audio, sound]: [Audio[], number[]] = [[], []]
    let n = 0
    for (const [i, a] of o.film().audio.entries()) {
      const duration = s.sound.includes(i) ? o.duration(a.file) : undefined
      const next = duration === undefined ? undefined : change(a, duration)
      if (next) n++
      for (const b of next ?? [a]) {
        if (s.sound.includes(i)) sound.push(audio.length)
        audio.push(b)
      }
    }
    if (n) make(named(verb, 0, n), { audio }, { strip: s.strip, sound, part: s.part }, hold)
    return n > 0
  }
  /** A command on the sounds picked. why: said when none of them can do it. */
  const onSounds = (run: (e?: KeyboardEvent) => boolean, why: string): Command => ({
    enabled: () => now().sound.length > 0,
    refused: () => say('Click a sound on the Timeline first, then try again'),
    run: (_row, e) => void (run(e) || say(why)),
  })
  const splitSounds = () => editSounds('Split', (a, d) => split(a, d, frameTime()))
  const trimSounds = (end: End) => () =>
    editSounds('Trim', (a, d) => {
      const [time, [least, most]] = [frameTime(), trimRange(a, d, end, 1 / o.fps)]
      const now = a.start + (end === 'start' ? 0 : playSound(a, d).len)
      return time < least - 1e-6 || time > most + 1e-6 || Math.abs(time - now) < 1e-6 ? undefined : [trimmed(a, d, end, time, 1 / o.fps)]
    })
  const fadeSounds = (end: End) => () =>
    editSounds('Fade', (a, d) => {
      const [time, film] = [frameTime(), o.rows().at(-1)?.end ?? 0]
      // A fade out after the film ends is not heard: the sound then ends with the film.
      const b = end === 'end' && a.start + playSound(a, d).len > film + 1e-6 && a.start < film ? trimmed(a, d, 'end', film, 1 / o.fps) : a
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

  const any = () => count(now()) > 0
  provide({
    copy: { run: () => (marked() ? kapecut.menu.edit('copy') : onlyParts() || (copy(), toast('Copied'))), enabled: () => marked() || any() },
    cut: { run: () => onlyParts() || (copy(), remove('Cut')), enabled: () => !marked() && any() },
    paste: { run: () => paste().catch((e) => say(String(e))), enabled: () => !!clip },
    duplicate: { run: duplicate, enabled: any },
    remove: { run: () => remove('Remove'), enabled: any, takesKey: (e) => !e.shiftKey && (e.target === document.body || $('timeline').contains(e.target as Node) || e.target === $('part-stage')) },
    'select-all': { run: () => set(all(lists())) },
    'select-none': { run: () => set(NONE), enabled: any, takesKey: () => any() && !o.busy() && !$('main').dataset.replay && !document.querySelector(':popover-open') },
    split: onSounds(splitSounds, offSound),
    'trim-start': onSounds(trimSounds('start'), 'That sound cannot start at the playhead. Move the playhead, then try again'),
    'trim-end': onSounds(trimSounds('end'), 'That sound cannot end at the playhead. Move the playhead, then try again'),
    'slip-back': onSounds(slipSounds(-1), noMore),
    'slip-on': onSounds(slipSounds(1), noMore),
    'fade-in': onSounds(fadeSounds('start'), offSound),
    'fade-out': onSounds(fadeSounds('end'), offSound),
    'nudge-back': nudge(-1),
    'nudge-on': nudge(1),
    'nudge-back-10': nudge(-10),
    'nudge-on-10': nudge(10),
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
    now,
    has: (kind: Kind, at: number) => has(now(), kind, at),
    /** Whether the list still has `file` (of a Part, its name) at that place: what is drawn may be behind it. */
    is(kind: Kind, at: number, file: string | undefined) {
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
    moveSounds,
    /** Sound `i`, which a drag began on as `was`, becomes `next`. False: refused, and why is said. */
    changeSound(i: number, was: Audio, next: Audio, name: string) {
      const { audio } = o.film()
      const said = (a: Audio | undefined) => JSON.stringify(a && Object.entries(a).filter(([, v]) => v !== undefined).sort(([a], [b]) => (a < b ? -1 : 1)))
      if (said(audio[i]) !== said(was)) return say('That sound changed while you dragged it, so your drag was not saved. Look at it, then try again'), false
      return make(name, { audio: audio.map((a, n) => (n === i ? next : a)) }, now())
    },
    /** Puts a Scene that is not in the film back in, whole, at the cut nearest to the playhead. */
    putIn: (file: string) => add('Put back', { scenes: [file], audio: [] }, nearestCut(o.rows(), o.time())),
    /** Calls f whenever what is picked changed. */
    watch: (f: () => void) => void watchers.push(f),
  }
}
export type Select = ReturnType<typeof wireSelect>
