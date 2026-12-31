// NHL trade value (Sean 2026-12-03), in point shares (PS). Loose estimates, built on the point shares
// work (tools/point-shares.ts, tools/apply-point-shares.ts):
//
// - A season's PS from a player's overall and position (psFor): skaters' PS per 82 games, from the
//   medians by overall of every rated NHL player 2005-06 to 2026-27 (his overall against his own
//   point shares); goalies' per game the same way, times the games he'd play (55 as his team's top
//   goalie, 27 otherwise).
// - The PS a salary pays for (psPaid): the PS at the same place in the league's order as the salary is
//   in its pay order (Sean 2026-12-03; was the league's money above the minimum over its PS). Surplus:
//   the PS he gives less the PS his salary pays for (a $15M player giving a $5M player's PS: negative).
// - Aging (AGING): the average change in a skater's PS per 82 from one season to the next by age, FHM
//   history 1990-2026 (+1.3 at 18 to -0.9 at 36); goalies twice that (their PS run about twice as large).
// - Potential: FHM's potential stars as an overall (POTENTIAL_OVERALL: the median overall of players
//   whose ability is that many stars), at least his overall now.
//
// Value:
// - Before his prime (NHL prime 27-31):
//   (PS this season + its surplus)
//   + the surplus in each later season of his contract (each projected by aging, never past his potential)
//   + for each season after it to the end of his prime: the surplus if he signed now, paid for what he
//     gives now, and reached his potential.
// - In his prime or after: (PS this season + its surplus) + the surplus in each later season of his
//   contract (projected by aging).
// - Unsigned prospects: a basic entry-level deal (3 seasons at the league minimum x 1.3) from this season.
// - Picks: where the pick should land (team strength: worst picks first), the prospect the draft order
//   expects there (the draft pool's own ranking), valued as above with an entry-level deal.

export type TvRole = 'F' | 'D' | 'G'
export const PRIME_START_NHL = 27, PRIME_END_NHL = 31

// Medians by overall (40, 45, ... 100): skaters' PS per 82, goalies' per 82 games played.
const PS_BY_OVERALL: Record<TvRole, number[]> = {
  F: [1.1, 1.7, 2.9, 3.6, 4.3, 5.1, 6.1, 7.0, 8.2, 9.6, 11.0, 12.9, 14.6],
  D: [1.6, 2.0, 3.4, 3.9, 4.7, 5.4, 6.0, 7.1, 8.0, 9.4, 10.7, 12.0, 13.0],
  // Goalies on the same footing as skaters (Sean 2026-12-03): a replacement-level goalie gives about
  // what a replacement skater does (1.1 per 82 at 40 overall), the top unchanged (18.8 at 90);
  // FHM's medians stretched between the two.
  G: [1.1, 1.8, 4.5, 5.7, 7.3, 9.1, 11.9, 14.2, 17.0, 17.9, 18.8, 21.6, 23.9],
}
export function per82For(overall: number, role: TvRole): number {
  const t = PS_BY_OVERALL[role], x = (Math.max(40, Math.min(100, overall)) - 40) / 5, i = Math.min(t.length - 2, Math.floor(x))
  return t[i] + (t[i + 1] - t[i]) * (x - i)
}
// Goalies' games by their place on the team's depth chart (Sean 2026-12-03: a third goalie barely plays).
export const goalieGames = (depth = 1) => (depth <= 1 ? 55 : depth === 2 ? 27 : 5)
export const psFor = (overall: number, role: TvRole, depth = 1) => (role === 'G' ? (per82For(overall, 'G') / 82) * goalieGames(depth) : per82For(overall, role))

