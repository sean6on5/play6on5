// The franchise in progress: the league (teams from the league file), its structure and
// schedule, the season's results, the user's team and any lines they've changed. Saved in the
// browser after every change.
import { lightAtHome } from '../snes-matchup'
import type { League, LeagueTeam } from '../league-data'
import { leagueTeams, scheduleRange, type LeagueStructure, type LeagueTeamRef, type TeamLeagueEntry } from '../franchise/structure'
import { makeSchedule, type Schedule, type ScheduledGame } from '../franchise/schedule'
import { alignCollegeRules, collegeSeasonDays, confTournament, defaultCollegeRules, makeCollegeSchedule, resolvePending, type CollegeRules, type ConfTournament } from '../franchise/college'
import {
  newSeason, simulateGames, standings, playerStats, resultFrom, ORIGINAL_TIES, MODERN_NHL_TIES, type TiedGames,
  type Season, type SeasonTeam, type GameResult, type SimSettings, type StandingRow,
} from '../franchise/season'
import { leagueAverages, type LeagueAverages } from '../franchise/sim'
import { redatePast, confRoundDates, confWeekends, nationalRoundDates, PLAYOFF_FORMATS, playoffKind, byesFor, mcintyreFits, seriesOfGame, startPlayoffs, updatePlayoffs, type Playoffs, type PlayoffFormat, type Series, type SeriesFormat } from '../franchise/playoffs'
import type { LeagueSettings } from '../league'
import { krach, type KrachRow } from '../franchise/rankings'
import type { BoxScore } from '../boxscore'
import { saveValue, loadValue, deleteValue } from '../store'
import { withTeamEdits, isEmptyEdit, rosterOrder, countRole, ROSTER_MOST, GOALIES_MOST, SKATER_GROUP_MOST, type TeamEdit } from '../franchise/team-edits'
import type { SeasonHacks } from '../snes-hacks'
import {
  teamWithout, withRoster, rosterWithRoles, draftPool, draftSupply, cpuChoice, needs, onTheClock, overallOf, rolesOf,
  DEFAULT_PROTECT, DEFAULT_TARGET, ROSTER_LEAST, CALL_UP_LEVEL, madeUp, type NewTeam, type NewLeagueTeam, type ExpansionDraft, type Role,
} from '../franchise/expansion'
import type { Player } from '../../../NOSE4Web Source/src/core/team'
import type { GameConfig } from '../../../NOSE4Web Source/src/core/games'
import type { FictionalClass } from '../franchise/fictional'
import type { SavedWjcPool } from './wjc-pool'
import type { LeagueExtra, PoolPlayer } from './bio'
import type { League as _L } from '../league-data'
import { advanceWjc, countryTeam, lastDayOf, wjcEndsFor, wjcFirstDay, wjcLastDay, wjcSetupDay, type Wjc } from '../franchise/wjc'
import {
  addDays, advanceIntl, clearBreak, eventDays, gameTied, lastDay as intlLastDay, lastDayOf as intlLastDayOf, nationName, plannedEvent, setupDay as intlSetupDay, slotOptions,
  type Choice, type Intl, type IntlEvent, type Slot,
} from '../franchise/intl'

export interface FranchiseSave {
  file: 'NHL94 Franchise save'
  format: 1
  leagueName: string
  userTeam: string
  currentDate: string
  schedule: Schedule
  season: Season
  lines: Record<string, number[][]>   // the user's line changes, by team key
  goalieOrder?: Record<string, number[]>
  playoffs?: Playoffs                 // made when the regular season ends (college: the national tournament, after the conference tournaments)
  // The league's settings (Settings › League: game options, simmed scoring, the playoffs), kept
  // with the season: a save has one league (2026-11-24; before, they were the browser's alone).
  leagueSettings?: LeagueSettings
  confTournaments?: Record<string, Playoffs>   // college: each conference's tournament, by conference, made when the regular season ends
  teamEdits?: Record<string, TeamEdit> // the Team editor's changes, by team key
  startedAt: string
  // A season being set up (Settings: rules, teams, schedule, alignment) and not yet begun: no
  // schedule yet. Kept apart from the season in progress until Begin season.
  setup?: boolean
  // The set-up between two seasons (Sean 2026-12-02): after the off-season, the next season's rules,
  // alignment and expansion, before it begins. Kept as the season in progress, not a separate set-up.
  nextSeason?: boolean
  // The season's own structure (conferences, divisions, schedule limits) and where each team
  // plays, as set up; the structure file and league file's entries when missing.
  structure?: LeagueStructure
  alignment?: Record<string, { conference: string; division: string }>
  useScheduleFile?: boolean           // set-up: begin with the loaded schedule file instead of making one
  hacks?: SeasonHacks                 // Settings > Hacks: changes to the base ROM's hacks, for every game
  // Score box logos for every team (Team editor's switch); off or missing: each team's letters,
  // unless its edit turns its logo on (Sean 2026-11-23).
  scoreLogos?: boolean
  devPlans?: Record<string, Record<string, import('../franchise/progression').PlanKey>>   // Player Development: each team's plans by player name
  conferencePrestige?: Record<string, number>   // college: conference grades changed in the Team editor (else the league file's)
  tiedGames?: TiedGames               // League > Tied games, set up with the season (missing: ties, as before)
  // Settings › Teams: teams added to the league (set-up only), players who left their teams in the
  // expansion draft (by team key: the league file's roster places), and the draft itself.
  newTeams?: NewTeam[]
  departed?: Record<string, number[]>
  expansion?: ExpansionDraft
  // The World Juniors (Sean 2026-11-30, wjc.ts): on for a season with a World Juniors pool (2026-27);
  // the tournament as set up on December 25 (or skipped).
  worldJuniors?: boolean
  wjc?: Wjc
  // The World Juniors pool after the first season (Sean 2026-12-02, wjc-pool.ts).
  wjcPool?: SavedWjcPool
  // The NHL's international tournaments (Sean 2026-12-15, intl.ts): this season's choice for each
  // slot (before the season, February; missing: the season's default) and the tournaments set up.
  // Kept for one season: a save of another season's is as good as none.
  intl?: { season: string; plan: Partial<Record<Slot, Choice>>; events: Intl[] }
  // Next year's fictional class (Sean 2026-12-01, fictional-class.ts): draft prospects or recruits.
  fictional?: FictionalClass
  // The NCAA off-season (Sean 2026-12-02, offseason.ts): departures and recruiting, between the
  // national championship and the next season.
  offseason?: import('./offseason').Offseason
  // The NHL off-season (Sean 2026-12-04, nhl-offseason.ts).
  nhlOffseason?: import('./nhl-offseason').NhlOffseason
  // After an NHL off-season (Sean 2026-12-15, nhl-rollover.ts): the prospects, free-agent pool and draft
  // pool, in place of the league file's (the save's earlier changes to them folded in).
  nhlExtra?: import('./nhl-rollover').NhlExtra
  // Players taken in the NHL draft (nhl-draft.ts), by the team that took them: its prospects now.
  drafted?: Record<string, PoolPlayer[]>
  lastDraftYear?: number   // the latest draft held: its picks are used up
  // Prospects signed to their first contract by the team holding their rights (Sean 2026-12-13,
  // nhl-prospect-sign.ts), by name: the contract, and where he plays now (his organization's AHL club).
  prospectContracts?: Record<string, { team: string; contract: NonNullable<PoolPlayer['bio']['contract']>; league: string; club: string; date: string }>
  // Each player's rating rises over his career (progression.ts), by name.
  rises?: Record<string, Record<number, number>>
  // Rosters after a season rolled over, by team key: they replace the league file's.
  rosters?: Record<string, RolledRoster>
  // NHL trades (Sean 2026-12-03, trades.ts): prospects and picks that changed hands, salary a team kept
  // on its cap, and the log.
  prospectTeams?: Record<string, string>      // prospect name -> his team now
  pickOwners?: Record<string, string>         // "year-round-team" -> owner now
  retained?: { team: string; name: string; amount: number; until: string }[]  // kept on `team`'s cap through season `until`
  trades?: { date: string; teams: [string, string]; gave: [string[], string[]] }[]
  budgetBase?: { year: number; avg: number } // the league's average payroll when budgets were first set (trades.ts budgetAverage)
  capGrowth?: Record<number, number>          // the cap's growth drawn for seasons after 2026-27 (cap.ts)
  signedFreeAgents?: Record<string, string>   // free agents signed during the season (trades.ts, nhl-fa-sign.ts): name -> team
  // The user's own signings among them (Sean 2026-12-31, nhl-fa-sign.ts), by team: kept with its prospects.
  faSignings?: Record<string, PoolPlayer[]>
  callUps?: { date: string; team: string; name: string; how: string }[]
  tradesRolled?: string                      // the last day computer teams' trades were rolled for (trades.ts)
  // Trade offers computer teams have made to the user's team (trades.ts cpuOffer, Sean 2026-12-10), open until `expires`.
  offers?: import('./trades').TradeOffer[]
  // Seasons played before this one.
  history?: SeasonHistory[]
  // A save begun from a prepared NHL season follows the real league between seasons (Sean
  // 2026-12-15, real-league.ts): new teams, moves and renames, alignment, the schedule and rules.
  real?: import('./real-league').RealLeague
  // Tournaments mode (Sean 2026-12-21, tournament-mode.ts): a save that is one tournament and nothing
  // else, kept apart from the franchise's (TOURNAMENT_KEY). The season it's played in has no club games.
  tournament?: TournamentSave
}
export interface TournamentSave { id: string; name: string; preset: string; kind: 'intl' | 'wjc'; event?: IntlEvent }
// Every YYYY-M-D string in a value, as YYYY-MM-DD.
export function padDates<T>(x: T): T {
  if (typeof x === 'string') return (/^\d{4}-\d{1,2}-\d{1,2}$/.test(x) ? x.replace(/^(\d{4})-(\d{1,2})-(\d{1,2})$/, (_, y, m, d) => `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`) : x) as T
  if (Array.isArray(x)) return x.map(padDates) as T
  if (x && typeof x === 'object') return Object.fromEntries(Object.entries(x).map(([k, v]) => [k, padDates(v)])) as T
  return x
}

