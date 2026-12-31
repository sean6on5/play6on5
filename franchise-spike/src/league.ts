import { playoffKind, type PlayoffFormat, type SeriesFormat } from './franchise/playoffs'
// League Settings: the game options every game in the league is played with.
// Values are the game's own menu values (Game Setup), as NOSE4Web lists the choices.

export interface LeagueSettings {
  periodLength: 0 | 1 | 2   // 5, 10, 20 minutes
  penalties: boolean
  offsides: boolean         // only matters with penalties on
  fighting?: 'on' | 'off' | 'whistle'   // the game's Fighting line in played/watched games (missing: on)
  lineChanges: 0 | 1 | 2    // On (you call them), Off, Auto
  goalies: 0 | 1            // Manual, Auto
  cpuLevel?: CpuLevel       // Difficulty: who plays the CPU's team in games a person plays against it (missing: original)
  difficulty: Difficulty    // Ratings handicap in those games
  playoffFormat: PlayoffFormat
  playoffTeams?: number     // teams in the playoffs per league, conference or division (the format's own if missing)
  reseed: boolean           // re-seed after each round (top-16 and top-8 formats)
  mcintyre?: boolean        // a McIntyre final eight (8 teams a group; playoffs.ts)
  clarkson?: boolean        // college: the Clarkson rule (franchise.ts nationalField)
  roundFormats: SeriesFormat[]  // how each round's series are decided, from the first round
  playoffSites?: (string | null)[]  // by round: a neutral site's arena ('' for an unnamed one), or null/missing for the better seed's rink
  era: { goals: number; shots: number; savePct: number }  // simmed scoring: a real season's per-team averages
  // Player progression (Sean 2026-11-25; progression.ts): players improve until primeStart, hold
  // until primeEnd, then decline (missing: primeDefaults, college 23-27, others 27-31).
  primeStart?: number
  primeEnd?: number
}

// Difficulty (Sean 2026-12-31): the levels of the SNES ROM of 2026-12-27 (snes-rom-bot.ts). SNES only.
export type CpuLevel = 'original' | 'easy' | 'medium' | 'hard' | 'expert'
export const CPU_LEVELS: { key: CpuLevel; label: string }[] = [
  { key: 'original', label: 'Original' }, { key: 'easy', label: 'Easy' }, { key: 'medium', label: 'Medium' },
  { key: 'hard', label: 'Hard' }, { key: 'expert', label: 'Expert' },
]

// Ratings handicap: what the setting called Difficulty was until 2026-12-31 (its keys are kept, so
// saved settings still mean the same).
export type Difficulty = 'easy' | 'standard' | 'hard' | 'veryHard' | 'nightmare'

// Changes to skaters' ratings (not goalies') in a game between a person and the CPU, on
// speed, agility, offensive and defensive awareness, shot power, checking, stick handling,
// shot accuracy and pass accuracy. 'max' puts them at the top of the league's rating scale.
export const DIFFICULTIES: { key: Difficulty; label: string; user: number; cpu: number | 'max' }[] = [
  { key: 'easy', label: 'You +1, CPU -1', user: 1, cpu: -1 },
  { key: 'standard', label: 'None', user: 0, cpu: 0 },
  { key: 'hard', label: 'CPU +1, you -1', user: -1, cpu: 1 },
  { key: 'veryHard', label: 'CPU +2, you -2', user: -2, cpu: 2 },
  { key: 'nightmare', label: 'CPU maxed out, you -2', user: -2, cpu: 'max' },
]

export const DEFAULT_LEAGUE: LeagueSettings = {
  periodLength: 0, penalties: true, offsides: true, lineChanges: 0, goalies: 0, difficulty: 'standard', playoffFormat: 'nhl', reseed: false,
  roundFormats: ['bo7', 'bo7', 'bo7', 'bo7', 'bo7', 'bo7'],
  era: { goals: 3.24, shots: 30.2, savePct: 0.895 },   // 1993-94
}

export const PERIOD_LENGTHS = ['5 minutes', '10 minutes', '20 minutes']
export const LINE_CHANGES = ['On (you call them)', 'Off', 'Auto']
export const GOALIES = ['Manual', 'Auto']

// The game's Penalties line: 0 Off, 1 On, 2 On except offsides.
export const penaltiesValue = (s: LeagueSettings): number => (!s.penalties ? 0 : s.offsides ? 1 : 2)
// The game's Fighting line: 0 On, 1 Off, 2 After Whistle.
export const FIGHTING_VALUE = { on: 0, off: 1, whistle: 2 } as const

// Game Setup's words in work RAM, in menu order (Match Viewer's gen_team_play_check.py names the last few).
export const MENU_RAM = {
  playMode: 0xFFD048, players: 0xFFD04A, team1: 0xFFD04C, team2: 0xFFD04E,
  periodLength: 0xFFD050, goalies: 0xFFD052, userRecords: 0xFFD054, penalties: 0xFFD056, lineChanges: 0xFFD058,
}

const KEY = 'nhl94-franchise.league-settings'

export function loadLeague(): LeagueSettings {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) {
      const s = { ...DEFAULT_LEAGUE, ...JSON.parse(raw) } as LeagueSettings & { v?: number }
      // 2026-11-22: the default playoffs became today's NHL format; settings saved before then move to it.
      if ((s.v ?? 1) < 2) { s.playoffFormat = 'nhl'; s.reseed = false; s.v = 2; saveLeague(s) }
      // Top 8 / top 4 in the league are the league's best with 8 or 4 teams (2026-11-24).
      const k = playoffKind(s.playoffFormat, s.playoffTeams)
      s.playoffFormat = k.format; s.playoffTeams = k.teams
      return s
    }
  } catch { /* storage unavailable: defaults */ }
  return { ...DEFAULT_LEAGUE }
}

export function saveLeague(s: LeagueSettings): void {
  try { localStorage.setItem(KEY, JSON.stringify({ ...s, v: 2 })) } catch { /* ignore */ }
}
