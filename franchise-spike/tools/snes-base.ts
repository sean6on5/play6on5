// Makes the franchise's SNES base ROM: nhl94_2026.sfc with the project's recommended hacks applied by
// NOSE4Web (~/src/nose-new). Every other hack stays as the ROM has it.
// Usage: tsx tools/snes-base.ts <nhl94_2026.sfc> <out.sfc>
import fs from 'node:fs'
import { openRom, buildRom } from '../../../src/nose-new/src/core/rom'
import { applySnesHacks, detectSnesHacks, SNES_HACK_TITLES, type SnesHack } from '../../../src/nose-new/src/core/sneshacks'
import { RECOMMENDED_SNES_HACKS } from '../src/snes-hacks'

// The project's recommended hacks (src/snes-hacks.ts), and off: ones that can't be on with them.
export const SNES_WANTED: SnesHack[] = RECOMMENDED_SNES_HACKS
const SNES_OFF: SnesHack[] = ['showMaxBoost']
const [src, out] = process.argv.slice(2)
const original = new Uint8Array(fs.readFileSync(src))
const p = openRom(original)
const before = detectSnesHacks(p.bytes)
const rom = buildRom(applySnesHacks(p, { ...Object.fromEntries(SNES_OFF.map((h) => [h, false])), ...Object.fromEntries(SNES_WANTED.map((h) => [h, true])) }))
const after = detectSnesHacks(openRom(rom).bytes)
const all = Object.keys(SNES_HACK_TITLES) as SnesHack[]
const notOn = SNES_WANTED.filter((h) => after.choices[h] !== true)
const others = all.filter((h) => !SNES_WANTED.includes(h) && !SNES_OFF.includes(h) && before.choices[h] !== after.choices[h])
const amounts = Object.keys(after.amounts).filter((k) => (before.amounts as any)[k] !== (after.amounts as any)[k])
console.log('asked for', SNES_WANTED.length, '| not on afterwards:', notOn.map((h) => SNES_HACK_TITLES[h]).join('; ') || 'none')
console.log('others changed:', others.map((h) => `${h} ${before.choices[h]}→${after.choices[h]}`).join(' ') || 'none', '| amounts changed:', amounts.join(' ') || 'none')
console.log('unknown before:', before.unknown.join(' '), '| after:', after.unknown.join(' '))
console.log('size', original.length, '→', rom.length, '| title', JSON.stringify(String.fromCharCode(...rom.slice(0x7fc0, 0x7fd5))))
fs.writeFileSync(out, rom)
