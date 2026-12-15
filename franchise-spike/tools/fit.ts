// Tunes the sim to a set of NHL 94 box scores: replays each game's matchup in the sim many
// times, compares the summaries, and adjusts TUNING until they agree. Prints the tuning and a
// side-by-side table.
// npx tsx tools/fit.ts <league dir> <games.jsonl> [rounds] [replays]
import fs from 'fs'
import { loadLeague } from './cpu-game'
import { summarise, type Row } from './analyze'
import { simulateGame, leagueAverages, tuningFor, type Tuning } from '../src/franchise/sim'

const [dir, file, roundsArg, replaysArg] = process.argv.slice(2)
const league = loadLeague(dir)
const wide = !!league.hacks?.wideRatings
const data: Row[] = fs.readFileSync(file, 'utf8').trim().split('\n').map((l) => JSON.parse(l)).filter((r) => !r.error)
const teams = league.teams
const inLeague = teams.filter((t) => (t as { league?: unknown }).league)
const L = leagueAverages(inLeague, wide)
const target = summarise(data, teams, wide)

function simRows(t: Tuning, replays: number): Row[] {
  const out: Row[] = []
  data.forEach((r, k) => {
    for (let j = 0; j < replays; j++) {
      const box = simulateGame(teams[r.home], teams[r.away], { wideRatings: wide, seed: 1000 * k + j + 1, league: L, tuning: t, periodSeconds: Number(process.env.PERIOD_SECONDS ?? 300) })
      out.push({ home: r.home, away: r.away, box })
    }
  })
  return out
}

