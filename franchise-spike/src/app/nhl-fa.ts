// NHL free agency (Sean 2026-12-05), after re-signing: the players nobody re-signed and the free-agent
// pool, over 5 rounds (July 1-5).
//   Each round every team may make, raise or pull offers (a salary and a term); you: 3 new offers or
//   raises a round. You see each player's ask from you this round (askFrom) and whether your offer
//   leads, leads but is short of his ask, or is outbid (standing) (Sean 2026-12-13).
//   At the round's end each player takes his best offer if it clears his threshold,
//   else waits.
//   Threshold: market value (goingSalary) x 100-115% in round 1, 2.5% less each round after, never
//   below the least he'll take (market x 85-115%, as in re-signing).
//   An offer's worth to him: salary / (1 + adjustments): his traits (as in re-signing: winning, market,
//   home, crowd), 2.5% for each year away from his term, and his role, if he cares:
//     "Wants a starring role" (10% of players 70+): -5% on a team's 1st line / top pair / as its
//       starting goalie, +5% otherwise.
//     "Wants to be a regular lineup player" (10% of players 45-60): 0 in the lineup (12 F, 6 D, 2 G),
//       +10% out of it.
//   (His slot: by overall among the players that team has signed for next season.)
//   Limits: next season's cap (a budget only warns) and 35 contracts, with your open offers counted.
//   RFAs: offer-sheet compensation in the signing team's own picks, by the deal's average salary
//     against the league's average salary (today's table: 0.4x none, 0.6x a 3rd, 1.2x a 2nd, 1.8x a
//     1st and a 3rd, 2.4x a 1st, 2nd and 3rd, 3.0x two 1sts, a 2nd and a 3rd, above: four 1sts; the
//     next drafts in order); a team without them can't sign him. His old team may match.
//   CPU teams: 1-2 offers a round to the best players they can afford who'd fill a hole (short of 13 F /
//   7 D / 3 G next season) or make their lineup (top 12 F / 6 D / 2 G by overall), at his market value x 95-110% (adjusted as he sees them); outbid,
//   or still short (their offer from an earlier round didn't sign him), they raise when they can.
//   After round 5 (Sean 2026-12-05): an RFA still unsigned can be signed by his old team at his market
//   value, for the term he wants (CPU teams: those they want and can fit). Then the unsigned stay in
//   the pool; those over 28 in the bottom 25% retire.
import type { GameConfig } from '../../../NOSE4Web Source/src/core/games'
import type { Franchise } from './franchise'
import { ufaAtEnd, type PoolPlayer } from './bio'
import { tradeContext, goingSalary, nextLimit, nextPayroll, roleOf, yearsLeft, type TradeContext } from './trades'
import { traitsOf, adjustment, expiringFor, valueScale, contractsNext, CONTRACT_LIMIT, keyOf, type ResignState, type Traits } from './nhl-resign'
import { ageOnJuly1, quartile } from '../franchise/retirement'
import { rolesOf } from '../franchise/expansion'
import { roundPay } from '../franchise/trade-value'
import { behindCurtain } from '../franchise/iron-curtain'

type P = PoolPlayer & { pref?: string }
export const FA_ROUNDS = 5, USER_OFFERS = 3

export interface FaOffer { team: string; salary: number; years: number; round: number }
export interface FaPlayer {
  id: string; name: string; from: string; role: 'F' | 'D' | 'G'; pos: string; age: number; ovr: number; rfa: boolean
  market: number; years: number; traits: Traits; star?: boolean; regular?: boolean; high: number; low: number
}
export interface FaSigning { team: string; salary: number; years: number; round: number; picks: { year: number; round: number }[] }
export interface MatchCall { id: string; team: string; salary: number; years: number }   // an offer sheet for your RFA
export interface FaState {
  round: number; players: FaPlayer[]; offers: Record<string, FaOffer[]>; signed: Record<string, FaSigning>
  madeThisRound: number; pendingMatch?: MatchCall; resolving?: boolean; log: string[]; done: boolean; retired?: string[]
}

