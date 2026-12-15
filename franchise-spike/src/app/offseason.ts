// The NCAA off-season (Sean 2026-12-02), once the national championship is decided:
// 1. Departures: every graduate leaves; each pro signing and each transfer is rolled at its chance
//    (Expected Departures). Transfers go into the recruiting pool.
// 2. Recruiting: five weeks (franchise/recruiting.ts) for next season's freshmen (the fictional
//    class) and the transfers.
// 3. Player Development: the user confirms each returning player's plan, then everyone develops
//    and the user sees who improved (progression.ts).
// 4. The new season: each school's roster is who stayed and who signed, its lines made from them,
//    the dates a year on, a new schedule.
import type { GameConfig } from '../../../NOSE4Web Source/src/core/games'
import { overallRating } from '../../../NOSE4Web Source/src/core/rating'
import { emptyLineSlots } from '../../../NOSE4Web Source/src/core/lines'
import type { Team } from '../../../NOSE4Web Source/src/core/team'
import type { Franchise, RolledRoster } from './franchise'
import type { TeamLeagueEntry } from '../franchise/structure'
import type { LeagueTeam } from '../league-data'
import { expectedDepartures } from './departures'
import { fictionalClass } from './fictional-class'
import { collegePotential, ncaaEligibility, type PlayerBio } from './bio'
import { rolesOf } from '../franchise/expansion'
import { gradeStep, type RecruitingStrategy } from '../franchise/grades'
import { progress, primeDefaults, suggestPlan, RATING_NAMES, type PlanKey } from '../franchise/progression'
import { buildPositionLines } from '../franchise/position-lines'
import { seeded } from '../franchise/fictional'
import { collegeSeasonDays } from '../franchise/college'
import type { Schedule } from '../franchise/schedule'
import { newSeason } from '../franchise/season'
import { makeNextWjcPool } from './wjc-pool'
import type { WjcPlayer } from '../franchise/wjc'
import {
  freshmanMotivation, transferMotivation, scout, randomSat, canRecruit, SAT_BELOW_25TH, type Admissions, startingInterest, type Recruit, type Recruiting, type RecruitPlayer, type SchoolFacts, type Role,
} from '../franchise/recruiting'

export interface Departed { name: string; pos: string; ovr: number; why: 'graduated' | 'pro' | 'transfer'; detail?: string }
// The user's players who might leave (Sean 2026-12-02): nothing is decided until the user checks in
// with him, and then he says whether he's going.
export interface CheckIn {
  name: string; pos: string; ovr: number
  kind: 'pro' | 'transfer'
  drafted: boolean
  why?: string                                  // a transfer's reason
  chance: number                                // the chance he leaves, %
  result?: 'leaving' | 'staying'
  quote?: string
}
export interface DevResult { name: string; role: Role; pos: string; age: number; plan: PlanKey; before: number; after: number; changes: { rating: string; by: number }[] }
export interface Offseason {
  from: string                                  // the season that ended
  phase: 'departures' | 'recruiting' | 'development'
  prime?: { primeStart: number; primeEnd: number }
  // Player development (Sean 2026-12-02), after recruiting: the user's returning players' results,
  // once confirmed (every school's players develop then).
  developed?: DevResult[]
  departed: Record<string, Departed[]>
  staying: Record<string, RecruitPlayer[]>      // each school's players for next season (older, developed)
  checkIns: CheckIn[]                           // the user's undecided players
  portal: Recruit[]                             // the other schools' transfers
  recruiting: Recruiting                        // from the recruiting phase on
  krachRank: Record<string, number>             // last season's KRACH, 0 the best
}

