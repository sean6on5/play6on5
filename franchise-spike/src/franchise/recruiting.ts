// NCAA recruiting (Sean 2026-12-02): five weeks in the off-season, after the departures.
//
// Each recruit (next season's freshmen, franchise/fictional.ts, and the players who transferred out)
// has a motivation, and a motivation cares about three of eleven things about a school, each a grade
// F (0) to S (6): its seven school grades, its conference's prestige, its championship potential
// (where it finished in last season's KRACH, by sevenths), the distance from his home (US-born only)
// and his playing time there (where he'd fit on its depth chart). A school starts with his interest at
// twice the sum of its grades in his three (0 to 36), and every hour it spends on him in a week adds one.
// He commits once a school's interest reaches his overall (to the highest if several do the same
// week); in week 5, anyone left goes to the school with the highest interest. Schools recruit until
// they have replaced who they lost, each role (forward, defence, goalie) for each role lost.
// The user sees each recruit's motivation and the interest he has in their school, never the grades.

import type { RecruitingStrategy } from './grades'
export type Factor = 'nhlPotential' | 'tradition' | 'facilities' | 'campusLifestyle' | 'arenaAtmosphere' | 'nilOpportunities' | 'academics'
  | 'conference' | 'championship' | 'distance' | 'playingTime'
export type Motivation = 'nhl' | 'opportunity' | 'dreamed' | 'experience' | 'daily' | 'rinkRat' | 'history' | 'open' | 'biggerRole' | 'goPro' | 'win'
export const MOTIVATIONS: Record<Motivation, { label: string; cares: Factor[] }> = {
  nhl: { label: 'Focused on making the NHL', cares: ['nhlPotential', 'facilities', 'playingTime'] },
  opportunity: { label: 'Sees college as an opportunity', cares: ['nhlPotential', 'academics', 'nilOpportunities'] },
  dreamed: { label: 'Dreamed of playing college hockey', cares: ['tradition', 'distance', 'conference'] },
  experience: { label: 'Wants a college experience', cares: ['arenaAtmosphere', 'academics', 'campusLifestyle'] },
  daily: { label: 'Prioritizing day-to-day life', cares: ['campusLifestyle', 'facilities', 'academics'] },
  rinkRat: { label: 'Is a rink rat', cares: ['facilities', 'playingTime', 'arenaAtmosphere'] },
  history: { label: 'Values history and prestige', cares: ['tradition', 'academics', 'conference'] },
  open: { label: 'Open to all options', cares: [] },
  biggerRole: { label: 'Wants a bigger role', cares: ['playingTime', 'facilities', 'conference'] },
  goPro: { label: 'Thinks a change can help them go pro', cares: ['nhlPotential', 'facilities', 'nilOpportunities'] },
  win: { label: 'Looking to win', cares: ['tradition', 'championship', 'arenaAtmosphere'] },
}

