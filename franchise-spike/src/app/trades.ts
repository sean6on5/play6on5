// NHL trades (Sean 2026-12-03): what's tradable, what it's worth to each team, whether a deal fits
// under the cap or budget, whether the other team takes it, and making it.
// - Values: src/franchise/trade-value.ts (point shares), each team through its window (its roster rank
//   in quarters and its young talent: every player under 25 it has).
// - Limits: src/franchise/cap.ts. The cap (2005-06 on) or the team's budget, on its game roster
//   (12 F, 6 D, 2 G) plus salary it kept; a team over its limit may only make trades that lower it.
// - Retained salary: up to 50% of a player's cap hit stays on the trading team's cap for the rest of
//   his deal; the team getting him pays the rest (so he's worth more to it).
// - When: until the trade deadline (the 40th day before the regular season's last day, as the CBA has it) and
//   after the playoffs. Not in the NCAA.
import type { GameConfig } from '../../../NOSE4Web Source/src/core/games'
import type { Team } from '../../../NOSE4Web Source/src/core/team'
import { overallRating } from '../../../NOSE4Web Source/src/core/rating'
import { emptyLineSlots } from '../../../NOSE4Web Source/src/core/lines'
import { buildPositionLines } from '../franchise/position-lines'
import type { Franchise, RolledRoster } from './franchise'
import { ufaAtEnd, type PoolPlayer } from './bio'
import {
  marketOf, pickCurve, pickRisk, pickYearFactor, psFor, PROSPECT_FACTOR, salaryFor, tradeValue, windowOf, windowMultiplier, DISCOUNT,
  type Market, type TvPlayer, type TvRole, type Window,
} from '../franchise/trade-value'
import { startPlayoffs } from '../franchise/playoffs'
import { behindCurtain } from '../franchise/iron-curtain'
import { capFor, countedPayroll, payrollGrowth, spendingLimit, tradeFits } from '../franchise/cap'

export type Asset =
  | { kind: 'player'; team: string; name: string; retain?: number }   // retain: 0, 0.25 or 0.5
  | { kind: 'prospect'; team: string; name: string }
  | { kind: 'pick'; team: string; year: number; round: number }      // team: whose pick it was
export const assetId = (a: Asset) => (a.kind === 'pick' ? `pick:${a.year}-${a.round}-${a.team}` : `${a.kind}:${a.team}:${a.name}`)

type P = { name: string; jersey?: number; attributes: number[]; pref?: string; bio?: any }
export const roleOf = (p: P): TvRole => (p.bio?.position === 'G' || p.pref === 'G' ? 'G' : /D/.test(p.bio?.position ?? p.pref ?? '') ? 'D' : 'F')
const seasonStart = (f: Franchise) => Number(f.structure.season.slice(0, 4))
export const yearsLeft = (f: Franchise, p: P) => (p.bio?.contract?.years ?? []).filter((y: any) => y.season >= f.structure.season && y.major > 0).length
// Whether a prospect's contract is an NHL one (Sean 2026-12-13): FHM gives junior, college and European
// players their club's contract (its team is the club's: 'BRA', 'SAG', 'KEC'). An NHL deal: an
// entry-level one, or one with the organization holding him, or with another NHL team (a prospect
// traded since) that isn't the club he plays for.
export function nhlContract(f: Franchise, p: P, org: string): boolean {
  const c = p.bio?.contract
  if (!c?.years?.some((y: any) => y.major > 0)) return false
  return !!c.elc || c.team === org || (!!c.team && c.team !== p.bio?.team && f.byKey.has(c.team))
}