const rand = (s: string) => { let h = 2166136261; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619) } h ^= h >>> 15; h = Math.imul(h, 2246822507); h ^= h >>> 13; return ((h >>> 0) % 1000003) / 1000003 }
const idOf = (p: P) => `${p.name}|${p.bio?.born ?? ''}`

// Everyone up for grabs: the players whose deals ended and weren't re-signed, and the free-agent pool.
export function startFa(f: Franchise, game: GameConfig, r: ResignState): FaState {
  const ctx = tradeContext(f, game), year = r.year, scale = valueScale(ctx), out: FaPlayer[] = []
  const add = (p: P, from: string, ovr: number, rfa: boolean, years: number) => {
    const id = idOf(p), age = ageOnJuly1(p.bio?.born as string | undefined, p.bio?.age ?? 0, year)
    const market = goingSalary(ctx, p as never), traits = traitsOf(p, age)
    const low = market * (0.85 + 0.3 * rand(`${year}|${p.name}|floor`)), high = Math.max(low, market * (1 + 0.15 * rand(`${year}|${id}|fa`)))
    out.push({ id, name: p.name, from, role: roleOf(p as never), pos: String(p.bio?.position ?? roleOf(p as never)), age, ovr, rfa, market, years, traits,
      star: ovr >= 70 && rand(id + 'star') < 0.1 || undefined, regular: ovr >= 45 && ovr <= 60 && rand(id + 'reg') < 0.1 || undefined, high, low })
  }
  for (const ref of f.refs) for (const e of expiringFor(ctx, ref.key, scale)) {
    if (r.signed[keyOf(ref.key, e.name)]) continue
    const p = (f.team(ref.key).players as unknown as P[]).find((x) => x.name === e.name) ?? (f.extra?.prospects[ref.key] ?? []).find((x) => x.name === e.name)
    if (p) add(p as P, ref.key, e.ovr, !e.ufa, e.years)
  }
  // (Soviet-bloc players stay home until 1989-90: iron-curtain.ts.)
  for (const p of (f.extra?.freeAgentPool ?? []) as P[]) if (!behindCurtain(p, year)) add(p, '', ctx.ovr(p as never), false, Math.max(1, Math.min(3, 33 - (p.bio?.age ?? 30))))
  return { round: 1, players: out.sort((a, b) => b.market - a.market), offers: {}, signed: {}, madeThisRound: 0, log: [], done: false }
}

// His threshold this round.
export const thresholdOf = (fa: FaState, p: FaPlayer) => Math.max(p.low, p.high * (1 - 0.025 * (fa.round - 1)))

// Where he'd slot on a team next season: his place by overall among its players signed for it.
function slotOn(f: Franchise, ctx: TradeContext, fa: FaState, r: ResignState, team: string, p: FaPlayer): number {
  const t = f.team(team), roles = rolesOf(t)
  const ovrs: number[] = []
  t.players.forEach((q, i) => { const role = roles[i] === 'G' ? 'G' : roles[i] === 'D' ? 'D' : 'F'; if (role === p.role && (yearsLeft(f, q as never) >= 2 || r.signed[keyOf(team, q.name)])) ovrs.push(ctx.ovr(q as never)) })
  for (const x of fa.players) if (x.role === p.role && fa.signed[x.id]?.team === team) ovrs.push(x.ovr)
  return ovrs.filter((o) => o > p.ovr).length + 1
}
function roleAdjust(f: Franchise, ctx: TradeContext, fa: FaState, r: ResignState, team: string, p: FaPlayer): number {
  if (!p.star && !p.regular) return 0
  const slot = slotOn(f, ctx, fa, r, team, p)
  if (p.star) return slot <= (p.role === 'F' ? 3 : p.role === 'D' ? 2 : 1) ? -0.05 : 0.05
  return slot <= (p.role === 'F' ? 12 : p.role === 'D' ? 6 : 2) ? 0 : 0.1
}
// What an offer is worth to him.
export function worth(f: Franchise, ctx: TradeContext, fa: FaState, r: ResignState, p: FaPlayer, o: FaOffer, pl?: P): number {
  const adj = adjustment(f, o.team, (pl ?? { name: p.name, bio: {} }) as never, p.traits) + 0.025 * Math.abs(o.years - p.years) + roleAdjust(f, ctx, fa, r, o.team, p)
  return o.salary / (1 + adj)
}

