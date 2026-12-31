// Checks the McIntyre final eight (playoffs.ts, intl.ts, wjc.ts) and the Clarkson rule (Sean 2026-12-31).
// Usage: tsx tools/_mcintyre.ts [an NCAA preset] [an NHL preset]
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { Franchise } from '../src/app/franchise'
import { readLeague } from '../src/league-data'
import { startPlayoffs, updatePlayoffs, roundName, totalRounds, isEliminated, mcintyreRounds, nationalRoundDates, confRoundDates, type SeriesFormat } from '../src/franchise/playoffs'
import { FORMATS, makeIntl, advanceIntl, plannedEvent, eventDays, seedGroups, defaultCountries, isOutOf } from '../src/franchise/intl'
import { makeWjc, advanceWjc, isOut, WJC_GROUPS_2027 } from '../src/franchise/wjc'

// ---- the engine: every way the four first-round series can go, by hand
const rows = Array.from({ length: 8 }, (_, i) => ({ key: `T${i + 1}`, conference: 'C', division: 'D' })) as any[]
const structure = { conferences: [{ name: 'C', divisions: ['D'] }] } as any
for (let m = 0; m < 16; m++) {
  const p = startPlayoffs(rows, structure, 'league16', true, Array(4).fill('single') as SeriesFormat[], 8, true)
  const games: any[] = [], res = new Map<number, any>()
  const score = (id: number) => res.get(id) ?? null
  const play = (win: (g: any) => string) => { for (const g of games) if (!res.has(g.id)) { const w = win(g); res.set(g.id, { home: g.home, away: g.away, homeGoals: w === g.home ? 2 : 1, awayGoals: w === g.home ? 1 : 2 }) } updatePlayoffs(p, games, score, '2027-04-01') }
  updatePlayoffs(p, games, score, '2027-04-01')
  assert.deepEqual(p.rounds[0].map((s) => s.teams.join()), ['T1,T8', 'T2,T7', 'T3,T6', 'T4,T5'])
  const winners = p.rounds[0].map((s, i) => s.teams[(m >> i) & 1])
  play((g) => winners.find((w) => w === g.home || w === g.away)!)
  const W = winners.slice().sort(), L = rows.map((r) => r.key).filter((k) => !W.includes(k)).sort()
  assert.deepEqual(p.rounds[1].map((s) => (s.bye ? s.teams[0] : s.teams.join())), [W[0], `${W[3]},${L[1]}`, W[1], `${W[2]},${L[0]}`])
  for (const s of p.rounds[1]) if (!s.bye) assert.ok(!p.rounds[0].some((x) => x.teams.slice().sort().join() === s.teams.slice().sort().join()), 'no rematch')
  assert.deepEqual(L.map((k) => isEliminated(p, k)), [false, false, true, true])
  play((g) => g.away)   // both second chances come through
  assert.deepEqual(p.rounds[2].map((s) => s.teams.join()), [`${W[0]},${L[1]}`, `${W[1]},${L[0]}`])
  play((g) => g.home)
  assert.equal(p.rounds[3][0].teams.join(), `${W[0]},${W[1]}`)
  play((g) => g.home)
  assert.equal(p.champion, W[0]); assert.equal(games.length, 9); assert.equal(totalRounds(p), 4)
}
assert.deepEqual(mcintyreRounds(mcintyreRounds(['a', 'b', 'c'], true), false), ['a', 'b', 'c'])
console.log('engine: all 16 first rounds right')

// ---- international formats and the World Juniors
let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
const settle = (t: any, advance: () => boolean, out: (k: string) => boolean) => {
  while (advance()) {}
  for (let i = 0; i < 200; i++) {
    const g = t.schedule.games.filter((x: any) => !t.season.results[x.id]).sort((a: any, b: any) => a.date.localeCompare(b.date) || a.id - b.id)[0]
    if (!g) break
    assert.ok(!out(g.home) && !out(g.away), 'a team with a game to play is not out')
    const h = rnd() < 0.5
    t.season.results[g.id] = { id: g.id, home: { key: g.home, goals: h ? 3 : 1 }, away: { key: g.away, goals: h ? 1 : 3 }, overtime: false }
    while (advance()) {}
  }
}
for (let n = 0; n < 40; n++) {
  for (const f of FORMATS.filter((x) => /mcintyre/.test(x.key))) {
    const e = { ...plannedEvent('2031-32', 'mid', 'worldcup')!, format: f.key, groups: seedGroups(defaultCountries(2032, f.groups[0] * 2), f.groups), groupNames: ['Group A', 'Group B'] }
    const t = makeIntl(e, null, {}, 1)
    settle(t, () => advanceIntl(t), (k) => isOutOf(t, k))
    assert.equal(t.status, 'done'); assert.equal(t.medals!.length, 2)
    assert.equal(t.schedule.games.filter((g) => g.type === 'playoff').length, 9)
    assert.ok(t.schedule.games.every((g) => eventDays(e).includes(g.date)))
  }
  for (const mc of [true, false]) {
    const w = makeWjc(2027, structuredClone(WJC_GROUPS_2027), null, {}, 1, mc)
    settle(w, () => advanceWjc(w, rnd), (k) => isOut(w, k))
    assert.equal(w.status, 'done'); assert.equal(new Set(w.final).size, 10)
    assert.ok(w.schedule.games.every((g) => g.date <= '2027-01-05'))
  }
}
console.log('international formats and World Juniors: right')

