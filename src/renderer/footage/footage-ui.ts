import { kapecut } from '../bridge'
import { $ } from '../dom'
import { projectUrl } from '../viewer/project'
import { openVideo } from '../video/kc-video'
import { progressSays, type Seen } from './footage'

/** Opens a clip as a Scene would and draws its first picture and one half way, so a clip that is in the Project plays. */
async function look(file: string): Promise<Seen> {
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

/** The line in the Library while clips are copied: which one, how far, and Stop. It shows for clips added from anywhere. */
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
  kapecut.footage.onCheck(async (file) => {
    try {
      return await look(file)
    } catch (e) {
      console.error(`[kapecut] A clip does not play: ${e instanceof Error ? e.message : e}`)
      throw new Error('KapeCut cannot play this kind of video. Save it as an MP4 first')
    }
  })
}
