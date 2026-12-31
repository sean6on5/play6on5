// Playoffs: who qualifies, the bracket, best-of-seven series and their games.
//
// Formats (League Settings):
//   league16     the league's top 16 seeded 1-16 (1 v 16, 8 v 9, ...); optionally re-seeded each round
//   conference8  each conference's top 8 seeded 1-8; optionally re-seeded each round; the two
//                conference champions meet in the final
//   division4    each division's top 4 seeded 1-4 (1 v 4, 2 v 3); division winners meet in the
//                conference final, conference winners in the final
//   nhl          today's NHL: each division's top 3 and two wild cards a conference; the better
//                division winner plays the lower wild card; a fixed bracket
// Any of them but the modern NHL's, with 8 teams a group (league, conference or division), can be a
// McIntyre final eight instead (Sean 2026-12-31; the AFL's of 1994-99 and the NRL's of 1999-2011):
//   1  1 v 8, 2 v 7, 3 v 6, 4 v 5: the two lowest-ranked losers are out, the two best-ranked
//      winners go straight to round 3
//   2  the 3rd-ranked winner v the best-ranked loser, the 4th v the 2nd loser; losers are out
//   3  the best winner v the winner of the 4th's series, the 2nd best v the other's
//   4  the final (or the group's: its winner meets the other groups' as usual)
// Round 1's winners have home ice in rounds 2 and 3, whatever their rank.
// Home ice goes to the team with the better regular season. Series are 2-2-1-1-1, a game every
// other day; a round starts once the one before it is over.
import type { LeagueStructure } from './structure'
import type { ScheduledGame } from './schedule'
import type { StandingRow } from './season'

export type PlayoffFormat = 'league16' | 'league8' | 'league4' | 'conference8' | 'division4' | 'nhl'

// How a round's series are decided. Home and away are from the higher seed's side.
export type SeriesFormat = 'single' | 'aggregate' | 'bo3' | 'bo5' | 'bo7'
export const SERIES_FORMATS: { key: SeriesFormat; label: string }[] = [
  { key: 'single', label: 'Single game' },
  { key: 'aggregate', label: 'Two games, aggregate score' },
  { key: 'bo3', label: 'Best of 3' },
  { key: 'bo5', label: 'Best of 5' },
  { key: 'bo7', label: 'Best of 7' },
]
const HOME_PATTERN: Record<SeriesFormat, boolean[]> = {
  single: [true], aggregate: [true, false],
  bo3: [true, false, true], bo5: [true, true, false, false, true], bo7: [true, true, false, false, true, false, true],
}
const TO_WIN: Record<SeriesFormat, number> = { single: 1, aggregate: 0, bo3: 2, bo5: 3, bo7: 4 }

// How many teams each format takes (per league, conference or division) unless a count is given.
export const DEFAULT_TEAMS: Record<PlayoffFormat, number> = { league16: 16, league8: 8, league4: 4, conference8: 8, division4: 4, nhl: 16 }
// The formats offered (League › Playoffs), with a count of teams beside them; league8 and league4
// are league16 with 8 or 4 teams (kept for older saves and settings).
export const PLAYOFF_KINDS: { key: PlayoffFormat; label: string; per: string }[] = [
  { key: 'league16', label: "The league's best, seeded", per: 'in the league' },
  { key: 'conference8', label: "Each conference's best, seeded", per: 'per conference' },
  { key: 'division4', label: "Each division's best, seeded", per: 'per division' },
  { key: 'nhl', label: 'Modern NHL: top 3 per division plus 2 wild cards per conference', per: '' },
]
// A format and count as the kinds have them (league8 → league16 with 8).
export function playoffKind(format: PlayoffFormat, teams?: number): { format: PlayoffFormat; teams: number } {
  if (format === 'league8' || format === 'league4') return { format: 'league16', teams: teams ?? DEFAULT_TEAMS[format] }
  return { format, teams: format === 'nhl' ? 16 : teams ?? DEFAULT_TEAMS[format] }
}
// "Top 12 in the league, seeded 1–12 (the top 4 get a bye)".
export function playoffLabel(format: PlayoffFormat, teams?: number): string {
  const k = playoffKind(format, teams)
  if (k.format === 'nhl') return PLAYOFF_FORMATS.find((f) => f.key === 'nhl')!.label
  const per = PLAYOFF_KINDS.find((x) => x.key === k.format)!.per
  const byes = byesFor(k.teams)
  return `Top ${k.teams} ${per.replace('per ', 'in each ')}, seeded 1-${k.teams}${byes ? ` (the top ${byes} get${byes === 1 ? 's' : ''} a bye)` : ''}`
}
// A McIntyre final eight needs 8 teams a group.
export const MCINTYRE_TEAMS = 8
export const mcintyreFits = (format: PlayoffFormat, teams?: number) => { const k = playoffKind(format, teams); return k.format !== 'nhl' && k.teams === MCINTYRE_TEAMS }
// Each round's settings (its series, its site) moved to a McIntyre final eight, which has a round
// more than a bracket of 8 (its second round starts as its first), or back.
export function mcintyreRounds<T>(list: T[], on: boolean): T[] {
  if (!list.length) return []
  return on ? [list[0], ...list] : [list[0], ...list.slice(2)]
}
// First-round byes for a bracket of n teams: up to the next power of two.
export const byesFor = (n: number) => { let p = 1; while (p < n) p *= 2; return p - n }

