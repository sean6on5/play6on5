// NHL ratings weighed toward real impact (Sean 2026-12-03). For each player in an NHL season's
// league file who played in the NHL that season or the one before (Sean 2026-12-05: the season the
// roster is for and the one before it, so a sim follows the real season; it was the two before; the
// season's own stats come from the next FHM export, its players matched by name and birth date;
// a season with no next export yet, 2026-27: the two before, as it was):
// 1. his point shares per game over those seasons in which he played at least 20 games (goalies 10),
//    so an injured season counts at its rate (tools/point-shares.ts perGame); no such season: his
//    FHM ratings stay;
// 2. its percentile among every NHL player measured over the same two seasons (Sean 2026-12-03;
//    tools/data/nhl-ps-history.json, from tools/ps-history.ts; skaters and goalies apart);
// 3. his NHL 94 overall from FHM (as the league file has it);
// 4. his ratings moved one step at a time toward halfway between the two (88th percentile, 64
//    overall: 76), stopping at the step that gets closest. Awareness, finesse, shooting and physical
//    ratings move first, a step at a time on the lowest (up) or highest (down) of them; skating
//    (speed, agility) only once those are all at 6 (up) or 1 (down). Goalies: awareness (defensive,
//    puck control), glove and stick sides before agility. Ratings that don't count toward the
//    overall aren't moved.
// No overall moves more than 15 either way (Sean 2026-12-10; tools/scale-to.ts MAX_MOVE).
// Then each team's lines are rebuilt. The player's bio keeps `pointShares` {per82, seasons, pct, from, to}.
// Usage: tsx tools/apply-point-shares.ts <preset folder> <its FHM .lg export>
import fs from 'node:fs'
import path from 'node:path'
import { lastTwoSeasons, perGame, MIN_GAMES, csv } from './point-shares'
import { scaleCapped } from './scale-to'
import { buildPositionLines } from '../src/franchise/position-lines'
import { emptyLineSlots } from '../../NOSE4Web Source/src/core/lines'
import { NHL94_SNES } from '../../NOSE4Web Source/src/core/games'
import { overallRating } from '../../NOSE4Web Source/src/core/rating'
import type { Team } from '../../NOSE4Web Source/src/core/team'

const ovr = (a: number[], g: boolean) => overallRating(a, g, NHL94_SNES)

const history: Record<string, [string, number][]> = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'data/nhl-ps-history.json'), 'utf8'))
function percentiles(before: number) {
  // Against the same two seasons (Sean 2026-12-03): everyone's rolling measure as of the season
  // before, so each era is judged by its own scoring, teams and standings points.
  // (A season with none, the 2004-05 lockout: the latest before it.)
  const at = Math.max(...Object.keys(history).map(Number).filter((y) => y <= before && (history[y]?.length ?? 0) >= 50))
  const of = (g: boolean) => (history[at] ?? []).slice().filter(([r]) => (r === 'G') === g).map((x) => x[1]).sort((x, y) => x - y)
  const sk = of(false), gl = of(true)
  // Share below, half the ties.
  const pct = (v: number[], x: number) => { let lo = 0, hi = 0; for (const y of v) { if (y < x) lo++; else if (y === x) hi++ } return v.length ? (100 * (lo + hi / 2)) / v.length : 50 }
  // Too little history (the first NHL seasons): no adjustment.
  return (x: number, g: boolean) => ((g ? gl : sk).length < (g ? 8 : 60) ? null : pct(g ? gl : sk, x))
}

