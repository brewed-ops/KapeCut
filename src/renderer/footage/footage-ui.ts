import { kapecut } from '../bridge'
import { $ } from '../dom'
import { projectUrl } from '../viewer/project'
import { openVideo } from '../video/kc-video'
import { progressSays, type Look, type Opens } from './footage'

/** Opens a clip as a Scene would and draws its first picture and one half way, so a clip that is in the Project plays. */
async function look(file: string): Promise<Look> {
  const video = openVideo(new URL(projectUrl(file), location.href).href)
  try {
    await video.ready
    await video.frameAt(0)
    await video.frameAt(video.duration / 2)
    return { seconds: video.duration, width: video.width, height: video.height }
  } finally {
    video.close()
  }
}

const SMALL = 512 // px, the longer side of the small picture the AI looks at
const LARGEST = 4096 // px: more than any film shows, and each picture in a film is in memory whole
const DRAWN = 3000 // px, the longer side of the picture made of an SVG, which has no size of its own
const MOST = 150e6 // pixels: past this one picture takes over half a gigabyte
const GROUND = ['#8c8c8c', '#737373'] // squares under a see-through picture, on which white and black both show

function board(width: number, height: number) {
  const canvas = Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(width)), height: Math.max(1, Math.round(height)) })
  return { canvas, g: canvas.getContext('2d', { willReadFrequently: true })! }
}
const bytesOf = (canvas: HTMLCanvasElement, type: string) =>
  new Promise<Uint8Array>((done, fail) => canvas.toBlob((b) => (b ? b.arrayBuffer().then((a) => done(new Uint8Array(a)), fail) : fail(new Error('KapeCut could not draw it'))), type, 0.92))

/** Decodes a picture as a Scene does. Drawn as an image it runs nothing and gets nothing from outside, an SVG too. */
async function lookAtImage(file: string): Promise<Look> {
  const img = new Image()
  await new Promise<void>((done, fail) => {
    img.onload = () => done()
    img.onerror = () => fail(new Error('it is broken or not complete'))
    img.src = new URL(projectUrl(file), location.href).href
  })
  const svg = file.endsWith('.svg')
  const [w, h] = [img.naturalWidth, img.naturalHeight]
  if (!w || !h) throw new Error('it does not say how large it is. Save it as a PNG, then add that')
  if (!svg && w * h > MOST) throw new Error('it is too large. Save a smaller one')
  if (!svg) await img.decode().catch(() => Promise.reject(new Error('it is broken or not complete')))
  const longer = Math.max(w, h)
  const at = (side: number) => board((w * side) / longer, (h * side) / longer)
  const { canvas, g } = at(svg ? SMALL : Math.min(SMALL, longer))
  g.drawImage(img, 0, 0, canvas.width, canvas.height)
  const { data } = g.getImageData(0, 0, canvas.width, canvas.height)
  let [least, top] = [255, 0]
  for (let i = 3; i < data.length; i += 4) (least = Math.min(least, data[i])), (top = Math.max(top, data[i]))
  if (top < 8) throw new Error('there is nothing to see in it')
  const clear = least < 250
  if (clear) {
    g.globalCompositeOperation = 'destination-over'
    for (let y = 0; y < canvas.height; y += 16) for (let x = 0; x < canvas.width; x += 16) (g.fillStyle = GROUND[((x + y) / 16) % 2]), g.fillRect(x, y, 16, 16)
  }
  const small = await bytesOf(canvas, 'image/jpeg')
  if (!svg && longer <= LARGEST) return { seconds: 0, width: w, height: h, clear, small }
  const whole = at(svg ? DRAWN : LARGEST)
  whole.g.imageSmoothingQuality = 'high'
  whole.g.drawImage(img, 0, 0, whole.canvas.width, whole.canvas.height)
  return { seconds: 0, width: whole.canvas.width, height: whole.canvas.height, clear, small, made: await bytesOf(whole.canvas, clear ? 'image/png' : 'image/jpeg') }
}

/** Loads a font as a Scene does, and writes a few letters in it. */
async function lookAtFont(file: string): Promise<Look> {
  const font = new FontFace('KapeCut looks', `url("${new URL(projectUrl(file), location.href).href}")`)
  await font.load().catch(() => Promise.reject(new Error('it is a broken font')))
  document.fonts.add(font)
  try {
    const { canvas, g } = board(SMALL, SMALL / 2)
    g.fillStyle = '#fff'
    g.fillRect(0, 0, canvas.width, canvas.height)
    g.fillStyle = '#000'
    g.textAlign = 'center'
    for (const [i, text] of ['Aa Bb Gg', '0123 &?!'].entries()) (g.font = '96px "KapeCut looks"'), g.fillText(text, canvas.width / 2, 108 + 108 * i, canvas.width - 32)
    return { seconds: 0, width: canvas.width, height: canvas.height, small: await bytesOf(canvas, 'image/jpeg') }
  } finally {
    document.fonts.delete(font)
  }
}

const LOOKS: Record<Opens, (file: string) => Promise<Look>> = { image: lookAtImage, font: lookAtFont, video: (file) => look(file).catch((e) => (console.error(`[kapecut] A clip does not play: ${e instanceof Error ? e.message : e}`), Promise.reject(new Error('KapeCut cannot play this kind of video')))) }

/** The line in the Library while files are copied: which one, how far, and Stop. It shows for files added from anywhere. */
export function wireFootage() {
  const [box, bar, text, stop] = ['footage-copy', 'footage-bar', 'footage-name', 'footage-stop'].map($)
  kapecut.footage.onProgress((p) => {
    if (box.hidden && p) (stop as HTMLButtonElement).disabled = false
    box.hidden = !p
    $('files').classList.toggle('copying', !!p)
    if (!p) return
    ;(bar as HTMLProgressElement).value = p.done
    if (text.textContent !== progressSays(p)) text.textContent = progressSays(p)
  })
  stop.addEventListener('click', () => ((stop as HTMLButtonElement).disabled = true, void kapecut.footage.stop()))
  kapecut.footage.onCheck((file, kind) => LOOKS[kind](file))
}
