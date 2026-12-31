// The World Juniors pool after the first season (Sean 2026-12-02): the players outside the league
// (juniors, Europe) a country can pick. The first season's comes from FHM's export
// (presets/wjc-<season>/pool.json); each later one is made at the new-season step and kept in the save:
// - last season's pool, a year older and developed (as the league's players are), less those now
//   too old (born before the January it ends, less 20);
// - the off-season's unsigned freshman recruits;
// - a new youngest year for each country: as many players as it lost to age, fictional, each modelled
//   on one of that country's youngest players now (his position, size, hand, potential and his ratings
//   moved a little), with names from that country's players (never a real player's whole name).
import type { GameConfig } from '../../../NOSE4Web Source/src/core/games'
import { overallRating } from '../../../NOSE4Web Source/src/core/rating'
import type { Franchise } from './franchise'
import { bornYear, defaultRoster, overallOfPlayer, wjcEndsFor, WJC_COUNTRIES, type WjcPlayer } from '../franchise/wjc'
import { progress, suggestPlan, primeDefaults, type Role } from '../franchise/progression'
import { seeded } from '../franchise/fictional'
import { collegePotential } from './bio'

export interface SavedWjcPool { season: string; players: WjcPlayer[] }

const presets = new Map<string, Promise<WjcPlayer[]>>()
function presetPool(season: string): Promise<WjcPlayer[]> {
  let p = presets.get(season)
  if (!p) {
    p = fetch(`presets/wjc-${season}/pool.json`).then((r) => r.json()).then(async (d) => {
      const list = d.players as WjcPlayer[], ids = new Set(list.map((x) => x.bio?.fhmId))
      return [...list, ...((await realWjc(season))?.players ?? []).filter((x) => !ids.has(x.bio?.fhmId))]
    }).catch(() => [])
    presets.set(season, p)
  }
  return p
}
export { presetPool as wjcPresetPool }

// The season's real rosters (Sean 2026-12-30), from Wikipedia (tools/wjc-rosters.ts): each
// country's players by FHM id, with their numbers there, and in full those the export's pool lacks.
// None for a season without them.
export interface RealWjc { season: string; fetched: string; source: string; teams: Record<string, { id: number; no?: number; role?: Role; pref?: string }[]>; players: WjcPlayer[] }
const reals = new Map<string, Promise<RealWjc | null>>()
export function realWjc(season: string): Promise<RealWjc | null> {
  let p = reals.get(season)
  if (!p) { p = fetch(`presets/wjc-${season}/rosters.json`).then((r) => r.json()).then((d) => (d?.teams ? d as RealWjc : null)).catch(() => null); reals.set(season, p) }
  return p
}
// The players a country can pick from `everyone`: those eligible and its real roster's (whatever
// nationality FHM has first), not another country's; the real roster's with their numbers.
export function wjcEligible(everyone: WjcPlayer[], code: string, real: RealWjc | null, ok: (p: WjcPlayer) => boolean): WjcPlayer[] {
  if (!real) return everyone.filter(ok)
  const mine = new Map((real.teams[code] ?? []).map((e) => [e.id, e]))
  const others = new Set(Object.entries(real.teams).filter(([k]) => k !== code).flatMap(([, l]) => l.map((e) => e.id)))
  return everyone.flatMap((p) => {
    const id = p.bio?.fhmId, e = id === undefined ? undefined : mine.get(id)
    if (!e) return (id === undefined || !others.has(id)) && ok(p) ? [p] : []
    const q: WjcPlayer = { ...p, ...(e.no ? { jersey: parseInt(String(e.no), 16) } : {}) }
    if (e.role && e.role !== p.role) { q.role = e.role; q.pref = e.pref; q.bio = { ...p.bio, position: e.pref } }
    return [q]
  })
}
// A country's roster from those: the real one, with the best others at a position it's short of (2 goalies,
// 6 defencemen, 12 forwards); the default (the best available) for a country without one.
export function wjcRoster(list: WjcPlayer[], code: string, real: RealWjc | null, game: GameConfig): WjcPlayer[] {
  const ids = new Set((real?.teams[code] ?? []).map((e) => e.id))
  const out = list.filter((p) => p.bio?.fhmId !== undefined && ids.has(p.bio.fhmId))
  if (out.length < 11) return defaultRoster(list, game)
  const best = list.filter((p) => !out.includes(p)).sort((a, b) => overallOfPlayer(b, game) - overallOfPlayer(a, game))
  for (const [role, least] of [['G', 2], ['D', 6], ['F', 12]] as const) {
    const n = out.filter((p) => p.role === role).length
    if (n < least) out.push(...best.filter((p) => p.role === role).slice(0, least - n))
  }
  return out
}

// This season's pool: the save's own when it has one for the season, else the export's.
export async function wjcPoolFor(f: Franchise): Promise<WjcPlayer[]> {
  const season = f.structure.season, saved = f.save.wjcPool as SavedWjcPool | undefined
  if (saved?.season === season) return saved.players
  return presetPool(season)
}

