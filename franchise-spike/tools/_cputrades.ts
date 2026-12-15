// CPU trades across a season, headless (NHL 2026-27, you: MTL). Usage: tsx tools/_cputrades.ts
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
const t0 = performance.now()
for (let i = 0; i < 400 && !f.regularSeasonOver(); i++) { f.advanceDay(settings, true); T.rollCpuTrades(f, NHL94_SNES as any) }
const trades = f.save.trades ?? []
console.log(`${trades.length} trades by ${f.today} (${((performance.now() - t0) / 1000).toFixed(1)}s), deadline ${T.tradeDeadline(f)}`)
const byMonth: Record<string, number> = {}
for (const t of trades) byMonth[t.date.slice(0, 7)] = (byMonth[t.date.slice(0, 7)] ?? 0) + 1
console.log(JSON.stringify(byMonth))
for (const t of trades.slice(-8)) console.log(` ${t.date} ${t.teams[0]} get ${t.gave[1].join(', ')} | ${t.teams[1]} get ${t.gave[0].join(', ')}`)
const sizes = f.refs.map((r) => f.team(r.key).players.length); console.log('roster sizes', Math.min(...sizes), '-', Math.max(...sizes))
