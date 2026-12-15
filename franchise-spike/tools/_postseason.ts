// Sims a season through its postseason (college: conference tournaments, then the national one).
// Usage: tsx tools/_postseason.ts <preset id> [national teams] [format] [teams]
import fs from 'node:fs'
import { Franchise } from '../src/app/franchise'
import { readLeague } from '../src/league-data'
import { roundName } from '../src/franchise/playoffs'
const [id, nat, fmt] = process.argv.slice(2)
const dir = `public/presets/${id}`
const raw = JSON.parse(fs.readFileSync(`${dir}/league.json`, 'utf8'))
const league = readLeague({ name: 'league.json', bytes: fs.readFileSync(`${dir}/league.json`) } as any), structure = JSON.parse(fs.readFileSync(`${dir}/league_structure.json`, 'utf8'))
const f = Franchise.setup(league, structure, raw.teams[0].league.key)
f.save.leagueSettings = { playoffFormat: (fmt as any) ?? 'league16', playoffTeams: Number(nat ?? 16), reseed: false, roundFormats: ['single', 'single', 'single', 'single', 'single'], playoffSites: process.env.SITES ? JSON.parse(process.env.SITES) : [] } as any
f.begin(f.save.userTeam)
const settings = { wideRatings: false, periodSeconds: 300, penalties: true, era: { goals: 3.1, shots: 30, savePct: 0.9 } } as any
for (let i = 0; i < 400 && !f.seasonOver(); i++) {
  const ids = f.schedule.games.filter((g) => !f.result(g.id)).map((g) => g.id)
  if (!ids.length) { f.updatePlayoffs(); if (!f.schedule.games.some((g) => !f.result(g.id))) break; continue }
  f.simulate(ids, settings)
}
for (const [c, po] of Object.entries(f.save.confTournaments ?? {})) {
  console.log(`${c}: ${po.error ?? ''} first round ${po.rounds[0].map((s) => s.bye ? `${s.seeds[0]} ${s.teams[0]} bye` : `${s.seeds.join('v')} ${s.teams.join('-')}`).join(', ')} | rounds ${po.rounds.length} | champion ${po.champion}`)
}
const po = f.save.playoffs!
console.log('National:', po.error ?? '', 'teams', po.teams, 'bids', po.bids?.join(','))
console.log(' round 1:', po.rounds[0].map((s) => s.bye ? `${s.seeds[0]} ${s.teams[0]} bye` : `${s.seeds.join('v')} ${s.teams.join('-')} ${s.winner}`).join(' | '))
console.log(' rounds:', po.rounds.map((r, i) => `${roundName(po, i + 1)}(${r.length})`).join(' '), 'champion', po.champion)
const pg = f.schedule.games.filter((g) => g.type === 'playoff')
console.log('playoff games', pg.length, 'from', pg.map((g) => g.date).sort()[0], 'to', pg.map((g) => g.date).sort().at(-1), '| last regular', f.schedule.games.filter((g) => g.type !== 'playoff').map((g) => g.date).sort().at(-1))
const sited = f.schedule.games.filter((g) => g.type === 'playoff' && g.site)
console.log('neutral-site playoff games', sited.length, [...new Set(sited.map((g) => g.site))].join(', '))
// Conferences in the national field's first round and regions (Sean 2026-11-25: kept apart).
const conf = (k: string) => f.byKey.get(k)?.conference ?? '?'
const short = (c: string) => c.replace('Central Collegiate Hockey Association', 'CCHA')
console.log(' by conference:', po.rounds[0].map((s, i) => `R${Math.floor(i / (po.rounds[0].length / 4)) + 1} ${s.seeds.join('v')} ${s.teams.map((k) => `${k}(${short(conf(k))})`).join('-')}`).join('\n   '))
const ranked = f.nationalRanking().map((r) => r.key)
console.log(' KRACH order in field:', f.nationalField().rows.map((r) => ranked.indexOf(r.key) + 1).join(' '))
// Expected departures once the season is over (Sean 2026-11-25).
if (f.isCollege) {
  const { expectedDepartures } = await import('../src/app/departures')
  const { NHL94_SNES } = await import('../../NOSE4Web Source/src/core/games')
  const d = expectedDepartures(f, NHL94_SNES)
  let g = 0, p = 0, t = 0; const why: Record<string, number> = {}; const ex: string[] = []
  for (const [k, v] of d) { g += v.graduating.length; p += v.pro.length; t += v.transfer.length; for (const x of v.transfer) { why[x.reason.why] = (why[x.reason.why] ?? 0) + 1; if (ex.length < 8) ex.push(`${k} ${x.player.name} ${x.player.ovr} ${x.chance}% ${x.reason.why}: ${x.reason.detail}`) } }
  for (const k of ['BU', 'BC', 'MI', 'MSU', 'DEN', 'UND', 'MN', 'WIS']) console.log('  ', k, d.get(k)?.transfer.filter((x) => x.reason.why === 'playing time').length, 'playing-time risks')
  console.log(` departures: ${g} graduating, ${p} with a pro chance, ${t} transfer risks`, why); console.log('  ' + ex.join('\n  '))
}
