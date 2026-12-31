// College (NCAA) schedules: a season of weekends. Conferences play their own games (as weekend
// series at one rink, home-and-home series, or single games), and the rest of a team's games
// are non-conference: in-season tournaments (the Beanpot, the GLI, ...), rivalry games the CPU
// always schedules, the games you pick for your own team, and then games against nearby teams
// until every team has its season's games.
//
// The maker works in this order, each step filling only what the ones before left open:
//   1. tournaments (fixed dates)       2. your own non-conference games
//   3. rivalry games                    4. conference games
//   5. non-conference games until each team has its games
// The rules live in the league structure (schedule.college), so they're saved with the season.
import { gameType, type LeagueStructure, type LeagueTeamRef } from './structure'
import { makeRng, shuffle, type Rng } from './rng'
import type { Schedule, ScheduledGame } from './schedule'
import { MCINTYRE_TEAMS, type SeriesFormat } from './playoffs'

export type SeriesStyle = 'oneSite' | 'homeAndHome' | 'none'
export const SERIES_STYLES: { key: SeriesStyle; label: string }[] = [
  { key: 'homeAndHome', label: 'Weekend home-and-home series' },
  { key: 'oneSite', label: 'Weekend series in one place' },
  { key: 'none', label: 'No series (single games)' },
]

export interface CollegeConference {
  name: string
  games: number            // conference games each team plays
  fewest: number           // games against each conference opponent
  most: number
  style: SeriesStyle
  tournament?: ConfTournament   // its tournament after the season (confTournament gives the default)
}
// A conference's tournament after the regular season (Sean 2026-11-24): its best `teams` by
// conference record (the top seeds get byes up to the next power of two), each round decided as
// `rounds` has it, re-seeded or a fixed bracket; its champion gets the conference's auto-bid to the
// national tournament. With no tournament, the auto-bid goes to the regular-season champion.
export interface ConfTournament {
  on: boolean
  teams: number
  rounds: SeriesFormat[]   // from the first round
  reseed: boolean
  mcintyre?: boolean       // with 8 teams: a McIntyre final eight (playoffs.ts)
  autoBid: boolean
  sites?: (string | null)[]   // by round: a neutral site's arena ('' unnamed), or null/missing for the better seed's rink
}
// Roughly as each conference has it (2025-26): who's in, and each round's series.
// Semifinals and final at a neutral site where the conference holds them at one.
const CONF_TOURNAMENTS: Record<string, Pick<ConfTournament, 'teams' | 'rounds' | 'sites'>> = {
  'Hockey East': { teams: 11, rounds: ['single', 'single', 'single', 'single'], sites: [null, null, 'TD Garden', 'TD Garden'] },
  NCHC: { teams: 8, rounds: ['bo3', 'single', 'single'], sites: [null, 'Xcel Energy Center', 'Xcel Energy Center'] },
  'Big 10': { teams: 7, rounds: ['bo3', 'single', 'single'] },
  ECAC: { teams: 12, rounds: ['single', 'bo3', 'single', 'single'], sites: [null, null, 'Herb Brooks Arena', 'Herb Brooks Arena'] },
  'Atlantic Hockey': { teams: 9, rounds: ['single', 'bo3', 'single', 'single'] },
  'Central Collegiate Hockey Association': { teams: 8, rounds: ['bo3', 'bo3', 'single'] },
  CCHA: { teams: 8, rounds: ['bo3', 'bo3', 'single'] },   // the name FHM's 2026-27 export uses
}
// A conference's tournament rules, the defaults where it has none, its teams within its size.
export function confTournament(c: CollegeConference, size: number): ConfTournament {
  const real = CONF_TOURNAMENTS[c.name]
  const held = size >= 2 && c.name !== 'Independents'
  const t = c.tournament ?? { on: held, teams: real?.teams ?? Math.min(8, size), rounds: real?.rounds.slice() ?? ['bo3', 'single', 'single', 'single'], reseed: true, autoBid: held, sites: real?.sites?.slice() ?? [] }
  const teams = Math.max(2, Math.min(size, t.teams)), mcintyre = !!t.mcintyre && teams === MCINTYRE_TEAMS, rounds = t.rounds.slice()
  if (mcintyre) while (rounds.length < 4) rounds.push('single')
  return { ...t, on: t.on && size >= 2, teams, mcintyre, rounds, sites: (t.sites ?? []).slice() }
}
export interface CollegeTournament {
  name: string
  on: boolean
  neutral?: boolean        // at a neutral site (missing: as before, neutral when it names a site)
  site: string             // the neutral site's arena ('' unnamed: "a neutral site")
  host: string             // not at a neutral site: the team whose rink it's at ('' none set)
  dates: [string, string]  // day 1 (semifinals), day 2 (final and third place)
  pool: string[]           // the teams it can invite; with more than 4, it rotates by season
  exempt: boolean          // its games don't count against the most games a team can play
}
// Where a tournament's games are: its neutral site's arena ("a neutral site" if unnamed), or
// undefined at the host's rink.
export const tournamentIsNeutral = (t: CollegeTournament) => t.neutral ?? !!t.site
export const tournamentSite = (t: CollegeTournament) => (tournamentIsNeutral(t) ? t.site || 'a neutral site' : undefined)

export interface CollegeRivalry {
  name?: string            // shown under its games on the schedule ("Rivalry game" if none)
  a: string
  b: string
  // One game at a home rink, one at a neutral site, two games at the same rink, or home-and-home.
  style: 'single' | 'neutral' | 'oneSite' | 'homeAndHome'
  site: string             // the arena of a neutral-site game, or ''
  // Its weekend every season: the `week`-th (1-4) weekend of `month` (10, 11, 12, 1 or 2), a weekend
  // being a Friday and the Saturday after it, counted by Saturdays; a single game is on the Saturday.
  // No week: any weekend both teams are free.
  week?: number
  month?: number
  date?: string            // before week and month: a set date (read as its weekend)
}

export const RIVALRY_MONTHS: [number, string][] = [[10, 'October'], [11, 'November'], [12, 'December'], [1, 'January'], [2, 'February']]

