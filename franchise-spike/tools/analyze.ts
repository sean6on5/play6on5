// Summarises box scores (from tools/collect.ts, or simulated) so the sim can be tuned to them.
// npx tsx tools/analyze.ts <league dir> <games.jsonl> [more.jsonl ...]
import fs from 'fs'
import { loadLeague } from './cpu-game'
import { skaterRatings, goalieRating } from '../src/franchise/sim'
import type { BoxScore } from '../src/boxscore'

export interface Row { home: number; away: number; box: BoxScore }

export function summarise(rows: Row[], teams: { players: { name: string; attributes: number[] }[]; lines: number[][]; goalieNibbles: number[] }[], wide: boolean) {
  const gc = (t: (typeof teams)[number]) => { for (let i = 3; i >= 0; i--) if (t.goalieNibbles[i]) return i + 1; return 0 }
  const tg: Record<string, number[]> = {}
  const add = (k: string, v: number) => { (tg[k] ??= []).push(v) }
  let ties = 0, ot = 0, otGoals = 0, homeWins = 0, maxOtGoals = 0
  const assistsN = [0, 0, 0]
  const shotsBy = { F: 0, D: 0 }, goalsBy = { F: 0, D: 0 }
  const lineToi = [0, 0, 0, 0], lineCount = [0, 0, 0, 0]
  const strength: Record<string, number> = {}
  let goalieToi = 0, goalieN = 0
  const regress: { x: number; y: number }[] = []          // shots for vs offence - opp defence
  const shooting: { x: number; shots: number; goals: number }[] = []
  const saving: { x: number; shots: number; goals: number }[] = []
  for (const r of rows) {
    const b = r.box
    const sides = [{ side: 'home' as const, t: teams[r.home] }, { side: 'away' as const, t: teams[r.away] }]
    const hg = b.home.goals, ag = b.away.goals
    if (hg === ag) ties++
    if (hg > ag) homeWins++
    const regulation = 3 * Number(process.env.PERIOD_SECONDS ?? 300)
    const overtime = b.goals.some((g) => g.period === 3) || b.home.players.slice(0, 4).some((p) => p.toiSecs > regulation + 60)
    if (overtime) ot++
    const og = b.goals.filter((g) => g.period === 3).length; otGoals += og; maxOtGoals = Math.max(maxOtGoals, og)
    for (const g of b.goals) { assistsN[Math.min(2, g.assists.length)]++; strength[g.strength] = (strength[g.strength] ?? 0) + 1 }
    for (const [k, s] of sides.entries()) {
      const L = b[s.side], O = b[sides[1 - k].side]
      for (const key of ['goals', 'shots', 'ppGoals', 'powerPlays', 'penalties', 'pim', 'faceoffsWon', 'checks', 'passesTried', 'passesMade', 'attackZoneSecs', 'breakaways', 'breakawayGoals', 'oneTimers', 'oneTimerGoals', 'penaltyShots', 'penaltyShotGoals', 'shGoals'] as const) add(key, L[key])
      add('faceoffsTotal', L.faceoffsWon + O.faceoffsWon)
      const t = s.t, g = gc(t)
      const isD = (i: number) => t.lines.slice(1, 4).some((l) => l[1] - 1 === i || l[2] - 1 === i)
      L.players.slice(0, t.players.length).forEach((p, i) => {
        if (i < g) {
          if (p.toiSecs) { goalieToi += p.toiSecs; goalieN++ }
          if (p.shots) saving.push({ x: goalieRating(t.players[i].attributes, wide), shots: p.shots, goals: p.goals })
          return
        }
        const pos = isD(i) ? 'D' : 'F'
        shotsBy[pos] += p.shots; goalsBy[pos] += p.goals
        if (p.shots) shooting.push({ x: skaterRatings(t.players[i].attributes, wide).shooting, shots: p.shots, goals: p.goals })
        // Ice time by the first even-strength line the player is on.
        const line = [1, 2, 3].find((l) => t.lines[l].slice(1, 6).includes(i + 1))
        lineToi[line ?? 0] += p.toiSecs; lineCount[line ?? 0]++
      })
      // Team offence v the other team's defence, from their three even-strength lines.
      const ot2 = sides[1 - k].t
      const unitAvg = (tt: typeof t, key: 'offence' | 'defence') => {
        const gg = gc(tt), ids = new Set(tt.lines.slice(1, 4).flatMap((l) => [1, 2, 3, 4, 5].map((q) => l[q] - 1)).filter((i) => i >= gg))
        const v = [...ids].map((i) => skaterRatings(tt.players[i].attributes, wide)[key]); return v.reduce((a, c) => a + c, 0) / v.length
      }
      regress.push({ x: unitAvg(t, 'offence') - unitAvg(ot2, 'defence'), y: L.shots })
    }
  }
  const n = rows.length
  const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length
  const sd = (v: number[]) => { const m = mean(v); return Math.sqrt(mean(v.map((x) => (x - m) ** 2))) }
  const slope = (pts: { x: number; y: number }[]) => { const mx = mean(pts.map((p) => p.x)), my = mean(pts.map((p) => p.y)); return pts.reduce((a, p) => a + (p.x - mx) * (p.y - my), 0) / pts.reduce((a, p) => a + (p.x - mx) ** 2, 0) / my }
  // Shooting % by shooter rating: top half v bottom half.
  const sorted = [...shooting].sort((a, b) => a.x - b.x)
  const half = (xs: typeof shooting) => xs.reduce((a, s) => a + s.goals, 0) / xs.reduce((a, s) => a + s.shots, 0)
  const lo = sorted.slice(0, sorted.length / 2), hi = sorted.slice(sorted.length / 2)
  const gs = [...saving].sort((a, b) => a.x - b.x)
  const glo = gs.slice(0, gs.length / 2), ghi = gs.slice(gs.length / 2)
  const goalDiffs = rows.map((r) => r.box.home.goals - r.box.away.goals)
  const totalGoals = Object.values(strength).reduce((a, b) => a + b, 0)
  return {
    games: n,
    perTeam: Object.fromEntries(Object.entries(tg).map(([k, v]) => [k, { mean: +mean(v).toFixed(2), sd: +sd(v).toFixed(2) }])),
    ties: +(ties / n).toFixed(3), overtime: +(ot / n).toFixed(3), otGoalsPerOtGame: ot ? +(otGoals / ot).toFixed(2) : 0, maxOtGoals,
    homeWin: +(homeWins / n).toFixed(3),
    shootingPct: +(mean(tg.goals) / mean(tg.shots)).toFixed(4),
    assistsMix: assistsN.map((a) => +(a / Math.max(1, assistsN[0] + assistsN[1] + assistsN[2])).toFixed(3)),
    goalStrength: Object.fromEntries(Object.entries(strength).map(([k, v]) => [k, +(v / totalGoals).toFixed(3)])),
    dShareOfShots: +(shotsBy.D / (shotsBy.D + shotsBy.F)).toFixed(3), dShareOfGoals: +(goalsBy.D / (goalsBy.D + goalsBy.F)).toFixed(3),
    toiPerPlayerByLine: lineToi.map((t, i) => (lineCount[i] ? +(t / lineCount[i] / 60).toFixed(2) : 0)),
    goalieToiMin: +(goalieToi / Math.max(1, goalieN) / 60).toFixed(2),
    shotsSlopePerRatingDiff: +slope(regress).toFixed(3),
    shootingPctLowHighRatedShooters: [+half(lo).toFixed(4), +half(hi).toFixed(4)],
    goalsAgainstPctLowHighGoalies: [+half(glo).toFixed(4), +half(ghi).toFixed(4)],
    goalieRatingLowHigh: [+mean(glo.map((s) => s.x)).toFixed(3), +mean(ghi.map((s) => s.x)).toFixed(3)],
    goalDiffSd: +sd(goalDiffs).toFixed(2),
    shooterRatingLowHigh: [+mean(lo.map((s) => s.x)).toFixed(3), +mean(hi.map((s) => s.x)).toFixed(3)],
  }
}

if (process.argv[1]?.endsWith('analyze.ts')) {
  const [dir, ...files] = process.argv.slice(2)
  const league = loadLeague(dir)
  const rows: Row[] = files.flatMap((f) => fs.readFileSync(f, 'utf8').trim().split('\n').map((l) => JSON.parse(l)).filter((r) => !r.error))
  console.log(JSON.stringify(summarise(rows, league.teams, !!league.hacks?.wideRatings), null, 1))
}
