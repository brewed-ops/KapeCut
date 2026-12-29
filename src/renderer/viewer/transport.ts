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
  /** Playback at normal speed forward started at time t, or went on from there (the Audio follows it). At another speed there is no sound. */
  onPlay?: (t: number) => void
  /** That stopped: another speed, pause, step, scrub, the last Frame or a reload. */
  onStop?: () => void
  now?: () => number
  raf?: (cb: () => void) => unknown
}

/** Play / pause, scrub and Frame step over `total` seconds (the viewer's whole Project). Frame f is at f / fps. */
export function createTransport({ fps, total, start: time = 0, draw, loop = () => undefined, onPlay, onStop, now = () => performance.now(), raf = requestAnimationFrame }: Options) {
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
    /** Scenes are loading, so a seek or a play would do nothing. */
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
    seek(t: number) {
      if (reloading) return
      time = Math.min(Math.max(t, 0), end())
      draw(time)
    },
    step(dir: 1 | -1) {
      tr.pause()
      tr.seek(Math.min(Math.max(tr.frame + dir, 0), lastFrame()) / fps)
    },
    pause() {
      if (tr.sounds) onStop?.()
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
      speed = at
      if (tr.sounds) onPlay?.(from)
      const tick = () => {
        if (me !== run) return
        let t = from + (speed * (now() - start)) / 1000
        const round = loop()
        if (round && (speed > 0 ? t >= round.end : t < round.start)) {
          const length = round.end - round.start
          t = round.start + ((((t - round.start) % length) + length) % length)
          ;[from, start] = [t, now()]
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