// What a player says when the user checks in with him (Sean 2026-12-02).
const QUOTES: Record<string, { leaving: string[]; staying: string[] }> = {
  undrafted: {
    leaving: ['Hi coach, after speaking with my agent, we believe this is my best chance at a pro contract.',
      'I wanted to thank you for the opportunities this season coach. It helped me get contract offers and take the next step in my hockey career.'],
    staying: ["Coach, I'm sure you heard I received some pro offers over the last couple of weeks. I wanted to let you know, I'm not leaving yet.",
      'Hi coach, I wanted to let you know personally that I will not be turning pro this offseason. Another year of development will help my game, and a shot at a title means a lot to me.'],
  },
  drafted: {
    leaving: ['Hi coach. My GM and I were talking, and believe I can make the pro roster next year, so I will be signing a contract. Thank you for helping me get here.',
      "Hey coach, you may have already heard, but I have signed an NHL contract and will be making my debut later this week. My flight leaves in a few hours. Thank you for everything, I'll get you some tickets next year."],
    staying: ["Coach, some good news. I spoke with my NHL team's player development staff, and they agree it would be best for my game to hang around another year and take another shot at the tournament.",
      "Coach, I wanted you to be the first to know, I'm not signing with the NHL team that drafted me this off-season. I'll be waiting to see how things look after another year of school. Let's get to work."],
  },
  'playing time': {
    leaving: ["I'm sure this isn't the news you wanted, but I have entered the portal and would like to play somewhere else next season. I need more playing time to help reach my hockey goals.",
      "Hi coach. I have entered the portal. There isn't enough ice time available at my position."],
    staying: ['Hi coach. I wanted to chat today because I was considering transferring, but have decided to stay because I believe next season I can earn some more ice time.',
      'I will be removing my name from the portal, because I believe I can earn the ice time I want here instead of transferring.'],
  },
  'pro opportunities': {
    leaving: ["Hi coach. It has always been my goal to play hockey professionally, and I'm not sure I can do that from here. I will be transferring this summer."],
    staying: ["Hope your off-season has been relaxing coach. I was considering transferring as I'm sure you're aware, but I would like to stay. I believe you can help me reach the next stage in my hockey career."],
  },
  'title aspirations': {
    leaving: ["Hi coach. I'm not so sure about the direction the program is going in, so I've entered the portal for a better shot at a title."],
    staying: ['Hi coach. I wanted to reaffirm my commitment to helping you and the team hang up some banners in the rafters here.'],
  },
}

// Checks in with one of the user's players: rolls his chance, and he says what he's decided. A
// player going pro doesn't then also consider a transfer.
export function checkIn(o: Offseason, c: CheckIn) {
  if (c.result) return
  c.result = Math.random() * 100 < c.chance ? 'leaving' : 'staying'
  const q = QUOTES[c.kind === 'pro' ? (c.drafted ? 'drafted' : 'undrafted') : c.why ?? 'playing time'] ?? QUOTES['playing time']
  const list = q[c.result]
  c.quote = list[Math.floor(Math.random() * list.length)]
  if (c.kind === 'pro' && c.result === 'leaving') o.checkIns = o.checkIns.filter((x) => !(x.name === c.name && x.kind === 'transfer'))
}
export const checkInsDone = (o: Offseason) => o.checkIns.every((c) => c.result)

const posOf = (p: RecruitPlayer) => (p.role === 'G' ? 'G' : (p.bio?.position as string | undefined) ?? p.pref ?? p.role)
const year = (season: string) => Number(season.slice(0, 4))
const nextSeason = (s: string) => `${year(s) + 1}-${String(year(s) + 2).slice(2)}`

// The facts a school shows recruits: its grades, its conference's, its title chances, its depth.
export function schoolFacts(f: Franchise, o: Pick<Offseason, 'staying' | 'krachRank' | 'recruiting'>, game: GameConfig): SchoolFacts[] {
  const n = Math.max(1, f.refs.length)
  return f.refs.map((r) => {
    const e = (f.league.teams[r.index] as LeagueTeam & { league?: TeamLeagueEntry }).league
    const s = e?.school
    const g = (v: number | undefined) => gradeStep(v ?? 50)
    const rank = o.krachRank[r.key] ?? n - 1
    const depth: Record<Role, number[]> = { F: [], D: [], G: [] }
    for (const p of o.staying[r.key] ?? []) depth[p.role].push(overallRating(p.attributes, p.role === 'G', game))
    for (const x of o.recruiting?.recruits ?? []) if (x.committed === r.key) depth[x.player.role].push(x.ovr)
    for (const k of ['F', 'D', 'G'] as Role[]) depth[k].sort((a, b) => b - a)
    return {
      key: r.key, conference: r.conference, state: e?.state,
      grades: { nhlPotential: g(s?.nhlPotential), tradition: g(s?.tradition), facilities: g(s?.facilities), campusLifestyle: g(s?.campusLifestyle), arenaAtmosphere: g(s?.arenaAtmosphere), nilOpportunities: g(s?.nilOpportunities), academics: g(s?.academics) },
      conferencePrestige: g(f.conferencePrestige(r.conference)),
      championship: 6 - Math.min(6, Math.floor((rank * 7) / n)),
      depth,
    }
  })
}

