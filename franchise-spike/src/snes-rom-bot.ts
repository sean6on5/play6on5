// The difficulty levels of the SNES ROM of 2026-12-27 (Sean 2026-12-31), in the franchise's own base
// ROM. They aren't the game's own computer player made better: a bot plays the computer's team
// through a controller, as a person would (it picks a direction and buttons, and controls the player
// nearest the play), while the game's own computer player skates its team-mates. The levels differ in
// how late it reacts: Easy 8 of its steps, Medium 4, Hard 2, Expert not at all. Original is the game
// without the bot.
// It plays only when one person plays the computer: never in games you watch, never with two people.
//
// Credits (the ROM's own): the SNES ROM bot by the NHL94 Match Viewer project, on McMarkis's SA-1
// build and abdulahmad's disassembly.
//
// Offsets are into the SA-1 base (`NHL 94 SNES Franchise Base.sfc`), whose RAM is laid out as that
// ROM's is. The bot's code keeps its banks ($B9-$BC, empty in the base): its tables point at them.
import { ROM_BOT_BANKS } from './snes-rom-bot-data'
import type { CpuLevel } from './league'

// The ROM's own numbers for its levels, as its Game Setup keeps them (1, Original, turns the bot off).
const LEVEL: Record<CpuLevel, number> = { expert: 0, original: 1, easy: 2, medium: 3, hard: 4 }

// [offset, the base's bytes, the bot's]
const HOOKS: [number, string, string][] = [
  [0x0f83db, '9cd0799cd279', '2280c4b9eaea'],             // the controllers given out: the free one goes to the bot (by way of OURS)
  [0x0f863b, 'a9a0868f023700a9869f', 'a924818f023700a981b9'],   // each step of play: the bot's turn first
  [0x0e995b, 'afcc3440', '22a980b9'],                     // Game Setup: the controller taken back
  [0x0fb4bd, 'af4e3440', '22c280b9'],                     // line changes: the bot's team's made for it, as the computer's
  [0x0fb4d3, 'af4e3440', '22c780b9'],
  [0x0fb513, 'cd867cd0034ccbb5cd887cd0034ccbb5', '22e280b9d00a4ccbb5eaeaeaeaeaeaea'],
  // That ROM's own version of this one leaves a stray byte of the old code behind, which garbles the
  // next instruction; here the old code is replaced whole.
  [0x0f5165, 'b9d079d017add36d', '221081b9b016eaea'],
  [0x0f51a3, '99aa77b9d079', '221a81b9eaea'],
]
// Ours, after the bot's own code in its bank ($B9:C480): the bot's start, then its team's goalie set to
// Manual Control (goaliemode, $7C90 by team), whatever the Goalies setting. The bot can only play its
// goalie that way, and is much weaker without; with Goalies on Auto a person's own goalie stays the
// game's (Sean 2026-12-31: Expert felt easy).
//   jsl $B9800C / lda.l $40C1D0 / cmp #$5242 / bne end / phx / lda.l $40C1D2 / tax / lda #1 / sta.w $7C90,x / plx / end: rtl
const OURS: [number, string] = [0x1cc480, '220c80b9afd0c140c94252d00ddaafd2c140aaa901009d907cfa6b']
// Where the bot reads its level (from Game Setup's line in that ROM, which the base doesn't have).
const LEVEL_READS: [number, string, (n: number) => string][] = [
  [0x1c8041, 'aff0c140', (n) => `a9${n.toString(16).padStart(2, '0')}00ea`],
  [0x1c8088, 'adf0c1', (n) => `a9${n.toString(16).padStart(2, '0')}00`],
]

const hex = (s: string) => Uint8Array.from(s.match(/../g)!, (h) => parseInt(h, 16))
const has = (rom: Uint8Array, at: number, b: Uint8Array) => b.every((v, i) => rom[at + i] === v)

// The ROM with the bot at a level. Throws, changing nothing, when the ROM doesn't have the code (or
// the room) the bot expects.
export function withRomBot(rom: Uint8Array, level: CpuLevel): Uint8Array {
  if (level === 'original') return rom
  const banks = ROM_BOT_BANKS.map(([at, b64]) => [at, Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))] as const)
  for (const [at, from] of HOOKS) if (!has(rom, at, hex(from))) throw new Error(`the ROM's code at ${at.toString(16)} isn't what the difficulty levels expect`)
  for (const [at] of banks) {
    if (at + 0x8000 > rom.length || rom.subarray(at, at + 0x8000).some((v) => v !== 0xff)) throw new Error('no room in the ROM for the difficulty levels')
  }
  const out = rom.slice()
  for (const [at, bytes] of banks) out.set(bytes, at)
  for (const [at, , to] of HOOKS) out.set(hex(to), at)
  out.set(hex(OURS[1]), OURS[0])
  for (const [at, from, to] of LEVEL_READS) {
    if (!has(out, at, hex(from))) throw new Error("the bot's code isn't as expected")
    out.set(hex(to(LEVEL[level])), at)
  }
  // The header's checksum: the sum of every byte, with the checksum's own four counted as 0, 0, $FF, $FF.
  out.set([0xff, 0xff, 0, 0], 0x7fdc)
  let sum = 0
  for (const v of out) sum = (sum + v) & 0xffff
  out.set([~sum & 0xff, (~sum >> 8) & 0xff, sum & 0xff, sum >> 8], 0x7fdc)
  return out
}
