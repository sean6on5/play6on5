// The NHL re-sign phase (Sean 2026-12-04): a negotiation. Each organization's players whose deals end
// this season (its roster, and prospects on NHL contracts) ask for a new one.
//   Market value (M): next season's going salary (goingSalary: his point shares' market price, raised
//     with the cap).
//   Opening ask: M x 100-125%. The lowest he'll take (hidden): M x 85-115%, never above the ask.
//     Restricted free agents: both 10% less.
//   Team adjustments, added up, to both:
//     Winning: players in or past their prime (27+): -10% with a team in the top 25% of the final
//       standings (points percentage), +10% in the bottom 25%.
//     Market (5% of players prefer small, or large): -5% for their size, +5% for the other, medium 0.
//     Home (5% of US- and Canadian-born players): -10% in his birth state or province, -5% in a
//       bordering one (half), +5% anywhere else.
//     Fanbase (5% of players prefer relaxed, or loud): relaxed: -5% for Laid back or Disengaged, +5%
//       for Passionate or Hardcore (loud: the other way); Neutral 0.
//   Term: his preferred term, by age and value (RFAs under 25 2-5 years; 25-29 3-8; 30-32 2-4; 33+
//     1-2). Each year away from it raises what he'll take by 2.5%.
//   Patience: how many offers he'll hear before he goes to free agency: 1 ("Not much", 10% of
//     players), 2 ("Some", 10%), 3 ("Open to negotiation", the rest).
//   An offer at or above what he'll take signs him (final). Below it he answers: within 5% "We're
//     close", within 15% "We're still apart", further "That's not a serious offer".
//   Each team's offers for the period: 80% of its players' patience added up.
//   Limits: 35 contracts a team (13 F + 7 D + 3 G + 12 more); in a salary-cap season an offer can't
//     take next season's counted payroll over the cap (before the cap, over budget only warns).
// CPU teams negotiate the same way and can get it wrong: a team bargains with the players it wants
// (he'd be in its top 13 F / 7 D / 3 G next season by overall, or he's an RFA under 25), most valuable
// first, opening below his ask and raising after each answer, up to what it's willing to pay.
import type { GameConfig } from '../../../NOSE4Web Source/src/core/games'
import type { Franchise } from './franchise'
import { ufaAtEnd, type PoolPlayer } from './bio'
import { tradeContext, tvOf, goingSalary, nextLimit, nextPayroll, roleOf, yearsLeft, nhlContract, type TradeContext } from './trades'
import { tradeValue, PRIME_START_NHL } from '../franchise/trade-value'
import { ageOnJuly1 } from '../franchise/retirement'
import { marketOfTeam } from '../franchise/cap'
import { nearHome } from '../franchise/regions'

export const CONTRACT_LIMIT = 35
type P = PoolPlayer & { pref?: string }

export type Reply = 'signed' | 'close' | 'apart' | 'insult'
export interface Offer { salary: number; years: number; reply: Reply }
export interface Traits { win: boolean; market?: 'Small' | 'Large'; home?: boolean; fans?: 'relaxed' | 'loud' }
export interface Expiring {
  name: string; team: string; where: 'NHL' | 'prospect'; role: 'F' | 'D' | 'G'; pos: string; age: number; ovr: number; ufa: boolean
  value: number; salary: number; market: number; ask: number; years: number; patience: number; traits: Traits; adjust: number
}
export interface ResignState {
  year: number
  signed: Record<string, { salary: number; years: number }>
  released: Record<string, true>
  offers: Record<string, Offer[]>          // by player (keyOf)
  used: Record<string, number>             // offers made, by team
  cpuDone: boolean
}
export const keyOf = (team: string, name: string) => `${team}|${name}`

// Stable random numbers for a player (the same on every load): [0, 1).
const rand = (s: string) => { let h = 2166136261; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619) } h ^= h >>> 15; h = Math.imul(h, 2246822507); h ^= h >>> 13; return ((h >>> 0) % 1000003) / 1000003 }
const round25k = (x: number) => Math.max(25000, Math.round(x / 25000) * 25000)

