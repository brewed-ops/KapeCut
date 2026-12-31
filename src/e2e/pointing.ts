import type { Page } from '@playwright/test'
import type { Spot } from '../renderer/replay/steps'

// Whether an arrow's tip is on what it is named to hold. The place of that thing is read from the page itself, or for what is drawn over the window from how it is drawn; never from where the arrow was told to go.

export type Miss = { f: number; who: string; step: string; how: string; on: string; px: number | null; tip: [number, number] }
/** seen: looks at an arrow at rest or at work. gone: nothing of that name was there. */
export type Pointing = { seen: number; near: number; gone: number; worst: number; misses: Miss[] }
type Hooked = Window & {
  kapecutCrew: { frame(seconds: number): void }
  kapecutReplay(): { film: { duration: number; size: { w: number; h: number }; parts: { lane: string; label: string; start: number; end: number; scene: number }[]; scenes: unknown[] }; clips: { lane: string; start: number; end: number; label: string }[]; code: Map<number, { code: { line: number; text: string } }[]>; marks: { what: string; clip: number; b: number }[]; pictures: number[]; views: { a: number; picture: number }[] }
  kapecutArrows(): { f: number | null; time: number; arrows: { who: number; step: string; how: 'way' | 'rest' | 'work'; on: Spot; tip: { x: number; y: number }; drawn: Record<string, number> | null }[] } | null
}
const MEMBERS = ['scenes', 'layout', 'type', 'camera', 'light', 'sound', 'code', 'review']