// Change in PS per 82 from age a to a + 1 (skaters).
const AGING: Record<number, number> = { 18: 1.3, 19: 0.7, 20: 0.6, 21: 0.4, 22: 0.3, 23: 0.1, 24: 0, 25: -0.05, 26: -0.1, 27: -0.1, 28: -0.3, 29: -0.3, 30: -0.5, 31: -0.5, 32: -0.5, 33: -0.55, 34: -0.7, 35: -0.7 }
// Goalies (Sean 2026-12-03: they were falling too fast): level through 30, then a gentle decline
// that steepens after 33 (PS per 82 games played).
const GOALIE_AGING: Record<number, number> = { 18: 1, 19: 1, 20: 0.8, 21: 0.6, 22: 0.5, 23: 0.3, 24: 0.2, 25: 0.1, 26: 0, 27: 0, 28: 0, 29: 0, 30: 0, 31: -0.3, 32: -0.4, 33: -0.5, 34: -0.8, 35: -1 }
export const agingStep = (age: number, role: TvRole) => role === 'G' ? (GOALIE_AGING[Math.max(18, Math.min(35, age))] ?? -1.2) : (AGING[Math.max(18, Math.min(35, age))] ?? -0.7)

// Potential stars as an overall, by role.
const POTENTIAL_OVERALL: Record<TvRole, Record<string, number>> = {
  F: { 0.5: 43, 1: 48, 1.5: 53, 2: 55, 2.5: 60, 3: 75, 3.5: 84, 4: 88, 4.5: 92, 5: 97 },
  D: { 0.5: 40, 1: 47, 1.5: 49, 2: 50, 2.5: 51, 3: 63, 3.5: 75, 4: 81, 4.5: 82, 5: 86 },
  G: { 0.5: 37, 1: 41, 1.5: 49, 2: 50, 2.5: 53, 3: 61, 3.5: 70, 4: 72, 4.5: 80, 5: 87 },
}
export const potentialOverall = (overall: number, stars: number | undefined, role: TvRole) => Math.max(overall, POTENTIAL_OVERALL[role][String(stars ?? 0)] ?? overall)

// Salaries offered and asked, rounded: to $25,000 from $500,000 up, to 3 figures below that, so early
// eras' pay ($2,000 a season in 1917-18) isn't lifted to $25,000 (Sean 2026-12-31). `up`: never down.
export function roundPay(x: number, up = false): number {
  const step = x >= 500000 ? 25000 : 10 ** Math.max(0, Math.floor(Math.log10(Math.max(1, x))) - 2)
  return Math.max(1, (up ? Math.ceil(x / step - 1e-9) : Math.round(x / step)) * step)
}
// The market: $ a point share and the league minimum.
export interface Market { min: number; perPs: number; elc: number; salaries?: number[]; pss?: number[] }
export function marketOf(players: { salary: number; ps: number }[]): Market {
  const signed = players.filter((p) => p.salary > 0)
  const min = Math.min(...signed.map((p) => p.salary))
  const money = signed.reduce((s, p) => s + p.salary - min, 0), ps = signed.reduce((s, p) => s + Math.max(0, p.ps), 0)
  // Priced by rank (Sean 2026-12-03): the PS a salary pays for is the PS at the same place in the
  // league's order as the salary is in its pay order (pay is lopsided: one price a PS can't fit both
  // the minimum and the stars).
  return { min, perPs: money / ps, elc: roundPay(min * 1.3), salaries: signed.map((p) => p.salary).sort((x, y) => x - y), pss: signed.map((p) => Math.max(0, p.ps)).sort((x, y) => x - y) }
}
// The going salary for a player who gives `ps` (psPaid backwards): the salary at the same place in
// the pay order as his PS is in the league's PS order.
export function salaryFor(ps: number, m: Market): number {
  if (!m.salaries?.length || !m.pss?.length) return m.min + Math.max(0, ps) * m.perPs
  const ys = m.pss, n = ys.length
  let lo = 0, hi = 0
  for (const y of ys) { if (y < ps) lo++; else if (y === ps) hi++ }
  const q = Math.min(1, (lo + hi / 2) / n), xs = m.salaries, i = q * (xs.length - 1), k = Math.floor(i)
  return xs[k] + (xs[Math.min(xs.length - 1, k + 1)] - xs[k]) * (i - k)
}
export function psPaid(salary: number, m: Market): number {
  if (!m.salaries?.length || !m.pss?.length) return Math.max(0, salary - m.min) / m.perPs
  // Where the salary sits in the pay order (ties: the middle), then the PS at that place.
  const xs = m.salaries, n = xs.length
  let lo = 0, hi = 0
  for (const x of xs) { if (x < salary) lo++; else if (x === salary) hi++ }
  const q = Math.min(1, (lo + hi / 2) / n), ys = m.pss, i = q * (ys.length - 1), k = Math.floor(i)
  return ys[k] + (ys[Math.min(ys.length - 1, k + 1)] - ys[k]) * (i - k)
}

