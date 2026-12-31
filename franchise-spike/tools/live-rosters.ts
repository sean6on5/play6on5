// 2026-27 (live) (Sean 2026-12-09): the 2026-27 league file with today's NHL rosters, from the NHL's
// own (unofficial) API, so a new season starts with the trades and signings made since FHM's export.
// Every player on a team's roster today is found among the league file's players (its rosters,
// prospects, free agents, draft pool), else among FHM's other players (tools/data/live-rosters-pool-2026-27.json,
// from tools/live-rosters-pool.ts), by name and date of birth, and keeps his contract
// (a traded player's contract goes with him). A player found nowhere gets a depth player's ratings
// (30th percentile of the league's players at his position) and a one-year league-minimum contract.
// Each team: the best 3 goalies, 13 forwards and 7 defencemen on its roster today by NHL 94 overall,
// as tools/fhm-season.ts picks them; the rest of its roster join its prospects. A team short of 2
// goalies, 12 forwards or 6 defencemen calls up its best prospects. A player who's on no roster today:
// to his team's prospects (the minors) if he has a contract for 2026-27, else a free agent.
// Jersey numbers: today's. Lines rebuilt.
// Ratings (Sean 2026-12-31): the adjustment earlier seasons get (tools/apply-point-shares.ts: from his
// FHM ratings, halfway to his point shares' percentile, 15 at most), on 2026-27 so far and 2025-26
// instead of 2025-26 and 2024-25, both from the NHL's stats. A season in progress counts by its games
// (tools/point-shares.ts perGameSoFar). The percentile is among everyone who has played in 2026-27,
// over the same two seasons. A player without enough games in them has his FHM ratings.
// Writes public/presets/nhl-2026-27-live/ (league.json; the structure, schedule and looks are
// 2026-27's), its report (live-report.txt) and the rosters and stats it read (nhl-rosters.json).
// Usage: tsx tools/live-rosters.ts [--from <a saved nhl-rosters.json>]   (Update Live Rosters.bat)
import fs from 'node:fs'
import path from 'node:path'
import { buildPositionLines } from '../src/franchise/position-lines'
import { emptyLineSlots } from '../../NOSE4Web Source/src/core/lines'
import { NHL94_SNES } from '../../NOSE4Web Source/src/core/games'
import { overallRating } from '../../NOSE4Web Source/src/core/rating'
import type { Team } from '../../NOSE4Web Source/src/core/team'
import { perGameSoFar, pointSharesOf, type PlayerPs, type Row } from './point-shares'
import { scaleCapped } from './scale-to'

const BASE = 'public/presets/nhl-2026-27', OUT = 'public/presets/nhl-2026-27-live'
const POOL = 'tools/data/live-rosters-pool-2026-27.json'
const SEASON = '2026-27', AS_OF = new Date('2026-10-01')
const LEAGUE_MINIMUM = 850_000
const API = 'https://api-web.nhle.com/v1'
const THIS_YEAR = '20262027', LAST_YEAR = '20252026'
const args = process.argv.slice(2)
const fromFile = args.includes('--from') ? args[args.indexOf('--from') + 1] : null

type Role = 'F' | 'D' | 'G'
// The NHL's names come as { default: 'Name', ...other spellings } (a plain string is taken too).
type Text = { default: string } | string
const txt = (t: Text | undefined) => (typeof t === 'string' ? t : t?.default ?? '')
interface Api {
  id: number; firstName: Text; lastName: Text; sweaterNumber?: number; positionCode: string
  shootsCatchesCode?: string; heightInInches?: number; weightInPounds?: number; birthDate?: string
  birthCity?: Text; birthStateProvince?: Text; birthCountry?: string
}
// A team's regular-season stats (club-stats): a row for each player who has played for it.
interface Stat {
  playerId: number; firstName: Text; lastName: Text; positionCode?: string; gamesPlayed: number
  goals?: number; assists?: number; plusMinus?: number; avgTimeOnIcePerGame?: number
  wins?: number; losses?: number; overtimeLosses?: number; goalsAgainst?: number; shotsAgainst?: number; timeOnIce?: number
}
interface Club { skaters: Stat[]; goalies: Stat[] }
type Stats = Record<string, Record<string, Club>>   // season -> team -> its stats
interface Roster { forwards?: Api[]; defensemen?: Api[]; goalies?: Api[] }
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type P = { name: string; role?: Role; jersey?: number; number?: number; attributes: number[]; pref?: string; bio: any }

