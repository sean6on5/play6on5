// Trades, headless: NHL 2026-27, Montreal (you) and Detroit. Usage: tsx tools/_trades.ts
import fs from 'node:fs'
;(globalThis as any).fetch = async (u: string) => ({ json: async () => JSON.parse(fs.readFileSync(`public/${u}`, 'utf8')) })
const { Franchise } = await import('../src/app/franchise')
const { readLeague } = await import('../src/league-data')
const { NHL94_SNES } = await import('../../NOSE4Web Source/src/core/games')
const T = await import('../src/app/trades')
const dir = 'public/presets/nhl-2026-27'
const league = readLeague({ name: 'league.json', bytes: fs.readFileSync(`${dir}/league.json`) } as any), structure = JSON.parse(fs.readFileSync(`${dir}/league_structure.json`, 'utf8'))
const f = Franchise.setup(league, structure, 'MTL')
f.begin('MTL')
const game = NHL94_SNES as any
console.log('open', T.tradingOpen(f), 'deadline', T.tradeDeadline(f), 'extra', !!f.extra, 'picks', f.extra?.draftPicks?.length)
let ctx = T.tradeContext(f, game)
console.log('windows MTL', ctx.window('MTL'), 'DET', ctx.window('DET'))
const deal = {
  a: 'MTL', b: 'DET',
  fromA: [{ kind: 'prospect', team: 'MTL', name: 'Michael Hage' }, { kind: 'player', team: 'MTL', name: 'Kirby Dach', retain: 0.5 }, { kind: 'pick', team: 'MTL', year: 2027, round: 1 }, { kind: 'pick', team: 'MTL', year: 2027, round: 2 }],
  fromB: [{ kind: 'player', team: 'DET', name: 'Dylan Larkin' }, { kind: 'pick', team: 'DET', year: 2027, round: 3 }],
} as any
const e = T.evaluate(ctx, deal)
const s = (x: any) => `${x.team} gets ${x.gets.toFixed(1)} gives ${x.gives.toFixed(1)} net ${x.net.toFixed(1)} | payroll ${(x.payrollBefore / 1e6).toFixed(2)} -> ${(x.payrollAfter / 1e6).toFixed(2)} of ${(x.limit / 1e6).toFixed(1)} fits ${x.fits} | roster ${JSON.stringify(x.roster)} ok ${x.rosterOk}`
console.log(s(e.A)); console.log(s(e.B)); console.log('reaction', T.reaction(e.B.net))
const want = T.suggestion(ctx, deal, 'A'); console.log('they would want', want)
if (want) deal.fromA.push(want)
const e2 = T.evaluate(ctx, deal); console.log('after adding:', T.reaction(e2.B.net), e2.B.net.toFixed(1))
T.makeTrade(ctx, deal)
const has = (k: string, n: string) => f.team(k).players.some((p: any) => p.name === n)
console.log('Larkin MTL', has('MTL', 'Dylan Larkin'), 'DET', has('DET', 'Dylan Larkin'), '| Dach DET', has('DET', 'Kirby Dach'), (f.team('DET').players.find((p: any) => p.name === 'Kirby Dach') as any)?.bio?.contract?.salary)
console.log('Hage now', Object.entries(f.extra!.prospects).find(([, l]) => l.some((p) => p.name === 'Michael Hage'))?.[0], '| MTL 2027 r1 owner', f.extra!.draftPicks!.find((d) => d.year === 2027 && d.round === 1 && d.team === 'MTL')?.owner)
console.log('retained', JSON.stringify(f.save.retained), 'log', JSON.stringify(f.save.trades))
console.log('MTL lines ok', f.team('MTL').lines.every((l: number[]) => l.every((x) => x <= f.team('MTL').players.length)), 'sizes', f.team('MTL').players.length, f.team('DET').players.length)
// Sim a few days to make sure games still play.
const settings = { wideRatings: false, periodSeconds: 300, penalties: true, era: { goals: 3.1, shots: 30, savePct: 0.9 } } as any
for (let i = 0; i < 5; i++) f.advanceDay(settings, true)
ctx = T.tradeContext(f, game)
console.log('after 5 days', f.today, 'MTL payroll ok; windows', ctx.window('MTL'), ctx.window('DET'))