export type Role = 'F' | 'D' | 'G'
export interface RecruitPlayer { name: string; role: Role; attributes: number[]; pref?: string; jersey?: number; bio?: Record<string, unknown> & { age?: number; nationality?: string; birthState?: string; position?: string; draft?: { round: number } | null } }
export interface Recruit {
  id: number
  player: RecruitPlayer
  ovr: number                // his overall: the interest a school needs to sign him
  motivation: Motivation
  from?: string              // a transfer: the school he left (it can't recruit him)
  reason?: string            // why he left
  committed?: string         // the school he signed with
  week?: number
  // What the user sees (Sean 2026-12-02): his overall give or take 1 to 10, and stars out of 5 from it.
  seen?: number
  stars?: number
  sat?: number               // a freshman's SAT (reading + math); transfers have none (already admitted)
}
// Who a school may recruit (Sean 2026-12-02): freshmen at or above its SAT minimum (its 25th
// percentile less 200); at a service academy, US players only (transfers too).
export interface Admissions { satMin?: number; usOnly?: boolean }
export const SAT_BELOW_25TH = 200
export function admits(a: Admissions | undefined, x: Recruit): boolean {
  if (!a) return true
  if (a.usOnly && x.player.bio?.nationality !== 'United States') return false
  if (!x.from && a.satMin !== undefined && x.sat !== undefined && x.sat < a.satMin) return false
  return true
}
// A freshman's SAT: a bell curve around 1150 (most 950 to 1350), 400 to 1600, in tens.
export function randomSat(rnd: () => number): number {
  const z = Math.sqrt(-2 * Math.log(Math.max(1e-9, rnd()))) * Math.cos(2 * Math.PI * rnd())
  return Math.max(400, Math.min(1600, Math.round((1150 + 150 * z) / 10) * 10))
}
export interface Recruiting {
  week: number               // 1 to 5; 6 when it's over
  recruits: Recruit[]
  start: Record<number, Record<string, number>>    // starting interest, by recruit and school
  hours: Record<number, Record<string, number>>    // hours spent so far, by recruit and school
  needs: Record<string, Record<Role, number>>      // places left to fill, by school
  wanted: Record<string, string[]>                 // the positions each school lost (to fill first)
  budget: Record<string, number>                   // hours a week, by school
  plan: Record<number, number>                     // the user's hours this week, by recruit
  admissions?: Record<string, Admissions>          // by school
  strategy?: Record<string, RecruitingStrategy>    // how the computer recruits, by school (Balanced if unset)
}
export const canRecruit = (r: Recruiting, x: Recruit, team: string) => x.from !== team && admits(r.admissions?.[team], x)
export const MAX_HOURS_PER_RECRUIT = 30   // Sean 2026-12-03 (was 36)
export const WEEKS = 5

// Scouting: each recruit's overall as scouts see it (off by 1 to 10 either way), and stars by where
// that puts him among all the recruits: the top 10% 5 stars, the next 20% 4, the next 20% 3, the
// next 20% 2, the bottom 30% 1.
export function scout(recruits: Recruit[], rnd: () => number = Math.random) {
  for (const x of recruits) if (x.seen === undefined) x.seen = x.ovr + (rnd() < 0.5 ? -1 : 1) * (1 + Math.floor(rnd() * 10))
  const order = recruits.slice().sort((a, b) => b.seen! - a.seen!), n = order.length
  order.forEach((x, i) => { const q = i / n; x.stars = q < 0.1 ? 5 : q < 0.3 ? 4 : q < 0.5 ? 3 : q < 0.7 ? 2 : 1 })
}
export const interestOf = (r: Recruiting, id: number, team: string) => (r.start[id]?.[team] ?? 0) + (r.hours[id]?.[team] ?? 0)

// ------------------------------------------------------------------ motivations
// Freshmen (Sean 2026-12-02): by draft round, then US-born, then the rest at random.
export function freshmanMotivation(p: RecruitPlayer, rnd: () => number): Motivation {
  const round = p.bio?.draft?.round, age = p.bio?.age ?? 18, u = rnd()
  // 17-year-olds come to college early for their draft stock (Sean 2026-12-02).
  if (age <= 17) return 'nhl'
  if (round) {
    const [nhl, opp] = round === 1 ? [0.65, 0.25] : round <= 3 ? [0.5, 0.2] : [0.4, 0.15]
    if (u < nhl) return 'nhl'
    if (u < nhl + opp) return 'opportunity'
  } else {
    if (age <= 19 && u < 0.1) return 'nhl'
    if (u >= (age <= 19 ? 0.1 : 0) && u < (age <= 19 ? 0.2 : 0.1)) return 'opportunity'
  }
  if (p.bio?.nationality === 'United States' && rnd() < 0.2) return 'dreamed'
  const v = rnd()
  return v < 0.15 ? 'experience' : v < 0.3 ? 'daily' : v < 0.45 ? 'rinkRat' : v < 0.6 ? 'history' : 'open'
}
// Transfers: why they left.
export const transferMotivation = (why: string): Motivation => (why === 'playing time' ? 'biggerRole' : why === 'pro opportunities' ? 'goPro' : 'win')