// The rivalry's week and month (from an old set date too), or null for any weekend.
export function rivalryWeek(r: CollegeRivalry): { week: number; month: number } | null {
  if (r.week && r.month) return { week: r.week, month: r.month }
  if (!r.date) return null
  const sat = addDays(r.date, (6 - weekday(r.date) + 7) % 7 - (weekday(r.date) === 0 ? 7 : 0))   // its weekend's Saturday
  const week = Math.min(4, Math.ceil(Number(sat.slice(8, 10)) / 7)), month = Number(sat.slice(5, 7))
  return RIVALRY_MONTHS.some(([m]) => m === month) ? { week, month } : null
}
// That weekend's Saturday in the season starting in `year` (October to December that year,
// January and February the next).
export function rivalrySaturday(r: CollegeRivalry, year: number): string | null {
  const w = rivalryWeek(r)
  return w ? nth(w.month >= 8 ? year : year + 1, w.month, 6, w.week) : null
}
export interface CollegeUserGame {
  team: string             // your team when it was added
  opponent: string
  date: string             // the day (the Friday for two games)
  where: 'home' | 'away' | 'neutral'
  site: string             // for a neutral site
  games: 1 | 2
}
export interface CollegeRules {
  maxGames: number                   // the most games a team plays (the NCAA's 34)
  alaskaExempt: boolean              // a visit to Alaska doesn't count against the visitors' most
  conferenceStart: string            // conference play from this day
  dark: [string, string][]           // no games from-to (exams, the holidays)
  conferences: CollegeConference[]
  tournaments: CollegeTournament[]
  rivalries: CollegeRivalry[]
  userGames: CollegeUserGame[]
}

// A game as the maker makes it; a tournament's day-2 games wait for day 1 (see `pending`).
export interface CollegeGame extends ScheduledGame { site?: string; event?: string; exempt?: boolean }
export interface PendingGame {
  date: string
  from: [number, number]   // day 1's two game ids
  pick: 'winners' | 'losers'
  event: string
  site?: string
  exempt?: boolean
  host?: string            // a hosted tournament: the host's key (home when it plays) and its rink for the others
  hostRink?: string
}

// ------------------------------------------------------------------ where the schools are

// Each school's rink (latitude, longitude, state), by its key (tools/ncaa-names.json).
export const SCHOOL_SITES: Record<string, [number, number, string]> = {
  AF: [38.99, -104.86, 'CO'], UAF: [64.86, -147.82, 'AK'], UAA: [61.19, -149.82, 'AK'], ASU: [33.42, -111.93, 'AZ'],
  AWP: [41.39, -73.96, 'NY'], AUG: [43.53, -96.74, 'SD'], BSU: [47.47, -94.88, 'MN'], BEN: [42.39, -71.22, 'MA'],
  BC: [42.34, -71.17, 'MA'], BU: [42.35, -71.1, 'MA'], BGS: [41.38, -83.63, 'OH'], BRN: [41.83, -71.4, 'RI'],
  CAN: [42.93, -78.85, 'NY'], CLK: [44.66, -74.99, 'NY'], COL: [42.82, -75.54, 'NY'], CC: [38.85, -104.82, 'CO'],
  COR: [42.45, -76.48, 'NY'], DAR: [43.7, -72.29, 'NH'], DEN: [39.68, -104.96, 'CO'], FSU: [43.69, -85.48, 'MI'],
  HU: [42.37, -71.12, 'MA'], HC: [42.24, -71.81, 'MA'], LSS: [46.49, -84.36, 'MI'], LIN: [38.79, -90.5, 'MO'],
  LIU: [40.69, -73.98, 'NY'], ME: [44.9, -68.67, 'ME'], UMA: [42.39, -72.53, 'MA'], MC: [42.67, -71.12, 'MA'],
  MOH: [39.51, -84.73, 'OH'], MI: [42.28, -83.74, 'MI'], MSU: [42.73, -84.48, 'MI'], MTU: [47.12, -88.55, 'MI'],
  MN: [44.97, -93.23, 'MN'], UMD: [46.82, -92.08, 'MN'], MNS: [44.15, -94.0, 'MN'], UNH: [43.14, -70.93, 'NH'],
  NIA: [43.14, -79.04, 'NY'], UND: [47.92, -97.07, 'ND'], NEU: [42.34, -71.09, 'MA'], NMU: [46.56, -87.41, 'MI'],
  ND: [41.7, -86.24, 'IN'], OSU: [40.0, -83.02, 'OH'], UNO: [41.26, -96.01, 'NE'], PSU: [40.8, -77.86, 'PA'],
  PU: [40.34, -74.66, 'NJ'], PC: [41.84, -71.44, 'RI'], QU: [41.42, -72.89, 'CT'], RPI: [42.73, -73.68, 'NY'],
  RIT: [43.08, -77.67, 'NY'], RMU: [40.51, -80.22, 'PA'], SHU: [41.22, -73.24, 'CT'], SCS: [45.55, -94.15, 'MN'],
  SLU: [44.59, -75.16, 'NY'], UST: [44.94, -93.19, 'MN'], STO: [42.06, -71.1, 'MA'], UCN: [41.81, -72.25, 'CT'],
  UML: [42.65, -71.32, 'MA'], UC: [42.82, -73.93, 'NY'], UVM: [44.48, -73.2, 'VT'], WMU: [42.28, -85.61, 'MI'],
  WIS: [43.08, -89.41, 'WI'], YU: [41.31, -72.93, 'CT'], MRY: [38.65, -90.51, 'MO'],
}

// The middle of each US state and Canadian province, for a team added by hand.
export const STATE_CENTRES: Record<string, [number, number]> = {
  AL: [32.8, -86.8], AK: [61.4, -150.0], AZ: [33.7, -111.9], AR: [34.9, -92.4], CA: [36.8, -119.4], CO: [39.1, -105.4],
  CT: [41.6, -72.7], DE: [39.0, -75.5], DC: [38.9, -77.0], FL: [27.8, -81.7], GA: [33.0, -83.6], HI: [21.1, -157.5],
  ID: [44.2, -114.5], IL: [40.3, -89.0], IN: [39.8, -86.3], IA: [42.0, -93.2], KS: [38.5, -96.7], KY: [37.7, -84.7],
  LA: [31.2, -91.9], ME: [44.7, -69.4], MD: [39.1, -76.8], MA: [42.2, -71.5], MI: [43.3, -84.5], MN: [45.7, -93.9],
  MS: [32.7, -89.7], MO: [38.5, -92.3], MT: [46.9, -110.5], NE: [41.1, -98.3], NV: [38.3, -117.1], NH: [43.5, -71.6],
  NJ: [40.3, -74.5], NM: [34.8, -106.2], NY: [42.2, -74.9], NC: [35.6, -79.8], ND: [47.5, -99.8], OH: [40.4, -82.8],
  OK: [35.6, -96.9], OR: [44.6, -122.1], PA: [40.6, -77.2], RI: [41.7, -71.5], SC: [33.9, -80.9], SD: [44.3, -99.4],
  TN: [35.7, -86.7], TX: [31.1, -97.6], UT: [40.2, -111.9], VT: [44.0, -72.7], VA: [37.8, -78.2], WA: [47.4, -121.5],
  WV: [38.5, -81.0], WI: [44.3, -89.6], WY: [42.8, -107.3],
  AB: [53.9, -116.6], BC: [53.7, -127.6], MB: [53.8, -98.8], NB: [46.5, -66.2], NL: [53.1, -57.7], NS: [44.7, -63.7],
  ON: [50.0, -85.3], PE: [46.5, -63.4], QC: [52.9, -73.5], SK: [52.9, -106.5],
}