// RFA compensation: the picks the signing team owes for an average salary.
export function compensation(avgSalary: number, leagueAvg: number): ('1' | '2' | '3')[] {
  const x = avgSalary / leagueAvg
  if (x <= 0.4) return []
  if (x <= 0.6) return ['3']
  if (x <= 1.2) return ['2']
  if (x <= 1.8) return ['1', '3']
  if (x <= 2.4) return ['1', '2', '3']
  if (x <= 3.0) return ['1', '1', '2', '3']
  return ['1', '1', '1', '1']
}
export function leagueAverageSalary(f: Franchise): number {
  const s: number[] = []
  for (const ref of f.refs) for (const p of f.team(ref.key).players as unknown as P[]) { const v = Number(p.bio?.contract?.salary ?? 0); if (v > 0) s.push(v) }
  return s.length ? s.reduce((a, b) => a + b, 0) / s.length : 1
}
// The team's own picks that would pay for him (the next drafts in order), or null if it lacks them.
export function compPicks(f: Franchise, team: string, need: ('1' | '2' | '3')[], taken: { year: number; round: number }[] = []): { year: number; round: number }[] | null {
  const own = (f.extra?.draftPicks ?? []).filter((d) => d.team === team && d.owner === team && !taken.some((t) => t.year === d.year && t.round === d.round)).sort((a, b) => a.year - b.year)
  const out: { year: number; round: number }[] = []
  for (const rd of need) {
    const pick = own.find((d) => d.round === Number(rd) && !out.some((o) => o.year === d.year && o.round === d.round))
    if (!pick) return null
    out.push({ year: pick.year, round: pick.round })
  }
  return out
}

const signedFor = (fa: FaState, team: string) => fa.players.filter((p) => fa.signed[p.id]?.team === team)
const openOffers = (fa: FaState, team: string) => Object.entries(fa.offers).flatMap(([id, os]) => fa.signed[id] ? [] : os.filter((o) => o.team === team).map((o) => ({ id, o })))
const playerById = (fa: FaState, id: string) => fa.players.find((p) => p.id === id)!

// Next season's payroll and contracts with a team's free-agent signings and open offers counted.
export function money(f: Franchise, ctx: TradeContext, fa: FaState, r: ResignState, team: string, extra?: { id: string; salary: number }) {
  const more: { p: P; salary: number }[] = []
  for (const [k, c] of Object.entries(r.signed)) if (k.startsWith(`${team}|`)) { const n = k.slice(team.length + 1); const p = (f.team(team).players as unknown as P[]).find((x) => x.name === n) ?? (f.extra?.prospects[team] ?? []).find((x) => x.name === n); if (p) more.push({ p: p as P, salary: c.salary }) }
  const fake = (x: FaPlayer, salary: number) => ({ p: { name: x.name, role: x.role, attributes: [], bio: { position: x.role === 'G' ? 'G' : x.role === 'D' ? 'D' : 'C' } } as unknown as P, salary, ovr: x.ovr })
  const rows = [...signedFor(fa, team).map((x) => fake(x, fa.signed[x.id].salary)), ...openOffers(fa, team).filter((x) => x.id !== extra?.id).map(({ id, o }) => fake(playerById(fa, id), o.salary))]
  if (extra) rows.push(fake(playerById(fa, extra.id), extra.salary))
  // FA rows: counted by overall like everyone else (nextPayroll ranks them; no lines yet).
  const ovr = new Map(rows.map((x) => [x.p, x.ovr]))
  const pay = nextPayroll({ ...ctx, ovr: (q: never) => ovr.get(q) ?? ctx.ovr(q) } as TradeContext, team, [...more, ...rows] as never)
  const contracts = contractsNext(f, team, r) + signedFor(fa, team).length + openOffers(fa, team).filter((x) => x.id !== extra?.id).length + (extra ? 1 : 0)
  return { pay, contracts, limit: nextLimit(ctx, team) }
}