export const PATIENCE = ['', 'Not much', 'Some', 'Open to negotiation']
export const REPLY_TEXT: Record<Reply, string> = { signed: 'Signed', close: "We're close", apart: "We're still apart", insult: "That's not a serious offer" }

export function traitsOf(p: P, age: number): Traits {
  const id = `${p.name}|${p.bio?.born ?? ''}`, t: Traits = { win: age >= PRIME_START_NHL }
  if (rand(id + 'm') < 0.05) t.market = rand(id + 'ms') < 0.5 ? 'Small' : 'Large'
  const nat = String(p.bio?.nationality ?? '')
  if ((nat === 'USA' || nat === 'Canada' || nat === 'United States') && p.bio?.birthState && rand(id + 'h') < 0.05) t.home = true
  if (rand(id + 'f') < 0.05) t.fans = rand(id + 'fs') < 0.5 ? 'relaxed' : 'loud'
  return t
}

// The team's adjustment to his ask and his floor (a fraction: -0.1 is 10% less).
export function adjustment(f: Franchise, team: string, p: P, t: Traits): number {
  const m = marketOfTeam(f.name(team))
  let a = 0
  if (t.win) {
    const rows = f.standings().slice().sort((x, y) => (y.gp ? y.pts / y.gp : 0) - (x.gp ? x.pts / x.gp : 0))
    const i = rows.findIndex((r) => r.key === team), n = rows.length
    if (i >= 0 && i < n * 0.25) a -= 0.1
    else if (i >= n * 0.75) a += 0.1
  }
  if (t.market && m.market !== 'Medium') a += m.market === t.market ? -0.05 : 0.05
  if (t.home) { const h = nearHome(String(p.bio?.birthState ?? ''), m.region); a += h === 'home' ? -0.1 : h === 'near' ? -0.05 : 0.05 }
  if (t.fans) {
    const relaxed = m.fanbase === 'Laid back' || m.fanbase === 'Disengaged', loud = m.fanbase === 'Passionate' || m.fanbase === 'Hardcore'
    if (relaxed) a += t.fans === 'relaxed' ? -0.05 : 0.05
    if (loud) a += t.fans === 'loud' ? -0.05 : 0.05
  }
  return a
}

// The league's star line (the 100th-best trade value) and its median, for term.
export function valueScale(ctx: TradeContext): { median: number; star: number } {
  const f = ctx.f, vs: number[] = []
  for (const r of f.refs) for (const p of f.team(r.key).players as unknown as P[]) vs.push(tradeValue(tvOf(ctx, p as never, true), ctx.market).value)
  vs.sort((a, b) => b - a)
  return { median: vs[Math.floor(vs.length / 2)] ?? 0, star: vs[Math.min(99, vs.length - 1)] ?? 1 }
}

function termFor(age: number, ufa: boolean, s: number): number {
  const [lo, hi] = !ufa && age < 25 ? [2, 5] : age < 30 ? [3, 8] : age <= 32 ? [2, 4] : [1, 2]
  return Math.round(lo + s * (hi - lo))
}

