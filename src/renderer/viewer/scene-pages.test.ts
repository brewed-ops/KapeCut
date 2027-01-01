import { describe, expect, it } from 'vitest'
import type { SceneEntry } from './project'
import { createScenePages, SceneThrew, type ScenePage } from './scene-pages'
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

/** A film whose pages load, and draw, when the test says so. Each Scene is 1 s long. */
function film(scenes: SceneEntry[] = ['a.html', 'b.html']) {
  const rested: string[] = [] // pages that gave back what they draw with
  const did: string[] = [] // what the pages were asked for, and what the Stage got
  const loads: ReturnType<typeof gate>[] = [] // each time pages load, once `hold` was called
  const slow = new Map<string, ReturnType<typeof gate>>() // pages whose next draw takes until its gate opens
  const throws = new Set<string>()
  const given: Record<string, string> = {}
  let [strips, holds, taken] = [scenes, false, false]
  let ahead: Parameters<typeof createScenePages<ScenePage, string>>[0]['ahead'] = () => false
  const page = (file: string): ScenePage & { file: string } => ({
    file,
    async open(t) {
      did.push(`open ${file} ${t}`)
      if (holds) await loads.at(-1)!.passed
      if (throws.has(file)) throw new Error('broken')
      return { total: 1, beats: [] }
    },
    give: () => ({ parts: [], skipped: [] }),
    draw(t) {
      did.push(`draw ${file} ${+t.toFixed(2)}`)
      if (throws.has(file)) throw new Error('threw')
      const wait = slow.get(file)
      slow.delete(file)
      return wait?.passed
    },
    rest: () => void rested.push(file),
    close: () => void did.push(`close ${file}`),
  })
  const tr = createTransport({ fps: 30, total: 0, draw: (t) => void Promise.resolve().then(() => pages.show(t)).catch(() => {}), raf: () => {} })
  const pages = createScenePages<ScenePage & { file: string }, string>({
    tr: () => tr,
    fps: 30,
    scenes,
    page,
    given: (file) => given[file] ?? '',
    mix: async ({ pictures }, page) => {
      for (const side of Object.values(pictures)) await page(side.file).renderAt(side.sceneTime)
      return Object.values(pictures).map(({ file }) => file).join('+')
    },
    stage: ({ file }, picture) => void did.push(`stage ${picture ?? file}`),
    taken: () => taken,
    ahead: (on, put) => ahead(on, put),
    take: async (files) => {
      did.push(`take ${files.join(' ')}`)
      if (holds) loads.push(gate())
      const added = pages.lay(strips)
      await pages.load([...new Set([...added, ...files.flatMap((f) => pages.slots.get(f) ?? [])])], () => {})
    },
  })
  return {
    pages, tr, did, rested, loads, slow, throws, given,
    hold: () => (holds = true),
    drawsSlowly: (file: string) => slow.set(file, gate()).get(file)!,
    strips: (next: SceneEntry[]) => (strips = next),
    take: (on: boolean) => (taken = on),
    ahead: (to: typeof ahead) => (ahead = to),
    /** What happened since this was last asked. */
    since: () => did.splice(0),
  }
}
/** One that is open and shows its first Frame. */
async function opened(scenes?: SceneEntry[]) {
  const it = film(scenes)
  await it.pages.changed('project.json')
  await soon()
  it.since()
  return it
}

describe('the order of loads', () => {
  it('a save during a load waits for it, and all that land meanwhile are taken in at once', async () => {
    const { pages, loads, hold, since } = await opened()
    hold()
    const first = pages.changed('a.html')
    await soon()
    const second = pages.changed('b.html')
    void pages.changed('project.json')
    void pages.changed('b.html')
    await soon()
    expect(since()).toEqual(['take a.html', 'open a.html 0'])
    loads[0].open()
    await first
    await soon()
    expect(since().slice(-2)).toEqual(['take b.html project.json', 'open b.html 0'])
    expect(await isDone(second)).toBe(false)
    loads[1].open()
    await second
    await pages.settled()
    expect(since().filter((d) => d.startsWith('take'))).toEqual([])
  })

  it('a Scene that is taken out while it loads is closed only after that', async () => {
    const { pages, loads, hold, strips, since } = await opened()
    hold()
    void pages.changed('b.html')
    await soon()
    strips(['a.html'])
    const out = pages.changed('project.json')
    await soon()
    expect(since()).not.toContain('close b.html')
    loads[0].open()
    await soon()
    expect(since()).toContain('close b.html')
    expect(pages.files()).toEqual(['a.html'])
    loads[1].open()
    await out
    expect(pages.layout.duration).toBe(1)
  })

  it('a turn that failed holds up nobody, and is told to who asked for it', async () => {
    const { pages, since } = await opened()
    const failed = pages.turn(() => Promise.reject(new Error('no')))
    void pages.changed('a.html')
    await expect(failed).rejects.toThrow('no')
    await pages.settled()
    expect(since()[0]).toBe('take a.html')
  })

  it('all is settled once what came meanwhile is done too', async () => {
    const { pages, loads, hold } = await opened()
    hold()
    void pages.changed('a.html')
    await soon()
    const settled = pages.settled()
    void pages.changed('b.html')
    loads[0].open()
    expect(await isDone(settled)).toBe(false)
    loads[1].open()
    expect(await isDone(settled)).toBe(true)
  })

  it('the Scene on the Stage opens at its own time, and one that does not open keeps its error to itself', async () => {
    const { pages, tr, throws, since } = await opened()
    tr.seek(1.5)
    await soon()
    since()
    throws.add('a.html')
    await pages.changed('a.html')
    await pages.changed('b.html')
    expect(since().filter((d) => d.startsWith('open'))).toEqual(['open a.html 0', 'open b.html 0.5'])
    expect([...pages.slots.values()].map((s) => s.error)).toEqual(['a.html: broken', undefined])
    expect(pages.layout.duration).toBe(2) // it keeps its last good length
  })
})