// Fixes (Sean 2026-12-03, agreed):
// - Development: a player before his prime ramps from what he gives now to his expected ceiling by 27
//   (PRIME_START_NHL), a straight line; his expected ceiling: now + REACH (by potential stars) x (his
//   potential - now).
// - Discount: each season counts 10% less than the one before (DISCOUNT; this season 1).
// - RFA control: the seasons after his deal through the end of his prime (before his prime only),
//   signed now at 70% of what he gives now (RFA_PRICE).
// - Not in the NHL (prospects, picks): no PS this season (or until he arrives); his deal still counts.
// - Picks: the average of the prospects ranked around the spot (tools/trade-value-test.ts pickValue).
export const DISCOUNT = 0.9, RFA_PRICE = 0.7
// Finished players (Sean 2026-12-03): the PS he gives count as PS^1.2 (ELITE), this season and each
// later season of his deal, so a star's season is worth more than two half-as-good ones (scarcity)
// and a star on a fair deal still adds value each year he's signed; this season's surplus stays in plain PS.
export const ELITE = 1.2

const REACH: Record<string, number> = { 5: 0.8, 4.5: 0.8, 4: 0.7, 3.5: 0.6 }
const reach = (stars: number | undefined) => REACH[String(stars ?? 0)] ?? 0.5

export interface TvPlayer {
  name: string; role: TvRole; age: number; overall: number; potential?: number // stars
  depth?: number                       // goalies: his place on his team's depth chart (1: starter)
  knownPeak?: boolean                  // his potential is his real career peak (tools/real-potential.ts): he reaches it
  salary?: number; years?: number      // cap hit; seasons left on his deal, this one included (none: unsigned)
  inNhl?: boolean                      // on an NHL roster now (default true)
  arrives?: number                     // seasons until he joins (a pick: 1); his deal starts then
}
export interface TvLine { label: string; ps: number }
export interface TradeValue { value: number; lines: TvLine[]; stage: 'developing' | 'prime'; ps: number; salary: number; years: number; ceiling: number }