export const PLAYOFF_FORMATS: { key: PlayoffFormat; label: string; reseedable: boolean }[] = [
  { key: 'league16', label: 'Top 16 in the league, seeded 1-16', reseedable: true },
  { key: 'conference8', label: 'Top 8 in each conference, seeded 1-8', reseedable: true },
  { key: 'division4', label: 'Top 4 in each division, seeded 1-4', reseedable: false },
  { key: 'nhl', label: 'Modern NHL: top 3 per division plus 2 wild cards per conference', reseedable: false },
  // For any alignment (older and smaller leagues, college conferences).
  { key: 'league8', label: 'Top 8 in the league, seeded 1-8', reseedable: true },
  { key: 'league4', label: 'Top 4 in the league, seeded 1-4', reseedable: true },
]

export interface Series {
  id: number
  round: number
  group: string                 // the division, conference or 'League' the series is in
  teams: [string, string]       // [home ice, other]
  seeds: [string, string]       // as shown: '1', '8', 'WC1', ...
  wins: [number, number]        // games won; for an aggregate series, goals over both games
  games: number[]               // schedule ids, in order
  winner?: string
  format?: SeriesFormat         // (missing in saves from before formats: best of 7)
  bye?: boolean                 // a first-round bye: teams[0] goes through without playing
}

export interface Playoffs {
  format: PlayoffFormat
  teams?: number                // teams per league, conference or division (DEFAULT_TEAMS if missing)
  reseed: boolean
  mcintyre?: boolean            // each group of 8 is a McIntyre final eight
  bestOf?: number               // (old saves)
  roundFormats?: SeriesFormat[] // by round, from 1
  rank: Record<string, number>  // regular-season place in the league, 1 = best
  parent: Record<string, string> // division -> conference -> 'League'
  rounds: Series[][]            // each round's series in bracket order
  champion?: string
  error?: string
  seriesMade: number
  clarkson?: string[]           // college: the teams with a bye for winning both their conference titles (franchise.ts)
  bids?: string[]               // college: the teams in on an auto-bid (marked in the bracket)
  sites?: (string | null)[]     // by round: a neutral site's arena ('' unnamed), or null/missing for the better seed's rink
}

export const LEAGUE = 'League'
export const NEUTRAL_SITE = 'a neutral site'   // a neutral-site round with no arena named

interface Entry { key: string; seed: string }