// ------------------------------------------------------------------ the grades
// Each US state's neighbours (for distance from home).
const BORDERS: Record<string, string> = {
  AL: 'FL GA MS TN', AK: '', AZ: 'CA CO NV NM UT', AR: 'LA MS MO OK TN TX', CA: 'AZ NV OR', CO: 'AZ KS NE NM OK UT WY', CT: 'MA NY RI',
  DE: 'MD NJ PA', DC: 'MD VA', FL: 'AL GA', GA: 'AL FL NC SC TN', HI: '', ID: 'MT NV OR UT WA WY', IL: 'IN IA KY MO WI', IN: 'IL KY MI OH',
  IA: 'IL MN MO NE SD WI', KS: 'CO MO NE OK', KY: 'IL IN MO OH TN VA WV', LA: 'AR MS TX', ME: 'NH', MD: 'DE PA VA WV DC', MA: 'CT NH NY RI VT',
  MI: 'IN OH WI', MN: 'IA ND SD WI', MS: 'AL AR LA TN', MO: 'AR IL IA KS KY NE OK TN', MT: 'ID ND SD WY', NE: 'CO IA KS MO SD WY',
  NV: 'AZ CA ID OR UT', NH: 'ME MA VT', NJ: 'DE NY PA', NM: 'AZ CO OK TX UT', NY: 'CT MA NJ PA VT', NC: 'GA SC TN VA', ND: 'MN MT SD',
  OH: 'IN KY MI PA WV', OK: 'AR CO KS MO NM TX', OR: 'CA ID NV WA', PA: 'DE MD NJ NY OH WV', RI: 'CT MA', SC: 'GA NC', SD: 'IA MN MT NE ND WY',
  TN: 'AL AR GA KY MS MO NC VA', TX: 'AR LA NM OK', UT: 'AZ CO ID NV NM WY', VT: 'MA NH NY', VA: 'KY MD NC TN WV DC', WA: 'ID OR',
  WV: 'KY MD OH PA VA', WI: 'IL IA MI MN', WY: 'CO ID MT NE SD UT',
}
export interface SchoolFacts {
  key: string
  conference: string
  state?: string
  grades: Partial<Record<'nhlPotential' | 'tradition' | 'facilities' | 'campusLifestyle' | 'arenaAtmosphere' | 'nilOpportunities' | 'academics', number>>   // 0 to 6
  conferencePrestige: number   // 0 to 6
  championship: number         // 0 to 6
  depth: Record<Role, number[]> // overalls of who he'd play with (staying players and commits), best first
}
// Distance from home: S his home state, A a bordering one, B a conference with two or more schools
// from his home state, C one with one, else D; none for a player born outside the US.
export function distanceGrade(p: RecruitPlayer, s: SchoolFacts, schools: SchoolFacts[]): number | null {
  if (p.bio?.nationality !== 'United States') return null
  const home = p.bio?.birthState
  if (!home || !s.state) return 2
  if (s.state === home) return 6
  if ((BORDERS[home] ?? '').split(' ').includes(s.state)) return 5
  const same = schools.filter((x) => x.conference === s.conference && x.state === home).length
  return same >= 2 ? 4 : same === 1 ? 3 : 2
}
// Playing time: S a starter (top 3 forwards, top 2 defence, the starting goalie), B the 2nd line,
// C the 3rd line or the first backup goalie, D the 10th forward, 7th defenceman or 3rd goalie, else F.
export function playingTimeGrade(role: Role, ovr: number, s: SchoolFacts): number {
  const k = s.depth[role].filter((o) => o > ovr).length
  if (role === 'F') return k < 3 ? 6 : k < 6 ? 4 : k < 9 ? 3 : k === 9 ? 2 : 0
  if (role === 'D') return k < 2 ? 6 : k < 4 ? 4 : k < 6 ? 3 : k === 6 ? 2 : 0
  return k === 0 ? 6 : k === 1 ? 3 : k === 2 ? 2 : 0
}
export function factorGrade(f: Factor, rec: Recruit, s: SchoolFacts, schools: SchoolFacts[]): number {
  switch (f) {
    case 'conference': return s.conferencePrestige
    case 'championship': return s.championship
    case 'distance': return distanceGrade(rec.player, s, schools) ?? 0
    case 'playingTime': return playingTimeGrade(rec.player.role, rec.ovr, s)
    default: return s.grades[f] ?? 3
  }
}
// Starting interest: twice the grade points (Sean 2026-12-02), so 0 to 36.
export const START_FACTOR = 2
export const startingInterest = (rec: Recruit, s: SchoolFacts, schools: SchoolFacts[]) => START_FACTOR * MOTIVATIONS[rec.motivation].cares.reduce((n, f) => n + factorGrade(f, rec, s, schools), 0)