// The schedule's games in date order (Sean 2026-12-04): padding the dates doesn't re-sort a schedule
// that was sorted on the unpadded ones (2009-12-19 before 2009-12-2). Same-day games keep their order.
export function sortedByDate<T extends { games: { date: string }[] }>(sch: T): T {
  if (sch?.games?.some((g, i) => i > 0 && sch.games[i - 1].date > g.date)) sch.games = sch.games.slice().sort((a, b) => a.date.localeCompare(b.date))
  return sch
}

export interface RolledRoster {
  players: { name: string; jersey: number; attributes: number[]; pref?: string; bio?: unknown }[]
  forwards: number; defense: number; goalieNibbles: number[]; lines: number[][]
}
export interface SeasonHistory { season: string; champion?: string; krachRank?: Record<string, number>; departed?: Record<string, unknown[]>; signed?: Record<string, string[]> }

const SAVE_KEY = 'franchise-save'
const SETUP_KEY = 'franchise-setup'
export const loadSave = () => loadValue<FranchiseSave>(SAVE_KEY)
export const deleteSave = () => deleteValue(SAVE_KEY)
export const loadSetup = () => loadValue<FranchiseSave>(SETUP_KEY)
export const deleteSetup = () => deleteValue(SETUP_KEY)
const TOURNAMENT_KEY = 'tournament-save'
export const loadTournament = () => loadValue<FranchiseSave>(TOURNAMENT_KEY)
export const deleteTournament = () => deleteValue(TOURNAMENT_KEY)

// A prospect who can be called up now: in the AHL, or an extra on the NHL roster.
export const canCallUp = (bio: unknown) => ['AHL', 'NHL'].includes((bio as { league?: string } | undefined)?.league ?? '')

export class Franchise {
  refs: LeagueTeamRef[]
  byKey: Map<string, LeagueTeamRef>
  // The league as the season sees it: the league file's teams with the Team editor's changes.
  league: League
  private averages: LeagueAverages | null = null
  // The format the playoffs start with (League Settings); fixed once they've started.
  get playoffRules(): { format: PlayoffFormat; teams?: number; reseed: boolean; mcintyre: boolean; clarkson: boolean; rounds: SeriesFormat[]; sites: (string | null)[] } {
    const s = this.save.leagueSettings
    const k = playoffKind(s?.playoffFormat ?? 'nhl', s?.playoffTeams)
    const reseedable = PLAYOFF_FORMATS.find((p) => p.key === k.format)?.reseedable ?? false
    return { format: k.format, teams: k.teams, reseed: !!s?.reseed && reseedable, mcintyre: !!s?.mcintyre && mcintyreFits(k.format, k.teams), clarkson: !!s?.clarkson && !(s?.mcintyre && mcintyreFits(k.format, k.teams)), rounds: s?.roundFormats ?? [], sites: s?.playoffSites ?? [] }
  }

  // The league files' league; baseLeague is it with the added teams and the draft's departures.
  fileLeague: League

  constructor(baseLeague: League, public structure: LeagueStructure, public save: FranchiseSave) {
    if (save.structure) this.structure = structure = save.structure
    // Dates written without leading zeros (older FHM seasons: 2009-4-9) sort and compare wrong:
    // padded in the structure, the schedule and today (Sean 2026-12-03).
    this.structure = structure = padDates(structure)
    if (save.structure) save.structure = structure
    if (save.schedule) save.schedule = sortedByDate(padDates(save.schedule))
    if (save.currentDate) save.currentDate = padDates(save.currentDate)
    this.fileLeague = baseLeague
    this.baseLeague = baseLeague = this.composed()
    this.league = baseLeague
    this.refs = leagueTeams(this.aligned(baseLeague).teams as (LeagueTeam & { league?: TeamLeagueEntry })[], structure)
    this.byKey = new Map(this.refs.map((r) => [r.key, r]))
    this.layEdits()
    for (const k of [save.userTeam, ...this.save.schedule.games.slice(0, 1).flatMap((g) => [g.home, g.away])]) {
      if (!this.byKey.has(k)) throw new Error(`The saved season has a team (${k}) that this league file doesn't.`)
    }
    // A college league being set up: the college schedule's rules, to start with.
    if (this.settingUp && this.isCollege && !this.structure.schedule.college) {
      this.setScheduleRules({ ...this.structure.schedule, ...collegeSeasonDays(this.structure.season), college: defaultCollegeRules(this.structure, this.refs) })
    }
  }

  // A college league (the NCAA): its schedule is made by the college schedule maker.
  // Home teams in their light uniforms (NHL 1970-71 to 2002-03, college always): snes-matchup.ts.
  get lightAtHome() { return lightAtHome(this.structure.season, this.isCollege) }
  conferencePrestige(conf: string): number | undefined { return this.save.conferencePrestige?.[conf] ?? this.fileLeague.extra?.conferencePrestige?.[conf] }
  setConferencePrestige(conf: string, value: number | null) {
    const all = { ...(this.save.conferencePrestige ?? {}) }
    if (value === null) delete all[conf]; else all[conf] = value
    this.save.conferencePrestige = all
  }
  get isCollege() { return this.fileLeague.extra?.league === 'NCAA' || !!this.structure.schedule.college }
  // The college rules as they stand, in step with the alignment and the teams.
  get collegeRules(): CollegeRules | null {
    const c = this.structure.schedule.college
    return c ? alignCollegeRules(c, this.structure, this.refs) : null
  }
  setCollegeRules(rules: CollegeRules) { this.setScheduleRules({ ...this.structure.schedule, college: rules }) }
  // Each team's home state (added teams have one; the schools' are known by key).
  teamStates(): Record<string, string | undefined> {
    return Object.fromEntries(this.refs.map((r) => [r.key, (this.league.teams[r.index] as LeagueTeam & { league?: TeamLeagueEntry }).league?.state]))
  }
  makeCollegeSchedule(seed: number) {
    const rules = this.collegeRules!
    return makeCollegeSchedule(this.refs, this.structure, rules, seed, this.teamStates())
  }

  // A season to set up: the league as its files have it, no schedule yet.
  static setup(league: League, structure: LeagueStructure, userTeam: string, schedule?: Schedule): Franchise {
    const sch: Schedule = schedule ?? { file: 'NHL94 Franchise schedule', format: 1, league: structure.name, season: structure.season, seed: 0, teams: {}, games: [], notes: [] }
    const save: FranchiseSave = {
      file: 'NHL94 Franchise save', format: 1, leagueName: league.name, userTeam, currentDate: structure.schedule.firstDay,
      schedule: sch, season: newSeason(sch, [userTeam], 0), lines: {}, startedAt: new Date().toISOString(),
      setup: true, structure: JSON.parse(JSON.stringify(structure)), alignment: {}, tiedGames: { ...MODERN_NHL_TIES },
    }
    return new Franchise(league, structure, save)
  }

  // Set-up: the conferences and divisions, and where each team plays (by key).
  setAlignment(conferences: LeagueStructure['conferences'], alignment: Record<string, { conference: string; division: string }>) {
    this.structure = this.save.structure = { ...this.structure, conferences: conferences.map((c) => ({ name: c.name, divisions: c.divisions.slice() })) }
    this.save.alignment = { ...alignment }
    this.layEdits()
  }
  setScheduleRules(rules: LeagueStructure['schedule']) {
    this.structure = this.save.structure = { ...this.structure, schedule: { ...rules } }
  }