// The first round, from the final regular-season standings (sorted best first).
// `teams`: how many per league, conference or division (any number from 2: the top seeds get byes
// up to the next power of two); the format's own number if missing. Modern NHL is always 16.
export function startPlayoffs(rows: StandingRow[], structure: LeagueStructure, format: PlayoffFormat, reseed: boolean, roundFormats: SeriesFormat[] = [], teams?: number, mcintyre = false): Playoffs {
  const kind = playoffKind(format, teams)
  format = kind.format
  const count = kind.teams
  const rank: Record<string, number> = {}
  rows.forEach((r, i) => (rank[r.key] = i + 1))
  const parent: Record<string, string> = {}
  for (const c of structure.conferences) { parent[c.name] = LEAGUE; for (const d of c.divisions) parent[d] = c.name }
  const p: Playoffs = { format, teams: count, reseed: reseed && PLAYOFF_FORMATS.find((f) => f.key === format)!.reseedable, roundFormats: roundFormats.slice(), rank, parent, rounds: [], seriesMade: 0 }
  if (mcintyre && mcintyreFits(format, count)) { p.mcintyre = true; p.reseed = false }
  const byConf = (c: string) => rows.filter((r) => r.conference === c)
  const byDiv = (d: string) => rows.filter((r) => r.division === d)
  const need = (n: number, have: number, where: string) => { if (have < n) throw new Error(`${where} has ${have} teams; this format needs ${n}.`) }
  // Standard bracket order for 2^k seeds: 1 v n, then the pairs that meet 1's winner, and so on.
  const order = (n: number): number[] => {
    let o = [1]
    while (o.length < n) { const m = o.length * 2 + 1; o = o.flatMap((s) => [s, m - s]) }
    return o
  }
  // Seeds past the number of teams are byes: their opponents go through.
  const pairs = (entries: Entry[], group: string) => {
    if (entries.length < 2) throw new Error(`${group === LEAGUE ? 'The playoffs need' : `${group} needs`} at least 2 teams.`)
    let size = 1
    while (size < entries.length) size *= 2
    // A McIntyre final eight's in rank order: its later rounds go by rank, not by place in the bracket.
    const o = p.mcintyre ? [1, 8, 2, 7, 3, 6, 4, 5] : order(size), out: Series[] = []
    for (let i = 0; i < o.length; i += 2) {
      const a = entries[o[i] - 1], b = entries[o[i + 1] - 1]
      out.push(a && b ? series(p, 1, group, a, b) : bye(p, group, (a ?? b)!))
    }
    return out
  }
  const seeded = (list: StandingRow[], n: number): Entry[] => list.slice(0, n).map((r, i) => ({ key: r.key, seed: String(i + 1) }))
  try {
    let first: Series[] = []
    if (format === 'league16') {
      need(count, rows.length, 'The league')
      first = pairs(seeded(rows, count), LEAGUE)
    } else if (format === 'conference8') {
      if (structure.conferences.length !== 2) throw new Error('This format needs two conferences.')
      for (const c of structure.conferences) { need(count, byConf(c.name).length, `The ${c.name} Conference`); first.push(...pairs(seeded(byConf(c.name), count), c.name)) }
    } else if (format === 'division4') {
      // Two conferences of two divisions, or (older NHL seasons, Sean 2026-12-04) two divisions in one league.
      const divs = structure.conferences.flatMap((c) => c.divisions)
      if (!(divs.length === 4 && structure.conferences.length === 2 && structure.conferences.every((c) => c.divisions.length === 2)) && divs.length !== 2) throw new Error('This format needs two conferences of two divisions, or two divisions.')
      for (const c of structure.conferences) for (const d of c.divisions) {
        need(count, byDiv(d).length, `The ${d} Division`)
        first.push(...pairs(seeded(byDiv(d), count), d))
      }
    } else {
      if (structure.conferences.length !== 2 || structure.conferences.some((c) => c.divisions.length !== 2)) throw new Error('This format needs two conferences of two divisions.')
      for (const c of structure.conferences) {
        const [a, b] = c.divisions.map((d) => byDiv(d))
        need(3, a.length, `The ${c.divisions[0]} Division`); need(3, b.length, `The ${c.divisions[1]} Division`)
        const top = new Set([...a.slice(0, 3), ...b.slice(0, 3)].map((r) => r.key))
        const wild = byConf(c.name).filter((r) => !top.has(r.key)).slice(0, 2)
        need(2, wild.length, `The ${c.name} Conference's wild-card race`)
        // The better division winner plays the lower wild card.
        const [hi, lo] = rank[a[0].key] < rank[b[0].key] ? [a, b] : [b, a]
        const hiDiv = hi === a ? c.divisions[0] : c.divisions[1], loDiv = hi === a ? c.divisions[1] : c.divisions[0]
        const ent = (r: StandingRow, s: string): Entry => ({ key: r.key, seed: s })
        const short = (d: string) => d.slice(0, 1).toUpperCase()
        first.push(
          series(p, 1, c.name, ent(hi[0], `${short(hiDiv)}1`), ent(wild[1], 'WC2')),
          series(p, 1, c.name, ent(hi[1], `${short(hiDiv)}2`), ent(hi[2], `${short(hiDiv)}3`)),
          series(p, 1, c.name, ent(lo[0], `${short(loDiv)}1`), ent(wild[0], 'WC1')),
          series(p, 1, c.name, ent(lo[1], `${short(loDiv)}2`), ent(lo[2], `${short(loDiv)}3`)),
        )
      }
    }
    p.rounds.push(first)
  } catch (e) {
    p.error = (e as Error).message
  }
  return p
}

