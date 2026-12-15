// Player progression (Sean 2026-11-25): an off-season step, once a year a player is in a league.
//
// Every player has a development plan (Sean 2026-11-25): his team's pick, else the suggested one
// (suggestPlan; CPU teams always use it). Before his prime (younger than the league's "Prime begins
// at"), he has a bust, normal or boom off-season (see progress): 1, 2 or 3 ratings up 1, mostly in
// his plan's ratings. A rating can only ever rise as often as his position allows over his whole career: once or
// twice (pass bias and aggression never change; goalies' every rating once). His overall can never
// pass the top of his potential grade's band (an A-potential player stops at 98).
//
// In his prime ("Prime begins at" to before "Prime ends at") nothing changes, and the plan does
// nothing. From "Prime ends at" he declines: each off-season, one random rating falls 1 (never pass
// bias, aggression, weight or handedness). The rating his plan rolled
// that year is kept from falling.
//
// Ratings by index, skaters: 0 Wgt 1 Agl 2 Spd 3 OfA 4 DfA 5 ShP 6 Chk 7 H/F 8 StH 9 ShA 10 End
// 11 Rgh (pass bias) 12 Pas 13 Agr. Goalies: 0 Wgt 1 Agl 2 Spd 3 OfA 4 DfA 5 PkC 7 GlH 10 StR
// 11 StL 12 GvR 13 GvL.
export type Role = 'F' | 'D' | 'G'
export type PlanKey = 'skating' | 'shooting' | 'defense' | 'playmaking' | 'technique' | 'box' | 'glove' | 'blocker'

export const RATING_NAMES: Record<Role, Record<number, string>> = {
  F: { 1: 'Agility', 2: 'Speed', 3: 'Off. aware', 4: 'Def. aware', 5: 'Shot pow.', 6: 'Checking', 8: 'Stick hand', 9: 'Shot acc.', 10: 'Endurance', 12: 'Passing' },
  D: { 1: 'Agility', 2: 'Speed', 3: 'Off. aware', 4: 'Def. aware', 5: 'Shot pow.', 6: 'Checking', 8: 'Stick hand', 9: 'Shot acc.', 10: 'Endurance', 12: 'Passing' },
  G: { 1: 'Agility', 2: 'Speed', 3: 'Off. aware', 4: 'Def. aware', 5: 'Puck con.', 10: 'Stick R', 11: 'Stick L', 12: 'Glove R', 13: 'Glove L' },
}
// How many times over his career each rating can rise (Sean 2026-11-26: one more each than first set).
export const CAREER_RISES: Record<Role, Record<number, number>> = {
  F: { 1: 2, 2: 2, 10: 2, 6: 2, 4: 2, 3: 3, 5: 3, 8: 3, 9: 3, 12: 3 },
  D: { 1: 2, 2: 2, 10: 2, 9: 2, 8: 2, 3: 2, 4: 3, 6: 3, 5: 3, 12: 3 },
  G: { 1: 2, 2: 2, 3: 2, 4: 2, 5: 2, 10: 2, 11: 2, 12: 2, 13: 2 },
}
export interface DevPlan { key: PlanKey; label: string; goalie: boolean; odds: [number, number][] }   // [rating index, chance]; the rest: nothing
export const DEV_PLANS: DevPlan[] = [
  { key: 'skating', label: 'Skating', goalie: false, odds: [[2, 0.4], [1, 0.4]] },
  { key: 'shooting', label: 'Shooting', goalie: false, odds: [[9, 0.4], [5, 0.4]] },
  { key: 'defense', label: 'Defense & Grinding', goalie: false, odds: [[6, 0.3], [10, 0.3], [4, 0.3]] },
  { key: 'playmaking', label: 'Playmaking', goalie: false, odds: [[3, 0.3], [12, 0.3], [8, 0.3]] },
  { key: 'technique', label: 'Technique', goalie: true, odds: [[2, 0.4], [1, 0.4]] },
  { key: 'box', label: 'Box & Rebound Control', goalie: true, odds: [[3, 0.3], [4, 0.3], [5, 0.3]] },
  { key: 'glove', label: 'Glove work', goalie: true, odds: [[12, 0.4], [13, 0.4]] },
  { key: 'blocker', label: 'Blocker work', goalie: true, odds: [[10, 0.4], [11, 0.4]] },
]
export const plansFor = (role: Role) => DEV_PLANS.filter((p) => p.goalie === (role === 'G'))
export const PRIME_START = 25, PRIME_END = 30
// The prime a league starts with (Sean 2026-11-25): college 23 to 27, others 27 to 31.
export const primeDefaults = (college: boolean) => (college ? { primeStart: 23, primeEnd: 27 } : { primeStart: 27, primeEnd: 31 })
export const MAX_RATING = 6

// The highest overall a potential grade allows: the top of its letter's band (25-29 F ... 81-99 A,
// 99-100 S); S+ has none.
const BAND_TOP: Record<string, number> = { F: 28, E: 37, D: 46, C: 62, B: 80, A: 98, S: 100 }
export const overallCap = (grade: string | undefined) => (!grade || grade === 'S+' ? Infinity : BAND_TOP[grade[0]] ?? Infinity)

