// Signing free agents during the season (Sean 2026-12-31): your team can sign anyone in the free-agent
// pool (Players > Free agents) from the season's start until the regular season ends.
//   The deal: the rest of this season at his market value (what his point shares go for in this league
//     now, as in the off-season's free agency but at this season's prices), never below the league
//     minimum. No negotiation. It ends with the season, so he's in your re-sign phase after it.
//   Limits, as in signing a prospect: 35 contracts; the cap (a budget only warns).
//   He's kept with your prospects as one of your AHL club's players, so he can be called up and sent
//     down like them; signing calls him up right away when the roster has room for him.
import type { Franchise } from './franchise'
import type { PoolPlayer } from './bio'
import { nowLimit, payrollNow, roleOf, type TradeContext } from './trades'
import { behindCurtain, curtainWhy } from '../franchise/iron-curtain'
import { psFor, roundPay, salaryFor } from '../franchise/trade-value'
import { CONTRACT_LIMIT } from './nhl-resign'
import { clubOf, contractsNow } from './nhl-prospect-sign'

export const faSigningOpen = (f: Franchise) => !f.isCollege && !f.settingUp && !f.regularSeasonOver()

export function faSalary(ctx: TradeContext, p: PoolPlayer): number {
  const s = salaryFor(psFor(ctx.ovr(p as never), roleOf(p as never)), ctx.market)
  return Math.max(ctx.market.min, roundPay(s))
}

export function canSignFa(ctx: TradeContext, p: PoolPlayer): { ok: boolean; why?: string; over?: boolean } {
  const f = ctx.f, me = f.user.key
  if (!faSigningOpen(f)) return { ok: false, why: 'Free agents can be signed until the regular season ends.' }
  if (!(f.extra?.freeAgentPool ?? []).some((x) => x.name === p.name)) return { ok: false, why: `${p.name} is no longer a free agent.` }
  if (behindCurtain(p, Number(f.structure.season.slice(0, 4)))) return { ok: false, why: curtainWhy(p.name) }
  if (contractsNow(f, me) >= CONTRACT_LIMIT) return { ok: false, why: `You're at the ${CONTRACT_LIMIT}-contract limit.` }
  const lim = nowLimit(ctx, me), pay = payrollNow(ctx, me, [{ p: p as never, salary: faSalary(ctx, p) }])
  if (pay > lim.limit) return lim.kind === 'cap' ? { ok: false, why: 'That would put you over the cap.' } : { ok: true, over: true }
  return { ok: true }
}

// Signs him. Returns why he couldn't go straight onto the roster (he's with the AHL club), or null.
export function signFa(ctx: TradeContext, p: PoolPlayer): string | null {
  const f = ctx.f, me = f.user.key, salary = faSalary(ctx, p)
  const contract = { team: me, salary, years: [{ season: f.structure.season, major: salary, minor: -1 }], elc: false, ufa: true, ntc: false, nmc: false }
  const signed = { ...structuredClone(p), bio: { ...structuredClone(p.bio), contract, league: 'AHL', team: clubOf(f, me) } } as PoolPlayer
  ;(f.save.signedFreeAgents ??= {})[p.name] = me
  ;((f.save.faSignings ??= {})[me] ??= []).push(signed)
  return f.callUp(me, signed)
}