export const STATE_NAMES: Record<string, string> = {
  AL: 'Alabama', AK: 'Alaska', AZ: 'Arizona', AR: 'Arkansas', CA: 'California', CO: 'Colorado', CT: 'Connecticut', DE: 'Delaware',
  DC: 'District of Columbia', FL: 'Florida', GA: 'Georgia', HI: 'Hawaii', ID: 'Idaho', IL: 'Illinois', IN: 'Indiana', IA: 'Iowa',
  KS: 'Kansas', KY: 'Kentucky', LA: 'Louisiana', ME: 'Maine', MD: 'Maryland', MA: 'Massachusetts', MI: 'Michigan', MN: 'Minnesota',
  MS: 'Mississippi', MO: 'Missouri', MT: 'Montana', NE: 'Nebraska', NV: 'Nevada', NH: 'New Hampshire', NJ: 'New Jersey',
  NM: 'New Mexico', NY: 'New York', NC: 'North Carolina', ND: 'North Dakota', OH: 'Ohio', OK: 'Oklahoma', OR: 'Oregon',
  PA: 'Pennsylvania', RI: 'Rhode Island', SC: 'South Carolina', SD: 'South Dakota', TN: 'Tennessee', TX: 'Texas', UT: 'Utah',
  VT: 'Vermont', VA: 'Virginia', WA: 'Washington', WV: 'West Virginia', WI: 'Wisconsin', WY: 'Wyoming',
  AB: 'Alberta', BC: 'British Columbia', MB: 'Manitoba', NB: 'New Brunswick', NL: 'Newfoundland and Labrador', NS: 'Nova Scotia',
  ON: 'Ontario', PE: 'Prince Edward Island', QC: 'Quebec', SK: 'Saskatchewan',
}

// A team's rink: its school's, or the middle of its state.
export function siteOf(key: string, state?: string): [number, number] | null {
  const s = SCHOOL_SITES[key]
  if (s) return [s[0], s[1]]
  return state && STATE_CENTRES[state] ? STATE_CENTRES[state] : null
}
export const stateOf = (key: string, state?: string) => state ?? SCHOOL_SITES[key]?.[2]

// Miles between two rinks (unknown: as if 600 miles away).
function miles(a: [number, number] | null, b: [number, number] | null): number {
  if (!a || !b) return 600
  const r = Math.PI / 180, dLat = (b[0] - a[0]) * r, dLon = (b[1] - a[1]) * r
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dLon / 2) ** 2
  return 3959 * 2 * Math.asin(Math.sqrt(h))
}

// ------------------------------------------------------------------ dates

export const addDays = (iso: string, d: number) => {
  const t = new Date(iso + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + d)
  return t.toISOString().slice(0, 10)
}
const weekday = (iso: string) => new Date(iso + 'T12:00:00Z').getUTCDay()   // 0 Sunday ... 5 Friday
// The first `dow` (0-6) on or after `iso`.
const onOrAfter = (iso: string, dow: number) => addDays(iso, (dow - weekday(iso) + 7) % 7)
// The n-th (1-based) `dow` of a month.
const nth = (year: number, month: number, dow: number, n: number) => addDays(onOrAfter(`${year}-${String(month).padStart(2, '0')}-01`, dow), 7 * (n - 1))

export interface Weekend { fri: string; days: string[] }   // its playable days (Fri, Sat)
export function weekendsOf(first: string, last: string, dark: [string, string][]): Weekend[] {
  const isDark = (d: string) => dark.some(([a, b]) => d >= a && d <= b)
  const out: Weekend[] = []
  for (let fri = onOrAfter(addDays(first, -1), 5); fri <= last; fri = addDays(fri, 7)) {
    const days = [fri, addDays(fri, 1)].filter((d) => d >= first && d <= last && !isDark(d))
    if (days.length) out.push({ fri, days })
  }
  return out
}

// ------------------------------------------------------------------ the rules to start with

const startYear = (season: string) => Number(season.slice(0, 4)) || new Date().getFullYear()

// The real conferences' ways of playing (2026-27), by name; any other conference plays two
// games against each opponent, as single games.
const CONFERENCE_DEFAULTS: Record<string, Omit<CollegeConference, 'name'>> = {
  'Hockey East': { games: 24, fewest: 2, most: 3, style: 'homeAndHome' },
  ECAC: { games: 22, fewest: 2, most: 2, style: 'none' },
  'Big 10': { games: 24, fewest: 4, most: 4, style: 'oneSite' },
  'Big Ten': { games: 24, fewest: 4, most: 4, style: 'oneSite' },
  NCHC: { games: 24, fewest: 2, most: 4, style: 'oneSite' },
  'Central Collegiate Hockey Association': { games: 24, fewest: 2, most: 4, style: 'oneSite' },
  CCHA: { games: 24, fewest: 2, most: 4, style: 'oneSite' },
  'Atlantic Hockey': { games: 26, fewest: 2, most: 4, style: 'oneSite' },
  'Atlantic Hockey America': { games: 26, fewest: 2, most: 4, style: 'oneSite' },
  Independents: { games: 0, fewest: 0, most: 0, style: 'none' },
}

