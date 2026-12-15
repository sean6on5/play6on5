// Sims an NCAA season, its off-season (departures, 5 recruiting weeks) and the rollover, then a
// second season. Usage: tsx tools/_offseason.ts
import fs from 'node:fs'
;(globalThis as any).fetch = async (u: string) => ({ json: async () => JSON.parse(fs.readFileSync(`public/${u}`, 'utf8')) })
const { Franchise } = await import('../src/app/franchise')
const { readLeague } = await import('../src/league-data')
const { NHL94_SNES } = await import('../../NOSE4Web Source/src/core/games')
const { startOffseason, beginRecruiting, checkIn, finishOffseason, confirmDevelopment } = await import('../src/app/offseason')
const { endWeek, autoPlan, MOTIVATIONS, interestOf } = await import('../src/franchise/recruiting')
const dir = 'public/presets/ncaa-2026-27'
const raw = JSON.parse(fs.readFileSync(`${dir}/league.json`, 'utf8'))
const league = readLeague({ name: 'league.json', bytes: fs.readFileSync(`${dir}/league.json`) } as any), structure = JSON.parse(fs.readFileSync(`${dir}/league_structure.json`, 'utf8'))
const user = process.env.USER_TEAM ?? 'BC'
const f = Franchise.setup(league, structure, user)
const semis = () => (f.schedule.games as any[]).filter((g) => /semifinal/.test(g.event ?? '')).map((g) => `${g.event.replace(' semifinal', '')}: ${g.home}-${g.away}`).join(', ')
console.log('semis', f.structure.season, semis())
f.save.leagueSettings = { ...(f.save.leagueSettings ?? {}), playoffFormat: 'league16', playoffTeams: 16, reseed: false, roundFormats: Array(6).fill('single'), playoffSites: Array(6).fill('') } as any
f.begin(f.save.userTeam)
const settings = { wideRatings: false, periodSeconds: 300, penalties: true, era: { goals: 3.1, shots: 30, savePct: 0.9 } } as any
const sim = () => { for (let i = 0; i < 400 && !f.seasonOver(); i++) { const ids = f.schedule.games.filter((g) => !f.result(g.id)).map((g) => g.id); if (!ids.length) { f.updatePlayoffs(); continue } f.simulate(ids, settings) } }
sim()
console.log('season', f.structure.season, 'champion', f.playoffs?.champion, 'over', f.seasonOver())
const game = NHL94_SNES as any
{ const wd = (d: string) => ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][new Date(d + 'T12:00:00Z').getUTCDay()]
  const byId = new Map(f.schedule.games.map((g) => [g.id, g]))
  const show = (name: string, po: any) => console.log(' ', name.padEnd(12), po.rounds.map((r: any[], i: number) => `R${i + 1}: ` + [...new Set(r.flatMap((x) => x.games).map((id: number) => byId.get(id)!.date))].sort().map((d) => `${wd(d)} ${d.slice(5)}`).join(',')).join(' | '))
  console.log('last regular game', f.schedule.games.filter((g) => g.type !== 'playoff').map((g) => g.date).sort().at(-1))
  for (const [k, po] of Object.entries(f.save.confTournaments ?? {})) show(k, po)
  show('National', f.save.playoffs) }