export function canMake(f: Franchise, ctx: TradeContext, fa: FaState, r: ResignState, team: string, id: string, salary: number, years: number): { ok: boolean; why?: string; over?: boolean } {
  const p = playerById(fa, id)
  if (fa.done || fa.signed[id]) return { ok: false, why: 'He has signed.' }
  if (team === f.user.key && fa.madeThisRound >= USER_OFFERS) return { ok: false, why: `That's your ${USER_OFFERS} offers for this round.` }
  if (p.from === team && !p.rfa) { /* his old team can bid like anyone */ }
  const m = money(f, ctx, fa, r, team, { id, salary })
  if (m.contracts > CONTRACT_LIMIT) return { ok: false, why: `That would take you past ${CONTRACT_LIMIT} contracts.` }
  if (m.pay > m.limit.limit) { if (m.limit.kind === 'cap') return { ok: false, why: 'That would put you over next season\'s cap.' }; return { ok: true, over: true } }
  if (p.rfa && p.from !== team) {
    const need = compensation(salary, leagueAverageSalary(f))
    if (need.length && !compPicks(f, team, need)) return { ok: false, why: `As an RFA he'd cost ${need.map((x) => ({ 1: 'a 1st', 2: 'a 2nd', 3: 'a 3rd' })[x]).join(', ')} of your own picks, and you don't have them.` }
  }
  void years
  return { ok: true }
}

export function makeFaOffer(fa: FaState, team: string, id: string, salary: number, years: number, user: boolean) {
  const os = (fa.offers[id] ??= []), i = os.findIndex((o) => o.team === team)
  const o = { team, salary, years, round: fa.round }
  if (i >= 0) os[i] = o; else os.push(o)
  if (user) fa.madeThisRound++
}
export function pullFaOffer(fa: FaState, team: string, id: string) { fa.offers[id] = (fa.offers[id] ?? []).filter((o) => o.team !== team) }

// Whether a team's offer is the one he likes best right now.
export function leading(f: Franchise, ctx: TradeContext, fa: FaState, r: ResignState, id: string, team: string): boolean {
  const p = playerById(fa, id), os = fa.offers[id] ?? []
  const best = os.map((o) => ({ o, w: worth(f, ctx, fa, r, p, o) })).sort((a, b) => b.w - a.w)[0]
  return !!best && best.o.team === team
}

// Where a team's offer stands (Sean 2026-12-13: user offers never signed): 'leading' (his best
// offer and enough: he signs at the round's end unless outbid), 'short' (his best offer, but he
// wants more) or 'outbid'.
export function standing(f: Franchise, ctx: TradeContext, fa: FaState, r: ResignState, id: string, team: string): 'leading' | 'short' | 'outbid' {
  const p = playerById(fa, id), os = fa.offers[id] ?? []
  const best = os.map((o) => ({ o, w: worth(f, ctx, fa, r, p, o) })).sort((a, b) => b.w - a.w)[0]
  if (!best || best.o.team !== team) return 'outbid'
  return best.w >= thresholdOf(fa, p) ? 'leading' : 'short'
}

// His ask from a team this round (Sean 2026-12-13): the least it can offer at `years` that he'd
// take, i.e. his threshold as he sees that team (its traits, his role there, the term). Shown to
// you, and your offer's starting amount: the market value alone falls short of most players'
// thresholds, the more so with a team he marks down (a losing team when he wants to win...).
// He still takes the best offer, so a CPU team paying more can beat it.
export function askFrom(f: Franchise, ctx: TradeContext, fa: FaState, r: ResignState, p: FaPlayer, team: string, years = p.years): number {
  const seen = worth(f, ctx, fa, r, p, { team, salary: p.market, years, round: fa.round }) / p.market
  return roundPay(thresholdOf(fa, p) / seen, true)
}

