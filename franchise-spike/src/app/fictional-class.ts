// Next year's fictional class (Sean 2026-12-01), shown during the season (franchise/fictional.ts):
// - NHL: the draft after this season's (this season's draft takes the real draft pool): one player for
//   each pick of the draft's rounds plus one round more (teams x (rounds + 1)).
// - NCAA: next season's recruits: one for each expected departure (every graduate and each pro
//   signing at 50% or more), plus 20%.
// Made once a season from a seed, kept in the save.
import type { GameConfig } from '../../../NOSE4Web Source/src/core/games'
import { overallRating } from '../../../NOSE4Web Source/src/core/rating'
import type { Franchise } from './franchise'
import { expectedDepartures } from './departures'
import { makeClass, classStrength, seeded, type FictionalClass, type FictionalPool } from '../franchise/fictional'

const pools = new Map<string, Promise<FictionalPool | null>>()
const poolFor = (k: 'nhl' | 'ncaa') => {
  let p = pools.get(k)
  if (!p) { p = fetch(`presets/pools/${k}.json`).then((r) => r.json() as Promise<FictionalPool>).catch(() => null); pools.set(k, p) }
  return p
}

export function classLabel(f: Franchise): string {
  const y = Number(f.structure.season.slice(0, 4))
  return f.isCollege ? `Recruits ${y + 1}-${String(y + 2).slice(2)}` : `${y + 2} draft class`
}

// The class for this season (made now if it isn't yet); null where the league has no pool.
export async function fictionalClass(f: Franchise, game: GameConfig): Promise<FictionalClass | null> {
  const y = Number(f.structure.season.slice(0, 4))
  if (!y) return null
  const college = f.isCollege
  const year = college ? y + 1 : y + 2
  const have = f.save.fictional
  if (have && have.year === year && have.league === (college ? 'NCAA' : 'NHL') && have.strength) return have
  const pool = await poolFor(college ? 'ncaa' : 'nhl')
  if (!pool) return null
  let count: number
  if (college) {
    let gone = 0
    for (const d of expectedDepartures(f, game).values()) {
      const names = new Set([...d.graduating.map((p) => p.name), ...d.pro.filter((x) => x.chance >= 50).map((x) => x.player.name)])
      gone += names.size
    }
    count = Math.ceil(gone * 1.2)
  } else {
    const picks = f.extra?.draftPicks ?? []
    const rounds = Math.max(3, ...picks.map((p) => p.round))
    count = f.refs.length * (rounds + 1)
  }
  const avoid = new Set<string>()
  for (const t of f.league.teams) for (const p of t.players) avoid.add(p.name)
  const x = f.extra
  if (x) { for (const l of Object.values(x.prospects ?? {})) for (const p of l) avoid.add(p.name); for (const p of [...(x.freeAgentPool ?? []), ...(x.draftPool ?? [])]) avoid.add(p.name) }
  const seed = ((f.season.seed ?? 1) ^ (year * 2654435761)) >>> 0
  const strength = classStrength(seeded(seed ^ 0x5bd1e995))
  const players = makeClass(pool, { kind: college ? 'ncaa-recruits' : 'nhl-draft', year, count, avoid, seed, strength, overall: (a, g) => overallRating(a, g, game) })
  const made: FictionalClass = { league: college ? 'NCAA' : 'NHL', year, label: classLabel(f), strength, players }
  f.save.fictional = made
  await f.persist()
  return made
}
