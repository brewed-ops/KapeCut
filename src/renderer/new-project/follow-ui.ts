import { kapecut } from '../bridge'
import { $, errorText } from '../dom'
import { stillOf } from '../files/files-ui'
import { progressSays, type Clip, type FootageProgress, type Into, type Taken } from '../footage/footage'
import { icon } from '../icons'
import { provide } from '../menus/commands'
import { study } from '../style/reference-ui'
import { projectUrl } from '../viewer/project'
import { MAX_NOTES, type Brief, type Followed } from './brief'
import { boxFor, isLink, lengthSays, refusedSays, whySays } from './follow'

const BOXES: Record<Into, { name: string; text: string; swap: string; other: Into }> = {
  follow: { name: 'Video to follow', text: 'The one you want yours to look and move like.', swap: 'This is my footage', other: 'footage' },
  footage: { name: 'Your footage', text: 'You talking, your product, anything you filmed. One clip or many.', swap: 'Follow this one', other: 'follow' },
}
const box = (id: Into) => `
  <div class="box" data-box="${id}" role="group" aria-labelledby="box-${id}">
    <div class="pic" aria-hidden="true"></div>
    <button class="drop" aria-labelledby="box-${id}" aria-describedby="box-${id}-text">${icon('arrow-down-to-line')}</button>
    <div class="over"><button class="swap">${BOXES[id].swap}</button>${id === 'footage' ? `<button class="out" title="Take it out">${icon('dismiss')}</button>` : ''}</div>
    <div class="base">
      <div class="clips" role="group" aria-label="Your clips"></div>
      <div class="line"><div><b id="box-${id}">${BOXES[id].name}</b><span id="box-${id}-text"></span></div><div class="acts"><button class="change">Change</button>${id === 'footage' ? '<button class="more">Add more</button>' : ''}</div></div>
      <p class="says" role="status"></p>
      <div class="adding"><span class="what"></span><button class="stop">Stop</button><progress max="1"></progress></div>
    </div>
  </div>`
const PAGE = `
  <h2 id="follow-title" tabindex="-1">Drop in two videos.</h2>
  <div class="boxes">
    ${box('follow')}${box('footage')}
    <div class="tell">
      <label for="brief-notes">Notes for the AI</label>
      <textarea id="brief-notes" maxlength="${MAX_NOTES}" placeholder="Anything it should remember. For example: my shop is called Kape Corner, use brown and cream, end with our phone number."></textarea>
      <label class="captions"><input type="checkbox" id="brief-captions" />Captions from what I say</label>
    </div>
    <p class="under">Somebody else’s video? Using it is up to you.</p>
    <p class="under" id="no-footage">No footage? Then the AI draws everything.</p>
  </div>
  <div class="foot"><button class="back">Back</button><p id="follow-why" role="status"></p><button class="primary" id="follow-study">Study the video</button></div>`

/** One lot of files on its way in. into: where main puts it; box: where it shows and ends up, which the user may change meanwhile. replaces: the clip that goes once it is there. */
type Job = { into: Into; box: Into; name: string; what: Parameters<typeof kapecut.footage.take>[0]; replaces?: string; off?: boolean }

/**
 * The second screen of a new Project (#115, the approved mockup): the video to follow, the user's own footage, the notes for the AI. It
 * stands in the editor's place, as the first one does. All of it is in the Project the moment it is there or typed (main's brief.ts and
 * footage.ts); this only shows it. studied: the user goes on, to the editor.
 */