describe('when the picture is there', () => {
  it('at once when nothing loads or draws', async () => {
    const { pages } = await opened()
    expect(pages.loading).toBe(false)
    expect(await isDone(pages.there())).toBe(true)
  })

  it('after a load, and the Frame at the playhead that it ends with', async () => {
    const { pages, tr, loads, hold, drawsSlowly, since } = await opened()
    hold()
    void pages.changed('a.html')
    await soon()
    expect(pages.loading).toBe(true)
    tr.seek(0.5) // where the film stands once it is in
    const there = pages.there()
    const picture = drawsSlowly('a.html')
    expect(await isDone(there)).toBe(false)
    loads[0].open()
    expect(await isDone(there)).toBe(false)
    expect(since().at(-1)).toBe('draw a.html 0.5')
    picture.open()
    expect(await isDone(there)).toBe(true)
  })

  it('not between two loads, one right after the other', async () => {
    const { pages, loads, hold } = await opened()
    hold()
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
    const { pages } = await opened()
    const mine = pages.turn(() => pages.there())
    void pages.changed('a.html')
    expect(await isDone(mine)).toBe(true)
  })

  it('a page drawn between new hand edits and the load that hands them out is drawn again: it had the old ones', async () => {
    const { pages, given, since } = await opened()
    given['a.html'] = 'an edit' // read from edits.json, and no page has it yet
    await pages.show(0) // somebody seeks right then
    since()
    await pages.changed('edits.json')
    await soon()
    expect(since()).toContain('draw a.html 0')
  })

  it('a load does not draw the Frame a second time that is on the Stage already, but does once anything it is drawn from is another', async () => {
    const { pages, given, since } = await opened()
    await pages.changed('b.html')
    await soon()
    expect(since().filter((d) => d.startsWith('draw'))).toEqual([])
    given['a.html'] = 'an edit'
    await pages.changed('b.html')
    await soon()
    expect(since()).toContain('draw a.html 0')
    pages.lend(pages.slots.get('a.html')!) // somebody drew in it
    await pages.changed('b.html')
    await soon()
    expect(since()).toContain('draw a.html 0')
  })

  it('drawn anew, nothing is drawn into pages that load', async () => {
    const { pages, loads, hold, since } = await opened()
    hold()
    void pages.changed('a.html')
    await soon()
    since()
    await pages.again()
    expect(since()).toEqual([])
    loads[0].open()
  })
})

