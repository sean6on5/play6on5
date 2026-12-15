// NHL player development (Sean 2026-12-04 / 2026-12-15): the off-season step after free agency, as in
// the NCAA (progression.ts): every player has a plan (his team's pick, else the suggested one; CPU
// teams always use the suggested), and develops by his age: bust/normal/boom before his prime,
// nothing in it, a decline after it.
//   Who: everyone still in the league after free agency, under the team he plays for next season:
//   each roster's and each organization's prospects (less those who retired, or signed elsewhere in
//   free agency), the free agents each team signed, and the free agents still unsigned (suggested
//   plans). The user picks the plans for his own next-season players, then confirms.
//   Age: his age in the season just played (his bio's, as the NCAA's); the stage by the league's prime
//   (Settings > League, else 27 to 31).
//   The new ratings are kept with the off-season, by player (name|born), for next season's set-up
//   to put on the rosters; each rating's career rises go to the save's `rises` as they happen.
import type { GameConfig } from '../../../NOSE4Web Source/src/core/games'
import { overallRating } from '../../../NOSE4Web Source/src/core/rating'
import type { Franchise } from './franchise'
import type { PoolPlayer, PlayerBio } from './bio'
import type { FaState } from './nhl-fa'
import type { NhlOffseason } from './nhl-offseason'
import { rolesOf } from '../franchise/expansion'
import { ageOnJuly1 } from '../franchise/retirement'
import { progress, primeDefaults, suggestPlan, RATING_NAMES, type PlanKey, type Role, type Outcome } from '../franchise/progression'
import { seeded } from '../franchise/fictional'

export type DevWhere = 'NHL' | 'prospect' | 'free agent'
export interface DevPlayer {
  id: string; name: string; role: Role; pos: string; age: number; ovr: number; potential?: string
  from: string            // his team now ('' a free agent)
  team: string            // his team next season ('' still a free agent)
  where: DevWhere         // where he is now
  attributes: number[]; bio: PlayerBio
}
export interface NhlDevResult { id: string; name: string; team: string; role: Role; pos: string; age: number; plan: PlanKey; before: number; after: number; outcome?: Outcome; changes: { rating: string; by: number }[]; joined?: boolean; prospect?: boolean }
export interface NhlDev {
  attributes: Record<string, number[]>   // the new ratings, by id (only players whose ratings changed)
  results: NhlDevResult[]                // everyone, for the results page
}

const idOf = (name: string, bio?: PlayerBio) => `${name}|${bio?.born ?? ''}`
export const nhlPrime = (f: Franchise) => {
  const s = f.save.leagueSettings, d = primeDefaults(false)
  return { primeStart: s?.primeStart ?? d.primeStart, primeEnd: s?.primeEnd ?? d.primeEnd }
}
// The season just played's first year + 1: the off-season's year.
const offYear = (f: Franchise) => Number(f.structure.season.slice(0, 4)) + 1

// Everyone who develops this off-season, under his next-season team.
export function devPlayers(f: Franchise, game: GameConfig, o: NhlOffseason): DevPlayer[] {
  const fa: FaState | undefined = o.fa, year = offYear(f)
  const retired = new Set(o.retired.map((r) => `${r.team}|${r.name}`)), faRetired = new Set(fa?.retired ?? [])
  const inFa = new Map((fa?.players ?? []).map((p) => [p.id, p]))
  const seen = new Set<string>(), out: DevPlayer[] = []
  const add = (p: { name: string; attributes: number[]; bio?: PlayerBio | null; pref?: string }, role: Role, from: string, where: DevWhere) => {
    const bio = (p.bio ?? {}) as PlayerBio, id = idOf(p.name, bio)
    if (seen.has(id) || retired.has(`${from}|${p.name}`) || faRetired.has(id)) return
    seen.add(id)
    // Up for grabs in free agency: wherever he signed, or still a free agent.
    const team = inFa.has(id) || where === 'free agent' ? fa?.signed[id]?.team ?? '' : from
    const ovr = overallRating(p.attributes, role === 'G', game)
    out.push({ id, name: p.name, role, pos: role === 'G' ? 'G' : String(bio.position ?? p.pref ?? role), age: bio.age !== undefined ? Number(bio.age) : ageOnJuly1(bio.born as string | undefined, 25, year - 1),
      ovr, potential: bio.potentialGrade, from, team, where, attributes: p.attributes, bio })
  }
  for (const r of f.refs) {
    const t = f.team(r.key), roles = rolesOf(t)
    t.players.forEach((p, i) => add(p as never, roles[i] as Role, r.key, 'NHL'))
  }
  const x = f.extra
  for (const [team, list] of Object.entries(x?.prospects ?? {})) for (const p of list as PoolPlayer[]) add(p as never, p.role as Role, team, 'prospect')
  for (const p of (x?.freeAgentPool ?? []) as PoolPlayer[]) add(p as never, p.role as Role, '', 'free agent')
  return out
}

// His plan: his next team's pick, else his old team's, else the suggested one.
export function planOf(f: Franchise, p: DevPlayer): PlanKey {
  const plans = f.save.devPlans ?? {}
  return (p.team && plans[p.team]?.[p.name]) || (p.from && plans[p.from]?.[p.name]) || suggestPlan(p.attributes, p.role, f.save.rises?.[p.name])
}

// Everyone develops (once: a second call returns the first's results).
export function developNhl(f: Franchise, game: GameConfig, o: NhlOffseason): NhlDev {
  if (o.dev) return o.dev
  const prime = nhlPrime(f), rises = (f.save.rises ??= {})
  const rnd = seeded(((f.season.seed ?? 1) ^ 0x4e4c4465) >>> 0)
  const dev: NhlDev = { attributes: {}, results: [] }
  for (const p of devPlayers(f, game, o)) {
    const ovr = (a: number[]) => overallRating(a, p.role === 'G', game)
    const plan = planOf(f, p)
    const res = progress({ attributes: p.attributes, role: p.role, age: p.age, potential: p.potential, plan, rises: rises[p.name], primeStart: prime.primeStart, primeEnd: prime.primeEnd, overall: ovr, random: rnd })
    rises[p.name] = res.rises
    if (res.changes.length) dev.attributes[p.id] = res.attributes
    dev.results.push({ id: p.id, name: p.name, team: p.team, role: p.role, pos: p.pos, age: p.age, plan, before: p.ovr, after: ovr(res.attributes), outcome: res.outcome,
      changes: res.changes.map((c) => ({ rating: RATING_NAMES[p.role][c.index] ?? `#${c.index}`, by: c.by })),
      joined: !!p.team && p.team !== p.from || undefined, prospect: p.where === 'prospect' || undefined })
  }
  return (o.dev = dev)
}

// A player's ratings after this off-season's development (for next season's set-up): his new ones,
// else those he has.
export const developedAttributes = (o: NhlOffseason | undefined, name: string, bio: PlayerBio | null | undefined, attributes: number[]) =>
  o?.dev?.attributes[idOf(name, bio ?? undefined)] ?? attributes
