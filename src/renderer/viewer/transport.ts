import { frameAt, frameCount } from './project-time'

/** The fastest it plays, either way. */
export const MAX_SPEED = 8

type Options = {
  fps: number
  total: number
  /** The time it opens at: 0 unless given. */
  start?: number
  /** Draws the Frame at time t (the viewer passes Project time). Also the place to refresh labels: it runs on every change. */
  draw: (t: number) => unknown
  /** The stretch it plays again and again, asked on each picture; undefined: it plays to the end. Whole Frames, `end` the time the last one ends. */
  loop?: () => { start: number; end: number } | undefined
  /** It begins to play, at any speed: before the first picture of it. */
  onStart?: () => void
  /** Playback at normal speed forward started at time t, or went on from there (the Audio follows it). At another speed there is no sound. */
  onPlay?: (t: number) => void
  /** It stands still from here, or goes on another way: the time it stands at. */
  onStill?: (t: number) => number
  /** That stopped: another speed, pause, step, scrub, the last Frame or a reload. */
  onStop?: () => void
  /** The film time that leaves the speaker now, undefined without a sound. The picture keeps to it: the sound card has a clock of
   *  its own, and what it says of its delay is not exact. */
  heard?: () => number | undefined
  /** While it plays: the time to go on at in place of t, further on where a stretch of the film is left out. */
  past?: (t: number) => number
  now?: () => number
  raf?: (cb: () => void) => unknown
}

const FAR = 0.5 // seconds: a sound this far off stands still or was moved, so it says nothing about the clock
const CATCH_UP = 0.05 // of the speed at most, which nobody sees
const SETTLE = 0.5 // seconds: slow enough that a jump in what the sound card says does not shake the picture
const STALL = 0.25 // seconds without a picture: the page stood still, so one reading right after says little

/** Play / pause, scrub and Frame step over `total` seconds (the viewer's whole Project). Frame f is at f / fps. */
export function createTransport({ fps, total, start: time = 0, draw, loop = () => undefined, onStart, onPlay, onStill = (t) => t, onStop, heard = () => undefined, past = (t) => t, now = () => performance.now(), raf = requestAnimationFrame }: Options) {
  let run = 0 // bumped on every play / pause so a stale animation frame stops itself
  let speed = 0 // times normal, below 0 backward, 0 paused
  let reloading = false // the Scene page is being replaced; drawing into it now would hit a half-loaded page
  const lastFrame = () => Math.max(0, frameCount(total, fps) - 1)
  const end = () => lastFrame() / fps

  const tr = {
    get playing() {
      return speed !== 0
    },
    get speed() {
      return speed
    },
    /** It plays at the one speed that has sound. */
    get sounds() {
      return speed === 1
    },
    /** Scenes are loading, so a play or a step would do nothing. */
    get reloading() {
      return reloading
    },
    get time() {
      return time
    },
    get frame() {
      return frameAt(time, fps)
    },
    get end() {
      return end()
    },
    /** While Scenes load it is where the film stands once they are there. */
    seek(t: number) {
      if (reloading) return void (time = Math.max(0, t))
      time = Math.min(Math.max(t, 0), end())
      draw(time)
    },
    step(dir: 1 | -1) {
      if (reloading) return
      tr.pause()
      tr.seek(Math.min(Math.max(tr.frame + dir, 0), lastFrame()) / fps)
    },
    pause() {
      if (tr.sounds) onStop?.()
      if (speed) time = onStill(time)
      speed = 0
      run++
    },
    play(at = 1) {
      if (reloading) return
      tr.pause()
      const round = loop()
      const [first, last] = round ? [frameAt(round.start, fps), frameAt(round.end, fps) - 1] : [0, lastFrame()]
      const on = tr.frame
      if (at > 0 ? on > last || (round ? on < first : on === last) : on < first || (round ? on > last : on === first)) time = (at > 0 ? first : last) / fps
      const me = run
      let from = time
      let start = now()
      let shift = 0 // seconds the picture was moved to keep to the sound
      let before = start
      speed = at
      onStart?.()
      if (tr.sounds) onPlay?.(from)
      const tick = () => {
        if (me !== run) return
        const at = now()
        const passed = (at - before) / 1000
        before = at
        let t = from + (speed * (at - start)) / 1000 + shift
        const off = tr.sounds ? (heard() ?? t) - t : 0
        if (Math.abs(off) < FAR && passed < STALL) {
          const by = Math.sign(off) * Math.min(Math.abs(off) * Math.min(1, passed / SETTLE), CATCH_UP * passed)
          shift += by
          t += by
        }
        const skipped = past(t) - t
        shift += skipped
        t += skipped
        const round = loop()
        if (round && (speed > 0 ? t >= round.end : t < round.start)) {
          const length = round.end - round.start
          t = round.start + ((((t - round.start) % length) + length) % length)
          ;[from, start, shift] = [t, now(), 0]
          if (tr.sounds) onPlay?.(t)
        } else if (!round && (speed > 0 ? t >= end() : t <= 0)) tr.pause()
        tr.seek(t)
        if (tr.playing) raf(tick)
      }
      raf(tick)
    },
    /** J and L: plays that way (1 forward, -1 backward), twice as fast when it does so already, up to MAX_SPEED. */
    shuttle(way: 1 | -1) {
      tr.play(Math.sign(speed) === way ? way * Math.min(2 * Math.abs(speed), MAX_SPEED) : way)
    },
    toggle() {
      tr.playing ? tr.pause() : tr.play()
    },
    /** Re-opens at the current time (open draws it), then clamps to the new length. */
    async reload(open: (t: number) => Promise<{ total: number }>) {
      tr.pause()
      reloading = true
      try {
        total = (await open(time)).total
      } finally {
        reloading = false
      }
      tr.seek(time)
    },
  }
  return tr
}
