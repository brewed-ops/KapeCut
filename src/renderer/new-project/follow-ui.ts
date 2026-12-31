import { aiControl, readsLine } from '../connect/pick-ui'
import { seesSays } from '../connect/words'
import { kapecut } from '../bridge'
import { $, errorText } from '../dom'
import { stillOf } from '../files/files-ui'
import { isSpoken, progressSays, unseenSays, type Asset, type Clip, type FootageProgress, type Into, type Own, type Taken } from '../footage/footage'
import { brandLine } from '../brand/brand-line'
import { captionsQuestion } from '../captions/ask-ui'
import { icon, type IconName } from '../icons'
import { focusFirst, menusChanged, provide } from '../menus/commands'
import { skillsControl } from '../skills/skills-ui'
import { waitTools } from '../video-tools/video-tools-ui'
import { pickedSays, type Voice } from '../voice/voice'
import { pickVoice } from '../voice/voice-ui'
import { projectUrl } from '../viewer/project'
import { MAX_NOTES, type Brief, type Followed, type Way } from './brief'
import { boxFor, detailSays, isLink, isVideo, lengthSays, refusedSays, scratchSays, TAPS, whySays, withTap } from './follow'

const BOXES: Record<Into, { name: string; text: string; swap: string; title: string; other: Into }> = {
  follow: { name: 'Video to follow', text: 'The one you want yours to look and move like.', swap: 'This is my own clip', title: 'Move it to Your files', other: 'footage' },
  footage: { name: 'Your files', text: 'Your clips, photos, logo, music. One file or many.', swap: 'Follow this one', title: 'Make it the video to follow', other: 'follow' },
}
const line = (id: Into, act: string) => `
  <div class="line"><div><b id="box-${id}">${BOXES[id].name}</b><span id="box-${id}-text"></span></div><div class="acts"><button class="act">${act}</button></div></div>`
const adding = (id: Into) => `
  <p class="says" role="status"></p>
  <div class="adding"><span class="what"></span>${id === 'footage' ? `<button class="swap" title="${BOXES[id].title}">${BOXES[id].swap}</button>` : ''}<button class="stop">Stop</button><progress max="1"></progress></div>`
/** The video to follow becomes the film itself; the user's own files a list. */
const PAGE_BOXES = `
  <div class="box" data-box="follow" role="group" aria-labelledby="box-follow">
    <div class="pic" aria-hidden="true"></div>
    <button class="drop" aria-labelledby="box-follow" aria-describedby="box-follow-text">${icon('arrow-down-to-line')}</button>
    <div class="over"><button class="swap" title="${BOXES.follow.title}">${BOXES.follow.swap}</button></div>
    <div class="base">${line('follow', 'Change')}${adding('follow')}</div>
  </div>
  <div class="box" data-box="footage" role="group" aria-labelledby="box-footage">
    <button class="drop" aria-describedby="box-footage-text">${icon('arrow-down-to-line')}<span class="cta">Add your files</span></button>
    <div class="base">${line('footage', 'Add more')}<ul class="mine" aria-label="What you added"></ul>${adding('footage')}</div>
  </div>`
const KIND_ICON: Record<'video' | Asset['kind'], IconName> = { video: 'video', image: 'image', sound: 'music-note-2', font: 'document' }
/** What is not the same for the two ways in. */
const SAYS = {
  follow: { title: 'Drop in a video and your files.', footage: BOXES.footage.text, notes: 'Anything it should remember. For example: my shop is called Kape Corner, use the logo from our website, end with our phone number.' },
  scratch: { title: 'What is your video about?', footage: 'Photos, logo, music, clips. Only if you have some.', notes: 'Say it the way you would tell a friend. Your AI can look things up on the web.' },
}
const PAGE = `
  <h2 id="follow-title" tabindex="-1"></h2>
  <div class="boxes">
    ${PAGE_BOXES}
    <div class="tell">
      <label for="brief-notes" id="notes-label">Notes for your AI</label>
      <textarea id="brief-notes" maxlength="${MAX_NOTES}"></textarea>
      <div class="help">
        <h3 id="taps-title">Not sure what to write? Tap one.</h3>
        <div class="taps" role="group" aria-labelledby="taps-title"></div>
      </div>
      <div class="speaks" role="group" aria-label="Voice"><p id="voice-now"></p><button id="voice-pick"></button></div>
      <div class="speaks" role="group" aria-label="Sound"><p id="sounds-now"></p><button id="sounds-pick"></button></div>
      <div class="look" role="group" aria-label="Look"><img alt="" hidden /><p id="look-text"></p><button id="look-pick"></button><button id="look-none">Let your AI pick</button></div>
    </div>
    <p class="under">Somebody else’s video? Using it is up to you.</p>
    <p class="under" id="no-footage">No files? Then your AI draws everything.</p>
  </div>
  <div class="foot"><button class="back">Back</button><p class="sees"><span>${seesSays()}</span> </p><p id="follow-why" role="status"></p><button class="primary" id="follow-study">Study the video</button><button class="primary" id="scratch-start">Start</button></div>`

