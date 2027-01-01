import { boxFor, fitFor, PHOTO_LENGTH } from '../renderer/by-hand/place'
import type { Size } from '../renderer/viewer/project'

/** A clip or a photo of the user's own, as the page saw it. seconds: how long the clip is; 0 for a photo. */
export type Mine = { file: string; width: number; height: number; seconds: number; cut?: ClipCutOut }
/** The speaker of the clip alone (ADR 0033): a see-through Video file that has the clip's pictures of these seconds, each at the same second. fps: as in CutOut. */
export type ClipCutOut = { file: string; from: number; to: number; fps?: number }

const text = (value: unknown) => JSON.stringify(value).replace(/</g, '\\u003c') // in a page it can end no script

/** In the page: its file as an address, as a name may have # ? or % in it. */
const AT = "      const AT = FILE.split('/').map(encodeURIComponent).join('/')"
const MADE = '<!-- Made by KapeCut for one '
/** A Scene page as it is given out: one KapeCut made before AT gets it too, or a file with such a name would not be found. Any other is left as it is, byte for byte. */
export const withAddress = (page: Buffer) =>
  !page.includes(MADE) || page.includes(AT) ? page : page.toString().replace(/^ *const FILE = .*$/m, (line) => `${line}\n${AT}`).replace('kcVideo(FILE)', 'kcVideo(AT)').replace('fetch(FILE,', 'fetch(AT,').replace('photo.src = FILE\n', 'photo.src = AT\n')

const cutSays = (cut: ClipCutOut) => `window.CLIP.cut = { file: ${text(cut.file)}, from: ${cut.from}, to: ${cut.to}${cut.fps ? `, fps: ${cut.fps}` : ''} }`
/** A page of ours that shows a cut-out, with another one of the same clip: what an AI put behind the speaker stays. undefined: it is no such page. */
export function withCut(page: string, cut: ClipCutOut) {
  const its = page.includes(MADE) && /window\.CLIP\.cut = \{ file: ".*", from: [\d.]+, to: [\d.]+(?:, fps: [\d.]+)? \}/.exec(page)?.[0]
  return its ? page.replace(its, () => cutSays(cut)) : undefined
}

/**
 * The Scene page KapeCut writes for a clip or a photo that is put into the film by hand (ADR 0031). It is a Scene as any other: it keeps to the contract,
 * its Parts are changed by hand in edits.json, and an AI may change the page. All of its drawing is in it, so a later KapeCut draws an older film just the same.
 */