export function conferenceDefaults(name: string, teams: number): CollegeConference {
  const d = CONFERENCE_DEFAULTS[name] ?? { games: 2 * Math.min(12, Math.max(0, teams - 1)), fewest: 2, most: 2, style: 'none' as const }
  return { name, ...inReach(d, teams) }
}
// Fewer or more teams than the conference had: the same games, within reach.
function inReach(d: Omit<CollegeConference, 'name' | 'tournament'>, teams: number): Omit<CollegeConference, 'name' | 'tournament'> {
  const opp = Math.max(0, teams - 1)
  let { fewest, most, style } = d
  // Too many opponents to play them all that often (over 30 games): fewer games against each.
  if (opp * fewest > 30) { fewest = opp * 2 <= 30 ? 2 : 1; if (fewest === 1) { most = Math.max(2, most); style = 'none' } }
  let games = opp === 0 ? 0 : Math.min(Math.max(d.games, opp * fewest), opp * most)
  // Series with an odd number of teams: each team's extra series must be even in number to
  // share out evenly.
  if (teams % 2 === 1 && style !== 'none' && most - fewest >= 2 && ((games - opp * fewest) / 2) % 2 === 1) games -= 2
  return { games, fewest, most, style }
}
// A conference that had `was` teams and has `teams` now: its starting rules for the new number if it
// still had those, else its own, within reach.
export function fitConference(c: CollegeConference, was: number, teams: number): CollegeConference {
  if (was === teams) return c
  const d = conferenceDefaults(c.name, was)
  const untouched = d.games === c.games && d.fewest === c.fewest && d.most === c.most && d.style === c.style
  return untouched ? { ...c, ...conferenceDefaults(c.name, teams) } : { ...c, ...inReach(c, teams) }
}

export function defaultCollegeRules(structure: LeagueStructure, refs: LeagueTeamRef[]): CollegeRules {
  const y = startYear(structure.season)
  const has = (k: string) => refs.some((r) => r.key === k)
  const keep = (ks: string[]) => ks.filter(has)
  const tournaments: CollegeTournament[] = [
    // The first two Mondays in February, at TD Garden.
    { name: 'Beanpot', on: true, site: 'TD Garden', host: '', dates: [nth(y + 1, 2, 1, 1), nth(y + 1, 2, 1, 2)], pool: keep(['BC', 'BU', 'HU', 'NEU']), exempt: false },
    // Between Christmas and New Year's, at Van Andel Arena: Michigan Tech and Michigan State, with
    // two more teams each year (2026: Western Michigan and Lindenwood).
    { name: 'Great Lakes Invitational', on: true, site: 'Van Andel Arena', host: '', dates: [`${y}-12-29`, `${y}-12-30`], pool: keep(['MTU', 'MSU', 'WMU', 'LIN']), exempt: false },
    // The North Star College Cup (2014–2017): four of Minnesota's schools at Xcel Energy Center,
    // a late-January weekend, the field rotating each season.
    { name: 'North Star College Cup', on: true, site: 'Xcel Energy Center', host: '', dates: [nth(y + 1, 1, 5, 4), addDays(nth(y + 1, 1, 5, 4), 1)], pool: keep(['MN', 'UMD', 'MNS', 'SCS', 'BSU', 'UST']), exempt: false },
  ]
  const rivalries: CollegeRivalry[] = [
    { a: 'MN', b: 'UND', style: 'oneSite', site: '', date: '' },
    // Red Hot Hockey: Thanksgiving Saturday at Madison Square Garden.
    { a: 'BU', b: 'COR', style: 'neutral', site: 'Madison Square Garden', week: 4, month: 11 },
  ].filter((r) => has(r.a) && has(r.b)) as CollegeRivalry[]
  const confs = structure.conferences.map((c) => conferenceDefaults(c.name, refs.filter((r) => r.conference === c.name).length))
  return {
    maxGames: 34, alaskaExempt: true,
    conferenceStart: onOrAfter(`${y}-10-20`, 5),
    // Exams and the holidays.
    dark: [[`${y}-12-14`, `${y}-12-27`]],
    conferences: confs, tournaments, rivalries, userGames: [],
  }
}

// The season's first and last days for a college season starting in `season`'s year: the first
// Friday of October to the first Saturday of March (conference tournaments follow).
export function collegeSeasonDays(season: string): { firstDay: string; lastDay: string } {
  const y = startYear(season)
  return { firstDay: onOrAfter(`${y}-10-01`, 5), lastDay: onOrAfter(`${y + 1}-03-01`, 6) }
}

// Keeps the rules in step with the alignment: a conference for each of the structure's, teams
// that have left the league out of the tournaments and rivalries.
export function alignCollegeRules(rules: CollegeRules, structure: LeagueStructure, refs: LeagueTeamRef[]): CollegeRules {
  const keys = new Set(refs.map((r) => r.key))
  const conferences = structure.conferences.map((c) => rules.conferences.find((x) => x.name === c.name) ?? conferenceDefaults(c.name, refs.filter((r) => r.conference === c.name).length))
  return {
    ...rules, conferences,
    tournaments: rules.tournaments.map((t) => ({ ...t, pool: t.pool.filter((k) => keys.has(k)) })),
    rivalries: rules.rivalries.filter((r) => keys.has(r.a) && keys.has(r.b)),
    userGames: rules.userGames.filter((g) => keys.has(g.team) && keys.has(g.opponent)),
  }
}

// ------------------------------------------------------------------ checking the rules

export function collegeProblems(rules: CollegeRules, refs: LeagueTeamRef[], s: LeagueStructure['schedule']): string[] {
  const out: string[] = []
  for (const c of rules.conferences) {
    const n = refs.filter((r) => r.conference === c.name).length
    if (n < 2 || c.games === 0) continue
    if (c.fewest > c.most) out.push(`${c.name}: the fewest games against an opponent is more than the most.`)
    else if (c.games < (n - 1) * c.fewest) out.push(`${c.name}: ${c.games} conference games is too few to play its ${n - 1} opponents ${c.fewest} times each (${(n - 1) * c.fewest}).`)
    else if (c.games > (n - 1) * c.most) out.push(`${c.name}: ${c.games} conference games is too many to play its ${n - 1} opponents at most ${c.most} times each (${(n - 1) * c.most}).`)
    if (c.games > rules.maxGames) out.push(`${c.name}: ${c.games} conference games is more than the ${rules.maxGames} a team plays.`)
  }
  // More auto-bids than the national tournament has places is checked where its size is known (Franchise).
  for (const t of rules.tournaments.filter((x) => x.on)) {
    if (t.pool.length < 4) out.push(`The ${t.name} needs 4 teams; it has ${t.pool.length}.`)
    if (!(t.dates[1] > t.dates[0])) out.push(`The ${t.name}'s second day must come after its first.`)
  }
  const weekends = weekendsOf(s.firstDay, s.lastDay, rules.dark)
  const year = Number(s.firstDay.slice(0, 4))
  const nameOf = (k: string) => refs.find((x) => x.key === k)?.name ?? k
  for (const r of rules.rivalries) {
    const sat = rivalrySaturday(r, year), w = rivalryWeek(r)
    if (!sat || !w) continue
    const playable = weekends.some((x) => x.days.includes(sat) && (r.style !== 'oneSite' && r.style !== 'homeAndHome' || x.days.length === 2))
    if (!playable) out.push(`${nameOf(r.a)}-${nameOf(r.b)}: the ${['1st', '2nd', '3rd', '4th'][w.week - 1]} weekend of ${RIVALRY_MONTHS.find(([m]) => m === w.month)![1]} isn't in the season this year (before the first day, after the last, or in the December break).`)
  }
  if (weekends.length * 2 < rules.maxGames) out.push(`There are only ${weekends.length} weekends between the first and last day: too few for ${rules.maxGames} games.`)
  return out
}

