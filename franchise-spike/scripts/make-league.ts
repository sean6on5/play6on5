// Builds the league files from the NOSE4Web project file and the divisions CSV:
//   league_structure.json, nhl94_project.json (each team with its "league" entry), schedule.json.
// npx tsx scripts/make-league.ts <project.json> <divisions.csv> <out dir> [seed]
import fs from 'fs'
import path from 'path'
import { leagueTeams, STRUCTURE_MARK, type LeagueStructure, type TeamLeagueEntry } from '../src/franchise/structure'
import { makeSchedule, checkSchedule } from '../src/franchise/schedule'

const [projectPath, csvPath, outDir, seedArg] = process.argv.slice(2)
const project = JSON.parse(fs.readFileSync(projectPath, 'utf8'))
const csv = fs.readFileSync(csvPath, 'utf8').replace(/^﻿/, '').trim().split(/\r?\n/).map((l) => l.split(',').map((c) => c.trim()))
const [head, ...rows] = csv
const col = (name: string) => head.findIndex((h) => h.toLowerCase() === name.toLowerCase())
const [cTeam, cRival, cConf, cDiv] = ['Team', 'Rival', 'Conference', 'Division'].map(col)

// Decided with Sean (2026-11-20): Pittsburgh plays in the Northeast, as in the real 1993-94 NHL.
const OVERRIDES: Record<string, { division?: string; conference?: string }> = { 'Pittsburgh Penguins': { division: 'Northeast', conference: 'Eastern' } }

const fullName = (t: { names: string[] }) => `${t.names[0]} ${t.names[2]}`.trim()
const byName = new Map<string, number>(project.teams.map((t: { names: string[] }, i: number) => [fullName(t).toLowerCase(), i]))
const conferences = new Map<string, Set<string>>()
const entries = new Map<number, TeamLeagueEntry & { rivalName: string }>()
for (const r of rows) {
  const name = r[cTeam]
  const i = byName.get(name.toLowerCase())
  if (i === undefined) throw new Error(`The league file has no team called ${name}.`)
  const o = OVERRIDES[name] ?? {}
  const conference = o.conference ?? r[cConf], division = o.division ?? r[cDiv]
  if (!conferences.has(conference)) conferences.set(conference, new Set())
  conferences.get(conference)!.add(division)
  entries.set(i, { key: project.teams[i].names[1], conference, division, rival: null, rivalName: r[cRival] })
}
for (const [, e] of entries) {
  const ri = byName.get(e.rivalName.toLowerCase())
  if (ri === undefined || !entries.has(ri)) throw new Error(`Rival ${e.rivalName} is not in the league.`)
  e.rival = entries.get(ri)!.key
}

const structure: LeagueStructure = {
  file: STRUCTURE_MARK, format: 1, name: 'NHL 1993-94', season: '1993-94',
  conferences: [...conferences].map(([name, divs]) => ({ name, divisions: [...divs] })),
  schedule: {
    gamesPerTeam: 84,
    gamesPerOpponent: { division: 6, conference: 4, nonConference: 2 },
    trimOrder: ['division', 'conference'],
    addOrder: ['conference', 'division'],
    firstDay: '1993-10-05', lastDay: '1994-04-14',
    noGames: ['1993-12-24', '1993-12-25', '1994-01-21', '1994-01-22', '1994-01-23'],
  },
}
project.teams.forEach((t: Record<string, unknown>, i: number) => {
  const e = entries.get(i)
  if (e) t.league = { key: e.key, conference: e.conference, division: e.division, rival: e.rival }
  else delete t.league
})
const teams = leagueTeams(project.teams, structure)
const schedule = makeSchedule(teams, structure, Number(seedArg ?? 1994))
const check = checkSchedule(schedule, teams, structure)

fs.mkdirSync(outDir, { recursive: true })
fs.writeFileSync(path.join(outDir, 'league_structure.json'), JSON.stringify(structure, null, 2) + '\n')
fs.writeFileSync(path.join(outDir, 'nhl94_project.json'), JSON.stringify(project))
fs.writeFileSync(path.join(outDir, 'schedule.json'), JSON.stringify({ ...schedule, games: undefined }, null, 2).replace(/\n}$/, ',\n  "games": [\n' + schedule.games.map((g) => '    ' + JSON.stringify(g)).join(',\n') + '\n  ]\n}') + '\n')

console.log(structure.conferences)
console.log(`${teams.length} teams, ${schedule.games.length} games, ${schedule.games[0].date} to ${schedule.games.at(-1)!.date}, seed ${schedule.seed}`)
console.log('notes:', schedule.notes)
console.log('problems:', check.problems.length ? check.problems : 'none')
for (const t of check.perTeam) {
  const ref = teams.find((x) => x.key === t.key)!
  console.log(`${t.key.padEnd(4)} ${ref.division.padEnd(10)} ${t.games} games  H${t.home}/A${t.away}  div ${t.byType.division} conf ${t.byType.conference} non-conf ${t.byType.nonConference}  back-to-backs ${t.backToBacks}`)
}