  // Begin season: makes the schedule (or takes the one given) and starts the season.
  begin(userTeam: string, schedule?: Schedule) {
    // The schedule's limits as the Schedule page shows them (the structure file's, as a range).
    if (!schedule && !this.structure.schedule.range) this.setScheduleRules({ ...this.structure.schedule, range: scheduleRange(this.structure.schedule, this.refs) })
    const seed = (Math.random() * 2 ** 31) >>> 0
    if (!schedule && this.structure.schedule.college) this.setCollegeRules(this.collegeRules!)
    // A February tournament's break kept free of games (Sean 2026-12-15).
    const brk = this.intlOn ? plannedEvent(this.structure.season, 'mid', this.intlChoice('mid')) : null
    const free: string[] = []
    if (brk) for (let d = brk.breakFrom; d <= intlLastDay(brk); d = addDays(d, 1)) free.push(d)
    const withBreak = free.length ? { ...this.structure, schedule: { ...this.structure.schedule, noGames: [...this.structure.schedule.noGames, ...free] } } : this.structure
    let sch = schedule ?? (this.structure.schedule.college ? this.makeCollegeSchedule(seed) : makeSchedule(this.refs, withBreak, seed))
    this.save.userTeam = userTeam
    this.save.schedule = sch = sortedByDate(padDates(sch))
    this.save.season = newSeason(sch, [userTeam], (Math.random() * 2 ** 32) >>> 0)
    this.save.currentDate = sch.games[0]?.date ?? ''
    this.save.startedAt = new Date().toISOString()
    delete this.save.setup
    delete this.save.nextSeason
    if (this.save.real) { delete this.save.real.before; delete this.save.real.changes }
    this.averages = null
    this.prepareIntl()
  }
  get settingUp() { return !!this.save.setup }
  get tiedGames(): TiedGames { return this.save.tiedGames ?? ORIGINAL_TIES }
  // A record as the season counts it: W-L-T, W-L-OTL (a point for losing in overtime or a
  // shootout), W-L-T-OTL, or W-L where there are neither.
  recordLabel(): string { const t = this.tiedGames; return ['W', 'L', ...((t.style === 'tie' || t.style === 'noOT') ? ['T'] : []), ...(t.loserPoint ? ['OTL'] : [])].join('-') }
  recordText(r: { w: number; l: number; t: number; otl?: number }): string {
    const t = this.tiedGames
    return [r.w, r.l + (t.loserPoint ? 0 : r.otl ?? 0), ...((t.style === 'tie' || t.style === 'noOT') ? [r.t] : []), ...(t.loserPoint ? [r.otl ?? 0] : [])].join('-')
  }

  // The league with the set-up's alignment laid over each team's league entry.
  private aligned(l: League): League {
    const a = this.save.alignment
    if (!a || !Object.keys(a).length) return l
    return { ...l, teams: l.teams.map((t) => {
      const e = (t as { league?: TeamLeagueEntry }).league
      const to = e && a[e.key]
      return to ? { ...t, league: { ...e, conference: to.conference, division: to.division } } : t
    }) }
  }

  static start(league: League, structure: LeagueStructure, schedule: Schedule, userTeam: string): Franchise {
    const seed = (Math.random() * 2 ** 32) >>> 0
    const save: FranchiseSave = {
      file: 'NHL94 Franchise save', format: 1, leagueName: league.name, userTeam,
      currentDate: schedule.games[0]?.date ?? '', schedule, season: newSeason(schedule, [userTeam], seed),
      lines: {}, startedAt: new Date().toISOString(),
    }
    return new Franchise(league, structure, save)
  }

  // The Team editor's changes to a team (null: the team as the league file has it).
  teamEdit(key: string): TeamEdit { return this.save.teamEdits?.[key] ?? {} }
  // `renumber`: where each roster index (league file's, then created players') went, when players are
  // removed (null: gone); otherwise each player keeps his index.
  setTeamEdit(key: string, edit: TeamEdit | null, renumber?: (k: number) => number | null) {
    this.save.teamEdits ??= {}
    // A player moved between forward and defence (or created, or removed) reorders the roster: the
    // season's own lines for the team follow their players.
    const ref = this.byKey.get(key), base = ref && this.baseLeague.teams[ref.index]
    if (base && this.save.lines[key]) {
      const was = rosterOrder(base, this.teamEdit(key)), now = rosterOrder(base, edit ?? {})
      if (was !== now || renumber) {
        const to = new Map(was.map((k, at) => { const k2 = renumber ? renumber(k) : k; return [at + 1, k2 === null ? 0 : now.indexOf(k2) + 1] }))
        this.save.lines[key] = this.save.lines[key].map((line) => line.map((x) => (x > 0 ? to.get(x) ?? x : x)))
      }
    }
    // A goalie created or removed: the goalies' saved order starts again from the roster's.
    if (base && this.save.goalieOrder?.[key] && countRole(base, this.teamEdit(key), 'G') !== countRole(base, edit ?? {}, 'G')) delete this.save.goalieOrder[key]
    if (edit && !isEmptyEdit(edit)) this.save.teamEdits[key] = edit; else delete this.save.teamEdits[key]
    this.layEdits()
    this.averages = null   // edited ratings change the league's averages
  }
  // ---- Prospects called up to the game roster (Players tab), and sent back down. Only those signed
  // to the organisation who play in the AHL (or on the NHL roster as an extra, as older seasons'
  // exports have them with no minor league): they have NHL contracts. Junior, college and European
  // prospects wait for an offseason signing phase (Sean 2026-11-23).
  // The team's prospects on its roster now (by name).
  calledUp(key: string): Set<string> { return new Set((this.teamEdit(key).added ?? []).filter((a) => a.prospect).map((a) => a.name)) }
  // Adds a prospect to the team's roster within the game's limits; a reason when he can't be.
  callUp(key: string, p: { name: string; role: 'F' | 'D' | 'G'; attributes: number[]; bio?: unknown; pref?: string; number?: number }): string | null {
    const ref = this.byKey.get(key), base = ref && this.baseLeague.teams[ref.index]
    if (!base) return 'No such team.'
    const e = this.teamEdit(key), size = base.players.length + (e.added?.length ?? 0)
    if (this.calledUp(key).has(p.name)) return `${p.name} is already on the roster.`
    if (!canCallUp(p.bio)) return `${p.name} plays outside the AHL: he can only join in the offseason signing phase.`
    if (size >= ROSTER_MOST) return `The roster is full (${ROSTER_MOST} players): send someone down first.`
    if (p.role === 'G' && countRole(base, e, 'G') >= GOALIES_MOST) return `The game allows ${GOALIES_MOST} goalies: send one down first.`
    if (p.role !== 'G' && countRole(base, e, p.role) >= SKATER_GROUP_MOST) return `The game allows ${SKATER_GROUP_MOST} ${p.role === 'F' ? 'forwards' : 'defencemen'}.`
    // A free number (a goalie's first): the team's own as it stands.
    const used = new Set(this.league.teams[ref.index].players.map((x) => x.jersey))
    const bcd = (n: number) => Number.parseInt(String(n), 16)
    const wish = p.role === 'G' ? [30, 31, 35, 1, 29, 33, 34, 40, 32, 39] : []
    // His real number (FHM seasons: tools/jersey-numbers.csv) where it's free.
    const n = [...(p.number !== undefined ? [p.number] : []), ...wish, ...Array.from({ length: 97 }, (_, i) => i + 2)].find((x) => !used.has(bcd(x))) ?? 99
    const pref = p.pref ?? (p.bio as { position?: string } | undefined)?.position
    const added = [...(e.added ?? []), { role: p.role, name: p.name, jersey: bcd(n), attributes: [...p.attributes], ...(pref ? { pref } : {}), prospect: true, bio: p.bio }]
    this.setTeamEdit(key, { ...e, added })
    return null
  }
  sendDown(key: string, name: string) {
    const ref = this.byKey.get(key), base = ref && this.baseLeague.teams[ref.index]
    const e = this.teamEdit(key), j = (e.added ?? []).findIndex((a) => a.prospect && a.name === name)
    if (!base || j < 0) return
    const gone = base.players.length + j
    const added = e.added!.filter((_, i) => i !== j)
    // His place in the edited players goes too (withPlayers keeps added players' edits in `added`).
    this.setTeamEdit(key, { ...e, added }, (k) => (k === gone ? null : k > gone ? k - 1 : k))
  }

  baseLeague!: League
  // The league files' teams without the players the draft took, then the added teams.
  private composed(): League {
    const l = this.fileLeague
    const game = this.gameKind(l)
    const gone = this.save.departed ?? {}, rolled = this.save.rosters ?? {}
    const teams = l.teams.map((t) => {
      const key = (t as { league?: TeamLeagueEntry }).league?.key
      const r = key ? rolled[key] : undefined
      const out = key ? gone[key] : undefined
      if (r) { const t2 = { ...t, ...r, players: r.players.map((p) => ({ ...p })) } as typeof t; return out?.length ? teamWithout(t2, new Set(out), game) : t2 }
      return out?.length ? teamWithout(t, new Set(out), game) : t
    })
    // An added team's roster rolls over too (a team added in an earlier off-season).
    const added = (this.save.newTeams ?? []).map((n) => { const r = rolled[n.team.league.key]; return r ? { ...n.team, ...r, players: r.players.map((p) => ({ ...p })) } as typeof n.team : n.team })
    return { ...l, teams: [...teams, ...added] }
  }
  private gameKind(l: League = this.fileLeague) {
    const t = l.teams[0]
    return { overallIsEstimate: false, platform: (t && (t.snesSongs !== undefined || t.placeName !== undefined) ? 'snes' : 'genesis') as 'snes' | 'genesis' }
  }
  // The season rolled over (offseason.ts): new rosters; the Team editor's roster changes were the
  // old rosters', so they go (its looks stay).
  setRosters(rosters: Record<string, RolledRoster>) {
    this.save.rosters = { ...(this.save.rosters ?? {}), ...rosters }
    for (const e of Object.values(this.save.teamEdits ?? {})) { delete e.players; delete e.positions; delete e.added }
    delete this.save.departed
    delete this.save.expansion
    this.averages = null
    this.recompose()
  }
  private recompose() { this.baseLeague = this.composed(); this.layEdits() }
  // The league laid again after the save's parts were put back (real-league.ts undo).
  relay() { if (this.save.structure) this.structure = this.save.structure; this.averages = null; this.recompose() }