/** One lot of files on its way in. into: where main puts it; box: where it shows and ends up, which the user may change meanwhile. */
type Job = { into: Into; box: Into; name: string; what: Parameters<typeof kapecut.footage.take>[0]; off?: boolean }

/**
 * The second screen of a new Project (the approved mockup), for both ways in: the video to follow, the user's own files and the notes
 * for the AI (#115), or what the film is about, taps that help to begin, a look and the files (#119). The words are the same notes in
 * the brief, so going from one way to the other loses none. It stands in the editor's place, as the first one does. All of it is in the
 * Project the moment it is there or typed (main's brief.ts and footage.ts); this only shows it. study: the user goes on, to the
 * study's own screen (study-ui.ts): false when they said not now. start: the one Start (agent/run-ui.ts), false when the user said not now. started: the AI is at work. look: opens the wall.
 */
export function wireFollow(o: { back: () => unknown; study: () => Promise<boolean>; start: () => Promise<boolean>; started: () => unknown; look: () => unknown }) {
  const screen = $('follow')
  screen.innerHTML = PAGE
  const [notes, why, go] = [$('brief-notes') as HTMLTextAreaElement, $('follow-why'), $('follow-study') as HTMLButtonElement]
  const begin = $('scratch-start') as HTMLButtonElement
  const captions = captionsQuestion({ wrong: (e) => ((wrong = `Your answer could not be saved: ${errorText(e)}`), draw()) })
  screen.querySelector('.tell')!.append(captions.el)
  const brand = brandLine((e) => ((wrong = `${errorText(e)}.`), draw()))
  screen.querySelector('.look')!.before(brand.el, skillsControl())
  const [pickLook, noLook] = [$('look-pick'), $('look-none')]
  const foot = screen.querySelector<HTMLElement>('.foot')!
  foot.querySelector('.sees')!.append(readsLine())
  go.before(aiControl({ says: (text) => ((wrong = text), draw()) }))
  let way: 'follow' | 'scratch' = 'follow'
  let going = false // Study was pressed: the user's AI is made ready
  let starting: AbortController | null = null // Start was pressed: the files on their way in are waited for, and the user's AI is made ready. Aborted by Back
  let waits: (() => void)[] = [] // for the files
  const still = matchMedia('(prefers-reduced-motion: reduce)')
  let follow: Followed | null = null
  let clips: Clip[] = []
  let files: Asset[] = [] // the pictures, sounds and fonts
  const said: Record<Into, string> = { follow: '', footage: '' }
  let wrong = '' // why the user could not go on
  const jobs: Job[] = [] // the first one is at work
  let progress: FootageProgress | null = null

  const mine = (): Own[] => [...clips, ...files]

  // ---- the pictures

  // A name may stand for another video a moment later: one that came anew counts as new.
  const came = new Map<string, number>()
  const fresh = (file: string) => (came.set(file, (came.get(file) ?? 0) + 1), stills.delete(file))
  const stills = new Map<string, Promise<HTMLCanvasElement>>()
  const pictureOf = (file: string) => {
    const has = stills.get(file) ?? stills.set(file, stillOf(file, 540)).get(file)!
    has.catch(() => stills.delete(file))
    return has
  }
  const copyOf = (from: HTMLCanvasElement, side: number) => {
    const k = Math.min(1, side / Math.min(from.width, from.height))
    const to = Object.assign(document.createElement('canvas'), { width: Math.round(from.width * k), height: Math.round(from.height * k) })
    to.getContext('2d')!.drawImage(from, 0, 0, to.width, to.height)
    return to
  }
  /** Puts a picture of the file in host, and over it the film itself, playing without a sound where the page can. */
  const paint = (host: HTMLElement, file: string, size?: { width: number; height: number }) => {
    const key = file && `${file}?v=${came.get(file) ?? 0}`
    if (host.dataset.key === key) return
    host.dataset.key = key
    host.replaceChildren()
    if (!file) return
    const here = () => host.dataset.key === key
    void pictureOf(file).then((c) => here() && host.prepend(copyOf(c, size ? 540 : 96)), () => {}) // the length and the buttons are there without it
    if (!size) return
    host.classList.toggle('wide', size.width > size.height) // whole, with a band; an upright one fills the box
    const film = Object.assign(document.createElement('video'), { src: `${projectUrl(file)}?v=${came.get(file) ?? 0}`, muted: true, loop: true, playsInline: true, disablePictureInPicture: true, tabIndex: -1 })
    film.addEventListener('playing', () => film.classList.add('on'), { once: true })
    host.append(film)
  }
  const play = () => {
    for (const film of screen.querySelectorAll('video')) {
      if (!screen.hidden && !still.matches && !document.hidden) void film.play().catch(() => {})
      else film.pause()
    }
  }
  still.addEventListener('change', play)
  document.addEventListener('visibilitychange', play)

  // ---- what stands in each box

  const boxes = [...screen.querySelectorAll<HTMLElement>('.box')].map((el) => {
    const id = el.dataset.box as Into
    const part = <T extends HTMLElement>(name: string) => el.querySelector<T>(`.${name}`)
    return { id, el, pic: part('pic'), drop: part('drop')!, over: part('over'), swap: part('swap')!, list: part('mine'), text: $(`box-${id}-text`), acts: part('acts')!, act: part('act')!, says: part('says')!, adding: part('adding')!, what: part('what')!, stop: part<HTMLButtonElement>('stop')!, bar: part('adding')!.querySelector('progress')! }
  })
  /** The box something is coming into. Clips added from elsewhere (the File menu) have no job of ours. */
  const busyBox = () => (jobs.length ? jobs[0].box : progress ? (progress.follow ? 'follow' : 'footage') : null)

  const draw = () => {
    for (const b of boxes) {
      const has = b.id === 'follow' ? !!follow : mine().length > 0
      const waiting = jobs.filter((j) => j.box === b.id && !j.off)
      const atWork = busyBox() === b.id && !jobs[0]?.off
      const adding = atWork || waiting.length > 0
      const hadFocus = b.el.contains(document.activeElement)
      b.el.classList.toggle('has', has)
      b.el.classList.toggle('busy', adding)
      b.drop.hidden = has || adding
      b.acts.hidden = !has
      // What is still coming in can go to the other box too: it ends up there, and nothing is done twice.
      const turns = atWork && progress?.of === 1 && jobs.length > 0 && isVideo(progress.name)
      if (b.over) b.over.hidden = !has && !turns
      else b.swap.hidden = !turns
      if (b.pic) paint(b.pic, follow?.file ?? '', follow ?? undefined)
      const text = has ? (follow && b.id === 'follow' ? lengthSays(follow.seconds) : '') : adding ? '' : b.id === 'footage' ? SAYS[way].footage : BOXES[b.id].text
      if (b.text.textContent !== text) b.text.textContent = text
      if (b.says.textContent !== said[b.id]) b.says.textContent = said[b.id]
      b.adding.hidden = !adding
      const next = waiting.slice(atWork && jobs[0]?.box === b.id ? 1 : 0)
      const what = [...(atWork ? [progress ? progressSays(progress) : `Copying ${jobs[0]?.name ?? ''}`] : []), ...(next.length ? [`Next: ${next.map((j) => j.name).join(', ')}`] : [])].join('. ')
      if (b.what.textContent !== what) b.what.textContent = b.what.title = what
      b.bar.hidden = !atWork
      b.bar.value = progress?.done ?? 0
      b.bar.setAttribute('aria-label', `Adding to ${BOXES[b.id].name}`)
      if (b.list) drawList(b.list)
      // What had the focus may be gone: on to what stands in its place.
      if (hadFocus && !(b.el.contains(document.activeElement) && document.activeElement!.checkVisibility())) (adding ? b.stop : has ? b.act : b.drop).focus()
    }
    $('no-footage').classList.toggle('gone', mine().length > 0)
    captions.show(mine().filter(isSpoken).length)
    const adding = busyBox()
    if (adding !== 'footage') waits.splice(0).forEach((go) => go())
    const words = !!notes.value.trim()
    const line = wrong || (way === 'follow' ? whySays({ follow: !!follow, adding, seconds: follow?.seconds }) : scratchSays({ words, adding: adding === 'footage', starting: !!starting })) || unseenSays(clips.length)
    if (why.textContent !== line) why.textContent = line
    go.disabled = !follow || going || adding === 'follow'
    begin.disabled = !words || !!starting
    play()
  }
  /** A row for each of the user's files: a still, its name and what it is, and out again. A row that is there stays. */
  const drawList = (list: HTMLElement) => {
    list.hidden = !mine().length
    const had = new Map([...list.children].map((el) => [(el as HTMLElement).dataset.key, el as HTMLElement]))
    const rows = mine().map((own) => {
      const key = `${own.file}?v=${came.get(own.file) ?? 0}`
      const row = had.get(key) ?? rowOf(own, key)
      row.querySelectorAll('.is button').forEach((b, i) => b.setAttribute('aria-pressed', String(isSpoken(own) === !i)))
      return row
    })
    if (rows.length === list.children.length && rows.every((row, i) => row === list.children[i])) return
    const added = had.size ? rows.filter((row) => !row.isConnected) : []
    list.replaceChildren(...rows)
    added.at(-1)?.scrollIntoView({ block: 'nearest' })
  }
  const rowOf = (own: Own, key: string) => {
    const row = document.createElement('li')
    row.dataset.key = key
    row.innerHTML = `<span class="pic" aria-hidden="true">${icon(KIND_ICON['kind' in own ? own.kind : 'video'])}</span><div><b></b><span></span></div>${'kind' in own ? '' : `<button class="swap" title="${BOXES.footage.title}">${BOXES.footage.swap}</button>`}${'kind' in own && own.kind === 'sound' ? '<div class="is" role="group"><button>My voice</button><button>Music</button></div>' : ''}<button class="out">${icon('dismiss')}</button>`
    const [pic, name, detail, out] = ['.pic', 'b', 'div > span', '.out'].map((q) => row.querySelector<HTMLElement>(q)!)
    pic.classList.toggle('font', 'kind' in own && own.kind === 'font')
    name.textContent = name.title = own.name
    detail.textContent = detail.title = detailSays(own)
    out.title = 'Take it out'
    out.setAttribute('aria-label', `Take out ${own.name}`)
    out.addEventListener('click', () => void takeOut(own))
    const swap = row.querySelector<HTMLElement>('.swap')
    swap?.setAttribute('aria-label', `${BOXES.footage.swap}: ${own.name}`)
    swap?.addEventListener('click', () => void move('footage', own.file))
    // KapeCut guessed which of the two it is; the user knows.
    const is = row.querySelector('.is')
    is?.setAttribute('aria-label', `What ${own.name} is`)
    is?.querySelectorAll('button').forEach((b, i) => b.addEventListener('click', () => void sayVoice(own, !i)))
    const small = 'small' in own && own.small
    if (!('kind' in own)) void pictureOf(own.file).then((c) => pic.replaceChildren(copyOf(c, 96)), () => {}) // the icon stays
    else if (small) {
      const img = Object.assign(new Image(), { alt: '', draggable: false, src: `${projectUrl(small)}?v=${came.get(own.file) ?? 0}` })
      img.onload = () => pic.replaceChildren(img)
    }
    return row
  }

  // ---- in, out and over

  /** moved: the video to follow is another one, also under the same name. */
  const refresh = async (moved = false) => {
    const [brief, list, others] = await Promise.all([kapecut.brief.get(), kapecut.footage.list(), kapecut.footage.files()])
    if (brief?.follow && (moved || brief.follow.file !== follow?.file)) fresh(brief.follow.file)
    for (const own of [...list, ...others]) if (!mine().some((old) => old.file === own.file)) fresh(own.file)
    follow = brief?.follow ?? null
    clips = list
    files = others
    draw()
    return brief
  }
  const run = async (job: Job) => {
    let taken: Taken
    try {
      taken = await kapecut.footage.take(job.what, job.into)
      said[job.box] = refusedSays(taken)
      const own = taken.added.at(-1) ?? taken.already.at(-1)
      if (own && !('kind' in own) && job.box !== job.into) await kapecut.footage.move(own.file)
    } catch (e) {
      said[job.box] = `${errorText(e)}.`
    }
  }
  const add = async (job: Omit<Job, 'box'>) => {
    const { into } = job
    said[into] = wrong = ''
    if (into === 'follow') stop('follow') // only one is followed: the newest
    jobs.push({ ...job, box: into })
    draw()
    if (jobs.length > 1) return
    while (jobs.length) {
      const { box, into } = jobs[0]
      if (!jobs[0].off) await run(jobs[0])
      progress = null
      jobs.shift()
      await refresh(box !== into).catch((e) => console.error('[kapecut] What is in the boxes could not be read:', e))
    }
  }
  function stop(id: Into) {
    for (const [i, job] of jobs.entries()) {
      if (job.box !== id || job.off) continue
      job.off = true
      if (!i) void kapecut.footage.stop()
    }
    if (!jobs.length && busyBox() === id) void kapecut.footage.stop() // one that came by the File menu
    draw()
  }
  const drop = (into: Into, files: File[]) => files.length && void add({ into, what: files, name: files.length === 1 ? files[0].name : `${files.length} files` })
  const pick = async (into: Into) => {
    const picked = await kapecut.footage.pick(into).catch((e) => void ((said[into] = `${errorText(e)}.`), draw()))
    if (picked) await add({ into, what: picked, name: picked.name })
  }
  /** file: which one of the user's own; none: what is still coming in. */
  const move = async (id: Into, file = id === 'follow' ? follow?.file : undefined) => {
    said.follow = said.footage = wrong = ''
    const other = BOXES[id].other
    if (!file) {
      if (jobs[0]?.box === id) jobs[0].box = other
      return draw()
    }
    await kapecut.footage.move(file).catch((e) => (said[id] = `${errorText(e)}.`))
    await refresh(true)
    const to = boxes.find((b) => b.id === other)!
    to.el.classList.add('landed')
    setTimeout(() => to.el.classList.remove('landed'), 500)
  }
  for (const b of boxes) {
    b.drop.addEventListener('click', () => void pick(b.id))
    b.act.addEventListener('click', () => void pick(b.id))
    b.swap.addEventListener('click', () => void move(b.id))
    b.stop.addEventListener('click', () => stop(b.id))
  }
  // No film uses a file yet: this screen is only there while the Project has no Scenes. The user's own file stays where it is.
  const takeOut = async (own: Own) => {
    const at = mine().findIndex((o) => o.file === own.file)
    said.footage = ''
    await kapecut.footage.remove(own.file).then(() => (said.footage = `Took out ${own.name}. Your own file is still where it was.`), (e) => (said.footage = `${errorText(e)}.`))
    await refresh()
    // The keyboard goes on from the row that took its place.
    if (document.activeElement === document.body || screen.querySelector('.box[data-box="footage"]')!.contains(document.activeElement)) {
      const outs = screen.querySelectorAll<HTMLElement>('.mine .out')
      ;(outs[Math.min(at, outs.length - 1)] ?? boxes[1].drop).focus()
    }
  }
  const sayVoice = async (own: Own, voice: boolean) => {
    said.footage = ''
    await kapecut.footage.voice(own.file, voice).catch((e) => (said.footage = `${errorText(e)}.`))
    await refresh()
  }
  kapecut.footage.onProgress((p) => {
    progress = p
    if (!p && !jobs.length) void refresh()
    else draw()
  })

  // ---- a drop anywhere on the screen and a paste: heard before the window's own, which copies files into the Library

  const active = () => !screen.hidden && !document.querySelector('dialog[open]')
  const mark = (id?: Into) => boxes.forEach((b) => b.el.classList.toggle('aim', b.id === id))
  const free = (count: number): Into => (way === 'scratch' ? 'footage' : boxFor({ follow: !!follow || busyBox() === 'follow', count }))
  const boxAt = (e: DragEvent, count: number) =>
    boxes.find(({ el }) => {
      const { left, right, top, bottom } = el.getBoundingClientRect()
      return e.clientX >= left && e.clientX < right && e.clientY >= top && e.clientY < bottom
    })?.id ?? free(count)
  const heard = (e: Event) => (e.preventDefault(), e.stopImmediatePropagation())
  const withFiles = (e: DragEvent) => active() && !!e.dataTransfer?.types.includes('Files')
  window.addEventListener('dragover', (e) => withFiles(e) && (heard(e), mark(boxAt(e, e.dataTransfer!.items.length))), true)
  window.addEventListener('dragleave', (e) => !e.relatedTarget && mark(), true)
  window.addEventListener('drop', (e) => {
    mark()
    if (!withFiles(e)) return
    heard(e)
    const files = [...e.dataTransfer!.files]
    drop(boxAt(e, files.length), files)
  }, true)
  window.addEventListener('paste', (e) => {
    if (!active()) return
    const files = [...(e.clipboardData?.files ?? [])]
    const into = boxes.find((b) => b.el.contains(document.activeElement))?.id ?? free(files.length)
    if (files.length) return heard(e), drop(into, files)
    if (document.activeElement === notes) return // words, for the notes
    if (isLink(e.clipboardData?.getData('text') ?? '')) (said[into] = 'KapeCut cannot get a video from a link. Save the video first, then drop the file here.'), draw()
  }, true)
  // Edit > Paste and its key, which are only there for text otherwise.
  provide({ paste: { run: () => kapecut.menu.edit('paste'), enabled: active } })

  // ---- the notes, and on

  let told: Promise<unknown> = Promise.resolve() // the last of it, once it is on the disk
  const tell = (what: Parameters<typeof kapecut.brief.set>[0]) =>
    (told = kapecut.brief.set(what).catch((e) => {
      wrong = `What you wrote could not be saved: ${errorText(e)}`
      draw()
    }))
  // From scratch the first letter makes the brief: a Project nobody wrote for has none.
  notes.addEventListener('input', () => {
    wrong = ''
    void tell({ notes: notes.value, ...(way === 'scratch' && { way }) })
    draw()
  })

  const show = (on: boolean) => {
    screen.hidden = !on
    screen.classList.toggle('open', on)
    play()
    menusChanged() // Voice in the Sound menu is of this screen
  }
  screen.querySelector('.back')!.addEventListener('click', () => (leave(), o.back()))
  /** Off to somewhere else: a Start that still waits for the files does not happen. */
  const leave = () => {
    if (starting) wrong = '' // what it waited for
    starting?.abort()
    starting = null
    captions.leave()
    show(false)
  }

  // ---- who speaks (ADR 0030)

  let voice: Voice | null = null
  const drawVoice = () => {
    $('voice-now').textContent = pickedSays(voice)
    $('voice-pick').textContent = voice && voice.by !== 'none' ? 'Change' : 'Add a voice'
    $('voice-pick').setAttribute('aria-label', voice && voice.by !== 'none' ? 'Change the voice' : 'Add a voice')
  }
  const askVoice = async () => {
    const picked = await pickVoice(false)
    if (!picked) return
    voice = picked
    drawVoice()
    await tell({ way })
    if (picked.by !== 'me' || files.some(isSpoken)) return
    // Their recording is a file of theirs like any other: all that is new is that it is asked for here, and that it is no music.
    const had = files.map((f) => f.file)
    await pick('footage')
    const mine = files.filter((f) => f.kind === 'sound' && !had.includes(f.file))
    for (const file of mine) if (!isSpoken(file)) await sayVoice(file, true)
  }
  $('voice-pick').addEventListener('click', () => void askVoice())

  // ---- soft sounds or none (ADR 0039)

  let sounds = true
  const drawSounds = () => {
    $('sounds-now').textContent = sounds ? 'Soft sounds.' : 'No sound.'
    $('sounds-pick').textContent = sounds ? 'No sound' : 'Add soft sounds'
  }
  $('sounds-pick').addEventListener('click', () => {
    sounds = !sounds
    drawSounds()
    void tell({ way, sounds })
  })

  // ---- from scratch: taps, a look, Start

  screen.querySelector('.taps')!.append(
    ...TAPS.map((tap) => {
      const button = Object.assign(document.createElement('button'), { textContent: tap.name })
      button.addEventListener('click', () => {
        const { at, put, caret } = withTap(notes.value, tap)
        notes.focus()
        notes.setSelectionRange(at, at)
        // As if typed: one Undo takes it out again, and it is saved as every letter is.
        if (put) document.execCommand('insertText', false, put)
        notes.setSelectionRange(caret, caret)
      })
      return button
    }),
  )
  const drawLook = async () => {
    const style = await kapecut.templates.style().catch(() => null)
    const picture = screen.querySelector<HTMLImageElement>('.look img')!
    picture.hidden = true
    picture.onload = () => (picture.hidden = false) // a look from the user's own video has no picture
    if (style) picture.src = `${projectUrl('style/still.jpg')}?v=${Date.now()}`
    $('look-text').textContent = style ? `Look: ${style.name ?? 'your own'}` : 'Your AI picks the look.'
    pickLook.textContent = style ? 'Change' : 'Pick one yourself'
    pickLook.setAttribute('aria-label', style ? 'Change the look' : 'Pick a look yourself')
    noLook.hidden = !style
  }
  pickLook.addEventListener('click', () => (leave(), o.look()))
  noLook.addEventListener('click', async () => {
    wrong = ''
    await kapecut.templates.none().catch((e) => (wrong = `${errorText(e)}.`))
    await drawLook()
    pickLook.focus()
    draw()
  })
  begin.addEventListener('click', async () => {
    wrong = ''
    const mine = (starting = new AbortController())
    const off = () => mine.signal.aborted
    draw()
    try {
      await kapecut.brief.set({ way: 'scratch', notes: notes.value, sounds })
      if (busyBox() === 'footage') {
        await new Promise<void>((go) => waits.push(go))
        if (off() || said.footage) return // a file did not come in: the box says why, and the user decides
      }
      if (!(await captions.settled(foot, go)) || off()) return
      if (clips.length) await waitTools((text) => ((wrong = text), draw()), mine.signal) // the AI looks into the clips with them
      if (off()) return
      await kapecut.brands.begin()
      if (off() || !(await o.start())) return
      show(false)
      o.started()
    } catch (e) {
      if (!off()) wrong = errorText(e)
    } finally {
      if (starting === mine) starting = null
      draw()
    }
  })
  go.addEventListener('click', async () => {
    wrong = ''
    going = true
    draw()
    try {
      await told // the notes, before the AI is there
      await kapecut.brief.set({ sounds })
      if (!(await captions.settled(foot, go))) return
      await kapecut.brands.begin()
      if (await o.study()) show(false)
    } catch (e) {
      wrong = errorText(e)
    } finally {
      going = false
      draw()
    }
  })

  return {
    showing: () => !screen.hidden,
    voice: askVoice,
    hide: leave,
    /** Shows it as it was left. looked: back from the wall. */
    async open(to: Extract<Way, 'follow' | 'scratch'>, looked = false) {
      way = to
      const says = SAYS[way]
      screen.dataset.way = way
      $('follow-title').textContent = says.title
      notes.placeholder = says.notes
      notes.setAttribute('aria-labelledby', way === 'scratch' ? 'follow-title' : 'notes-label')
      const [all, tell_] = [screen.querySelector('.boxes')!, screen.querySelector('.tell')!]
      if (way === 'scratch') all.prepend(tell_) // Tab goes as the eye does
      else all.querySelector('[data-box="footage"]')!.after(tell_)
      begin.hidden = way !== 'scratch'
      go.hidden = way !== 'follow'
      show(true)
      focusFirst(way === 'follow' ? $('follow-title') : looked ? pickLook : notes)
      if (way === 'scratch') void drawLook()
      void brand.draw()
      notes.readOnly = true // what was written comes first: a letter before it would be all there is
      await told
      const brief: Brief | null = await refresh().catch((e) => ((wrong = errorText(e)), draw(), null))
      if (!wrong) notes.value = brief?.notes ?? ''
      notes.readOnly = false
      captions.set(brief?.captions)
      voice = brief?.voice ?? (await kapecut.settings.get().catch(() => null))?.voice ?? null
      drawVoice()
      sounds = brief?.sounds ?? true
      drawSounds()
      draw()
      if (way === 'follow') await tell({ way })
      else if (brief && brief.way !== way) await tell({ way })
    },
  }
}
