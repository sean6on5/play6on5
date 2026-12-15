// Thin wrapper around gpgx.wasm (Genesis Plus GX built for the browser).
// Works in the browser and in Node. No dependencies.

export const PAD = {
  B: 1 << 0, // Genesis B
  A: 1 << 1, // Genesis A   (libretro Y)
  START: 1 << 3,
  UP: 1 << 4, DOWN: 1 << 5, LEFT: 1 << 6, RIGHT: 1 << 7,
  C: 1 << 8, // Genesis C   (libretro A)
  MODE: 1 << 2,
}

export class Genesis {
  static async create(wasmSource) {
    const bytes = wasmSource instanceof Uint8Array || wasmSource instanceof ArrayBuffer
      ? wasmSource
      : await (await fetch(wasmSource)).arrayBuffer()
    let memory
    const js_log = (level, p) => {
      if (!Genesis.log) return
      const m = new Uint8Array(memory.buffer); let e = p
      while (m[e]) e++
      Genesis.log(level, new TextDecoder().decode(m.subarray(p, e)).trimEnd())
    }
    const { instance } = await WebAssembly.instantiate(bytes, { env: { js_log } })
    memory = instance.exports.memory
    instance.exports._initialize?.()
    return new Genesis(instance.exports)
  }

  constructor(x) {
    this.x = x
    this.frameCount = 0
  }

  get mem() { return new Uint8Array(this.x.memory.buffer) }

  load(rom) {
    const p = this.x.gx_alloc(rom.length)
    this.mem.set(rom, p)
    if (!this.x.gx_load(p, rom.length)) throw new Error('The emulator could not start this ROM.')
    this.frameCount = 0
    this.sampleRate = this.x.gx_sample_rate()
    this.fps = this.x.gx_fps()
  }

  setPad(port, mask) { this.x.gx_set_pad(port, mask) }

  // Emulate without drawing (for headless runs); the game plays exactly the same.
  setSkipVideo(on) { this.x.gx_set_skip_video?.(on ? 1 : 0) }

  frame() { this.x.gx_frame(); this.frameCount++ }

  // RGB565 frame -> RGBA into the given ImageData-like buffer (or a new one).
  video(out) {
    const w = this.x.gx_video_w(), h = this.x.gx_video_h(), pitch = this.x.gx_video_pitch()
    const src = new Uint16Array(this.x.memory.buffer, this.x.gx_video_ptr(), (pitch / 2) * h)
    if (!out || out.width !== w || out.height !== h) out = { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }
    const d = out.data, stride = pitch / 2
    for (let y = 0, o = 0; y < h; y++) {
      for (let x = 0; x < w; x++, o += 4) {
        const c = src[y * stride + x]
        d[o] = ((c >> 11) & 31) * 255 / 31
        d[o + 1] = ((c >> 5) & 63) * 255 / 63
        d[o + 2] = (c & 31) * 255 / 31
        d[o + 3] = 255
      }
    }
    return out
  }

  // Interleaved stereo int16 samples from the last frame.
  audio() {
    const n = this.x.gx_audio_frames()
    return new Int16Array(this.x.memory.buffer, this.x.gx_audio_ptr(), n * 2)
  }

  // 68000 address space $FF0000-$FFFFFF. The core keeps RAM word-swapped.
  ramByte(addr) { return this.mem[this.x.gx_ram_ptr() + ((addr & 0xffff) ^ 1)] }
  ramWord(addr) { return (this.ramByte(addr) << 8) | this.ramByte(addr + 1) }
  ramLong(addr) { return ((this.ramWord(addr) << 16) | this.ramWord(addr + 2)) >>> 0 }
  writeRamByte(addr, v) { this.mem[this.x.gx_ram_ptr() + ((addr & 0xffff) ^ 1)] = v }
  // 64 KB of RAM in console order (big-endian, as the game sees it).
  ram() {
    const base = this.x.gx_ram_ptr(), m = this.mem, out = new Uint8Array(0x10000)
    for (let i = 0; i < 0x10000; i++) out[i] = m[base + (i ^ 1)]
    return out
  }

  saveState() {
    const n = this.x.gx_state_size(), p = this.x.gx_alloc(n)
    try {
      if (!this.x.gx_save_state(p, n)) throw new Error('Could not save state.')
      return this.mem.slice(p, p + n)
    } finally { this.x.gx_free(p) }
  }

  loadState(state) {
    const p = this.x.gx_alloc(state.length)
    try {
      this.mem.set(state, p)
      if (!this.x.gx_load_state(p, state.length)) throw new Error('Could not load state.')
    } finally { this.x.gx_free(p) }
  }
}
