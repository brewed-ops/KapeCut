// Small copies of a Scene's canvas, longest side 192 px (sharp at 2x in the 96 px list slot).
let worker: Worker | undefined
let count = 0
const waiting = new Map<number, (url: string) => void>()
const failed = () => {
  worker = undefined // the next picture starts another
  for (const done of waiting.values()) done('')
  waiting.clear()
}

/**
 * The canvas as it is at this call: what is drawn on it later is not in the picture. Resolves to a data URL, '' when it could not be made (one that
 * drew something it may not read).
 */
export function smallCopy(c: HTMLCanvasElement): Promise<string> {
  const k = 192 / Math.max(c.width, c.height)
  const [w, h] = [Math.round(c.width * k), Math.round(c.height * k)]
  return createImageBitmap(c).then((picture) => {
    if (!worker) {
      worker = new Worker(new URL('./small-worker.ts', import.meta.url), { type: 'module' })
      worker.onmessage = ({ data: { id, url } }: MessageEvent<{ id: number; url: string }>) => (waiting.get(id)?.(url), waiting.delete(id))
      worker.onerror = failed
    }
    const id = ++count
    return new Promise<string>((done) => (waiting.set(id, done), worker!.postMessage({ id, picture, w, h }, [picture])))
  }, () => '')
}