const league = JSON.parse(fs.readFileSync(path.join(BASE, 'league.json'), 'utf8'))
const keys: string[] = league.teams.map((t: { league: { key: string } }) => t.league.key)
const fr = league.franchise

// ------------------------------------------------------------------ today's rosters
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
async function read<T>(url: string, what: string): Promise<T> {
  let err: unknown
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(`${API}/${url}`, { headers: { Accept: 'application/json', 'User-Agent': 'nhl94-franchise-live-rosters' } })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      return await res.json() as T
    } catch (e) { err = e; await sleep(1500 * (attempt + 1)) }
  }
  throw new Error(`${what} couldn't be read from the NHL (${(err as Error)?.message ?? err}).`)
}
async function fetchRosters(): Promise<Record<string, Roster>> {
  const out: Record<string, Roster> = {}
  process.stdout.write('Reading today\'s NHL rosters: ')
  for (const k of keys) {
    out[k] = await read<Roster>(`roster/${k}/current`, `${k}'s roster`)
    process.stdout.write(`${k} `)
    await sleep(200)
  }
  process.stdout.write('\n')
  return out
}
const STAT_KEYS = ['playerId', 'firstName', 'lastName', 'positionCode', 'gamesPlayed', 'goals', 'assists', 'plusMinus', 'avgTimeOnIcePerGame', 'wins', 'losses', 'overtimeLosses', 'goalsAgainst', 'shotsAgainst', 'timeOnIce'] as const
const slim = (list: Stat[] | undefined) => (list ?? []).map((s) => Object.fromEntries(STAT_KEYS.filter((k) => s[k] !== undefined).map((k) => [k, /Name$/.test(k) ? txt(s[k] as Text) : s[k]])) as unknown as Stat)
async function fetchStats(): Promise<Stats> {
  const out: Stats = {}
  for (const y of [THIS_YEAR, LAST_YEAR]) {
    out[y] = {}
    process.stdout.write(`Reading ${y.slice(0, 4)}-${y.slice(6)}'s stats: `)
    for (const k of keys) {
      const c = await read<Partial<Club>>(`club-stats/${k}/${y}/2`, `${k}'s ${y.slice(0, 4)}-${y.slice(6)} stats`)
      out[y][k] = { skaters: slim(c.skaters), goalies: slim(c.goalies) }
      process.stdout.write(`${k} `)
      await sleep(200)
    }
    process.stdout.write('\n')
  }
  return out
}
let fetched = new Date().toISOString()
let rosters: Record<string, Roster>
let stats: Stats
if (fromFile) {
  const saved = JSON.parse(fs.readFileSync(fromFile, 'utf8'))
  rosters = saved.teams; stats = saved.stats; fetched = saved.fetched ?? fetched
  if (!stats) { console.error(`${fromFile} has no stats (it was saved before they were read). Nothing was changed.`); process.exit(1) }
} else {
  try { rosters = await fetchRosters(); stats = await fetchStats() } catch (e) {
    console.error(`\n${(e as Error).message}\nNothing was changed. Check the internet connection and try again.`)
    process.exit(1)
  }
}
for (const k of keys) {
  const r = rosters[k], n = (r?.forwards?.length ?? 0) + (r?.defensemen?.length ?? 0) + (r?.goalies?.length ?? 0)
  if (!r || n < 12 || !r.goalies?.length) { console.error(`${k}: the NHL's answer doesn't look like a roster (${n} players). Nothing was changed.`); process.exit(1) }
  if (!((stats[LAST_YEAR]?.[k]?.skaters.length ?? 0) >= 18) || !stats[LAST_YEAR][k].goalies.length) { console.error(`${k}: the NHL's answer doesn't look like 2025-26's stats. Nothing was changed.`); process.exit(1) }
}

