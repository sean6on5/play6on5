// Thin wrapper around snes9x.wasm (snes9x2010 with the SA-1, King of 94's SNES core, built for the
// browser). Works in the browser and in Node. No dependencies. Same shape as gx.js's Genesis, so the
// player can run either.

// libretro's joypad bits.
export const SNES_PAD = {
  B: 1 << 0, Y: 1 << 1, SELECT: 1 << 2, START: 1 << 3,
  UP: 1 << 4, DOWN: 1 << 5, LEFT: 1 << 6, RIGHT: 1 << 7,
  A: 1 << 8, X: 1 << 9, L: 1 << 10, R: 1 << 11,
}

export class Snes {
  static async create(wasmSource) {
    const bytes = wasmSource instanceof Uint8Array || wasmSource instanceof ArrayBuffer
      ? wasmSource
      : await (await fetch(wasmSource)).arrayBuffer()
    let memory
    const js_log = (level, p) => {
      if (!Snes.log) return
      const m = new Uint8Array(memory.buffer); let e = p
      while (m[e]) e++
      Snes.log(level, new TextDecoder().decode(m.subarray(p, e)).trimEnd())
    }
    const { instance } = await WebAssembly.instantiate(bytes, {
      env: { js_log },
      wasi_snapshot_preview1: wasiStubs(() => memory),
    })
    memory = instance.exports.memory
    instance.exports._initialize?.()
    return new Snes(instance.exports)
  }

  constructor(x) {
    this.x = x
    this.frameCount = 0
  }

  get mem() { return new Uint8Array(this.x.memory.buffer) }

  load(rom) {
    const p = this.x.sx_alloc(rom.length)
    this.mem.set(rom, p)
    if (!this.x.sx_load(p, rom.length)) throw new Error('The emulator could not start this ROM.')
    this.frameCount = 0
    this.sampleRate = this.x.sx_sample_rate()
    this.fps = this.x.sx_fps()
  }

  // Widescreen: columns drawn past each edge (64 = 16:9, 384x224), 0 = off. Set before load(); the
  // ROM needs the widescreen edits (snes-widescreen.ts) for the picture to make sense.
  setWidescreen(cols) { this.x.sx_set_widescreen?.(cols) }
  // Widescreen scorebug: from line y down, the HUD layer (BG1) left of x moves to the left edge and
  // the rest to the right edge, on lines where the picture is widened (play, not menus). 0 = off.
  setWidescreenHud(y, split = 128) { this.x.sx_set_widescreen_hud?.(y, split) }

  setPad(port, mask) { this.x.sx_set_pad(port, mask) }
  setSkipVideo(on) { this.x.sx_set_skip_video(on ? 1 : 0) }
  frame() { this.x.sx_frame(); this.frameCount++ }

  // RGB565 frame -> RGBA.
  video(out) {
    const w = this.x.sx_video_w(), h = this.x.sx_video_h(), pitch = this.x.sx_video_pitch()
    const src = new Uint16Array(this.x.memory.buffer, this.x.sx_video_ptr(), (pitch / 2) * h)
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

  audio() {
    const n = this.x.sx_audio_frames()
    return new Int16Array(this.x.memory.buffer, this.x.sx_audio_ptr(), n * 2)
  }

  // Work RAM: $7E0000-$7FFFFF (and its mirror at $0000-$1FFF in banks $00-$3F). Little-endian words.
  ramByte(addr) {
    const a = addr >= 0x7e0000 ? addr - 0x7e0000 : addr & 0x1fff
    return this.mem[this.x.sx_ram_ptr() + a]
  }
  ramWord(addr) { return this.ramByte(addr) | (this.ramByte(addr + 1) << 8) }
  writeRamByte(addr, v) {
    const a = addr >= 0x7e0000 ? addr - 0x7e0000 : addr & 0x1fff
    this.mem[this.x.sx_ram_ptr() + a] = v
  }
  ram() { return this.mem.slice(this.x.sx_ram_ptr(), this.x.sx_ram_ptr() + 0x20000) }
  // The cartridge's RAM (the SA-1's BW-RAM).
  sram() { const n = this.x.sx_sram_size(); return n ? this.mem.slice(this.x.sx_sram_ptr(), this.x.sx_sram_ptr() + n) : new Uint8Array(0) }
  sramByte(offset) { return this.mem[this.x.sx_sram_ptr() + offset] }
  sramWord(offset) { return this.sramByte(offset) | (this.sramByte(offset + 1) << 8) }
  setSramWord(offset, v) { const p = this.x.sx_sram_ptr() + offset; this.mem[p] = v & 0xff; this.mem[p + 1] = (v >> 8) & 0xff }

  saveState() {
    const n = this.x.sx_state_size(), p = this.x.sx_alloc(n)
    try {
      if (!this.x.sx_save_state(p, n)) throw new Error('Could not save state.')
      return this.mem.slice(p, p + n)
    } finally { this.x.sx_free(p) }
  }

  loadState(state) {
    const p = this.x.sx_alloc(state.length)
    try {
      this.mem.set(state, p)
      if (!this.x.sx_load_state(p, state.length)) throw new Error('Could not load state.')
    } finally { this.x.sx_free(p) }
  }
}

// The few WASI calls the C library makes, answered with nothing (no files, no clock beyond zero).
function wasiStubs(memory) {
  const view = () => new DataView(memory().buffer)
  return new Proxy({
    fd_write: (fd, iovs, n, written) => {
      let total = 0
      for (let i = 0; i < n; i++) total += view().getUint32(iovs + i * 8 + 4, true)
      view().setUint32(written, total, true)
      return 0
    },
    clock_time_get: (_id, _prec, out) => { view().setBigUint64(out, BigInt(Math.round(performance.now() * 1e6)), true); return 0 },
    random_get: (buf, len) => { const m = new Uint8Array(memory().buffer, buf, len); for (let i = 0; i < len; i++) m[i] = (Math.random() * 256) | 0; return 0 },
    environ_sizes_get: (c, s) => { view().setUint32(c, 0, true); view().setUint32(s, 0, true); return 0 },
    args_sizes_get: (c, s) => { view().setUint32(c, 0, true); view().setUint32(s, 0, true); return 0 },
    fd_prestat_get: () => 8,
    proc_exit: (code) => { throw new Error(`exit ${code}`) },
  }, { get: (t, k) => t[k] ?? (() => 52) })   // anything else: ENOSYS
}