let t: Tuning = JSON.parse(JSON.stringify(tuningFor(Number(process.env.PERIOD_SECONDS ?? 300))))
if (process.env.START) t = { ...t, ...JSON.parse(fs.readFileSync(process.env.START, 'utf8')) }
const rounds = Number(roundsArg ?? 8), replays = Number(replaysArg ?? 6)
const pm = (s: ReturnType<typeof summarise>, k: string) => s.perTeam[k]?.mean ?? 0
const ratio = (a: number, b: number) => (b > 0 && a > 0 ? a / b : 1)
// Data that the sim gets directly.
const totalGoals = pm(target, 'goals')
t.assistsMix = target.assistsMix as [number, number, number]
t.breakawayGoalShare = totalGoals ? pm(target, 'breakawayGoals') / totalGoals : 0
t.oneTimerGoalShare = totalGoals ? pm(target, 'oneTimerGoals') / totalGoals : 0
for (let round = 0; round < rounds; round++) {
  const s = summarise(simRows(t, replays), teams, wide)
  const damp = (x: number) => Math.pow(x, 0.85)
  const shotR = damp(ratio(pm(target, 'shots'), pm(s, 'shots')))
  t.evShotsPerMin *= shotR; t.ppShotsPerMin *= shotR; t.shShotsPerMin *= shotR
  const tSh = target.shootingPct, sSh = s.shootingPct
  t.shootingPct *= damp(ratio(tSh, sSh))
  const tPp = pm(target, 'ppGoals') / Math.max(0.01, pm(target, 'powerPlays')), sPp = pm(s, 'ppGoals') / Math.max(0.01, pm(s, 'powerPlays'))
  t.ppShootingFactor *= damp(ratio(tPp, sPp))
  t.penaltiesPerMin *= damp(ratio(pm(target, 'penalties'), pm(s, 'penalties')))
  t.faceoffsPerMin *= damp(ratio(pm(target, 'faceoffsTotal'), pm(s, 'faceoffsTotal')))
  t.checksPerMin *= damp(ratio(pm(target, 'checks'), pm(s, 'checks')))
  t.passesPerMin *= damp(ratio(pm(target, 'passesTried'), pm(s, 'passesTried')))
  t.passPct *= damp(ratio(pm(target, 'passesMade') / pm(target, 'passesTried'), pm(s, 'passesMade') / pm(s, 'passesTried')))
  t.attackZoneShare *= damp(ratio(pm(target, 'attackZoneSecs'), pm(s, 'attackZoneSecs')))
  t.breakawaysPerMin *= damp(ratio(pm(target, 'breakaways'), pm(s, 'breakaways')))
  t.oneTimersPerMin *= damp(ratio(pm(target, 'oneTimers'), pm(s, 'oneTimers')))
  t.dGoalFactor *= damp(ratio(target.dShareOfGoals / target.dShareOfShots, s.dShareOfGoals / s.dShareOfShots))
  t.dShotWeight *= damp(ratio(target.dShareOfShots / (1 - target.dShareOfShots), s.dShareOfShots / (1 - s.dShareOfShots)))
  // Line shares from ice time per player on each line.
  const tl = target.toiPerPlayerByLine.slice(1), sl = s.toiPerPlayerByLine.slice(1)
  const shares = t.lineShares.map((v, i) => v * damp(ratio(tl[i], sl[i])))
  const tot = shares.reduce((a, b) => a + b, 0)
  t.lineShares = shares.map((v) => v / tot) as [number, number, number]
  // Rating effects: the gap between low- and high-rated shooters / goalies, and the spread of results.
  const gap = (lohi: number[]) => Math.log(lohi[1] / lohi[0])
  // With few games, keep the rating effects and home edge from the main fit (FIX_EFFECTS=1).
  if (process.env.FIX_EFFECTS) { console.error(`round ${round + 1}: goals ${pm(s, 'goals').toFixed(2)} v ${totalGoals.toFixed(2)}`); continue }
  t.effect.shooter *= damp(ratio(gap(target.shootingPctLowHighRatedShooters), gap(s.shootingPctLowHighRatedShooters)))
  t.effect.goalie *= damp(ratio(-gap(target.goalsAgainstPctLowHighGoalies), -gap(s.goalsAgainstPctLowHighGoalies)))
  const spread = damp(ratio(target.goalDiffSd ** 2 - 2 * totalGoals, s.goalDiffSd ** 2 - 2 * pm(s, 'goals')))
  t.effect.offence *= Math.sqrt(spread); t.effect.defence *= Math.sqrt(spread)
  t.homeEdge *= damp(ratio(0.5 + (target.homeWin - 0.5), 0.5 + (s.homeWin - 0.5))) ** 0.3
  for (const k of ['shooter', 'goalie', 'offence', 'defence'] as const) t.effect[k] = Math.min(5, Math.max(0, t.effect[k]))
  console.error(`round ${round + 1}: goals ${pm(s, 'goals').toFixed(2)} v ${totalGoals.toFixed(2)}, shots ${pm(s, 'shots').toFixed(2)} v ${pm(target, 'shots').toFixed(2)}`)
}
const final = summarise(simRows(t, replays), teams, wide)
const round = (o: unknown): unknown => typeof o === 'number' ? +o.toFixed(4) : Array.isArray(o) ? o.map(round) : o && typeof o === 'object' ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k, round(v)])) : o
console.log('TUNING =', JSON.stringify(round(t), null, 2))
const rowsOut: [string, string, string][] = []
for (const k of Object.keys(target.perTeam)) rowsOut.push([`${k} (per team)`, `${target.perTeam[k].mean} ± ${target.perTeam[k].sd}`, `${final.perTeam[k].mean} ± ${final.perTeam[k].sd}`])
for (const k of ['ties', 'overtime', 'otGoalsPerOtGame', 'homeWin', 'shootingPct', 'assistsMix', 'goalStrength', 'dShareOfShots', 'dShareOfGoals', 'toiPerPlayerByLine', 'goalieToiMin', 'shootingPctLowHighRatedShooters', 'goalsAgainstPctLowHighGoalies', 'goalDiffSd'] as const) {
  rowsOut.push([k, JSON.stringify(target[k]), JSON.stringify(final[k])])
}
console.log(`\n| | NHL 94 (${target.games} games) | sim (${final.games} games) |\n|---|---|---|\n` + rowsOut.map((r) => `| ${r.join(' | ')} |`).join('\n'))
fs.writeFileSync(process.env.TUNING_OUT ?? '/tmp/tuning.json', JSON.stringify(round(t), null, 2))