// A first-round bye: the team is through to the second round. (McIntyre: past the second.)
function bye(p: Playoffs, group: string, a: Entry, round = 1): Series {
  return { id: ++p.seriesMade, round, group, teams: [a.key, a.key], seeds: [a.seed, ''], wins: [0, 0], games: [], winner: a.key, bye: true, format: roundFormat(p, round) }
}

function series(p: Playoffs, round: number, group: string, a: Entry, b: Entry): Series {
  const id = ++p.seriesMade
  // Home ice: the better regular season.
  const [hi, lo] = p.rank[a.key] <= p.rank[b.key] ? [a, b] : [b, a]
  return { id, round, group, teams: [hi.key, lo.key], seeds: [hi.seed, lo.seed], wins: [0, 0], games: [], format: roundFormat(p, round) }
}

// A series with home ice given to `a`, whatever the regular season said.
function hosted(p: Playoffs, round: number, group: string, a: Entry, b: Entry): Series {
  return { id: ++p.seriesMade, round, group, teams: [a.key, b.key], seeds: [a.seed, b.seed], wins: [0, 0], games: [], format: roundFormat(p, round) }
}

// A McIntyre group's second round, in the order its third pairs off: the best winner's bye, then the
// 4th winner v the 2nd loser; the 2nd best winner's bye, then the 3rd winner v the best loser.
function mcintyreSecond(p: Playoffs, group: string, first: Series[]): Series[] {
  const entry = (s: Series, i: number): Entry => ({ key: s.teams[i], seed: s.seeds[i] })
  const byRank = (x: Entry, y: Entry) => p.rank[x.key] - p.rank[y.key]
  const won = first.map((s) => entry(s, s.teams.indexOf(s.winner!))).sort(byRank)
  const lost = first.map((s) => entry(s, 1 - s.teams.indexOf(s.winner!))).sort(byRank)
  return [bye(p, group, won[0], 2), hosted(p, 2, group, won[3], lost[1]), bye(p, group, won[1], 2), hosted(p, 2, group, won[2], lost[0])]
}

// The next round from the one just finished: within a group the winners pair off in bracket order
// (or best against worst, re-seeded); a group's lone winner moves up to meet its neighbour.
function nextRound(p: Playoffs): Series[] | null {
  const last = p.rounds[p.rounds.length - 1]
  if (last.length === 1) return null
  const round = p.rounds.length + 1
  const seedOf = (s: Series, key: string) => s.seeds[s.teams.indexOf(key)]
  const groups = [...new Set(last.map((s) => s.group))]
  const out: Series[] = []
  const promoted: { group: string; e: Entry }[] = []
  for (const g of groups) {
    const list = last.filter((s) => s.group === g)
    if (p.mcintyre && round === 2) { out.push(...mcintyreSecond(p, g, list)); continue }
    const winners: Entry[] = list.map((s) => ({ key: s.winner!, seed: seedOf(s, s.winner!) }))
    if (winners.length === 1) { promoted.push({ group: p.parent[g] ?? LEAGUE, e: winners[0] }); continue }
    if (p.mcintyre && round === 3) { out.push(hosted(p, round, g, winners[0], winners[1]), hosted(p, round, g, winners[2], winners[3])); continue }
    if (p.reseed) {
      winners.sort((x, y) => p.rank[x.key] - p.rank[y.key])
      for (let i = 0; i < winners.length / 2; i++) out.push(series(p, round, g, winners[i], winners[winners.length - 1 - i]))
    } else {
      for (let i = 0; i < winners.length; i += 2) out.push(series(p, round, g, winners[i], winners[i + 1]))
    }
  }
  for (const g of [...new Set(promoted.map((x) => x.group))]) {
    const list = promoted.filter((x) => x.group === g).map((x) => x.e)
    for (let i = 0; i + 1 < list.length; i += 2) out.push(series(p, round, g, list[i], list[i + 1]))
  }
  return out
}

