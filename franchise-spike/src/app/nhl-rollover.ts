// The NHL off-season's end (Sean 2026-12-15): from player development to next season's set-up.
// Every player moves a year on (a year older, his developed ratings) and to where the off-season put
// him, then the season rolls over into the set-up between seasons (rules, alignment, expansion), as
// the NCAA's does (offseason.ts rollover):
//   NHL rosters: each team's players under contract next season (re-signed ones with their new
//     years), less those who retired or left in free agency, plus the free agents it signed.
//     At most 4 G, 15 F, 15 D and 26 in all (the ROM's roster): the lowest-rated beyond that go to
//     its AHL club. A team short of 12 F, 6 D or 2 G calls up its best prospects with NHL contracts
//     in the AHL, then signs the best free agents at the league minimum for a year.
//   Prospects: as they were (traded, drafted and signed prospects included), less those who
//     retired or left in free agency.
//   Free agents: the pool's unsigned and every player whose deal ended and nobody signed, less the
//     retired.
// The prospects, the pool and the draft pool are kept in the save from now on (`nhlExtra`), in place
// of the league file's with the save's changes, which are folded in and cleared.
import type { GameConfig } from '../../../NOSE4Web Source/src/core/games'
import { overallRating } from '../../../NOSE4Web Source/src/core/rating'
import { emptyLineSlots } from '../../../NOSE4Web Source/src/core/lines'
import type { Team } from '../../../NOSE4Web Source/src/core/team'
import type { Franchise, RolledRoster } from './franchise'
import type { PoolPlayer, PlayerBio } from './bio'
import type { NhlOffseason } from './nhl-offseason'
import { behindCurtain } from '../franchise/iron-curtain'
import { rolesOf } from '../franchise/expansion'
import { buildPositionLines } from '../franchise/position-lines'
import { newSeason } from '../franchise/season'
import type { Schedule } from '../franchise/schedule'
import { yearOn } from './offseason'
import { keyOf } from './nhl-resign'
import { tradeContext } from './trades'

type Role = 'F' | 'D' | 'G'
type Contract = NonNullable<PlayerBio['contract']>
interface Moving { name: string; role: Role; jersey?: number; number?: number; attributes: number[]; pref?: string; bio: PlayerBio }
export interface NhlExtra { season: string; prospects: Record<string, PoolPlayer[]>; freeAgentPool: PoolPlayer[]; draftPool: PoolPlayer[] }

const LIMIT: Record<Role, number> = { G: 4, F: 15, D: 15 }, NEED: Record<Role, number> = { G: 2, F: 12, D: 6 }
const seasonName = (y: number) => `${y}-${String(y + 1).slice(2)}`
const idOf = (name: string, bio?: PlayerBio | null) => `${name}|${bio?.born ?? ''}`
const posOf = (p: Moving) => (p.role === 'G' ? 'G' : String(p.bio.position ?? p.pref ?? p.role))

// A new deal from next season: `years` seasons at `salary` (one-way), his old seasons kept before it.
function newContract(team: string, salary: number, years: number, first: number, old?: Contract | null): Contract {
  const past = (old?.years ?? []).filter((y) => Number(y.season.slice(0, 4)) < first)
  return { team, salary, years: [...past, ...Array.from({ length: years }, (_, i) => ({ season: seasonName(first + i), major: salary, minor: -1 }))], elc: false, ufa: true, ntc: false, nmc: false }
}