// A player a year on: a year older, one more season, developed by his plan.
function develop(f: Franchise, game: GameConfig, p: RecruitPlayer, plan: PlanKey | undefined, prime: { primeStart: number; primeEnd: number }, rnd: () => number) {
  const rises = (f.save.rises ??= {})
  const ovr = (a: number[]) => overallRating(a, p.role === 'G', game)
  const age = (p.bio?.age as number | undefined) ?? 20
  const pot = collegePotential(ovr(p.attributes), age).grade
  const key = plan ?? suggestPlan(p.attributes, p.role, rises[p.name])
  const res = progress({ attributes: p.attributes, role: p.role, age, potential: pot, plan: key, rises: rises[p.name], primeStart: prime.primeStart, primeEnd: prime.primeEnd, overall: ovr, random: rnd })
  rises[p.name] = res.rises
  const seasons = ((p.bio?.leagueSeasons as number | undefined) ?? 0) + 1
  const player = { ...p, attributes: res.attributes, bio: { ...(p.bio ?? {}), age: age + 1, leagueSeasons: seasons } }
  return { player, key, before: ovr(p.attributes), after: ovr(res.attributes), changes: res.changes.map((c) => ({ rating: RATING_NAMES[p.role][c.index] ?? `#${c.index}`, by: c.by })) }
}

// Step 1: the departures and the recruiting pool. (Development waits for its own step, after recruiting.)
export async function startOffseason(f: Franchise, game: GameConfig, prime?: { primeStart?: number; primeEnd?: number }): Promise<Offseason> {
  const seed = ((f.season.seed ?? 1) ^ 0x0ff5ea50) >>> 0, rnd = seeded(seed)
  const ovr = (p: { attributes: number[] }, role: Role) => overallRating(p.attributes, role === 'G', game)
  const dep = expectedDepartures(f, game)
  const departed: Record<string, Departed[]> = {}, staying: Record<string, RecruitPlayer[]> = {}, portal: Recruit[] = [], checkIns: CheckIn[] = []
  const pd = { ...primeDefaults(true), ...Object.fromEntries(Object.entries(prime ?? {}).filter(([, v]) => v !== undefined)) }
  // Leaving players (the transfers) are a year on now; those staying wait for Player Development.
  const older = (team: string, p: RecruitPlayer) => develop(f, game, p, f.save.devPlans?.[team]?.[p.name] as PlanKey | undefined, pd, rnd).player
  for (const r of f.refs) {
    const t = f.team(r.key), roles = rolesOf(t), d = dep.get(r.key)!
    const gone = new Map<string, Departed>()
    for (const x of d.graduating) gone.set(x.name, { name: x.name, pos: x.pos, ovr: x.ovr, why: 'graduated' })
    if (r.key === f.user.key) {
      // The user's: decided when he checks in with each (Sean 2026-12-02).
      for (const x of d.pro) if (!gone.has(x.player.name)) checkIns.push({ name: x.player.name, pos: x.player.pos, ovr: x.player.ovr, kind: 'pro', drafted: !!x.player.bio?.draft, chance: x.chance })
      for (const x of d.transfer) if (!gone.has(x.player.name)) checkIns.push({ name: x.player.name, pos: x.player.pos, ovr: x.player.ovr, kind: 'transfer', drafted: !!x.player.bio?.draft, why: x.reason.why, chance: x.chance })
    } else
    for (const x of d.pro) if (!gone.has(x.player.name) && rnd() * 100 < x.chance) gone.set(x.player.name, { name: x.player.name, pos: x.player.pos, ovr: x.player.ovr, why: 'pro', detail: `${x.chance}% chance` })
    const transfers = new Map<string, string>()
    if (r.key !== f.user.key) for (const x of d.transfer) if (!gone.has(x.player.name) && rnd() * 100 < x.chance) {
      gone.set(x.player.name, { name: x.player.name, pos: x.player.pos, ovr: x.player.ovr, why: 'transfer', detail: x.reason.why })
      transfers.set(x.player.name, x.reason.why)
    }
    departed[r.key] = [...gone.values()]
    staying[r.key] = []
    t.players.forEach((pl, i) => {
      const p: RecruitPlayer = { name: pl.name, role: roles[i], attributes: pl.attributes.slice(), pref: (pl as { pref?: string }).pref, jersey: (pl as { jersey?: number }).jersey, bio: (pl as { bio?: RecruitPlayer['bio'] }).bio ?? {} }
      if (!gone.has(pl.name)) { staying[r.key].push(p); return }
      const why = transfers.get(pl.name)
      if (why) { const q = older(r.key, p); portal.push({ id: 0, player: q, ovr: ovr(q, q.role), motivation: transferMotivation(why), from: r.key, reason: why }) }
    })
  }
  const k = f.krach().slice().sort((a, b) => b.krach - a.krach)
  const krachRank = Object.fromEntries(k.map((x, i) => [x.key, i]))
  // The pro signings first, then the transfers.
  checkIns.sort((a, b) => (a.kind === b.kind ? b.ovr - a.ovr : a.kind === 'pro' ? -1 : 1))
  const o = { from: f.structure.season, phase: 'departures', prime: pd, departed, staying, checkIns, portal, krachRank } as unknown as Offseason
  f.save.offseason = o
  await f.persist()
  return o
}

