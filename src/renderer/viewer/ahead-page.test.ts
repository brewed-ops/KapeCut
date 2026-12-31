import { afterEach, expect, it, vi } from 'vitest'

// What the two hidden windows give a Scene that asks the page around it. Their pages are run as they are, with no window: the answer is asked for while a Scene opens.
vi.mock('../agent/look', () => ({ LATE: 0, lookAt: async () => ({}), watched: () => {} }))
afterEach(() => (vi.unstubAllGlobals(), vi.resetModules()))

type Page = { kapecutEdits(href: string): { captions: object[]; fonts?: { family: string }[] } | undefined }
const given = { edits: {}, captions: [{ id: 'says-a-1', look: 'big', text: 'Hi' }] }
const stub = (look: object, append = () => {}) => {
  const page = { kapecutLook: { take: () => look } } as unknown as Page
  vi.stubGlobal('window', page)
  vi.stubGlobal('location', { href: 'kapecut://app/ahead.html' })
  vi.stubGlobal('OffscreenCanvas', class { getContext() {} })
  vi.stubGlobal('document', { createElement: () => ({ addEventListener() {}, remove() {} }), body: { append } })
  return page
}

it('a picture drawn ahead has the fonts of captions with a look, as the Stage and the Export have', async () => {
  const answer = await new Promise<ReturnType<Page['kapecutEdits']>>((done) => {
    const page = stub({ ahead: { onAsk: (ask: (id: number, what: object) => void) => ask(1, { file: 'a.html', v: 1, given, size: { w: 10, h: 10 }, scale: 1, fps: 30, piece: 0, quick: true, at: 0 }), answer() {} } }, () => done(page.kapecutEdits('kapecut://app/page-1/project/a.html')))
    void import('./ahead-page')
  })
  expect(answer).toMatchObject({ captions: given.captions, fonts: expect.arrayContaining([expect.objectContaining({ family: 'League Gothic' })]) })
})

it('so has the check of the film', async () => {
  const page = stub({ job: async () => ({ look: {}, fps: 30, size: { w: 10, h: 10 }, given: { 'a.html': given } }), at() {}, done() {} })
  await import('../agent/look-page')
  expect(page.kapecutEdits('kapecut://app/project/a.html')).toMatchObject({ captions: given.captions, fonts: expect.arrayContaining([expect.objectContaining({ family: 'League Gothic' })]) })
})

it('a font of the film’s Brand comes to both, in the place of one of ours by that name', async () => {
  const fonts = [{ family: 'Geist', url: 'kapecut://app/project/brand/font-cccccccccccc.woff2' }]
  const page = stub({ job: async () => ({ look: {}, fps: 30, size: { w: 10, h: 10 }, fonts, given: { 'a.html': given } }), at() {}, done() {} })
  await import('../agent/look-page')
  expect(page.kapecutEdits('kapecut://app/project/a.html')?.fonts?.filter((f) => f.family === 'Geist')).toEqual(fonts)
  vi.resetModules()
  const answer = await new Promise<ReturnType<Page['kapecutEdits']>>((done) => {
    const page = stub({ ahead: { onAsk: (ask: (id: number, what: object) => void) => ask(1, { file: 'a.html', v: 1, given: { ...given, fonts }, size: { w: 10, h: 10 }, scale: 1, fps: 30, piece: 0, quick: true, at: 0 }), answer() {} } }, () => done(page.kapecutEdits('kapecut://app/page-1/project/a.html')))
    void import('./ahead-page')
  })
  expect(answer?.fonts?.filter((f) => f.family === 'Geist')).toEqual(fonts)
})