const [preset, lg] = process.argv.slice(2)
const file = path.join(preset, 'league.json')
const league = JSON.parse(fs.readFileSync(file, 'utf8'))
const season = Number(String(league.franchise?.season ?? path.basename(preset).replace(/^nhl-/, '')).slice(0, 4))
// The season itself and the one before, from the next export (by its ids, mapped from this export's).
const nextLg = path.join(path.dirname(lg), `${season + 1}-${season + 2}.lg`)
const useNext = fs.existsSync(path.join(nextLg, 'player_master.csv'))
let ps = lastTwoSeasons(lg, season)
if (useNext) {
  // Birth dates are written "1997-1-13" in some exports, "1997-01-13" in others.
  const dob = (d: string) => d.trim().split('-').map((x) => x.padStart(2, '0')).join('-')
  const who = (r: Record<string, string>) => `${(r['First Name'] ?? '').trim()} ${(r['Last Name'] ?? '').trim()}|${dob(r['Date Of Birth'] ?? '')}`
  const nextId = new Map<string, string>(), dup = new Set<string>()
  for (const r of csv(nextLg, 'player_master.csv')) { const k = who(r); if (nextId.has(k)) dup.add(k); nextId.set(k, r.PlayerId) }
  const later = lastTwoSeasons(nextLg, season + 1)
  ps = new Map()
  for (const r of csv(lg, 'player_master.csv')) {
    const k = who(r), id = nextId.get(k)
    if (!id || dup.has(k)) continue
    const t = later.get(id)
    if (t) ps.set(r.PlayerId, { ...t, id: r.PlayerId })
  }
}
const pctOf = percentiles(useNext ? season : season - 1)
console.log(`${path.basename(preset)}: point shares from ${useNext ? `${season}-${String(season + 1).slice(2)} and ${season - 1}-${String(season).slice(2)}` : `${season - 1}-${String(season).slice(2)} and ${season - 2}-${String(season - 1).slice(2)} (no later export)`}`)

interface P { name: string; role?: string; attributes: number[]; bio?: Record<string, unknown> & { fhmId?: number; pointShares?: unknown; position?: string } }
const moves: { name: string; from: number; to: number; avg: number; pct: number }[] = []
function apply(p: P) {
  const id = p.bio?.fhmId
  if (id === undefined) return
  // Run again: from his FHM ratings, kept the first time (also when he no longer gets an adjustment:
  // a stale one from an earlier run is undone, Sean 2026-12-10).
  const kept = (p.bio?.pointShares as { fhm?: number[] } | undefined)?.fhm
  if (kept) p.attributes = kept.slice()
  const x = ps.get(String(id))
  if (!x) { delete p.bio!.pointShares; return }
  const goalie = p.role ? p.role === 'G' : p.bio?.position === 'G'
  if ((x.role === 'G') !== goalie) { delete p.bio!.pointShares; return }
  const fhm = p.attributes.slice()
  const m = perGame(x)
  if (!m) { delete p.bio!.pointShares; return }
  const from = ovr(p.attributes, goalie), pct = pctOf(m.rate, goalie)
  if (pct === null) { delete p.bio!.pointShares; return }
  const target = Math.round((from + pct) / 2)
  p.attributes = scaleCapped(p.attributes, goalie, target)
  const to = ovr(p.attributes, goalie)
  p.bio!.pointShares = { per82: Math.round(m.rate * 82 * 10) / 10, seasons: m.seasons, pct: Math.round(pct), from, to, fhm }
  moves.push({ name: p.name, from, to, avg: m.rate * 82, pct })
}
for (const t of league.teams) for (const p of t.players) apply(p)
const fr = league.franchise ?? {}
for (const list of Object.values(fr.prospects ?? {}) as P[][]) for (const p of list) apply(p)
for (const p of (fr.freeAgentPool ?? []) as P[]) apply(p)
for (const p of (fr.draftPool ?? []) as P[]) apply(p)
// Lines, rebuilt for the new ratings.
const empty = emptyLineSlots(league.teams as Team[])
for (const t of league.teams) t.lines = buildPositionLines({ ...t, freeBytes: 0 } as unknown as Team, NHL94_SNES, t.lines.map((_: unknown, i: number) => i), empty).lines
fs.writeFileSync(file, JSON.stringify(league))

const up = moves.filter((m) => m.to > m.from), down = moves.filter((m) => m.to < m.from)
console.log(`${path.basename(preset)}: ${moves.length} players with NHL seasons; ${up.length} up, ${down.length} down, ${moves.length - up.length - down.length} same`)
if (process.env.SHOW) {
  const fmt = (m: (typeof moves)[number]) => `${m.name} ${m.from}->${m.to} (${m.avg.toFixed(1)} PS/82, ${m.pct.toFixed(0)}%)`
  console.log(' biggest up:', moves.slice().sort((a, b) => b.to - b.from - (a.to - a.from)).slice(0, 12).map(fmt).join(' | '))
  console.log(' biggest down:', moves.slice().sort((a, b) => a.to - a.from - (b.to - b.from)).slice(0, 12).map(fmt).join(' | '))
  for (const n of (process.env.SHOW ?? '').split(',').filter((s) => s.length > 1)) { const m = moves.find((x) => x.name === n); if (m) console.log(' ', fmt(m)) }
}