// ------------------------------------------------------------------ making the schedule

// The teams' listed rivals (Team editor > School) in other conferences, as non-conference rivalry
// games every season, unless the rules already have a rivalry for the two (Sean 2026-11-25). Two
// conferences with the same series style: played that way (a single game where it has no series);
// different styles: two games at the same rink.
export function listedRivalries(teams: LeagueTeamRef[], rules: CollegeRules): CollegeRivalry[] {
  const byKey = new Map(teams.map((t) => [t.key, t]))
  const styleOf = (conf: string) => rules.conferences.find((c) => c.name === conf)?.style ?? 'none'
  const pair = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`)
  const seen = new Set(rules.rivalries.map((r) => pair(r.a, r.b)))
  const out: CollegeRivalry[] = []
  for (const t of teams) for (const k of t.rivals ?? []) {
    const o = byKey.get(k)
    if (!o || o.conference === t.conference || seen.has(pair(t.key, k))) continue
    seen.add(pair(t.key, k))
    const sa = styleOf(t.conference), sb = styleOf(o.conference)
    const style: CollegeRivalry['style'] = sa !== sb ? 'oneSite' : sa === 'none' ? 'single' : sa
    const [a, b] = t.key < k ? [t.key, k] : [k, t.key]
    out.push({ a, b, style, site: '' })
  }
  return out
}

interface Unit { a: number; b: number; host: number; kind: 'oneSite' | 'homeAndHome' | 'single' }

// The best of a few tries (each from its own seed): the fewest games short, then the most even
// home and away games.
export function makeCollegeSchedule(teams: LeagueTeamRef[], structure: LeagueStructure, rules: CollegeRules, seed: number, states: Record<string, string | undefined> = {}): Schedule & { pending: PendingGame[] } {
  let best: (Schedule & { pending: PendingGame[] }) | null = null, bestScore = Infinity
  for (let k = 0; k < 12; k++) {
    const sch = makeOnce(teams, structure, rules, seed + k, states)
    const c = checkCollegeSchedule(sch, teams, rules, states)
    const score = c.perTeam.reduce((t, p) => t + Math.max(0, rules.maxGames - p.counted) * 100 + Math.abs(p.home - p.away), 0)
    if (score < bestScore) { best = sch; bestScore = score }
    if (score === 0) break
  }
  return best!
}

function makeOnce(teams: LeagueTeamRef[], structure: LeagueStructure, rules: CollegeRules, seed: number, states: Record<string, string | undefined>): Schedule & { pending: PendingGame[] } {
  const rng: Rng = makeRng(seed)
  const s = structure.schedule
  const notes: string[] = []
  const n = teams.length
  const idx = new Map(teams.map((t, i) => [t.key, i]))
  const sites = teams.map((t) => siteOf(t.key, states[t.key]))
  const inAlaska = teams.map((t) => stateOf(t.key, states[t.key]) === 'AK')
  const dist = (i: number, j: number) => miles(sites[i], sites[j])
  const weekends = weekendsOf(s.firstDay, s.lastDay, rules.dark)
  const busy = teams.map(() => new Set<string>())
  const games: CollegeGame[] = []
  const pending: PendingGame[] = []
  const home = new Array(n).fill(0), away = new Array(n).fill(0), counted = new Array(n).fill(0)
  const pairGames = new Map<string, number>()
  const pk = (i: number, j: number) => (i < j ? `${i}|${j}` : `${j}|${i}`)
  let alaskaTrips = new Array(n).fill(0)
  const free = (i: number, d: string) => !busy[i].has(d)

  // One game: who's home, the day, and whether it counts against the most games.
  const add = (h: number, a: number, date: string, extra: { site?: string; event?: string; exempt?: boolean } = {}) => {
    busy[h].add(date); busy[a].add(date)
    // Tournament games are non-conference games whoever plays in them.
    const g: CollegeGame = { id: 0, date, home: teams[h].key, away: teams[a].key, type: extra.event ? 'nonConference' : gameType(teams[h], teams[a]) }
    if (extra.site) g.site = extra.site
    if (extra.event) g.event = extra.event
    if (extra.exempt) g.exempt = true
    games.push(g)
    pairGames.set(pk(h, a), (pairGames.get(pk(h, a)) ?? 0) + 1)
    if (!extra.site) { home[h]++; away[a]++ }
    if (!extra.exempt) {
      counted[h]++
      // A visit to Alaska doesn't count against the visitors' games.
      if (rules.alaskaExempt && inAlaska[h] && !inAlaska[a] && !extra.site) alaskaTrips[a]++
      else counted[a]++
    }
  }

  // 1. Tournaments: day 1's semifinals; day 2's games come once day 1 is played.
  const year = startYear(structure.season)
  for (const t of rules.tournaments.filter((x) => x.on)) {
    const pool = t.pool.filter((k) => idx.has(k))
    if (pool.length < 4) { notes.push(`The ${t.name} is left out: it has ${pool.length} teams.`); continue }
    // More than four: the field rotates each season.
    const start = pool.length > 4 ? year % pool.length : 0
    const field = [0, 1, 2, 3].map((k) => idx.get(pool[(start + k) % pool.length])!)
    const clash = field.find((i) => !free(i, t.dates[0]) || !free(i, t.dates[1]))
    if (clash !== undefined) { notes.push(`The ${t.name} is left out: ${teams[clash].name} already plays on its dates.`); continue }
    // The semifinals rotate on a 3-year cycle (Sean 2026-12-02): with the field in its listed order
    // A B C D, A-B and C-D one year, A-C and B-D the next, A-D and B-C the next, then again. Who's
    // listed first in each game (the home side) is drawn.
    const cycle = [[0, 1, 2, 3], [0, 2, 1, 3], [0, 3, 1, 2]][year % 3]
    const order = cycle.map((k) => field[k])
    for (const at of [0, 2]) if (rng() < 0.5) [order[at], order[at + 1]] = [order[at + 1], order[at]]
    const site = tournamentSite(t)
    const hostIdx = !site && t.host ? idx.get(t.host) : undefined
    // At a host's rink: every game is there. The host is the home team in its own games; a game
    // between two others is at "<host>'s rink" (a neutral site for both).
    const hostRink = hostIdx !== undefined ? `${teams[hostIdx].place ?? teams[hostIdx].name}'s rink` : undefined
    const extra = { site, event: `${t.name} semifinal`, exempt: t.exempt }
    const pairs: [number, number][] = [[order[0], order[1]], [order[2], order[3]]].map(([x, y]) => (y === hostIdx ? [y, x] : [x, y]) as [number, number])
    const first = games.length
    for (const [h, a] of pairs) add(h, a, t.dates[0], hostRink && h !== hostIdx ? { ...extra, site: hostRink } : extra)
    for (const i of field) busy[i].add(t.dates[1])
    for (const i of field) if (!t.exempt) counted[i]++   // day 2's game, to come
    const ids: [number, number] = [first, first + 1]   // positions now; ids once numbered
    pending.push({ date: t.dates[1], from: ids, pick: 'winners', event: `${t.name} final`, site, exempt: t.exempt || undefined, host: hostRink ? t.host : undefined, hostRink })
    pending.push({ date: t.dates[1], from: ids, pick: 'losers', event: `${t.name} third place`, site, exempt: t.exempt || undefined, host: hostRink ? t.host : undefined, hostRink })
  }

  // A weekend's two days for a pair: both free, both days playable.
  const weekendOf = (date: string) => weekends.find((w) => w.days.includes(date))
  const placeUnit = (u: Unit, w: Weekend, event?: string, site?: string): boolean => {
    const [a, b] = [u.a, u.b]
    if (u.kind === 'single') {
      const day = shuffle(w.days, rng).find((d) => free(a, d) && free(b, d))
      if (!day) return false
      add(u.host, u.host === a ? b : a, day, { event, site })
      return true
    }
    if (w.days.length < 2 || !w.days.every((d) => free(a, d) && free(b, d))) return false
    const other = u.host === a ? b : a
    if (u.kind === 'oneSite') { for (const d of w.days) add(u.host, other, d, { event, site }) }
    else { add(u.host, other, w.days[0], { event, site: undefined }); add(other, u.host, w.days[1], { event, site: undefined }) }
    return true
  }

  // 2. Your own non-conference games, on the days you picked.
  for (const g of rules.userGames) {
    const i = idx.get(g.team), j = idx.get(g.opponent)
    if (i === undefined || j === undefined) continue
    const [h, a] = g.where === 'away' ? [j, i] : [i, j]
    const site = g.where === 'neutral' ? g.site || 'a neutral site' : undefined
    const days = g.games === 2 ? [g.date, addDays(g.date, 1)] : [g.date]
    if (!days.every((d) => free(i, d) && free(j, d))) { notes.push(`Your game against ${teams[j].name} on ${g.date} is left out: one of the teams already plays that day.`); continue }
    for (const d of days) add(h, a, d, { site })
  }

  // 3. Rivalry games: on their day, or a free weekend (the home team alternating each season).
  for (const r of [...rules.rivalries, ...listedRivalries(teams, rules)]) {
    let a = idx.get(r.a), b = idx.get(r.b)
    if (a === undefined || b === undefined) continue
    if (year % 2 === 1) [a, b] = [b, a]
    // (A one-game rivalry with a site, from before 'neutral', is a neutral-site game.)
    const neutral = r.style === 'neutral' || (r.style === 'single' && !!r.site)
    const site = neutral ? r.site || 'a neutral site' : undefined
    const u: Unit = { a, b, host: a, kind: r.style === 'single' || r.style === 'neutral' ? 'single' : r.style }
    const event = r.name?.trim() || 'Rivalry game'
    let ok = false
    const sat = rivalrySaturday(r, year)
    if (sat) {
      const w = u.kind === 'single' ? { fri: sat, days: [sat] } : weekendOf(sat)
      ok = !!w && placeUnit(u, w, event, site)
    } else {
      for (const w of shuffle(weekends, rng)) if (placeUnit(u, w, event, site)) { ok = true; break }
    }
    if (!ok) notes.push(`The ${teams[a].name}-${teams[b].name} rivalry game is left out: no day both teams are free.`)
  }

  // 4. Conference games.
  const confWeekends = weekends.filter((w) => w.fri >= addDays(rules.conferenceStart, -1))
  const units: Unit[] = []
  for (const c of rules.conferences) {
    const members = teams.map((t, i) => (t.conference === c.name ? i : -1)).filter((i) => i >= 0)
    const m = members.length
    if (m < 2 || c.games <= 0) continue
    const opp = m - 1
    const base = c.fewest, room = c.most - c.fewest
    // Each team's games over `fewest` against everyone: shared out round by round (a round-robin,
    // turned for each season), in steps of a weekend series where the style has series.
    const count = new Map<string, number>()
    for (let x = 0; x < m; x++) for (let y = x + 1; y < m; y++) count.set(pk(members[x], members[y]), base)
    const need = new Map(members.map((i) => [i, Math.max(0, c.games - opp * base)]))
    const step = c.style !== 'none' && room >= 2 ? 2 : 1
    const order = shuffle(members, rng)
    const rounds = roundRobin(order)
    for (let pass = 0; pass < 8; pass++) {
      let moved = false
      for (const round of rounds) for (const [x, y] of round) {
        const key = pk(x, y), have = count.get(key)! - base
        const inc = Math.min(step, need.get(x)!, need.get(y)!, room - have)
        if (inc <= 0) continue
        count.set(key, count.get(key)! + inc); need.set(x, need.get(x)! - inc); need.set(y, need.get(y)! - inc); moved = true
      }
      if (!moved) break
    }
    // Still short (an odd number of teams, say): one game more where it fits.
    for (const [x] of [...need].filter(([, v]) => v > 0)) {
      for (const y of members) {
        if (y === x || need.get(x)! <= 0 || need.get(y)! <= 0) continue
        const key = pk(x, y)
        if (count.get(key)! < c.most) { count.set(key, count.get(key)! + 1); need.set(x, need.get(x)! - 1); need.set(y, need.get(y)! - 1) }
      }
    }
    const short = [...need].filter(([, v]) => v > 0)
    if (short.length) notes.push(`${c.name}: ${short.map(([i, v]) => `${teams[i].name} ${v} short`).join(', ')} of ${c.games} conference games (the conference's limits don't share out evenly).`)
    // The series and single games, each with its host (whoever has fewer home games so far).
    const confHome = new Map(members.map((i) => [i, 0]))
    const pairs = shuffle([...count], rng)
    const host = (x: number, y: number) => {
      const hx = confHome.get(x)!, hy = confHome.get(y)!
      return hx < hy ? x : hy < hx ? y : rng() < 0.5 ? x : y
    }
    for (const [key, total] of pairs) {
      const [x, y] = key.split('|').map(Number)
      let left = total
      while (left >= 2 && c.style !== 'none') {
        if (c.style === 'oneSite') { const h = host(x, y); units.push({ a: x, b: y, host: h, kind: 'oneSite' }); confHome.set(h, confHome.get(h)! + 2) }
        else { const h = host(x, y); units.push({ a: x, b: y, host: h, kind: 'homeAndHome' }); confHome.set(x, confHome.get(x)! + 1); confHome.set(y, confHome.get(y)! + 1) }
        left -= 2
      }
      while (left > 0) { const h = host(x, y); units.push({ a: x, b: y, host: h, kind: 'single' }); confHome.set(h, confHome.get(h)! + 1); left-- }
    }
  }
  // Onto the weekends: each weekend, the units of the teams with the most still to play for the
  // weekends left go first.
  const daysNeeded = (u: Unit) => (u.kind === 'single' ? 1 : 2)
  let left = shuffle(units, rng)
  const load = () => {
    const l = new Array(n).fill(0)
    for (const u of left) { l[u.a] += daysNeeded(u); l[u.b] += daysNeeded(u) }
    return l
  }
  // Spread out: by each weekend a team has played about its share of its conference days.
  const total = load(), placedDays = new Array(n).fill(0)
  const W = confWeekends.length
  for (let wi = 0; wi < W && left.length; wi++) {
    const w = confWeekends[wi]
    const l = load(), weeksLeft = W - wi
    const urgency = (u: Unit) => Math.max(l[u.a], l[u.b]) / weeksLeft + rng() * 0.01
    left.sort((x, y) => urgency(y) - urgency(x))
    const due = (i: number, d: number) => placedDays[i] + d <= Math.ceil((total[i] * (wi + 1)) / W) + 1
    const next: Unit[] = []
    for (const u of left) {
      const d = daysNeeded(u)
      if (due(u.a, d) && due(u.b, d) && placeUnit(u, w)) { placedDays[u.a] += d; placedDays[u.b] += d } else next.push(u)
    }
    left = next
  }
  // What's left: any weekend of the season with room, series split into single games if need be.
  for (const u of left.splice(0)) {
    if (weekends.some((w) => placeUnit(u, w))) continue
    if (u.kind !== 'single') {
      const other = u.host === u.a ? u.b : u.a
      const g1: Unit = { a: u.a, b: u.b, host: u.host, kind: 'single' }
      const g2: Unit = { a: u.a, b: u.b, host: u.kind === 'oneSite' ? u.host : other, kind: 'single' }
      for (const g of [g1, g2]) if (!weekends.some((w) => placeUnit(g, w))) left.push(g)
      continue
    }
    left.push(u)
  }
  if (left.length) notes.push(`${left.length} conference game${left.length > 1 ? 's' : ''} didn't fit: ${left.slice(0, 4).map((u) => `${teams[u.a].name}-${teams[u.b].name}`).join(', ')}${left.length > 4 ? ' ...' : ''}. Allow more weekends or fewer games.`)

  // 5. Non-conference games until each team has its games: weekend by weekend, the teams with
  // the most still to play (for the weekends they have left) pick the nearest team that needs
  // games too: a weekend series at one rink if both can, a single game if not. A team may also
  // visit Alaska once without it counting against its games.
  const needOf = (i: number) => rules.maxGames - counted[i]
  const nonConf = (i: number, j: number) => teams[i].conference !== teams[j].conference || teams[i].conference === 'Independents'
  const maxPair = 2
  const fill = (initiators: (i: number) => boolean) => {
  for (let wi = 0; wi < weekends.length; wi++) {
    const w = weekends[wi]
    const weeksLeft = weekends.length - wi
    const order = teams.map((_, i) => i).filter((i) => needOf(i) > 0 && initiators(i)).sort((x, y) => needOf(y) / weeksLeft - needOf(x) / weeksLeft + (rng() - 0.5) * 0.01)
    for (const i of order) {
      const freeDays = w.days.filter((d) => free(i, d))
      if (!freeDays.length || needOf(i) <= 0) continue
      const want = Math.min(needOf(i), freeDays.length)
      const cands = teams.map((_, j) => j).filter((j) => j !== i && nonConf(i, j) && (pairGames.get(pk(i, j)) ?? 0) + 1 <= maxPair)
        .map((j) => {
          const both = w.days.filter((d) => free(i, d) && free(j, d))
          // An Alaska team's guest needs no games left: the visit doesn't count.
          const guestOk = rules.alaskaExempt && inAlaska[i] && !inAlaska[j] && alaskaTrips[j] === 0 && home[i] - away[i] < 12
          const room = guestOk ? both.length : Math.min(needOf(j), both.length)
          return { j, both, room, d: dist(i, j) + (guestOk ? 0 : 0) }
        })
        .filter((c) => c.room > 0)
        .sort((x, y) => (Math.min(want, y.room) - Math.min(want, x.room)) * 400 + (x.d - y.d))
      const c = cands[0]
      if (!c) continue
      const k = Math.min(want, c.room, maxPair - (pairGames.get(pk(i, c.j)) ?? 0))
      if (k <= 0) continue
      // The host: an Alaska team hosts its guests; otherwise whoever has fewer home games.
      const bal = (x: number) => home[x] - away[x]
      const hosts = (x: number, y: number) => inAlaska[x] && !inAlaska[y] && alaskaTrips[y] === 0 && bal(x) < 12
      const h = hosts(i, c.j) ? i : hosts(c.j, i) ? c.j : bal(i) < bal(c.j) ? i : bal(c.j) < bal(i) ? c.j : rng() < 0.5 ? i : c.j
      const a = h === i ? c.j : i
      for (const d of c.both.slice(0, k)) add(h, a, d)
    }
  }
  }
  // Teams with most of their games still to find (Independents) go first, all season, so the
  // conference teams' free weekends aren't all used up among themselves; then everyone.
  const freeDaysOf = (i: number) => weekends.reduce((t, w) => t + w.days.filter((d) => free(i, d)).length, 0)
  const heavy = new Set(teams.map((_, i) => i).filter((i) => needOf(i) >= 0.6 * freeDaysOf(i)))
  fill((i) => heavy.has(i))
  fill(() => true)
  // Last, two teams still short play each other on any day both are free, wherever they are.
  for (const i of teams.map((_, k) => k)) {
    for (const j of teams.map((_, k) => k)) {
      if (j === i || needOf(i) <= 0 || needOf(j) <= 0 || !nonConf(i, j)) continue
      const day = weekends.flatMap((w) => w.days).find((d) => free(i, d) && free(j, d))
      if (day) { const bal = (x: number) => home[x] - away[x]; bal(i) <= bal(j) ? add(i, j, day) : add(j, i, day) }
    }
  }
  const short = teams.map((t, i) => ({ t, v: needOf(i) })).filter((x) => x.v > 0)
  if (short.length) notes.push(`${short.length} team${short.length > 1 ? 's are' : ' is'} short of ${rules.maxGames} games: ${short.slice(0, 6).map((x) => `${x.t.name} ${x.v}`).join(', ')}${short.length > 6 ? ' ...' : ''}.`)

  // Numbered by date; the pending games point at day 1's ids.
  const order = games.map((g, i) => ({ g, i })).sort((x, y) => x.g.date.localeCompare(y.g.date) || x.g.home.localeCompare(y.g.home))
  const idAt = new Map<number, number>()
  order.forEach(({ g, i }, k) => { g.id = k + 1; idAt.set(i, k + 1) })
  for (const p of pending) p.from = [idAt.get(p.from[0])!, idAt.get(p.from[1])!]
  return {
    file: 'NHL94 Franchise schedule', format: 1, league: structure.name, season: structure.season, seed,
    teams: Object.fromEntries(teams.map((t) => [t.key, t.name])),
    games: order.map(({ g }) => g), notes, pending,
  }
}

