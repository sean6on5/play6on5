// The NHL draft's order and lottery (Sean 2026-12-04: each era's real rules). By the draft's year:
//   up to 1994  no lottery: reverse order of the regular-season standings, every team.
//   1995–2012   one draw among the teams that missed the playoffs; the winner moves up at most 4.
//   2013–2014   one draw; the winner goes to first.
//   2015        one draw, flatter odds.
//   2016–2020   three draws (picks 1, 2 and 3).
//   2021–       two draws; a winner moves up at most 10 (the twice-in-five-years limit isn't kept).
// From 1995: the teams that missed the playoffs first (lottery order), then the playoff teams by
// how far they went (out earliest first; within a round, fewer points first), the champion last.
// Odds: the real tables, for as many non-playoff teams as there are (cut or stretched to fit,
// then scaled to 100%).
import type { StandingRow } from './season'
import type { Playoffs } from './playoffs'

const ODDS_1995 = [25, 18.8, 14.2, 10.7, 8.1, 6.2, 4.7, 3.6, 2.7, 2.1, 1.5, 1.1, 0.8, 0.5]
const ODDS_2015 = [20, 13.5, 11.5, 9.5, 8.5, 7.5, 6.5, 6.0, 5.0, 3.5, 3.0, 2.5, 2.0, 1.0]
const ODDS_2018 = [18.5, 13.5, 11.5, 9.5, 8.5, 7.5, 6.5, 6.0, 5.0, 3.5, 3.0, 2.5, 2.0, 1.5, 1.0]
const ODDS_2021 = [18.5, 13.5, 11.5, 9.5, 8.5, 7.5, 6.5, 6.0, 5.0, 3.5, 3.0, 2.5, 2.0, 1.5, 0.5, 0.5]

export interface LotteryRules { draws: number; maxJump: number; odds: number[]; label: string }

export function lotteryRules(draftYear: number): LotteryRules | null {
  if (draftYear <= 1994) return null
  if (draftYear <= 2012) return { draws: 1, maxJump: 4, odds: ODDS_1995, label: 'One draw; the winner moves up at most 4 spots (1995–2012 rules).' }
  if (draftYear <= 2014) return { draws: 1, maxJump: 99, odds: ODDS_1995, label: 'One draw; the winner picks first (2013–2014 rules).' }
  if (draftYear === 2015) return { draws: 1, maxJump: 99, odds: ODDS_2015, label: 'One draw; the winner picks first (2015 rules).' }
  if (draftYear <= 2020) return { draws: 3, maxJump: 99, odds: draftYear >= 2018 ? ODDS_2018 : ODDS_2015, label: 'Three draws, for the first three picks (2016–2020 rules).' }
  return { draws: 2, maxJump: 10, odds: ODDS_2021, label: 'Two draws, for the first two picks; a winner moves up at most 10 spots (2021 rules).' }
}

// Odds for n teams, in percent, worst team first.
export function oddsFor(rules: LotteryRules, n: number): number[] {
  const t = rules.odds, raw = Array.from({ length: n }, (_, i) => t[Math.min(i, t.length - 1)])
  const sum = raw.reduce((a, b) => a + b, 0)
  return raw.map((x) => (100 * x) / sum)
}

export interface LotteryDraw { pick: number; team: string; from: number }   // from: its place before the draw (1-based)
export interface DraftOrder { order: string[]; lottery?: { teams: string[]; odds: number[]; draws: LotteryDraw[]; label: string } }

// Each team's place in the first round, by the team whose pick it is (who owns it is apart).
export function draftOrder(draftYear: number, rows: StandingRow[], playoffs: Playoffs | undefined, rnd: () => number = Math.random): DraftOrder {
  const pct = (r: StandingRow) => (r.gp ? r.pts / (2 * r.gp) : 0)
  const worstFirst = rows.slice().sort((a, b) => pct(a) - pct(b) || a.pts - b.pts || a.key.localeCompare(b.key))
  const rules = lotteryRules(draftYear)
  if (!rules || !playoffs?.rounds?.length) return { order: worstFirst.map((r) => r.key) }
  const inPlayoffs = new Set(playoffs.rounds[0].flatMap((s) => s.teams))
  const out = worstFirst.filter((r) => !inPlayoffs.has(r.key)).map((r) => r.key)
  // The playoff teams: out earliest first, fewer points first; the champion last.
  const lastRound = new Map<string, number>()
  playoffs.rounds.forEach((rd, i) => rd.forEach((s) => s.teams.forEach((k) => lastRound.set(k, i))))
  const pts = new Map(rows.map((r) => [r.key, pct(r)]))
  const po = [...inPlayoffs].sort((a, b) => (a === playoffs.champion ? 1 : 0) - (b === playoffs.champion ? 1 : 0) || lastRound.get(a)! - lastRound.get(b)! || pts.get(a)! - pts.get(b)!)
  // The draws.
  const odds = oddsFor(rules, out.length), order = out.slice(), draws: LotteryDraw[] = []
  const left = out.map((k, i) => ({ k, w: odds[i] }))
  for (let d = 0; d < Math.min(rules.draws, out.length); d++) {
    const total = left.reduce((s, x) => s + x.w, 0)
    let x = rnd() * total, won = left[left.length - 1]
    for (const y of left) { x -= y.w; if (x < 0) { won = y; break } }
    left.splice(left.indexOf(won), 1)
    const from = order.indexOf(won.k), to = Math.max(d, from - rules.maxJump)
    order.splice(from, 1); order.splice(to, 0, won.k)
    draws.push({ pick: to + 1, team: won.k, from: out.indexOf(won.k) + 1 })
  }
  return { order: [...order, ...po], lottery: { teams: out, odds, draws, label: rules.label } }
}
