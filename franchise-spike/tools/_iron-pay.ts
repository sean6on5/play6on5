// The Iron Curtain and early-era salaries, headless: a season, then its re-signing and free agency.
// Usage: PRESET=nhl-1985-86 tsx tools/_iron-pay.ts
import fs from 'node:fs'
;(globalThis as any).fetch = async (u: string) => ({ json: async () => JSON.parse(fs.readFileSync(`public/${u}`, 'utf8')) })
const { Franchise } = await import('../src/app/franchise')
const { readLeague } = await import('../src/league-data')
const { NHL94_SNES } = await import('../../NOSE4Web Source/src/core/games')
const T = await import('../src/app/trades'), S = await import('../src/app/nhl-fa-sign'), P = await import('../src/app/nhl-prospect-sign')
const R = await import('../src/app/nhl-resign'), FA = await import('../src/app/nhl-fa'), D = await import('../src/app/nhl-draft')
const { startNhlOffseason } = await import('../src/app/nhl-offseason'), { rolloverNhl } = await import('../src/app/nhl-rollover')
const { behindCurtain } = await import('../src/franchise/iron-curtain'), { money, parseMoney } = await import('../src/app/bio')
const preset = process.env.PRESET ?? 'nhl-1985-86', dir = `public/presets/${preset}`, me = process.env.USER_TEAM ?? 'MTL', game = NHL94_SNES as any
const f = Franchise.setup(readLeague({ name: 'league.json', bytes: fs.readFileSync(`${dir}/league.json`) } as any), JSON.parse(fs.readFileSync(`${dir}/league_structure.json`, 'utf8')), me); f.begin(me)
const ok = (c: boolean, m: string) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) process.exitCode = 1 }
const y = Number(f.structure.season.slice(0, 4)), C = () => T.tradeContext(f, game), pool = f.extra!.freeAgentPool
const held = pool.filter((p) => behindCurtain(p, y))
console.log(preset, 'pool', pool.length, 'held', held.length, held.slice(0, 5).map((p) => p.name).join(', '), '| elc', money(C().market.elc), 'min', money(C().market.min))
ok(held.every((p) => !S.canSignFa(C(), p).ok), `held can't sign: ${held[0] ? S.canSignFa(C(), held[0]).why : '-'}`)
const hp = f.refs.flatMap((r) => (f.extra!.prospects[r.key] ?? []).filter((p) => behindCurtain(p, y) && P.isUnsigned(f, p, r.key)).map((p) => [r.key, p] as const))
ok(hp.every(([k, p]) => !P.canSignProspect(C(), k, p).ok), `held prospects ${hp.length} can't sign`)
const settings = { wideRatings: false, periodSeconds: 300, penalties: true, era: { goals: 3.1, shots: 30, savePct: 0.9 } } as any
for (let i = 0; i < 600 && !f.seasonOver(); i++) { const ids = f.schedule.games.filter((g) => !f.result(g.id)).map((g) => g.id); if (!ids.length) { f.updatePlayoffs(); continue } f.simulate(ids, settings) }
const o = startNhlOffseason(f, game); o.draft = D.startDraft(f); o.phase = 'draft'; D.simPicks(f, o.draft, true)
const r = (o.resign = R.startResign(f)); o.phase = 'resign'
const ex = R.expiringFor(C(), me)
console.log('your asks', ex.slice(0, 5).map((e) => `${e.name} ${e.ovr} now ${money(e.salary)} asks ${money(e.ask)}`).join(', '), '| limit', money(T.nextLimit(C(), me).limit))
R.cpuResign(f, game, r)
const cpu = f.refs.filter((x) => x.key !== me).flatMap((x) => R.expiringFor(C(), x.key)), kept = cpu.filter((e) => r.signed[R.keyOf(e.team, e.name)]).length
console.log(`CPU re-signed ${kept} of ${cpu.length}`); ok(cpu.length === 0 || kept > 0, 'CPU teams re-sign')
const fa = (o.fa = FA.startFa(f, game, r)); o.phase = 'fa'
const nat = (n: string) => pool.find((p) => p.name === n)
ok(!fa.players.some((p) => { const q = nat(p.name); return q && behindCurtain(q, r.year) }), 'none held in free agency')
if (y === 1988) ok(fa.players.some((p) => p.name === 'Sergei Makarov'), 'Makarov is in the 1989 free agency')
const top = fa.players[0], ask = FA.askFrom(f, C(), fa, r, top, me)
console.log('top', fa.players.slice(0, 4).map((p) => `${p.name} ${p.ovr} ${money(p.market)}`).join(', '), '| asks you', money(ask))
FA.makeFaOffer(fa, me, top.id, parseMoney(money(ask)), top.years, true)
ok(FA.standing(f, C(), fa, r, top.id, me) !== 'short', 'the ask as shown is enough')
for (let i = 0; i < 40 && !fa.done; i++) { if (!FA.endRound(f, game, fa, r)) FA.answerMatch(f, fa, true) }
FA.finishFa(f, game, fa, r)
const signed = Object.values(fa.signed); ok(signed.length > 0, `${signed.length} signed, pay ${money(Math.min(...signed.map((s) => s.salary)))} to ${money(Math.max(...signed.map((s) => s.salary)))}`)
rolloverNhl(f, game)
const bad = f.refs.flatMap((x) => (f.team(x.key).players as any[]).filter((p) => behindCurtain(p, r.year)).map((p) => `${x.key} ${p.name}`))
ok(!bad.length, `none held on a roster next season ${bad}`)
ok(held.length === 0 || f.save.nhlExtra!.freeAgentPool.some((p) => held.some((h) => h.name === p.name)), 'the held stay in the pool')