// ------------------------------------------------------------------ the weeks
const posOf = (p: RecruitPlayer) => (p.role === 'G' ? 'G' : (p.bio?.position as string | undefined) ?? p.pref ?? p.role)
// A school's hours for the week, as the computer spends them (the user's default too): on recruits it
// still has places for, the positions it lost first, the best it can still win.
// - Worth, by its recruiting strategy (Sean 2026-12-03): Balanced, his overall; Big Game Hunter, his
//   potential (the overall plus 4 a year under 23, at most 24: younger players count for more);
//   Experience Focused, his overall plus 2 a year over 18 (at most 10: older players count for more).
// - Outbidding (Sean 2026-12-03): it aims past the best other school's interest, not just at his
//   overall, so a school with more hours can win a race instead of tying.
export const strategyWorth = (x: Recruit, strategy: RecruitingStrategy | undefined) => {
  const age = (x.player.bio?.age as number | undefined) ?? 18
  return strategy === 'Big Game Hunter' ? x.ovr + Math.min(24, Math.max(0, (23 - age) * 4))
    : strategy === 'Experience Focused' ? x.ovr + Math.min(10, Math.max(0, (age - 18) * 2))
    : x.ovr
}
export function autoPlan(r: Recruiting, team: string): Record<number, number> {
  const need = r.needs[team], budget = r.budget[team] ?? 0, plan: Record<number, number> = {}
  if (!need || need.F + need.D + need.G <= 0) return plan
  const wanted = r.wanted[team] ?? []
  const open = r.recruits.filter((x) => !x.committed && canRecruit(r, x, team) && need[x.player.role] > 0)
  const scored = open.map((x) => {
    const mine = interestOf(r, x.id, team)
    let best = 0
    for (const t of Object.keys(r.budget)) if (t !== team && canRecruit(r, x, t) && (r.needs[t]?.[x.player.role] ?? 0) > 0) best = Math.max(best, interestOf(r, x.id, t))
    // The hours to reach his overall and get past the best other school.
    const left = Math.max(1, Math.max(x.ovr, best + 1) - mine)
    // Worth: by its strategy, the position it lost, the lead it has; cost: the hours still to go.
    const worth = strategyWorth(x, r.strategy?.[team]) + (wanted.includes(posOf(x.player)) ? 8 : 0) + Math.max(-20, Math.min(10, mine - best))
    return { x, left, score: worth - left * 0.6 }
  }).sort((a, b) => b.score - a.score)
  // As many targets as places to fill (and a few more), each role no more than it needs twice over.
  const per: Record<Role, number> = { F: 0, D: 0, G: 0 }
  let spend = budget
  for (const { x, left } of scored) {
    if (spend <= 0) break
    if (per[x.player.role] >= need[x.player.role] * 2) continue
    const h = Math.min(MAX_HOURS_PER_RECRUIT, left, spend)
    plan[x.id] = h; spend -= h; per[x.player.role]++
  }
  return plan
}