// ---- whole seasons
const load = (id: string) => {
  const dir = `public/presets/${id}`, raw = JSON.parse(fs.readFileSync(`${dir}/league.json`, 'utf8'))
  return Franchise.setup(readLeague({ name: 'league.json', bytes: fs.readFileSync(`${dir}/league.json`) } as any), JSON.parse(fs.readFileSync(`${dir}/league_structure.json`, 'utf8')), raw.teams[0].league.key)
}
const sim = { wideRatings: false, periodSeconds: 300, penalties: true, era: { goals: 3.1, shots: 30, savePct: 0.9 } } as any
const finish = (f: Franchise) => { for (let i = 0; i < 400 && !f.seasonOver(); i++) { const ids = f.schedule.games.filter((g) => !f.result(g.id)).map((g) => g.id); if (ids.length) f.simulate(ids, sim); else f.updatePlayoffs() } }
const show = (po: any) => po.rounds.map((r: any, i: number) => `  ${roundName(po, i + 1)}: ${r.map((s: any) => (s.bye ? `${s.seeds[0]} ${s.teams[0]} bye` : `${s.seeds.join('v')} ${s.teams.join('-')} (${s.winner})`)).join(', ')}`).join('\n')
const [ncaa, nhl, more] = process.argv.slice(2)
if (nhl) for (const format of ['league16', 'conference8', 'division4'] as const) {
  const f = load(nhl)
  f.save.leagueSettings = { playoffFormat: format, playoffTeams: 8, reseed: true, mcintyre: true, roundFormats: Array(6).fill('bo7') } as any
  f.begin(f.save.userTeam)
  finish(f)
  const po = f.playoffs!
  console.log(`${nhl} ${format}: ${po.error ?? ''} champion ${po.champion}`); console.log(show(po))
  assert.ok(po.error || (po.champion && po.rounds.length === totalRounds(po)))
}
if (ncaa) {
  let doubles = 0
  const kinds: [number, boolean, boolean][] = [[16, true, false], [12, true, false], [16, false, false], [8, true, true]]
  // More seasons under the Clarkson rule: tsx tools/_mcintyre.ts <preset> "" <seasons>
  for (let i = 0; i < Number(more ?? 0); i++) kinds.push([i % 2 ? 12 : 16, true, false])
  for (const [teams, clarkson, mcintyre] of kinds) {
    const f = load(ncaa)
    f.save.leagueSettings = { playoffFormat: 'league16', playoffTeams: teams, reseed: false, clarkson, mcintyre, roundFormats: Array(6).fill('single'), playoffSites: Array(6).fill('') } as any
    f.setCollegeRules({ ...f.collegeRules!, conferences: f.collegeRules!.conferences.map((c) => ({ ...c, tournament: { on: c.name !== 'Independents', teams: 8, rounds: ['bo3', 'single', 'single', 'single'], reseed: true, mcintyre: true, autoBid: c.name !== 'Independents' } })) } as any)
    f.begin(f.save.userTeam)
    finish(f)
    const both = f.conferenceTournaments().filter(({ name }) => f.save.confTournaments?.[name]?.champion && f.save.confTournaments[name].champion === f.conferenceStandings(name)[0].key).map(({ name }) => f.save.confTournaments![name].champion!)
    const po = f.playoffs!, byes = po.rounds[0].filter((s) => s.bye).map((s) => s.teams[0])
    console.log(`${ncaa} ${teams} teams, Clarkson ${clarkson}, McIntyre ${mcintyre}: won both ${both.join()}; ${po.teams} teams, byes ${byes.join()}, champion ${po.champion}`); console.log(show(po))
    assert.ok(po.champion)
    if (clarkson && !mcintyre) { doubles += both.length; for (const k of both) assert.ok(byes.includes(k), `${k} has its bye`); assert.equal(po.teams, teams === 16 ? 16 - both.length : 12) }
    if (teams === 16 && !clarkson) assert.equal(po.teams, 16)
    const [name, c] = Object.entries(f.save.confTournaments!).find(([, x]) => x.mcintyre)!
    console.log(`  ${name}:\n${show(c)}`)
    const days = (x: any) => x.rounds.map((r: any) => [...new Set(r.flatMap((s: any) => s.games).map((id: number) => f.schedule.games.find((g) => g.id === id)!.date))].sort().join(' ')).join(' | ')
    console.log(`  days: ${name} ${days(c)}; national ${days(po)}`)
  }
  console.log('double champions seen under the rule:', doubles)
}