export function wireFollow(o: { back: () => unknown; studied: () => unknown }) {
  const screen = $('follow')
  screen.innerHTML = PAGE
  const [notes, captions, why, go] = [$('brief-notes') as HTMLTextAreaElement, $('brief-captions') as HTMLInputElement, $('follow-why'), $('follow-study') as HTMLButtonElement]
  const still = matchMedia('(prefers-reduced-motion: reduce)')
  let follow: Followed | null = null
  let studied = false
  let clips: Clip[] = []
  let shown = '' // which of the clips is on top
  const said: Record<Into, string> = { follow: '', footage: '' }
  let wrong = '' // why the user could not go on
  const jobs: Job[] = [] // the first one is at work
  let progress: FootageProgress | null = null

  const inBox = (id: Into) => (id === 'follow' ? follow : (clips.find((c) => c.file === shown) ?? clips.at(-1) ?? null))
  const nameIn = (id: Into) => (id === 'follow' ? 'the video to follow' : (inBox(id) as Clip).name)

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
    return { id, el, pic: part('pic')!, drop: part('drop')!, over: part('over')!, swap: part('swap')!, out: part('out'), row: part('clips')!, text: $(`box-${id}-text`), acts: part('acts')!, change: part('change')!, more: part('more'), says: part('says')!, adding: part('adding')!, what: part('what')!, stop: part<HTMLButtonElement>('stop')!, bar: part<HTMLProgressElement & HTMLElement>('adding')!.querySelector('progress')! }
  })
  /** The box something is coming into. Clips added from elsewhere (the File menu) have no job of ours. */
  const busyBox = () => (jobs.length ? jobs[0].box : progress ? (progress.follow ? 'follow' : 'footage') : null)

  const draw = () => {
    for (const b of boxes) {
      const has = inBox(b.id)
      const mine = jobs.filter((j) => j.box === b.id && !j.off)
      const atWork = busyBox() === b.id && !jobs[0]?.off
      const adding = atWork || mine.length > 0
      const hadFocus = b.el.contains(document.activeElement)
      b.el.classList.toggle('has', !!has)
      b.el.classList.toggle('busy', adding)
      b.drop.hidden = !!has || adding
      b.acts.hidden = !has
      // What is still coming in can go to the other box too: it ends up there, and nothing is done twice.
      b.over.hidden = !has && !(atWork && progress?.of === 1 && jobs.length > 0)
      if (b.out) b.out.hidden = !has
      if (b.out && has) b.out.setAttribute('aria-label', `Take out ${nameIn(b.id)}`)
      b.swap.title = b.id === 'follow' ? 'Move it to Your footage' : 'Make it the video to follow'
      paint(b.pic, has?.file ?? '', has ?? undefined)
      const at = clips.indexOf(has as Clip)
      const text = !has ? (adding ? '' : BOXES[b.id].text) : b.id === 'footage' && clips.length > 1 ? `${at + 1} of ${clips.length}, ${lengthSays(has.seconds)}` : lengthSays(has.seconds)
      if (b.text.textContent !== text) b.text.textContent = text
      if (b.says.textContent !== said[b.id]) b.says.textContent = said[b.id]
      b.adding.hidden = !adding
      const next = mine.slice(atWork && jobs[0]?.box === b.id ? 1 : 0)
      const what = [...(atWork ? [progress ? progressSays(progress) : `Copying ${jobs[0]?.name ?? ''}`] : []), ...(next.length ? [`Next: ${next.map((j) => j.name).join(', ')}`] : [])].join('. ')
      if (b.what.textContent !== what) b.what.textContent = b.what.title = what
      b.bar.hidden = !atWork
      b.bar.value = progress?.done ?? 0
      b.bar.setAttribute('aria-label', `Adding to ${BOXES[b.id].name}`)
      if (b.id === 'footage') drawRow(b.row, has?.file)
      // What had the focus may be gone: on to what stands in its place.
      if (hadFocus && !(b.el.contains(document.activeElement) && document.activeElement!.checkVisibility())) (adding ? b.stop : has ? b.change : b.drop).focus()
    }
    $('no-footage').classList.toggle('gone', clips.length > 0)
    const line = wrong || whySays({ follow: !!follow, adding: busyBox() })
    if (why.textContent !== line) why.textContent = line
    go.disabled = !follow
    play()
  }
  const drawRow = (row: HTMLElement, on?: string) => {
    row.hidden = clips.length < 2
    const had = new Map([...row.children].map((el) => [(el as HTMLElement).dataset.key, el as HTMLButtonElement]))
    const now = row.hidden ? [] : clips
    const tiles = now.map((c) => {
      const old = had.get(`${c.file}?v=${came.get(c.file) ?? 0}`)
      if (old) return old
      const tile = document.createElement('button')
      tile.title = c.name
      tile.setAttribute('aria-label', `${c.name}, ${lengthSays(c.seconds)}`)
      tile.addEventListener('click', () => ((shown = c.file), draw()))
      paint(tile, c.file)
      return tile
    })
    if (tiles.length !== row.children.length || tiles.some((t, i) => t !== row.children[i])) row.replaceChildren(...tiles)
    tiles.forEach((t, i) => t.setAttribute('aria-pressed', String(now[i].file === on)))
    if (tiles.length) tiles[now.findIndex((c) => c.file === on)]?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }

  // ---- in, out and over

  /** moved: the video to follow is another one, also under the same name. */
  const refresh = async (moved = false) => {
    const [brief, list] = await Promise.all([kapecut.brief.get(), kapecut.footage.list()])
    if (brief?.follow && (moved || brief.follow.file !== follow?.file)) fresh(brief.follow.file)
    for (const c of list) if (!clips.some((old) => old.file === c.file)) fresh(c.file)
    follow = brief?.follow ?? null
    studied = !!brief?.studied
    clips = list
    draw()
    return brief
  }
  const run = async (job: Job) => {
    let taken: Taken
    try {
      taken = await kapecut.footage.take(job.what, job.into)
      said[job.box] = refusedSays(taken)
      const file = (taken.added.at(-1) ?? taken.already.at(-1))?.file
      if (file && job.box !== job.into) await kapecut.footage.move(file)
      if (taken.added.length && job.replaces && job.box === 'footage') await kapecut.footage.remove(job.replaces)
      if (file && job.into === 'footage') shown = file
      if (job.box !== job.into) shown = ''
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
  const pick = async (into: Into, replaces?: string) => {
    const picked = await kapecut.footage.pick(into, !!replaces).catch((e) => void ((said[into] = `${errorText(e)}.`), draw()))
    if (picked) void add({ into, what: picked, name: picked.name, replaces })
  }
  const move = async (id: Into) => {
    said.follow = said.footage = wrong = ''
    const other = BOXES[id].other
    // The one still coming in, when that is what the box shows.
    if (!inBox(id)) {
      if (jobs[0]?.box === id) jobs[0].box = other
      return draw()
    }
    const back = follow?.file
    await kapecut.footage.move(inBox(id)!.file).catch((e) => (said[id] = `${errorText(e)}.`))
    if (id === 'follow' || back) shown = '' // what came over is the last of them
    await refresh(true)
    const to = boxes.find((b) => b.id === other)!
    to.el.classList.add('landed')
    setTimeout(() => to.el.classList.remove('landed'), 500)
  }
  for (const b of boxes) {
    b.drop.addEventListener('click', () => void pick(b.id))
    b.change.addEventListener('click', () => void pick(b.id, b.id === 'footage' ? inBox('footage')?.file : undefined))
    b.more?.addEventListener('click', () => void pick(b.id))
    b.swap.addEventListener('click', () => void move(b.id))
    b.stop.addEventListener('click', () => stop(b.id))
    // No film uses a clip yet: this screen is only there while the Project has no Scenes. The user's own file stays where it is.
    b.out?.addEventListener('click', async () => {
      const clip = inBox('footage') as Clip
      const next = clips[clips.indexOf(clip) + 1] ?? clips[clips.indexOf(clip) - 1]
      said.footage = ''
      await kapecut.footage.remove(clip.file).then(() => (said.footage = `Took out ${clip.name}. Your own file is still where it was.`), (e) => (said.footage = `${errorText(e)}.`))
      shown = next?.file ?? ''
      await refresh()
    })
  }
  kapecut.footage.onProgress((p) => {
    progress = p
    if (!p && !jobs.length) void refresh()
    else draw()
  })

  // ---- a drop anywhere on the screen and a paste: heard before the window's own, which copies files into the Library

  const active = () => !screen.hidden && !document.querySelector('dialog[open]')
  const mark = (id?: Into) => boxes.forEach((b) => b.el.classList.toggle('aim', b.id === id))
  const boxAt = (e: DragEvent, count: number) =>
    boxes.find(({ el }) => {
      const { left, right, top, bottom } = el.getBoundingClientRect()
      return e.clientX >= left && e.clientX < right && e.clientY >= top && e.clientY < bottom
    })?.id ?? boxFor({ follow: !!follow || busyBox() === 'follow', count })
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
    const into = boxes.find((b) => b.el.contains(document.activeElement))?.id ?? boxFor({ follow: !!follow || busyBox() === 'follow', count: files.length })
    if (files.length) return heard(e), drop(into, files)
    if (document.activeElement === notes) return // words, for the notes
    if (isLink(e.clipboardData?.getData('text') ?? '')) (said[into] = 'KapeCut cannot get a video from a link. Save the video first, then drop the file here.'), draw()
  }, true)
  // Edit > Paste and its key, which are only there for text otherwise.
  provide({ paste: { run: () => kapecut.menu.edit('paste'), enabled: active } })

  // ---- the notes, and on

  const tell = (told: Parameters<typeof kapecut.brief.set>[0]) =>
    kapecut.brief.set(told).catch((e) => {
      wrong = `Your notes could not be saved: ${errorText(e)}`
      draw()
    })
  notes.addEventListener('input', () => void tell({ notes: notes.value }))
  captions.addEventListener('change', () => void tell({ captions: captions.checked }))

  const show = (on: boolean) => {
    screen.hidden = !on
    screen.classList.toggle('open', on)
    play()
  }
  screen.querySelector('.back')!.addEventListener('click', () => (show(false), o.back()))
  /**
   * The user goes on. Until the teardown is there (#116, #117) this makes the stills an Agent writes the Style from (#84) and shows its
   * prompt. The teardown's own screen begins here, with connect() first: everything it needs is in the brief by now.
   */
  go.addEventListener('click', async () => {
    wrong = ''
    go.disabled = true
    try {
      if (!(await study(studied))) return draw()
      show(false)
      o.studied()
    } catch (e) {
      wrong = errorText(e)
      draw()
    }
  })

  return {
    showing: () => !screen.hidden,
    hide: () => show(false),
    /** Shows it as it was left. */
    async open() {
      show(true)
      $('follow-title').focus()
      const brief: Brief | null = await refresh().catch((e) => ((wrong = errorText(e)), draw(), null))
      if (document.activeElement !== notes) notes.value = brief?.notes ?? ''
      captions.checked = brief?.captions ?? true
      await tell({ way: 'follow', captions: captions.checked })
    },
  }
}
