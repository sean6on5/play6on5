// The World Juniors (Sean 2026-11-30): the IIHF World Junior Championship, played over the winter
// break beside the season (NHL or NCAA). Ten countries in two groups of five play a round robin
// (December 26 to 30); the top four of each go to the quarter-finals (1A v 4B, 2A v 3B, 1B v 4A,
// 2B v 3A), the winners are reseeded for the semi-finals, then the bronze and gold games; the
// groups' last two play one relegation game. The loser is relegated and a country that wasn't
// there is promoted at random. On December 25 the user sets the groups, picks a country to manage
// (or none) and builds its roster, or skips the tournament.
//
// Who can play: born 15 to 20 years before the year the tournament ends, a citizen of the country
// (FHM's first nationality). Players come from the league (who then miss their club's games while
// their country is playing) and the World Juniors pool (tools/fhm-season.ts WJC_OUT: every other
// eligible junior, rated on the NCAA curve).
import type { Player } from '../../../NOSE4Web Source/src/core/team'
import { overallRating } from '../../../NOSE4Web Source/src/core/rating'
import type { GameConfig } from '../../../NOSE4Web Source/src/core/games'
import type { Schedule, ScheduledGame } from './schedule'
import { newSeason, type Season, type GameResult } from './season'
import type { Role } from './expansion'
import type { LeagueTeam } from '../league-data'
import type { TeamLeagueEntry } from './structure'
import type { Team } from '../../../NOSE4Web Source/src/core/team'
import { buildPositionLines } from './position-lines'
import { emptyLineSlots } from '../../../NOSE4Web Source/src/core/lines'

export interface WjcCountry { code: string; name: string; fhm: string; flag: string }
export const WJC_COUNTRIES: WjcCountry[] = [
  { code: 'SWE', name: 'Sweden', fhm: 'Sweden', flag: 'se' }, { code: 'FIN', name: 'Finland', fhm: 'Finland', flag: 'fi' },
  { code: 'USA', name: 'USA', fhm: 'United States', flag: 'us' }, { code: 'SVK', name: 'Slovakia', fhm: 'Slovakia', flag: 'sk' },
  { code: 'GER', name: 'Germany', fhm: 'Germany', flag: 'de' }, { code: 'CAN', name: 'Canada', fhm: 'Canada', flag: 'ca' },
  { code: 'CZE', name: 'Czechia', fhm: 'Czechia', flag: 'cz' }, { code: 'SUI', name: 'Switzerland', fhm: 'Switzerland', flag: 'ch' },
  { code: 'LAT', name: 'Latvia', fhm: 'Latvia', flag: 'lv' }, { code: 'NOR', name: 'Norway', fhm: 'Norway', flag: 'no' },
  { code: 'DEN', name: 'Denmark', fhm: 'Denmark', flag: 'dk' }, { code: 'RUS', name: 'Russia', fhm: 'Russia', flag: 'ru' },
  { code: 'AUT', name: 'Austria', fhm: 'Austria', flag: 'at' }, { code: 'UKR', name: 'Ukraine', fhm: 'Ukraine', flag: 'ua' },
  { code: 'HUN', name: 'Hungary', fhm: 'Hungary', flag: 'hu' }, { code: 'KAZ', name: 'Kazakhstan', fhm: 'Kazakhstan', flag: 'kz' },
  { code: 'SLO', name: 'Slovenia', fhm: 'Slovenia', flag: 'si' }, { code: 'BLR', name: 'Belarus', fhm: 'Belarus', flag: 'by' },
]
// Countries that only play the NHL's international tournaments (intl.ts): the Soviet Union, the Unified
// Team, Czechoslovakia, West Germany and others the World Juniors list doesn't have.
export const OTHER_COUNTRIES: WjcCountry[] = [
  { code: 'URS', name: 'Soviet Union', fhm: 'Russia', flag: 'su' }, { code: 'EUN', name: 'Unified Team', fhm: 'Russia', flag: 'olympic' },
  { code: 'TCH', name: 'Czechoslovakia', fhm: 'Czechia', flag: 'cz' }, { code: 'FRG', name: 'West Germany', fhm: 'Germany', flag: 'de' },
  { code: 'ITA', name: 'Italy', fhm: 'Italy', flag: 'it' }, { code: 'FRA', name: 'France', fhm: 'France', flag: 'fr' },
  { code: 'JPN', name: 'Japan', fhm: 'Japan', flag: 'jp' }, { code: 'POL', name: 'Poland', fhm: 'Poland', flag: 'pl' },
  { code: 'GBR', name: 'Great Britain', fhm: 'England', flag: 'gb' }, { code: 'ROU', name: 'Romania', fhm: 'Romania', flag: 'ro' },
  { code: 'NED', name: 'Netherlands', fhm: 'Netherlands', flag: 'nl' },
]
export const ALL_COUNTRIES = [...WJC_COUNTRIES, ...OTHER_COUNTRIES]
export const countryOf = (code: string) => ALL_COUNTRIES.find((c) => c.code === code)!
// This year's groups (Sean's list for 2026-27).
export const WJC_GROUPS_2027 = { A: ['SWE', 'FIN', 'USA', 'SVK', 'GER'], B: ['CAN', 'CZE', 'SUI', 'LAT', 'NOR'] }