export const BASE_WEIGHT = 2
// Every player in or past his prime counts exactly 5 seasons (Sean 2026-12-04), whatever his contract:
// at most 5 seasons of his deal, and past its end as if he re-signs for what he's worth (his base
// PS, no surplus). Players before their prime count through it as before.
export const SEASONS_COUNTED = 5
// Unsigned prospects, and so draft picks, are worth 75% of what the formula gives (Sean 2026-12-04).
export const PROSPECT_FACTOR = 0.75
export function tradeValue(p: TvPlayer, m: Market): TradeValue {
  const unsigned = !p.salary || !p.years
  const salary = unsigned ? m.elc : p.salary!, years = Math.min(SEASONS_COUNTED, unsigned ? 3 : p.years!)
  const role = p.role, pre = p.age < PRIME_START_NHL, depth = p.depth ?? 1
  const now = psFor(p.overall, role, depth)
  const games = role === 'G' ? goalieGames(depth) / 82 : 1
  const pot = psFor(potentialOverall(p.overall, p.potential, role), role, depth)
  // The chance of reaching his potential falls with age (Sean 2026-12-03): full at 18, none by 27.
  // A player whose real peak we know reaches it (Sean 2026-12-03).
  const chance = p.knownPeak ? 1 : reach(p.potential) * Math.max(0, Math.min(1, (PRIME_START_NHL - p.age) / (PRIME_START_NHL - 18)))
  const ceiling = now + chance * Math.max(0, pot - now)
  const paid = psPaid(salary, m), arrives = p.arrives ?? 0
  // What he gives in season k (0: this one).
  const gives = (k: number) => {
    if (k < arrives || (k === 0 && p.inNhl === false)) return 0
    const age = p.age + k
    if (pre && age <= PRIME_START_NHL) return now + (ceiling - now) * Math.min(1, k / Math.max(1, PRIME_START_NHL - p.age))
    let v = pre ? ceiling : now
    for (let a = pre ? PRIME_START_NHL : p.age; a < age; a++) v += agingStep(a, role) * games
    return Math.max(0, v)
  }
  const w = (k: number) => DISCOUNT ** k
  const lines: TvLine[] = []
  const first = arrives
  // The base PS counts double (Sean 2026-12-03), so salary surplus is a smaller part of a player's value.
  const worthAt = (x: number, _k: number) => BASE_WEIGHT * Math.max(0, x) ** ELITE
  const worth = (x: number) => worthAt(x, 0)
  if (first === 0) lines.push({ label: `This season: ${gives(0).toFixed(1)} PS, paid for ${paid.toFixed(1)}`, ps: worth(gives(0)) + (gives(0) - paid) })
  else lines.push({ label: `Arrives in ${arrives} season${arrives > 1 ? 's' : ''}`, ps: 0 })
  let contract = 0
  const horizon = pre ? years : SEASONS_COUNTED
  for (let k = first + (first === 0 ? 1 : 0); k < first + horizon; k++) contract += w(k) * (worthAt(gives(k), k) - (k < first + years ? paid : gives(k)))
  if (first > 0) contract += w(first) * worthAt(gives(first), first)   // his first season counts like "this season" (PS + surplus)
  const more = first === 0 ? horizon - 1 : horizon
  if (more > 0) lines.push({ label: `${more} ${first === 0 ? 'more ' : ''}season${more > 1 ? 's' : ''}${horizon > years ? ` (${horizon - years} past his deal, re-signed at his worth)` : ' of his deal'}: surplus${first > 0 ? ' (and his first season\'s PS)' : ''}`, ps: contract })
  if (pre) {
    const start = first + years, end = PRIME_END_NHL - p.age
    let ext = 0
    for (let k = start; k < end; k++) ext += w(k) * (BASE_WEIGHT * gives(k) - RFA_PRICE * now)
    if (end > start) lines.push({ label: `${end - start} season${end - start > 1 ? 's' : ''} after it to the end of his prime, signed now at ${Math.round(RFA_PRICE * 100)}% of today's value (ceiling ${ceiling.toFixed(1)} PS)`, ps: ext })
  }
  const value = lines.reduce((s, l) => s + l.ps, 0)
  return { value, lines, stage: pre ? 'developing' : 'prime', ps: now, salary, years, ceiling }
}

// A pick's risk (Sean 2026-12-03): no pick is a sure hit. Its value is the prospects' value around
// its spot times: picks 1-3 x1, 4-10 x0.9, the rest of round 1 x0.85, rounds 2 and 3 x0.75, and
// 0.10 less for each round after that.
export function pickRisk(overall: number, teams: number): number {
  const round = Math.ceil(overall / teams)
  if (round === 1) return overall <= 3 ? 1 : overall <= 10 ? 0.9 : 0.85
  return Math.max(0.05, 0.75 - 0.1 * Math.max(0, round - 3))
}

// Pick values (Sean 2026-12-03): a perfect draft, so pick k gets the k-th most valuable prospect;
// those values smoothed into a falling log curve, value = a - b x ln(k) (least squares over the
// pool; never below the pool's least valuable), so every pick is worth less than the one before.
// Then pickRisk.
export function pickCurve(prospectValues: number[]): (overall: number) => number {
  const v = prospectValues.slice().sort((a, b) => b - a)
  const xs = v.map((_, i) => Math.log(i + 1)), n = v.length
  const mx = xs.reduce((s, x) => s + x, 0) / n, my = v.reduce((s, y) => s + y, 0) / n
  let sxy = 0, sxx = 0
  for (let i = 0; i < n; i++) { sxy += (xs[i] - mx) * (v[i] - my); sxx += (xs[i] - mx) ** 2 }
  const b = sxx ? -sxy / sxx : 0, a = my + b * mx, floor = Math.max(0, v[n - 1] ?? 0)
  return (overall: number) => Math.max(floor, a - b * Math.log(Math.max(1, overall)))
}

