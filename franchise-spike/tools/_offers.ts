// CPU trade offers to the user across a season, headless (NHL 2026-27, you: MTL). Usage: tsx tools/_offers.ts
// With ACCEPT=1, accepts every other offer that still stands, to check the trades go through.
import fs from 'node:fs'
;(globalThis as any).fetch = async (u: string) => ({ json: async () => JSON.parse(fs.readFileSync(`public/${u}`, 'utf8')) })
const { Franchise } = await import('../src/app/franchise')
const { readLeague } = await import('../src/league-data')
const { NHL94_SNES } = await import('../../NOSE4Web Source/src/core/games')
const T = await import('../src/app/trades')
const dir = `public/presets/${process.env.PRESET ?? 'nhl-2026-27'}`
const league = readLeague({ name: 'league.json', bytes: fs.readFileSync(`${dir}/league.json`) } as any), structure = JSON.parse(fs.readFileSync(`${dir}/league_structure.json`, 'utf8'))
const me = process.env.USER_TEAM ?? 'MTL'
const f = Franchise.setup(league, structure, me); f.begin(me)
const settings = { wideRatings: false, periodSeconds: 300, penalties: true, era: { goals: 3.1, shots: 30, savePct: 0.9 } } as any
const game = NHL94_SNES as any, seen = new Map<string, any>(), name = (a: any) => (a.kind === 'pick' ? `${a.year} R${a.round} (${a.team})` : a.name)
let accepted = 0, n = 0
const t0 = performance.now()
for (let i = 0; i < 400 && !f.regularSeasonOver(); i++) {
  f.advanceDay(settings, true); T.rollCpuTrades(f, game)
  for (const o of f.save.offers ?? []) if (!seen.has(o.id)) {
    seen.set(o.id, o)
    const ctx = T.tradeContext(f, game), e = T.evaluate(ctx, T.offerDeal(f, o))
    console.log(` ${o.date} ${o.kind} ${o.team}: you give ${o.fromUser.map(name).join(', ')} | get ${o.toUser.map(name).join(', ')} | your net ${e.A.net.toFixed(2)}, theirs ${e.B.net.toFixed(2)} (exp ${o.expires})`)
    if (process.env.ACCEPT && n++ % 2 === 0 && T.offerStands(ctx, o)) { T.makeTrade(ctx, T.offerDeal(f, o)); f.save.offers = f.save.offers!.filter((x) => x.id !== o.id); accepted++ }
  }
}
const byMonth: Record<string, number> = {}
for (const o of seen.values()) byMonth[o.date.slice(0, 7)] = (byMonth[o.date.slice(0, 7)] ?? 0) + 1
console.log(`${seen.size} offers (${accepted} accepted), ${(f.save.trades ?? []).length} trades by ${f.today} (${((performance.now() - t0) / 1000).toFixed(1)}s), deadline ${T.tradeDeadline(f)}`)
console.log(JSON.stringify(byMonth), 'open now:', (f.save.offers ?? []).length)
const t = f.team(me).players as any[]; console.log(`${me} roster`, t.length)
