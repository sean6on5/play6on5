// A season in progress: the schedule's results (played in the game or simulated), and from
// them the standings and every player's totals. Results are kept as box scores in the shape
// the game's memory gives (boxscore.ts), with the players' names, so stats follow a player by
// team and name.
import type { BoxScore, TeamLine } from '../boxscore'
import type { Schedule, ScheduledGame } from './schedule'
import type { LeagueStructure, LeagueTeamRef } from './structure'
import { simulateGame, leagueAverages, simSeed, goalieRating, type SimTeam, type LeagueAverages, type EraScoring } from './sim'
import { makeRng } from './rng'

export interface GameResult {
  id: number
  source: 'played' | 'watched' | 'sim'   // played by people, CPU v CPU watched in the game, or simulated
  home: { key: string; goals: number }
  away: { key: string; goals: number }
  overtime: boolean
  shootout?: boolean   // decided by a shootout (its winner's score one more)
  // Each side's roster as it was that night (names by roster index), so the box score reads right
  // after trades.
  rosters: { home: string[]; away: string[]; homeGoalies: number; awayGoalies: number }
  box: BoxScore
}

export interface Season {
  file: 'NHL94 Franchise season'
  format: 1
  league: string
  season: string
  seed: number
  userTeams: string[]                 // the teams people manage (keys)
  results: Record<number, GameResult> // by schedule game id
}

export function newSeason(schedule: Schedule, userTeams: string[], seed: number): Season {
  return { file: 'NHL94 Franchise season', format: 1, league: schedule.league, season: schedule.season, seed, userTeams, results: {} }
}

export interface SeasonTeam extends SimTeam { names: string[] }

const goalieCount = (t: SimTeam) => { for (let i = 3; i >= 0; i--) if (t.goalieNibbles[i]) return i + 1; return 0 }

export function resultFrom(game: ScheduledGame, box: BoxScore, source: GameResult['source'], home: SeasonTeam, away: SeasonTeam, overtime = false, shootout = false): GameResult {
  return {
    id: game.id, source,
    home: { key: game.home, goals: box.home.goals }, away: { key: game.away, goals: box.away.goals }, overtime, ...(shootout ? { shootout } : {}),
    rosters: { home: home.players.map((p) => p.name), away: away.players.map((p) => p.name), homeGoalies: goalieCount(home), awayGoalies: goalieCount(away) },
    box,
  }
}

// Simulates every game up to and including `throughDate` that has no result yet. Games of the
// user's teams are simulated too unless `skipUserGames` (they're waiting to be played).
export interface SimSettings { wideRatings: boolean; periodSeconds: number; penalties: boolean; overtimeSeconds?: number; era?: EraScoring; tiedGames?: TiedGames }

// What happens to a regular-season game tied after regulation (League › Tied games), set when a
// season is set up:
//   tie           one overtime, then a tie (the original game; the NHL 1983-2005)
//   untilGoal     overtimes until somebody scores
//   shootout      one overtime, then a shootout (the NHL since 2005)
//   shootoutOnly  a shootout straight after regulation
//   noOT          no overtime: a tie after regulation (the NHL 1942-43 to 1982-83)
// threeOnThree: overtime is 3 on 3 (the NHL since 2015); fourOnFour: 4 on 4 (the NHL 1999-2015; 3 on 3 wins). loserPoint: a loss in overtime or a
// shootout is worth a point (the NHL since 1999).
export interface TiedGames { style: 'tie' | 'untilGoal' | 'shootout' | 'shootoutOnly' | 'noOT'; threeOnThree: boolean; fourOnFour?: boolean; loserPoint: boolean }
export const ORIGINAL_TIES: TiedGames = { style: 'tie', threeOnThree: false, loserPoint: false }
export const MODERN_NHL_TIES: TiedGames = { style: 'shootout', threeOnThree: true, loserPoint: true }
// Skaters a side in a regular-season overtime: 5, 4 or 3 (none where there's no overtime).
export const otSkaters = (t: TiedGames): 3 | 4 | 5 => (t.style === 'shootoutOnly' || t.style === 'noOT' ? 5 : t.threeOnThree ? 3 : t.fourOnFour ? 4 : 5)
export const OT_SKATERS: [string, string][] = [['5', '5 on 5'], ['4', '4 on 4'], ['3', '3 on 3']]
export const withOtSkaters = (t: TiedGames, n: number): TiedGames => ({ ...t, threeOnThree: n === 3, fourOnFour: n === 4 })
export const TIE_STYLES: { key: TiedGames['style']; label: string }[] = [
  { key: 'shootout', label: 'Overtime, then a shootout (the NHL since 2005)' },
  { key: 'tie', label: 'Overtime, then a tie (the original game; the NHL until 2005)' },
  { key: 'untilGoal', label: 'Overtime until somebody scores' },
  { key: 'shootoutOnly', label: 'A shootout straight after regulation, no overtime' },
  { key: 'noOT', label: 'No overtime: a tie after regulation (the NHL 1942-83)' },
]

