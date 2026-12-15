// Trade values for a few players and picks in an NHL preset (src/franchise/trade-value.ts).
// Usage: tsx tools/trade-value-test.ts [preset] [names, comma-separated]
import fs from 'node:fs'
import { NHL94_SNES } from '../../NOSE4Web Source/src/core/games'
import { overallRating } from '../../NOSE4Web Source/src/core/rating'
import { pickYearFactor, marketOf, pickCurve, pickRisk, psFor, tradeValue, type TvRole, type TvPlayer } from '../src/franchise/trade-value'
const preset = process.argv[2] ?? "nhl-2026-27"
const names = (process.argv[3] ?? 'Sidney Crosby,Macklin Celebrini,Andrei Vasilevskiy,Darnell Nurse,Gavin McKenna').split(',')
const l = JSON.parse(fs.readFileSync(`public/presets/${preset}/league.json`, 'utf8'))
const season = l.franchise.season as string
const roleOf = (p: any): TvRole => (p.bio?.position === 'G' || p.role === 'G' ? 'G' : /D/.test(p.bio?.position ?? p.role ?? '') ? 'D' : 'F')
const ovr = (p: any) => overallRating(p.attributes, roleOf(p) === 'G', NHL94_SNES)
const yearsLeft = (c: any) => (c?.years ?? []).filter((y: any) => y.season >= season && y.major > 0).length
// Each team's top goalie plays most.
const depthOf = new Map<any, number>()
const strength: { key: string; s: number }[] = []
for (const t of l.teams) {
  const gs = t.players.filter((p: any) => roleOf(p) === 'G').sort((a: any, b: any) => ovr(b) - ovr(a)); gs.forEach((g: any, i: number) => depthOf.set(g, i + 1))
  const top = (r: TvRole, n: number) => t.players.filter((p: any) => roleOf(p) === r).map(ovr).sort((a: number, b: number) => b - a).slice(0, n)
  const xs = [...top('F', 12), ...top('D', 6), ...top('G', 1)]
  strength.push({ key: t.league.key, s: xs.reduce((a, b) => a + b, 0) / xs.length })
}
const m = marketOf(l.teams.flatMap((t: any) => t.players.map((p: any) => ({ salary: p.bio?.contract?.salary ?? 0, ps: psFor(ovr(p), roleOf(p), depthOf.get(p) ?? 1) }))))
console.log(`${preset}: league minimum $${(m.min / 1e6).toFixed(3)}M, $${(m.perPs / 1e6).toFixed(2)}M a point share above it, entry-level $${(m.elc / 1e6).toFixed(3)}M`)
const onRoster = new Set(l.teams.flatMap((t: any) => t.players))
const asTv = (p: any): TvPlayer => {
  const c = p.bio?.contract, yrs = yearsLeft(c)
  return { inNhl: onRoster.has(p), name: p.name, role: roleOf(p), age: p.bio?.age ?? 20, overall: ovr(p), potential: p.bio?.potential, depth: depthOf.get(p) ?? 1, knownPeak: p.bio?.fhmPotential !== undefined, salary: yrs ? c.salary : undefined, years: yrs || undefined }
}
const all = [...l.teams.flatMap((t: any) => t.players), ...Object.values(l.franchise.prospects).flat(), ...l.franchise.freeAgentPool, ...l.franchise.draftPool] as any[]
const show = (label: string, p: TvPlayer) => {
  const v = tradeValue(p, m)
  console.log(`\n${label}: ${v.value.toFixed(1)} PS  (${p.role}, age ${p.age}, overall ${p.overall}, potential ${p.potential ?? '-'}★, ${v.stage}, $${(v.salary / 1e6).toFixed(2)}M x ${v.years}${p.salary ? '' : ' (entry-level, assumed)'})`)
  for (const x of v.lines) console.log(`   ${x.ps >= 0 ? '+' : ''}${x.ps.toFixed(1)}  ${x.label}`)
}
for (const n of names) { const p = all.find((x) => x.name === n); if (!p) { console.log(`\n${n}: not found`); continue } show(n, asTv(p)) }
// Picks: weakest team picks first; the draft pool's own order.
strength.sort((a, b) => a.s - b.s)
const pool = l.franchise.draftPool as any[]
// A pick: the perfect-draft curve over the pool's prospects (each valued joining next season), then its risk.
const curve = pickCurve(pool.map((p) => tradeValue({ ...asTv(p), inNhl: false, salary: undefined, years: undefined, arrives: 1 }, m).value))
const pickValue = (slot: number) => { const raw = curve(slot) * pickYearFactor(Number(season.slice(0, 4)) + 1, Number(season.slice(0, 4))), risk = pickRisk(slot, l.teams.length); return { value: raw * risk, raw, risk } }
for (const [team, round] of [[strength[0].key, 1], [strength[1].key, 1], [strength[2].key, 1], [strength[3].key, 1], [strength[9].key, 1], [strength[10].key, 1], [strength[15].key, 1], [strength[31].key, 1], [strength[0].key, 2], [strength[15].key, 2], [strength[15].key, 3], [strength[31].key, 3]] as [string, number][]) {
  const slot = (round - 1) * l.teams.length + strength.findIndex((x) => x.key === team) + 1
  const v = pickValue(slot)
  console.log(`\n${team} ${Number(season.slice(0, 4)) + 1} round ${round} pick (projected #${slot}): ${v.value.toFixed(1)} PS  (${v.raw.toFixed(1)} x ${v.risk})`)
}
// The prospect at #1, in full.
show(`#1 prospect (${pool[0].name}) as a pick`, { ...asTv(pool[0]), inNhl: false, salary: undefined, years: undefined, arrives: 1 })
