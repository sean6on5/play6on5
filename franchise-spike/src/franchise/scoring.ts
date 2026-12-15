// A season's simmed scoring (League settings' Goals, Shots and Save %), from the scoring factors
// (Sean 2026-11-27: the CSV is the source of truth). A season not in it (2026-27, say) takes the
// latest one before it. A season with goals alone (the NHL before 1955-56) takes the shots of the
// first season that has them, and the save percentage that gives its goals.
import { SCORING_FACTORS } from './scoring-factors'

export interface EraFactors { goals: number; shots: number; savePct: number }

export function scoringFor(season: string | undefined, league: 'NHL' | 'NCAA'): EraFactors | undefined {
  const table = SCORING_FACTORS[league]
  if (!table || !season) return undefined
  const start = Number(season.slice(0, 4))
  const seasons = Object.keys(table).sort()
  const at = table[season] ? season : [...seasons].reverse().find((s) => Number(s.slice(0, 4)) <= start) ?? seasons[0]
  const [goals, shots, sv] = table[at]
  if (shots !== null && sv !== null) return { goals, shots, savePct: sv }
  const full = seasons.find((s) => table[s][1] !== null && table[s][2] !== null)
  const s = full ? table[full][1]! : 30
  return { goals, shots: s, savePct: +(1 - goals / s).toFixed(3) }
}
