// NHL retirement (Sean 2026-12-04), rolled at the end of the season, before the draft (and for the
// free agents left unsigned after free agency):
//   Over 30: a chance of 2% for every overall point below 60 (less 2% for every point above it),
//   plus 5% for every year past 34; never below 0%.
//   Unsigned, over 28 and below the 25th percentile of overall (skaters with skaters, goalies with
//   goalies, among the NHL's rostered players): retires.
// Age: on July 1 of the year the season ends.
export interface RetireCandidate { name: string; team: string; where: 'NHL' | 'prospect' | 'free agent'; age: number; ovr: number; goalie: boolean; unsigned: boolean }

export function retirementChance(age: number, ovr: number): number {
  if (age <= 30) return 0
  return Math.max(0, Math.min(1, 0.02 * (60 - ovr) + 0.05 * Math.max(0, age - 34)))
}

// The 25th percentile of overall among the given NHL players.
export function quartile(ovrs: number[]): number {
  const v = ovrs.slice().sort((a, b) => a - b)
  return v.length ? v[Math.floor(0.25 * (v.length - 1))] : 0
}

export function rollRetirements(cands: RetireCandidate[], nhlOvrs: { skaters: number[]; goalies: number[] }, rnd: () => number = Math.random): (RetireCandidate & { why: 'age' | 'unsigned' })[] {
  const q = { skaters: quartile(nhlOvrs.skaters), goalies: quartile(nhlOvrs.goalies) }
  const out: (RetireCandidate & { why: 'age' | 'unsigned' })[] = []
  for (const c of cands) {
    if (c.unsigned && c.age > 28 && c.ovr < (c.goalie ? q.goalies : q.skaters)) { out.push({ ...c, why: 'unsigned' }); continue }
    if (rnd() < retirementChance(c.age, c.ovr)) out.push({ ...c, why: 'age' })
  }
  return out
}

export const ageOnJuly1 = (born: string | undefined, fallback: number, year: number) => {
  if (!born) return fallback
  const [y, m, d] = born.split('-').map(Number)
  return year - y - (m > 7 || (m === 7 && d > 1) ? 1 : 0)
}