export type WjcBio = { fhmId?: number; born?: string; nationality?: string; position?: string; team?: string | null; league?: string | null } & Record<string, unknown>
// A player as a country has him: his ratings, role, preferred position, bio, and his club in the
// league (its key) if he's one of the league's (he misses its games while his country plays).
export type WjcPlayer = Player & { role: Role; pref?: string; bio?: WjcBio; club?: string }

export type WjcRound = 'Group A' | 'Group B' | 'Qualifying round' | 'Elimination round' | 'Quarter-final' | 'Semi-final' | 'Bronze medal game' | 'Gold medal game' | 'Relegation game'
export interface Wjc {
  ends: number                          // the year it ends (the January): 2027 for 2026-27
  status: 'setup' | 'on' | 'skipped' | 'done'
  groups: { A: string[]; B: string[] }
  mcintyre?: boolean                    // the knockout is a McIntyre final eight (Sean 2026-12-31), not quarter-finals
  user: string | null                   // the country the user manages (null: none)
  rosters: Record<string, WjcPlayer[]>
  schedule: Schedule
  season: Season
  rounds: Record<number, WjcRound>      // by game id
  final?: string[]                      // the final ranking, 1st to 10th
  relegated?: string
  promoted?: string
  nextGroups?: { A: string[]; B: string[] }   // next year's, from this year's finish
  lines?: Record<string, number[][]>    // the user's own lines for his country (else built from ratings)
  goalieOrder?: Record<string, number[]>
  recapSeen?: boolean                   // the end-of-tournament recap has been shown
}

// ------------------------------------------------------------------ dates
const day = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
export const wjcSetupDay = (ends: number) => day(ends - 1, 12, 25)
export const wjcFirstDay = (ends: number) => day(ends - 1, 12, 26)
export const wjcLastDay = (ends: number) => day(ends, 1, 5)
// The tournament ending in the January after a season's first year ("2026-27": 2027).
export const wjcEndsFor = (season: string) => Number(season.slice(0, 4)) + 1

// ------------------------------------------------------------------ players
export function bornYear(p: WjcPlayer) { const y = Number(String(p.bio?.born ?? '').slice(0, 4)); return y || null }
export function isEligible(p: WjcPlayer, c: WjcCountry, ends: number) {
  const y = bornYear(p)
  return y !== null && y >= ends - 20 && y <= ends - 15 && p.bio?.nationality === c.fhm
}
export const overallOfPlayer = (p: WjcPlayer, game: GameConfig) => overallRating(p.attributes, p.role === 'G', game)
const positionOf = (p: WjcPlayer) => (p.role === 'G' ? 'G' : (p.bio?.position as string | undefined) ?? p.pref ?? (p.role === 'D' ? 'LD' : 'C'))