// ------------------------------------------------------------------ every player we have
const plain = (s: string | undefined) => (s ?? '').normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^\x00-\x7f]/g, '').toLowerCase().replace(/[^a-z]/g, '')
const ymd = (d: string | undefined) => { const [y, m, dd] = String(d ?? '').split(/[-/T]/).map(Number); return y && m && dd ? `${y}-${String(m).padStart(2, '0')}-${String(dd).padStart(2, '0')}` : '' }
const firstOf = (p: P) => p.bio?.first ?? p.name.split(' ')[0]
const lastOf = (p: P) => p.bio?.last ?? p.name.split(' ').slice(1).join(' ')
const roleOf = (p: P): Role => p.role ?? (p.pref === 'G' || p.bio?.position === 'G' ? 'G' : /D$/.test(p.pref ?? p.bio?.position ?? '') ? 'D' : 'F')
const ovr = (p: P) => overallRating(p.attributes, roleOf(p) === 'G', NHL94_SNES)
const idOf = (p: P) => (p.bio?.fhmId !== undefined ? `fhm${p.bio.fhmId}` : `${plain(p.name)}|${ymd(p.bio?.born)}`)

type From = 'roster' | 'prospect' | 'free agent' | 'draft pool' | 'FHM'
interface Cand { p: P; id: string; from: From; team: string | null }
const cands: Cand[] = []
const seen = new Set<string>()
const add = (p: P, from: From, team: string | null) => { const id = idOf(p); if (seen.has(id)) return; seen.add(id); cands.push({ p, id, from, team }) }
for (const t of league.teams) for (const p of t.players) add(p, 'roster', t.league.key)
for (const [k, list] of Object.entries(fr.prospects ?? {}) as [string, P[]][]) for (const p of list) add(p, 'prospect', k)
for (const p of (fr.freeAgentPool ?? []) as P[]) add(p, 'free agent', null)
for (const p of (fr.draftPool ?? []) as P[]) add(p, 'draft pool', null)
if (fs.existsSync(POOL)) for (const p of JSON.parse(fs.readFileSync(POOL, 'utf8')) as P[]) add(p, 'FHM', null)
else console.log(`(${POOL} isn't there: players not in the league file get depth ratings. tools/live-rosters-pool.ts makes it.)`)

const index = (f: (c: Cand) => string) => { const m = new Map<string, Cand[]>(); for (const c of cands) { const k = f(c); if (!k.endsWith('|') && k) (m.get(k) ?? m.set(k, []).get(k)!).push(c) } return m }
const byName = index((c) => `${plain(firstOf(c.p) + lastOf(c.p))}|${ymd(c.p.bio?.born)}`)
const byLast = index((c) => `${plain(lastOf(c.p))}|${ymd(c.p.bio?.born)}`)
const byNameYear = index((c) => `${plain(firstOf(c.p) + lastOf(c.p))}|${ymd(c.p.bio?.born).slice(0, 4)}`)
const apiRole = (a: Api): Role => (a.positionCode === 'G' ? 'G' : a.positionCode === 'D' ? 'D' : 'F')
const apiName = (a: Api) => `${txt(a.firstName)} ${txt(a.lastName)}`
// The one player a key names (the first found where several entries are the same player); none if two different players share it.
const one = (xs: Cand[] | undefined) => (xs?.length && new Set(xs.map((c) => c.id)).size === 1 ? xs[0] : undefined)
function find(a: Api): Cand | undefined {
  const born = ymd(a.birthDate), first = plain(txt(a.firstName)), last = plain(txt(a.lastName))
  const c = one(byName.get(`${first}${last}|${born}`)) ?? one(byLast.get(`${last}|${born}`)) ?? one(byNameYear.get(`${first}${last}|${born.slice(0, 4)}`))
  // Not a goalie for a skater, or the other way round.
  return c && (roleOf(c.p) === 'G') === (apiRole(a) === 'G') ? c : undefined
}

