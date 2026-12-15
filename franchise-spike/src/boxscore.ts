// Reads an NHL 94 (Genesis) box score out of work RAM.
// Addresses from the NHL94 Match Viewer project (tools/systems/genesis.py, MIT licence,
// github.com/nhl94dotcom/NHL94MatchViewer), which reads them from the game's disassembly.

export const RAM = {
  SCREEN: 0xFFF7,          // byte: 0 in play, 15 menus, 80 pause menu, 100 replay
  PERIOD: 0xC466,          // word: 0-2 regulation, 3 overtime, 4 = game over (seen in testing)
  CLOCK: 0xC468,           // word: seconds left in the period
  STAT_BLOCKS: [0xC6CE, 0xCA32], // home, away; $364 bytes each, cleared before a game
  TEAM_ID: [0xC6F7, 0xCA5B],     // byte: index into the ROM's team table
  SCORE_SUM_BYTES: 0xC472, SCORE_SUM: 0xC474,
  CONT_TEAMS: [0xC328, 0xC32A],  // team each controller plays: 0 none, 1 home, 2 away
}

// Team-level words at these offsets in the stat block.
const TEAM_WORDS = {
  shots: 0x00, ppGoals: 0x02, powerPlays: 0x04, penalties: 0x06, pim: 0x08, attackZoneSecs: 0x0A,
  goals: 0x0C, faceoffsWon: 0x0E, checks: 0x10, passesTried: 0x12, passesMade: 0x14,
  shGoals: 0x356, breakaways: 0x358, breakawayGoals: 0x35A, oneTimers: 0x35C, oneTimerGoals: 0x35E,
  penaltyShots: 0x360, penaltyShotGoals: 0x362,
}
// Player arrays (one byte per roster index, 26 entries) and ice time (one word per roster index).
const PLAYER_BYTES = { goals: 0xB4, assists: 0xCE, shots: 0xE8, pim: 0x102, hitsTaken: 0x11C }
const ICE_TIME = 0x136
const ROSTER_MAX = 26
const STRENGTH: Record<number, string> = { 0: 'SH2', 1: 'SH', 2: 'EV', 3: 'PP', 4: 'PP2' }

export interface Emu { ramByte(a: number): number; ramWord(a: number): number }
export interface PlayerLine { roster: number; goals: number; assists: number; shots: number; pim: number; hitsTaken: number; toiSecs: number }
export type TeamLine = { teamIndex: number; players: PlayerLine[] } & Record<keyof typeof TEAM_WORDS, number>
export interface Goal { period: number; secs: number; side: 'home' | 'away'; strength: string; scorer: number; assists: number[] }
export interface BoxScore { period: number; clock: number; screen: number; home: TeamLine; away: TeamLine; goals: Goal[]; controllers: number[] }

export function readBoxScore(emu: Emu): BoxScore {
  const w = (a: number) => emu.ramWord(0xFF0000 | a)
  const b = (a: number) => emu.ramByte(0xFF0000 | a)
  const team = (side: 0 | 1): TeamLine => {
    const base = RAM.STAT_BLOCKS[side]
    const t = { teamIndex: b(RAM.TEAM_ID[side]), players: [] as PlayerLine[] } as unknown as TeamLine & Record<string, number | PlayerLine[]>
    for (const [k, off] of Object.entries(TEAM_WORDS)) t[k] = w(base + off)
    for (let i = 0; i < ROSTER_MAX; i++) {
      const p = { roster: i } as PlayerLine & Record<string, number>
      for (const [k, off] of Object.entries(PLAYER_BYTES)) p[k] = b(base + off + i)
      p.toiSecs = w(base + ICE_TIME + i * 2)
      t.players.push(p)
    }
    return t as TeamLine
  }
  const count = w(RAM.SCORE_SUM_BYTES)
  const goals: Goal[] = []
  if (count > 0 && count <= 240 && count % 6 === 0) {
    for (let g = 0; g < count; g += 6) {
      const e = Array.from({ length: 6 }, (_, j) => b(RAM.SCORE_SUM + g + j))
      const when = (e[0] << 8) | e[1]
      goals.push({
        period: when >> 14, secs: when & 0x3FFF, side: e[2] >> 7 ? 'away' : 'home',
        strength: STRENGTH[e[2] & 0x7F] ?? '?', scorer: e[3], assists: e.slice(4).filter((a) => a !== 0xFF),
      })
    }
  }
  return {
    period: w(RAM.PERIOD), clock: w(RAM.CLOCK), screen: b(RAM.SCREEN),
    home: team(0), away: team(1), goals,
    controllers: RAM.CONT_TEAMS.map((a) => w(a)),
  }
}

// True on the frame the game is over (period counter moves to 4).
export const isFinal = (emu: Emu) => emu.ramWord(0xFF0000 | RAM.PERIOD) === 4
