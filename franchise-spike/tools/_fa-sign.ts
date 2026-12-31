// Signing free agents during the season, headless. Usage: tsx tools/_fa-sign.ts  (PRESET, USER_TEAM)
import fs from 'node:fs'
;(globalThis as any).fetch = async (u: string) => ({ json: async () => JSON.parse(fs.readFileSync(`public/${u}`, 'utf8')) })
const { Franchise } = await import('../src/app/franchise')
const { readLeague } = await import('../src/league-data')
const { NHL94_SNES } = await import('../../NOSE4Web Source/src/core/games')
const T = await import('../src/app/trades')
const S = await import('../src/app/nhl-fa-sign')
const { contractsNow } = await import('../src/app/nhl-prospect-sign')
const R = await import('../src/app/nhl-resign')
const FA = await import('../src/app/nhl-fa')
const D = await import('../src/app/nhl-draft')
const { startNhlOffseason } = await import('../src/app/nhl-offseason')
const { rolloverNhl } = await import('../src/app/nhl-rollover')
const dir = `public/presets/${process.env.PRESET ?? 'nhl-2026-27'}`
const league = readLeague({ name: 'league.json', bytes: fs.readFileSync(`${dir}/league.json`) } as any), structure = JSON.parse(fs.readFileSync(`${dir}/league_structure.json`, 'utf8'))
const me = process.env.USER_TEAM ?? 'MTL', game = NHL94_SNES as any
let f = Franchise.setup(league, structure, me)
const ok = (c: boolean, m: string) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) process.exitCode = 1 }
ok(!S.faSigningOpen(f), 'closed during set-up'); f.begin(me); ok(S.faSigningOpen(f), 'open in season')
const C = () => T.tradeContext(f, game)
const places = (n: string) => f.refs.flatMap((r) => [...f.team(r.key).players.filter((p) => p.name === n).map(() => `${r.key} roster`), ...(f.extra!.prospects[r.key] ?? []).filter((p) => p.name === n).map(() => `${r.key} prospect`)])
const pool = f.extra!.freeAgentPool, n0 = pool.length
for (const role of ['F', 'D', 'G']) console.log(role, pool.filter((p) => p.role === role).sort((a, b) => C().ovr(b as any) - C().ovr(a as any)).slice(0, 4).map((p) => `${p.name} ${C().ovr(p as any)} ${S.faSalary(C(), p) / 1e6}M (file ${(p.bio?.contract?.salary ?? 0) / 1e6}M)`).join(', '))
const lim = T.nowLimit(C(), me)
console.log('roster', f.team(me).players.length, 'contracts', contractsNow(f, me), 'payroll', T.payrollNow(C(), me) / 1e6, lim.kind, lim.limit / 1e6, '| can sign', pool.filter((p) => S.canSignFa(C(), p).ok).length, 'of', n0, '|', [...new Set(pool.map((p) => S.canSignFa(C(), p).why))].join(' / '))
const pick = pool.filter((p) => p.role !== 'G' && S.canSignFa(C(), p).ok)
ok(pick.length >= 2, 'someone can be signed'); const [a, b] = pick
const c0 = contractsNow(f, me)
console.log('sign a:', S.signFa(C(), a) ?? 'on the roster'); console.log('sign b:', S.signFa(C(), b) ?? 'on the roster')
ok(contractsNow(f, me) === c0 + 2, `contracts ${c0} -> ${contractsNow(f, me)}`)
ok(f.extra!.freeAgentPool.length === n0 - 2 && !S.canSignFa(C(), a).ok, 'out of the pool, not signable twice')
f = new Franchise(f.fileLeague, structure, JSON.parse(JSON.stringify(f.save)))
ok(places(a.name).length > 0, `after a save and load: ${places(a.name)}`)
if (f.calledUp(me).has(a.name)) { f.sendDown(me, a.name); ok(places(a.name).join() === `${me} prospect`, 'sent down'); ok(f.callUp(me, f.extra!.prospects[me].find((p) => p.name === a.name)!) === null, 'called up again') }
else { const up = [...f.team(me).players]; console.log('roster full at', up.length) }
// A trade with a called-up signing: he's in one place after it.
if (f.calledUp(me).has(a.name)) {
  ok(T.assetsOf(C(), me, me).filter((x) => x.label === a.name).length === 1, 'one trade asset')
  const other = f.refs.find((r) => r.key !== me)!.key
  T.makeTrade(C(), { a: me, b: other, fromA: [{ kind: 'player', team: me, name: a.name }], fromB: [] })
  ok(places(a.name).join() === `${other} roster`, `traded: ${places(a.name)}`)
  ok(places(b.name).length === 1, `teammate kept once: ${places(b.name)}`)
}
const settings = { wideRatings: false, periodSeconds: 300, penalties: true, era: { goals: 3.1, shots: 30, savePct: 0.9 } } as any
for (let i = 0; i < 600 && !f.seasonOver(); i++) { const ids = f.schedule.games.filter((g) => !f.result(g.id)).map((g) => g.id); if (!ids.length) { f.updatePlayoffs(); continue } f.simulate(ids, settings) }
ok(f.seasonOver() && !S.faSigningOpen(f), 'season over, signing closed')
const o = startNhlOffseason(f, game)
o.draft = D.startDraft(f); o.phase = 'draft'; D.simPicks(f, o.draft, true)
const r = (o.resign = R.startResign(f)); o.phase = 'resign'
const e = R.expiringFor(C(), me).filter((x) => x.name === b.name)
const ret = o.retired.some((x) => x.name === b.name)
ok(ret || e.length === 1, ret ? 'he retired' : 'up for a new deal once')
if (!ret) r.signed[R.keyOf(me, b.name)] = { salary: e[0].ask, years: 2 } as any
o.fa = FA.startFa(f, game, r); o.fa.done = true; o.phase = 'dev' as any
rolloverNhl(f, game)
ok(!f.save.faSignings && !f.save.signedFreeAgents, 'folded in at the rollover')
if (!ret) ok(places(b.name).length === 1, `next season: ${places(b.name)}`)
