import { describe, expect, it } from 'vitest'
import { createScenePages } from './scene-pages'
import { createTransport } from './transport'

/** A promise that is settled by hand. */
function gate() {
  let open!: () => void
  const passed = new Promise<void>((r) => (open = r))
  return { passed, open }
}
const soon = () => new Promise((r) => setTimeout(r))
/** Whether it is settled by now. */
const isDone = async (p: Promise<unknown>) => {
  let done = false
  void p.then(() => (done = true), () => (done = true))
  await soon()
  return done
}

/** A film of 3 s whose pages load, and draw, when the test says so. */
function film() {
  const did: string[] = []
  const loads: ReturnType<typeof gate>[] = []
  let slow: ReturnType<typeof gate> | undefined
  const tr = createTransport({ fps: 30, total: 0, draw: (t) => void Promise.resolve(pages.show(t)).catch(() => {}), raf: () => {} })
  const pages = createScenePages({
    tr: () => tr,
    draw: (t) => {
      did.push(`draw ${t}`)
      return slow?.passed
    },
    take: async (files) => {
      did.push(`take ${files.join(' ')}`)
      const load = gate()
      loads.push(load)
      await pages.load(async () => (await load.passed, { total: 3 }))
    },
  })
  return { pages, tr, did, loads, drawSlowly: () => (slow = gate()) }
}

describe('the order of loads', () => {
  it('a save during a load waits for it, and all that land meanwhile are taken in at once', async () => {
    const { pages, did, loads } = film()
    const first = pages.changed('a.html')
    await soon()
    const second = pages.changed('b.html')
    void pages.changed('project.json')
    void pages.changed('b.html')
    await soon()
    expect(did).toEqual(['take a.html'])
    loads[0].open()
    await first
    await soon()
    expect(did).toEqual(['take a.html', 'draw 0', 'take b.html project.json'])
    expect(await isDone(second)).toBe(false)
    loads[1].open()
    await second
    expect(did.at(-1)).toBe('draw 0')
  })

  it('a turn that failed holds up nobody, and is told to who asked for it', async () => {
    const { pages, did, loads } = film()
    const failed = pages.turn(() => Promise.reject(new Error('no')))
    void pages.changed('a.html')
    await expect(failed).rejects.toThrow('no')
    await soon()
    expect(did).toEqual(['take a.html'])
    loads[0].open()
    await pages.settled()
  })

  it('all is settled once what came meanwhile is done too', async () => {
    const { pages, loads } = film()
    void pages.changed('a.html')
    await soon()
    const settled = pages.settled()
    void pages.changed('b.html')
    loads[0].open()
    expect(await isDone(settled)).toBe(false)
    loads[1].open()
    expect(await isDone(settled)).toBe(true)
  })
})

describe('when the picture is there', () => {
  it('at once when nothing loads or draws', async () => {
    const { pages } = film()
    expect(pages.loading).toBe(false)
    expect(await isDone(pages.there())).toBe(true)
  })

  it('after a load, and the Frame at the playhead that it ends with', async () => {
    const { pages, tr, loads, did, drawSlowly } = film()
    void pages.changed('a.html')
    await soon()
    expect(pages.loading).toBe(true)
    tr.seek(1) // where the film stands once it is in
    const there = pages.there()
    const picture = drawSlowly()
    expect(await isDone(there)).toBe(false)
    loads[0].open()
    expect(await isDone(there)).toBe(false)
    expect(did.at(-1)).toBe('draw 1')
    picture.open()
    expect(await isDone(there)).toBe(true)
  })

  it('not between two loads, one right after the other', async () => {
    const { pages, loads } = film()
    void pages.changed('a.html')
    await soon()
    const there = pages.there()
    void pages.changed('b.html')
    loads[0].open()
    expect(await isDone(there)).toBe(false)
    expect(pages.loading).toBe(true)
    loads[1].open()
    expect(await isDone(there)).toBe(true)
  })

  it('can be asked within a turn, with others waiting for theirs', async () => {
    const { pages, loads } = film()
    const mine = pages.turn(() => pages.there())
    void pages.changed('a.html')
    expect(await isDone(mine)).toBe(true)
    loads[0].open()
  })

  it('drawn anew, nothing is drawn into pages that load', async () => {
    const { pages, did, loads } = film()
    void pages.changed('a.html')
    await soon()
    await pages.again()
    expect(did).toEqual(['take a.html'])
    loads[0].open()
  })
})