// ------------------------------------------------------------------ ratings from point shares
// A season's point shares, by the NHL's player ids.
function seasonOf(y: string): Map<string, PlayerPs> {
  const sk: Row[] = [], gl: Row[] = [], role = new Map<string, 'F' | 'D'>()
  const S = (v: number | undefined) => String(v ?? 0)
  for (const [k, c] of Object.entries(stats[y] ?? {})) {
    for (const s of c.skaters) {
      role.set(String(s.playerId), s.positionCode === 'D' ? 'D' : 'F')
      if (s.gamesPlayed > 0) sk.push({ PlayerId: S(s.playerId), 'Team Id': k, GP: S(s.gamesPlayed), G: S(s.goals), A: S(s.assists), '+/-': S(s.plusMinus), TOI: S((s.avgTimeOnIcePerGame ?? 0) * s.gamesPlayed) })
    }
    for (const s of c.goalies) if (s.gamesPlayed > 0) gl.push({ PlayerId: S(s.playerId), 'Team Id': k, GP: S(s.gamesPlayed), GA: S(s.goalsAgainst), SA: S(s.shotsAgainst), Min: S((s.timeOnIce ?? 0) / 60), W: S(s.wins), L: S(s.losses), 'T/OL': S(s.overtimeLosses) })
  }
  return new Map(pointSharesOf(sk, gl, (id) => role.get(id) ?? 'F').map((p) => [p.id, p]))
}
const soFar = seasonOf(THIS_YEAR), lastSeason = seasonOf(LAST_YEAR)
type Measure = NonNullable<ReturnType<typeof perGameSoFar>> & { goalie: boolean; now: number }
const measured = new Map<string, Measure>()   // NHL id -> his rate
for (const id of new Set([...soFar.keys(), ...lastSeason.keys()])) {
  const last = soFar.get(id) ?? null, before = lastSeason.get(id) ?? null, role = (last ?? before)!.role
  const m = perGameSoFar({ id, role, last, before })
  if (m) measured.set(id, { ...m, goalie: role === 'G', now: last?.gp ?? 0 })
}
// The players he's compared with: those measured who have played this season (before it starts, all).
const field = (g: boolean) => { const all = [...measured.values()].filter((m) => m.goalie === g), on = all.filter((m) => m.now > 0); return (on.length >= (g ? 32 : 300) ? on : all).map((m) => m.rate) }
const fields = { sk: field(false), gl: field(true) }
const pctOf = (x: number, g: boolean) => { const v = g ? fields.gl : fields.sk; let n = 0; for (const y of v) n += y < x ? 1 : y === x ? 0.5 : 0; return (100 * n) / v.length }
// His ratings from FHM's (kept in his bio when 2026-27's file was adjusted), moved by his measure.
const rated: { name: string; was: number; to: number; m: Measure; pct: number }[] = []
function rate(p: P, m: Measure | undefined) {
  const was = ovr(p), kept = p.bio?.pointShares?.fhm as number[] | undefined
  if (kept) p.attributes = kept.slice()
  if (p.bio) delete p.bio.pointShares
  const goalie = roleOf(p) === 'G'
  if (!m || m.goalie !== goalie) return
  const fhm = p.attributes.slice(), from = ovr(p), pct = pctOf(m.rate, goalie)
  p.attributes = scaleCapped(fhm, goalie, Math.round((from + pct) / 2))
  p.bio.pointShares = { per82: Math.round(m.rate * 820) / 10, seasons: m.seasons, games: m.games, gamesNow: m.now, pct: Math.round(pct), from, to: ovr(p), fhm }
  rated.push({ name: p.name, was, to: ovr(p), m, pct })
}
// Whose measure is whose: those on a roster today as they're found there; the rest (the minors,
// free agents) by name, where only one of our players has it.
const apiPlayers = keys.flatMap((k) => [...(rosters[k].goalies ?? []), ...(rosters[k].forwards ?? []), ...(rosters[k].defensemen ?? [])])
const measureOf = new Map<string, Measure>()
const onRoster = new Set<string>()
for (const a of apiPlayers) { onRoster.add(String(a.id)); const c = find(a), m = measured.get(String(a.id)); if (c && m) measureOf.set(c.id, m) }
const rosterIds = new Set(apiPlayers.map((a) => find(a)?.id))
const byNameOnly = index((c) => plain(firstOf(c.p) + lastOf(c.p)))
const unmatched: string[] = []
for (const c of Object.values(stats).flatMap((s) => Object.values(s))) for (const s of [...c.skaters, ...c.goalies]) {
  const id = String(s.playerId), m = measured.get(id)
  if (!m || onRoster.has(id)) continue
  onRoster.add(id)   // each once
  const role: Role = m.goalie ? 'G' : (soFar.get(id) ?? lastSeason.get(id))!.role
  const same = (byNameOnly.get(plain(txt(s.firstName) + txt(s.lastName))) ?? []).filter((x) => !rosterIds.has(x.id) && (roleOf(x.p) === 'G') === m.goalie)
  const hit = one(same) ?? one(same.filter((x) => roleOf(x.p) === role))
  if (hit) measureOf.set(hit.id, m); else unmatched.push(`${txt(s.firstName)} ${txt(s.lastName)} (${m.games} games)`)
}
const everyone = new Set<P>([...cands.map((c) => c.p), ...league.teams.flatMap((t: { players: P[] }) => t.players), ...(Object.values(fr.prospects ?? {}) as P[][]).flat(), ...((fr.freeAgentPool ?? []) as P[]), ...((fr.draftPool ?? []) as P[])])
for (const p of everyone) rate(p, measureOf.get(idOf(p)))