  // ------------------------------------------------------------------ Settings › Teams
  get newTeams(): NewTeam[] { return this.save.newTeams ?? [] }
  isNewTeam(key: string) { return this.newTeams.some((n) => n.team.league.key === key) }
  // A team added: its own names and place in the alignment, the edits that give it its own look.
  addTeam(team: NewLeagueTeam, roster: 'draft' | 'built', edit: TeamEdit | null) {
    const key = team.league.key
    if (this.byKey.has(key)) throw new Error(`A team already has the short name ${key}.`)
    this.save.newTeams = [...this.newTeams, { team, roster }]
    // The loaded schedule file has no games for it: the schedule is made instead.
    this.save.useScheduleFile = false
    if (this.save.alignment && Object.keys(this.save.alignment).length) this.save.alignment[key] = { conference: team.league.conference, division: team.league.division }
    if (edit) { this.save.teamEdits ??= {}; this.save.teamEdits[key] = edit }
    if (roster === 'draft') {
      const d = this.save.expansion ??= { protect: { ...DEFAULT_PROTECT }, target: { ...DEFAULT_TARGET }, order: [], you: null, started: false, picks: [] }
      d.order.push(key); delete d.drawn
    }
    this.recompose()
  }
  removeTeam(key: string) {
    if (this.save.expansion?.started && this.save.expansion.order.includes(key)) throw new Error(`Reset the ${this.isCollege ? 'portal' : 'expansion'} draft first.`)
    this.save.newTeams = this.newTeams.filter((n) => n.team.league.key !== key)
    delete this.save.teamEdits?.[key]
    delete this.save.alignment?.[key]
    delete this.save.lines[key]
    const d = this.save.expansion
    if (d) {
      d.order = d.order.filter((k) => k !== key); delete d.drawn
      if (d.you === key) d.you = null
      if (!d.order.length) delete this.save.expansion
    }
    this.recompose()
    if (this.save.userTeam === key) this.save.userTeam = this.refs.slice().sort((a, b) => a.name.localeCompare(b.name))[0].key
  }
  // A new team's roster replaced (a built roster), its lines made by `lines`.
  setNewTeamRoster(key: string, players: { player: Player; role: Role }[], lines: (t: NewLeagueTeam) => number[][]) {
    const n = this.newTeams.find((x) => x.team.league.key === key)
    if (!n) return
    const t = withRoster(n.team, players)
    n.team = { ...t, lines: lines(t) }
    const e = this.save.teamEdits?.[key]
    if (e) { delete e.players; delete e.positions; delete e.added }
    delete this.save.lines[key]; delete this.save.goalieOrder?.[key]
    this.recompose()
  }
  // The new team's lines made again (after a pick), by `lines`.
  setNewTeamLines(key: string, lines: (t: NewLeagueTeam) => number[][]) {
    const n = this.newTeams.find((x) => x.team.league.key === key)
    if (n) { n.team = { ...n.team, lines: lines(n.team) }; this.recompose() }
  }

  // ------------------------------------------------------------------ the expansion draft
  get draft(): ExpansionDraft | null { return this.save.expansion ?? null }
  // The existing teams as they are now (with the Team editor's changes), for the draft.
  private draftTeams() { return this.refs.filter((r) => !this.isNewTeam(r.key)).map((r) => ({ key: r.key, team: this.league.teams[r.index] })) }
  draftPool(to: string) { return draftPool(this.draftTeams(), this.save.expansion!, to, this.save.userTeam, this.gameKind()) }
  draftSupply() { return draftSupply(this.draftTeams(), this.save.expansion!, this.save.userTeam, this.gameKind()) }
  draftNeeds(to: string) { return needs(this.league.teams[this.byKey.get(to)!.index], this.save.expansion!.target) }
  canPick(to: string) { return cpuChoice(this.draftPool(to), this.draftNeeds(to)) !== null }
  onTheClock(): string | null { const d = this.save.expansion; return d ? onTheClock(d, (k) => this.canPick(k)) : null }
  get draftDone() { const d = this.save.expansion; return !d || (d.started && this.onTheClock() === null) }
  startDraft() {
    const d = this.save.expansion
    if (!d || d.started) return
    d.before = structuredClone({ teamEdits: this.save.teamEdits ?? {}, departed: this.save.departed ?? {}, newTeams: this.newTeams, lines: this.save.lines, goalieOrder: this.save.goalieOrder ?? {} })
    d.started = true
  }
  resetDraft() {
    const d = this.save.expansion
    if (!d?.started || !d.before) return
    const b = d.before as { teamEdits: Record<string, TeamEdit>; departed: Record<string, number[]>; newTeams: NewTeam[]; lines: Record<string, number[][]>; goalieOrder: Record<string, number[]> }
    this.save.teamEdits = b.teamEdits; this.save.departed = b.departed; this.save.newTeams = b.newTeams; this.save.lines = b.lines; this.save.goalieOrder = b.goalieOrder
    d.started = false; d.picks = []; delete d.before
    this.recompose()
  }
  // `to` takes `name` from `from`: he leaves his team (its edits and lines kept right) and joins the new one.
  draftPick(to: string, from: string, name: string) {
    const d = this.save.expansion
    if (!d?.started) throw new Error('The draft has not started.')
    const ref = this.byKey.get(from)!, now = this.team(from)
    const pos = now.players.findIndex((p) => p.name === name)
    if (pos < 0) throw new Error(`${name} is not on ${ref.name}.`)
    const player = { ...now.players[pos] } as Player
    const role = rolesOf(now)[pos]
    // His place in the roster before the Team editor's changes: the league file's (less earlier
    // departures), or one created in the editor.
    const base = this.baseLeague.teams[ref.index], edit: TeamEdit = { ...this.teamEdit(from) }
    const k = rosterOrder(base, edit)[pos]
    if (k < base.players.length) {
      const fileTeam = this.fileLeague.teams[ref.index]
      const gone = new Set(this.save.departed?.[from] ?? [])
      const originals = fileTeam.players.map((_, i) => i).filter((i) => !gone.has(i))
      this.save.departed = { ...(this.save.departed ?? {}), [from]: [...gone, originals[k]] }
      if (edit.players) { edit.players = edit.players.slice(); edit.players.splice(k, 1) }
      if (edit.positions) {
        const moved: Record<number, 'F' | 'D'> = {}
        for (const [i, r] of Object.entries(edit.positions)) { const n = Number(i); if (n < k) moved[n] = r; else if (n > k) moved[n - 1] = r }
        edit.positions = moved
      }
    } else if (edit.added) {
      edit.added = edit.added.slice(); edit.added.splice(k - base.players.length, 1)
    }
    // A team left short in his position calls up a made-up player (the draft's reset takes him away again).
    const left = rolesOf(now).filter((r, i) => i !== pos && r === role).length
    let callUp: string | undefined
    if (left < ROSTER_LEAST[role]) {
      const taken = new Set(this.league.teams.flatMap((t) => t.players.map((p) => p.name)))
      const [made] = madeUp(role, 1, CALL_UP_LEVEL, taken)
      const numbers = new Set(now.players.filter((_, i) => i !== pos).map((p) => (p as Player).jersey))
      let n = parseInt(made.jersey.toString(16), 10) || 50
      while (numbers.has(parseInt(String(n), 16))) n = (n % 98) + 1
      edit.added = [...(edit.added ?? []), { role, name: made.name, jersey: parseInt(String(n), 16), attributes: made.attributes }]
      callUp = made.name
    }
    this.save.teamEdits ??= {}
    if (isEmptyEdit(edit)) delete this.save.teamEdits[from]; else this.save.teamEdits[from] = edit
    delete this.save.lines[from]; delete this.save.goalieOrder?.[from]
    // He joins the new team, in his role.
    const n = this.newTeams.find((x) => x.team.league.key === to)!
    n.team = withRoster(n.team, [...rosterWithRoles(n.team), { player, role }])
    const ne = this.save.teamEdits[to]
    if (ne) { delete ne.players; delete ne.positions; delete ne.added }
    d.picks.push({ to, from, name, role, overall: overallOf(player, role, this.gameKind()), ...(callUp ? { callUp } : {}) })
    this.recompose()
  }
  // The CPU's picks, until the person's turn or the end.
  draftCpu(stopForYou = true) {
    for (let guard = 0; guard < 10000; guard++) {
      const to = this.onTheClock()
      if (!to || (stopForYou && to === this.save.expansion!.you)) return
      const pick = cpuChoice(this.draftPool(to), this.draftNeeds(to))
      if (!pick) return
      this.draftPick(to, pick.from, pick.name)
    }
  }

