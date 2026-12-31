import { kapecut } from '../bridge'
import { $, errorText, lockConfirm, toast } from '../dom'
import { icon } from '../icons'
import type { FoundPack, InstallAs } from '../../main/pack-bridge'
import type { ListedTemplate } from './template'

const PAGE = `<dialog class="confirm pack" id="share-pack" aria-labelledby="share-pack-title" closedby="any">
  <form><h2 class="eyebrow" id="share-pack-title">Share as a pack</h2>
  <p id="share-pack-text"></p>
  <p class="detail" id="share-pack-holds"></p>
  <p class="detail" id="share-pack-more"></p>
  <div id="share-pack-by"><label for="share-pack-from">Who it is from, if you want to say</label><input id="share-pack-from" maxlength="40" autocomplete="off" /></div>
  <p id="share-pack-status" role="status"></p>
  <div class="row"><button type="button" id="share-pack-cancel">Cancel</button><button class="primary" id="share-pack-ok">Save the file</button></div></form>
</dialog>
<dialog class="confirm pack" id="install-pack" aria-labelledby="install-pack-title" closedby="any">
  <h2 class="eyebrow" id="install-pack-title">Install a pack</h2>
  <div id="install-pack-card">
    <span class="pic"></span>
    <div><b id="install-pack-name"></b><p id="install-pack-line"></p><p class="detail" id="install-pack-from"></p><p class="detail" id="install-pack-holds"></p></div>
  </div>
  <p id="install-pack-taken"></p>
  <p class="detail" id="install-pack-trust">A pack holds code, and directions for your AI. Install packs only from people you trust.</p>
  <p id="install-pack-status" role="status"></p>
  <div class="row"><button id="install-pack-cancel">Cancel</button><button id="install-pack-replace">Replace mine</button><button class="primary" id="install-pack-ok"></button></div>
</dialog>`

/** Opens the window that shares one of the user's own Templates: what goes in the file, who it is from, then where to. */
export async function sharePack({ id, name }: ListedTemplate) {
  if (document.querySelector('dialog[open]')) return
  const dialog = $('share-pack') as HTMLDialogElement
  const [status, ok, from] = [$('share-pack-status'), $('share-pack-ok'), $('share-pack-from') as HTMLInputElement]
  const look = await kapecut.packs.look(id).catch(errorText)
  if (document.querySelector('dialog[open]')) return
  const failed = typeof look === 'string'
  $('share-pack-text').textContent = failed ? `${name} cannot be shared yet.` : `${name} becomes one file you can send to anyone with KapeCut.`
  status.textContent = failed ? look : ''
  for (const part of ['holds', 'more', 'by', 'ok']) $(`share-pack-${part}`).hidden = failed
  $('share-pack-cancel').textContent = failed ? 'Close' : 'Cancel'
  if (!failed) {
    $('share-pack-holds').textContent = look.holds
    $('share-pack-more').textContent = [
      'Pictures, logos, sounds and fonts of yours in it go along, and so do the words in its Scenes.',
      ...(look.out.length ? [`Stays out, as a pack does not take that kind of file: ${look.out.join(', ')}.`] : []),
      ...(look.names.length ? [`Your name on this computer is written in ${look.names.join(', ')}.`] : []),
    ].join(' ')
    from.value = look.from
  }
  dialog.querySelector('form')!.onsubmit = async (e) => {
    e.preventDefault()
    if (failed) return dialog.close()
    status.textContent = ''
    lockConfirm(dialog, true)
    try {
      const file = await kapecut.packs.share(id, from.value)
      if (!file) return // no place picked: the window stays
      dialog.close()
      toast(`Saved ${file}`)
    } catch (e) {
      status.textContent = errorText(e)
    } finally {
      lockConfirm(dialog, false)
      if (dialog.open) ok.focus() // a button that is off loses it
    }
  }
  $('share-pack-cancel').onclick = () => dialog.close()
  dialog.showModal()
  ;(failed ? $('share-pack-cancel') : from).focus()
}

const heard = new Set<(id: string) => unknown>()
let show: (opening: () => Promise<FoundPack | null>) => Promise<void>

/** The button that installs a pack, in host. installed: hears of each new Template, by its id, from this button, another one or a drop. */
export function offerPack(host: HTMLElement, installed: (id: string) => unknown) {
  const button = Object.assign(document.createElement('button'), { className: 'own-entry pack-entry', innerHTML: `${icon('arrow-down-to-line')}<b>Install a pack</b><span>A look somebody sent you, as one file.</span>` })
  button.addEventListener('click', () => void show(() => kapecut.packs.choose()))
  host.append(button)
  heard.add(installed)
}

