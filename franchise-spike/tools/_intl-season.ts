// Sims a season with its international tournaments (default rosters, no user country).
// Usage: tsx tools/_intl-season.ts <preset id> [season override] [pre choice] [mid choice]
import fs from 'node:fs'
import { Franchise } from '../src/app/franchise'
import { readLeague } from '../src/league-data'
import { rolesOf } from '../src/franchise/expansion'
import { defaultRoster, type WjcPlayer } from '../src/franchise/wjc'
import { makeIntl, isEligibleFor, setupDay, nationName, table } from '../src/franchise/intl'
import { NHL94_SNES } from '../../NOSE4Web Source/src/core/games'
const [id, seasonArg, pre, mid] = process.argv.slice(2)
const dir = `public/presets/${id}`
const raw = JSON.parse(fs.readFileSync(`${dir}/league.json`, 'utf8'))
const league = readLeague({ name: 'league.json', bytes: fs.readFileSync(`${dir}/league.json`) } as any), structure = JSON.parse(fs.readFileSync(`${dir}/league_structure.json`, 'utf8'))
if (seasonArg) {
  const dy = Number(seasonArg.slice(0, 4)) - Number(structure.season.slice(0, 4)), sh = (d: string) => `${Number(d.slice(0, 4)) + dy}${d.slice(4)}`
  structure.season = seasonArg; structure.schedule.firstDay = sh(structure.schedule.firstDay); structure.schedule.lastDay = sh(structure.schedule.lastDay); structure.schedule.noGames = (structure.schedule.noGames ?? []).map(sh)
}
const schedule = JSON.parse(fs.readFileSync(`${dir}/schedule.json`, 'utf8'))
const f = Franchise.setup(league, structure, raw.teams[0].league.key)
if (pre) f.setIntlChoice('pre', pre as any)
if (mid) f.setIntlChoice('mid', mid as any)
f.save.tiedGames = { style: 'tie', threeOnThree: false, loserPoint: false }
f.begin(f.save.userTeam, seasonArg ? undefined : schedule)
console.log('season', f.structure.season, 'first game', f.schedule.games[0].date, 'today', f.today, 'plan', f.intlChoice('pre'), f.intlChoice('mid'))
const settings = { wideRatings: false, periodSeconds: 300, penalties: true, era: { goals: 3.1, shots: 30, savePct: 0.9 } } as any
const poolFor = (s: string) => { const p = `public/presets/intl/${s}.json`; return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')).players as WjcPlayer[] : [] }
let started = 0
for (let n = 0; n < 400 && !f.regularSeasonOver(); n++) {
  const due = f.intlDue()
  if (due) {
    const lg: WjcPlayer[] = []
    for (const r of f.refs) { const t = f.team(r.key), roles = rolesOf(t); t.players.forEach((p, i) => lg.push({ ...(p as WjcPlayer), role: roles[i], club: r.key })) }
    const ids = new Set(lg.map((p) => p.bio?.fhmId)), pool = poolFor(f.structure.season).filter((p) => !ids.has(p.bio?.fhmId))
    const rosters: Record<string, WjcPlayer[]> = {}
    for (const c of due.groups.flat()) {
      const list = [...lg, ...(due.nhlOnly?.includes(c) ? [] : pool)].filter((p) => isEligibleFor(p, c))
      rosters[c] = defaultRoster(list, NHL94_SNES)
      const nhl = rosters[c].filter((p) => p.club).length
      console.log(`  ${nationName(c, due.year).padEnd(16)} ${rosters[c].length} players (${nhl} NHL): ${rosters[c].slice(0, 4).map((p) => p.name).join(', ')}`)
    }
    const t = makeIntl(due, null, rosters, 5)
    f.storeIntl(t)
    f.layIntlTeams(NHL94_SNES)
    console.log(`set up ${due.name} on ${f.today} (setup day ${setupDay(due)}); club games in its break: ${f.schedule.games.filter((g) => g.date >= due.breakFrom && g.date <= t.schedule.games.map((x) => x.date).sort().at(-1)!).length}`)
    started++
  }
  const before = f.today
  f.advanceDay(settings, true)
  for (const t of f.intlEvents()) {
    const away = f.refs.map((r) => f.awayAt(r.key, before)?.size ?? 0).reduce((a, b) => a + b, 0)
    const g = t.schedule.games.filter((x) => x.date === before)
    if (g.length) console.log(`  ${before}: ${g.map((x) => { const r = t.season.results[x.id]; return `${x.event} ${x.away} ${r?.away.goals}-${r?.home.goals} ${x.home}${r?.overtime ? ' OT' : ''}${r?.shootout ? ' SO' : ''}` }).join(' | ')} | NHL games ${f.gamesOn(before).length}, players away ${away}`)
  }
  if (f.today === before) break
}
for (const t of f.intlEvents()) console.log(t.name, t.status, 'medals', (t.medals ?? []).join(','), t.groups.map((_, i) => table(t, i).map((r) => `${r.key}:${r.pts}`).join(' ')).join(' / '))
console.log('started', started, 'regular season over', f.regularSeasonOver(), 'last game', f.schedule.games.map((g) => g.date).sort().at(-1), 'games', f.schedule.games.length)
