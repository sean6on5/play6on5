// Every NHL 94 SNES ROM a player loads becomes the franchise's base ROM (McMarkis's SA-1 build with
// the project's hacks, "NHL 94 SNES Franchise Base.sfc"): the game builds every ROM from it, and
// other versions of the game don't have the code and data it expects. The original game (USA) is
// patched to it with public/patches/nhl94-snes-usa-to-franchise-base.bps; the base itself is used
// as it is. No ROM is ever shipped: the patch only works on the original game's own bytes.

export const BASE_CRC = 0xaf6440e8          // NHL 94 SNES Franchise Base.sfc (SHA-1 97f7820c…)
export const STOCK_CRC = 0x42212a77         // NHL '94 (USA), the original cartridge
const PATCH_URL = 'patches/nhl94-snes-usa-to-franchise-base.bps'

let table: Uint32Array | null = null
export function crc32(b: Uint8Array): number {
  if (!table) {
    table = new Uint32Array(256)
    for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; table[n] = c >>> 0 }
  }
  let c = 0xffffffff
  for (let i = 0; i < b.length; i++) c = table[(c ^ b[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

// Applies a BPS patch (byuu's format) to source; checks the source, target and patch checksums.
export function applyBps(source: Uint8Array, patch: Uint8Array): Uint8Array {
  const u32 = (at: number) => (patch[at] | patch[at + 1] << 8 | patch[at + 2] << 16 | patch[at + 3] << 24) >>> 0
  if (String.fromCharCode(...patch.subarray(0, 4)) !== 'BPS1') throw new Error('not a BPS patch')
  const end = patch.length - 12
  if (crc32(patch.subarray(0, patch.length - 4)) !== u32(patch.length - 4)) throw new Error('the patch is damaged')
  if (crc32(source) !== u32(end)) throw new Error("the patch doesn't fit this ROM")
  let i = 4
  const num = () => { let d = 0, sh = 1; for (;;) { const x = patch[i++]; d += (x & 0x7f) * sh; if (x & 0x80) return d; sh *= 128; d += sh } }
  const sourceSize = num(), targetSize = num(), metaSize = num(); i += metaSize
  if (sourceSize !== source.length) throw new Error("the patch doesn't fit this ROM")
  const t = new Uint8Array(targetSize)
  let out = 0, so = 0, to = 0
  while (i < end) {
    const d = num(), len = Math.floor(d / 4) + 1
    switch (d & 3) {
      case 0: t.set(source.subarray(out, out + len), out); out += len; break
      case 1: t.set(patch.subarray(i, i + len), out); i += len; out += len; break
      case 2: { const v = num(); so += (v & 1 ? -1 : 1) * Math.floor(v / 2); t.set(source.subarray(so, so + len), out); so += len; out += len; break }
      default: { const v = num(); to += (v & 1 ? -1 : 1) * Math.floor(v / 2); for (let k = 0; k < len; k++) t[out++] = t[to++] }
    }
  }
  if (out !== targetSize || crc32(t) !== u32(end + 4)) throw new Error('patching went wrong')
  return t
}

export type BaseResult = { bytes: Uint8Array; patched: boolean }

// The franchise base from a loaded ROM: the base as it is, the original game patched; anything else
// is turned away with a message saying which ROM to use.
export async function toFranchiseBase(rom: Uint8Array): Promise<BaseResult> {
  // A copier header (512 bytes in front, common on .smc files) is dropped.
  const bytes = rom.length % 1024 === 512 ? rom.slice(512) : rom
  const crc = crc32(bytes)
  if (crc === BASE_CRC) return { bytes, patched: false }
  if (crc !== STOCK_CRC) {
    throw new Error("This isn't a ROM the app can use. Choose the original NHL '94 for the SNES (USA, 1 MB): the app turns it into its own base ROM.")
  }
  const res = await fetch(PATCH_URL)
  if (!res.ok) throw new Error(`Couldn't get the patch for this ROM (${res.status}). Try again.`)
  return { bytes: applyBps(bytes, new Uint8Array(await res.arrayBuffer())), patched: true }
}
