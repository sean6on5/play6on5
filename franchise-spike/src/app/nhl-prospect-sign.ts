// Signing prospects (Sean 2026-12-13): a team's prospects with no NHL contract (drafted players whose
// rights it holds, in junior, college or Europe) can be signed by it in the re-sign phase after the draft, or any time during the
// season (Players > Prospects).
//   The deal: an entry-level contract, the app's own (trade-value.ts: the league minimum x 1.3, as
//     Market.elc), for the CBA's entry-level term by age (on July 1 of its first season): 18-21
//     3 seasons, 22-23 2, 24 and up 1. He's a restricted free agent at its end.
//   Starts: this season during the season; next season in the re-sign phase.
//   Limits, as in re-signing: 35 contracts; the cap (a budget only warns) on the counted payroll with
//     him in it (counted as the roster is: the best 12 F, 6 D, 2 G, so a depth prospect rarely counts).
//   Once signed he plays for his organization's AHL club (where its other AHL prospects play), so he
//     can be called up like them.
// Unsigned prospects stay on their team's list (no rights expiry is applied yet), signed or not.
import type { Franchise } from './franchise'
import type { PoolPlayer } from './bio'
import { yearsLeft, nhlContract, nextLimit, nowLimit, payrollNow, type TradeContext } from './trades'
import { contractsNext, payrollWith, CONTRACT_LIMIT, type ResignState } from './nhl-resign'
import { ageOnJuly1 } from '../franchise/retirement'
import { roundPay } from '../franchise/trade-value'
import { behindCurtain, curtainWhy } from '../franchise/iron-curtain'

type Contract = NonNullable<PoolPlayer['bio']['contract']>
export interface ElcTerms { salary: number; years: number; first: number }   // first: the first season's start year

const seasonStart = (f: Franchise) => Number(f.structure.season.slice(0, 4))
const seasonName = (y: number) => `${y}-${String(y + 1).slice(2)}`

// The team's prospects with no NHL contract (their rights only; a junior, college or European club's
// contract doesn't count: trades.ts nhlContract).
export function unsignedProspects(f: Franchise, team: string): PoolPlayer[] {
  const onRoster = new Set(f.team(team).players.map((p) => p.name))
  return ((f.extra?.prospects[team] ?? []) as PoolPlayer[]).filter((p) => !onRoster.has(p.name) && isUnsigned(f, p, team))
}
export const isUnsigned = (f: Franchise, p: PoolPlayer, team: string) => !nhlContract(f, p as never, team)

// The CBA's entry-level term by age.
export const elcYears = (age: number) => (age <= 21 ? 3 : age <= 23 ? 2 : 1)

// What he signs for: in the off-season (`offseason`) from next season, else from this one.
export function elcTerms(ctx: TradeContext, p: PoolPlayer, offseason: boolean): ElcTerms {
  const first = seasonStart(ctx.f) + (offseason ? 1 : 0)
  const age = ageOnJuly1(p.bio?.born as string | undefined, p.bio?.age ?? 0, first)
  return { salary: ctx.market.elc, years: elcYears(age), first }
}

// Contracts a team holds this season: its roster's and its prospects' (each player once).
export function contractsNow(f: Franchise, team: string): number {
  const seen = new Set<string>()
  for (const p of f.team(team).players) if (yearsLeft(f, p as never) >= 1) seen.add(p.name)
  for (const p of (f.extra?.prospects[team] ?? []) as PoolPlayer[]) if (nhlContract(f, p as never, team) && yearsLeft(f, p as never) >= 1) seen.add(p.name)
  return seen.size
}

// Whether the team may sign him now. `r`: the re-sign phase's state (next season's contracts and
// payroll, with its re-signings); none: during the season (this season's).
export function canSignProspect(ctx: TradeContext, team: string, p: PoolPlayer, r?: ResignState): { ok: boolean; why?: string; over?: boolean } {
  const f = ctx.f
  if (!isUnsigned(f, p, team)) return { ok: false, why: `${p.name} is already signed.` }
  if (!((f.extra?.prospects[team] ?? []) as PoolPlayer[]).some((x) => x.name === p.name)) return { ok: false, why: `Your team doesn't hold ${p.name}'s rights.` }
  const t = elcTerms(ctx, p, !!r)
  if (behindCurtain(p, t.first)) return { ok: false, why: curtainWhy(p.name) }
  if ((r ? contractsNext(f, team, r) : contractsNow(f, team)) >= CONTRACT_LIMIT) return { ok: false, why: `You're at the ${CONTRACT_LIMIT}-contract limit.` }
  const lim = r ? nextLimit(ctx, team) : nowLimit(ctx, team)
  const pay = r ? payrollWith(ctx, team, r, { name: p.name, salary: t.salary }) : payrollNow(ctx, team, [{ p: p as never, salary: t.salary }])
  if (pay > lim.limit) return lim.kind === 'cap' ? { ok: false, why: `That would put you over ${r ? 'next season\'s' : 'the'} cap.` } : { ok: true, over: true }
  return { ok: true }
}

// His organization's AHL club: where most of its AHL prospects play.
export function clubOf(f: Franchise, team: string): string {
  const n = new Map<string, number>()
  for (const p of (f.extra?.prospects[team] ?? []) as PoolPlayer[]) if (p.bio?.league === 'AHL' && p.bio.team) n.set(p.bio.team, (n.get(p.bio.team) ?? 0) + 1)
  return [...n.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? team
}

// Signs him (kept in the save; Franchise.extra lays it over his biography).
export function signProspect(ctx: TradeContext, team: string, p: PoolPlayer, offseason: boolean): ElcTerms {
  const f = ctx.f, t = elcTerms(ctx, p, offseason)
  const contract: Contract = { team, salary: t.salary, years: Array.from({ length: t.years }, (_, i) => ({ season: seasonName(t.first + i), major: t.salary, minor: roundPay(t.salary * 0.085) })), elc: true, ufa: false, ntc: false, nmc: false }
  ;(f.save.prospectContracts ??= {})[p.name] = { team, contract, league: 'AHL', club: clubOf(f, team), date: f.today }
  return t
}