// Whether a player's contract pays him in a season (or, with `after`, in any season after it).
const signedFor = (f: Franchise, p: P, season: string, after = false) => (p.bio?.contract?.years ?? []).some((y) => y.major > 0 && (after ? y.season > season : y.season === season))
export function expiringFor(ctx: TradeContext, team: string, scale = valueScale(ctx)): Expiring[] {
  const f = ctx.f, year = Number(f.structure.season.slice(0, 4)) + 1
  const out: Expiring[] = []
  const add = (p: P, where: Expiring['where']) => {
    // His deal ends this season: one season left, and it's this one (not a deal that starts next season).
    if (yearsLeft(f, p as never) !== 1 || !signedFor(f, p, f.structure.season)) return
    const ufa = ufaAtEnd(p.bio), v = tradeValue(tvOf(ctx, p as never, where === 'NHL'), ctx.market).value
    const s = Math.max(0, Math.min(1, (v - scale.median) / Math.max(1e-9, scale.star - scale.median)))
    const age = ageOnJuly1(p.bio?.born as string | undefined, p.bio?.age ?? 0, year)
    const id = `${year}|${p.name}|${p.bio?.born ?? ''}`
    const market = goingSalary(ctx, p as never) * (ufa ? 1 : 0.9)
    const traits = traitsOf(p, age), adjust = adjustment(f, team, p, traits)
    const ask = round25k(market * (1 + 0.25 * rand(id + 'ask')) * (1 + adjust))
    const r = rand(id + 'pat'), patience = r < 0.1 ? 1 : r < 0.2 ? 2 : 3
    out.push({ name: p.name, team, where, role: roleOf(p as never), pos: String(p.bio?.position ?? roleOf(p as never)), age, ovr: ctx.ovr(p as never), ufa, value: v, salary: Number(p.bio?.contract?.salary ?? 0), market, ask, years: termFor(age, ufa, s), patience, traits, adjust })
  }
  for (const p of f.team(team).players as unknown as P[]) add(p, 'NHL')
  // Prospects on NHL deals only: a junior, college or European club's contract ending isn't his NHL
  // team's to renew, and he stays on its list (Sean 2026-12-13).
  for (const p of (f.extra?.prospects[team] ?? []) as P[]) if (nhlContract(f, p as never, team)) add(p, 'prospect')
  return out.sort((a, b) => b.value - a.value)
}

// The least he'll take for a term (hidden): M x 85-115% (with the team's adjustment), never above his
// ask, plus 2.5% for each year away from the term he wants.
export function floorOf(f: Franchise, e: Expiring, years: number): number {
  const year = Number(f.structure.season.slice(0, 4)) + 1
  const base = Math.min(e.ask, e.market * (0.85 + 0.3 * rand(`${year}|${e.name}|floor`)) * (1 + e.adjust))
  return base * (1 + 0.025 * Math.abs(years - e.years))
}

// A team's offers for the period: 80% of its players' patience added up.
export const offerBudget = (list: Expiring[]) => Math.floor(0.8 * list.reduce((s, e) => s + e.patience, 0))
export const offersLeft = (r: ResignState, e: Expiring) => e.patience - (r.offers[keyOf(e.team, e.name)]?.length ?? 0)
// Still on the table: not signed, not let go, and patience left.
export const open = (r: ResignState, e: Expiring) => { const k = keyOf(e.team, e.name); return !r.signed[k] && !r.released[k] && offersLeft(r, e) > 0 }

// Next season's contracts for a team: signed past this season (roster and prospects, including
// prospects signed in the re-sign phase, whose deals start next season) plus re-signed.
export function contractsNext(f: Franchise, team: string, r: ResignState): number {
  let n = 0
  for (const p of f.team(team).players as unknown as P[]) if (signedFor(f, p, f.structure.season, true)) n++
  for (const p of (f.extra?.prospects[team] ?? []) as P[]) if (nhlContract(f, p as never, team) && signedFor(f, p, f.structure.season, true)) n++
  return n + Object.keys(r.signed).filter((k) => k.startsWith(`${team}|`)).length
}

const playerOf = (f: Franchise, team: string, name: string): P | undefined =>
  (f.team(team).players as unknown as P[]).find((p) => p.name === name) ?? ((f.extra?.prospects[team] ?? []) as P[]).find((p) => p.name === name)

// Next season's counted payroll with the team's re-signed deals (and one more, if given).
export function payrollWith(ctx: TradeContext, team: string, r: ResignState, extra?: { name: string; salary: number }): number {
  const more = Object.entries(r.signed).filter(([k]) => k.startsWith(`${team}|`)).map(([k, c]) => ({ p: playerOf(ctx.f, team, k.slice(team.length + 1))!, salary: c.salary })).filter((x) => x.p)
  if (extra) { const p = playerOf(ctx.f, team, extra.name); if (p) more.push({ p, salary: extra.salary }) }
  return nextPayroll(ctx, team, more as never)
}