// A round-robin's rounds (the circle method); with an odd number of teams, one sits out each round.
function roundRobin(ids: number[]): [number, number][][] {
  const list: (number | null)[] = ids.length % 2 ? [...ids, null] : ids.slice()
  const k = list.length, rounds: [number, number][][] = []
  for (let r = 0; r < k - 1; r++) {
    const round: [number, number][] = []
    for (let i = 0; i < k / 2; i++) {
      const x = list[i], y = list[k - 1 - i]
      if (x !== null && y !== null) round.push([x, y])
    }
    rounds.push(round)
    list.splice(1, 0, list.pop()!)
  }
  return rounds
}

// ------------------------------------------------------------------ tournaments' second day

// Day 2's games once both of day 1's are played: the winners in the final, the losers for
// third place. A tie (no shootout) goes to the team that had fewer goals against... or, level,
// the home team.
export function resolvePending(schedule: Schedule & { pending?: PendingGame[] }, scoreOf: (id: number) => { home: string; away: string; homeGoals: number; awayGoals: number } | null): boolean {
  const pending = schedule.pending
  if (!pending?.length) return false
  let changed = false
  let nextId = Math.max(0, ...schedule.games.map((g) => g.id)) + 1
  const keep: PendingGame[] = []
  for (const p of pending) {
    const a = scoreOf(p.from[0]), b = scoreOf(p.from[1])
    if (!a || !b) { keep.push(p); continue }
    const win = (s: NonNullable<typeof a>) => (s.homeGoals >= s.awayGoals ? s.home : s.away)
    const lose = (s: NonNullable<typeof a>) => (s.homeGoals >= s.awayGoals ? s.away : s.home)
    let [h, x] = p.pick === 'winners' ? [win(a), win(b)] : [lose(a), lose(b)]
    if (x === p.host) [h, x] = [x, h]   // the host at home
    const g: CollegeGame = { id: nextId++, date: p.date, home: h, away: x, type: 'nonConference', event: p.event }
    if (p.site) g.site = p.site
    else if (p.hostRink && h !== p.host) g.site = p.hostRink
    if (p.exempt) g.exempt = true
    schedule.games.push(g)
    changed = true
  }
  schedule.pending = keep
  if (changed) schedule.games.sort((x, y) => x.date.localeCompare(y.date) || x.id - y.id)
  return changed
}