// ------------------------------------------------------------------ a player found nowhere
const weightStep = (lbs: number) => Math.max(0, Math.min(15, Math.round((lbs - 140) / 8)))
const ageOn = (dob: string, on: Date) => { const d = new Date(dob); let a = on.getFullYear() - d.getFullYear(); if (on.getMonth() < d.getMonth() || (on.getMonth() === d.getMonth() && on.getDate() < d.getDate())) a--; return a }
const typical = {} as Record<Role, number[]>
for (const role of ['F', 'D', 'G'] as Role[]) {
  const ps = league.teams.flatMap((t: { players: P[] }) => t.players).filter((p: P) => roleOf(p) === role).sort((a: P, b: P) => ovr(a) - ovr(b))
  typical[role] = ps[Math.floor(ps.length * 0.3)].attributes.slice()
}
const COUNTRY: Record<string, string> = { CAN: 'Canada', USA: 'United States', SWE: 'Sweden', RUS: 'Russia', FIN: 'Finland', CZE: 'Czechia', SUI: 'Switzerland', CHE: 'Switzerland', SVK: 'Slovakia', LAT: 'Latvia', LVA: 'Latvia', GER: 'Germany', DEU: 'Germany', BLR: 'Belarus', DEN: 'Denmark', DNK: 'Denmark', AUT: 'Austria', NOR: 'Norway', FRA: 'France', SLO: 'Slovenia', SVN: 'Slovenia', KAZ: 'Kazakhstan', UKR: 'Ukraine', GBR: 'United Kingdom', NED: 'Netherlands', NLD: 'Netherlands', AUS: 'Australia', JPN: 'Japan', KOR: 'South Korea', ITA: 'Italy', POL: 'Poland', HUN: 'Hungary', EST: 'Estonia', LTU: 'Lithuania', CHN: 'China' }
function estimate(a: Api, key: string): P {
  const role = apiRole(a), at = typical[role].slice(), right = a.shootsCatchesCode === 'R' ? 1 : 0
  if (a.weightInPounds) at[0] = weightStep(a.weightInPounds)
  at[7] = role === 'G' ? right : (at[7] & ~1) | right
  const pref = role === 'G' ? 'G' : role === 'D' ? (right ? 'RD' : 'LD') : ({ C: 'C', L: 'LW', R: 'RW' } as Record<string, string>)[a.positionCode] ?? 'C'
  const born = ymd(a.birthDate), age = born ? ageOn(born, AS_OF) : 25
  const zero = role === 'G' ? { gp: 0, w: 0, l: 0, so: 0, ga: 0, min: 0 } : { gp: 0, g: 0, a: 0 }
  return {
    name: apiName(a), attributes: at, pref,
    bio: {
      first: txt(a.firstName), last: txt(a.lastName), born, age, height: a.heightInInches ?? 72, weight: a.weightInPounds ?? 195,
      birthplace: txt(a.birthCity) ?? '', birthState: (txt(a.birthStateProvince) || undefined), nationality: COUNTRY[a.birthCountry ?? ''] ?? a.birthCountry ?? '',
      shoots: right ? 'R' : 'L', position: pref, draft: null, career: zero, nhlCareer: zero, leagueCareer: zero, leagueSeasons: 0,
      ability: 2.5, potential: 2.5, potentialGrade: 'D', role: null,
      contract: { team: key, salary: LEAGUE_MINIMUM, years: [{ season: SEASON, major: LEAGUE_MINIMUM, minor: -1 }], elc: false, ufa: age >= 27, ntc: false, nmc: false },
      team: key, league: 'NHL', nhlId: a.id, liveEstimate: true,
    },
  }
}

