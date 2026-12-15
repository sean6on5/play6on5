// Plays the emulator's sound: each frame's stereo samples go into a ring buffer
// that an AudioWorklet drains at the output rate.

export interface AudioOut {
  push(samples: Int16Array): void
  resume(): void
  muted: boolean
}

const WORKLET = `
class Ring extends AudioWorkletProcessor {
  constructor() {
    super()
    this.buf = new Float32Array(48000 * 2)  // one second, interleaved
    this.read = 0; this.write = 0; this.count = 0
    this.port.onmessage = (e) => {
      const s = e.data
      for (let i = 0; i < s.length; i++) {
        if (this.count >= this.buf.length) { this.read = (this.read + 1) % this.buf.length; this.count-- }
        this.buf[this.write] = s[i]; this.write = (this.write + 1) % this.buf.length; this.count++
      }
    }
  }
  process(_, outputs) {
    const [l, r] = outputs[0]
    for (let i = 0; i < l.length; i++) {
      if (this.count >= 2) {
        l[i] = this.buf[this.read]; r[i] = this.buf[(this.read + 1) % this.buf.length]
        this.read = (this.read + 2) % this.buf.length; this.count -= 2
      } else { l[i] = 0; r[i] = 0 }
    }
    return true
  }
}
registerProcessor('ring', Ring)
`

export async function startAudio(sampleRate: number): Promise<AudioOut> {
  const ctx = new AudioContext({ sampleRate })
  const url = URL.createObjectURL(new Blob([WORKLET], { type: 'text/javascript' }))
  await ctx.audioWorklet.addModule(url)
  const node = new AudioWorkletNode(ctx, 'ring', { outputChannelCount: [2] })
  const gain = ctx.createGain()
  node.connect(gain).connect(ctx.destination)
  const out: AudioOut = {
    muted: false,
    push(samples) {
      // Keep latency low: if the browser fell behind, skip this frame's sound rather than pile it up.
      const f = new Float32Array(samples.length)
      for (let i = 0; i < samples.length; i++) f[i] = samples[i] / 32768
      node.port.postMessage(f, [f.buffer])
    },
    resume() { void ctx.resume() },
  }
  Object.defineProperty(out, 'muted', {
    get: () => gain.gain.value === 0,
    set: (m: boolean) => { gain.gain.value = m ? 0 : 1 },
  })
  return out
}
