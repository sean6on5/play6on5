// The difficulty levels (snes-rom-bot.ts), headless. A person's controller is put on the home team to
// bring the bot in for the visitors, then the home team is handed back to the game's own computer
// player, so the box score is the level against the original computer player (home).
// Usage: ROM=<base.sfc> LEAGUE=<league.json> tsx tools/snes-difficulty-test.ts <level> <home> <away> [wait frames]
import fs from 'node:fs'
import { Snes } from '../src/snes.js'
import { buildSnesMatchupRom } from '../src/snes-matchup'
import { withRomBot } from '../src/snes-rom-bot'
import { bootSnesMatchup } from '../src/snes-boot'
import { readSnesBoxScore, isSnesFinal, SnesIceTime } from '../src/snes-boxscore'
import { DEFAULT_LEAGUE, type CpuLevel } from '../src/league'

const [level, H, A, wait = '0', keep = ''] = process.argv.slice(2)
const league = JSON.parse(fs.readFileSync(process.env.LEAGUE!, 'utf8'))
const k = (key: string) => league.teams.findIndex((t: any) => t.league.key === key)
const m = buildSnesMatchupRom(new Uint8Array(fs.readFileSync(process.env.ROM!)), league.teams, { home: k(H), away: k(A), players: 0, settings: DEFAULT_LEAGUE })
const s: any = await Snes.create(new Uint8Array(fs.readFileSync('public/snes9x.wasm')))
s.setSkipVideo(true)
s.load(withRomBot(m.rom, level as CpuLevel))
const boot = await bootSnesMatchup(s, level === 'original' ? 0 : 1)
const at = (a: number) => s.x.sx_sram_ptr() + a
const bot = () => s.sramWord(0xC1D0) === 0x5242
const inited = bot(), side = s.sramWord(0xC1D2)
const t0 = Date.now()
for (let i = 0; i < Number(wait); i++) s.frame()
const ice = new SnesIceTime(), pads = new Map<number, number>()
let lost = 0
for (let f = 0; f < 60000; f++) {
  if (level !== "original" && !keep && s.sramWord(0x7A10) === 0) { s.mem[at(0x7C84)] = 0; s.mem[at(0x79D0)] = 0 }
  if (s.sramWord(0x7A10) !== 0 && level !== "original" && !keep) { s.mem[at(0x7C84)] = 1; s.mem[at(0x79D0)] = 1 }
  s.setPad(0, s.sramWord(0x1A10 + 0x6000) === 1 && f % 60 < 3 ? 8 : 0)
  s.frame(); ice.update(s)
  if (inited && !bot()) lost++
  const p = s.sramWord(0xC1DA); pads.set(p, (pads.get(p) ?? 0) + 1)
  if (isSnesFinal(s)) {
    const x = readSnesBoxScore(s, ice)
    console.log(JSON.stringify({ level, H, A, wait, boot: boot.ok, inited, side, lost, frames: f, kinds: pads.size, home: x.home.goals, away: x.away.goals, hs: x.home.shots, as: x.away.shots, hp: x.home.passesMade + '/' + x.home.passesTried, ap: x.away.passesMade + '/' + x.away.passesTried, secs: Math.round((Date.now() - t0) / 1000) }))
    process.exit(0)
  }
}
console.log(level, H, A, 'no final', boot, 'period', s.sramWord(0x7630), 'clock', s.sramWord(0x7632), 'inter', s.sramWord(0x7A10), 'menu', s.sramWord(0x3476), 'c1', s.sramWord(0x7C84), s.sramWord(0x7C86))
process.exit(0)