export const roundFormat = (p: Playoffs, round: number): SeriesFormat => p.roundFormats?.[round - 1] ?? 'bo7'
export const seriesFormat = (s: Series): SeriesFormat => s.format ?? 'bo7'

const addDays = (iso: string, n: number) => { const t = new Date(iso + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10) }
// A game's result as the playoffs need it: each side's goals, by team key.
export type GameScore = (id: number) => { home: string; away: string; homeGoals: number; awayGoals: number } | null

// Brings the playoffs up to date with the results so far: series scores and winners, the next round
// when one ends, and the next game of each series still going (added to the schedule).
// Returns true if anything changed.
// College tournaments on set days (Sean 2026-12-03). A game's date from its round (from 1), its
// series' place in the round and its number in the series (from 0).
export type RoundDates = (round: number, index: number, game: number) => string
const GAMES: Record<SeriesFormat, number> = { single: 1, aggregate: 2, bo3: 3, bo5: 5, bo7: 7 }
const roundsIn = (p: Playoffs) => { if (p.mcintyre) return 4; let n = 1, r = 0; while (n < (p.teams ?? 2)) { n *= 2; r++ } return Math.max(1, r) }

// A conference tournament, all of them ending the same weekend (finalSat, a Saturday):
// - the final: that Saturday, or a series ending that Sunday;
// - the semifinals: one game, the Friday before (when the final is one game too); a series, ending
//   the Sunday before the final's weekend;
// - each round before: the weekend before the next.
// One game on a weekend is its Saturday; two legs, Friday and Saturday; a series, its last days
// ending on the Sunday. Weekends used: weekendsFor.
function confWeeks(p: Playoffs): number[] {
  const L = roundsIn(p), f = (r: number) => roundFormat(p, r + 1), week: number[] = []
  week[L - 1] = 0
  if (L >= 2) week[L - 2] = f(L - 1) === 'single' && f(L - 2) === 'single' ? 0 : -1
  for (let r = L - 3; r >= 0; r--) week[r] = week[r + 1] - 1
  return week
}
export const confWeekends = (p: Playoffs) => 1 - confWeeks(p)[0]
export function confRoundDates(p: Playoffs, finalSat: string): RoundDates {
  const week = confWeeks(p), L = week.length
  return (round, _i, n) => {
    const r = round - 1, f = roundFormat(p, round), sat = addDays(finalSat, 7 * (week[r] ?? 0))
    if (f === 'single') return r === L - 2 && week[r] === 0 ? addDays(sat, -1) : sat
    if (f === 'aggregate') return addDays(sat, n === 0 ? -1 : 0)
    return addDays(sat, 1 - (GAMES[f] - 1) + n)
  }
}
// The national tournament, weekends only, its final on finalSat:
// - the final: that Saturday; the semifinals (the Frozen Four): the Thursday before;
// - two weeks before, the regionals: the first round Thursday (half the regionals) or Friday (the
//   other half), the next round after a day of rest (Saturday or Sunday);
// - any round before: Thursday/Friday of each weekend before.
// A series' later games: a day apart.
export function nationalRoundDates(p: Playoffs, finalSat: string): RoundDates {
  const L = roundsIn(p)
  const regional = (L >= 4 ? [L - 4, L - 3] : L === 3 ? [0] : [])
  const lastRegionalRound = regional.at(-1)
  return (round, i, n) => {
    const r = round - 1
    let d: string
    if (r === L - 1) d = finalSat
    else if (r === L - 2) d = addDays(finalSat, -2)
    // McIntyre: 4 v 5 and 3 v 6 first, so 1 and 2 know what they play for; everyone who goes on rests a day.
    else if (p.mcintyre) d = addDays(finalSat, r === 1 ? -13 : i >= 2 ? -16 : -15)
    else {
      const regionals = lastRegionalRound === undefined ? 1 : Math.max(1, 2 ** (L - 1 - lastRegionalRound))
      const size = Math.max(1, 2 ** (L - 1 - r) / regionals)
      const thursday = Math.floor(i / size) < regionals / 2
      const sat = addDays(finalSat, -14 - 7 * Math.max(0, (regional[0] ?? r) - r))
      d = r === lastRegionalRound && regional.length === 2 ? addDays(sat, thursday ? 0 : 1) : addDays(sat, thursday ? -2 : -1)
    }
    return addDays(d, n)
  }
}