// Step 2, once the user has checked in with everyone: his players' decisions, then recruiting.
export async function beginRecruiting(f: Franchise, game: GameConfig): Promise<Offseason> {
  const o = f.save.offseason!, me = f.user.key
  const rnd = seeded(((f.season.seed ?? 1) ^ 0x2ec2017) >>> 0)
  const ovr = (p: { attributes: number[] }, role: Role) => overallRating(p.attributes, role === 'G', game)
  const { departed, staying, krachRank } = o, portal = o.portal.slice()
  for (const c of o.checkIns) {
    if (c.result !== 'leaving') continue
    departed[me].push({ name: c.name, pos: c.pos, ovr: c.ovr, why: c.kind, detail: c.kind === 'transfer' ? c.why : undefined })
    const i = staying[me].findIndex((p) => p.name === c.name)
    const [p] = i >= 0 ? staying[me].splice(i, 1) : []
    const q = p && develop(f, game, p, f.save.devPlans?.[me]?.[p.name] as PlanKey | undefined, o.prime ?? primeDefaults(true), rnd).player
    if (q && c.kind === 'transfer') portal.push({ id: 0, player: q, ovr: ovr(q, q.role), motivation: transferMotivation(c.why ?? 'playing time'), from: me, reason: c.why })
  }
  // Next season's freshmen.
  const cls = await fictionalClass(f, game)
  const freshmen: Recruit[] = (cls?.players ?? []).map((p) => {
    const player: RecruitPlayer = { name: p.name, role: p.role, attributes: p.attributes, pref: p.pref, bio: p.bio as unknown as RecruitPlayer['bio'] }
    return { id: 0, player, ovr: ovr(player, player.role), motivation: freshmanMotivation(player, rnd), sat: randomSat(rnd) }
  })
  // Only recruits with eligibility left next season (the class's oldest may have none).
  const ny = year(f.structure.season) + 1
  const eligible = (x: Recruit) => (ncaaEligibility(x.player.bio as unknown as PlayerBio, ny) ?? 1) > 0
  const recruits = [...freshmen, ...portal].filter(eligible).map((x, i) => ({ ...x, id: i + 1 }))
  scout(recruits, rnd)
  // Last season's KRACH, and the hours each school has a week: 20, twice its Tradition, Academics and
  // NIL Opportunities (0 to 6 each; doubled, Sean 2026-12-03) and half its regular-season wins.
  const wins = new Map(f.standings().map((s) => [s.key, s.w]))
  const needs: Recruiting['needs'] = {}, wanted: Recruiting['wanted'] = {}, budget: Recruiting['budget'] = {}
  for (const r of f.refs) {
    const lost = departed[r.key]
    const role = (pos: string): Role => (pos === 'G' ? 'G' : /D$/.test(pos) || pos === 'D' ? 'D' : 'F')
    needs[r.key] = { F: lost.filter((x) => role(x.pos) === 'F').length, D: lost.filter((x) => role(x.pos) === 'D').length, G: lost.filter((x) => role(x.pos) === 'G').length }
    wanted[r.key] = lost.map((x) => x.pos)
    const s = (f.league.teams[r.index] as LeagueTeam & { league?: TeamLeagueEntry }).league?.school
    budget[r.key] = 20 + 2 * (gradeStep(s?.tradition ?? 50) + gradeStep(s?.academics ?? 50) + gradeStep(s?.nilOpportunities ?? 50)) + Math.floor((wins.get(r.key) ?? 0) / 2)
  }
  // Admissions: each school's SAT minimum, and the service academies' US-only rule.
  const admissions: Record<string, Admissions> = {}
  for (const r of f.refs) {
    const sc = (f.league.teams[r.index] as LeagueTeam & { league?: TeamLeagueEntry }).league?.school
    admissions[r.key] = { satMin: sc?.sat25 ? sc.sat25 - SAT_BELOW_25TH : undefined, usOnly: sc?.usOnly || undefined }
  }
  const strategy: Record<string, RecruitingStrategy> = {}
  for (const r of f.refs) { const st = (f.league.teams[r.index] as LeagueTeam & { league?: TeamLeagueEntry }).league?.school?.recruitingStrategy; if (st) strategy[r.key] = st }
  const recruiting: Recruiting = { week: 1, recruits, start: {}, hours: {}, needs, wanted, budget, plan: {}, admissions, strategy }
  o.recruiting = recruiting
  o.portal = []
  o.phase = 'recruiting'
  const schools = schoolFacts(f, o, game)
  for (const x of recruits) {
    const row: Record<string, number> = {}
    for (const s of schools) if (canRecruit(recruiting, x, s.key)) row[s.key] = startingInterest(x, s, schools)
    recruiting.start[x.id] = row
  }
  await f.persist()
  return o
}