export function ownPage({ file, width, height, seconds, cut }: Mine, name: string, film: Size): string {
  const clip = { w: width, h: height }
  const fit = fitFor(clip, film)
  const [id, what] = seconds ? ['clip', 'clip'] : ['photo', 'photo']
  const parts = [
    { id: 'ground', lane: 'light', label: 'Background', from: 0, color: '#000000', opacity: 1 },
    { id, lane: 'layout', label: name, from: 0, ...boxFor(fit, clip, film), turn: 0, opacity: 1, zoom: 1, panx: 0, pany: 0, flip: '' },
  ]
  return `<!doctype html>
<html>
  <head>
    <meta charset="UTF-8" />
    <title>${name.replace(/[&<>]/g, '')}</title>
    ${MADE}${what} the user put into the film by hand. Where it lies, its size, turn and background are Parts; what the user changed of them is in edits.json. -->
    <style>
      html, body { margin: 0; background: #000; }
      canvas { display: block; }
    </style>
  </head>
  <body>
    <canvas id="c" width="${film.w}" height="${film.h}"></canvas>
${seconds ? '    <script src="/kc-video.js"></script>\n' : ''}    <script src="kc-parts.js"></script>
    <script>
      const FILE = ${text(file)}
${AT}
      const c = document.getElementById('c')
      const [W, H] = [c.width, c.height]
      window.CLIP = { file: FILE, w: ${width}, h: ${height} } // KapeCut's own buttons for a clip go by it
${cut ? `      // The speaker without what is behind them, for these seconds of the clip. Before and after, the clip is shown as it is.
      const CUT = (${cutSays(cut)})
      const isCut = (t) => t > CUT.from - 0.02 && t < CUT.to
      // A KapeCut from before cut-outs would leave every picture of the speaker standing under the next. It says so in the picture, and its Export stops.
      const TOO_OLD = ['The speaker of this clip', 'is cut out. This KapeCut', 'is too old to show that.', 'Update KapeCut, then', 'open the film again.']
      const tooOld = !kcVideo.seeThrough
` : ''}      const query = new URLSearchParams(location.search)
      const scale = Number(query.get('scale')) > 0 ? Number(query.get('scale')) : 1
      c.width = 2 * Math.round((W * scale) / 2)
      c.height = 2 * Math.round((H * scale) / 2)
      const g = c.getContext('2d')
      const gone = () => { throw new Error(FILE.split('/').pop() + ' cannot be shown. Its file is not in the Project folder any more, or it is damaged. Put it back under the same name, or add it again') }

      window.TOTAL = ${seconds || PHOTO_LENGTH}
${
  seconds
    ? `      const video = kcVideo(AT)
${
        cut
          ? `      const speaker = kcVideo(CUT.file.split('/').map(encodeURIComponent).join('/'))
      window.ready = tooOld && window.frameElement?.className === 'export' ? Promise.reject(new Error(TOO_OLD.join(' '))) : Promise.all([video.ready, speaker.ready]).catch(gone)
      const pictureAt = (t) => (isCut(t) ? speaker : video).frameAt(t)`
          : `      window.ready = fetch(AT, { method: 'HEAD' }).then((r) => (r.ok ? video.ready : gone()))
      const pictureAt = (t) => video.frameAt(t)`
      }`
    : `      const photo = new Image()
      photo.src = AT
      window.ready = photo.decode().catch(gone)
      const pictureAt = async () => photo`
}

      // The background: the same picture over the whole film, so soft that nothing in it is read. Made small and drawn large, which costs next to nothing.
      const board = (w, h) => Object.assign(document.createElement('canvas'), { width: Math.max(2, Math.round(w)), height: Math.max(2, Math.round(h)) }).getContext('2d')
      const [tiny, soft, mid] = [board(W / 30, H / 30), board(W / 30, H / 30), board(W / 8, H / 8)]
      const sizeOf = (p) => [p.naturalWidth || p.width, p.naturalHeight || p.height]
      /** Draws the picture over all of a box. zoom: how far into it. panx, pany: which piece, from its middle (0) to an edge (-1, 1). */
      const cover = (to, p, x, y, w, h, zoom = 1, panx = 0, pany = 0) => {
        const [pw, ph] = sizeOf(p)
        const k = Math.max(w / pw, h / ph) * zoom
        to.drawImage(p, ((pw - w / k) / 2) * (1 + panx), ((ph - h / k) / 2) * (1 + pany), w / k, h / k, x, y, w, h)
      }
      const softly = (p) => {
        const [w, h] = [tiny.canvas.width, tiny.canvas.height]
        cover(tiny, p, 0, 0, w, h)
        let n = 0
        for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) (soft.globalAlpha = 1 / ++n), soft.drawImage(tiny.canvas, dx, dy, w, h)
        mid.drawImage(soft.canvas, 1, 1, w - 2, h - 2, 0, 0, mid.canvas.width, mid.canvas.height)
        return mid.canvas
      }

      const parts = [
${parts.map((p) => `        ${text(p)},`).join('\n')}
      ]
      window.renderAt = kcParts(parts, async (t, { ground, ${id}: it }) => {
        const p = await pictureAt(t)
        // Everything is drawn from here on without waiting: KapeCut takes the picture as soon as this is done.
        g.setTransform(c.width / W, 0, 0, c.height / H, 0, 0)
        g.globalAlpha = 1
        g.imageSmoothingQuality = 'medium'
        g.fillStyle = ground.color
        g.fillRect(0, 0, W, H)
${cut ? `        if (tooOld) {
          const size = Math.min(W, H) / 16
          g.fillStyle = '#000000'
          g.fillRect(0, 0, W, H)
          g.fillStyle = '#ffffff'
          g.font = \`600 \${size}px sans-serif\`
          g.textAlign = 'center'
          return TOO_OLD.forEach((line, i) => g.fillText(line, W / 2, H / 2 + (i - 1.5) * size * 1.4))
        }
` : ''}        const all = it.on && it.opacity === 1 && it.turn === 0 && it.x <= 0 && it.y <= 0 && it.x + it.w >= W && it.y + it.h >= H
        if (!all && ground.opacity > 0${cut ? ' && !isCut(t)' : ''}) {
          g.globalAlpha = ground.opacity
          g.drawImage(softly(p), 0, 0, W, H)
          g.globalAlpha = ground.opacity * 0.3
          g.fillRect(0, 0, W, H)
        }
        if (!it.on) return
        g.globalAlpha = it.opacity
        g.translate(it.x + it.w / 2, it.y + it.h / 2)
        g.rotate((it.turn * Math.PI) / 180)
        g.scale(it.flip.includes('x') ? -1 : 1, it.flip.includes('y') ? -1 : 1)
        cover(g, p, -it.w / 2, -it.h / 2, it.w, it.h, it.zoom, it.panx, it.pany)
        g.setTransform(1, 0, 0, 1, 0, 0)
        g.globalAlpha = 1
      })

      // ?t= shows one Frame on its own, for a look at this page outside KapeCut.
      if (query.has('t')) window.ready.then(() => window.renderAt(Number(query.get('t'))), (e) => (document.body.textContent = String(e)))
    </script>
  </body>
</html>
`
}
