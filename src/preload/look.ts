import { contextBridge, ipcRenderer } from 'electron'
import type { LookAt, LookBridge } from '../renderer/agent/look-job'
import type { CutBridge, CutNews } from '../renderer/cut-out/job'
import type { Seen } from '../renderer/agent/film'
import type { AheadAnswer, AheadAsk, AheadBridge } from '../renderer/viewer/ahead-job'

// For the hidden windows: the ones that check the film (src/main/film/look-window.ts), draw it ahead of Play (src/main/ahead-window.ts), make its still for Home (src/main/home/still-window.ts) and cut out a speaker (src/main/cut-out-window.ts).
// It runs in their page and in each Scene that opens, before any script of theirs.
if (process.isMainFrame) {
  // All such a page can say to main. Taken once, before any Scene loads, as in index.ts.
  const bridge: LookBridge & { ahead: AheadBridge; cut: CutBridge } = {
    job: () => ipcRenderer.invoke('look:job'),
    at: (at: LookAt) => ipcRenderer.send('look:at', at),
    done: (seen: Seen[]) => ipcRenderer.send('look:done', seen),
    ahead: {
      onAsk: (cb) => {
        ipcRenderer.on('ahead:ask', (_e, id: number, ask: AheadAsk) => cb(id, ask))
        ipcRenderer.send('ahead:there')
      },
      answer: (id: number, answer: AheadAnswer, page?: number) => ipcRenderer.send('ahead:answer', id, answer, page),
    },
    cut: {
      job: () => ipcRenderer.invoke('cut-out:job'),
      tell: (news: CutNews) => ipcRenderer.invoke('cut-out:tell', news),
      go: () => ipcRenderer.invoke('cut-out:go'),
    },
  }
  let taken = false
  contextBridge.exposeInMainWorld('kapecutLook', {
    take: () => {
      if (taken) throw new Error('The KapeCut bridge is already taken')
      taken = true
      return bridge
    },
  })
} else {
  contextBridge.executeInMainWorld({ func: () => (window.top as { kapecutOpens?: (scene: Window) => void } | null)?.kapecutOpens?.(window) }) // before a script of the Scene draws something once and keeps it
  contextBridge.executeInMainWorld({ func: inPieces })
}

/**
 * Has a Scene draw a picture in pieces, and wait after each until the graphics card is done with it. All windows share that card, and it does one thing after
 * the other: a picture with a few thousand strokes and blurs, sent at once, keeps the editor's own Frames waiting for a third of a second. What is
 * drawn is the same, call for call. It runs in the Scene's page, so it names nothing from out here.
 */
function inPieces() {
  const PIECE = 8 // ms of the card, half a Frame of the editor, unless the page around it says (0: all at once)
  const BLURRED = 40 // strokes that cost as much as one with a filter
  const glass = new OffscreenCanvas(1, 1).getContext('webgl')
  const pixel = new Uint8Array(4)
  if (glass) {
    const texture = glass.createTexture()
    glass.bindTexture(glass.TEXTURE_2D, texture)
    glass.bindFramebuffer(glass.FRAMEBUFFER, glass.createFramebuffer())
    glass.framebufferTexture2D(glass.FRAMEBUFFER, glass.COLOR_ATTACHMENT0, glass.TEXTURE_2D, texture, 0)
    addEventListener('pagehide', () => glass.getExtension('WEBGL_lose_context')?.loseContext()) // the browser keeps only some 16 of them
  }
  /** Until all that was drawn on a canvas is there. A pixel read back is the one thing that waits for it. */
  const done = (canvas: HTMLCanvasElement | OffscreenCanvas) => {
    if (!glass) return
    try {
      glass.texImage2D(glass.TEXTURE_2D, 0, glass.RGBA, glass.RGBA, glass.UNSIGNED_BYTE, canvas)
      glass.readPixels(0, 0, 1, 1, glass.RGBA, glass.UNSIGNED_BYTE, pixel)
    } catch {} // one that may not be read: it draws on without a wait
  }
  let sent = 0 // since the last wait, in strokes
  let piece = BLURRED // how many go in one, by how long the last ones took
  for (const { prototype } of [CanvasRenderingContext2D, OffscreenCanvasRenderingContext2D] as unknown as { prototype: Record<string, (...args: unknown[]) => unknown> }[])
    for (const name of ['stroke', 'fill', 'fillText', 'strokeText', 'fillRect', 'strokeRect', 'drawImage']) {
      const own = prototype[name]
      prototype[name] = function (this: CanvasRenderingContext2D, ...args) {
        own.apply(this, args)
        sent += this.filter === 'none' && !this.shadowBlur ? 1 : BLURRED
        if (sent < piece) return
        const most = (window.top as { kapecutPiece?: number } | null)?.kapecutPiece ?? PIECE
        if (!most) return void (sent = 0)
        const from = performance.now()
        done(this.canvas)
        const took = performance.now() - from
        piece = Math.max(10, Math.min(600, piece * Math.max(0.4, Math.min(1.5, most / took))))
        sent = 0
      }
    }
}