// The default roster (and the CPU's): the top 2 eligible LW, C and RW, the top 6 other forwards,
// the top 2 LD and RD, the top 3 other defencemen and the top 3 goalies, by overall.
export function defaultRoster(eligible: WjcPlayer[], game: GameConfig): WjcPlayer[] {
  const byOvr = eligible.slice().sort((a, b) => overallOfPlayer(b, game) - overallOfPlayer(a, game))
  const taken = new Set<WjcPlayer>()
  const take = (n: number, ok: (p: WjcPlayer) => boolean) => { for (const p of byOvr) { if (n <= 0) break; if (!taken.has(p) && ok(p)) { taken.add(p); n-- } } }
  take(2, (p) => p.role === 'F' && positionOf(p) === 'LW')
  take(2, (p) => p.role === 'F' && positionOf(p) === 'C')
  take(2, (p) => p.role === 'F' && positionOf(p) === 'RW')
  take(6, (p) => p.role === 'F')
  take(2, (p) => p.role === 'D' && positionOf(p) === 'LD')
  take(2, (p) => p.role === 'D' && positionOf(p) === 'RD')
  take(3, (p) => p.role === 'D')
  take(3, (p) => p.role === 'G')
  return byOvr.filter((p) => taken.has(p))
}
export const ROSTER_SHAPE = { F: 12, D: 7, G: 3 }

// ------------------------------------------------------------------ schedule
// A five-team group's round robin: five days, two games a day, one team resting.
const ROUND_ROBIN_5: [number, number][][] = [[[0, 3], [1, 2]], [[4, 2], [3, 1]], [[0, 1], [2, 3]], [[1, 4], [3, 0]], [[2, 0], [4, 3]]]
export function makeWjc(ends: number, groups: { A: string[]; B: string[] }, user: string | null, rosters: Record<string, WjcPlayer[]>, seed: number, mcintyre = false): Wjc {
  const games: ScheduledGame[] = [], rounds: Record<number, WjcRound> = {}
  let id = 1
  ROUND_ROBIN_5.forEach((pairs, d) => {
    for (const g of ['A', 'B'] as const) for (const [h, a] of pairs) {
      games.push({ id, date: day(ends - 1, 12, 26 + d), home: groups[g][h], away: groups[g][a], type: 'nonConference', event: `Group ${g}` })
      rounds[id++] = `Group ${g}`
    }
  })
  const schedule: Schedule = { file: 'NHL94 Franchise schedule', format: 1, league: 'World Juniors', season: `${ends}`, seed, teams: Object.fromEntries([...groups.A, ...groups.B].map((k) => [k, countryOf(k).name])), games, notes: [] } as unknown as Schedule
  return { ends, status: 'on', groups, ...(mcintyre ? { mcintyre } : {}), user, rosters, schedule, season: newSeason(schedule, user ? [user] : [], seed), rounds }
}