// Unplayed games dated before today (they'd never be reached): moved to their set days, today at
// the earliest, a day after the series' game before.
export function redatePast(p: Playoffs, games: ScheduledGame[], scoreOf: GameScore, dates: RoundDates, today: string) {
  const byId = new Map(games.map((g) => [g.id, g]))
  for (const round of p.rounds) for (const [idx, s] of round.entries()) {
    let before: string | undefined
    for (const [n, id] of s.games.entries()) {
      const g = byId.get(id)
      if (!g) continue
      if (!scoreOf(id) && g.date < today) {
        let d = dates(s.round, idx, n)
        if (d < today) d = today
        if (before && d <= before) d = addDays(before, 1)
        g.date = d
      }
      before = g.date
    }
  }
}

export function updatePlayoffs(p: Playoffs, games: ScheduledGame[], scoreOf: GameScore, firstDate: string, dates?: RoundDates): boolean {
  if (p.error || p.champion) return false
  let changed = false
  let nextId = Math.max(0, ...games.map((g) => g.id)) + 1
  const byId = new Map(games.map((g) => [g.id, g]))
  for (;;) {
    const round = p.rounds[p.rounds.length - 1]
    for (const s of round) {
      const st = seriesState(s, scoreOf)
      if (st.score[0] !== s.wins[0] || st.score[1] !== s.wins[1]) { s.wins = st.score; changed = true }
      if (st.winner && s.winner !== st.winner) { s.winner = st.winner; changed = true }
    }
    if (!round.every((s) => s.winner)) break
    const next = nextRound(p)
    if (!next) { p.champion = round[0].winner; return true }
    p.rounds.push(next); changed = true
  }
  // A game for every series still going that has none waiting to be played.
  const round = p.rounds[p.rounds.length - 1]
  const prevEnd = p.rounds.length > 1
    ? p.rounds[p.rounds.length - 2].flatMap((s) => s.games).map((id) => byId.get(id)!.date).sort().at(-1)!
    : null
  for (const [idx, s] of round.entries()) {
    if (s.winner) continue
    if (s.games.some((id) => !scoreOf(id))) continue
    const fmt = seriesFormat(s), n = s.games.length
    let date = n === 0 ? (prevEnd ? addDays(prevEnd, 2) : firstDate) : addDays(byId.get(s.games[n - 1])!.date, 2)
    // Set days: never before the day after the series' or the last round's last game.
    if (dates) {
      const after = n > 0 ? byId.get(s.games[n - 1])!.date : prevEnd
      const set = dates(s.round, idx, n)
      date = after && set <= after ? addDays(after, 1) : set
    }
    // At a neutral site the better seed is listed as the home team every game.
    const site = p.sites?.[s.round - 1]
    const neutral = typeof site === 'string'
    const homeIce = neutral || HOME_PATTERN[fmt][n % HOME_PATTERN[fmt].length]
    const home = homeIce ? s.teams[0] : s.teams[1], away = homeIce ? s.teams[1] : s.teams[0]
    let rule: ScheduledGame['rule'] = { ot: 'sudden' }
    if (fmt === 'aggregate') {
      if (n === 0) rule = { ot: 'none', leg: 1 }
      else {
        // The second leg: overtime only if the two games together are level.
        const r = scoreOf(s.games[0])!
        const goals = (k: string) => (r.home === k ? r.homeGoals : r.awayGoals)
        rule = { ot: 'aggregate', leg: 2, homeLead: goals(home) - goals(away) }
      }
    }
    const g: ScheduledGame = { id: nextId++, date, home, away, type: 'playoff', rule, ...(neutral ? { site: site || NEUTRAL_SITE } : {}) }
    games.push(g); byId.set(g.id, g); s.games.push(g.id)
    changed = true
  }
  return changed
}