/** Moves a Replay build on Frame by Frame up to Frame `to`, and looks at every arrow at rest or at work in each. */
export const lookAtReplay = (page: Page, to: number, near = 4) =>
  page.evaluate(async ([to, near, MEMBERS]) => {
    const w = window as unknown as Hooked
    const plan = w.kapecutReplay()
    const $ = (id: string) => document.getElementById(id)!
    const { max, hypot, cos, sin } = Math
    type P = { x: number; y: number }
    const toBox = (p: P, l: number, t: number, r: number, b: number) => hypot(max(l - p.x, 0, p.x - r), max(t - p.y, 0, p.y - b))
    const rectOf = (el: Element | null | undefined) => {
      const r = el?.checkVisibility({ visibilityProperty: true, opacityProperty: true }) ? el.getBoundingClientRect() : null
      return r && r.width && r.height ? r : null
    }
    const toRect = (p: P, el: Element | null | undefined) => ((r) => r && toBox(p, r.left, r.top, r.right, r.bottom))(rectOf(el))
    const within = (r: DOMRect, box: Element) => ((b) => r.top + r.height / 2 >= b.top && r.top + r.height / 2 <= b.bottom && r.left < b.right && r.right > b.left)(box.getBoundingClientRect())
    const pen = document.createElement('canvas').getContext('2d')!
    pen.font = `600 11px ${getComputedStyle(document.documentElement).getPropertyValue('--sans').trim()}`

    /** Px from the tip to what it holds; null: there is no such thing in sight. */
    const off = (on: Spot, drawn: Record<string, number> | null, tip: P, f: number, time: number): number | null => {
      /** The tip as it lies in something that is drawn turned and larger. */
      const inside = (x: number, y: number, turn: number, size: number): P => {
        const [dx, dy] = [tip.x - x, tip.y - y]
        return { x: (dx * cos(turn) + dy * sin(turn)) / size, y: (dy * cos(turn) - dx * sin(turn)) / size }
      }
      if (on.on === 'clip') {
        const { lane, start, end, label } = plan.clips[on.i]
        const n = plan.clips.slice(0, on.i).filter((c) => c.lane === lane).length
        const el = (lane === 'scenes' ? $('strips') : document.querySelector(`#part-lanes > [data-lane="${lane}"]`))?.children[n]
        const r = el?.getBoundingClientRect()
        if (!r?.width || !drawn || !within(r, $('tl-scroll'))) return null
        const p = inside(r.x + drawn.dx + r.width / 2, r.y + drawn.dy + r.height / 2, drawn.turn, drawn.size)
        const [a, b, h] = [r.width * (drawn.left - 0.5), r.width * (drawn.part - 0.5), r.height / 2]
        const line = (x: number) => toBox(p, x, -h, x, h) * drawn.size
        if (on.at === 'start') return line(a)
        if (on.at === 'end') return line(b)
        if (on.at === 'words') return line(Math.min(b, a + 6 + pen.measureText((drawn.label as unknown as string | undefined) ?? label).width))
        if (typeof on.at === 'number') return line(((on.at - start) / (end - start || 1) - 0.5) * r.width)
        return toBox(p, a, -h, b, h) * drawn.size
      }
      if (on.on === 'card') {
        if (!drawn) return null
        const p = inside(drawn.x, drawn.y, drawn.turn, drawn.size)
        return toBox(p, -drawn.w / 2, -drawn.h / 2, drawn.w / 2, drawn.h / 2) * drawn.size
      }
      if (on.on === 'mark') {
        if (!drawn || drawn.a < 0.25) return null // its frame is not to be seen
        const p = inside(drawn.x, drawn.y, drawn.turn, 1)
        const [l, t, r, b] = [-drawn.w / 2, -drawn.h / 2, drawn.w / 2, drawn.h / 2]
        if (on.at === 'corner') return hypot(p.x - r, p.y - b)
        if (on.at === 'top') return hypot(p.x - l, p.y - t)
        if (on.at === 'right') return toBox(p, r, t, r, b)
        if (on.at === 'foot') return toBox(p, l, b, r, b)
        return toBox(p, l, t, r, b)
      }
      if (on.on === 'code') {
        // Its own line, or when that has gone up out of sight, the first one that is in sight
        const lines = plan.code.get(on.scene) ?? []
        const els = [...document.querySelectorAll<HTMLElement>('.replay-code > div:not([hidden]) > .ln')]
        const [want, row] = lines.slice(on.row).map(({ code }) => [code, els.find((el) => el.dataset.n === String(code.line + 1))] as const).find(([, el]) => el && within(el.getBoundingClientRect(), document.querySelector('.replay-code')!)) ?? []
        const r = rectOf(row)
        const text = row?.firstChild
        if (!r || !text || $('code').classList.contains('behind') || !within(r, document.querySelector('.replay-code')!)) return null
        // As far as it is written: replay.css shows so much of the line
        const cut = /([\d.]+)ch/.exec(row!.style.clipPath)
        const range = new Range()
        range.setStart(text, 0)
        range.setEnd(text, cut ? Math.min(Number(cut[1]), want!.text.length) : want!.text.length)
        const edge = Math.min(range.getBoundingClientRect().right, $('code').getBoundingClientRect().right - 8) // a line longer than the panel is held at the panel's edge
        return toBox(tip, edge, r.top, edge, r.bottom)
      }
      if (on.on === 'lane') {
        if (on.lane === 'moves') {
          const dots = [...$('moves').children].map((el) => toRect(tip, el)).filter((d) => d !== null)
          return dots.length && within($('moves').getBoundingClientRect(), $('tl-scroll')) ? Math.min(...dots) : null
        }
        const blocks = [...document.querySelectorAll<HTMLElement>('#lanes .lane')].filter((el) => el.style.visibility !== 'hidden' && within(el.getBoundingClientRect(), $('tl-scroll')))
        return blocks.length ? Math.min(...blocks.map((el) => {
          const [r, cut] = [el.getBoundingClientRect(), Number(/inset\(0(?:px)? ([\d.]+)px/.exec(el.style.clipPath)?.[1] ?? 0)]
          return toBox(tip, r.left, r.top, r.right - cut, r.bottom)
        })) : null
      }
      if (on.on === 'panel') {
        if (on.panel === 'light') return toRect(tip, $('swatches').children[on.k])
        if (on.panel === 'scenes') return ((el) => (el && within(el.getBoundingClientRect(), $('scene-list')) ? toRect(tip, el) : null))($('scene-list').children[on.k])
        if (on.panel === 'parts') return ((el) => (el && within(el.getBoundingClientRect(), $('part-list')) ? toRect(tip, el) : null))($('part-list').children[on.k])
        const line = document.querySelector<SVGPathElement>('#motion-line')
        if (!rectOf($('motion-curve')) || !line?.getAttribute('d')) return null
        const [m, long] = [line.getScreenCTM()!, line.getTotalLength()]
        return Math.min(...Array.from({ length: 201 }, (_, i) => ((p) => hypot(p.x - tip.x, p.y - tip.y))(line.getPointAtLength((long * i) / 200).matrixTransform(m))))
      }
      if ((on.on as string) === 'home' || (on.on as string) === 'zone') {
        const s = $('stage').getBoundingClientRect()
        const corners = [[s.left, s.top], [s.right, s.top], [s.left, s.bottom], [s.right, s.bottom]].map(([x, y]) => hypot(tip.x - x, tip.y - y))
        const things = [...document.querySelectorAll('#rail [role="tab"], #zoom button, main > [data-tab]:not(.behind) .title')].map((el) => toRect(tip, el)).filter((d) => d !== null)
        return Math.min(...corners, ...things)
      }
      return null // a place of its own that is no thing
    }

    const out: Pointing = { seen: 0, near: 0, gone: 0, worst: 0, misses: [] }
    for (;;) {
      const now = w.kapecutArrows()
      if (!now) break
      for (const a of now.arrows) {
        if (a.how === 'way' || a.step === 'together' || a.on.on === 'dock' || (now.f ?? -1) > to) continue // the way home, its dock and the meeting at the end hold nothing
        const px = off(a.on, a.drawn, a.tip, now.f ?? -1, now.time)
        out.seen++
        if (px === null) out.gone++
        else out.worst = max(out.worst, px)
        if (px !== null && px <= near) out.near++
        else out.misses.push({ f: Math.round(now.f ?? -1), who: MEMBERS[a.who], step: a.step, how: a.how, on: JSON.stringify(a.on), px: px === null ? null : Math.round(px * 10) / 10, tip: [Math.round(a.tip.x), Math.round(a.tip.y)] })
      }
      if ((now.f ?? 0) >= to) break
      w.kapecutCrew.frame(1 / 60)
      await new Promise((r) => setTimeout(r))
    }
    return out
  }, [to, near, MEMBERS] as const)

/** Watches the live arrows from now on; the answer gives what it saw. An arrow is looked at once it is at its place, not on its way. */
export async function watchLive(page: Page) {
  const watch = () => {
    type Box = { l: number; r: number; t: number; b: number }
    type Held = { id: string; x: number; y: number; speed: number; says: string; goal: { x: number; y: number } | null; on: Box | null; thing: Box | null }
    const w = window as unknown as { kapecutCrew: { held(): Held[] } | undefined; kcSaw: unknown[]; kcSeen: number }
    w.kcSaw = JSON.parse(sessionStorage.getItem('kc-saw') ?? '[]')
    w.kcSeen = Number(sessionStorage.getItem('kc-seen') ?? 0)
    addEventListener('pagehide', () => (sessionStorage.setItem('kc-saw', JSON.stringify(w.kcSaw)), sessionStorage.setItem('kc-seen', String(w.kcSeen))))
    const { max, min, hypot, round } = Math
    const look = () => {
      for (const { id, x, y, speed, says, goal, on, thing } of w.kapecutCrew?.held() ?? []) {
        if (!goal || speed > 60 || hypot(x - goal.x, y - goal.y) > 40) continue
        let px = thing && hypot(max(thing.l - x, 0, x - thing.r), max(thing.t - y, 0, y - thing.b))
        // One that is all of the picture is held at its edge: anywhere in it would be no place
        if (thing && on && (thing.r - thing.l) * (thing.b - thing.t) > 0.8 * (on.r - on.l) * (on.b - on.t)) px = max(px!, min(max(0, x - thing.l), max(0, thing.r - x), max(0, y - thing.t), max(0, thing.b - y)))
        w.kcSeen++
        if (px === null || px > 4) w.kcSaw.push({ at: round(performance.now()), who: id, says, px: px === null ? null : round(px * 10) / 10, tip: [round(x), round(y)] })
      }
      requestAnimationFrame(look)
    }
    look()
  }
  await page.addInitScript(watch) // the page loads anew for the first Scene of a film
  await page.evaluate(watch)
}
export type LiveMiss = { at: number; who: string; says: string; px: number | null; tip: [number, number] }
export const sawLive = (page: Page) => page.evaluate(() => ({ seen: (window as unknown as { kcSeen: number }).kcSeen, misses: (window as unknown as { kcSaw: LiveMiss[] }).kcSaw }))
