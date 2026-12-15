// Day-by-day through the end of the regular season as the hub does (advanceDay), checking the waiting state.
import fs from 'node:fs'
;(globalThis as any).fetch = async (u: string) => ({ json: async () => JSON.parse(fs.readFileSync(`public/${u}`, 'utf8')) })
const { Franchise } = await import('../src/app/franchise')
const { readLeague } = await import('../src/league-data')
const dir = 'public/presets/ncaa-2026-27'
const league = readLeague({ name: 'league.json', bytes: fs.readFileSync(`${dir}/league.json`) } as any), structure = JSON.parse(fs.readFileSync(`${dir}/league_structure.json`, 'utf8'))
const f = Franchise.setup(league, structure, process.env.USER_TEAM ?? 'UNH')
f.save.leagueSettings = { ...(f.save.leagueSettings ?? {}), playoffFormat: 'league16', playoffTeams: 16, reseed: false, roundFormats: Array(6).fill('single'), playoffSites: Array(6).fill('') } as any
f.save.worldJuniors = false
f.begin(f.save.userTeam)
const settings = { wideRatings: false, periodSeconds: 300, penalties: true, era: { goals: 3.1, shots: 30, savePct: 0.9 } } as any
for (let n = 0; n < 400; n++) {
  const day = f.today
  f.advanceDay(settings, true)
  if (f.save.confTournaments || f.today === day) break
}
console.log('today', f.today, 'conf', !!f.save.confTournaments, 'next date', f.nextDate(f.today), 'next user game', f.nextUserGame()?.date)
const later = f.schedule.games.filter((g) => g.date > f.today).map((g) => g.date)
console.log('games after today', later.length, [...new Set(later)].sort().slice(0, 4))
const po = f.save.confTournaments?.[f.user.conference]
console.log('my conf rounds', po?.rounds.map((r) => r.map((s) => `${s.teams.join('-')}:${s.games.length}`).join(' ')))
const byId = new Map(f.schedule.games.map((g) => [g.id, g]))
console.log('my conf first-round dates', po?.rounds[0].flatMap((s) => s.games).map((id) => byId.get(id)?.date), 'teams', po?.teams)
const { confWeekends } = await import('../src/franchise/playoffs')
console.log('weekends', Object.entries(f.save.confTournaments!).map(([k, p]) => `${k}:${confWeekends(p)} teams ${p.teams}`).join(', '))
// A save from before the fix: first-round games dated in the past.
{ const byId = new Map(f.schedule.games.map((g) => [g.id, g]))
for (const p of Object.values(f.save.confTournaments!)) for (const s of p.rounds[0]) for (const id of s.games) byId.get(id)!.date = '2027-02-20'
f.updatePlayoffs()
console.log('repaired', [...new Set(Object.values(f.save.confTournaments!).flatMap((p) => p.rounds[0].flatMap((s) => s.games)).map((id) => byId.get(id)!.date))].sort(), 'next date', f.nextDate(f.today)) }
// The waiting button's loop, as a team with a bye (USER_TEAM=BC).
for (let n = 0; n < 120 && !f.nextUserGame(); n++) { const d = f.today; f.advanceDay(settings, false); if (f.today === d) break }
console.log('after sim-to-next-game: today', f.today, 'next user game', f.nextUserGame()?.date, f.nextUserGame()?.home, f.nextUserGame()?.away)
