// NCAA ratings weighed toward real impact (Sean 2026-12-10), as tools/apply-point-shares.ts does for
// the NHL. For each returning player in the NCAA preset (one who played NCAA games in 2025-26, by his
// FHM id in the 2026-27 export the preset comes from; freshmen and anyone else with no 2025-26 NCAA
// games keep their FHM ratings):
// 1. his 2025-26 NCAA point shares per game (tools/point-shares.ts, league 14; FHM keeps no NCAA ice
//    time, so it's estimated from games played, defencemen counting 1.4), if he played at least
//    MIN_GP games (fewer: his FHM ratings stay);
// 2. its percentile among every NCAA player who played that many games in 2025-26 (skaters and
//    goalies apart);
// 3. the overall at that same percentile among those returning players' own FHM overalls (unlike the
//    NHL's, which aims at the percentile itself: here that took returning players 4 to 5 points down
//    on average against the freshmen, who aren't moved; this keeps the league's level where FHM has it);
// 4. his ratings moved toward halfway between his FHM overall and that (tools/scale-to.ts).
// Run it again after the NCAA preset is rebuilt from FHM.
// No overall moves more than 15 either way (Sean 2026-12-10; tools/scale-to.ts MAX_MOVE).
// Then each team's lines are rebuilt. The player's bio keeps `pointShares` {per34, seasons, pct, from, to, fhm}.
// Usage: tsx tools/apply-ncaa-point-shares.ts <preset folder> <its FHM .lg export>   (DRY=1: report only)
import fs from 'node:fs'
import path from 'node:path'
import { seasonPointShares, type PlayerPs } from './point-shares'
import { scaleCapped } from './scale-to'
import { buildPositionLines } from '../src/franchise/position-lines'
import { emptyLineSlots } from '../../NOSE4Web Source/src/core/lines'
import { NHL94_SNES } from '../../NOSE4Web Source/src/core/games'
import { overallRating } from '../../NOSE4Web Source/src/core/rating'
import type { Team } from '../../NOSE4Web Source/src/core/team'

const NCAA = 14
export const MIN_GP = { skater: 10, goalie: 10 }
const ovr = (a: number[], g: boolean) => overallRating(a, g, NHL94_SNES)

const [preset, lg] = process.argv.slice(2)
const file = path.join(preset, 'league.json')
const league = JSON.parse(fs.readFileSync(file, 'utf8'))
const season = Number(String(league.franchise?.season ?? path.basename(preset).replace(/^ncaa-/, '')).slice(0, 4))
const last = season - 1
const ps = new Map<string, PlayerPs>(seasonPointShares(lg, last, NCAA).map((p) => [p.id, p]))
const enough = (p: PlayerPs) => p.gp >= (p.role === 'G' ? MIN_GP.goalie : MIN_GP.skater)
const pool = (g: boolean) => [...ps.values()].filter((p) => enough(p) && (p.role === 'G') === g).map((p) => p.ps / p.gp).sort((a, b) => a - b)
const sk = pool(false), gl = pool(true)
// Share below, half the ties.
const pctOf = (x: number, g: boolean) => { const v = g ? gl : sk; let lo = 0, hi = 0; for (const y of v) { if (y < x) lo++; else if (y === x) hi++ } return (100 * (lo + hi / 2)) / v.length }
console.log(`${path.basename(preset)}: NCAA point shares from ${last}-${String(season).slice(2)}; ${sk.length} skaters and ${gl.length} goalies measured`)

// The overall at a percentile of the returning players' own FHM overalls (skaters and goalies apart).
const overalls: Record<'s' | 'g', number[]> = { s: [], g: [] }
function matchOverall(pct: number, g: boolean) { const v = overalls[g ? 'g' : 's']; return v[Math.min(v.length - 1, Math.max(0, Math.floor((pct / 100) * v.length)))] }
interface P { name: string; role?: string; pref?: string; attributes: number[]; bio?: Record<string, unknown> & { fhmId?: number; pointShares?: unknown; position?: string } }
const moves: { name: string; team: string; from: number; to: number; per34: number; pct: number; gp: number; goalie: boolean }[] = []
let fresh = 0, few = 0
function apply(p: P, team: string) {
  const id = p.bio?.fhmId
  if (id === undefined) return
  // Run again: from his FHM ratings, kept the first time.
  const kept = (p.bio?.pointShares as { fhm?: number[] } | undefined)?.fhm
  if (kept) p.attributes = kept.slice()
  const x = ps.get(String(id))
  if (!x) { fresh++; delete p.bio!.pointShares; return }
  if (!enough(x)) { few++; delete p.bio!.pointShares; return }
  const goalie = p.bio?.position === 'G' || p.pref === 'G' || p.role === 'G'
  if ((x.role === 'G') !== goalie) { delete p.bio!.pointShares; return }
  const fhm = p.attributes.slice()
  const rate = x.ps / x.gp, pct = pctOf(rate, goalie)
  const from = ovr(p.attributes, goalie)
  const aim = matchOverall(pct, goalie)
  p.attributes = scaleCapped(p.attributes, goalie, Math.round((from + aim) / 2))
  const to = ovr(p.attributes, goalie)
  p.bio!.pointShares = { per34: Math.round(rate * 34 * 10) / 10, seasons: 1, pct: Math.round(pct), from, to, fhm }
  moves.push({ name: p.name, team, from, to, per34: rate * 34, pct, gp: x.gp, goalie })
}
for (const t of league.teams) for (const p of t.players as P[]) {
  const x = ps.get(String(p.bio?.fhmId)), g = p.bio?.position === 'G' || p.pref === 'G'
  if (x && enough(x) && (x.role === 'G') === g) overalls[g ? 'g' : 's'].push(ovr((p.bio?.pointShares as { fhm?: number[] } | undefined)?.fhm ?? p.attributes, g))
}
overalls.s.sort((a, b) => a - b); overalls.g.sort((a, b) => a - b)
for (const t of league.teams) for (const p of t.players) apply(p, String(t.placeName ?? t.names?.[0] ?? ''))
const fr = league.franchise ?? {}
for (const list of Object.values(fr.prospects ?? {}) as P[][]) for (const p of list) apply(p, 'prospect')
for (const p of (fr.freeAgentPool ?? []) as P[]) apply(p, 'FA')
for (const p of (fr.draftPool ?? []) as P[]) apply(p, 'draft')

const up = moves.filter((m) => m.to > m.from), down = moves.filter((m) => m.to < m.from)
console.log(`${moves.length} returning players rated; ${up.length} up, ${down.length} down, ${moves.length - up.length - down.length} same; ${fresh} with no ${last}-${String(season).slice(2)} NCAA games untouched; ${few} under ${MIN_GP.skater} games untouched`)
if (process.env.REPORT) fs.writeFileSync(process.env.REPORT, JSON.stringify(moves))
if (!process.env.DRY) {
  const empty = emptyLineSlots(league.teams as Team[])
  for (const t of league.teams) t.lines = buildPositionLines({ ...t, freeBytes: 0 } as unknown as Team, NHL94_SNES, t.lines.map((_: unknown, i: number) => i), empty).lines
  fs.writeFileSync(file, JSON.stringify(league))
  console.log('written', file)
}