  private layEdits() {
    const edits = new Map<number, TeamEdit>()
    for (const [key, e] of Object.entries(this.save.teamEdits ?? {})) { const r = this.byKey.get(key); if (r) edits.set(r.index, e) }
    this.league = this.aligned(withTeamEdits(this.baseLeague, edits, !!this.save.scoreLogos))
    // Names may have changed; keys and places never do.
    this.refs = leagueTeams(this.league.teams as (LeagueTeam & { league?: TeamLeagueEntry })[], this.structure)
    this.byKey = new Map(this.refs.map((r) => [r.key, r]))
  }

  get scoreLogos(): boolean { return !!this.save.scoreLogos }
  setScoreLogos(on: boolean) { this.save.scoreLogos = on; this.layEdits() }

  persist(): Promise<void> { return saveValue(this.save.tournament ? TOURNAMENT_KEY : this.save.setup && !this.save.nextSeason ? SETUP_KEY : SAVE_KEY, this.save) }
  // Tournaments mode: the tournament alone (no club season).
  get tournament(): TournamentSave | undefined { return this.save.tournament }
  // A set-up of its own (a new save), not the one between seasons.
  get newSaveSetup() { return !!this.save.setup && !this.save.nextSeason }

  get schedule() { return this.save.schedule }
  get season() { return this.save.season }
  get user() { return this.byKey.get(this.save.userTeam)! }
  // The league file's extras (prospects, pools, picks) with this save's trades applied.
  get extra(): LeagueExtra | undefined {
    const file = (this.league as _L & { extra?: LeagueExtra }).extra, nx = this.save.nhlExtra
    const x = file && nx ? { ...file, prospects: nx.prospects, freeAgentPool: nx.freeAgentPool, draftPool: nx.draftPool } : file
    if (!x || (!nx && !this.save.prospectTeams && !this.save.pickOwners && !this.save.signedFreeAgents && !this.save.drafted && !this.save.lastDraftYear && !this.save.prospectContracts)) return x
    const moved = this.save.prospectTeams ?? {}, prospects: Record<string, PoolPlayer[]> = {}
    for (const [team, list] of Object.entries(x.prospects)) for (const p of list) (prospects[moved[p.name] ?? team] ??= []).push(p)
    // Draft picks join their team's prospects (and can be traded like any other).
    const taken = new Set<string>()
    for (const [team, list] of Object.entries(this.save.drafted ?? {})) for (const p of list) { taken.add(p.name); (prospects[moved[p.name] ?? team] ??= []).push(p) }
    // Free agents the user signed during the season.
    for (const [team, list] of Object.entries(this.save.faSignings ?? {})) for (const p of list) (prospects[moved[p.name] ?? team] ??= []).push(p)
    // Prospects signed since (their first contract, and now in the AHL).
    const pc = this.save.prospectContracts
    if (pc) for (const list of Object.values(prospects)) list.forEach((p, i) => { const s = pc[p.name]; if (s) list[i] = { ...p, bio: { ...p.bio, contract: s.contract, league: s.league, team: s.club } } })
    const owners = this.save.pickOwners ?? {}
    const signed = this.save.signedFreeAgents ?? {}
    return { ...x, prospects, freeAgentPool: x.freeAgentPool.filter((p) => !signed[p.name]), draftPool: taken.size ? x.draftPool.filter((p) => !taken.has(p.name)) : x.draftPool, draftPicks: x.draftPicks?.filter((d) => d.year > (this.save.lastDraftYear ?? 0)).map((d) => ({ ...d, owner: owners[`${d.year}-${d.round}-${d.team}`] ?? d.owner })) }
  }
  // A trade's rosters: the two teams' new rosters (and lines) in place of what they had. Their Team
  // editor roster changes are already in them.
  setTradedRosters(rosters: Record<string, RolledRoster>) {
    this.save.rosters = { ...(this.save.rosters ?? {}), ...rosters }
    for (const k of Object.keys(rosters)) {
      const e = this.save.teamEdits?.[k]
      if (e) { delete e.players; delete e.positions; delete e.added }
      if (this.save.departed) delete this.save.departed[k]
      delete this.save.lines[k]; delete this.save.goalieOrder?.[k]
    }
    this.averages = null
    this.recompose()
  }
  get today() { return this.save.currentDate }

  // A team as it plays now: the league file's team with the user's line changes.
  // On `date`, without its players away at the World Juniors (Sean 2026-11-30: they miss their
  // club's games from December 26 until their country is out).
  team(key: string, date?: string): SeasonTeam & LeagueTeam {
    const t = this.league.teams[this.byKey.get(key)!.index]
    const lines = this.save.lines[key]
    const full = { ...t, lines: lines ?? t.lines, goalieOrder: this.save.goalieOrder?.[key] } as SeasonTeam & LeagueTeam
    const away = date ? this.awayAt(key, date) : null
    if (!away?.size) return full
    const gone = new Set(full.players.map((p, i) => (away.has(p.name) ? i : -1)).filter((i) => i >= 0))
    return { ...teamWithout(full, gone, this.gameKind()), goalieOrder: undefined } as SeasonTeam & LeagueTeam
  }
  // The team's players at the World Juniors on `date`, by name.
  awayAt(key: string, date: string): Set<string> | null {
    const intl = this.intlAwayAt(key, date)
    const w = this.save.wjc
    if (!w || (w.status !== 'on' && w.status !== 'done') || date < wjcFirstDay(w.ends) || date > wjcLastDay(w.ends)) return intl
    const out = new Set<string>(intl ?? [])
    for (const [code, roster] of Object.entries(w.rosters)) {
      if (!w.schedule.teams[code]) continue
      const back = lastDayOf(w, code)
      if (!back || date > back) continue
      for (const p of roster) if (p.club === key) out.add(p.name)
    }
    return out
  }
  teamsByKey(date?: string): Map<string, SeasonTeam> { return new Map(this.refs.map((r) => [r.key, this.team(r.key, date)])) }
  // The league as the ROM builder takes it: teams with the season's lines (on `date`, without the
  // players away at the World Juniors).
  leagueForRom(date?: string): League {
    return { ...this.league, snesHacks: this.save.hacks, teams: this.league.teams.map((t, i) => { const r = this.refs.find((x) => x.index === i); return r ? this.team(r.key, date) : t }) }
  }

  setGoalieOrder(key: string, order: number[] | null) {
    this.save.goalieOrder ??= {}
    if (order) this.save.goalieOrder[key] = order.slice(); else delete this.save.goalieOrder[key]
  }

  setLines(key: string, lines: number[][] | null) {
    if (lines) this.save.lines[key] = lines.map((l) => l.slice()); else delete this.save.lines[key]
    this.averages = null
  }

  name(key: string) { return this.byKey.get(key)?.name ?? key }
  result(id: number): GameResult | undefined { return this.season.results[id] }
  game(id: number): ScheduledGame | undefined { return this.schedule.games.find((g) => g.id === id) }
  gamesOn(date: string) { return this.schedule.games.filter((g) => g.date === date) }
  teamGames(key: string) { return this.schedule.games.filter((g) => g.home === key || g.away === key) }
  isUserGame(g: ScheduledGame) { return g.home === this.save.userTeam || g.away === this.save.userTeam }
  nextUserGame(): ScheduledGame | undefined { return this.teamGames(this.save.userTeam).find((g) => !this.result(g.id)) }
  // Every day with games, the World Juniors' too, and December 25 while its set-up is waiting.
  dates(): string[] {
    const d = new Set(this.schedule.games.map((g) => g.date))
    const w = this.save.wjc
    if (w?.status === 'on' || w?.status === 'done') for (const g of w.schedule.games) d.add(g.date)
    // The knockout's days, before its games are drawn.
    if (w?.status === 'on') for (const x of [`${w.ends}-01-02`, `${w.ends}-01-04`, `${w.ends}-01-05`]) d.add(x)
    if (this.wjcWaiting()) d.add(wjcSetupDay(this.wjcEnds))
    // The international tournaments' days, and their set-up days while waiting.
    for (const t of this.intlEvents()) if (t.status === 'on' || t.status === 'done') for (const x of [...t.schedule.games.map((g) => g.date), ...(t.status === 'on' ? eventDays(t) : [])]) d.add(x)
    for (const slot of ['pre', 'mid'] as const) { const e = this.intlWaiting(slot); if (e) d.add(intlSetupDay(e)) }
    return [...d].sort()
  }
  nextDate(after: string): string | undefined { return this.dates().find((d) => d > after) }
  regularSeasonOver(): boolean { return this.schedule.games.length > 0 && !this.schedule.pending?.length && this.schedule.games.every((g) => g.type === 'playoff' || this.result(g.id)) }
  // Over when the playoffs have a champion (or couldn't be held).
  seasonOver(): boolean { return this.regularSeasonOver() && !!(this.save.playoffs?.champion || this.save.playoffs?.error) }
  get playoffs() { return this.save.playoffs }
  scoreOf = (id: number) => { const r = this.result(id); return r ? { home: r.home.key, away: r.away.key, homeGoals: r.home.goals, awayGoals: r.away.goals } : null }
  isPlayoffGame(g: ScheduledGame) { return g.type === 'playoff' }