export function rolloverNhl(f: Franchise, game: GameConfig) {
  const o = f.save.nhlOffseason as NhlOffseason
  const r = o.resign!, fa = o.fa!
  const first = r.year, season = seasonName(first)
  const ovr = (p: Moving) => overallRating(p.attributes, p.role === 'G', game)
  const retired = new Set(o.retired.map((x) => `${x.team}|${x.name}`)), faRetired = new Set(fa.retired ?? [])
  const inFa = new Map(fa.players.map((p) => [p.id, p]))
  const dev = o.dev?.attributes ?? {}
  // A year on: his developed ratings, a year older.
  const yearOn1 = (p: Moving): Moving => ({ ...p, attributes: (dev[idOf(p.name, p.bio)] ?? p.attributes).slice(), bio: { ...p.bio, age: Number(p.bio.age ?? 0) + 1 } })

  const roster: Record<string, Moving[]> = {}, prospects: Record<string, Moving[]> = {}, pool: Moving[] = []
  for (const ref of f.refs) { roster[ref.key] = []; prospects[ref.key] = [] }
  const seen = new Set<string>()
  // Where he goes: `from` his organization now ('' the pool), `on` its roster or prospects.
  const place = (p0: Moving, from: string, on: 'roster' | 'prospect' | 'pool') => {
    const id = idOf(p0.name, p0.bio)
    if (seen.has(id)) return
    seen.add(id)
    if (retired.has(`${from}|${p0.name}`) || faRetired.has(id)) return
    let p = yearOn1(p0)
    const s = fa.signed[id], again = from ? r.signed[keyOf(from, p.name)] : undefined
    if (inFa.has(id) || on === 'pool') {
      if (!s) { pool.push({ ...p, bio: { ...p.bio, team: '' } }); return }
      p = { ...p, bio: { ...p.bio, team: s.team, contract: newContract(s.team, s.salary, s.years, first, p.bio.contract) } }
      // Back with his own team as a prospect (an RFA from its prospects); else on the roster.
      if (s.team === from && on === 'prospect') prospects[from].push(p); else roster[s.team]?.push(p)
      return
    }
    if (again) p = { ...p, bio: { ...p.bio, contract: newContract(from, again.salary, again.years, first, p.bio.contract) } }
    ;(on === 'roster' ? roster : prospects)[from].push(p)
  }
  for (const ref of f.refs) {
    const t = f.team(ref.key), roles = rolesOf(t)
    t.players.forEach((p, i) => place({ ...(p as unknown as Moving), role: roles[i] as Role, bio: ((p as { bio?: PlayerBio }).bio ?? {}) as PlayerBio }, ref.key, 'roster'))
  }
  const x = f.extra
  for (const ref of f.refs) for (const p of (x?.prospects[ref.key] ?? []) as PoolPlayer[]) place({ ...p, bio: p.bio ?? ({} as PlayerBio) }, ref.key, 'prospect')
  for (const p of (x?.freeAgentPool ?? []) as PoolPlayer[]) place({ ...p, bio: p.bio ?? ({} as PlayerBio) }, '', 'pool')

  // Each roster within the ROM's limits, and filled to the minimum.
  const ctx = tradeContext(f, game), notes: string[] = []
  const club = (team: string) => {
    const n = new Map<string, number>()
    for (const p of prospects[team]) if (p.bio.league === 'AHL' && p.bio.team) n.set(String(p.bio.team), (n.get(String(p.bio.team)) ?? 0) + 1)
    return [...n.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? team
  }
  const contracted = (p: Moving) => (p.bio.contract?.years ?? []).some((y) => y.season === season && y.major > 0)
  const rosters: Record<string, RolledRoster> = {}
  for (const ref of f.refs) {
    const key = ref.key, list = roster[key]
    const by = (role: Role) => list.filter((p) => p.role === role).sort((a, b) => ovr(b) - ovr(a))
    let g = by('G'), fw = by('F'), dm = by('D')
    const down = (keep: Moving[], role: Role) => { for (const p of keep.slice(LIMIT[role])) prospects[key].push({ ...p, bio: { ...p.bio, league: 'AHL', team: club(key) } }); return keep.slice(0, LIMIT[role]) }
    g = down(g, 'G'); fw = down(fw, 'F'); dm = down(dm, 'D')
    while (g.length + fw.length + dm.length > 26) { const k = fw.length - NEED.F >= dm.length - NEED.D ? fw : dm; const p = k.pop()!; prospects[key].push({ ...p, bio: { ...p.bio, league: 'AHL', team: club(key) } }) }
    const lists: Record<Role, Moving[]> = { G: g, F: fw, D: dm }
    for (const role of ['G', 'D', 'F'] as Role[]) {
      while (lists[role].length < NEED[role] && g.length + fw.length + dm.length < 26) {
        const pros = prospects[key].filter((p) => p.role === role && contracted(p) && ['AHL', 'NHL'].includes(String(p.bio.league ?? ''))).sort((a, b) => ovr(b) - ovr(a))
        let add = pros[0]
        if (add) { prospects[key] = prospects[key].filter((p) => p !== add); notes.push(`${f.name(key)} call up ${add.name}`) }
        else {
          const fa1 = pool.filter((p) => p.role === role && !behindCurtain(p, first)).sort((a, b) => ovr(b) - ovr(a))[0]
          if (!fa1) break
          pool.splice(pool.indexOf(fa1), 1)
          add = { ...fa1, bio: { ...fa1.bio, team: key, contract: newContract(key, ctx.market.min, 1, first, fa1.bio.contract) } }
          notes.push(`${f.name(key)} sign ${add.name} (free agent, league minimum)`)
        }
        lists[role].push(add)
      }
    }
    // Jersey numbers: his own if free (a prospect's real number), else the first free.
    const all = [...g, ...fw, ...dm].map((p) => ({ ...p }))
    const taken = new Set<number>()
    for (const p of all) { if (p.jersey === undefined && p.number !== undefined) p.jersey = parseInt(String(p.number), 16); if (p.jersey !== undefined && !taken.has(p.jersey)) taken.add(p.jersey); else p.jersey = undefined }
    for (const p of all) if (p.jersey === undefined) {
      const prefs = p.role === 'G' ? [30, 31, 35, 1, 33, 29, 40, 41, 32] : [...Array(97).keys()].map((k) => k + 2)
      const n = prefs.find((v) => !taken.has(parseInt(String(v), 16))) ?? 99
      p.jersey = parseInt(String(n), 16); taken.add(p.jersey)
    }
    const players = all.map((p) => ({ name: p.name, jersey: p.jersey!, attributes: p.attributes, pref: p.pref ?? posOf(p), bio: { ...p.bio, team: key } }))
    const base = f.team(key)
    const team = { ...base, players, forwards: fw.length, defense: dm.length, goalieNibbles: [0, 1, 2, 3].map((i) => (i < g.length ? 1 : 0)) }
    const lines = buildPositionLines({ ...team, freeBytes: 0 } as unknown as Team, game, base.lines.map((_, i) => i), emptyLineSlots(f.league.teams as unknown as Team[])).lines
    rosters[key] = { players: players as RolledRoster['players'], forwards: fw.length, defense: dm.length, goalieNibbles: team.goalieNibbles, lines }
  }

  // The prospects, the pool and the draft pool from now on.
  const asPool = (p: Moving): PoolPlayer => ({ name: p.name, role: p.role, attributes: p.attributes, bio: p.bio, ...(p.number !== undefined ? { number: p.number } : {}), ...(p.pref ? { pref: p.pref } : {}) } as PoolPlayer)
  const draftPool = ((x?.draftPool ?? []) as PoolPlayer[]).map((p) => ({ ...p, bio: { ...p.bio, age: Number(p.bio?.age ?? 0) + 1 } }))
  f.save.nhlExtra = { season, prospects: Object.fromEntries(Object.entries(prospects).map(([k, v]) => [k, v.map(asPool)])), freeAgentPool: pool.map(asPool), draftPool }
  for (const k of ['prospectTeams', 'drafted', 'prospectContracts', 'signedFreeAgents', 'faSignings', 'callUps', 'tradesRolled', 'offers'] as const) delete f.save[k]

  f.save.history = [...(f.save.history ?? []), { season: f.structure.season, champion: f.save.playoffs?.champion }]
  // The structure a year on, and the set-up between seasons (Franchise.begin makes the schedule).
  f.setScheduleRules(yearOn(f.structure.schedule) as typeof f.structure.schedule)
  f.structure = f.save.structure = { ...f.structure, season }
  f.setRosters(rosters)
  const sch: Schedule = { file: 'NHL94 Franchise schedule', format: 1, league: f.structure.name, season, seed: 0, teams: {}, games: [], notes: [] }
  f.save.schedule = sch
  f.save.season = newSeason(sch, [f.save.userTeam], 0)
  f.save.currentDate = f.structure.schedule.firstDay
  f.save.setup = true
  f.save.nextSeason = true
  f.save.useScheduleFile = false
  delete f.save.playoffs
  f.save.lines = {}
  delete f.save.goalieOrder
  delete f.save.wjc
  if (f.save.wjcPool?.season !== season) f.save.worldJuniors = false
  delete f.save.nhlOffseason
  return notes
}
