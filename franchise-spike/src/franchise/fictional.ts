// Fictional players (Sean 2026-12-01), made from a pool of real ones so they look like the league's
// newcomers (public/presets/pools, tools/fictional-pools.py):
// - NHL: draft prospects from the last five seasons' rookies. Each starts as the rookie did at draft
//   age (from an earlier export where there is one; else the rookie less the average drop from rookie
//   to draft age), with the rookie's potential, so he can grow into one.
// - NCAA: recruits from the 2025-26 and 2026-27 freshmen.
// Everything is drawn from the pool in its own proportions: a nationality as often as the pool has it,
// a position likewise, then the ratings, height, weight and hand of a random pool player at that
// position (each rating moved a little at random), names and a hometown from pool players of that
// nationality only (a first name from one, a last name from another: never a real player's whole
// name), and for NCAA, the template's NHL draft status.

export interface PoolEntry {
  first: string; last: string; nationality: string; city?: string; state?: string
  born: string; age: number; height: number; weight: number; shoots: 'L' | 'R'; position: string; role: 'F' | 'D' | 'G'
  attributes: number[]; ability: number; potential: number; season: string
  draft: { year: number; round: number; overall: number; team: string | null } | null
  young?: { attributes: number[]; age: number; ability: number; potential: number }
}
export interface FictionalPool { league: string; players: PoolEntry[]; draftAgeGap?: Record<'F' | 'D' | 'G', number[]> }

export interface FictionalPlayer {
  name: string; role: 'F' | 'D' | 'G'; attributes: number[]; pref: string
  bio: {
    fictional: true; first: string; last: string; born: string; age: number; height: number; weight: number
    birthplace?: string; birthState?: string; nationality: string; shoots: 'L' | 'R'; position: string
    draft: PoolEntry['draft']; ability?: number; potential?: number; potentialGrade?: string
    career: { gp: number; g: number; a: number }; nhlCareer: { gp: number; g: number; a: number }; leagueCareer: { gp: number; g: number; a: number }; leagueSeasons: 0
    team: null; league: null
  }
}
// The class's strength (Sean 2026-12-01): normal 80% of the time, a boom 10% (more ratings moved up
// than down), a bust 10% (the other way); over the years they even out, so the pool's level holds.
export type ClassStrength = 'normal' | 'boom' | 'bust'
export interface FictionalClass { league: 'NHL' | 'NCAA'; year: number; label: string; strength: ClassStrength; players: FictionalPlayer[] }
export const classStrength = (rnd: () => number): ClassStrength => { const r = rnd(); return r < 0.1 ? 'boom' : r < 0.2 ? 'bust' : 'normal' }
// How often a rating moves down and up: normal 25% / 25%, boom 10% / 40%, bust 40% / 10%.
const MOVES: Record<ClassStrength, [number, number]> = { normal: [0.25, 0.25], boom: [0.1, 0.4], bust: [0.4, 0.1] }

// An overall's letter (the bands progression caps by: 25-28 F ... 81-98 A, 99-100 S, over 100 S+).
const BANDS: [string, number][] = [['F', 29], ['E', 38], ['D', 47], ['C', 63], ['B', 81], ['A', 99], ['S', 101]]
const gradeOfOverall = (v: number) => (v > 100 ? 'S+' : v < 25 ? 'F-' : (BANDS.find(([, top]) => v < top) ?? BANDS[BANDS.length - 1])[0])

// A small seeded random (mulberry32), so a class is the same every time it's made from the same seed.
export function seeded(seed: number) {
  let a = seed >>> 0
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}

export interface ClassOptions {
  kind: 'nhl-draft' | 'ncaa-recruits'
  year: number            // NHL: the draft's year; NCAA: the season they arrive (its first year)
  count: number
  seed: number
  avoid?: Set<string>     // real players' names (no fictional player has one)
  overall: (attributes: number[], goalie: boolean) => number   // the game's overall
  strength?: ClassStrength
}