// ------------------------------------------------------------------ when
// Dates as YYYY-MM-DD (older seasons' schedules can have 2006-10-4).
const isoDay = (x: unknown) => { const [y, m, d] = String(x).slice(0, 10).split(/[-/]/).map(Number); return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}` }
export function tradeDeadline(f: Franchise): string {
  const last = f.schedule.games.filter((g) => g.type !== 'playoff').map((g) => isoDay(g.date)).sort().at(-1) ?? isoDay(f.today)
  const d = new Date(`${last}T12:00:00Z`)
  if (isNaN(d.getTime())) return '9999-12-31'
  // The CBA's rule (Sean 2026-12-03): the 40th day before the regular season's last day.
  d.setUTCDate(d.getUTCDate() - 40)
  return d.toISOString().slice(0, 10)
}
export function tradingOpen(f: Franchise): { open: boolean; why: string } {
  if (f.isCollege) return { open: false, why: 'No trades in college hockey.' }
  if (f.settingUp) return { open: false, why: 'Trades open once the season begins.' }
  if (f.seasonOver()) return { open: true, why: 'The off-season: trades are open.' }
  const deadline = tradeDeadline(f)
  if (isoDay(f.today) <= deadline) return { open: true, why: `Trade deadline: ${deadline}.` }
  return { open: false, why: `The trade deadline (${deadline}) has passed. Trading reopens after the playoffs.` }
}

// ------------------------------------------------------------------ the league as trades see it
export interface TradeContext {
  f: Franchise; game: GameConfig; market: Market
  depth: Map<P, number>; onRoster: Set<P>
  window: (team: string) => Window
  rosterRank: (team: string) => number; poolRank: (team: string) => number
  pickValue: (team: string, year: number, round: number) => number
  core: (team: string) => Set<string>   // its core players today (coreOf)
  keeps: (team: string) => Set<P>        // the expiring UFAs it can likely re-sign (keepsOf)
  scale: number   // raw trade value -> the 10-point scale (the league's most valuable player is 10)
  ovr: (p: P) => number
}
export function tradeContext(f: Franchise, game: GameConfig, day: string = f.today): TradeContext {
  const ovr = (p: P) => overallRating(p.attributes, roleOf(p) === 'G', game)
  const depth = new Map<P, number>(), onRoster = new Set<P>(), strength: Record<string, number> = {}
  for (const r of f.refs) {
    const t = f.team(r.key), ps = t.players as P[]
    ps.forEach((p) => onRoster.add(p))
    ps.filter((p) => roleOf(p) === 'G').sort((a, b) => ovr(b) - ovr(a)).forEach((g, i) => depth.set(g, i + 1))
    const top = (role: TvRole, n: number) => ps.filter((p) => roleOf(p) === role).map(ovr).sort((a, b) => b - a).slice(0, n)
    const xs = [...top('F', 12), ...top('D', 6), ...top('G', 1)]
    strength[r.key] = xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length)
  }
  const market = marketOf(f.refs.flatMap((r) => (f.team(r.key).players as P[]).map((p) => ({ salary: p.bio?.contract?.salary ?? 0, ps: psFor(ovr(p), roleOf(p), depth.get(p) ?? 1) }))))
  const ctx: TradeContext = { f, game, market, depth, onRoster, ovr, window: () => 'Fringe playoff team', rosterRank: () => 1, poolRank: () => 1, pickValue: () => 0, scale: 1, core: () => new Set(), keeps: () => new Set() }
  // Young talent: every player under 25, on the roster or a prospect.
  const extra = f.extra, pool: Record<string, number> = {}
  const young = (p: P) => (p.bio?.age ?? 99) < 25
  for (const r of f.refs) {
    const mine = (f.team(r.key).players as P[]).filter(young).map((p) => tvOf(ctx, p, true))
    const pros = ((extra?.prospects[r.key] ?? []) as P[]).filter(young).map((p) => tvOf(ctx, p, false))
    pool[r.key] = [...mine, ...pros].reduce((s, x) => s + Math.max(0, tradeValue(x, market).value), 0)
  }
  // The 10-point scale (Sean 2026-12-03): the most valuable player in the league right now, on a roster
  // or a prospect, is worth 10; everything else in proportion.
  let best = 0
  for (const r of f.refs) {
    for (const p of f.team(r.key).players as P[]) best = Math.max(best, tradeValue(tvOf(ctx, p, true), market).value)
    for (const p of (extra?.prospects[r.key] ?? []) as P[]) best = Math.max(best, PROSPECT_FACTOR * tradeValue(tvOf(ctx, p, false), market).value)
  }
  ctx.scale = best > 0 ? 10 / best : 1
  const rank = (o: Record<string, number>) => { const keys = Object.keys(o).sort((a, b) => o[b] - o[a]); return (k: string) => keys.indexOf(k) + 1 }
  const rR = rank(strength), pR = rank(pool), n = f.refs.length
  ctx.rosterRank = rR; ctx.poolRank = pR
  ctx.window = (k) => windowOf(rR(k), pR(k), n)
  const cores = new Map<string, Set<string>>(), keeps = new Map<string, Set<P>>()
  ctx.keeps = (k) => { let c = keeps.get(k); if (!c) keeps.set(k, c = keepsOf(ctx, k)); return c }
  ctx.core = (k) => { let c = cores.get(k); if (!c) cores.set(k, c = coreOf(ctx, k, day)); return c }
  // Picks: the perfect-draft curve over the draft pool; the original team's spot by roster strength
  // next draft, mid-round later.
  const curve = pickCurve(((extra?.draftPool ?? []) as P[]).map((p) => tradeValue({ ...tvOf(ctx, p, false), salary: undefined, years: undefined, arrives: 1 }, market).value))
  const weakest = Object.keys(strength).sort((a, b) => strength[a] - strength[b]), next = seasonStart(f) + 1
  ctx.pickValue = (team, year, round) => {
    const spot = year === next ? weakest.indexOf(team) + 1 : Math.ceil(n / 2), slot = (round - 1) * n + Math.max(1, spot)
    return PROSPECT_FACTOR * curve(slot) * pickRisk(slot, n) * DISCOUNT ** Math.max(0, year - next) * pickYearFactor(year, seasonStart(f))
  }
  return ctx
}
export function tvOf(ctx: TradeContext, p: P, inNhl: boolean, retain = 0): TvPlayer {
  const yrs = yearsLeft(ctx.f, p), c = p.bio?.contract
  return {
    name: p.name, role: roleOf(p), age: p.bio?.age ?? 20, overall: ctx.ovr(p), potential: p.bio?.potential, inNhl,
    depth: ctx.depth.get(p) ?? (roleOf(p) === 'G' ? 2 : 1), knownPeak: p.bio?.fhmPotential !== undefined,
    salary: yrs ? c.salary * (1 - retain) : undefined, years: yrs || undefined,
  }
}

// ------------------------------------------------------------------ assets
export interface AssetRow { asset: Asset; label: string; detail: string; value: number; salary: number; years: number; role?: TvRole; age?: number; overall?: number; player?: P }
function findPlayer(ctx: TradeContext, a: Asset): P | undefined {
  if (a.kind === 'player') return (ctx.f.team(a.team).players as P[]).find((p) => p.name === a.name)
  if (a.kind === 'prospect') return ((ctx.f.extra?.prospects[a.team] ?? []) as P[]).find((p) => p.name === a.name)
}
// An asset's trade value as `viewer` sees it, getting it (outgoing false) or giving it.
export function valueTo(ctx: TradeContext, a: Asset, viewer: string, outgoing: boolean): number {
  const w = ctx.window(viewer)
  if (a.kind === 'pick') return ctx.scale * ctx.pickValue(a.team, a.year, a.round) * windowMultiplier(w, { kind: 'pick' }, outgoing)
  const p = findPlayer(ctx, a)
  if (!p) return 0
  const tv = tvOf(ctx, p, a.kind === 'player', outgoing ? 0 : (a.kind === 'player' ? a.retain ?? 0 : 0))
  const v = ctx.scale * tradeValue(tv, ctx.market).value * (a.kind === 'prospect' ? PROSPECT_FACTOR : 1)
  return v * windowMultiplier(w, { kind: a.kind === 'player' ? 'roster' : 'prospect', years: tv.years, age: tv.age, overall: tv.overall }, outgoing)
}
// Everything a team can trade, valued as `viewer` sees it.
export function assetsOf(ctx: TradeContext, team: string, viewer: string): AssetRow[] {
  const f = ctx.f, out: AssetRow[] = [], mine = team === viewer
  for (const p of f.team(team).players as P[]) {
    const a: Asset = { kind: 'player', team, name: p.name }, yrs = yearsLeft(f, p)
    out.push({ asset: a, label: p.name, detail: p.bio?.position ?? roleOf(p), value: valueTo(ctx, a, viewer, mine), salary: yrs ? p.bio.contract.salary : 0, years: yrs, role: roleOf(p), age: p.bio?.age, overall: ctx.ovr(p), player: p })
  }
  // A called-up prospect is listed once, on the roster (Sean 2026-12-31).
  const up = f.calledUp(team)
  for (const p of (f.extra?.prospects[team] ?? []) as P[]) {
    if (up.has(p.name)) continue
    const a: Asset = { kind: 'prospect', team, name: p.name }
    out.push({ asset: a, label: p.name, detail: p.bio?.position ?? roleOf(p), value: valueTo(ctx, a, viewer, mine), salary: 0, years: 0, role: roleOf(p), age: p.bio?.age, overall: ctx.ovr(p), player: p })
  }
  for (const d of f.extra?.draftPicks ?? []) {
    if (d.owner !== team) continue
    const a: Asset = { kind: 'pick', team: d.team, year: d.year, round: d.round }
    out.push({ asset: a, label: `${d.year} round ${d.round}`, detail: d.team === team ? 'own' : `from ${d.team}`, value: valueTo(ctx, a, viewer, mine), salary: 0, years: 0 })
  }
  return out
}

// ------------------------------------------------------------------ a deal
export interface Deal { a: string; b: string; fromA: Asset[]; fromB: Asset[] }
export interface Side { team: string; gets: number; gives: number; net: number; payrollBefore: number; payrollAfter: number; limit: number; kind: 'cap' | 'budget'; fits: boolean; roster: { F: number; D: number; G: number; total: number }; rosterOk: boolean; need: number; core: string[] }

function retainedOn(f: Franchise, team: string) { return (f.save.retained ?? []).filter((r) => r.team === team && r.until >= f.structure.season).reduce((s, r) => s + r.amount, 0) }
// The league average payroll budgets are set from in `year` (Sean 2026-12-04): the average when they
// were first set, grown by the real league's payroll growth since then (payrollGrowth).
function budgetAverage(ctx: TradeContext, year: number): number {
  const f = ctx.f
  if (!f.save.budgetBase) f.save.budgetBase = { year: seasonStart(f), avg: leagueAveragePayroll(ctx) }
  return f.save.budgetBase.avg * payrollGrowth(f.save.budgetBase.year, year)
}
function leagueAveragePayroll(ctx: TradeContext) {
  const f = ctx.f, all = f.refs.map((r) => (f.team(r.key).players as P[]).reduce((s, p) => s + (yearsLeft(f, p) ? p.bio.contract.salary : 0), 0))
  return all.reduce((a, b) => a + b, 0) / Math.max(1, all.length)
}
export const inLinesOf = (t: { lines: number[][] }) => { const s = new Set<number>(); for (const li of [1, 2, 3]) for (const x of (t.lines[li] ?? []).slice(0, 6)) if (x > 0) s.add(x - 1); return s }
function payroll(ctx: TradeContext, team: string, players: { p: P; salary: number; inLines: boolean }[]) {
  return countedPayroll(players.map((x) => ({ role: roleOf(x.p), overall: ctx.ovr(x.p), salary: x.salary, inLines: x.inLines }))).total + retainedOn(ctx.f, team)
}
export function evaluate(ctx: TradeContext, d: Deal): { A: Side; B: Side } {
  const f = ctx.f, avg = budgetAverage(ctx, seasonStart(ctx.f))
  const side = (team: string, gives: Asset[], gets: Asset[]): Side => {
    const t = f.team(team), lines = inLinesOf(t)
    const salaryOf = (p: P) => (yearsLeft(f, p) ? p.bio.contract.salary : 0)
    const now = (t.players as P[]).map((p, i) => ({ p, salary: salaryOf(p), inLines: lines.has(i) }))
    const out = new Set(gives.filter((a) => a.kind === 'player').map((a) => (a as { name: string }).name))
    const incoming = gets.filter((a) => a.kind === 'player').map((a) => ({ p: findPlayer(ctx, a)!, retain: (a as { retain?: number }).retain ?? 0 })).filter((x) => x.p)
    const kept = gives.filter((a) => a.kind === 'player' && (a.retain ?? 0) > 0).reduce((s, a) => { const p = findPlayer(ctx, a)!; return s + salaryOf(p) * ((a as { retain?: number }).retain ?? 0) }, 0)
    const after = [...now.filter((x) => !out.has(x.p.name)), ...incoming.map((x) => ({ p: x.p, salary: salaryOf(x.p) * (1 - x.retain), inLines: true }))]
    const before = payroll(ctx, team, now), afterPay = payroll(ctx, team, after) + kept
    const lim = spendingLimit(seasonStart(f), f.name(team), avg, f.save.capGrowth)
    const roles = after.map((x) => roleOf(x.p))
    const roster = { F: roles.filter((r) => r === 'F').length, D: roles.filter((r) => r === 'D').length, G: roles.filter((r) => r === 'G').length, total: roles.length }
    const rosterOk = roster.total <= 26 && roster.G <= 4 && roster.G >= 2 && roster.F >= 9 && roster.F <= 15 && roster.D >= 6 && roster.D <= 15
    const getsV = gets.reduce((s, a) => s + valueTo(ctx, a, team, false), 0), givesV = gives.reduce((s, a) => s + valueTo(ctx, a, team, true), 0)
    // Core players (coreOf) go only for a deal that blows the team away: a gain of half their value.
    const core = gives.filter((a) => a.kind === 'player' && ctx.core(team).has(a.name)) as { name: string }[]
    const coreV = core.reduce((s, a) => s + valueTo(ctx, a as Asset, team, true), 0)
    return { team, gets: getsV, gives: givesV, net: getsV - givesV, payrollBefore: before, payrollAfter: afterPay, limit: lim.limit, kind: lim.kind, fits: tradeFits(before, afterPay, lim.limit), roster, rosterOk,
      need: core.length ? Math.max(ACCEPT_AT, CORE_PREMIUM * coreV) : ACCEPT_AT, core: core.map((a) => a.name) }
  }
  return { A: side(d.a, d.fromA, d.fromB), B: side(d.b, d.fromB, d.fromA) }
}
// How the other team feels about it (from its own net).
// On the 10-point scale (the old raw thresholds -1/6/-8/-20 over the old top value, 65.8, times 10).
export const ACCEPT_AT = -0.15
// `need`: what this team needs to say yes (ACCEPT_AT, or more with core players going out).
export function reaction(net: number, need: number = ACCEPT_AT): { text: string; level: number } {
  net = net - need + ACCEPT_AT
  if (net >= 0.9) return { text: 'Done deal.', level: 5 }
  if (net >= ACCEPT_AT) return { text: 'That works for us.', level: 4 }
  if (net >= -1.2) return { text: 'Close. We\'d want a little more.', level: 3 }
  if (net >= -3) return { text: 'Interested, but that\'s not enough.', level: 2 }
  return { text: 'Not interested.', level: 1 }
}
// Term (Sean 2026-12-04): a player has term if his deal runs past this season, if he's headed to
// restricted free agency (the team keeps his rights), or if he's headed to unrestricted free agency
// but the team can likely afford to re-sign him (keepsOf).
export function hasTerm(ctx: TradeContext, team: string, p: P): boolean {
  const f = ctx.f
  if (yearsLeft(f, p) >= 2) return true
  if (!ufaAtEnd(p.bio)) return true
  return ctx.keeps(team).has(p)
}
// The expiring UFAs a team can likely re-sign: next season's counted payroll of the players already
// signed for it (and its restricted free agents at their going salary), then its expiring UFAs one by
// one, most valuable first, each at his going salary, while it still fits next season's cap or budget.
// Used for core players; sellers (Fringe, Contention window closing) sell any expiring UFA.
// Next season's going salary for a player (Sean 2026-12-04): his PS's market price, up by as much as
// the cap goes up (before the cap: as much as the real league's payrolls did).
export function goingSalary(ctx: TradeContext, q: P): number {
  const f = ctx.f, y = seasonStart(f), capNow = capFor(y, f.save.capGrowth)?.cap, capNext = capFor(y + 1, f.save.capGrowth)?.cap
  const inflation = capNow && capNext ? capNext / capNow : !capNext ? payrollGrowth(y, y + 1) : 1
  return inflation * salaryFor(psFor(ctx.ovr(q), roleOf(q), ctx.depth.get(q) ?? 1), ctx.market)
}
// Next season's cap or budget for a team.
export function nextLimit(ctx: TradeContext, team: string): { limit: number; kind: 'cap' | 'budget' } {
  const f = ctx.f
  const l = spendingLimit(seasonStart(f) + 1, f.name(team), budgetAverage(ctx, seasonStart(f) + 1), f.save.capGrowth)
  return { limit: l.limit, kind: l.kind }
}
// Next season's counted payroll: the team's roster players signed past this season, plus `more`.
export function nextPayroll(ctx: TradeContext, team: string, more: { p: P; salary: number }[] = []): number {
  const f = ctx.f, t = f.team(team), lines = inLinesOf(t), ps = t.players as P[]
  const rows = ps.filter((q) => yearsLeft(f, q) >= 2).map((q) => ({ role: roleOf(q), overall: ctx.ovr(q), salary: q.bio.contract.salary, inLines: lines.has(ps.indexOf(q)) }))
  for (const m of more) rows.push({ role: roleOf(m.p), overall: ctx.ovr(m.p), salary: m.salary, inLines: ps.indexOf(m.p) >= 0 && lines.has(ps.indexOf(m.p)) })
  return countedPayroll(rows).total
}
// This season's cap or budget for a team, and its counted payroll now (its roster and salary it kept),
// plus `more` (not in its lines) (Sean 2026-12-13: signing a prospect during the season).
export function nowLimit(ctx: TradeContext, team: string): { limit: number; kind: 'cap' | 'budget' } {
  const f = ctx.f, l = spendingLimit(seasonStart(f), f.name(team), budgetAverage(ctx, seasonStart(f)), f.save.capGrowth)
  return { limit: l.limit, kind: l.kind }
}
export function payrollNow(ctx: TradeContext, team: string, more: { p: P; salary: number }[] = []): number {
  const f = ctx.f, t = f.team(team), lines = inLinesOf(t)
  const rows = (t.players as P[]).map((p, i) => ({ p, salary: yearsLeft(f, p) ? p.bio.contract.salary : 0, inLines: lines.has(i) }))
  return payroll(ctx, team, [...rows, ...more.map((m) => ({ ...m, inLines: false }))])
}
export function keepsOf(ctx: TradeContext, team: string): Set<P> {
  const f = ctx.f, t = f.team(team), lines = inLinesOf(t), ps = t.players as P[]
  // Next season's prices (Sean 2026-12-04): today's going salary, up by as much as the cap goes up
  // (before the cap: as much as the real league's payrolls did).
  const y = seasonStart(f), capNow = capFor(y, f.save.capGrowth)?.cap, capNext = capFor(y + 1, f.save.capGrowth)?.cap
  const inflation = capNow && capNext ? capNext / capNow : !capNext ? payrollGrowth(y, y + 1) : 1
  const going = (q: P) => inflation * salaryFor(psFor(ctx.ovr(q), roleOf(q), ctx.depth.get(q) ?? 1), ctx.market)
  const row = (q: P, salary: number) => ({ role: roleOf(q), overall: ctx.ovr(q), salary, inLines: lines.has(ps.indexOf(q)) })
  const list = ps.filter((q) => yearsLeft(f, q) >= 2).map((q) => row(q, q.bio.contract.salary))
  list.push(...ps.filter((q) => yearsLeft(f, q) === 1 && !ufaAtEnd(q.bio)).map((q) => row(q, going(q))))
  const lim = spendingLimit(seasonStart(f) + 1, f.name(team), budgetAverage(ctx, seasonStart(f) + 1), f.save.capGrowth).limit
  const ufas = ps.filter((q) => yearsLeft(f, q) === 1 && ufaAtEnd(q.bio)).sort((a, b) => tradeValue(tvOf(ctx, b, true), ctx.market).value - tradeValue(tvOf(ctx, a, true), ctx.market).value)
  const keep = new Set<P>()
  for (const q of ufas) {
    const next = [...list, row(q, going(q))]
    if (countedPayroll(next).total <= lim) { list.push(row(q, going(q))); keep.add(q) }
  }
  return keep
}
// Core players (Sean 2026-12-04): a team's top 3 roster players by trade value who have term
// (hasTerm). It trades one only for a gain of 50% of his value (+3 back for a 6),
// except in the month before the deadline and on deadline day, when a player stops being core if the
// team is more than 4 spots out of the playoffs, he's over 30, or he has no term.
export const CORE_PREMIUM = 0.5
export function coreOf(ctx: TradeContext, team: string, day: string): Set<string> {
  const f = ctx.f, ps = f.team(team).players as P[]
  const top = ps.map((p) => ({ p, v: tradeValue(tvOf(ctx, p, true), ctx.market).value })).sort((a, b) => b.v - a.v).slice(0, 3).map((x) => x.p)
  const deadline = tradeDeadline(f), d = isoDay(day), lateWindow = d >= addDays(deadline, -30) && d <= deadline
  const out = lateWindow && playoffSpotsOut(f, team) > 4
  return new Set(top.filter((p) => hasTerm(ctx, team, p) && !(lateWindow && (out || (p.bio?.age ?? 0) > 30))).map((p) => p.name))
}
// How many spots out of the playoffs a team is (0: in), with the league's playoff format on today's
// standings: its place among the teams not in, in its conference (league-wide formats: the league).
export function playoffSpotsOut(f: Franchise, team: string): number {
  const rows = f.standings(), r = f.playoffRules
  let inSet: Set<string>
  try { inSet = new Set(startPlayoffs(rows, f.structure, r.format, false, r.rounds, r.teams).rounds[0].flatMap((s) => s.teams)) } catch { return 0 }
  if (inSet.has(team)) return 0
  const me = rows.find((x) => x.key === team)
  const group = r.format.startsWith('league') ? rows : rows.filter((x) => x.conference === me?.conference)
  return group.filter((x) => !inSet.has(x.key)).findIndex((x) => x.key === team) + 1
}
// What would balance it (Sean 2026-12-03: up to 3 items): `from`'s other assets, as `to` sees them,
// that cover what `to` is short: the cheapest one that does it alone, else the best it has and then
// again for what's still short. None when nothing it has would do.
export function suggestion(ctx: TradeContext, d: Deal, who: 'A' | 'B'): Asset[] {
  const from = who === 'A' ? d.a : d.b, to = who === 'A' ? d.b : d.a
  const out: Asset[] = []
  const deal: Deal = { ...d, fromA: d.fromA.slice(), fromB: d.fromB.slice() }
  for (let i = 0; i < 3; i++) {
    const e = evaluate(ctx, deal), them = who === 'A' ? e.B : e.A, short = them.need - them.net
    if (short <= 0) return out
    const used = new Set([...deal.fromA, ...deal.fromB].map(assetId))
    const options = assetsOf(ctx, from, to).filter((r) => !used.has(assetId(r.asset)) && r.value > 0).map((r) => ({ a: r.asset, v: valueTo(ctx, r.asset, to, false) }))
    if (!options.length) break
    const enough = options.filter((o) => o.v >= short).sort((x, y) => x.v - y.v)
    const pick = (enough[0] ?? options.sort((x, y) => y.v - x.v)[0]).a
    out.push(pick); (who === 'A' ? deal.fromA : deal.fromB).push(pick)
  }
  const e = evaluate(ctx, deal), them = who === 'A' ? e.B : e.A
  return them.net >= them.need ? out : []
}

// ------------------------------------------------------------------ making it
export function makeTrade(ctx: TradeContext, d: Deal, date?: string): void {
  const f = ctx.f
  const rosters: Record<string, RolledRoster> = {}
  const players = (team: string, gives: Asset[], gets: Asset[]) => {
    const out = new Set(gives.filter((a) => a.kind === 'player').map((a) => (a as { name: string }).name))
    const keep = (f.team(team).players as P[]).filter((p) => !out.has(p.name)).map((p) => ({ ...p }))
    const come = gets.filter((a) => a.kind === 'player').map((a) => {
      const p = structuredClone(findPlayer(ctx, a)!) as P, r = (a as { retain?: number }).retain ?? 0
      if (r > 0 && p.bio?.contract) { p.bio.contract = { ...p.bio.contract, salary: Math.round(p.bio.contract.salary * (1 - r)), years: p.bio.contract.years.map((y: any) => ({ ...y, major: y.major > 0 ? Math.round(y.major * (1 - r)) : y.major })) } }
      if (p.bio) p.bio = { ...p.bio, team }
      return p
    })
    // Jersey numbers: his own if free, else the first free.
    const taken = new Set(keep.map((p) => p.jersey))
    for (const p of come) { if (taken.has(p.jersey)) { let n = 2; while (taken.has(parseInt(String(n), 16)) || n === 30 || n === 31) n++; p.jersey = parseInt(String(n), 16) } taken.add(p.jersey) }
    rosters[team] = rosterFor(ctx, team, [...keep, ...come])
  }
  players(d.a, d.fromA, d.fromB); players(d.b, d.fromB, d.fromA)
  // Called-up prospects are in the new rosters for good (setTradedRosters clears the call-ups): off the
  // prospect lists, or they'd be in two places (Sean 2026-12-31).
  for (const team of [d.a, d.b]) for (const name of f.calledUp(team)) (f.save.prospectTeams ??= {})[name] = ''
  // Retained salary stays on the trading team's cap through his deal.
  const lastSeason = (p: P) => (p.bio?.contract?.years ?? []).filter((y: any) => y.major > 0).map((y: any) => y.season).sort().at(-1) ?? f.structure.season
  for (const [team, gives] of [[d.a, d.fromA], [d.b, d.fromB]] as [string, Asset[]][]) for (const a of gives) if (a.kind === 'player' && (a.retain ?? 0) > 0) {
    const p = findPlayer(ctx, a)!
    ;(f.save.retained ??= []).push({ team, name: p.name, amount: Math.round(p.bio.contract.salary * a.retain!), until: lastSeason(p) })
  }
  // Prospects and picks change hands.
  for (const [to, gets] of [[d.a, d.fromB], [d.b, d.fromA]] as [string, Asset[]][]) for (const a of gets) {
    if (a.kind === 'prospect') (f.save.prospectTeams ??= {})[a.name] = to
    if (a.kind === 'pick') (f.save.pickOwners ??= {})[`${a.year}-${a.round}-${a.team}`] = to
  }
  const label = (a: Asset) => (a.kind === 'pick' ? `${a.year} round ${a.round} pick${a.team !== (d.fromA.includes(a) ? d.a : d.b) ? ` (${a.team})` : ''}` : `${a.name}${a.kind === 'player' && a.retain ? ` (${Math.round(a.retain * 100)}% retained)` : ''}`)
  ;(f.save.trades ??= []).push({ date: date ?? f.today, teams: [d.a, d.b], gave: [d.fromA.map(label), d.fromB.map(label)] })
  // A computer team short of 12 forwards, 6 defencemen or 2 goalies fills up (Sean 2026-12-03).
  for (const team of [d.a, d.b]) if (team !== f.user.key) fillRoster(ctx, team, rosters)
  f.setTradedRosters(rosters)
}

// Fills a computer team's roster to 12 F, 6 D and 2 G: its best prospects in the AHL (or on its NHL
// roster's extras) first, then the best free agents it can afford at the league minimum or their asking
// salary, whichever is more.
const NEED: Record<TvRole, number> = { F: 12, D: 6, G: 2 }
function fillRoster(ctx: TradeContext, team: string, rosters: Record<string, RolledRoster>) {
  const f = ctx.f, r = rosters[team]
  const list = r.players.slice() as P[]
  const count = (role: TvRole) => list.filter((p) => roleOf(p) === role).length
  const avg = budgetAverage(ctx, seasonStart(f)), lim = spendingLimit(seasonStart(f), f.name(team), avg, f.save.capGrowth).limit
  let changed = false
  for (const role of ['G', 'D', 'F'] as TvRole[]) {
    while (count(role) < NEED[role] && list.length < 26) {
      const pros = ((f.extra?.prospects[team] ?? []) as P[]).filter((p) => roleOf(p) === role && ['AHL', 'NHL'].includes(p.bio?.league) && !(f.save.prospectTeams?.[p.name] === '')).sort((a, b) => ctx.ovr(b) - ctx.ovr(a))
      const pay = list.reduce((s, p) => s + (yearsLeft(f, p) ? p.bio.contract.salary : 0), 0) + retainedOn(f, team)
      let add: P | undefined = pros[0], signed = false
      if (!add) {
        const fa = ((f.extra?.freeAgentPool ?? []) as P[]).filter((p) => roleOf(p) === role && !f.save.signedFreeAgents?.[p.name] && !behindCurtain(p, seasonStart(f)))
          .map((p) => ({ p, salary: Math.max(ctx.market.min, p.bio?.contract?.salary ?? 0) })).filter((x) => pay + x.salary <= lim).sort((a, b) => ctx.ovr(b.p) - ctx.ovr(a.p))[0]
        if (fa) {
          add = structuredClone(fa.p)
          add.bio = { ...(add.bio ?? {}), team, contract: { team, salary: fa.salary, years: [{ season: f.structure.season, major: fa.salary, minor: -1 }], elc: false, ufa: true, ntc: false, nmc: false } }
          signed = true
        }
      }
      if (!add) break
      if (signed) (f.save.signedFreeAgents ??= {})[add.name] = team
      else { (f.save.prospectTeams ??= {})[add.name] = ''; add = { ...structuredClone(add), bio: { ...(add.bio ?? {}), team } } }
      const taken = new Set(list.map((p) => p.jersey))
      if (add.jersey === undefined || taken.has(add.jersey)) { let n = 2; while (taken.has(parseInt(String(n), 16)) || n === 30 || n === 31) n++; add.jersey = parseInt(String(n), 16) }
      list.push(add); changed = true
      ;(f.save.callUps ??= []).push({ date: f.today, team, name: add.name, how: signed ? 'signed' : 'called up' })
    }
  }
  if (changed) rosters[team] = rosterFor(ctx, team, list)
}
// A team's roster from its players: ordered goalies, forwards, defence by overall, with new lines.
function rosterFor(ctx: TradeContext, team: string, all: P[]): RolledRoster {
  const f = ctx.f
  const by = (r: TvRole) => all.filter((p) => roleOf(p) === r).sort((x, y) => ctx.ovr(y) - ctx.ovr(x))
  const g = by('G'), fw = by('F'), dm = by('D'), list = [...g, ...fw, ...dm]
  const base = f.team(team)
  const t = { ...base, players: list, forwards: fw.length, defense: dm.length, goalieNibbles: [0, 1, 2, 3].map((i) => (i < g.length ? 1 : 0)) }
  const lines = buildPositionLines({ ...t, freeBytes: 0 } as unknown as Team, ctx.game, base.lines.map((_, i) => i), emptyLineSlots(f.league.teams as unknown as Team[])).lines
  return { players: list as RolledRoster['players'], forwards: fw.length, defense: dm.length, goalieNibbles: t.goalieNibbles, lines }
}
export type { PoolPlayer }

// ------------------------------------------------------------------ CPU teams trading with each other
// Every day of the regular season (Sean 2026-12-03) there's a chance two computer teams make a trade:
// October 2%, November 4%, December 6%, January 10%, February 25%, the week before the trade deadline
// 40%, its last 3 days 100%, and on deadline day 3 to 6 trades. Nothing after the deadline. Otherwise
// at most one a day.
// The deal: a buyer (a team trying to win: All in on now, Contender now and tomorrow, Surging playoff
// hopeful, Contention window closing) gets a player from a seller (Rebuilding, Considering a rebuild:
// a player at or past his prime, 27+; Fringe playoff team: a player in the last season of his deal),
// paying with prospects and picks until the seller's value is met. Both teams must want it (each one's
// net, through its own window, -1 or better), both must stay within their cap or budget and rosters.
const addDays = (iso: string, n: number) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }
export function cpuTradeChance(f: Franchise, date: string): number {
  if (f.isCollege || f.settingUp || f.seasonOver() || f.regularSeasonOver()) return 0
  const deadline = tradeDeadline(f), day = isoDay(date)
  if (day > deadline) return 0
  if (day >= addDays(deadline, -3)) return 1
  if (day >= addDays(deadline, -7)) return 0.4
  return ({ 10: 0.02, 11: 0.04, 12: 0.06, 1: 0.1, 2: 0.25, 3: 0.25 } as Record<number, number>)[Number(day.slice(5, 7))] ?? 0.02
}
// Who buys and who sells on a given day (Sean 2026-12-04). Standings: league-wide points percentage.
// The standings rules apply from January 1 on:
//   Rebuilding: always sells players 30+ (Sean 2026-12-04; was 27+).
//   Considering a rebuild: sells 30+ if outside the top 10; otherwise stands pat.
//   Fringe playoff team: sells expiring UFAs (Sean 2026-12-04) if outside the top 10; otherwise stands pat.
//   Contention window closing: sells expiring UFAs if outside the top 16; otherwise buys.
//   Surging playoff hopeful: buys; picked as a buyer twice as often if in the top 10.
//   All in on now, Contender now and tomorrow: buy.
// Before January 1 only Rebuilding teams sell; the rest above stand pat or buy.
export type CpuRole = { buys: number; sells?: 'prime' | 'term' }
export function cpuRole(ctx: TradeContext, team: string, day: string): CpuRole {
  const w = ctx.window(team), late = isoDay(day) >= `${seasonStart(ctx.f) + 1}-01-01`
  const rank = late ? leagueRank(ctx.f, team) : 0
  switch (w) {
    case 'Rebuilding': return { buys: 0, sells: 'prime' }
    case 'Considering a rebuild': return late && rank > 10 ? { buys: 0, sells: 'prime' } : { buys: 0 }
    case 'Fringe playoff team': return late && rank > 10 ? { buys: 0, sells: 'term' } : { buys: 0 }
    case 'Contention window closing': return late && rank > 16 ? { buys: 0, sells: 'term' } : { buys: 1 }
    case 'Surging playoff hopeful': return { buys: late && rank <= 10 ? 2 : 1 }
    default: return { buys: 1 }
  }
}
// A team's place in the league by points percentage (ties: more points).
export function leagueRank(f: Franchise, team: string): number {
  const rows = f.standings().slice().sort((a, b) => (b.gp ? b.pts / (2 * b.gp) : 0) - (a.gp ? a.pts / (2 * a.gp) : 0) || b.pts - a.pts)
  return rows.findIndex((r) => r.key === team) + 1
}
export function cpuTrade(ctx: TradeContext, rnd: () => number = Math.random, day: string = ctx.f.today): Deal | null {
  const f = ctx.f, me = f.user.key
  const cpu = f.refs.map((r) => r.key).filter((k) => k !== me)
  const roles = new Map(cpu.map((k) => [k, cpuRole(ctx, k, day)]))
  const buyers = cpu.filter((k) => roles.get(k)!.buys > 0), sellers = cpu.filter((k) => roles.get(k)!.sells)
  if (!buyers.length || !sellers.length) return null
  const weight = buyers.reduce((s, k) => s + roles.get(k)!.buys, 0)
  const pickBuyer = () => { let x = rnd() * weight; for (const k of buyers) { x -= roles.get(k)!.buys; if (x < 0) return k } return buyers[buyers.length - 1] }
  for (let tries = 0; tries < 12; tries++) {
    const buyer = pickBuyer(), seller = sellers[Math.floor(rnd() * sellers.length)]
    const sells = roles.get(seller)!.sells
    const forSale = assetsOf(ctx, seller, buyer).filter((r) => r.asset.kind === 'player' && r.value > 0.75 && (sells === 'term' ? r.years <= 1 && ufaAtEnd(r.player?.bio) : (r.age ?? 0) >= 30))
    if (!forSale.length) continue
    const top = forSale.sort((a, b) => b.value - a.value).slice(0, 6)
    const want = top[Math.floor(rnd() * top.length)].asset
    const deal: Deal = { a: buyer, b: seller, fromA: [], fromB: [want] }
    // The buyer pays with prospects and picks, the cheapest (to it) first, until the seller is happy.
    const pay = assetsOf(ctx, buyer, seller).filter((r) => r.asset.kind !== 'player' && r.value > 0).sort((x, y) => x.value - y.value)
    let e = evaluate(ctx, deal)
    for (let i = 0; i < 6 && e.B.net < e.B.need; i++) {
      const short = e.B.need - e.B.net, used = new Set(deal.fromA.map(assetId))
      const left = pay.filter((r) => !used.has(assetId(r.asset)))
      if (!left.length) break
      const enough = left.find((r) => r.value >= short)
      deal.fromA.push((enough ?? left[left.length - 1]).asset)
      e = evaluate(ctx, deal)
    }
    if (e.A.net >= e.A.need && e.B.net >= e.B.need && e.A.fits && e.B.fits && e.A.rosterOk && e.B.rosterOk) return deal
  }
  return null
}
// Rolls each day from the last one rolled through today (once a day; run after the hub moves on).
export function rollCpuTrades(f: Franchise, game: GameConfig, rnd: () => number = Math.random): Deal[] {
  const made: Deal[] = []
  const today = isoDay(f.today)
  let day = f.save.tradesRolled ? addDays(f.save.tradesRolled, 1) : today
  for (let n = 0; day <= today && n < 400; n++, day = addDays(day, 1)) {
    // Deadline day (Sean 2026-12-03): 3 to 6 trades.
    const want = day === tradeDeadline(f) && cpuTradeChance(f, day) > 0 ? 3 + Math.floor(rnd() * 4) : rnd() < cpuTradeChance(f, day) ? 1 : 0
    for (let k = 0, tries = 0; k < want && tries < want * 3; tries++) {
      const ctx = tradeContext(f, game, day), d = cpuTrade(ctx, rnd, day)
      if (d) { makeTrade(ctx, d, day); made.push(d); k++ }
    }
    rollOffer(f, game, day, rnd)
    f.save.tradesRolled = day
  }
  return made
}

// ------------------------------------------------------------------ CPU teams' offers to the user
// Computer teams make offers to the user's team too (Sean 2026-12-10), on the same valuation as their
// trades with each other:
// - A buyer asks about one of your roster players (not one of your core players) worth more than 0.75
//   to it, and pays with prospects and picks until the deal works for you as your team sees it.
// - When your team would buy (cpuRole), a seller offers you a player it's shopping (the same players it
//   would sell to another computer team) for your prospects and picks, until it works for it.
// The computer team must want the deal; you must get at least what you'd need less OFFER_SLACK (so an
// offer can ask a little of you, but is never a fleecing); both teams stay within cap or budget and rosters.
// How often: half the computer teams' daily trade chance, at least 3% a day and at most 50% (about one
// offer a month in the fall, several in February, most days in the deadline's last week), one offer per
// team at a time and at most MAX_OFFERS open. An offer stands for OFFER_DAYS days, never past the deadline.
export interface TradeOffer { id: string; date: string; expires: string; team: string; kind: 'buy' | 'sell'; fromUser: Asset[]; toUser: Asset[] }
export const OFFER_DAYS = 3, MAX_OFFERS = 2, OFFER_SLACK = 0.5
export function offerChance(f: Franchise, date: string): number {
  const c = cpuTradeChance(f, date)
  return c > 0 ? Math.min(0.5, Math.max(0.03, c / 2)) : 0
}
// The deal as the Trades page builds it: the user's team is A.
export const offerDeal = (f: Franchise, o: TradeOffer): Deal => ({ a: f.user.key, b: o.team, fromA: o.fromUser, fromB: o.toUser })
const offerOk = (e: { A: Side; B: Side }) => e.B.net >= e.B.need && e.A.net >= e.A.need - OFFER_SLACK && e.A.fits && e.B.fits && e.A.rosterOk && e.B.rosterOk
export function cpuOffer(ctx: TradeContext, rnd: () => number = Math.random, day: string = ctx.f.today): TradeOffer | null {
  const f = ctx.f, me = f.user.key
  const busy = new Set((f.save.offers ?? []).map((o) => o.team))
  const cpu = f.refs.map((r) => r.key).filter((k) => k !== me && !busy.has(k))
  const roles = new Map(cpu.map((k) => [k, cpuRole(ctx, k, day)]))
  const buyers = cpu.filter((k) => roles.get(k)!.buys > 0)
  const sellers = cpuRole(ctx, me, day).buys > 0 ? cpu.filter((k) => roles.get(k)!.sells) : []
  if (!buyers.length && !sellers.length) return null
  const weight = buyers.reduce((s, k) => s + roles.get(k)!.buys, 0)
  const pickBuyer = () => { let x = rnd() * weight; for (const k of buyers) { x -= roles.get(k)!.buys; if (x < 0) return k } return buyers[buyers.length - 1] }
  const core = ctx.core(me)
  const expires = [addDays(isoDay(day), OFFER_DAYS), tradeDeadline(f)].sort()[0]
  for (let tries = 0; tries < 8; tries++) {
    const sell = sellers.length > 0 && (!buyers.length || rnd() < 0.5)
    const team = sell ? sellers[Math.floor(rnd() * sellers.length)] : pickBuyer()
    // What it's after: its own player for sale, or one of yours.
    const pool = sell
      ? assetsOf(ctx, team, me).filter((r) => r.asset.kind === 'player' && r.value > 0.75 && (roles.get(team)!.sells === 'term' ? r.years <= 1 && ufaAtEnd(r.player?.bio) : (r.age ?? 0) >= 30))
      : assetsOf(ctx, me, team).filter((r) => r.asset.kind === 'player' && r.value > 0.75 && !core.has(r.label))
    if (!pool.length) continue
    const top = pool.sort((a, b) => b.value - a.value).slice(0, 6)
    const want = top[Math.floor(rnd() * top.length)].asset
    const deal: Deal = { a: me, b: team, fromA: sell ? [] : [want], fromB: sell ? [want] : [] }
    // The buyer pays with prospects and picks, the cheapest (to the seller) first, until the seller is happy.
    const buyer = sell ? me : team, seller = sell ? team : me
    const pay = assetsOf(ctx, buyer, seller).filter((r) => r.asset.kind !== 'player' && r.value > 0).sort((x, y) => x.value - y.value)
    const payList = sell ? deal.fromA : deal.fromB
    const sellerSide = (e: { A: Side; B: Side }) => (sell ? e.B : e.A)
    let e = evaluate(ctx, deal)
    for (let i = 0; i < 6 && sellerSide(e).net < sellerSide(e).need; i++) {
      const short = sellerSide(e).need - sellerSide(e).net, used = new Set(payList.map(assetId))
      const left = pay.filter((r) => !used.has(assetId(r.asset)))
      if (!left.length) break
      payList.push((left.find((r) => r.value >= short) ?? left[left.length - 1]).asset)
      e = evaluate(ctx, deal)
    }
    if (offerOk(e)) return { id: `${isoDay(day)}-${team}`, date: isoDay(day), expires, team, kind: sell ? 'sell' : 'buy', fromUser: deal.fromA, toUser: deal.fromB }
  }
  return null
}
// Whether an offer still stands: everything in it is still where it was, and the computer team still
// wants it and can make it. (Yours is your call: it only has to fit your cap or budget and roster.)
export function offerStands(ctx: TradeContext, o: TradeOffer): boolean {
  const f = ctx.f, d = offerDeal(f, o)
  if (!f.byKey.has(o.team) || isoDay(f.today) > o.expires) return false
  const have = (team: string, xs: Asset[]) => { const ids = new Set(assetsOf(ctx, team, team).map((r) => assetId(r.asset))); return xs.every((a) => ids.has(assetId(a))) }
  if (!have(d.a, d.fromA) || !have(d.b, d.fromB)) return false
  const e = evaluate(ctx, d)
  return e.B.net >= e.B.need && e.A.fits && e.B.fits && e.A.rosterOk && e.B.rosterOk
}
// Each day: offers past their day go, and maybe a new one comes in.
function rollOffer(f: Franchise, game: GameConfig, day: string, rnd: () => number) {
  const open = (f.save.offers ?? []).filter((o) => o.expires >= day)
  if (open.length || f.save.offers) f.save.offers = open
  if (open.length >= MAX_OFFERS || !(rnd() < offerChance(f, day))) return
  const o = cpuOffer(tradeContext(f, game, day), rnd, day)
  if (o) (f.save.offers ??= []).push(o)
}

// What the other team (`d.b`) would throw in when the deal is better for it than it needs: up to 3 of
// its assets, the ones it values least first, as long as it still wants the deal after each.
export function offerFrom(ctx: TradeContext, d: Deal): Asset[] {
  const deal: Deal = { ...d, fromA: d.fromA.slice(), fromB: d.fromB.slice() }, out: Asset[] = []
  const used = new Set([...deal.fromA, ...deal.fromB].map(assetId))
  const options = assetsOf(ctx, d.b, d.b).filter((r) => !used.has(assetId(r.asset)) && r.value > 0).sort((x, y) => x.value - y.value)
  for (const o of options) {
    if (out.length >= 3) break
    deal.fromB.push(o.asset)
    const e = evaluate(ctx, deal)
    if (e.B.net >= e.B.need && e.A.fits && e.B.fits && e.A.rosterOk && e.B.rosterOk) out.push(o.asset)
    else deal.fromB.pop()
  }
  return out
}