// Whether a team may make this offer: offers left (its own and his), the contract limit, the cap.
export function canOffer(ctx: TradeContext, r: ResignState, e: Expiring, salary: number, budget: number): { ok: boolean; why?: string; over?: boolean } {
  if (!open(r, e)) return { ok: false, why: 'He\'s done negotiating.' }
  if ((r.used[e.team] ?? 0) >= budget) return { ok: false, why: 'You\'re out of offers for this period.' }
  if (contractsNext(ctx.f, e.team, r) >= CONTRACT_LIMIT) return { ok: false, why: `You're at the ${CONTRACT_LIMIT}-contract limit.` }
  const lim = nextLimit(ctx, e.team), after = payrollWith(ctx, e.team, r, { name: e.name, salary })
  if (after > lim.limit) return lim.kind === 'cap' ? { ok: false, why: 'That would put you over next season\'s cap.' } : { ok: true, over: true }
  return { ok: true }
}

// Makes an offer; his answer.
export function makeOffer(f: Franchise, r: ResignState, e: Expiring, salary: number, years: number): Reply {
  const k = keyOf(e.team, e.name), floor = floorOf(f, e, years)
  const reply: Reply = salary >= floor ? 'signed' : salary >= floor * 0.95 ? 'close' : salary >= floor * 0.85 ? 'apart' : 'insult'
  ;(r.offers[k] ??= []).push({ salary, years, reply })
  r.used[e.team] = (r.used[e.team] ?? 0) + 1
  if (reply === 'signed') r.signed[k] = { salary, years }
  return reply
}

export function startResign(f: Franchise): ResignState {
  return { year: Number(f.structure.season.slice(0, 4)) + 1, signed: {}, released: {}, offers: {}, used: {}, cpuDone: false }
}

// The CPU teams' negotiations: the players each wants, most valuable first; it opens at his market
// value x 90-105% for the term he wants, raises after each answer (close +4%, apart +10%, not serious
// +18%), and won't go past his ask (or what fits). Who's left unsigned becomes a free agent.
export function cpuResign(f: Franchise, game: GameConfig, r: ResignState, rnd: () => number = Math.random) {
  const ctx = tradeContext(f, game), scale = valueScale(ctx)
  for (const ref of f.refs) {
    if (ref.key === f.user.key) continue
    const list = expiringFor(ctx, ref.key, scale), budget = offerBudget(list)
    const ps = f.team(ref.key).players as unknown as P[]
    const kept: { role: 'F' | 'D' | 'G'; ovr: number }[] = ps.filter((p) => yearsLeft(f, p as never) >= 2).map((p) => ({ role: roleOf(p as never), ovr: ctx.ovr(p as never) }))
    const slots = { F: 13, D: 7, G: 3 }
    const wanted = (e: Expiring) => (!e.ufa && e.age < 25) || kept.filter((x) => x.role === e.role && x.ovr >= e.ovr).length < slots[e.role]
    for (const e of list) {
      const k = keyOf(e.team, e.name)
      if (!wanted(e)) { r.released[k] = true; continue }
      let salary = round25k(e.market * (1 + e.adjust) * (0.9 + 0.15 * rnd()))
      while (open(r, e)) {
        const can = canOffer(ctx, r, e, salary, budget)
        if (!can.ok || can.over) break
        const reply = makeOffer(f, r, e, salary, e.years)
        if (reply === 'signed') { kept.push({ role: e.role, ovr: e.ovr }); break }
        salary = Math.min(e.ask, round25k(salary * (reply === 'close' ? 1.04 : reply === 'apart' ? 1.1 : 1.18)))
      }
      if (!r.signed[k]) r.released[k] = true
    }
  }
  r.cpuDone = true
}