// ------------------------------------------------------------------ standings
export interface WjcRow { key: string; gp: number; w: number; otw: number; otl: number; l: number; gf: number; ga: number; pts: number }
// IIHF points: 3 a regulation win, 2 an overtime or shootout win, 1 an overtime or shootout loss.
// Ties on points: the games between the tied teams (points, then goal difference, then goals),
// then goal difference and goals in all the group's games.
export function groupTable(w: Wjc, group: 'A' | 'B'): WjcRow[] {
  const keys = w.groups[group]
  const ids = Object.entries(w.rounds).filter(([, r]) => r === `Group ${group}`).map(([id]) => Number(id))
  const results = ids.map((id) => w.season.results[id]).filter((r): r is GameResult => !!r)
  const rowOf = (among: string[], rs: GameResult[]) => {
    const rows = new Map(among.map((k) => [k, { key: k, gp: 0, w: 0, otw: 0, otl: 0, l: 0, gf: 0, ga: 0, pts: 0 }]))
    for (const r of rs) {
      for (const [s, o] of [['home', 'away'], ['away', 'home']] as const) {
        const row = rows.get(r[s].key); if (!row || !rows.has(r[o].key)) continue
        const extra = r.overtime || !!r.shootout, won = r[s].goals > r[o].goals
        row.gp++; row.gf += r[s].goals; row.ga += r[o].goals
        if (won) { if (extra) { row.otw++; row.pts += 2 } else { row.w++; row.pts += 3 } } else if (extra) { row.otl++; row.pts += 1 } else row.l++
      }
    }
    return rows
  }
  const all = rowOf(keys, results)
  const sorted = [...all.values()].sort((a, b) => b.pts - a.pts)
  // Break ties on points.
  const out: WjcRow[] = []
  for (let i = 0; i < sorted.length;) {
    let j = i; while (j < sorted.length && sorted[j].pts === sorted[i].pts) j++
    const tied = sorted.slice(i, j)
    if (tied.length > 1) {
      const h2h = rowOf(tied.map((t) => t.key), results)
      tied.sort((a, b) => {
        const x = h2h.get(a.key)!, y = h2h.get(b.key)!
        return y.pts - x.pts || (y.gf - y.ga) - (x.gf - x.ga) || y.gf - x.gf || (b.gf - b.ga) - (a.gf - a.ga) || b.gf - a.gf
      })
    }
    out.push(...tied); i = j
  }
  return out
}