// Team windows (Sean 2026-12-03, second version): the team's roster rank in quarters of the league
// (1-8, 9-16, 17-24, 25-32 with 32 teams) and its prospect pool (top half: strong). Each window's
// multipliers on trade value (windowMultiplier); behaviours are notes for the computer's trading
// (not built yet).
export type Window = 'Contender, now and tomorrow' | 'All in on now' | 'Surging playoff hopeful' | 'Contention window closing' | 'Fringe playoff team' | 'Considering a rebuild' | 'Rebuilding'
export interface WindowRules {
  roster: number; picks: number
  termBonus?: number        // roster players with more than a season of control: this much more
  keepYoung?: boolean       // reluctant to trade its own young players (under 27) on its NHL roster
  keepProspects?: boolean   // avoids trading its prospects and picks
  wantsStars?: boolean      // really wants top talent
  note: string
}
// Reluctance: what the team gives up of what it wants to keep counts this much more; a star it really
// wants (STAR_OVERALL or better) this much more.
export const RELUCTANT = 1.2, STAR_BONUS = 0.1, STAR_OVERALL = 85
export const WINDOWS: Record<Window, WindowRules> = {
  'Contender, now and tomorrow': { roster: 1.1, termBonus: 0.1, picks: 0.9, keepYoung: true, note: 'Wants to improve positions where it has no long-term star' },
  'All in on now': { roster: 1.3, picks: 0.8, wantsStars: true, note: 'Wants to improve positions by any means necessary' },
  'Surging playoff hopeful': { roster: 1.1, termBonus: 0.1, picks: 0.9, keepYoung: true, note: 'Wants to improve positions where it has no long-term star; more likely to go after roster players if 10th or higher in the league standings at the season\'s halfway point' },
  'Contention window closing': { roster: 1.1, termBonus: 0.1, picks: 0.9, keepYoung: true, note: 'Wants to improve, but will sell off players without term if ... (to be set)' },
  'Fringe playoff team': { roster: 1, picks: 1, keepProspects: true, note: 'If not in the top 10 at the trade deadline: generally holds steady, may trade away roster players without term' },
  'Considering a rebuild': { roster: 0.9, picks: 1.1, note: 'If not in the top 10 at the trade deadline: trades away roster players at or past their prime' },
  'Rebuilding': { roster: 0.8, picks: 1.2, note: 'Always willing to trade roster players at or past their prime for prospects' },
}
export function windowOf(rosterRank: number, poolRank: number, teams: number): Window {
  const q = Math.min(4, Math.ceil((rosterRank / teams) * 4)), strong = poolRank <= teams / 2
  return q === 1 ? (strong ? 'Contender, now and tomorrow' : 'All in on now')
    : q === 2 ? (strong ? 'Surging playoff hopeful' : 'Contention window closing')
    : q === 3 ? (strong ? 'Fringe playoff team' : 'Considering a rebuild')
    : 'Rebuilding'
}
// The multiplier a team in `w` puts on a player or pick it gets (outgoing: false) or gives.
export interface WindowItem { kind: 'roster' | 'prospect' | 'pick'; years?: number; age?: number; overall?: number }
export function windowMultiplier(w: Window, it: WindowItem, outgoing: boolean): number {
  const r = WINDOWS[w]
  if (it.kind === 'roster') {
    let m = r.roster + (r.termBonus && (it.years ?? 0) > 1 ? r.termBonus : 0)
    if (r.wantsStars && !outgoing && (it.overall ?? 0) >= STAR_OVERALL) m += STAR_BONUS
    if (r.keepYoung && outgoing && (it.age ?? 99) < PRIME_START_NHL) m *= RELUCTANT
    return m
  }
  return r.picks * (r.keepProspects && outgoing ? RELUCTANT : 1)
}

// A pick's distance (Sean 2026-12-03): 10% less for each year its draft is away from this season
// (the 2027 draft in 2026-27: x0.9), on top of the discount inside the prospect's own value.
export const pickYearFactor = (draftYear: number, seasonStart: number) => DISCOUNT ** Math.max(0, draftYear - seasonStart)