// The CPU teams' offers for the round.
function cpuOffers(f: Franchise, ctx: TradeContext, fa: FaState, r: ResignState, rnd: () => number) {
  const counts = (team: string) => {
    const n = { F: 0, D: 0, G: 0 }, t = f.team(team), roles = rolesOf(t)
    t.players.forEach((q, i) => { if (yearsLeft(f, q as never) >= 2 || r.signed[keyOf(team, q.name)]) n[roles[i] === 'G' ? 'G' : roles[i] === 'D' ? 'D' : 'F']++ })
    for (const x of signedFor(fa, team)) n[x.role]++
    for (const { id } of openOffers(fa, team)) n[playerById(fa, id).role]++
    return n
  }
  const need = { F: 13, D: 7, G: 3 }
  for (const ref of f.refs) {
    const team = ref.key
    if (team === f.user.key) continue
    let made = 0
    // Outbid, or not enough (still his best offer from an earlier round, and he didn't sign): raise.
    for (const { id, o } of openOffers(fa, team)) {
      if (made >= 2) break
      if (leading(f, ctx, fa, r, id, team) && o.round === fa.round) continue
      const salary = roundPay(o.salary * (1.05 + 0.05 * rnd()))
      if (canMake(f, ctx, fa, r, team, id, salary, o.years).ok && !canMake(f, ctx, fa, r, team, id, salary, o.years).over) { makeFaOffer(fa, team, id, salary, o.years, false); made++ }
      else pullFaOffer(fa, team, id)
    }
    // Holes and upgrades: one of the 5 best players it wants and can afford, at random, skipping
    // players with 3 offers already.
    const n = counts(team), cap = 1 + Math.round(rnd())
    for (let tries = 0; made < cap && tries < 4; tries++) {
      const free = (p: FaPlayer) => !fa.signed[p.id] && !(fa.offers[p.id] ?? []).some((o) => o.team === team)
      const fits = (p: FaPlayer) => n[p.role] < need[p.role] || slotOn(f, ctx, fa, r, team, p) <= (p.role === 'F' ? 12 : p.role === 'D' ? 6 : 2)
      // Its own departed players first, if it still wants them (under 25, or they'd make its lineup).
      const own = fa.players.find((p) => p.from === team && free(p) && (p.age < 25 || fits(p)))
      const cands = own ? [own] : fa.players.filter((p) => free(p) && (fa.offers[p.id] ?? []).length < 3 && fits(p)).slice(0, 5)
      if (!cands.length) break
      const p = cands[Math.floor(rnd() * cands.length)]
      const adj = adjustment(f, team, { name: p.name, bio: {} } as never, p.traits)
      const salary = roundPay(p.market * (1 + adj) * (0.95 + 0.15 * rnd()))
      const can = canMake(f, ctx, fa, r, team, p.id, salary, p.years)
      if (!can.ok || can.over) continue
      makeFaOffer(fa, team, p.id, salary, p.years, false); made++; n[p.role]++
    }
  }
}

// Signs him (the picks change hands for an RFA).
function sign(f: Franchise, fa: FaState, p: FaPlayer, o: FaOffer) {
  let picks: { year: number; round: number }[] = []
  if (p.rfa && p.from && p.from !== o.team) {
    picks = compPicks(f, o.team, compensation(o.salary, leagueAverageSalary(f))) ?? []
    const owners = (f.save.pickOwners ??= {})
    for (const k of picks) owners[`${k.year}-${k.round}-${o.team}`] = p.from
  }
  fa.signed[p.id] = { team: o.team, salary: o.salary, years: o.years, round: fa.round, picks }
  fa.log.push(`${p.name} signs with ${o.team}: ${o.salary} x ${o.years}${picks.length ? ` (${p.from} gets ${picks.map((x) => `${x.year} round ${x.round}`).join(', ')})` : ''}`)
}