// ------------------------------------------------------------------ the knockout
const done = (w: Wjc, round: WjcRound) => { const ids = idsOf(w, round); return ids.length > 0 && ids.every((id) => w.season.results[id]) }
const idsOf = (w: Wjc, round: WjcRound) => Object.entries(w.rounds).filter(([, r]) => r === round).map(([id]) => Number(id))
const winnerOf = (w: Wjc, id: number) => { const r = w.season.results[id]; return r.home.goals > r.away.goals ? r.home.key : r.away.key }
const loserOf = (w: Wjc, id: number) => { const r = w.season.results[id]; return r.home.goals > r.away.goals ? r.away.key : r.home.key }
function add(w: Wjc, date: string, home: string, away: string, round: WjcRound) {
  const id = Math.max(0, ...w.schedule.games.map((g) => g.id)) + 1
  w.schedule.games.push({ id, date, home, away, type: 'nonConference', event: round })
  w.rounds[id] = round
}
// The order countries finished the groups in: group place, then points, goal difference, goals.
export function seeding(w: Wjc): string[] {
  const a = groupTable(w, 'A'), b = groupTable(w, 'B')
  const rows = [...a.map((r, i) => ({ r, i })), ...b.map((r, i) => ({ r, i }))]
  return rows.sort((x, y) => x.i - y.i || y.r.pts - x.r.pts || (y.r.gf - y.r.ga) - (x.r.gf - x.r.ga) || y.r.gf - x.r.gf).map((x) => x.r.key)
}
// A McIntyre final eight (playoffs.ts) after its first round: the second round's games (the 4th-ranked
// winner v the 2nd loser, then the 3rd winner v the best loser) and the two winners straight through,
// in the order they meet those games' winners.
export function mcintyrePairs(winners: string[], losers: string[], byRank: (a: string, b: string) => number): { late: [string, string][]; through: [string, string] } {
  const w = winners.slice().sort(byRank), l = losers.slice().sort(byRank)
  return { late: [[w[3], l[1]], [w[2], l[0]]], through: [w[0], w[1]] }
}
// Adds the next round once the one before has been played; at the end, the final ranking, the
// relegated and promoted countries and next year's groups. `random` picks the promoted country.
export function advanceWjc(w: Wjc, random: () => number = Math.random): boolean {
  if (w.status !== 'on') return false
  const y = w.ends, groupsDone = done(w, 'Group A') && done(w, 'Group B')
  if (w.mcintyre && groupsDone && !idsOf(w, 'Semi-final').length) {
    // McIntyre: a game a day from January 2, the semi-finals on the 4th as usual.
    const order = seeding(w).slice(0, 8), byRank = (p: string, q: string) => order.indexOf(p) - order.indexOf(q)
    if (!idsOf(w, 'Qualifying round').length) {
      for (const [h, a] of [[0, 7], [1, 6], [2, 5], [3, 4]]) add(w, day(y, 1, 2), order[h], order[a], 'Qualifying round')
      add(w, day(y, 1, 4), groupTable(w, 'A')[4].key, groupTable(w, 'B')[4].key, 'Relegation game')
      return true
    }
    if (!done(w, 'Qualifying round')) return false
    const q = idsOf(w, 'Qualifying round'), { late, through } = mcintyrePairs(q.map((id) => winnerOf(w, id)), q.map((id) => loserOf(w, id)), byRank)
    if (!idsOf(w, 'Elimination round').length) { for (const [h, a] of late) add(w, day(y, 1, 3), h, a, 'Elimination round'); return true }
    if (!done(w, 'Elimination round')) return false
    idsOf(w, 'Elimination round').forEach((id, i) => add(w, day(y, 1, 4), through[i], winnerOf(w, id), 'Semi-final'))
    return true
  }
  if (!w.mcintyre && groupsDone && !idsOf(w, 'Quarter-final').length) {
    const a = groupTable(w, 'A').map((r) => r.key), b = groupTable(w, 'B').map((r) => r.key)
    add(w, day(y, 1, 2), a[0], b[3], 'Quarter-final'); add(w, day(y, 1, 2), a[1], b[2], 'Quarter-final')
    add(w, day(y, 1, 2), b[0], a[3], 'Quarter-final'); add(w, day(y, 1, 2), b[1], a[2], 'Quarter-final')
    add(w, day(y, 1, 4), a[4], b[4], 'Relegation game')
    return true
  }
  if (done(w, 'Quarter-final') && !idsOf(w, 'Semi-final').length) {
    // Reseeded: the best remaining seed plays the worst, the second the third.
    const order = seeding(w), left = idsOf(w, 'Quarter-final').map((id) => winnerOf(w, id)).sort((p, q) => order.indexOf(p) - order.indexOf(q))
    add(w, day(y, 1, 4), left[0], left[3], 'Semi-final'); add(w, day(y, 1, 4), left[1], left[2], 'Semi-final')
    return true
  }
  if (done(w, 'Semi-final') && !idsOf(w, 'Gold medal game').length) {
    const order = seeding(w), semis = idsOf(w, 'Semi-final')
    const by = (xs: string[]) => xs.sort((p, q) => order.indexOf(p) - order.indexOf(q))
    const [bh, ba] = by(semis.map((id) => loserOf(w, id))), [gh, ga] = by(semis.map((id) => winnerOf(w, id)))
    add(w, day(y, 1, 5), bh, ba, 'Bronze medal game'); add(w, day(y, 1, 5), gh, ga, 'Gold medal game')
    return true
  }
  if (done(w, 'Gold medal game') && done(w, 'Bronze medal game') && done(w, 'Relegation game') && !w.final) {
    const order = seeding(w)
    const gold = idsOf(w, 'Gold medal game')[0], bronze = idsOf(w, 'Bronze medal game')[0], rel = idsOf(w, 'Relegation game')[0]
    const losers = (r: WjcRound) => idsOf(w, r).map((id) => loserOf(w, id)).sort((p, q) => order.indexOf(p) - order.indexOf(q))
    // (McIntyre: 5th and 6th lost in the second round, 7th and 8th in the first.)
    const second = losers('Elimination round'), again = idsOf(w, 'Elimination round').flatMap((id) => [winnerOf(w, id), loserOf(w, id)])
    const qfLosers = w.mcintyre ? [...second, ...losers('Qualifying round').filter((k) => !again.includes(k))] : losers('Quarter-final')
    w.final = [winnerOf(w, gold), loserOf(w, gold), winnerOf(w, bronze), loserOf(w, bronze), ...qfLosers, winnerOf(w, rel), loserOf(w, rel)]
    w.relegated = loserOf(w, rel)
    const out = WJC_COUNTRIES.map((c) => c.code).filter((k) => !w.final!.includes(k))
    w.promoted = out[Math.floor(random() * out.length)]
    // Next year: A gets 1st, 4th, 5th, 8th and 9th; B 2nd, 3rd, 6th, 7th and the promoted country.
    const f = w.final
    w.nextGroups = { A: [f[0], f[3], f[4], f[7], f[8]], B: [f[1], f[2], f[5], f[6], w.promoted] }
    w.status = 'done'
    return true
  }
  return false
}