// Ends the week: every school's hours (the user's `plan` for `user`), then the commits.
export function endWeek(r: Recruiting, user: string | null) {
  const teams = Object.keys(r.budget)
  // Every school plans from where things stood at the start of the week, then they all count.
  const plans = teams.map((t) => [t, t === user ? clampPlan(r, t, r.plan) : autoPlan(r, t)] as const)
  for (const [t, plan] of plans) for (const [id, h] of Object.entries(plan)) { if (h > 0) { (r.hours[+id] ??= {})[t] = (r.hours[+id][t] ?? 0) + h } }
  // Ties (Sean 2026-12-03): the most interest, then the most starting interest, then a draw.
  const order = (x: Recruit) => (a: { t: string; i: number }, b: { t: string; i: number }) =>
    b.i - a.i || (r.start[x.id]?.[b.t] ?? 0) - (r.start[x.id]?.[a.t] ?? 0) || Math.random() - 0.5
  const last = r.week >= WEEKS
  // The best recruits choose first.
  for (const x of r.recruits.filter((y) => !y.committed).sort((a, b) => b.ovr - a.ovr)) {
    const offers = teams.filter((t) => canRecruit(r, x, t) && (r.needs[t]?.[x.player.role] ?? 0) > 0).map((t) => ({ t, i: interestOf(r, x.id, t) }))
      .filter((o) => last || o.i >= x.ovr).sort(order(x))
    if (!offers.length) continue
    const to = offers[0].t
    x.committed = to; x.week = r.week
    r.needs[to][x.player.role]--
  }
  // Week 5's last pass (Sean: the position he plays if possible, then F or D): skaters left over
  // go to schools still short of forwards or defencemen, either one.
  if (last) {
    for (const x of r.recruits.filter((y) => !y.committed && y.player.role !== 'G').sort((a, b) => b.ovr - a.ovr)) {
      const offers = teams.filter((t) => canRecruit(r, x, t) && ((r.needs[t]?.F ?? 0) > 0 || (r.needs[t]?.D ?? 0) > 0))
        .map((t) => ({ t, i: interestOf(r, x.id, t) })).sort(order(x))
      if (!offers.length) continue
      const to = offers[0].t, n = r.needs[to]
      x.committed = to; x.week = r.week
      if (n[x.player.role] > 0) n[x.player.role]--; else n[x.player.role === 'F' ? 'D' : 'F']--
    }
  }
  // The user's hours carry over to next week (Sean 2026-12-02), less those on recruits who have
  // signed or can no longer be recruited: those hours are free again.
  const keep: Record<number, number> = {}
  if (user) for (const [id, h] of Object.entries(r.plan)) {
    const x = r.recruits.find((y) => y.id === +id)
    if (x && !x.committed && canRecruit(r, x, user) && (r.needs[user]?.[x.player.role] ?? 0) > 0) keep[+id] = h
  }
  r.plan = keep
  r.week++
}
// The user's hours, kept to the rules: at most MAX_HOURS_PER_RECRUIT (30) a recruit, the week's budget in all, only on
// recruits not yet signed.
export function clampPlan(r: Recruiting, team: string, plan: Record<number, number>): Record<number, number> {
  const out: Record<number, number> = {}
  let left = r.budget[team] ?? 0
  for (const [id, h] of Object.entries(plan)) {
    const x = r.recruits.find((y) => y.id === +id)
    if (!x || x.committed || !canRecruit(r, x, team)) continue
    const n = Math.max(0, Math.min(MAX_HOURS_PER_RECRUIT, Math.floor(h), left))
    if (n) { out[+id] = n; left -= n }
  }
  return out
}