// Step 3 (Sean 2026-12-02): Player Development. Every school's returning players develop, the
// user's by the plans just confirmed (the rest by Player Development's, or the suggested one).
export async function confirmDevelopment(f: Franchise, game: GameConfig): Promise<DevResult[]> {
  const o = f.save.offseason!, me = f.user.key, prime = o.prime ?? primeDefaults(true)
  const rnd = seeded(((f.season.seed ?? 1) ^ 0xde7e1095) >>> 0)
  const mine: DevResult[] = []
  for (const r of f.refs) {
    o.staying[r.key] = (o.staying[r.key] ?? []).map((p) => {
      const d = develop(f, game, p, f.save.devPlans?.[r.key]?.[p.name] as PlanKey | undefined, prime, rnd)
      if (r.key === me) mine.push({ name: p.name, role: p.role, pos: posOf(p), age: (p.bio?.age as number | undefined) ?? 20, plan: d.key, before: d.before, after: d.after, changes: d.changes })
      return d.player
    })
  }
  o.developed = mine
  await f.persist()
  return mine
}

// Free jersey numbers for the newcomers (his own if free; numbers are stored as two decimal digits in a byte).
function numbered(players: RecruitPlayer[]): RecruitPlayer[] {
  const taken = new Set<number>(), dec = (j?: number) => (j === undefined ? undefined : Number(j.toString(16)))
  const out = players.map((p) => { const n = dec(p.jersey); if (n !== undefined && n > 0 && n < 100 && !taken.has(n)) { taken.add(n); return p } return { ...p, jersey: undefined } })
  return out.map((p) => {
    if (p.jersey !== undefined) return p
    const prefs = p.role === 'G' ? [30, 31, 35, 1, 33, 29, 40] : [...Array(97).keys()].map((k) => k + 2)
    const n = prefs.find((x) => !taken.has(x)) ?? 99
    taken.add(n)
    return { ...p, jersey: parseInt(String(n), 16) }
  })
}