// ------------------------------------------------------------------ the teams
const taken = new Map<string, string>()   // player id -> team now
const report: string[] = []
const estimated: string[] = []
const fromCount: Record<string, number> = {}
interface Placed { p: P; role: Role; number?: number; was?: number }
const placedBy = new Map<string, Placed[]>()
for (const k of keys) {
  const r = rosters[k], list: Placed[] = []
  for (const a of [...(r.goalies ?? []), ...(r.forwards ?? []), ...(r.defensemen ?? [])]) {
    const c = find(a), role = apiRole(a)
    if (!c || taken.has(c.id)) {
      const p = estimate(a, k)
      rate(p, measured.get(String(a.id)))
      estimated.push(`${k} ${apiName(a)} (${a.positionCode}, born ${ymd(a.birthDate) || '?'})`)
      list.push({ p, role, number: a.sweaterNumber }); fromCount.new = (fromCount.new ?? 0) + 1
      continue
    }
    taken.set(c.id, k)
    fromCount[c.from] = (fromCount[c.from] ?? 0) + 1
    const p: P = structuredClone(c.p)
    const was = c.from === 'roster' && p.jersey !== undefined ? Number(p.jersey.toString(16)) : p.number
    delete p.role; delete p.number
    // A forward the NHL lists on defence (or the other way round): his position as the NHL has it.
    if (roleOf(p) !== role) {
      p.pref = role === 'D' ? (p.bio?.shoots === 'R' ? 'RD' : 'LD') : ({ C: 'C', L: 'LW', R: 'RW' } as Record<string, string>)[a.positionCode] ?? 'C'
      if (p.bio) p.bio.position = p.pref
    }
    p.bio = { ...p.bio, team: k, league: 'NHL', nhlId: a.id }
    if (p.bio.contract) p.bio.contract = { ...p.bio.contract, team: k }
    list.push({ p, role, number: a.sweaterNumber, was })
    if (c.team !== k) report.push(`${k} ${c.from === 'roster' ? `from ${c.team}` : c.team ? `from ${c.team}'s ${c.from}s` : `from the ${c.from}${c.from === 'FHM' ? ' export' : 's'}`}: ${p.name}`)
  }
  placedBy.set(k, list)
}

// Who's on no roster today: the minors (signed for 2026-27) or free agency.
const signed = (p: P) => (p.bio?.contract?.years ?? []).some((y: { season: string; major: number }) => y.season === SEASON && y.major > 0)
const asPool = (p: P): P => { const q = structuredClone(p); q.role = roleOf(p); delete q.jersey; return q }
const prospects: Record<string, P[]> = {}
for (const k of keys) prospects[k] = ((fr.prospects?.[k] ?? []) as P[]).filter((p) => !taken.has(idOf(p)))
const released: P[] = []
for (const t of league.teams) for (const p of t.players as P[]) {
  if (taken.has(idOf(p))) continue
  if (signed(p)) { prospects[t.league.key].unshift(asPool(p)); report.push(`${t.league.key} to the minors: ${p.name}`) }
  else { const q = asPool(p); q.bio = { ...q.bio, team: null, league: null }; released.push(q); report.push(`${t.league.key} released: ${p.name}`) }
}

const BCD = (n: number) => parseInt(String(n), 16)
const notes: string[] = []
for (const t of league.teams) {
  const k = t.league.key, list = placedBy.get(k)!
  const byRole = (role: Role) => list.filter((x) => x.role === role).sort((a, b) => ovr(b.p) - ovr(a.p))
  const pick = { G: byRole('G').slice(0, 3), F: byRole('F').slice(0, 13), D: byRole('D').slice(0, 7) }
  const chosen = new Set([...pick.G, ...pick.F, ...pick.D])
  // Short at a position: his team's best prospects there come up.
  for (const [role, least] of [['G', 2], ['F', 12], ['D', 6]] as [Role, number][]) {
    while (pick[role].length < least) {
      const best = prospects[k].filter((p) => roleOf(p) === role).sort((a, b) => ovr(b) - ovr(a))[0]
      if (!best) { notes.push(`${k}: only ${pick[role].length} ${role}`); break }
      prospects[k] = prospects[k].filter((p) => p !== best)
      const p = structuredClone(best); delete p.role
      p.bio = { ...p.bio, team: k, league: 'NHL' }
      pick[role].push({ p, role, was: best.number }); delete p.number
      report.push(`${k} called up: ${p.name}`)
    }
  }
  // The rest of today's roster: first among its prospects.
  const extra = list.filter((x) => !chosen.has(x)).map((x) => asPool(x.p))
  prospects[k] = [...extra, ...prospects[k]]
  for (const x of extra) report.push(`${k} extra (to its prospects): ${x.name}`)
  // Jerseys: today's, else the one he wore, else a free one.
  const all = [...pick.G, ...pick.F, ...pick.D], used = new Set<number>()
  for (const x of all) {
    let n = [x.number, x.was].find((v) => v !== undefined && v > 0 && v < 100 && !used.has(v))
    if (n === undefined) {
      n = (x.role === 'G' ? [30, 31, 35, 1, 29, 33, 34, 40, 32, 39] : []).find((v) => !used.has(v))
      if (n === undefined) { let h = 0; for (const c of x.p.name) h = (h * 31 + c.charCodeAt(0)) >>> 0; n = 2 + (h % 97); while (used.has(n) || n === 30 || n === 31 || n === 35) n = (n % 98) + 1 }
    }
    used.add(n); x.p.jersey = BCD(n)
  }
  t.players = all.map((x) => x.p)
  t.forwards = pick.F.length; t.defense = pick.D.length
  t.goalieNibbles = [0, 1, 2, 3].map((i) => (i < pick.G.length ? 1 : 0))
}
const empty = emptyLineSlots(league.teams as Team[])
for (const t of league.teams) t.lines = buildPositionLines({ ...t, freeBytes: 0 } as unknown as Team, NHL94_SNES, t.lines.map((_: unknown, i: number) => i), empty).lines

fr.prospects = prospects
fr.freeAgentPool = [...released, ...((fr.freeAgentPool ?? []) as P[]).filter((p) => !taken.has(idOf(p)))]
fr.draftPool = ((fr.draftPool ?? []) as P[]).filter((p) => !taken.has(idOf(p)))
fr.live = { fetched, source: 'api-web.nhle.com', moved: report.length, estimated: estimated.length }
league.name = 'NHL 2026-27 (live)'
league.savedAt = new Date().toISOString()

// ------------------------------------------------------------------ check and write
for (const t of league.teams) {
  if (t.players.length < 1 || t.players.length > 26) throw new Error(`${t.league.key}: ${t.players.length} players`)
  for (const p of t.players as P[]) if (p.attributes.length !== 14 || !p.attributes.every((v) => Number.isInteger(v) && v >= 0 && v <= 15)) throw new Error(`${t.league.key} ${p.name}: ratings`)
}
fs.mkdirSync(OUT, { recursive: true })
fs.writeFileSync(path.join(OUT, 'league.json'), JSON.stringify(league))
for (const f of ['league_structure.json', 'schedule.json', 'looks.json']) if (fs.existsSync(path.join(BASE, f))) fs.copyFileSync(path.join(BASE, f), path.join(OUT, f))
if (!fromFile) fs.writeFileSync(path.join(OUT, 'nhl-rosters.json'), JSON.stringify({ fetched, teams: rosters, stats }))
const day = new Date(fetched).toLocaleDateString('en-CA')
const now = [...soFar.values()], most = Math.max(0, ...now.map((p) => p.gp))
const moved = rated.slice().sort((a, b) => b.to - b.was - (a.to - a.was))
const line = (r: (typeof rated)[number]) => `${r.name} ${r.was} to ${r.to} (${r.m.now} games this season, ${r.m.games} counted; percentile ${Math.round(r.pct)})`
const ratings = [
  `Ratings: ${rated.length} players on 2026-27 so far (${most} games at most) and 2025-26.`,
  'Biggest rises from 2026-27\'s file:', ...moved.slice(0, 15).map(line), 'Biggest falls:', ...moved.slice(-15).reverse().map(line),
  ...(unmatched.length ? [`Played, but not among our players: ${unmatched.sort().join(', ')}`] : []),
]
const text = [
  `2026-27 (live): NHL rosters of ${day}`,
  `Found: ${Object.entries(fromCount).map(([k, n]) => `${n} ${k === 'new' ? 'not found (depth ratings)' : `from the ${k === 'FHM' ? 'FHM export' : `league file's ${k}s`}`}`).join(', ')}`,
  '', ...ratings, '', 'Moves:', ...report.sort(), '', `Not found (depth ratings, league-minimum contract): ${estimated.length}`, ...estimated, ...(notes.length ? ['', 'Notes:', ...notes] : []),
].join('\n')
fs.writeFileSync(path.join(OUT, 'live-report.txt'), text + '\n')
console.log(text.split('\n').filter((l) => !/ (extra \(to its prospects\)|to the minors): /.test(l)).join('\n'))
console.log(`\n${OUT}: written. The full list of moves is in ${OUT}/live-report.txt.`)