// The last day a country is away (its players back with their clubs after it): the day it went out,
// else the tournament's last day.
export function lastDayOf(w: Wjc, code: string): string | null {
  const mine = w.schedule.games.filter((g) => g.home === code || g.away === code)
  if (!mine.length) return null
  if (!isOut(w, code)) return wjcLastDay(w.ends)
  return mine.filter((g) => w.season.results[g.id]).map((g) => g.date).sort().slice(-1)[0] ?? wjcLastDay(w.ends)
}
// Out: lost a quarter-final, played the relegation, bronze or gold game, or (the groups done) not in the next round.
export function isOut(w: Wjc, code: string): boolean {
  const final = (['Bronze medal game', 'Gold medal game', 'Relegation game'] as WjcRound[]).some((r) => idsOf(w, r).some((id) => w.season.results[id] && [w.season.results[id].home.key, w.season.results[id].away.key].includes(code)))
  if (final) return true
  if (w.mcintyre) {
    const lost = (r: WjcRound) => idsOf(w, r).some((id) => w.season.results[id] && loserOf(w, id) === code)
    const second = idsOf(w, 'Elimination round')
    return lost('Elimination round') || (lost('Qualifying round') && second.length > 0 && !second.some((id) => w.schedule.games.some((g) => g.id === id && [g.home, g.away].includes(code))))
  }
  return idsOf(w, 'Quarter-final').some((id) => w.season.results[id] && loserOf(w, id) === code)
}

// ------------------------------------------------------------------ a country as a team
// A country's team for the game and the sim: the template team's game bytes and line slots (any of
// the league's), the country's players (goalies, forwards, defence) and lines by position.
export function countryTeam<T extends LeagueTeam>(code: string, roster: WjcPlayer[], template: T, game: GameConfig): T & { league: TeamLeagueEntry } {
  const c = countryOf(code)
  const by = (r: Role) => roster.filter((p) => p.role === r)
  const ordered = [...by('G'), ...by('F'), ...by('D')]
  // Numbers: his own where free, else free ones (goalies the 30s, 1).
  const taken = new Set<number>()
  const own = (p: WjcPlayer) => { const n = p.jersey !== undefined ? Number(p.jersey.toString(16)) : NaN; return Number.isFinite(n) && n > 0 && n < 100 ? n : undefined }
  const numbers = ordered.map((p) => { const n = own(p); if (n !== undefined && !taken.has(n)) { taken.add(n); return n } return undefined })
  ordered.forEach((p, i) => {
    if (numbers[i] !== undefined) return
    const prefs = p.role === 'G' ? [30, 31, 35, 1, 33, 29] : [...Array(97).keys()].map((k) => k + 2)
    const n = prefs.find((x) => !taken.has(x)) ?? 99
    taken.add(n); numbers[i] = n
  })
  const players = ordered.map((p, i) => ({ ...p, jersey: parseInt(String(numbers[i]), 16) }))
  const g = by('G').length
  const team = {
    ...template, players, forwards: by('F').length, defense: by('D').length, goalieNibbles: [0, 1, 2, 3].map((i) => (i < g ? 1 : 0)),
    names: [c.name, code, '', 'World Juniors'], placeName: c.name.toUpperCase(),
    league: { ...(template as { league?: TeamLeagueEntry }).league, key: code, conference: 'World Juniors', division: 'World Juniors', rival: null } as TeamLeagueEntry,
  } as T & { league: TeamLeagueEntry }
  const lines = buildPositionLines({ ...team, freeBytes: 0 } as unknown as Team, game, team.lines.map((_, i) => i), emptyLineSlots([team] as unknown as Team[])).lines
  return { ...team, lines }
}