  // Starts the playoffs once the regular season is over, then keeps them up to date: series
  // results, new rounds and each series' next game. College: the conference tournaments first,
  // then the national tournament (its field: the auto-bids, then the best records).
  updatePlayoffs() {
    // College tournaments' second day, once their first is played.
    if (!this.settingUp && this.schedule.pending?.length) resolvePending(this.schedule, this.scoreOf)
    if (this.settingUp || !this.regularSeasonOver()) return
    const after = (iso: string, n: number) => { const t = new Date(iso + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10) }
    const last = this.schedule.games.filter((g) => g.type !== 'playoff').map((g) => g.date).sort().at(-1) ?? this.today
    let first = after(last, 3)
    // The season's last Saturday (on or after its last game); the conference finals as many weekends
    // after it as the longest tournament needs (confRoundDates), the same Saturday for all; the
    // national final three weeks after that.
    const lastSat = after(last, (6 - new Date(last + 'T12:00:00Z').getUTCDay() + 7) % 7)
    // (Worked out once the conference tournaments exist: their sizes set the weekends.)
    const confFinal = () => after(lastSat, 7 * Math.max(0, ...Object.values(this.save.confTournaments ?? {}).filter((po) => !po.error).map(confWeekends)))
    const nationalFinal = () => after(confFinal(), 21)
    const held = this.conferenceTournaments().filter((x) => x.t.on)
    if (held.length && !this.save.playoffs) {
      if (!this.save.confTournaments) {
        this.save.confTournaments = {}
        for (const { name, t } of held) this.save.confTournaments[name] = { ...startPlayoffs(this.conferenceStandings(name), this.structure, 'league16', t.reseed, t.rounds, t.teams, t.mcintyre), sites: t.sites }
      }
      for (const po of Object.values(this.save.confTournaments)) {
        const dates = confRoundDates(po, confFinal())
        // Games left behind before today (a save from before 2026-12-03's fix): on their set days.
        redatePast(po, this.schedule.games, this.scoreOf, dates, this.today)
        updatePlayoffs(po, this.schedule.games, this.scoreOf, first, dates)
      }
      if (!Object.values(this.save.confTournaments).every((po) => po.champion || po.error)) return
    }
    if (!this.save.playoffs) {
      this.save.playoffs = this.isCollege && this.collegeRules ? this.startNational() : startPlayoffs(this.standings(), this.structure, this.playoffRules.format, this.playoffRules.reseed, this.playoffRules.rounds, this.playoffRules.teams, this.playoffRules.mcintyre)
      this.save.playoffs.sites = this.playoffRules.sites.slice()
    }
    const natDates = this.isCollege && this.collegeRules ? nationalRoundDates(this.save.playoffs, nationalFinal()) : undefined
    if (natDates) redatePast(this.save.playoffs, this.schedule.games, this.scoreOf, natDates, this.today)
    updatePlayoffs(this.save.playoffs, this.schedule.games, this.scoreOf, first, natDates)
  }

  // ---- college postseason
  // Each conference with its tournament's rules and its number of teams.
  conferenceTournaments(): { name: string; size: number; t: ConfTournament }[] {
    const rules = this.collegeRules
    if (!rules) return []
    return rules.conferences.map((c) => { const size = this.refs.filter((r) => r.conference === c.name).length; return { name: c.name, size, t: confTournament(c, size) } }).filter((x) => x.size > 0)
  }
  // A conference's standings in its conference games only (as conferences seed their tournaments).
  conferenceStandings(conf: string): StandingRow[] {
    const refs = this.refs.filter((r) => r.conference === conf), keys = new Set(refs.map((r) => r.key))
    const games = this.schedule.games.filter((g) => (g.type === 'division' || g.type === 'conference') && keys.has(g.home) && keys.has(g.away))
    return standings(this.season, { ...this.schedule, games }, refs, this.tiedGames)
  }
  // KRACH over every game played (rankings.ts): a game decided by 3-on-3 overtime or a shootout
  // counts as a tie, as the NCAA counts it.
  krach(): KrachRow[] {
    const threeOnThree = !!this.tiedGames.threeOnThree
    const games = this.schedule.games.flatMap((g) => {
      const r = this.result(g.id)
      return r ? [{ home: r.home.key, away: r.away.key, homeGoals: r.home.goals, awayGoals: r.away.goals, tie: !!r.shootout || (r.overtime && threeOnThree) }] : []
    })
    return krach(this.refs.map((r) => r.key), games)
  }
  // The national ranking (Sean 2026-11-24): by KRACH; before any game, by points percentage.
  nationalRanking(): StandingRow[] {
    const rows = this.standings(), k = this.krach()
    if (!k.some((x) => x.gp)) return rows
    const place = new Map(k.map((x, i) => [x.key, i]))
    return rows.sort((a, b) => (place.get(a.key) ?? 1e9) - (place.get(b.key) ?? 1e9))
  }
  // The national tournament's field (Sean 2026-11-24): each conference's auto-bid (its tournament
  // champion; its regular-season champion where it has no tournament, or still to play: the leader
  // so far), then the best others by KRACH up to the playoffs' number of teams, seeded 1-N by KRACH
  // within the field. Best first.
  // The Clarkson rule (Sean 2026-12-31, Settings > League): a team that won both its conference's
  // regular season and its tournament gets a first-round bye. They take the byes the field has, ahead
  // of better-ranked teams; when it has too few (16 teams have none), it gives up its last at-large
  // places to make them, a place a bye. `byes`: those teams, best first.
  nationalField(): { rows: StandingRow[]; bids: { conf: string; key: string }[]; cut: string[]; out: string[]; byes: string[] } {
    const ranked = this.nationalRanking(), place = new Map(ranked.map((r, i) => [r.key, i]))
    let n = Math.max(2, Math.min(ranked.length, this.playoffRules.teams ?? 16))
    const bids: { conf: string; key: string }[] = []
    for (const { name, t } of this.conferenceTournaments()) {
      if (!t.autoBid) continue
      const champ = (t.on ? this.save.confTournaments?.[name]?.champion : undefined) ?? this.conferenceStandings(name)[0]?.key
      if (champ) bids.push({ conf: name, key: champ })
    }
    bids.sort((a, b) => place.get(a.key)! - place.get(b.key)!)
    const bidKeys = new Set(bids.map((b) => b.key))
    let byes: string[] = []
    if (this.playoffRules.clarkson) {
      const size = n + byesFor(n)
      byes = this.doubleChampions().sort((a, b) => place.get(a)! - place.get(b)!)
      // Always over half the bracket, nor below the auto-bids.
      n = Math.max(Math.min(n, size - byes.length), Math.min(n, bids.length), size / 2 + 1)
    }
    const keep = bids.slice(0, n).map((b) => b.key), cut = bids.slice(n).map((b) => b.key)
    const atLarge = ranked.filter((r) => !bidKeys.has(r.key)).slice(0, n - keep.length).map((r) => r.key)
    const inField = new Set([...keep, ...atLarge])
    // The first four out: the best-ranked teams not in the field.
    const out = ranked.filter((r) => !inField.has(r.key)).slice(0, 4).map((r) => r.key)
    let rows = ranked.filter((r) => inField.has(r.key)), protect = 0
    if (byes.length) {
      protect = byesFor(rows.length)
      byes = byes.filter((k) => inField.has(k)).slice(0, protect)
      // The top seeds are the byes: these teams, then the best others.
      const first = new Set([...byes, ...rows.filter((r) => !byes.includes(r.key)).slice(0, protect - byes.length).map((r) => r.key)])
      rows = [...rows.filter((r) => first.has(r.key)), ...rows.filter((r) => !first.has(r.key))]
    }
    return { rows: this.apartByConference(rows, protect), bids: bids.slice(0, n), cut, out, byes }
  }
  // The teams that won both their conference's regular season (its conference record) and its tournament.
  private doubleChampions(): string[] {
    return this.conferenceTournaments().flatMap(({ name, t }) => {
      const champ = t.on ? this.save.confTournaments?.[name]?.champion : undefined
      return champ && this.conferenceStandings(name)[0]?.key === champ ? [champ] : []
    })
  }
  // As the NCAA places its field (Sean 2026-11-25): no first-round game between two teams of the
  // same conference, and at most two of a conference in a region (a quarter of the bracket). Fixed
  // by swapping teams a seed or two apart (8 and 9 for 8 and 10, say), the top 4 seeds staying put.
  // Independents aren't a conference. `byes`: no swap moves a team in or out of that many top seeds.
  private apartByConference(rows: StandingRow[], byes = 0): StandingRow[] {
    const confOf = (k: string) => { const c = this.byKey.get(k)?.conference; return c && c !== 'Independents' ? c : undefined }
    const clashes = (order: StandingRow[]) => {
      const r0 = startPlayoffs(order, this.structure, 'league16', false, this.playoffRules.rounds, order.length).rounds[0] ?? []
      const per = Math.max(1, r0.length / 4)
      const regions = new Map<string, number>()
      let n = 0
      r0.forEach((s, i) => {
        const [a, b] = s.teams.map(confOf)
        if (!s.bye && a && a === b) n += 10
        for (const c of s.bye ? [a] : [a, b]) if (c) { const k = `${Math.floor(i / per)}|${c}`; regions.set(k, (regions.get(k) ?? 0) + 1) }
      })
      for (const v of regions.values()) if (v > 2) n += v - 2
      return n
    }
    let order = rows.slice(), now = clashes(order)
    for (let pass = 0; pass < 24 && now > 0; pass++) {
      let best: { order: StandingRow[]; n: number } | null = null
      for (const gap of [1, 2]) for (let i = 4; i + gap < order.length; i++) {
        if (i < byes && i + gap >= byes) continue
        const next = order.slice(); [next[i], next[i + gap]] = [next[i + gap], next[i]]
        const n = clashes(next)
        if (n < (best?.n ?? now)) best = { order: next, n }
      }
      if (!best) break
      order = best.order; now = best.n
    }
    return order
  }
  private startNational(): Playoffs {
    const field = this.nationalField()
    const po = startPlayoffs(field.rows, this.structure, 'league16', this.playoffRules.reseed, this.playoffRules.rounds, field.rows.length, this.playoffRules.mcintyre)
    po.bids = field.bids.map((b) => b.key)
    if (this.playoffRules.clarkson) po.clarkson = field.byes
    return po
  }
  // The series a playoff game is in, and the conference tournament it's part of (if one).
  seriesOf(id: number): { series: Series; conf?: string } | undefined {
    const s = seriesOfGame(this.save.playoffs, id)
    if (s) return { series: s }
    for (const [conf, po] of Object.entries(this.save.confTournaments ?? {})) { const c = seriesOfGame(po, id); if (c) return { series: c, conf } }
    return undefined
  }