// ------------------------------------------------------------------ a made schedule, summed up

export interface CollegeCheck {
  perTeam: { key: string; name: string; conference: string; games: number; counted: number; conf: number; nonConf: number; home: number; away: number; neutral: number }[]
}
export function checkCollegeSchedule(schedule: Schedule & { pending?: PendingGame[] }, teams: LeagueTeamRef[], rules: CollegeRules, states: Record<string, string | undefined> = {}): CollegeCheck {
  const g2 = schedule.games as CollegeGame[]
  const perTeam = teams.map((t) => {
    const mine = g2.filter((g) => g.home === t.key || g.away === t.key)
    const later = (schedule.pending ?? []).filter((p) => [p.from[0], p.from[1]].some((id) => { const g = g2.find((x) => x.id === id); return g && (g.home === t.key || g.away === t.key) })).length / 2
    const conf = mine.filter((g) => g.type !== 'nonConference' && t.conference !== 'Independents').length
    const alaska = (g: CollegeGame) => rules.alaskaExempt && !g.site && g.away === t.key && stateOf(g.home, states[g.home]) === 'AK' && stateOf(t.key, states[t.key]) !== 'AK'
    const counted = mine.filter((g) => !g.exempt && !alaska(g)).length + later
    return {
      key: t.key, name: t.name, conference: t.conference, games: mine.length + later, counted, conf, nonConf: mine.length + later - conf,
      home: mine.filter((g) => g.home === t.key && !g.site).length, away: mine.filter((g) => g.away === t.key && !g.site).length,
      neutral: mine.filter((g) => !!g.site).length + later,
    }
  })
  return { perTeam }
}