let o = await startOffseason(f, game)
console.log('user check-ins', o.checkIns.length)
for (const c of [...o.checkIns]) { checkIn(o, c); console.log('  ', c.name, c.kind, c.why ?? (c.drafted ? 'drafted' : 'undrafted'), c.chance + '%', c.result, '-', c.quote?.slice(0, 50)) }
o = await beginRecruiting(f, game)
{ const b = Object.entries(o.recruiting.budget).sort((x, y) => y[1] - x[1]); console.log("budgets: top", b.slice(0, 5).map(([k, v]) => `${k} ${v}`).join(", "), "| bottom", b.slice(-3).map(([k, v]) => `${k} ${v}`).join(", ")) }
const r = o.recruiting
const n = (k: string) => Object.values(o.departed).flat().filter((d) => d.why === k).length
console.log('departed: graduated', n('graduated'), 'pro', n('pro'), 'transfer', n('transfer'), '| recruits', r.recruits.length, '(transfers', r.recruits.filter((x) => x.from).length + ')')
const mc: Record<string, number> = {}; for (const x of r.recruits) mc[x.motivation] = (mc[x.motivation] ?? 0) + 1
console.log('motivations', JSON.stringify(mc), '| 17-year-olds', r.recruits.filter((x) => (x.player.bio?.age ?? 99) <= 17).map((x) => x.motivation).join(','), '| stars', JSON.stringify(r.recruits.reduce((h: any, x) => (h[x.stars!] = (h[x.stars!] ?? 0) + 1, h), {})))
console.log('budgets', Object.entries(r.budget).slice(0, 6).map(([k, v]) => `${k} ${v}`).join(', '), '| user', user, r.budget[user], 'needs', JSON.stringify(r.needs[user]))
const top = r.recruits.slice().sort((a, b) => b.ovr - a.ovr).slice(0, 3)
for (const x of top) { const s = Object.entries(r.start[x.id]).sort((a, b) => b[1] - a[1]); console.log(` ${x.player.name} ${x.player.role} ovr ${x.ovr} ${MOTIVATIONS[x.motivation].label}: start best ${s.slice(0, 3).map(([k, v]) => k + ' ' + v).join(', ')} worst ${s.at(-1)}`) }
while (r.week <= 5) {
  r.plan = autoPlan(r, user)
  endWeek(r, user)
  const signed = r.recruits.filter((x) => x.committed && x.week === r.week - 1).length
  const left = Object.values(r.needs).reduce((a, x) => a + x.F + x.D + x.G, 0)
  console.log(`week ${r.week - 1}: ${signed} committed, places left ${left}, unsigned ${r.recruits.filter((x) => !x.committed).length}`)
}
const short = Object.entries(r.needs).filter(([, x]) => x.F + x.D + x.G > 0)
{ const { admits } = await import('../src/franchise/recruiting')
  const un = r.recruits.filter((x) => !x.committed)
  console.log('unsigned by role', JSON.stringify(un.reduce((h: any, x) => (h[x.player.role] = (h[x.player.role] ?? 0) + 1, h), {})),
    '| short teams could admit:', short.map(([k]) => k + ' ' + un.filter((x) => x.player.role !== 'G' && admits(r.admissions?.[k], x) && x.from !== k).length + '/' + r.admissions?.[k]?.satMin).join(', ')) }
console.log('teams short:', short.length, short.slice(0, 5).map(([k, x]) => `${k} ${JSON.stringify(x)}`).join(' '))
console.log('user signed:', r.recruits.filter((x) => x.committed === user).map((x) => `${x.player.name} ${x.player.role} ${x.ovr}`).join(', '))
const rk = (k: string) => (o.krachRank[k] ?? 0) + 1
{ const { admits } = await import('../src/franchise/recruiting')
  const bad = r.recruits.filter((x) => x.committed && !admits(r.admissions?.[x.committed], x))
  const sats = r.recruits.filter((x) => x.sat).map((x) => x.sat!)
  console.log('admissions: signed against the rules', bad.length, '| SAT avg', Math.round(sats.reduce((a, b) => a + b, 0) / sats.length), 'min', Math.min(...sats), 'max', Math.max(...sats),
    '| AF/AWP signed', r.recruits.filter((x) => x.committed === 'AF' || x.committed === 'AWP').map((x) => x.player.bio?.nationality).join(','),
    '| HU signed SATs', r.recruits.filter((x) => x.committed === 'HU').map((x) => x.sat ?? 'T').join(','), 'HU min', r.admissions?.HU?.satMin) }