// Next season's pool, made from this one (before the season rolls over). `unsigned`: the off-season's
// freshman recruits who signed nowhere. Nothing when this season has no pool.
export async function makeNextWjcPool(f: Franchise, game: GameConfig, next: string, unsigned: WjcPlayer[], prime = primeDefaults(true), base?: WjcPlayer[]): Promise<SavedWjcPool | null> {
  const now = base ?? await wjcPoolFor(f)
  if (!now.length) return null
  const rnd = seeded(((f.season.seed ?? 1) ^ 0x3c17a5e1) >>> 0), pick = <T>(xs: T[]) => xs[Math.floor(rnd() * xs.length)]
  const ends = wjcEndsFor(next), oldest = ends - 20
  const ovr = (a: number[], role: Role) => overallRating(a, role === 'G', game)

  // Last season's players, a year on.
  const carried: WjcPlayer[] = []
  for (const p of now) {
    const y = bornYear(p)
    if (y === null || y < oldest) continue
    const age = (p.bio?.age as number | undefined) ?? 18
    const grade = (p.bio?.potentialGrade as string | undefined) ?? collegePotential(ovr(p.attributes, p.role), age).grade
    const rises = (p.bio?.rises as Record<number, number> | undefined) ?? {}
    const res = progress({ attributes: p.attributes, role: p.role, age, potential: grade, plan: suggestPlan(p.attributes, p.role, rises), rises, primeStart: prime.primeStart, primeEnd: prime.primeEnd, overall: (a) => ovr(a, p.role), random: rnd })
    carried.push({ ...p, attributes: res.attributes, bio: { ...(p.bio ?? {}), age: age + 1, rises: res.rises } } as WjcPlayer)
  }

  // The unsigned recruits (no one twice).
  const names = new Set(carried.map((p) => p.name))
  const recruits = unsigned.filter((p) => !names.has(p.name) && (bornYear(p) ?? 0) >= oldest)
  for (const p of recruits) names.add(p.name)

  // A new youngest year for each country.
  const young: WjcPlayer[] = []
  const real = new Set(now.map((p) => p.name.toLowerCase()))
  for (const c of WJC_COUNTRIES) {
    const mine = now.filter((p) => p.bio?.nationality === c.fhm)
    if (!mine.length) continue
    const lost = mine.filter((p) => (bornYear(p) ?? 0) < oldest).length
    const youngest = Math.max(...mine.map((p) => bornYear(p) ?? 0))
    const models = mine.filter((p) => bornYear(p) === youngest)
    for (let n = 0; n < lost; n++) {
      const m = pick(models)
      let first = '', last = ''
      for (let tries = 0; tries < 50; tries++) {
        first = String(pick(mine).bio?.first ?? ''); last = String(pick(mine).bio?.last ?? '')
        const full = `${first} ${last}`.toLowerCase()
        if (first && last && !real.has(full) && !names.has(`${first} ${last}`)) break
      }
      names.add(`${first} ${last}`)
      // His ratings: the model's, each moved 1 either way a quarter of the time (unused ones stay 0).
      const attributes = m.attributes.map((v, i) => { if (i === 0 || v === 0) return v; const r = rnd(); return Math.max(1, Math.min(6, v + (r < 0.25 ? -1 : r < 0.5 ? 1 : 0))) })
      const born = `${Number(String(m.bio!.born).slice(0, 4)) + 1}${String(m.bio!.born).slice(4)}`
      const home = pick(mine).bio
      young.push({
        name: `${first} ${last}`, role: m.role, attributes, pref: m.pref,
        bio: {
          fictional: true, first, last, born, age: m.bio?.age, height: m.bio?.height, weight: m.bio?.weight,
          birthplace: home?.birthplace, nationality: c.fhm, shoots: m.bio?.shoots, position: m.bio?.position,
          potential: m.bio?.potential, potentialGrade: m.bio?.potentialGrade, draft: null, team: null, league: null,
        },
      } as unknown as WjcPlayer)
    }
  }
  return { season: next, players: [...carried, ...recruits, ...young] }
}

// A save that rolled over before pools were carried on (Sean 2026-12-02): its season's pool, made from
// last season's export, and the World Juniors back on, if this season's set-up day hasn't passed.
export async function repairWjcPool(f: Franchise, game: GameConfig): Promise<boolean> {
  const season = f.structure.season, y = Number(season.slice(0, 4))
  if (!f.isCollege || f.settingUp || f.save.wjc || (f.save.wjcPool as SavedWjcPool | undefined)?.season === season) return false
  if (!f.save.history?.some((h) => h.season === `${y - 1}-${String(y).slice(2)}`)) return false
  if (f.today > `${y}-12-25`) return false
  if ((await presetPool(season)).length) return false
  const last = await presetPool(`${y - 1}-${String(y).slice(2)}`)
  if (!last.length) return false
  const pool = await makeNextWjcPool(f, game, season, [], primeDefaults(true), last)
  if (!pool) return false
  f.save.wjcPool = pool
  f.save.worldJuniors = true
  return true
}
