// Real 2026-27 trades valued by the trade model (src/franchise/trade-value.ts), each side as its own
// window sees it. Usage: tsx tools/trade-check.ts
import fs from 'node:fs'
import { NHL94_SNES } from '../../NOSE4Web Source/src/core/games'
import { overallRating } from '../../NOSE4Web Source/src/core/rating'
import { pickYearFactor, marketOf, pickCurve, pickRisk, psFor, tradeValue, windowOf, windowMultiplier, DISCOUNT, type TvRole, type TvPlayer, type Window } from '../src/franchise/trade-value'
// PRESET=nhl-2009-10 TEAMS=CHI,DET to show other seasons' windows (no trades).
const l = JSON.parse(fs.readFileSync(`public/presets/${process.env.PRESET ?? 'nhl-2026-27'}/league.json`, 'utf8'))
const season = l.franchise.season as string, N = l.teams.length
const roleOf = (p: any): TvRole => (p.bio?.position === 'G' || p.role === 'G' ? 'G' : /D/.test(p.bio?.position ?? p.role ?? '') ? 'D' : 'F')
const ovr = (p: any) => overallRating(p.attributes, roleOf(p) === 'G', NHL94_SNES)
const yearsLeft = (c: any) => (c?.years ?? []).filter((y: any) => y.season >= season && y.major > 0).length
const depthOf = new Map<any, number>(), strength: Record<string, number> = {}
for (const t of l.teams) {
  const gs = t.players.filter((p: any) => roleOf(p) === 'G').sort((a: any, b: any) => ovr(b) - ovr(a)); gs.forEach((g: any, i: number) => depthOf.set(g, i + 1))
  const top = (r: TvRole, n: number) => t.players.filter((p: any) => roleOf(p) === r).map(ovr).sort((a: number, b: number) => b - a).slice(0, n)
  const xs = [...top('F', 12), ...top('D', 6), ...top('G', 1)]
  strength[t.league.key] = xs.reduce((a, b) => a + b, 0) / xs.length
}
const m = marketOf(l.teams.flatMap((t: any) => t.players.map((p: any) => ({ salary: p.bio?.contract?.salary ?? 0, ps: psFor(ovr(p), roleOf(p), depthOf.get(p) ?? 1) }))))
const onRoster = new Set(l.teams.flatMap((t: any) => t.players))
const asTv = (p: any): TvPlayer => { const c = p.bio?.contract, yrs = yearsLeft(c); return { inNhl: onRoster.has(p), name: p.name, role: roleOf(p), age: p.bio?.age ?? 20, overall: ovr(p), potential: p.bio?.potential, depth: depthOf.get(p) ?? 1, knownPeak: p.bio?.fhmPotential !== undefined, salary: yrs ? c.salary : undefined, years: yrs || undefined } }
const all = [...l.teams.flatMap((t: any) => t.players), ...Object.values(l.franchise.prospects).flat(), ...l.franchise.freeAgentPool, ...l.franchise.draftPool] as any[]
// Young talent pool (Sean 2026-12-03): every player under 25 the team has, on its NHL roster or among
// its prospects, by trade value (a negative value counts 0).
const pool: Record<string, number> = {}
const young = (p: any) => (p.bio?.age ?? 99) < 25
for (const t of l.teams) pool[t.league.key] = t.players.filter(young).reduce((s: number, p: any) => s + Math.max(0, tradeValue(asTv(p), m).value), 0)
for (const [k, list] of Object.entries(l.franchise.prospects) as [string, any[]][]) pool[k] = (pool[k] ?? 0) + list.filter(young).reduce((s, p) => s + Math.max(0, tradeValue({ ...asTv(p), inNhl: false }, m).value), 0)
const rank = (o: Record<string, number>) => { const keys = Object.keys(o).sort((a, b) => o[b] - o[a]); return (k: string) => keys.indexOf(k) + 1 }
const rRank = rank(strength), pRank = rank(pool)
// TC_WINDOW='MTL=All in;DET=Tear down' to try other windows.
const forced = Object.fromEntries((process.env.TC_WINDOW ?? '').split(';').filter(Boolean).map((x) => x.split('=')))
const windowFor = (k: string): Window => (forced[k] as Window) ?? windowOf(rRank(k), pRank(k), N)
// Picks: the perfect-draft curve; the original team's spot by roster strength in 2027, mid-round later; 10% less a year out.
const curve = pickCurve((l.franchise.draftPool as any[]).map((p) => tradeValue({ ...asTv(p), inNhl: false, salary: undefined, years: undefined, arrives: 1 }, m).value))
const weakest = Object.keys(strength).sort((a, b) => strength[a] - strength[b])
const pickValue = (team: string, year: number, round: number) => {
  const spot = year === 2027 ? weakest.indexOf(team) + 1 : Math.ceil(N / 2), slot = (round - 1) * N + spot
  return curve(slot) * pickRisk(slot, N) * DISCOUNT ** (year - 2027) * pickYearFactor(year, Number(season.slice(0, 4)))
}
type Item = { name: string } | { pick: [string, number, number] }
const value = (it: Item, window: Window, outgoing: boolean): { label: string; raw: number; adj: number } => {
  if ('pick' in it) { const [t, y, r] = it.pick, v = pickValue(t, y, r); return { label: `${t} ${y} round ${r}`, raw: v, adj: v * windowMultiplier(window, { kind: 'pick' }, outgoing) } }
  const p = all.find((x) => x.name === it.name)
  if (!p) return { label: `${it.name} (not in the 2026-27 file)`, raw: 0, adj: 0 }
  const tv = asTv(p), v = tradeValue(tv, m).value
  const mult = windowMultiplier(window, { kind: tv.inNhl ? 'roster' : 'prospect', years: tv.years, age: tv.age, overall: tv.overall }, outgoing)
  return { label: `${it.name} (${tv.role} ${tv.age}, ${tv.overall}${tv.inNhl ? '' : ', prospect'}${tv.salary ? `, $${(tv.salary / 1e6).toFixed(2)}M x ${tv.years}` : ''})`, raw: v, adj: v * mult }
}
const trades: { date: string; a: string; b: string; aGets: Item[]; bGets: Item[] }[] = [
  { date: 'Nov 22', a: 'MTL', b: 'DET', aGets: [{ name: 'Dylan Larkin' }, { pick: ['DET', 2027, 3] }, { pick: ['DET', 2028, 2] }], bGets: [{ name: 'Michael Hage' }, { name: 'Kirby Dach' }, { name: 'Sam Montembeault' }, { pick: ['MTL', 2027, 1] }, { pick: ['MTL', 2029, 1] }, { pick: ['MTL', 2027, 2] }, { pick: ['MTL', 2028, 4] }] },
  { date: 'Nov 1', a: 'NSH', b: 'SEA', aGets: [{ name: 'Shane Wright' }], bGets: [{ name: 'Matthew Wood' }] },
  { date: 'Oct 23', a: 'NJD', b: 'WPG', aGets: [{ name: 'Connor Hellebuyck' }], bGets: [{ name: 'Dawson Mercer' }, { name: 'Nicolas Daws' }, { name: 'Nick Bjugstad' }, { name: 'Alexander Command' }, { pick: ['NJD', 2029, 2] }, { pick: ['NJD', 2027, 7] }] },
  { date: 'Sep 28', a: 'TOR', b: 'CBJ', aGets: [{ name: 'Kirill Marchenko' }, { name: 'Miles Wood' }, { name: 'Elvis Merzlikins' }], bGets: [{ name: 'Matthew Knies' }, { name: 'Steven Lorentz' }, { name: 'Emil Andrae' }, { pick: ['TOR', 2027, 2] }] },
  { date: 'Jul 1', a: 'UTA', b: 'NYR', aGets: [{ name: 'Vincent Trocheck' }], bGets: [{ name: 'Sean Durzi' }, { name: 'Cole Beaudoin' }, { pick: ['UTA', 2027, 3] }] },
  { date: 'Jul 1', a: 'SJS', b: 'EDM', aGets: [{ name: 'Darnell Nurse' }], bGets: [{ name: 'Shakir Mukhamadullin' }, { name: 'Zachary Sharp' }] },
  { date: 'Jul 1', a: 'NYR', b: 'VAN', aGets: [{ name: 'Marcus Pettersson' }], bGets: [{ pick: ['NYR', 2030, 1] }] },
]
console.log('Young talent (under 25): ' + Object.keys(pool).sort((a, b) => pool[b] - pool[a]).map((k) => `${k} ${pool[k].toFixed(0)}`).join(' '))
console.log('Windows: ' + Object.keys(strength).sort((a, b) => rRank(a) - rRank(b)).map((k) => `${k} ${rRank(k)}/${pRank(k)} ${windowFor(k)}`).join(' | '))
if (process.env.TEAMS) {
  for (const k of process.env.TEAMS.split(',')) {
    const t = l.teams.find((x: any) => x.league.key === k)
    if (!t) { console.log(`${k}: not in ${season}`); continue }
    const ys = [...t.players.filter(young), ...((l.franchise.prospects[k] ?? []) as any[]).filter(young)].map((p: any) => ({ p, v: tradeValue(onRoster.has(p) ? asTv(p) : { ...asTv(p), inNhl: false }, m).value })).sort((a, b) => b.v - a.v)
    console.log(`${season} ${k}: roster #${rRank(k)} (${strength[k].toFixed(1)}), young talent #${pRank(k)} (${pool[k].toFixed(0)}) -> ${windowFor(k)}`)
    console.log(`   best young: ${ys.slice(0, 5).map((x) => `${x.p.name} ${x.p.bio?.age} (${x.v.toFixed(0)})`).join(', ')}`)
  }
  process.exit(0)
}
for (const t of trades) {
  console.log(`\n${t.date}: ${t.a} (${windowFor(t.a)}) - ${t.b} (${windowFor(t.b)})`)
  for (const [team, gets, gives] of [[t.a, t.aGets, t.bGets], [t.b, t.bGets, t.aGets]] as [string, Item[], Item[]][]) {
    const w = windowFor(team), g = gets.map((x) => value(x, w, false)), o = gives.map((x) => value(x, w, true))
    const sum = (xs: typeof g, k: 'raw' | 'adj') => xs.reduce((s, x) => s + x[k], 0)
    console.log(`  ${team} gets ${sum(g, 'raw').toFixed(1)} PS (${w}: ${sum(g, 'adj').toFixed(1)}), gives ${sum(o, 'raw').toFixed(1)} (${sum(o, 'adj').toFixed(1)}) -> net ${(sum(g, 'adj') - sum(o, 'adj')).toFixed(1)}`)
    for (const x of g) console.log(`     + ${x.raw.toFixed(1)}  ${x.label}`)
  }
}