export function makeClass(pool: FictionalPool, o: ClassOptions): FictionalPlayer[] {
  const rnd = seeded(o.seed), pick = <T>(xs: T[]) => xs[Math.floor(rnd() * xs.length)]
  const all = pool.players
  const byNat = new Map<string, PoolEntry[]>(), byPos = new Map<string, PoolEntry[]>()
  for (const p of all) {
    (byNat.get(p.nationality) ?? byNat.set(p.nationality, []).get(p.nationality)!).push(p)
    ;(byPos.get(p.position) ?? byPos.set(p.position, []).get(p.position)!).push(p)
  }
  const real = new Set(all.map((p) => `${p.first} ${p.last}`.toLowerCase()))
  for (const n of o.avoid ?? []) real.add(n.toLowerCase())
  const used = new Set<string>()
  const out: FictionalPlayer[] = []
  // A rating moved a little, by the class's strength (unused ones stay 0).
  const [down, up] = MOVES[o.strength ?? 'normal']
  const shift = (v: number, i: number) => { if (i === 0 || v === 0) return v; const r = rnd(); return Math.max(1, Math.min(6, v + (r < down ? -1 : r < down + up ? 1 : 0))) }
  // A fractional drop taken as a whole one in proportion (0.4: one 40% of the time).
  const drop = (v: number, by: number, i: number) => (i === 0 || v === 0 ? v : Math.max(1, v - (Math.floor(by) + (rnd() < by - Math.floor(by) ? 1 : 0))))
  for (let n = 0; n < o.count; n++) {
    const nat = pick(all).nationality, pos = pick(all).position
    const template = pick(byPos.get(pos)!), country = byNat.get(nat)!
    let first = '', last = ''
    for (let tries = 0; tries < 50; tries++) {
      first = pick(country).first; last = pick(country).last
      const full = `${first} ${last}`.toLowerCase()
      if (!real.has(full) && !used.has(full)) break
    }
    used.add(`${first} ${last}`.toLowerCase())
    const home = pick(country)
    let attributes: number[], age: number, potential: number | undefined
    if (o.kind === 'nhl-draft') {
      const gap = pool.draftAgeGap?.[template.role] ?? []
      const goalieFew = template.role === 'G'   // too few goalies to measure their drop: a flat 0.75
      attributes = template.young ? template.young.attributes.slice() : template.attributes.map((v, i) => drop(v, goalieFew ? 0.75 : Math.max(0, gap[i] ?? 0.5), i))
      age = 18
      // His potential: the rookie he's modelled on (what he can grow into), as the overall's grade.
      potential = o.overall(template.attributes, template.role === 'G')
    } else {
      attributes = template.attributes.slice()
      age = template.age
    }
    attributes = attributes.map(shift)
    // Born so he is `age` on the day it counts: September 15 of the draft year (NHL), October 1 of the
    // season he arrives (NCAA).
    const cut = o.kind === 'nhl-draft' ? new Date(Date.UTC(o.year, 8, 15)) : new Date(Date.UTC(o.year, 9, 1))
    const born = new Date(cut.getTime() - (age * 365.25 + rnd() * 364) * 86400000).toISOString().slice(0, 10)
    const ageNow = age
    // NCAA: the template's draft, at the same distance from his first season.
    const shiftDraft = (d: PoolEntry['draft']) => (d ? { ...d, year: d.year + (o.year - Number(template.season.slice(0, 4))) } : null)
    const zero = { gp: 0, g: 0, a: 0 }
    out.push({
      name: `${first} ${last}`, role: template.role, attributes, pref: pos,
      bio: {
        fictional: true, first, last, born, age: ageNow, height: template.height, weight: template.weight,
        birthplace: home.city, birthState: home.state, nationality: nat, shoots: template.shoots, position: pos,
        draft: o.kind === 'ncaa-recruits' ? shiftDraft(template.draft) : null,
        ...(potential !== undefined ? { potential, potentialGrade: gradeOfOverall(potential) } : {}),
        career: zero, nhlCareer: zero, leagueCareer: zero, leagueSeasons: 0, team: null, league: null,
      },
    })
  }
  return out
}