console.log('TOP 10:')
for (const x of r.recruits.slice().sort((a, b) => b.ovr - a.ovr).slice(0, 10)) {
  const best = Object.entries(r.start[x.id]).sort((a, b) => b[1] - a[1])[0]
  const t = x.committed
  console.log(` ${x.player.name} | ${x.player.bio?.position ?? x.player.role} | age ${x.player.bio?.age} | ovr ${x.ovr} | ${x.from ? 'transfer from ' + x.from + ' | ' : ''}${MOTIVATIONS[x.motivation].label} | -> ${t ? f.name(t) : 'unsigned'}${t ? ` (wk ${x.week}, KRACH #${rk(t)}, start ${r.start[x.id][t]}, hrs ${r.hours[x.id]?.[t] ?? 0}, interest ${interestOf(r, x.id, t)})` : ''} | best start ${f.name(best[0])} ${best[1]}`)
}
{ const top = r.recruits.slice().sort((a, b) => b.ovr - a.ovr).slice(0, 25).filter((x) => x.committed)
  const ranks = top.map((x) => rk(x.committed!))
  const byS: Record<string, number[]> = {}
  for (const x of r.recruits) if (x.committed && !x.from) (byS[r.strategy?.[x.committed] ?? 'Balanced'] ??= []).push(x.player.bio?.age as number)
  const maxH = Math.max(...Object.values(r.hours).flatMap((h) => Object.values(h)))
  console.log('SUMMARY top25: to KRACH top10', ranks.filter((k) => k <= 10).length, 'top20', ranks.filter((k) => k <= 20).length, 'avg rank', (ranks.reduce((a, b) => a + b, 0) / ranks.length).toFixed(1),
    '| freshman avg age by strategy', Object.entries(byS).map(([k, v]) => `${k} ${(v.reduce((a, b) => a + b, 0) / v.length).toFixed(2)}`).join(', '), '| most hours on one', maxH) }
// Eligibility for next season: every recruit and every player staying.
{
  const { ncaaEligibility } = await import('../src/app/bio')
  const ny = Number(f.structure.season.slice(0, 4)) + 1
  const el = (b: any) => ncaaEligibility(b, ny)
  const bad = (xs: any[]) => xs.filter((p) => !(el(p.bio) > 0))
  const fr = r.recruits.filter((x) => !x.from), tr = r.recruits.filter((x) => x.from), st = Object.values(o.staying).flat()
  console.log('eligibility', ny, '| freshmen without:', bad(fr.map((x) => x.player)).length, 'of', fr.length, '| no born:', fr.filter((x) => !x.player.bio?.born).length,
    '| transfers without:', bad(tr.map((x) => x.player)).length, 'of', tr.length, '| staying without:', bad(st).length, 'of', st.length)
  const hist = (xs: any[]) => { const h: Record<string, number> = {}; for (const p of xs) { const k = String(el(p.bio)); h[k] = (h[k] ?? 0) + 1 } return JSON.stringify(h) }
  console.log(' freshmen seasons left', hist(fr.map((x) => x.player)), '| transfers', hist(tr.map((x) => x.player)), '| staying', hist(st))
  for (const p of bad(st).slice(0, 5)) console.log('  staying w/o:', p.name, p.bio?.born, 'seasons', p.bio?.leagueSeasons, 'age', p.bio?.age)
  for (const p of bad(fr.map((x) => x.player)).slice(0, 5)) console.log('  freshman w/o:', p.name, p.bio?.born, 'seasons', p.bio?.leagueSeasons, 'age', p.bio?.age)
}
if (process.env.STOP) process.exit(0)
const dev = await confirmDevelopment(f, game)
console.log('development: user', dev.length, 'players |', dev.map((x) => `${x.name.split(' ').pop()} ${x.before}->${x.after} ${x.changes.map((c) => (c.by > 0 ? '+' : '') + c.by + c.rating).join('/') || '='}`).join(', '))
await finishOffseason(f, game)
console.log('set-up between seasons', f.settingUp, f.save.nextSeason, 'games', f.schedule.games.length)
{ // An expansion team by draft in the between-seasons set-up
  const E = await import('../src/franchise/expansion')
  const look = f.league.teams[0] as any, entry = { ...look.league, key: 'NEW' }
  f.addTeam(E.newTeamFrom(look, look.names.map((n: string, i: number) => (i === 0 ? 'Newtown' : n)), entry), 'draft', null)
  f.startDraft(); f.draftCpu()
  for (let n = 0; n < 200 && f.onTheClock(); n++) { const to = f.onTheClock()!; const pk = E.cpuChoice(f.draftPool(to), f.draftNeeds(to)); if (!pk) break; f.draftPick(to, pk.from, pk.name); f.draftCpu() }
  const T = await import('../src/app/teams-page'); for (const k of f.draft!.order) f.setNewTeamLines(k, T.linesFor({ f, game, teamTag: (x: string) => x } as any))
  const picks = f.draft!.picks
  const still = picks.filter((pk) => f.team(pk.from).players.some((p) => p.name === pk.name)).length
  console.log('expansion: NEW has', f.team('NEW').players.length, 'players from', picks.length, 'picks; picked players still on old team:', still, '| first', picks[0]?.name, 'from', picks[0]?.from, f.team(picks[0]!.from).players.length)
}
f.begin(f.save.userTeam)
console.log('begun', f.settingUp, f.save.nextSeason, 'games', f.schedule.games.length)
console.log('wjc pool', f.save.wjcPool?.season, f.save.wjcPool?.players.length, 'worldJuniors', f.save.worldJuniors)
{ const W = await import('../src/franchise/wjc'); const P = f.save.wjcPool?.players ?? []
  const ends = W.wjcEndsFor(f.structure.season)
  console.log(' eligible by country (fictional new):', W.WJC_COUNTRIES.map((c) => `${c.code} ${P.filter((p) => W.isEligible(p, c, ends)).length}(${P.filter((p) => W.isEligible(p, c, ends) && p.bio?.fictional).length})`).join(' '))
  const y = P.filter((p) => p.bio?.fictional && !p.bio?.fhmId).slice(0, 3).map((p) => `${p.name} ${p.bio?.nationality} ${p.bio?.born} ${p.pref}`); console.log(' e.g.', y.join(' | ')) }
console.log('semis', f.structure.season, semis())
{ const keep = f.save.wjcPool; delete f.save.wjcPool; f.save.worldJuniors = false
  const { repairWjcPool } = await import('../src/app/wjc-pool'); const ok = await repairWjcPool(f, game)
  console.log('repair', ok, f.save.wjcPool?.players.length, f.save.worldJuniors, 'due', f.wjcWaiting()); f.save.wjcPool = keep }
console.log('new season', f.structure.season, 'days', f.structure.schedule.firstDay, f.structure.schedule.lastDay, 'games', f.schedule.games.length, 'today', f.today)
const sizes = f.refs.map((x) => f.team(x.key).players.length)
console.log('roster sizes min', Math.min(...sizes), 'max', Math.max(...sizes), '| user roster', f.team(user).players.length, 'lines', f.team(user).lines.length)
sim()
console.log('season 2 champion', f.playoffs?.champion, 'over', f.seasonOver())
const o2 = await startOffseason(f, game); for (const c of [...o2.checkIns]) checkIn(o2, c); await beginRecruiting(f, game)
console.log('2nd off-season recruits', o2.recruiting.recruits.length, 'graduated', Object.values(o2.departed).flat().filter((d) => d.why === 'graduated').length)
{ // The added team rolls over too
  const before = f.team('NEW').players.map((p) => p.name)
  for (let w = 0; w < 5; w++) (await import('../src/franchise/recruiting')).endWeek(f.save.offseason!.recruiting as any, f.save.userTeam)
  await confirmDevelopment(f, game); await finishOffseason(f, game)
  const after = f.team('NEW').players.map((p) => p.name)
  console.log('NEW roster: before', before.length, 'after', after.length, 'kept', after.filter((n) => before.includes(n)).length, '| set-up', f.settingUp, f.structure.season)
}
