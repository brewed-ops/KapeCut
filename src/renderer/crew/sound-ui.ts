import { kapecut } from '../bridge'
import { $, errorText } from '../dom'
import { sayInHeader } from '../export/header-line'
import { menusChanged, provide } from '../menus/commands'
import { makeSound, SFX, type Sfx } from './sounds'

/** How loud all of it is together: a Replay build is about as loud as a film, live work is far under it. */
const LOUD = { replay: 1.05, live: 0.2 }
const LIVE_GAP = 1 / 6 // s between two sounds of live work
type How = { gain?: number; rate?: number; pan?: number; /** Seconds from now. */ late?: number }

/**
 * Plays the Crew's sounds (ADR 0026), on the window's own AudioContext once a film is open. They go straight to the speakers,
 * beside the film's sound and never into it, so no Export can hold them.
 */
function createSounds() {
  let context: AudioContext | null = null
  let on = false // until the settings are read
  let hushed = false // a hidden run
  const kept = new Map<Sfx, AudioBuffer>()
  const playing = new Set<AudioBufferSourceNode>()
  let out: { live: GainNode; replay: GainNode; into: AudioNode } | null = null
  let lastLive = -1
  const bus = (context: AudioContext) => {
    if (out) return out
    const limit = new DynamicsCompressorNode(context, { threshold: -11, knee: 4, ratio: 20, attack: 0.001, release: 0.12 })
    const end = new GainNode(context, { gain: 0.84 }) // that node makes up what it takes away
    const soft = new BiquadFilterNode(context, { type: 'lowpass', frequency: 5200, Q: 0.6 }) // nothing sharp
    soft.connect(limit)
    limit.connect(end).connect(context.destination)
    const gain = (gain: number) => {
      const node = new GainNode(context, { gain })
      node.connect(soft)
      return node
    }
    return (out = { live: gain(LOUD.live), replay: gain(LOUD.replay), into: soft })
  }
  const get = (sfx: Sfx) => {
    let buffer = kept.get(sfx)
    if (!buffer) {
      const x = makeSound(sfx, context!.sampleRate)
      buffer = new AudioBuffer({ length: x.length, sampleRate: context!.sampleRate })
      buffer.copyToChannel(x, 0)
      kept.set(sfx, buffer)
    }
    return buffer
  }
  const start = (to: keyof typeof LOUD, sfx: Sfx, { gain = 1, rate = 1, pan = 0, late = 0 }: How) => {
    if (!on || !context || context.state !== 'running') return
    const source = new AudioBufferSourceNode(context, { buffer: get(sfx), playbackRate: rate })
    source.connect(new GainNode(context, { gain })).connect(new StereoPannerNode(context, { pan })).connect(bus(context)[to])
    playing.add(source)
    source.onended = () => playing.delete(source)
    // What is drawn now is seen a Frame later, and what is played now is heard after the sound card's own delay
    source.start(Math.max(context.currentTime, context.currentTime + late + 1.5 / 60 - (context.outputLatency || context.baseLatency || 0)))
  }
  return {
    use(films: AudioContext) {
      if (!hushed) context = films
    },
    /** The switch in the Crew menu. */
    wire(settings: { crewSoundsOff?: true; hushed?: true } | null) {
      on = !settings?.crewSoundsOff
      hushed = !!settings?.hushed
      if (hushed) context = null
      const turn = (now: boolean) => {
        on = now
        if (!on) this.stop()
        menusChanged()
      }
      provide({
        'crew-sounds': {
          run: async () => {
            const was = on
            turn(!was)
            try {
              await kapecut.settings.setSwitch('crewSoundsOff', was)
            } catch (e) {
              turn(was)
              sayInHeader(`Could not save Crew sounds: ${errorText(e)}`)
            }
          },
          checked: () => on,
        },
      })
    },
    /** Makes them one by one, so none is made while something moves. */
    async ready() {
      if (!on || !context) return
      void context.resume().catch(() => {})
      for (const sfx of SFX) {
        if (kept.has(sfx)) continue
        get(sfx)
        await new Promise((r) => setTimeout(r))
      }
    },
    replay: (sfx: Sfx, how: How = {}) => start('replay', sfx, how),
    /** Quiet, and no more than six a second. */
    live(sfx: Sfx, how: How = {}) {
      if (!on || !context) return
      if (context.state !== 'running') return void context.resume().catch(() => {})
      if (context.currentTime - lastLive < LIVE_GAP) return
      lastLive = context.currentTime
      start('live', sfx, how)
    },
    /** Silence: at once, or in some seconds, as the film's own sound comes in. */
    stop(fade = 0) {
      if (!context || !out || !playing.size) return
      const end = context.currentTime + fade
      for (const source of playing) source.stop(end)
      playing.clear()
      if (!fade) return
      out.replay.gain.setValueAtTime(LOUD.replay, context.currentTime)
      out.replay.gain.linearRampToValueAtTime(0, end)
      out.replay = new GainNode(context, { gain: LOUD.replay }) // the next one starts at its own level
      out.replay.connect(out.into)
    },
  }
}
export type Sounds = ReturnType<typeof createSounds>
export const sounds = createSounds()