  private simSettings(s: SimSettings): SimSettings { return s }
  private avgs(wide: boolean) { return (this.averages ??= leagueAverages([...this.teamsByKey().values()], wide)) }

  simulate(ids: number[], settings: SimSettings): number {
    // Day by day while players are away at the World Juniors (their clubs without them).
    const w = this.save.wjc || this.intlEvents().length, byDate = new Map<string, number[]>()
    for (const id of ids) { const g = this.game(id); const d = g && w && (this.awayAt(g.home, g.date) !== null || this.awayAt(g.away, g.date) !== null) ? g.date : ''; (byDate.get(d) ?? byDate.set(d, []).get(d)!).push(id) }
    let n = 0
    for (const [d, list] of byDate) n += simulateGames(this.season, this.schedule, this.teamsByKey(d || undefined), { ...this.simSettings(settings), tiedGames: this.tiedGames }, list, this.avgs(settings.wideRatings))
    this.updatePlayoffs()
    return n
  }

  // ------------------------------------------------------------------ the World Juniors
  get wjcEnds() { return wjcEndsFor(this.structure.season) }
  // The set-up is waiting: the World Juniors are on for this season and not yet set up or skipped.
  wjcWaiting(): boolean { return !!this.save.worldJuniors && !this.save.wjc }
  // December 25 has come and the set-up is waiting: the hub asks before going on.
  wjcDue(): boolean { return this.wjcWaiting() && this.today >= wjcSetupDay(this.wjcEnds) }
  // The countries as teams (their rosters on the league's first team's game bytes and line slots).
  wjcTeams = new Map<string, SeasonTeam & LeagueTeam>()
  layWjcTeams(game: GameConfig) {
    this.wjcTeams.clear()
    const w = this.save.wjc
    if (!w || w.status === 'skipped') return
    for (const code of Object.keys(w.schedule.teams)) if (w.rosters[code]?.length) this.wjcTeams.set(code, ownLines(countryTeam(code, w.rosters[code], this.league.teams[0], game), w.lines?.[code], w.goalieOrder?.[code]) as unknown as SeasonTeam & LeagueTeam)
  }
  wjcGame(id: number) { return this.save.wjc?.schedule.games.find((g) => g.id === id) }
  wjcGamesOn(date: string) { const w = this.save.wjc; return w && (w.status === 'on' || w.status === 'done') ? w.schedule.games.filter((g) => g.date === date) : [] }
  isWjcUserGame(g: ScheduledGame) { const u = this.save.wjc?.user; return !!u && (g.home === u || g.away === u) }
  wjcNextUserGame(): ScheduledGame | undefined { const w = this.save.wjc; return w?.user && w.status === 'on' ? w.schedule.games.find((g) => this.isWjcUserGame(g) && !w.season.results[g.id]) : undefined }
  wjcSimulate(ids: number[], settings: SimSettings): number {
    const w = this.save.wjc
    if (!w || w.status !== 'on' || !ids.length) return 0
    const n = simulateGames(w.season, w.schedule, this.wjcTeams, { ...this.simSettings(settings), tiedGames: { style: 'shootout', threeOnThree: true, loserPoint: true } }, ids, this.avgs(settings.wideRatings))
    while (advanceWjc(w)) { /* each round as the one before ends */ }
    return n
  }
  wjcRecord(id: number, box: BoxScore, source: 'played' | 'watched', regulationSeconds: number) {
    const w = this.save.wjc!, g = w.schedule.games.find((x) => x.id === id)!
    const shootout = box.home.goals + box.away.goals > box.goals.length
    const overtime = !shootout && (box.goals.some((x) => x.period === 3) || [...box.home.players, ...box.away.players].some((p) => p.toiSecs > regulationSeconds + 60))
    w.season.results[id] = resultFrom(g, box, source, this.wjcTeams.get(g.home)! as SeasonTeam, this.wjcTeams.get(g.away)! as SeasonTeam, overtime, shootout)
    while (advanceWjc(w)) { /* the next round */ }
  }
  // The World Juniors' games before `date` (the user's too), round by round.
  private wjcSimBefore(date: string, settings: SimSettings, includeOn = false): number {
    const w = this.save.wjc
    if (!w || w.status !== 'on' || !this.wjcTeams.size) return 0
    let n = 0
    for (let guard = 0; guard < 20; guard++) {
      const ids = w.schedule.games.filter((g) => (includeOn ? g.date <= date : g.date < date) && !w.season.results[g.id]).map((g) => g.id)
      if (!ids.length) break
      n += this.wjcSimulate(ids, settings)
    }
    return n
  }

