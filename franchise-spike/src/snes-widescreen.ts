// Widescreen NHL '94 (Sean 2026-12-14): the game shown 16:9, 384x224, the whole rink across.
// Two halves: these ROM edits, and the emulator drawing 64 columns past each edge (Snes.setWidescreen,
// core-build/snes9x-widescreen.patch). Neither changes how a game plays: the same game with it on and
// off leaves the same RAM, frame for frame.
//
// The ROM edits (offsets in the SA-1 base, `NHL 94 SNES Franchise Base.sfc`; names from abdulahmad's
// NHL94SNES disassembly, credited in the project's Widescreen/README.md):
// - the camera never pans sideways on screen: every rendering read of the camera x (Hpos, $40:6CEB)
//   reads 0 (updatescroll, find3d, the bench, the off-screen arrows, two SA-1 sprite routines), so the
//   rink's 384 px are always all in view; the game's own camera (and what the AI reads) is unchanged;
// - find3d and DrawSprite/DrawSpritePieces keep objects and sprites out to x -80..319 (was -16..255),
//   through two routines in bank $80's free space ($80:E9A0) that keep the old window in the
//   sideways-rink views (pause menu, intermissions), which are 256 px pictures;
// - the OAM X high bit comes from bit 8 of x, not its sign, so sprites at 256-319 land on the right;
// - the off-screen arrows for controlled players sit at the new edges.
// Each edit is checked against the bytes it replaces; a ROM that doesn't match is left as it is.
const EDITS: [number, string, string][] = [
  [0x0032c4, 'c900011078c9f0ff3073', '22a0e980b077eaeaeaea'],
  [0x0032eb, 'a52110', '462190'],
  [0x0033a3, 'c900011078c9f0ff3073', '22a0e980b077eaeaeaea'],
  [0x0033ca, 'a52110', '462190'],
  [0x0034a6, 'c900011078c9f0ff3073', '22a0e980b077eaeaeaea'],
  [0x0034cd, 'a52110', '462190'],
  [0x0069a0, 'ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff', '48afda7540d00d68c940011014c9b0ff300f186b68c900011007c9f0ff3002186b386b48afda7540d00d68c9d1001014c92fff300f186b68c991001007c96fff3002186b386b'],
  [0x0da0e7, 'adeb6c', 'a90000'],
  [0x0da245, 'edeb6c', 'e90000'],
  [0x0da287, 'edeb6c', 'e90000'],
  [0x0dc0b1, 'edeb6c', 'e90000'],
  [0x0dc0c0, 'c96fff302fc99100102a', '22c3e980b02eeaeaeaea'],
  [0x0e21c4, 'edeb6c', 'e90000'],
  [0x0fbc50, 'edeb6c', 'e90000'],
  [0x0fbc62, '74', 'b4'],
  [0x0fbc6e, '8d', '4d'],
  [0x0fbcdd, '74', 'b4'],
  [0x0fbce5, '74', 'b4'],
  [0x0fbced, '74', 'b4'],
  [0x0fbcfd, '8c', '4c'],
  [0x0fbd05, '8c', '4c'],
  [0x0fbd0d, '8c', '4c'],
  [0x0fbd1a, 'adeb6c', 'a90000'],
]

export const SNES_WIDESCREEN_COLUMNS = 64
// The HUD boxes (clock and score boxes, line change boxes, the faceoff box: text-layer tiles) pulled
// out to the corners during play (Sean 2026-12-14/15): the emulator cuts the HUD layer into its boxes;
// a box wholly left of the middle goes to the left edge, one wholly right of it to the right edge, and
// one across the middle stays put. 1 = from the top line down.
export const SNES_WIDESCREEN_HUD_LINE = 1

// The ROM with the widescreen edits, or null if it doesn't have the code they expect.
export function withSnesWidescreen(rom: Uint8Array): Uint8Array | null {
  const hex = (s: string) => Uint8Array.from(s.match(/../g)!, (h) => parseInt(h, 16))
  for (const [at, from] of EDITS) {
    const f = hex(from)
    if (at + f.length > rom.length) return null
    for (let i = 0; i < f.length; i++) if (rom[at + i] !== f[i]) return null
  }
  const out = rom.slice()
  for (const [at, , to] of EDITS) out.set(hex(to), at)
  return out
}

// The player's choice, on this device (Sean 2026-12-14: on unless turned off).
const KEY = 'nhl94-franchise.widescreen'
export function widescreenOn(): boolean {
  try { return localStorage.getItem(KEY) !== '0' } catch { return true }
}
export function setWidescreenOn(on: boolean) {
  try { localStorage.setItem(KEY, on ? '1' : '0') } catch { /* not kept */ }
}
