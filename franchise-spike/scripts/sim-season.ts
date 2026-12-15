// Simulates a whole season and prints standings, leaders and league-wide numbers.
// npx tsx scripts/sim-season.ts <dir with nhl94_project.json, league_structure.json, schedule.json> [seed]
import fs from 'fs'
import path from 'path'
import { leagueTeams, type LeagueStructure } from '../src/franchise/structure'
import { newSeason, simulateThrough, standings, playerStats, type SeasonTeam } from '../src/franchise/season'
import type { Schedule } from '../src/franchise/schedule'

const dir = process.argv[2]
const seed = Number(process.argv[3] ?? 7)
const project = JSON.parse(fs.readFileSync(path.join(dir, 'nhl94_project.json'), 'utf8'))
const structure: LeagueStructure = JSON.parse(fs.readFileSync(path.join(dir, 'league_structure.json'), 'utf8'))
const schedule: Schedule = JSON.parse(fs.readFileSync(path.join(dir, 'schedule.json'), 'utf8'))
const teams = leagueTeams(project.teams, structure)
const byKey = new Map<string, SeasonTeam>(teams.map((t) => [t.key, project.teams[t.index]]))
const wide = !!project.hacks?.wideRatings
const season = newSeason(schedule, [], seed)
const t0 = Date.now()
const periodSeconds = Number(process.env.PERIOD ?? 300)
const n = simulateThrough(season, schedule, byKey, { wideRatings: wide, periodSeconds, penalties: true }, '9999-12-31', false)
console.log(`simulated ${n} games in ${Date.now() - t0} ms`)

const rows = standings(season, schedule, teams)
for (const conf of structure.conferences) for (const div of conf.divisions) {
  console.log(`\n${conf.name} / ${div}`)
  for (const r of rows.filter((r) => r.division === div)) console.log(`  ${r.name.padEnd(24)} ${String(r.gp).padStart(2)} ${String(r.w).padStart(2)}-${String(r.l).padStart(2)}-${String(r.t).padStart(2)}  ${String(r.pts).padStart(3)} pts  GF ${r.gf} GA ${r.ga}`)
}
const all = Object.values(season.results)
const sum = (f: (r: (typeof all)[number]) => number) => all.reduce((a, r) => a + f(r), 0)
const games = all.length
const goals = sum((r) => r.home.goals + r.away.goals), shots = sum((r) => r.box.home.shots + r.box.away.shots)
const pp = sum((r) => r.box.home.powerPlays + r.box.away.powerPlays), ppg = sum((r) => r.box.home.ppGoals + r.box.away.ppGoals)
const pim = sum((r) => r.box.home.pim + r.box.away.pim)
console.log(`\nper team per game: goals ${(goals / games / 2).toFixed(2)}, shots ${(shots / games / 2).toFixed(1)}, sh% ${(100 * goals / shots).toFixed(1)}, PP ${(pp / games / 2).toFixed(2)} at ${(100 * ppg / pp).toFixed(1)}%, PIM ${(pim / games / 2).toFixed(1)}`)
console.log(`ties ${all.filter((r) => r.home.goals === r.away.goals).length} (${(100 * all.filter((r) => r.home.goals === r.away.goals).length / games).toFixed(1)}%), OT games ${all.filter((r) => r.overtime).length}, home win% ${(100 * all.filter((r) => r.home.goals > r.away.goals).length / games).toFixed(1)}`)
const { skaters, goalies } = playerStats(season)
console.log('\nScoring leaders')
for (const s of skaters.slice(0, 12)) console.log(`  ${s.name.padEnd(22)} ${s.team.padEnd(4)} ${String(s.gp).padStart(2)} GP ${String(s.g).padStart(3)} G ${String(s.a).padStart(3)} A ${String(s.pts).padStart(3)} P  ${s.pim} PIM  ${s.shots} S  TOI/g ${(s.toiSecs / s.gp / 60).toFixed(1)}`)
console.log('\nGoals'); for (const s of [...skaters].sort((a, b) => b.g - a.g).slice(0, 5)) console.log(`  ${s.name.padEnd(22)} ${s.team} ${s.g}`)
console.log('\nPIM'); for (const s of [...skaters].sort((a, b) => b.pim - a.pim).slice(0, 5)) console.log(`  ${s.name.padEnd(22)} ${s.team} ${s.pim}`)
console.log("\nGoalies (25+ GP) by GAA (goals against per game)")
for (const g of goalies.filter((g) => g.gp >= 25).sort((a, b) => a.ga / a.toiSecs - b.ga / b.toiSecs).slice(0, 8)) {
  console.log(`  ${g.name.padEnd(22)} ${g.team.padEnd(4)} ${g.gp} GP ${g.w}-${g.l}-${g.t}  GAA ${(g.ga / (g.toiSecs / (3 * periodSeconds))).toFixed(2)}  SV% ${((g.sa - g.ga) / g.sa).toFixed(3)}  SO ${g.so}`)
}
const starters = goalies.filter((g) => g.gp >= 25)
console.log(`goalies with 25+ GP: ${starters.length}; most GP ${Math.max(...goalies.map((g) => g.gp))}`)
fs.writeFileSync('/tmp/season.json', JSON.stringify(season))
