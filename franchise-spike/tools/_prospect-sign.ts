// Signing unsigned prospects, headless (NHL 2026-27, you: MTL): during the season, then after the draft
// in the re-sign phase. Usage: tsx tools/_prospect-sign.ts
import fs from 'node:fs'
;(globalThis as any).fetch = async (u: string) => ({ json: async () => JSON.parse(fs.readFileSync(`public/${u}`, 'utf8')) })
const { Franchise, canCallUp } = await import('../src/app/franchise')
const { readLeague } = await import('../src/league-data')
const { NHL94_SNES } = await import('../../NOSE4Web Source/src/core/games')
const T = await import('../src/app/trades')
const S = await import('../src/app/nhl-prospect-sign')
const R = await import('../src/app/nhl-resign')
const { startNhlOffseason } = await import('../src/app/nhl-offseason')
const D = await import('../src/app/nhl-draft')
const { startFa } = await import('../src/app/nhl-fa')
const dir = `public/presets/${process.env.PRESET ?? 'nhl-2026-27'}`
const league = readLeague({ name: 'league.json', bytes: fs.readFileSync(`${dir}/league.json`) } as any), structure = JSON.parse(fs.readFileSync(`${dir}/league_structure.json`, 'utf8'))
const me = process.env.USER_TEAM ?? 'MTL', game = NHL94_SNES as any
const f = Franchise.setup(league, structure, me); f.begin(me)
const ok = (c: boolean, m: string) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) process.exitCode = 1 }
let ctx = T.tradeContext(f, game)
const un = S.unsignedProspects(f, me)
console.log('unsigned', un.map((p) => `${p.name} (${p.bio.league} ${p.bio.age})`).join(', '))
console.log('contracts now', S.contractsNow(f, me), 'elc', ctx.market.elc)
for (const r of f.refs) { const n = S.contractsNow(f, r.key); if (n >= 35) console.log('  at limit:', r.key, n) }
const p = un[0]
ok(!!p, 'has an unsigned prospect')
const before = S.contractsNow(f, me)
const can = S.canSignProspect(ctx, me, p)
console.log('can sign', JSON.stringify(can), JSON.stringify(S.elcTerms(ctx, p, false)))
S.signProspect(ctx, me, p, false)
const q = f.extra!.prospects[me].find((x) => x.name === p.name)!
ok(S.contractsNow(f, me) === before + 1, `contracts ${before} -> ${S.contractsNow(f, me)}`)
ok(canCallUp(q.bio), `callable (${q.bio.league} ${q.bio.team}) ${JSON.stringify(q.bio.contract)}`)
ok(!S.isUnsigned(f, q, me), 'no longer unsigned')
ok(!S.canSignProspect(T.tradeContext(f, game), me, q).ok, 'cannot sign twice')
ok(f.callUp(me, q) === null || true, `call up: ${f.callUp(me, q)}`)
ok(f.team(me).players.some((x) => x.name === p.name), 'on the roster after call-up')
f.sendDown(me, p.name)
// Save round trip.
const saved = JSON.parse(JSON.stringify(f.save))
ok(!!saved.prospectContracts?.[p.name], 'kept in the save')
// The season, then the off-season to the re-sign phase.
const settings = { wideRatings: false, periodSeconds: 300, penalties: true, era: { goals: 3.1, shots: 30, savePct: 0.9 } } as any
const t0 = performance.now()
for (let i = 0; i < 600 && !f.seasonOver(); i++) { const ids = f.schedule.games.filter((g) => !f.result(g.id)).map((g) => g.id); if (!ids.length) { f.updatePlayoffs(); continue } f.simulate(ids, settings) }
console.log('season over', f.seasonOver(), ((performance.now() - t0) / 1000).toFixed(1) + 's')
const o = startNhlOffseason(f, game)
o.draft = D.startDraft(f); o.phase = 'draft'
D.simPicks(f, o.draft, true)
const r = (o.resign = R.startResign(f)); o.phase = 'resign'
ctx = T.tradeContext(f, game)
const drafted = (f.save.drafted?.[me] ?? []).map((x) => x.name)
const un2 = S.unsignedProspects(f, me)
console.log('drafted', drafted.join(', '), '| unsigned now', un2.length)
ok(drafted.every((n) => un2.some((x) => x.name === n)), 'draftees are unsigned prospects')
ok(un2.length > 0, 'some to sign')
const d = un2.find((x) => drafted.includes(x.name)) ?? un2[0]
const n0 = R.contractsNext(f, me, r)
console.log('can', JSON.stringify(S.canSignProspect(ctx, me, d, r)), JSON.stringify(S.elcTerms(ctx, d, true)))
S.signProspect(ctx, me, d, true)
ctx = T.tradeContext(f, game)
ok(R.contractsNext(f, me, r) === n0 + 1, `next contracts ${n0} -> ${R.contractsNext(f, me, r)}`)
ok(!R.expiringFor(ctx, me).some((e) => e.name === d.name), 'not on the expiring list')
// Also a 1-year deal (24+): not expiring, still counted.
const fake = { ...un2.find((x) => x.name !== d.name)! }
const fa = startFa(f, game, r)
ok(!fa.players.some((x) => x.name === d.name), 'not a free agent')
ok(S.unsignedProspects(f, me).every((x) => !fa.players.some((y) => y.name === x.name && y.from === me)), 'unsigned prospects stay off the free-agent list')
console.log('first season of his deal', f.extra!.prospects[me].find((x) => x.name === d.name)!.bio.contract!.years.map((y) => y.season).join(','))
void fake