// The suggested plan: the one with the most rises left in its ratings (a rating at the top of the
// scale has none), a tie going to the one whose ratings are lowest on average.
export function suggestPlan(attributes: number[], role: Role, rises: Record<number, number> = {}): PlanKey {
  const limit = CAREER_RISES[role]
  const left = (i: number) => Math.max(0, Math.min((limit[i] ?? 0) - (rises[i] ?? 0), MAX_RATING - attributes[i]))
  const scored = plansFor(role).map((p) => ({ key: p.key, left: p.odds.reduce((n, [i]) => n + left(i), 0), avg: p.odds.reduce((n, [i]) => n + attributes[i], 0) / p.odds.length }))
  scored.sort((a, b) => b.left - a.left || a.avg - b.avg)
  return scored[0].key
}

// The chance (%) of a second rise from his plan in an off-season he improves.
export function rerollChance(age: number, potential: string | undefined, primeStart = PRIME_START): number {
  const letters = potential ? Math.max(0, 'FEDCBAS'.indexOf(potential[0])) : 0
  return Math.max(0, Math.min(100, 5 * Math.max(0, primeStart - age) + 5 * letters))
}

export type Stage = 'developing' | 'prime' | 'declining'
export const stageOf = (age: number, start = PRIME_START, end = PRIME_END): Stage => (age < start ? 'developing' : age < end ? 'prime' : 'declining')

export interface ProgressInput {
  attributes: number[]
  role: Role
  age: number
  potential?: string              // his potential grade (caps his overall)
  plan?: PlanKey
  rises?: Record<number, number>  // how often each rating has risen over his career so far
  primeStart?: number
  primeEnd?: number
  overall: (attributes: number[]) => number
  random?: () => number
}
export type Outcome = 'bust' | 'normal' | 'boom'
export interface ProgressResult { attributes: number[]; rises: Record<number, number>; changes: { index: number; by: number; why: 'plan' | 'extra' | 'age' }[]; planRolled?: number; outcome?: Outcome }

export function progress(p: ProgressInput): ProgressResult {
  const rnd = p.random ?? Math.random
  const attributes = p.attributes.slice(), rises = { ...(p.rises ?? {}) }
  const changes: ProgressResult['changes'] = []
  const stage = stageOf(p.age, p.primeStart, p.primeEnd)
  const key = p.plan && DEV_PLANS.some((x) => x.key === p.plan && x.goalie === (p.role === 'G')) ? p.plan : suggestPlan(p.attributes, p.role, p.rises)
  const plan = DEV_PLANS.find((x) => x.key === key)
  // The plan's roll: a rating or nothing.
  let rolled: number | undefined
  if (plan) { let r = rnd(); for (const [i, c] of plan.odds) { if (r < c) { rolled = i; break } r -= c } }
  if (stage === 'prime') return { attributes, rises, changes, planRolled: rolled }
  if (stage === 'developing') {
    // Bust, normal or boom (Sean 2026-12-02), on the same odds as before: a bust is the plan's
    // "nothing" chance, a boom the second-rise chance (rerollChance), normal the rest.
    //   bust:   1 rise in a plan rating
    //   normal: 1 rise in the plan's rolled rating, 1 in any rating
    //   boom:   2 rises in different plan ratings, 1 in any rating
    // Career rise limits and the potential cap still hold: a rise that would break one goes to
    // another rating of the same kind, or is lost when none can take it.
    const cap = overallCap(p.potential), limit = CAREER_RISES[p.role]
    const canRise = (i: number) => (rises[i] ?? 0) < (limit[i] ?? 0) && attributes[i] < MAX_RATING
    const raise = (i: number, why: 'plan' | 'extra') => {
      if (!canRise(i)) return false
      const next = attributes.slice(); next[i]++
      if (p.overall(next) > cap) return false
      attributes[i]++; rises[i] = (rises[i] ?? 0) + 1; changes.push({ index: i, by: 1, why }); return true
    }
    // One rise from a list: the first choice if it takes, else a random one of the others that does.
    const raiseOne = (first: number | undefined, from: number[], why: 'plan' | 'extra') => {
      if (first !== undefined && raise(first, why)) return first
      const rest = from.filter((i) => i !== first)
      while (rest.length) { const i = rest.splice(Math.floor(rnd() * rest.length), 1)[0]; if (raise(i, why)) return i }
      return undefined
    }
    const planRatings = plan ? plan.odds.map(([i]) => i) : []
    const anyRatings = Object.keys(limit).map(Number)
    const outcome: Outcome = rolled === undefined ? 'bust' : rnd() * 100 < rerollChance(p.age, p.potential, p.primeStart ?? PRIME_START) ? 'boom' : 'normal'
    if (outcome === 'bust') {
      raiseOne(undefined, planRatings, 'plan')
    } else {
      const first = raiseOne(rolled, planRatings, 'plan')
      if (outcome === 'boom') raiseOne(undefined, planRatings.filter((i) => i !== first), 'plan')
      raiseOne(undefined, anyRatings, 'extra')
    }
    return { attributes, rises, changes, planRolled: rolled, outcome }
  }
  // Declining: one rating falls 1; the plan's rating is kept.
  const years = 1
  const pool = Object.keys(RATING_NAMES[p.role]).map(Number).filter((i) => i !== rolled && attributes[i] > 0 && !(p.role !== 'G' && (i === 11 || i === 13)))
  for (let n = 0; n < years && pool.length; n++) {
    const i = pool.splice(Math.floor(rnd() * pool.length), 1)[0]
    attributes[i]--; changes.push({ index: i, by: -1, why: 'age' })
  }
  return { attributes, rises, changes, planRolled: rolled }
}
