// Reads an NHL 94 (SNES) box score out of the game's memory, in the same shape as boxscore.ts's
// Genesis one. Addresses from the SNES disassembly's RAM map (github.com/abdulahmad/NHL94SNES,
// src/ram94s.asm). McMarkis's SA-1 build keeps the game's variables in the cartridge's BW-RAM: the
// original's $0000-$1FFF at BW-RAM $6000-$7FFF, and its $7E2000-$7E3FFF at BW-RAM $2000-$3FFF.
import type { BoxScore, Goal, PlayerLine, TeamLine } from './boxscore'

export interface SnesEmu { sramByte(offset: number): number; sramWord(offset: number): number }

// Where the original game's address is in BW-RAM.
const bw = (a: number) => (a < 0x2000 ? a + 0x6000 : a & 0xffff)

export const SNES_RAM = {
  GSP: 0x1630,            // period: 0-2 regulation, 3 overtime, 4 the final
  CLOCK: 0x1632,          // seconds left in the period
  GMODE: 0x15D4,          // game mode flags
  INTERMISSION: 0x1A10,   // 1 during an intermission
  SFLAGS: 0x15D8,         // bit 0: paused
  GOALIE: 0x17AA,         // each team's goalie in the game (home, away), from 0; $FFxx: pulled
  TEAM: 0x1CE0,           // ROM team place of each team struct (home, away)
  SCORE_SUM_BYTES: 0x7E313A, SCORE_SUM: 0x7E313C,
  PLAYER_STATE: 0x1852,   // per roster player (home 26, then away 26): $FFFF on the ice
  PAUSE_MENU: 0x7E3476,   // pausemenuon: $FFFF while the pause menu is up
  SHOOTOUT_MODE: 0x1D81,  // 1 while the Shootout play mode's shootout runs, 0 once decided
  SHOOTOUT_ROUND: 0x1D85, // its round, from 1 (the score is the teams' goals word)
}

// Team words: home at the address, the visitors two bytes on.
const TEAM_WORDS = {
  shots: 0x177A, ppGoals: 0x1742, powerPlays: 0x1746, penalties: 0x174A, pim: 0x174E, attackZoneSecs: 0x1752,
  goals: 0x178E, faceoffsWon: 0x1792, checks: 0x17B6, passesTried: 0x17BE, passesMade: 0x17BA,
  shGoals: 0x1762, breakaways: 0x17C2, breakawayGoals: 0x17C6, oneTimers: 0x17D6, oneTimerGoals: 0x17DA,
  penaltyShots: 0x17CA, penaltyShotGoals: 0x17CE,
}
// Player bytes: 26 home, then 26 visitors (goalies: goals and shots against).
const PLAYER_BYTES = { goals: 0x18EE, assists: 0x1922, shots: 0x1956, pim: 0x198A }
const ROSTER_MAX = 26
const STRENGTH: Record<number, string> = { 0: 'SH2', 1: 'SH', 2: 'EV', 3: 'PP', 4: 'PP2' }

// Ice time, counted by watching who is on the ice each time the game clock ticks (the base ROM has
// no time-on-ice stat of its own). Call update() every frame.
export class SnesIceTime {
  secs = new Array(ROSTER_MAX * 2).fill(0)
  private clock = -1
  private period = -1
  update(emu: SnesEmu) {
    const period = emu.sramWord(bw(SNES_RAM.GSP)), clock = emu.sramWord(bw(SNES_RAM.CLOCK))
    if (period === this.period && clock === this.clock - 1) {
      for (let i = 0; i < ROSTER_MAX * 2; i++) if (emu.sramWord(bw(SNES_RAM.PLAYER_STATE) + i * 2) === 0xffff) this.secs[i]++
    }
    this.period = period; this.clock = clock
  }
}

export function readSnesBoxScore(emu: SnesEmu, ice?: SnesIceTime): BoxScore {
  const w = (a: number) => emu.sramWord(bw(a))
  const b = (a: number) => emu.sramByte(bw(a))
  const team = (side: 0 | 1): TeamLine => {
    const t = { teamIndex: w(SNES_RAM.TEAM + side * 2), players: [] as PlayerLine[] } as unknown as TeamLine & Record<string, number | PlayerLine[]>
    for (const [k, a] of Object.entries(TEAM_WORDS)) t[k] = w(a + side * 2)
    for (let i = 0; i < ROSTER_MAX; i++) {
      const p = { roster: i, hitsTaken: 0 } as PlayerLine & Record<string, number>
      for (const [k, a] of Object.entries(PLAYER_BYTES)) p[k] = b(a + side * ROSTER_MAX + i)
      p.toiSecs = ice ? ice.secs[side * ROSTER_MAX + i] : 0
      t.players.push(p)
    }
    return t as TeamLine
  }
  const count = w(SNES_RAM.SCORE_SUM_BYTES)
  const goals: Goal[] = []
  if (count > 0 && count <= 600 && count % 6 === 0) {
    for (let g = 0; g < count; g += 6) {
      const e = Array.from({ length: 6 }, (_, j) => b(SNES_RAM.SCORE_SUM + g + j))
      const when = e[0] | (e[1] << 8)
      goals.push({
        period: when >> 14, secs: when & 0x0FFF, side: e[2] & 0x80 ? 'away' : 'home',
        strength: STRENGTH[e[2] & 0x7F] ?? '?', scorer: e[3], assists: e.slice(4).filter((a) => a < 0x80),
      })
    }
  }
  return {
    period: w(SNES_RAM.GSP), clock: w(SNES_RAM.CLOCK), screen: w(SNES_RAM.SFLAGS) & 1 ? 80 : 0,
    home: team(0), away: team(1), goals, controllers: [],
  }
}

// True once the game is over.
export const isSnesFinal = (emu: SnesEmu) => emu.sramWord(bw(SNES_RAM.GSP)) === 4