/** The card of a pack, for the button and for one dropped anywhere on the window. Before every other part that hears a drop. ready: KapeCut takes drops at all. */
export function wirePacks(ready: () => boolean) {
  document.body.insertAdjacentHTML('beforeend', PAGE)
  const dialog = $('install-pack') as HTMLDialogElement
  const [status, ok, replace, cancel, taken] = [$('install-pack-status'), $('install-pack-ok'), $('install-pack-replace'), $('install-pack-cancel'), $('install-pack-taken')]
  const pic = dialog.querySelector<HTMLElement>('.pic')!
  let busy = false
  let clip = '' // the address of the one that plays
  const clear = () => {
    pic.replaceChildren()
    URL.revokeObjectURL(clip)
    clip = ''
  }

  /** The picture and the clip of the pack, both made by whoever sent it: no page of it runs here. */
  const play = async (n: number, { colors, formats }: FoundPack['template']) => {
    pic.style.background = colors[0]
    pic.style.aspectRatio = formats[0].replace(':', ' / ')
    pic.append(Object.assign(new Image(), { src: `/packs/${n}/still.jpg`, alt: '' }))
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const got = await fetch(`/packs/${n}/clip.mp4`).then((r) => (r.ok ? r.blob() : null))
    if (!got || !dialog.open || dialog.dataset.pack !== String(n)) return
    clip = URL.createObjectURL(got) // from memory, so it can start over (wall.ts)
    const video = Object.assign(document.createElement('video'), { muted: true, loop: true, playsInline: true, src: clip })
    video.addEventListener('playing', () => video.classList.add('on'), { once: true })
    pic.append(video)
    await video.play()
  }
  const fill = (found: FoundPack | string) => {
    clear()
    const failed = typeof found === 'string'
    for (const id of ['card', 'trust', 'ok']) $(`install-pack-${id}`).hidden = failed
    taken.hidden = failed || !found.taken
    replace.hidden = failed || found.taken !== 'own'
    cancel.textContent = failed ? 'Close' : 'Cancel'
    status.textContent = failed ? found : ''
    dialog.dataset.pack = failed ? '' : String(found.n)
    if (failed) return
    const { template: t, other } = found
    $('install-pack-name').textContent = t.name
    $('install-pack-line').textContent = t.line
    $('install-pack-from').textContent = found.from ? `It says it is from ${found.from}. KapeCut cannot check that.` : 'It does not say who it is from.'
    $('install-pack-holds').textContent = found.holds
    taken.textContent = found.taken === 'own' ? `You have a Template called ${t.name} already. Keep both, and this one is called ${other}. Or replace yours: it moves to the trash.` : `KapeCut has a Template called ${t.name} already, so this one is called ${other}.`
    ok.textContent = found.taken === 'own' ? 'Keep both' : 'Install'
    ok.onclick = () => install(found.taken ? 'both' : 'new', found.taken ? other : t.name)
    replace.onclick = () => install('replace', t.name)
  }
  const install = async (how: InstallAs, name: string) => {
    busy = true
    lockConfirm(dialog, true)
    try {
      const id = await kapecut.packs.install(how)
      dialog.close()
      toast(`${name} is on the wall of Templates`)
      for (const tell of heard) await Promise.resolve(tell(id)).catch((e) => console.error('[kapecut] The wall could not be read again:', e))
    } catch (e) {
      fill(errorText(e)) // the pack is not open any more, whatever went wrong
    } finally {
      busy = false
      lockConfirm(dialog, false)
      if (dialog.open) cancel.focus()
    }
  }
  show = async (opening) => {
    if (busy) return
    busy = true
    const found = await opening().catch(errorText).finally(() => (busy = false))
    if (!found) return
    fill(found)
    if (!dialog.open) dialog.showModal()
    cancel.focus() // it comes from somebody else: Return alone installs nothing
    if (typeof found !== 'string') void play(found.n, found.template).catch((e) => console.warn('[kapecut] The clip of the pack does not play:', e)) // its still stays
  }
  cancel.addEventListener('click', () => dialog.close())
  dialog.addEventListener('close', () => (clear(), (dialog.dataset.pack = ''), void kapecut.packs.drop().catch((e) => console.error('[kapecut] The pack could not be removed:', e))))

  // First of all that hear a drop: a pack is no file of the film, wherever it lands.
  window.addEventListener(
    'drop',
    (e) => {
      const files = [...(e.dataTransfer?.files ?? [])]
      const packs = files.filter((f) => /\.kapepack$/i.test(f.name))
      if (!packs.length || !ready()) return
      e.preventDefault()
      e.stopImmediatePropagation()
      window.dispatchEvent(new DragEvent('dragleave')) // the drag is over, for all that show one
      void show(() => (files.length > 1 ? Promise.reject(new Error('Drop one pack at a time, and nothing else with it')) : kapecut.packs.open(packs[0])))
    },
    true,
  )
}
