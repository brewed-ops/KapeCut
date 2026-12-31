import { editKey } from '../viewer/edits'
import { projectUrl } from '../viewer/project'
import { fontsWith } from '../over/fonts'
import { OVER_PAGE } from '../over/over'
import { nearest, openVideo } from '../video/kc-video'
import { LATE, lookAt, opens, watched } from './look'
import type { LookBridge } from './look-job'

// The page of the hidden window that checks the film (src/main/film/look-window.ts). It takes the bridge before any Scene loads, as the app page does.
const bridge = (window as unknown as { kapecutLook: { take(): LookBridge } }).kapecutLook.take()
const job = await bridge.job()

// What a Scene asks the page around it for (ADR 0007, 0015): the same as in the editor.
Object.assign(window, {
  kapecutVideo: (url: string, from?: Window) => watched(openVideo(url, nearest(job.fps)), url, from),
  kapecutEdits: (href: string) => {
    const { pathname } = new URL(href)
    if (pathname === OVER_PAGE) return { size: job.size, edits: job.over.edits, captions: job.over.items, fonts: fontsWith(job.fonts) }
    if (!pathname.startsWith('/project/')) return
    return { size: job.size, ...(job.given[editKey(decodeURIComponent(pathname.slice('/project/'.length)))] ?? { edits: {}, captions: [] }), fonts: fontsWith(job.fonts) }
  },
})
if (job.look.brand) Object.assign(window, { kapecutOpens: opens }) // src/preload/look.ts calls it in each Scene
const seen = await lookAt(job, projectUrl, bridge.at)
setTimeout(() => bridge.done(seen), LATE)
