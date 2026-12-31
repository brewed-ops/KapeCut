// Keeps the peaks of a film with a sound louder than it was recorded under full (ADR 0031), as the Export's alimiter does (LIMIT in src/main/mix.ts):
// it sees each peak ATTACK ahead, is quiet enough by then in an even ramp, and is back after RELEASE.
const [LEVEL, ATTACK, RELEASE] = [0.95, 0.005, 0.05]
class Limiter extends AudioWorkletProcessor {
  constructor() {
    super()
    this.ahead = Math.round(sampleRate * ATTACK)
    this.ring = [0, 1].map(() => new Float32Array(this.ahead))
    this.n = 0
    this.gain = 1
    this.back = 0 // what the gain gains with each sample
    this.peaks = [] // still to come: [sample, the gain it needs]
  }
  process([input], [output]) {
    const [left, right = left] = input
    for (let i = 0; i < output[0].length; i++, this.n++) {
      const now = [left?.[i] ?? 0, right?.[i] ?? 0]
      const top = Math.max(Math.abs(now[0]), Math.abs(now[1]))
      if (top > LEVEL) this.peaks.push([this.n + this.ahead, LEVEL / top])
      if (this.peaks.length) {
        let step = this.back
        for (const [at, need] of this.peaks) step = Math.min(step, (need - this.gain) / (at - this.n + 1))
        this.gain += step
        if (this.peaks[0][0] <= this.n) this.peaks.shift()
        this.back = (1 - this.gain) / (sampleRate * RELEASE)
      } else this.gain = Math.min(1, this.gain + this.back)
      const at = this.n % this.ahead
      for (const c of [0, 1]) {
        const out = this.ring[c][at] * this.gain
        this.ring[c][at] = now[c]
        if (output[c]) output[c][i] = Math.max(-1, Math.min(1, out))
      }
    }
    return true
  }
}
registerProcessor('kc-limiter', Limiter)