describe('what the Stage shows', () => {
  it('a Scene comes on once it has drawn, and a slow draw never comes over a newer one', async () => {
    const { pages, drawsSlowly, since } = await opened()
    const late = drawsSlowly('b.html')
    const slow = pages.show(1.5) as Promise<unknown>
    await soon()
    expect(since()).toEqual(['draw b.html 0.5'])
    await pages.show(0.2)
    expect(since()).toEqual(['draw a.html 0.2', 'stage a.html'])
    late.open()
    await slow
    expect(since()).toEqual([])
    expect(pages.on!.file).toBe('a.html')
  })

  it('a Scene that throws says so over its own page, until it draws again', async () => {
    const { pages, throws, since } = await opened()
    const said: (string | undefined)[] = []
    pages.onTrouble((slot) => said.push(slot.drawError))
    throws.add('b.html')
    await expect((async () => pages.show(1.5))()).rejects.toThrow(SceneThrew)
    expect(since()).toEqual(['draw b.html 0.5', 'stage b.html'])
    await pages.again() // says nothing itself
    throws.clear()
    await pages.show(1.5)
    expect(said.at(0)).toBe(undefined)
    expect(said).toContain('b.html: renderAt(0.50) failed: threw')
    expect(said.at(-1)).toBe(undefined)
  })

  it('one that throws late says nothing of the Frame that is on the Stage by then', async () => {
    const { pages, slow, since } = await opened()
    let fail = (_: Error) => {}
    slow.set('b.html', { passed: new Promise<void>((_, no) => (fail = no)), open: () => {} })
    const late = Promise.resolve(pages.show(1.5)).catch((e) => e)
    await pages.show(0.2)
    since()
    fail(new Error('threw'))
    expect(await late).toBeInstanceOf(SceneThrew)
    expect([since(), pages.slots.get('b.html')!.drawError]).toEqual([[], undefined])
  })

  it('a join is drawn one at a time: of the times asked for meanwhile only the newest', async () => {
    const { pages, drawsSlowly, since } = await opened(['a.html', { file: 'b.html', from: 0.2, join: { kind: 'fade', length: 0.4 } }])
    const drawn: number[] = []
    pages.onDrawn(({ t, mix }) => mix && drawn.push(t))
    const out = drawsSlowly('a.html')
    const first = pages.show(0.9)
    void pages.show(0.93)
    void pages.show(1)
    await soon()
    expect(since()).toEqual(['draw a.html 0.9'])
    out.open()
    await first
    expect(drawn).toEqual([0.9, 1])
    expect(pages.over).toBe('mixed')
    await pages.show(0.1)
    expect(pages.over).toBe(undefined)
  })

  it('in Play a Scene that is late still comes onto the Stage, unless a newer picture is there; at rest it does not', async () => {
    const { pages, tr, slow, ahead, since } = await opened()
    const late = async (then: () => unknown) => {
      const wait = gate()
      slow.set('b.html', wait)
      const drawn = pages.show(1.5)
      then() // another Frame is asked for before it is there
      wait.open()
      await drawn
      return since().filter((did) => did.startsWith('stage'))
    }
    const held = () => (ahead(() => true), pages.show(1.6), ahead(() => false))
    expect(await late(held)).toEqual([])
    tr.play()
    expect(await late(held)).toEqual(['stage b.html'])
    expect(await late(() => (ahead((_on, put) => put('newer')), pages.show(1.6), ahead(() => false)))).toEqual(['stage newer'])
  })

  it('a picture drawn ahead shows in the place of the Scene, but not once a Scene drew itself', async () => {
    const { pages, ahead, since } = await opened()
    let put = (_: string) => false
    ahead((_on, mine) => ((put = mine), true))
    pages.show(0.5)
    expect(since()).toEqual([])
    expect(put('early')).toBe(true)
    expect([since(), pages.over]).toEqual([['stage early'], 'ahead'])
    pages.show(0.6)
    ahead(() => false)
    await pages.show(0.7)
    since()
    expect(put('late')).toBe(false)
    expect([since(), pages.over]).toEqual([[], undefined])
  })

  it('a moment to look at stays in the place of the playhead’s until it is let go', async () => {
    const { pages, since } = await opened()
    pages.peek({ scene: 1, file: 'b.html', sceneTime: 0.25 })
    await pages.again()
    expect(since()).toEqual(['draw b.html 0.25', 'stage b.html'])
    pages.peek(null)
    await pages.again()
    expect(since()).toEqual(['draw a.html 0', 'stage a.html'])
  })

  it('while it is taken nothing is drawn, and who listens still hears of each time', async () => {
    const { pages, take, since } = await opened()
    const heard: number[] = []
    pages.onShow(({ t, scene }) => heard.push(t, scene))
    take(true)
    pages.show(1.5)
    expect([since(), heard]).toEqual([[], [1.5, 1]])
  })
})

describe('a film of many clips', () => {
  const five = ['a.html', 'b.html', 'c.html', 'd.html', 'e.html']

  it('the pages far from the playhead give back what they draw with, the ones beside it keep it', async () => {
    const { pages, rested } = await opened(five)
    expect(rested.sort()).toEqual(['c.html', 'd.html', 'e.html'])
    rested.length = 0
    await pages.show(1.5)
    expect(rested).toEqual([])
    await pages.show(2.5)
    expect(rested).toEqual(['a.html'])
    await pages.show(3.5)
    await pages.show(3.6)
    expect(rested).toEqual(['a.html', 'b.html']) // once is enough
    expect(pages.showing(pages.slots.get('b.html')!)).toBe(undefined)
  })

  it('beside it are the ones that play: a clip that is turned off is none', async () => {
    const { rested } = await opened(['a.html', { file: 'b.html', off: true }, 'c.html', 'd.html'])
    expect(rested.sort()).toEqual(['b.html', 'd.html'])
  })

  it('a page somebody draws in does not rest until that is over', async () => {
    const { pages, drawsSlowly, rested } = await opened(five)
    rested.length = 0
    pages.lend(pages.slots.get('d.html')!)
    const late = drawsSlowly('e.html')
    const slow = pages.draw(pages.slots.get('e.html')!, 0.5)
    await pages.show(0.2)
    expect(rested).toEqual([])
    late.open()
    await slow
    pages.back()
    await pages.show(0.3)
    expect(rested.sort()).toEqual(['d.html', 'e.html'])
  })
})