export function simulateThrough(
  season: Season, schedule: Schedule, teamsByKey: Map<string, SeasonTeam>, settings: SimSettings,
  throughDate: string, skipUserGames = true, averages?: LeagueAverages,
): number {
  const ids = schedule.games.filter((g) => g.date <= throughDate && !season.results[g.id]
    && !(skipUserGames && (season.userTeams.includes(g.home) || season.userTeams.includes(g.away)))).map((g) => g.id)
  return simulateGames(season, schedule, teamsByKey, settings, ids, averages)
}

// Simulates the given games (those without a result yet), each with the team's goalie chosen as
// the night calls for (a back-to-back is more likely to get the backup).
export function simulateGames(
  season: Season, schedule: Schedule, teamsByKey: Map<string, SeasonTeam>, settings: SimSettings,
  ids: number[], averages?: LeagueAverages,
): number {
  const wanted = new Set(ids)
  if (!wanted.size) return 0
  const wideRatings = settings.wideRatings
  const avgs = averages ?? leagueAverages([...teamsByKey.values()], wideRatings)
  let n = 0
  const lastDate = new Map<string, string>()
  for (const g of schedule.games) {
    const played = (key: string) => { const was = lastDate.get(key); lastDate.set(key, g.date); return was }
    const homePrev = played(g.home), awayPrev = played(g.away)
    if (!wanted.has(g.id) || season.results[g.id]) continue
    const home = teamsByKey.get(g.home)!, away = teamsByKey.get(g.away)!
    const rng = makeRng(simSeed(g.id, season.seed ^ 0x5bd1e995))
    const goalies: [number, number] = [
      // In the playoffs the starter plays every game.
      pickGoalie(home, wideRatings, homePrev !== undefined && dayBefore(g.date) === homePrev, rng, g.type === 'playoff'),
      pickGoalie(away, wideRatings, awayPrev !== undefined && dayBefore(g.date) === awayPrev, rng, g.type === 'playoff'),
    ]
    const sim = simulateGame(home, away, { wideRatings, seed: simSeed(g.id, season.seed), league: avgs, goalies, periodSeconds: settings.periodSeconds, penalties: settings.penalties, overtimeSeconds: settings.tiedGames?.style === 'shootoutOnly' || settings.tiedGames?.style === 'noOT' ? 0 : settings.overtimeSeconds, era: settings.era,
      afterOvertime: ({ tie: 'tie', untilGoal: 'sudden', shootout: 'shootout', shootoutOnly: 'shootout', noOT: 'tie' } as const)[settings.tiedGames?.style ?? 'tie'], threeOnThree: settings.tiedGames?.threeOnThree, fourOnFour: settings.tiedGames?.fourOnFour, playoffOvertime: g.type === 'playoff' ? g.rule?.ot ?? 'sudden' : undefined, homeLead: g.rule?.homeLead })
    season.results[g.id] = resultFrom(g, sim, 'sim', home, away, sim.overtime, !!sim.shootout)
    n++
    wanted.delete(g.id)
    if (!wanted.size) break
  }
  return n
}

const dayBefore = (iso: string) => { const t = new Date(iso + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() - 1); return t.toISOString().slice(0, 10) }

// Who starts in goal: the first line's goalie most nights; the best other goalie now and then,
// and more often on the second night of back-to-back games.
export function pickGoalie(team: SimTeam, wide: boolean, backToBack: boolean, rng: () => number, starterOnly = false): number {
  const g = goalieCount(team)
  const starter = Math.max(0, Math.min(g - 1, (team.lines[1]?.[0] ?? 1) - 1))
  if (g < 2 || starterOnly) return starter
  // The backup the user named (Lines page), else the best other goalie.
  const named = (team as SimTeam & { goalieOrder?: number[] }).goalieOrder?.[1]
  const backup = named && named - 1 !== starter && named <= g ? named - 1 : [...Array(g).keys()].filter((i) => i !== starter)
    .sort((a, b) => goalieRating(team.players[b].attributes, wide) - goalieRating(team.players[a].attributes, wide))[0]
  return rng() < (backToBack ? 0.6 : 0.17) ? backup : starter
}

// ------------------------------------------------------------------ standings

export interface StandingRow {
  key: string; name: string; conference: string; division: string
  gp: number; w: number; l: number; t: number; otl: number; pts: number; gf: number; ga: number
  // W, L, and T or OTL: losses in overtime or a shootout are OTL where they earn a point, L where not.
  home: [number, number, number]; away: [number, number, number]
  last10: [number, number, number]; streak: string
}

