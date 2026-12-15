import fs from 'node:fs'
import { PNG } from 'pngjs'
let otN = 0, shot = false
import { Snes } from '../src/snes.js'
import { buildSnesMatchupRom } from '../src/snes-matchup'
import { bootSnesMatchup } from '../src/snes-boot'
import { isSnesFinal } from '../src/snes-boxscore'
import { DEFAULT_LEAGUE } from '../src/league'
import { detectSnesHacks } from '../../NOSE4Web Source/src/core/sneshacks'
const base = new Uint8Array(fs.readFileSync('../NHL 94 SNES Franchise Base.sfc'))
const lg = JSON.parse(fs.readFileSync('../SNES 2025-26 League/nhl94snes_2025-26_league.json', 'utf8'))
const mode = process.argv[2], wait = Number(process.argv[3] ?? 0)
const m = buildSnesMatchupRom(base, lg.teams, { home: 0, away: 1, players: 2, settings: { ...DEFAULT_LEAGUE, periodLength: 0 }, threeOnThree: mode === '3', fourOnFour: mode === '4', playoff: process.env.PO === '1' } as any)
console.log(mode, 'notes', m.notes, 'amount', detectSnesHacks(m.rom).amounts?.threeOnThree)
const s: any = await Snes.create(new Uint8Array(fs.readFileSync('public/snes9x.wasm')))
s.load(m.rom); s.setSkipVideo(true)
const boot = await bootSnesMatchup(s, 2); if (!boot.ok) throw new Error(boot.note)
for (let i = 0; i < wait; i++) s.frame()
const sp = s.x.sx_sram_ptr()
const w = (o: number, v: number) => { s.mem[sp + o] = v & 255; s.mem[sp + o + 1] = v >> 8 }
const seen = new Map<string, number>()
for (let f = 0; f < 600000; f++) {
  s.setPad(0, s.sramWord(0x1A10 + 0x6000) === 1 && f % 60 < 3 ? 8 : 0)
  s.frame()
  const per = s.sramWord(0x7630)
  if (per === 2 && process.env.FORCE) { w(0x778E + 0x34, s.sramWord(0x778E)) }
  if (per === 3 && f % 30 === 0) { const k = `${s.sramWord(0x77A6)}v${s.sramWord(0x77A8)}`; seen.set(k, (seen.get(k) ?? 0) + 1) }
  if (f % 3000 === 0 && process.env.DBG) console.log(f, 'per', per, 'clock', s.sramWord(0x7632), s.sramWord(0x778E), s.sramWord(0x77C2));
  if (per === 3 && s.sramWord(0x7632) > 0) otN++
  if (otN === 900 && !shot) { shot = true; s.setSkipVideo(false); s.frame(); const v = s.video(); const png = new PNG({ width: v.width, height: v.height }); for (let i = 0; i < v.width * v.height; i++) { png.data[i*4] = v.data[i*4]; png.data[i*4+1] = v.data[i*4+1]; png.data[i*4+2] = v.data[i*4+2]; png.data[i*4+3] = 255 } fs.writeFileSync(`/tmp/ot-${mode}.png`, PNG.sync.write(png)); s.setSkipVideo(true); console.log('shot', v.width, v.height, `${s.sramWord(0x77A6)}v${s.sramWord(0x77A8)}`) }
  if (isSnesFinal(s)) { console.log('final', s.sramWord(0x778E), s.sramWord(0x77C2), 'frames', f); break }
}
console.log('OT tmap home v visitors (samples):', Object.fromEntries(seen))
