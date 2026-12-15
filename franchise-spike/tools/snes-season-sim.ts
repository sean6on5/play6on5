// Sims a whole season of an SNES league to check the sim's scoring: team goals, the leaders.
// Usage: tsx tools/snes-season-sim.ts <league.json> <schedule.json> [goals shots savePct]
import fs from 'node:fs'
import { newSeason, simulateGames, standings, playerStats, type SeasonTeam } from '../src/franchise/season'
import { leagueTeams } from '../src/franchise/structure'
const [lf, sf, g, s, sv] = process.argv.slice(2)
const league = JSON.parse(fs.readFileSync(lf, 'utf8')), schedule = JSON.parse(fs.readFileSync(sf, 'utf8'))
const structure = JSON.parse(fs.readFileSync(lf.replace(/[^/]*$/, 'league_structure.json'), 'utf8'))
const refs = leagueTeams(league.teams, structure)
const byKey = new Map<string, SeasonTeam>(refs.map((r) => [r.key, league.teams[r.index]]))
const season = newSeason(schedule, [], Number(process.env.SEED ?? 7))
const era = { goals: Number(g ?? 3.24), shots: Number(s ?? 30.2), savePct: Number(sv ?? 0.895) }
simulateGames(season, schedule, byKey, { wideRatings: false, periodSeconds: 300, penalties: true, era }, schedule.games.map((x: any) => x.id))
const st = standings(season, schedule, refs)
const gf = st.map((r: any) => r.gf / r.gp)
console.log('era', JSON.stringify(era), '| GF/game avg', (gf.reduce((a: number, b: number) => a + b) / gf.length).toFixed(2), 'max', Math.max(...gf).toFixed(2), 'min', Math.min(...gf).toFixed(2), '| pts best', st[0].pts, st[0].key, 'worst', st.at(-1)!.pts, st.at(-1)!.key)
const ps = playerStats(season)
const sk = ps.skaters.slice().sort((a: any, b: any) => b.g + b.a - (a.g + a.a))
console.log('points:', sk.slice(0, 8).map((p: any) => `${p.name} ${p.g}-${p.a}-${p.g + p.a}`).join(' | '))
console.log('goals :', ps.skaters.slice().sort((a: any, b: any) => b.g - a.g).slice(0, 6).map((p: any) => `${p.name} ${p.g}`).join(' | '))
const n = (f: (p: any) => boolean) => ps.skaters.filter(f).length
console.log('50-goal scorers', n((p) => p.g >= 50), '| 100-point', n((p) => p.g + p.a >= 100), '| 30-goal', n((p) => p.g >= 30))
for (const who of (process.env.SHOW ?? 'McDavid').split(',')) { const p = sk.find((x: any) => x.name.includes(who)); if (p) console.log(`${p.name} ${p.g}-${p.a}-${p.g + p.a} (#${sk.indexOf(p) + 1} in points)`) }
