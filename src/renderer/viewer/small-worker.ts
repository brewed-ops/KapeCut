// Makes the data URL of a small picture (small.ts). Reading pixels back from the graphics card waits for all it still has to draw: here only this thread does.
const reader = new FileReaderSync()
onmessage = async ({ data: { id, picture, w, h } }: MessageEvent<{ id: number; picture: ImageBitmap; w: number; h: number }>) => {
  let url = ''
  try {
    const canvas = new OffscreenCanvas(w, h)
    canvas.getContext('2d')!.drawImage(picture, 0, 0, w, h)
    url = reader.readAsDataURL(await canvas.convertToBlob({ type: 'image/png' }))
  } catch {} // no picture
  picture.close()
  postMessage({ id, url })
}

// The types of a worker clash with those of a page, so only what is used here is named.
declare class FileReaderSync {
  readAsDataURL(blob: Blob): string
}
declare function postMessage(message: unknown): void
export {}