export function standings(season: Season, schedule: Schedule, teams: LeagueTeamRef[], tied: TiedGames = ORIGINAL_TIES): StandingRow[] {
  const rows = new Map<string, StandingRow>(teams.map((t) => [t.key, {
    key: t.key, name: t.name, conference: t.conference, division: t.division,
    gp: 0, w: 0, l: 0, t: 0, otl: 0, pts: 0, gf: 0, ga: 0, home: [0, 0, 0], away: [0, 0, 0], last10: [0, 0, 0], streak: '',
  }]))
  const recent = new Map<string, ('W' | 'L' | 'T' | 'OTL')[]>()
  for (const g of schedule.games) {
    const r = season.results[g.id]
    if (!r || g.type === 'playoff') continue
    for (const [side, other] of [['home', 'away'], ['away', 'home']] as const) {
      const row = rows.get(r[side].key)!
      const gf = r[side].goals, ga = r[other].goals
      const res = gf > ga ? 'W' : gf < ga ? (tied.loserPoint && (r.overtime || r.shootout) ? 'OTL' : 'L') : 'T'
      row.gp++; row.gf += gf; row.ga += ga
      const k = res === 'W' ? 0 : res === 'L' ? 1 : 2
      if (res === 'W') row.w++; else if (res === 'L') row.l++; else if (res === 'OTL') row.otl++; else row.t++
      row[side][k]++
      const list = recent.get(row.key) ?? []; list.push(res); recent.set(row.key, list)
    }
  }
  for (const row of rows.values()) {
    row.pts = row.w * 2 + row.t + row.otl
    const list = recent.get(row.key) ?? []
    for (const res of list.slice(-10)) row.last10[res === 'W' ? 0 : res === 'L' ? 1 : 2]++
    if (list.length) {
      const last = list[list.length - 1]; let k = 0
      while (k < list.length && list[list.length - 1 - k] === last) k++
      row.streak = `${last === 'OTL' ? 'O' : last}${k}`
    }
  }
  // Points, then wins, then goal difference.
  return [...rows.values()].sort((a, b) => b.pts - a.pts || b.w - a.w || (b.gf - b.ga) - (a.gf - a.ga) || a.gp - b.gp)
}

// ------------------------------------------------------------------ player stats

export interface SkaterTotals { team: string; name: string; gp: number; g: number; a: number; pts: number; pim: number; shots: number; ppg: number; shg: number; gwg: number; toiSecs: number }
export interface GoalieTotals { team: string; name: string; gp: number; w: number; l: number; t: number; otl: number; so: number; ga: number; sa: number; toiSecs: number }

// Totals over the season's results, or only those `include` keeps (by game id).
export function playerStats(season: Season, include?: (id: number) => boolean): { skaters: SkaterTotals[]; goalies: GoalieTotals[] } {
  const skaters = new Map<string, SkaterTotals>(), goalies = new Map<string, GoalieTotals>()
  for (const r of Object.values(season.results)) {
    if (include && !include(r.id)) continue
    for (const side of ['home', 'away'] as const) {
      const other = side === 'home' ? 'away' : 'home'
      const team = r[side].key, names = r.rosters[side], gCount = side === 'home' ? r.rosters.homeGoalies : r.rosters.awayGoalies
      const line: TeamLine = r.box[side]
      const won = r[side].goals > r[other].goals, lost = r[side].goals < r[other].goals
      // The game-winning goal: the winner's goal that put them one past the loser's final total.
      let gwg: number | null = null
      if (won) {
        let count = 0
        for (const g of r.box.goals) if (g.side === side && ++count === r[other].goals + 1) { gwg = g.scorer; break }
      }
      line.players.slice(0, names.length).forEach((p, i) => {
        if (!p.toiSecs && !p.goals && !p.assists && !p.shots && !p.pim) return
        const id = `${team}|${names[i]}`
        if (i < gCount) {
          const s = goalies.get(id) ?? { team, name: names[i], gp: 0, w: 0, l: 0, t: 0, otl: 0, so: 0, ga: 0, sa: 0, toiSecs: 0 }
          s.gp++; s.ga += p.goals; s.sa += p.shots; s.toiSecs += p.toiSecs
          // The decision goes to the goalie who played the most.
          const top = line.players.slice(0, gCount).reduce((b, q, k) => (q.toiSecs > line.players[b].toiSecs ? k : b), 0)
          if (top === i) { if (won) s.w++; else if (lost && (r.overtime || r.shootout)) s.otl++; else if (lost) s.l++; else s.t++ ; if (r[other].goals === 0) s.so++ }
          goalies.set(id, s)
        } else {
          const s = skaters.get(id) ?? { team, name: names[i], gp: 0, g: 0, a: 0, pts: 0, pim: 0, shots: 0, ppg: 0, shg: 0, gwg: 0, toiSecs: 0 }
          s.gp++; s.g += p.goals; s.a += p.assists; s.pts = s.g + s.a; s.pim += p.pim; s.shots += p.shots; s.toiSecs += p.toiSecs
          for (const g of r.box.goals) if (g.side === side && g.scorer === i) { if (g.strength.startsWith('PP')) s.ppg++; if (g.strength.startsWith('SH')) s.shg++ }
          if (gwg === i) s.gwg++
          skaters.set(id, s)
        }
      })
    }
  }
  return {
    skaters: [...skaters.values()].sort((a, b) => b.pts - a.pts || b.g - a.g),
    goalies: [...goalies.values()].sort((a, b) => b.w - a.w),
  }
}

export type { LeagueStructure }