  // ------------------------------------------------------------------ the NHL's international tournaments
  // This season's state (a fresh one for a new season).
  private intlState() {
    const season = this.structure.season
    if (this.save.intl?.season !== season) this.save.intl = { season, plan: {}, events: [] }
    return this.save.intl
  }
  // No tournaments for a college league, or a league that isn't the NHL.
  get intlOn() { return !this.isCollege && (this.fileLeague.extra?.league ?? 'NHL') === 'NHL' }
  intlChoice(slot: Slot): Choice { const o = slotOptions(this.structure.season, slot); const c = this.save.intl?.season === this.structure.season ? this.save.intl.plan[slot] : undefined; return c && o.choices.includes(c) ? c : o.default }
  // The choice can change until the tournament is set up (one before the season: while the season is
  // set up, or before its first game).
  intlChoiceOpen(slot: Slot): boolean {
    if (!this.intlOn || this.intlEvent(slot)) return false
    if (this.settingUp) return true
    const o = slotOptions(this.structure.season, slot)
    const days = o.choices.map((c) => plannedEvent(this.structure.season, slot, c)).filter((e): e is IntlEvent => !!e).map(intlSetupDay)
    if (!days.length) return false
    if (slot === 'pre') return !Object.keys(this.season.results).length
    return this.today < days.sort()[0]
  }
  setIntlChoice(slot: Slot, c: Choice) { this.intlState().plan[slot] = c; this.prepareIntl() }
  // The tournament set up in a slot (started or skipped).
  intlEvent(slot: Slot): Intl | undefined { return this.save.intl?.season === this.structure.season ? this.save.intl.events.find((e) => e.slot === slot) : undefined }
  intlEvents(): Intl[] { return this.save.intl?.season === this.structure.season ? this.save.intl.events : [] }
  // The tournament planned in a slot and not yet set up.
  intlWaiting(slot: Slot): IntlEvent | null {
    // Tournaments mode: its own tournament, whatever the season's plan.
    const tm = this.save.tournament
    if (tm) return tm.kind === 'intl' && tm.event?.slot === slot && !this.intlEvent(slot) ? tm.event : null
    if (!this.intlOn || this.settingUp || this.intlEvent(slot)) return null
    return plannedEvent(this.structure.season, slot, this.intlChoice(slot))
  }
  // Its set-up day has come: the hub asks before going on.
  intlDue(): IntlEvent | null {
    for (const slot of ['pre', 'mid'] as const) { const e = this.intlWaiting(slot); if (e && this.today >= intlSetupDay(e)) return e }
    return null
  }
  // The one the hub shows now: the one due, else one being played (from its set-up day to its last).
  intlCurrent(): { event: IntlEvent; t?: Intl } | null {
    const due = this.intlDue()
    if (due) return { event: due }
    // (Its results stay until the NHL's first games after it are played.)
    for (const t of this.intlEvents()) {
      if (t.status === 'skipped' || this.today < intlSetupDay(t)) continue
      const end = intlLastDay(t)
      if (this.today <= end || !this.schedule.games.some((g) => g.date > end && this.result(g.id))) return { event: t, t }
    }
    return null
  }
  // Ready for the tournaments planned: the NHL's games moved off a February break (none played yet),
  // and a season with a tournament before it starts on its set-up day.
  prepareIntl(): number {
    if (!this.intlOn || this.settingUp) return 0
    let moved = 0
    const played = (id: number) => !!this.result(id)
    for (const slot of ['pre', 'mid'] as const) {
      const e = this.intlWaiting(slot)
      if (!e) continue
      if (slot === 'mid' && this.today < e.breakFrom) moved += clearBreak(this.schedule, played, e.breakFrom, intlLastDay(e))
      if (slot === 'pre' && !Object.keys(this.season.results).length && this.today > intlSetupDay(e)) this.save.currentDate = intlSetupDay(e)
    }
    if (moved) sortedByDate(this.schedule)
    return moved
  }
  // A tournament set up (started or skipped): this season's in its slot.
  storeIntl(t: Intl) { const s = this.intlState(); s.events = [...s.events.filter((x) => x.slot !== t.slot), t] }
  // The countries as teams, by tournament id.
  intlTeams = new Map<string, Map<string, SeasonTeam & LeagueTeam>>()
  layIntlTeams(game: GameConfig) {
    this.intlTeams.clear()
    for (const t of this.intlEvents()) {
      if (t.status === 'skipped') continue
      const m = new Map<string, SeasonTeam & LeagueTeam>()
      for (const code of Object.keys(t.schedule.teams)) if (t.rosters[code]?.length) {
        const team = ownLines(countryTeam(code, t.rosters[code], this.league.teams[0], game), t.lines?.[code], t.goalieOrder?.[code]) as unknown as SeasonTeam & LeagueTeam & { league: TeamLeagueEntry }
        const name = nationName(code, t.year)
        m.set(code, { ...team, names: [name, code, '', t.name], placeName: name.toUpperCase(), league: { ...team.league, conference: t.name, division: t.name } } as SeasonTeam & LeagueTeam)
      }
      this.intlTeams.set(t.id, m)
    }
  }
  intlGamesOn(date: string): { t: Intl; g: ScheduledGame }[] { return this.intlEvents().filter((t) => t.status === 'on' || t.status === 'done').flatMap((t) => t.schedule.games.filter((g) => g.date === date).map((g) => ({ t, g }))) }
  isIntlUserGame(t: Intl, g: ScheduledGame) { return !!t.user && (g.home === t.user || g.away === t.user) }
  intlNextUserGame(t: Intl): ScheduledGame | undefined { return t.user && t.status === 'on' ? t.schedule.games.filter((g) => this.isIntlUserGame(t, g) && !t.season.results[g.id]).sort((a, b) => a.date.localeCompare(b.date))[0] : undefined }
  intlSimulate(t: Intl, ids: number[], settings: SimSettings): number {
    const teams = this.intlTeams.get(t.id)
    if (t.status !== 'on' || !ids.length || !teams) return 0
    let n = 0
    // Group games with the tournament's tied-games rule; the knockout's to a goal.
    const games = ids.map((id) => t.schedule.games.find((g) => g.id === id)!).filter(Boolean)
    for (const ko of [false, true]) {
      const list = games.filter((g) => (g.type === 'playoff') === ko)
      if (list.length) n += simulateGames(t.season, t.schedule, teams, { ...this.simSettings(settings), tiedGames: gameTied(t, list[0]) }, list.map((g) => g.id), this.avgs(settings.wideRatings))
    }
    while (advanceIntl(t)) { /* each round as the one before ends */ }
    return n
  }
  intlRecord(t: Intl, id: number, box: BoxScore, source: 'played' | 'watched', regulationSeconds: number) {
    const g = t.schedule.games.find((x) => x.id === id)!, teams = this.intlTeams.get(t.id)!
    const shootout = box.home.goals + box.away.goals > box.goals.length
    const overtime = !shootout && (box.goals.some((x) => x.period === 3) || [...box.home.players, ...box.away.players].some((p) => p.toiSecs > regulationSeconds + 60))
    t.season.results[id] = resultFrom(g, box, source, teams.get(g.home)! as SeasonTeam, teams.get(g.away)! as SeasonTeam, overtime, shootout)
    while (advanceIntl(t)) { /* the next round */ }
  }
  intlSimBefore(date: string, settings: SimSettings, includeOn = false): number {
    let n = 0
    for (const t of this.intlEvents()) {
      if (t.status !== 'on' || !this.intlTeams.get(t.id)?.size) continue
      for (let guard = 0; guard < 40; guard++) {
        const first = t.schedule.games.filter((g) => (includeOn ? g.date <= date : g.date < date) && !t.season.results[g.id]).map((g) => g.date).sort()[0]
        if (!first) break
        n += this.intlSimulate(t, t.schedule.games.filter((g) => g.date === first && !t.season.results[g.id]).map((g) => g.id), settings)
      }
    }
    return n
  }
  // A club's players away at an international tournament on `date` (from the day before their
  // country's first game until it's out).
  private intlAwayAt(key: string, date: string): Set<string> | null {
    let out: Set<string> | null = null
    for (const t of this.intlEvents()) {
      if (t.status === 'skipped' || date < intlSetupDay(t) || date > intlLastDay(t)) continue
      for (const [code, roster] of Object.entries(t.rosters)) {
        const mine = t.schedule.games.filter((g) => g.home === code || g.away === code).map((g) => g.date).sort()
        const back = intlLastDayOf(t, code)
        if (!mine.length || !back || date < mine[0] || date > back) continue
        for (const p of roster) if (p.club === key) (out ??= new Set()).add(p.name)
      }
    }
    return out
  }

  // Sims every unplayed game before `date` (other teams' and, if any are left, the user's).
  // (In the playoffs a series' next game appears as the last one finishes, so it goes a day at a time.)
  simBefore(date: string, settings: SimSettings): number {
    let n = 0
    for (;;) {
      const day = this.schedule.games.filter((g) => g.date < date && !this.result(g.id)).map((g) => g.date).sort()[0]
      if (!day) break
      n += this.wjcSimBefore(day, settings, true)
      n += this.intlSimBefore(day, settings, true)
      n += this.simulate(this.gamesOn(day).filter((g) => !this.result(g.id)).map((g) => g.id), settings)
    }
    return n + this.wjcSimBefore(date, settings) + this.intlSimBefore(date, settings)
  }

  // Ends the day: sims what's left of today (the user's game too if `includeUser`), then moves to
  // the next day with games.
  advanceDay(settings: SimSettings, includeUser: boolean): number {
    const left = this.gamesOn(this.today).filter((g) => !this.result(g.id) && (includeUser || !this.isUserGame(g)))
    const w = this.save.wjc
    const wLeft = w ? this.wjcGamesOn(this.today).filter((g) => !w.season.results[g.id] && (includeUser || !this.isWjcUserGame(g))) : []
    let n = this.simulate(left.map((g) => g.id), settings) + this.wjcSimulate(wLeft.map((g) => g.id), settings)
    for (const { t, g } of this.intlGamesOn(this.today)) if (!t.season.results[g.id] && (includeUser || !this.isIntlUserGame(t, g))) n += this.intlSimulate(t, [g.id], settings)
    const next = this.nextDate(this.today)
    if (next) this.save.currentDate = next
    return n
  }

  // Goes to the day of the user's next game, simming everything before it.
  goToNextUserGame(settings: SimSettings): ScheduledGame | undefined {
    const g = this.nextUserGame()
    if (!g) return undefined
    // The World Juniors' set-up on December 25 comes first (the hub opens it).
    const setup = wjcSetupDay(this.wjcEnds)
    if (this.wjcWaiting() && g.date > setup && this.today < setup) { this.simBefore(setup, settings); this.save.currentDate = setup; return undefined }
    // So does an international tournament's.
    for (const slot of ['pre', 'mid'] as const) {
      const e = this.intlWaiting(slot), day = e && intlSetupDay(e)
      if (day && g.date > day && this.today < day) { this.simBefore(day, settings); this.save.currentDate = day; return undefined }
    }
    this.simBefore(g.date, settings)
    this.save.currentDate = g.date
    return g
  }

  record(id: number, box: BoxScore, source: 'played' | 'watched', regulationSeconds: number) {
    const g = this.game(id)!
    // A shootout (NHL 94's after period 3) adds one to its winner's score but no goal to the summary.
    const shootout = box.home.goals + box.away.goals > box.goals.length
    const overtime = !shootout && (box.goals.some((x) => x.period === 3) || [...box.home.players, ...box.away.players].some((p) => p.toiSecs > regulationSeconds + 60))
    this.season.results[id] = resultFrom(g, box, source, this.team(g.home), this.team(g.away), overtime, shootout)
    this.updatePlayoffs()
  }

  standings() { return standings(this.season, this.schedule, this.refs, this.tiedGames) }
  // Regular-season totals; playoffStats() for the playoffs.
  stats() { const po = this.playoffIds(); return playerStats(this.season, (id) => !po.has(id)) }
  playoffStats() { const po = this.playoffIds(); return playerStats(this.season, (id) => po.has(id)) }
  private playoffIds() { return new Set(this.schedule.games.filter((g) => g.type === 'playoff').map((g) => g.id)) }
}

// A country's team with the user's own lines for it, when he has set them (Sean 2026-12-15).
function ownLines<T extends { lines: number[][] }>(team: T, lines?: number[][], order?: number[]): T {
  if (!lines || lines.length !== team.lines.length) return team
  return { ...team, lines: lines.map((l) => l.slice()), goalieOrder: order }
}
