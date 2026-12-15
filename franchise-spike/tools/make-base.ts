// Makes the franchise's base ROM from the NHL 2026 mod: Sean's hacks on, every other hack NOSE4Web
// can read put back to the original game's value, then the two hacks NOSE4Web can't reach in this
// mod (where the mod has code of its own) fitted by hand. Usage: tsx tools/make-base.ts <mod.bin> <out.bin> [this_one.bin]
import fs from 'node:fs'
import { buildRom, openRom } from '../../NOSE4Web Source/src/core/rom'
import { applyHacks, detectHacks, NO_HACKS, type HackChoices } from '../../NOSE4Web Source/src/core/hacks'
import { openBaseRom } from '../src/matchup-rom'

export const WANTED: Partial<HackChoices> = {
  bodychecks: 'on', secondAssist: true, oneTimerAssist: true, regainAssist: true, plusMinus: true,
  threeStars: 'linesOn', checkFix: 'all120', aggressionFix: true, ppPkFix: true, comebackFix: true,
  passFix: true, openNetFix: true, repeatCheckFix: true, fighting: 'on', faceoffFix: true, runawayFix: true,
  penaltyShotTableFix: true, penaltyShotFixes: true, goaliePullFix: true, centreDefenceFix: true,
  stickShots: true, referees: 'lenient', bCheckPenaltiesOff: 'asPenaltiesOn', giveaways: true,
  blockedShots: true, timeOnIce: true, greenFan: true, organResume: true,   // not Clockwise's sprite edit: it clashes with the mod's own sprites
}
const [modPath, outPath, refPath] = process.argv.slice(2)
const mod = openBaseRom(new Uint8Array(fs.readFileSync(modPath)))
const before = detectHacks(mod.bytes)

// NOSE4Web puts new code in a 3 MB fighting ROM only below $1F9A00, where this mod has no room.
// Between the mod's last data there ($1F9B89) and its own code at $1FF000 is 21 KB of unused
// space, still below 2 MB (past 2 MB the cartridge's save memory can be switched in). So NOSE4Web
// works on a 2 MB copy with the mod's block at $1FF000 set aside, which makes that space the end
// of the ROM; then the block and the mod's data past 2 MB go back.
const TOP = 0x1ff000, TWO_MB = 0x200000
const full = mod.bytes
const topBlock = full.slice(TOP, TWO_MB), past = full.slice(TWO_MB)
const work = full.slice(0, TWO_MB); work.fill(0xff, TOP)
let p = openRom(work)
const here = detectHacks(p.bytes)
// Parts NOSE4Web can't read in the mod are left as the mod has them (its fighting among them).
const keep = Object.fromEntries([...before.unknown, 'fighting'].map((k) => [k, (here.choices as any)[k]]))
const wanted = { ...NO_HACKS, ...WANTED, ...keep } as HackChoices
p = applyHacks(p, wanted)
const built = buildRom(p)
if (built.length !== TWO_MB) throw new Error(`the working copy grew to ${built.length}`)
if (!built.subarray(TOP).every((b) => b === 0xff)) throw new Error('NOSE4Web put code where the mod keeps its own')
const rom = new Uint8Array(full.length)
rom.set(built); rom.set(topBlock, TOP); rom.set(past, TWO_MB)
// The header's ROM end, as the mod has it, and the checksum over the whole ROM.
rom.set(full.slice(0x1a0, 0x1a8), 0x1a0)

// Three stars: the mod has an earlier improved version in the same place; NOSE4Web's "for line
// changes on" one (from a ROM NOSE4Web made) is the same length.
const STARS_AT = 0x1867e, STARS_END = 0x1871c
const ref = refPath ? new Uint8Array(fs.readFileSync(refPath)) : null
if (ref && detectHacks(openRom(ref).bytes).choices.threeStars === 'linesOn' && rom[STARS_END] === 0x48 && ref[STARS_END] === 0x48) rom.set(ref.slice(STARS_AT, STARS_END), STARS_AT)
else throw new Error('three stars: reference ROM missing or the code is not where expected')

// Aggression fix: the mod stores the aggression, then jumps to its own fighting code (at $1FF002),
// which starts with the original game's andi.b #$F (the bug). NOSE4Web's fix (clamp, halve, store)
// goes in before the jump, and the mod's andi.b becomes the store.
const hex = (s: string) => Uint8Array.from(s.replace(/\s/g, '').match(/../g)!.map((b) => parseInt(b, 16)))
const is = (at: number, s: string) => hex(s).every((b, i) => rom[at + i] === b)
if (is(0x15d78, '1743 0073 4ef9 001f f002 4e75') && is(0x1ff002, '022b 000f 0073') && is(0x15d84, '4a03 6a00')) {
  rom.set(hex('6100 000a e20b 4ef9 001f f002'), 0x15d78)
  rom.set(hex('1743 0073 4e71'), 0x1ff002)
} else throw new Error('aggression: the mod code is not as expected')

let sum = 0
for (let i = 0x200; i + 1 < rom.length; i += 2) sum = (sum + ((rom[i] << 8) | rom[i + 1])) & 0xffff
rom[0x18e] = sum >> 8; rom[0x18f] = sum & 0xff
fs.writeFileSync(outPath, rom)
const after = detectHacks(openBaseRom(rom).bytes)
const ch = after.choices as any
const off = Object.entries(WANTED).filter(([k, v]) => JSON.stringify(ch[k]) !== JSON.stringify(v))
console.log('changed from the mod:', Object.keys(NO_HACKS).filter((k) => JSON.stringify((before.choices as any)[k]) !== JSON.stringify(ch[k])).map((k) => `${k} ${JSON.stringify((before.choices as any)[k])}→${JSON.stringify(ch[k])}`).join(', '))
console.log('not as wanted (per NOSE4Web):', off.map(([k]) => `${k}=${JSON.stringify(ch[k])}`).join(' ') || 'none', '| unknown:', JSON.stringify(after.unknown))
console.log('others not original:', Object.keys(NO_HACKS).filter((k) => !(k in WANTED) && JSON.stringify((NO_HACKS as any)[k]) !== JSON.stringify(ch[k])).map((k) => `${k}=${JSON.stringify(ch[k])}`).join(' ') || 'none')
console.log('size', rom.length)