// Moves every date in the season's rules a year on, to the same weekday.
export function yearOn(x: unknown): unknown {
  if (typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x)) {
    const d = new Date(`${x}T00:00:00Z`), want = new Date(d); want.setUTCFullYear(d.getUTCFullYear() + 1)
    const plus = new Date(d.getTime() + 364 * 86400000)
    if ((want.getTime() - plus.getTime()) / 86400000 > 3) plus.setUTCDate(plus.getUTCDate() + 7)
    return plus.toISOString().slice(0, 10)
  }
  if (Array.isArray(x)) return x.map(yearOn)
  if (x && typeof x === 'object') return Object.fromEntries(Object.entries(x).map(([k, v]) => [k, yearOn(v)]))
  return x
}

// Step 3: the new season.
// The new-season step: next season's World Juniors pool (wjc-pool.ts), then the rollover.
export async function finishOffseason(f: Franchise, game: GameConfig) {
  const o = f.save.offseason!
  const unsigned = o.recruiting.recruits.filter((x) => !x.committed && !x.from).map((x) => x.player as unknown as WjcPlayer)
  const pool = await makeNextWjcPool(f, game, nextSeason(f.structure.season), unsigned, o.prime ?? primeDefaults(true))
  if (pool) f.save.wjcPool = pool
  rollover(f, game)
}

export function rollover(f: Franchise, game: GameConfig) {
  const o = f.save.offseason!
  const rosters: Record<string, RolledRoster> = {}
  for (const r of f.refs) {
    const signed = o.recruiting.recruits.filter((x) => x.committed === r.key).map((x) => x.player)
    const all = numbered([...(o.staying[r.key] ?? []), ...signed])
    const by = (role: Role) => all.filter((p) => p.role === role).sort((a, b) => overallRating(b.attributes, role === 'G', game) - overallRating(a.attributes, role === 'G', game))
    const g = by('G').slice(0, 4), fw = by('F').slice(0, 15), dm = by('D').slice(0, 15)
    const players = [...g, ...fw, ...dm].slice(0, 26).map((p) => ({ name: p.name, jersey: p.jersey!, attributes: p.attributes, pref: p.pref ?? posOf(p), bio: p.bio }))
    const t = f.league.teams[r.index]
    const team = { ...t, players, forwards: fw.length, defense: dm.length, goalieNibbles: [0, 1, 2, 3].map((i) => (i < g.length ? 1 : 0)) }
    const lines = buildPositionLines({ ...team, freeBytes: 0 } as unknown as Team, game, team.lines.map((_, i) => i), emptyLineSlots(f.league.teams as unknown as Team[])).lines
    rosters[r.key] = { players: players as RolledRoster['players'], forwards: fw.length, defense: dm.length, goalieNibbles: team.goalieNibbles, lines }
  }
  const season = nextSeason(f.structure.season)
  f.save.history = [...(f.save.history ?? []), { season: f.structure.season, champion: f.save.playoffs?.champion, krachRank: o.krachRank, departed: o.departed,
    signed: Object.fromEntries(f.refs.map((r) => [r.key, o.recruiting.recruits.filter((x) => x.committed === r.key).map((x) => x.player.name)])) }]
  // The structure a year on: the season's name, its days, every date in its rules.
  const s = f.structure
  const schedule = yearOn(s.schedule) as typeof s.schedule
  const college = schedule.college ? { ...schedule.college, userGames: [] } : undefined
  f.setScheduleRules({ ...schedule, ...collegeSeasonDays(season), ...(college ? { college } : {}) })
  f.structure = f.save.structure = { ...f.structure, season }
  f.setRosters(rosters)
  // The next season's set-up (Sean 2026-12-02): its rules, alignment, expansion and tied games can be
  // changed before Begin season makes the schedule (Franchise.begin).
  const sch: Schedule = { file: 'NHL94 Franchise schedule', format: 1, league: f.structure.name, season, seed: 0, teams: {}, games: [], notes: [] }
  f.save.schedule = sch
  f.save.season = newSeason(sch, [f.save.userTeam], 0)
  f.save.currentDate = f.structure.schedule.firstDay
  f.save.setup = true
  f.save.nextSeason = true
  f.save.useScheduleFile = false
  delete f.save.playoffs
  delete f.save.confTournaments
  f.save.lines = {}
  delete f.save.goalieOrder
  delete f.save.wjc
  // The World Juniors go on each season there's a pool for (Sean 2026-12-02): finishOffseason makes it.
  if (f.save.wjcPool?.season !== season) f.save.worldJuniors = false
  delete f.save.fictional
  delete f.save.offseason
}