// Ends the round: the CPU's offers, then each player's choice (an RFA's old team may match: the
// user is asked; a CPU team matches when it wants him and can fit him). Returns false if it's
// waiting on the user's match call.
export function endRound(f: Franchise, game: GameConfig, fa: FaState, r: ResignState, rnd: () => number = Math.random): boolean {
  const ctx = tradeContext(f, game)
  if (!fa.resolving) { cpuOffers(f, ctx, fa, r, rnd); fa.resolving = true }
  for (const p of fa.players) {
    if (fa.signed[p.id]) continue
    const os = (fa.offers[p.id] ?? []).map((o) => ({ o, w: worth(f, ctx, fa, r, p, o) })).sort((a, b) => b.w - a.w)
    const best = os[0]
    if (!best || best.w < thresholdOf(fa, p)) continue
    if (p.rfa && p.from && p.from !== best.o.team) {
      if (p.from === f.user.key) {
        if (fa.pendingMatch?.id === p.id) continue
        fa.pendingMatch = { id: p.id, team: best.o.team, salary: best.o.salary, years: best.o.years }
        return false
      }
      const m = money(f, ctx, fa, r, p.from, { id: p.id, salary: best.o.salary })
      // It matches a player it wants (as in re-signing: under 25, or he'd be in its top 13 F / 7 D / 3 G).
      const wanted = p.age < 25 || slotOn(f, ctx, fa, r, p.from, p) <= (p.role === 'F' ? 13 : p.role === 'D' ? 7 : 3)
      if (wanted && m.pay <= m.limit.limit && m.contracts <= CONTRACT_LIMIT) { sign(f, fa, p, { ...best.o, team: p.from }); fa.log[fa.log.length - 1] += ' (matched)'; continue }
    }
    sign(f, fa, p, best.o)
  }
  nextRound(f, fa)
  return true
}
// Your answer to an offer sheet for your RFA.
export function answerMatch(f: Franchise, fa: FaState, match: boolean) {
  const m = fa.pendingMatch
  if (!m) return
  const p = playerById(fa, m.id)
  sign(f, fa, p, { team: match ? f.user.key : m.team, salary: m.salary, years: m.years, round: fa.round })
  if (match) fa.log[fa.log.length - 1] += ' (matched)'
  fa.pendingMatch = undefined
}
function nextRound(f: Franchise, fa: FaState) {
  fa.madeThisRound = 0; fa.resolving = false
  if (fa.round >= FA_ROUNDS) { fa.done = true; return }
  fa.round++
  void f
}

// After the last round, an unsigned RFA's old team may sign him at his market value.
export function canSignRfa(f: Franchise, ctx: TradeContext, fa: FaState, r: ResignState, p: FaPlayer): { ok: boolean; why?: string; over?: boolean } {
  if (!fa.done || fa.signed[p.id] || !p.rfa || !p.from) return { ok: false, why: 'He isn\'t available.' }
  const salary = roundPay(p.market), m = money(f, ctx, fa, r, p.from, { id: p.id, salary })
  if (m.contracts > CONTRACT_LIMIT) return { ok: false, why: `That would take you past ${CONTRACT_LIMIT} contracts.` }
  if (m.pay > m.limit.limit) return m.limit.kind === 'cap' ? { ok: false, why: 'That would put you over next season\'s cap.' } : { ok: true, over: true }
  return { ok: true }
}
export function signRfa(f: Franchise, fa: FaState, p: FaPlayer) {
  fa.signed[p.id] = { team: p.from, salary: roundPay(p.market), years: p.years, round: FA_ROUNDS + 1, picks: [] }
  fa.log.push(`${p.name} re-signs with ${p.from} at his market value: ${roundPay(p.market)} x ${p.years}`)
}

// After the last round: the CPU teams sign their unsigned RFAs they want (under 25, or he'd make the
// top 13 F / 7 D / 3 G) and can fit; then the unsigned over 28 in the bottom 25% of overall retire.
export function finishFa(f: Franchise, game: GameConfig, fa: FaState, r?: ResignState) {
  const ctx = tradeContext(f, game), sk: number[] = [], gk: number[] = []
  if (r) for (const p of fa.players) {
    if (fa.signed[p.id] || !p.rfa || !p.from || p.from === f.user.key) continue
    const wanted = p.age < 25 || slotOn(f, ctx, fa, r, p.from, p) <= (p.role === 'F' ? 13 : p.role === 'D' ? 7 : 3)
    const can = canSignRfa(f, ctx, fa, r, p)
    if (wanted && can.ok && !can.over) signRfa(f, fa, p)
  }
  for (const ref of f.refs) { const t = f.team(ref.key), roles = rolesOf(t); t.players.forEach((q, i) => (roles[i] === 'G' ? gk : sk).push(ctx.ovr(q as never))) }
  const q = { s: quartile(sk), g: quartile(gk) }
  fa.retired = fa.players.filter((p) => !fa.signed[p.id] && p.age > 28 && p.ovr < (p.role === 'G' ? q.g : q.s)).map((p) => p.id)
}

export { ufaAtEnd }