// A series' score so far and its winner, if decided.
export function seriesState(s: Series, scoreOf: GameScore): { score: [number, number]; winner?: string; played: number } {
  if (s.bye) return { score: [0, 0], winner: s.teams[0], played: 0 }
  const fmt = seriesFormat(s)
  const done = s.games.map(scoreOf).filter((r): r is NonNullable<typeof r> => !!r)
  const score: [number, number] = [0, 0]
  if (fmt === 'aggregate') {
    for (const r of done) { score[s.teams.indexOf(r.home)] += r.homeGoals; score[s.teams.indexOf(r.away)] += r.awayGoals }
    if (done.length < 2) return { score, played: done.length }
    if (score[0] !== score[1]) return { score, winner: score[0] > score[1] ? s.teams[0] : s.teams[1], played: 2 }
    // Level after both games (a game from before shootouts): the second game's winner.
    const last = done[1]
    return { score, winner: last.homeGoals > last.awayGoals ? last.home : last.away, played: 2 }
  }
  for (const r of done) if (r.homeGoals !== r.awayGoals) score[s.teams.indexOf(r.homeGoals > r.awayGoals ? r.home : r.away)]++
  const need = TO_WIN[fmt]
  const winner = score[0] >= need ? s.teams[0] : score[1] >= need ? s.teams[1] : undefined
  return { score, winner, played: done.length }
}

// Names for the rounds, from the end: Final, then conference finals and so on.
export function roundName(p: Playoffs, round: number): string {
  const total = totalRounds(p)
  const fromEnd = total - round
  if (fromEnd === 0) return 'Final'
  if (p.mcintyre) {
    if (round === 1) return 'Qualifying round'
    if (round === 2) return 'Elimination round'
    const where = p.format === 'conference8' ? 'Conference' : p.format === 'division4' ? 'Division' : ''
    if (round === 3) return where ? `${where} semifinals` : 'Semifinals'
    return round === 4 ? `${where} finals` : 'Conference finals'
  }
  if (p.format === 'league16' || p.format === 'league8' || p.format === 'league4') return ['Final', 'Semifinals', 'Quarterfinals', round === 1 ? 'First round' : 'Second round'][fromEnd] ?? (round === 1 ? 'First round' : round === 2 ? 'Second round' : `Round ${round}`)
  if (fromEnd === 1) return 'Conference finals'
  if (fromEnd === 2) return p.format === 'division4' || p.format === 'nhl' ? 'Second round' : 'Conference semifinals'
  return 'First round'
}
export function totalRounds(p: Playoffs): number {
  const first = p.rounds[0]?.length ?? 1
  if (p.mcintyre) return 4 + Math.round(Math.log2(Math.max(1, first / 4)))
  return Math.round(Math.log2(first * 2))
}

// Whether a team is out: it lost its last series, and (McIntyre's first round) can't come back in the next.
export function isEliminated(p: Playoffs, key: string): boolean {
  const s = p.rounds.flat().filter((x) => x.teams.includes(key)).at(-1)
  if (!s?.winner || s.winner === key) return false
  return !(p.mcintyre && s.round === 1 && p.rounds.length === 1)
}

// The series a game belongs to.
export function seriesOfGame(p: Playoffs | undefined, id: number): Series | undefined {
  return p?.rounds.flat().find((s) => s.games.includes(id))
}
