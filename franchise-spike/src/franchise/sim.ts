// Simulates a game nobody plays: from the two teams' rosters, lines and ratings to a box score
// in the same shape the game's memory gives for a played game (boxscore.ts), so played and
// simulated games add up the same way.
//
// It plays NHL 94's game, not real hockey: the same period lengths (League Settings), the
// regular season's 10-minute sudden-death overtime and then a tie, only minor penalties, and
// rates tuned to box scores of NHL 94 games (CPU v CPU with the default League Settings; see
// tools/collect.ts and tools/fit.ts). The clock runs in 5-second steps: who is on the ice,
// shots, goals, assists, penalties and power plays.
import type { BoxScore, Goal, PlayerLine, TeamLine } from '../boxscore'
import { makeRng, pickWeighted, poisson } from './rng'

export interface SimTeam {
  players: { name: string; attributes: number[] }[]
  lines: number[][]          // NOSE4Web's: NLC, Sc1, Sc2, Chk, PP1, PP2, PK1, PK2; slots G, LD, RD, LW, C, RW, EA (1-based roster)
  goalieNibbles: number[]
}

export interface SimOptions {
  wideRatings: boolean      // ratings 0-15 instead of 0-6
  seed: number
  periodSeconds?: number    // League Settings' period length (default 300)
  overtimeSeconds?: number  // regular-season overtime (NHL 94: always 600, sudden death); 0 = none
  // A regular-season game still tied after its overtime: a tie, a shootout, or more overtime until
  // a goal (League › Tied games). 3 on 3: overtime scores as today's NHL's does.
  afterOvertime?: 'tie' | 'shootout' | 'sudden'
  threeOnThree?: boolean
  fourOnFour?: boolean
  playoffOvertime?: 'none' | 'sudden' | 'aggregate'  // playoffs: none, until a goal, or until the aggregate isn't level
  homeLead?: number         // the home team's lead from an aggregate series' first game
  penalties?: boolean       // League Settings (default true)
  league?: LeagueAverages   // the league's averages, so teams are rated against them
  goalies?: [number | undefined, number | undefined]  // roster index of each side's goalie (default: the first line's)
  tuning?: Partial<Tuning>  // for tuning runs
  era?: EraScoring          // a real NHL season's scoring instead of NHL 94's own
}

// A real season's per-team, per-game averages (Hockey-Reference's league averages: G, SA, SV%).
// Shots and save percentage set the shots and the goals goalies let in; goals past that (empty-net
// goals, as SV% leaves them out) come as empty-net goals late in close games.
export interface EraScoring { goals: number; shots: number; savePct: number }

// The sim's own per-team, per-game shots and goals with NHL 94's tuning (the fits' numbers), by
// period length: what an era's numbers are scaled from.
function nhl94PerGame(periodSeconds: number): { shots: number; goals: number } {
  const f = Math.min(1, Math.max(0, Math.log(periodSeconds / 300) / Math.log(1200 / 300)))
  const mix = (a: number, b: number) => a * (b / a) ** f
  return { shots: mix(12.6, 56.2), goals: mix(1.095, 5.33) }
}
export const emptyNetGoals = (era: EraScoring) => Math.max(0, era.goals - era.shots * (1 - era.savePct))

// Everything per minute of game clock, for an average team against an average team.
export interface Tuning {
  evShotsPerMin: number
  ppShotsPerMin: number
  shShotsPerMin: number
  shootingPct: number
  ppShootingFactor: number
  shShootingFactor: number
  penaltiesPerMin: number          // minors per team
  lineShares: [number, number, number]   // Sc1, Sc2, Chk at even strength
  dShotWeight: number              // a defenceman's chance to take a shot, against a forward's 1
  dGoalFactor: number              // a defenceman's shot goes in this much as often as a forward's
  assistsMix: [number, number, number]   // chance of 0, 1, 2 assists
  effect: { offence: number; defence: number; shooter: number; goalie: number }
  limits: [number, number]         // the most ratings can scale a rate or chance down and up
  homeEdge: number                 // shots, home team (and 1 / it for the visitors)
  faceoffsPerMin: number           // both teams
  checksPerMin: number             // per team
  passesPerMin: number             // tried, per team
  passPct: number                  // made, for an average passer
  attackZoneShare: number          // of the clock, per team on average
  breakawaysPerMin: number
  breakawayGoalShare: number       // of goals
  oneTimersPerMin: number
  oneTimerGoalShare: number        // of goals
}

// 5-minute periods. Fitted (tools/fit.ts) to 160 NHL 94 games, CPU v CPU, default League Settings,
// base ROM, 2026-11-20.
export const TUNING: Tuning = {
  evShotsPerMin: 0.7907,
  ppShotsPerMin: 1.3357,
  shShotsPerMin: 0.374,
  shootingPct: 0.0999,
  ppShootingFactor: 0.7241,
  shShootingFactor: 1,
  penaltiesPerMin: 0.0817,
  lineShares: [0.7098, 0.2248, 0.0654],
  dShotWeight: 0.2551,
  dGoalFactor: 0.4542,
  assistsMix: [0.346, 0.327, 0.327],
  effect: { offence: 1.5866, defence: 1.5866, shooter: 0.247, goalie: 0.7933 },
  limits: [0.4, 2.5],
  homeEdge: 0.9833,
  faceoffsPerMin: 1.0326,
  checksPerMin: 0.6473,
  passesPerMin: 3.4998,
  passPct: 0.5538,
  attackZoneShare: 0.3317,
  breakawaysPerMin: 0.0806,
  breakawayGoalShare: 0.0394,
  oneTimersPerMin: 0.2125,
  oneTimerGoalShare: 0.2913,
}

// Fitted (tools/fit.ts) to the Original Six round robin: 15 NHL 94 games, CPU v CPU, 20-minute
// periods, other League Settings default, base ROM, 2026-11-21. The rating effects and home edge
// are kept from the 5-minute fit (15 games are too few to measure them).
export const TUNING_20: Tuning = {
  evShotsPerMin: 0.8717,
  ppShotsPerMin: 1.4725,
  shShotsPerMin: 0.4123,
  shootingPct: 0.1126,
  ppShootingFactor: 0.6149,
  shShootingFactor: 1,
  penaltiesPerMin: 0.0902,
  lineShares: [0.5696, 0.3308, 0.0996],
  dShotWeight: 0.2375,
  dGoalFactor: 0.472,
  assistsMix: [0.338, 0.311, 0.351],
  effect: { offence: 1.5866, defence: 1.5866, shooter: 0.247, goalie: 0.7933 },
  limits: [0.4, 2.5],
  homeEdge: 0.9833,
  faceoffsPerMin: 0.9273,
  checksPerMin: 0.6559,
  passesPerMin: 3.6593,
  passPct: 0.5449,
  attackZoneShare: 0.3449,
  breakawaysPerMin: 0.1069,
  breakawayGoalShare: 0.0338,
  oneTimersPerMin: 0.2308,
  oneTimerGoalShare: 0.2584,
}

// The tuning for a period length: measured for 5 and 20 minutes; in between (10 minutes) each rate
// is taken between the two by the period length's logarithm, until it's measured too.
export function tuningFor(periodSeconds: number): Tuning {
  const lo = 300, hi = 1200
  const f = Math.min(1, Math.max(0, Math.log(periodSeconds / lo) / Math.log(hi / lo)))
  if (f === 0) return TUNING
  if (f === 1) return TUNING_20
  const mix = (a: number, b: number) => a * (b / a) ** f
  const out = {} as Record<string, unknown>
  for (const k of Object.keys(TUNING) as (keyof Tuning)[]) {
    const a = TUNING[k] as unknown, b = TUNING_20[k] as unknown
    if (typeof a === 'number' && typeof b === 'number') out[k] = a > 0 && b > 0 ? mix(a, b) : a + (b - a) * f
    else if (Array.isArray(a) && Array.isArray(b)) out[k] = a.map((x: number, i: number) => x + ((b[i] as number) - x) * f)
    else if (a && typeof a === 'object') out[k] = Object.fromEntries(Object.entries(a as Record<string, number>).map(([kk, x]) => [kk, x + ((b as Record<string, number>)[kk] - x) * f]))
  }
  return out as unknown as Tuning
}

const STEP = 5                     // seconds of game clock
const ERA_D_SHOT_WEIGHT = 0.8
const ERA_D_GOAL_FACTOR = 0.45
const ERA_ASSISTS_MIX: [number, number, number] = [0.07, 0.25, 0.68]
const ERA_D_ASSIST_WEIGHT = 0.7   // defencemen get about a third of the assists
// Who shoots, and how a shooter's rating tells, with an era's scoring: a line's best shooters take
// more of its shots and score on more of them, so goals spread as a real season's do (a handful of
// 50-goal scorers, not every first-line forward at 30). Overridable for tuning runs (ERA_TUNE).
// Fitted on a simmed 2025-26 season (SNES league, 2026-11-22; assists and the power play's first
// unit 2026-11-22 later): a 130-point leader, about 10 with 100 points and 6 fifty-goal scorers; goalScale brings the league's scoring back to the era's (better shooters taking more shots
// score more).
const ERA_TUNE = { shooterPower: 1.5, shooterEffect: 1, lineShares: [0.36, 0.33, 0.31] as number[], goalScale: 0.955, assistPower: 3, pp1Share: 0.7 }
try { Object.assign(ERA_TUNE, JSON.parse((globalThis as { process?: { env: Record<string, string> } }).process?.env.ERA_TUNE ?? '{}')) } catch { /* defaults */ }
// 3-on-3 overtime: shots come this much more often than 5 on 5, so that about 60% of 5-minute
// overtimes end before a shootout, as in the NHL since 2015 (5 on 5 gives about 40%).
const THREE_ON_THREE_RATE = 1.9
// 4-on-4 overtime: about 44% of 5-minute overtimes ended before a shootout in the NHL 2005-15.
const FOUR_ON_FOUR_RATE = 1.15
const EN_CHANCE = 3.6              // empty-net goals: the chance in a close game, per goal a team needs (fitted)

export interface LeagueAverages { offence: number; defence: number; shooting: number; goalie: number; discipline: number; passing: number; faceoff: number; checking: number }
export const DEFAULT_AVERAGES: LeagueAverages = { offence: 0.55, defence: 0.55, shooting: 0.55, goalie: 0.55, discipline: 0.35, passing: 0.55, faceoff: 0.55, checking: 0.5 }

// ------------------------------------------------------------------ ratings, 0 to 1
// Skater attributes: Wgt Agl Spd OfA DfA ShP Chk H/F StH ShA End Rgh Pas Agr.
// Goalie attributes: Wgt Agl Spd OfA DfA PkC - GlH - - StR StL GvR GvL.
const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length)

export function skaterRatings(a: number[], wide: boolean) {
  const r = (i: number) => (a[i] ?? 0) / (wide ? 15 : 6)
  return {
    offence: avg([r(3), r(3), r(5), r(9), r(8), r(12), r(2), r(1)]),
    defence: avg([r(4), r(4), r(6), r(2), r(1)]),
    shooting: avg([r(5), r(9), r(9), r(3)]),
    passing: avg([r(12), r(12), r(3), r(8)]),
    discipline: avg([r(13), r(11)]),          // aggression and roughness: higher = more penalties
    faceoff: avg([r(1), r(8), r(6), r(3)]),
    checking: avg([r(6), r(6), (a[0] ?? 0) / 15]),
  }
}

export function goalieRating(a: number[], wide: boolean): number {
  const r = (i: number) => (a[i] ?? 0) / (wide ? 15 : 6)
  return (2.25 * (r(1) + r(3) + r(4)) + 0.5 * (r(10) + r(11) + r(12) + r(13))) / (6.75 + 2)
}

const goalieCount = (t: SimTeam) => { for (let i = 3; i >= 0; i--) if (t.goalieNibbles[i]) return i + 1; return 0 }

// ------------------------------------------------------------------ the teams on the ice

interface Side {
  team: SimTeam
  goalie: number
  even: { skaters: number[]; share: number }[]
  pp: number[][]
  pk: number[][]
  isD: Set<number>
  r: (i: number) => ReturnType<typeof skaterRatings>
  goalieQ: number
  line: TeamLine
}

function unitFrom(team: SimTeam, line: number[] | undefined, slots: number[]): number[] {
  const g = goalieCount(team)
  return slots.map((s) => (line?.[s] ?? 0) - 1).filter((i, k, all) => i >= g && i < team.players.length && all.indexOf(i) === k)
}

export function startingGoalie(team: SimTeam): number {
  const g = goalieCount(team)
  return Math.max(0, Math.min(g - 1, (team.lines[1]?.[0] ?? 1) - 1))
}

function makeSide(team: SimTeam, wide: boolean, T: Tuning, goalie?: number): Side {
  const g = goalieCount(team)
  const starter = goalie !== undefined && goalie < g ? goalie : startingGoalie(team)
  const SK = [1, 2, 3, 4, 5]
  const even = [1, 2, 3].map((l, k) => ({ skaters: unitFrom(team, team.lines[l], SK), share: T.lineShares[k] })).filter((u) => u.skaters.length >= 3)
  if (!even.length) even.push({ skaters: team.players.map((_, i) => i).filter((i) => i >= g).slice(0, 5), share: 1 })
  const pp = [unitFrom(team, team.lines[4], SK), unitFrom(team, team.lines[5], SK)].filter((u) => u.length >= 3)
  const pk = [unitFrom(team, team.lines[6], [1, 2, 3, 4]), unitFrom(team, team.lines[7], [1, 2, 3, 4])].filter((u) => u.length >= 3)
  const isD = new Set(team.lines.slice(1, 8).flatMap((l) => [l[1] - 1, l[2] - 1]))
  const cache = new Map<number, ReturnType<typeof skaterRatings>>()
  const r = (i: number) => { let x = cache.get(i); if (!x) { x = skaterRatings(team.players[i].attributes, wide); cache.set(i, x) } return x }
  return {
    team, goalie: starter, even, pp: pp.length ? pp : [even[0].skaters], pk: pk.length ? pk : [even[even.length - 1].skaters],
    isD, r, goalieQ: goalieRating(team.players[starter]?.attributes ?? [], wide), line: emptyTeamLine(),
  }
}

function emptyTeamLine(): TeamLine {
  return {
    teamIndex: 0, shots: 0, ppGoals: 0, powerPlays: 0, penalties: 0, pim: 0, attackZoneSecs: 0, goals: 0, faceoffsWon: 0,
    checks: 0, passesTried: 0, passesMade: 0, shGoals: 0, breakaways: 0, breakawayGoals: 0, oneTimers: 0, oneTimerGoals: 0,
    penaltyShots: 0, penaltyShotGoals: 0,
    players: Array.from({ length: 26 }, (_, roster): PlayerLine => ({ roster, goals: 0, assists: 0, shots: 0, pim: 0, hitsTaken: 0, toiSecs: 0 })),
  } as TeamLine
}

// ------------------------------------------------------------------ the game

export interface SimResult extends BoxScore { overtime: boolean; shootout?: [number, number] }

export function simulateGame(homeTeam: SimTeam, awayTeam: SimTeam, opt: SimOptions): SimResult {
  const per = opt.periodSeconds ?? 300
  const T: Tuning = { ...tuningFor(per), ...opt.tuning }
  if (opt.era) {
    // Who scores, as in real hockey rather than NHL 94 (where the first line plays most of the game
    // and defencemen seldom shoot): ice time spread over the three lines, and defencemen taking about
    // a third of the shots and scoring at about half a forward's rate (some 15-18% of the goals).
    T.lineShares = [...ERA_TUNE.lineShares] as [number, number, number]
    T.effect = { ...T.effect, shooter: T.effect.shooter * ERA_TUNE.shooterEffect }
    T.dShotWeight = ERA_D_SHOT_WEIGHT
    T.dGoalFactor = ERA_D_GOAL_FACTOR
    // Real hockey's assists: most goals have two, few have none (about 1.7 a goal, against NHL 94's 1).
    T.assistsMix = [...ERA_ASSISTS_MIX]
    const base = nhl94PerGame(per), shotScale = opt.era.shots / base.shots
    T.evShotsPerMin *= shotScale; T.ppShotsPerMin *= shotScale; T.shShotsPerMin *= shotScale
    T.shootingPct *= (1 - opt.era.savePct) / (base.goals / base.shots) * ERA_TUNE.goalScale
  }
  const rng = makeRng(opt.seed)
  const L = opt.league ?? DEFAULT_AVERAGES
  const regulation = 3 * per
  const clamp = (x: number) => Math.min(T.limits[1], Math.max(T.limits[0], x))
  const sides = [makeSide(homeTeam, opt.wideRatings, T, opt.goalies?.[0]), makeSide(awayTeam, opt.wideRatings, T, opt.goalies?.[1])]
  sides[1].line.teamIndex = 1
  const goals: Goal[] = []
  const box: { player: number; ends: number }[][] = [[], []]       // minors being served
  const current = [0, 0], shiftLeft = [0, 0]
  const perMin = (x: number) => (x / 60) * STEP

  const onIce = (s: number, t: number): { unit: number[]; strength: 'EV' | 'PP' | 'SH' } => {
    const side = sides[s]
    const serving = box[s].filter((b) => b.ends > t)
    const mine = serving.length, theirs = box[1 - s].filter((b) => b.ends > t).length
    const out = new Set(serving.map((b) => b.player))
    const ok = (u: number[]) => u.filter((i) => !out.has(i))
    if (theirs > mine) {
      // The first unit takes most of a power play (about two-thirds in today's NHL), the second the rest.
      const first = opt.era && side.pp.length > 1 ? (((t * 7919) % 600) / 600 < ERA_TUNE.pp1Share) : Math.floor(t / 60) % side.pp.length === 0
      return { unit: ok(side.pp[first ? 0 : side.pp.length > 1 ? 1 : 0]), strength: 'PP' }
    }
    if (mine > theirs) return { unit: ok(side.pk[Math.floor(t / 60) % side.pk.length]).slice(0, Math.max(3, 5 - (mine - theirs))), strength: 'SH' }
    return { unit: ok(side.even[current[s]].skaters), strength: 'EV' }
  }
  const unitR = (s: number, unit: number[], key: 'offence' | 'defence' | 'passing' | 'checking') => (unit.length ? avg(unit.map((i) => sides[s].r(i)[key])) : 0)
  const discipline = sides.map((sd) => avg(sd.even.flatMap((u) => u.skaters).map((i) => sd.r(i).discipline)))
  const penaltyRate = sides.map((_, s) => perMin(T.penaltiesPerMin) * clamp(Math.exp(1.5 * (discipline[s] - L.discipline))))

  const otRate = opt.playoffOvertime ? 1 : opt.threeOnThree ? THREE_ON_THREE_RATE : opt.fourOnFour ? FOUR_ON_FOUR_RATE : 1
  const play = (from: number, to: number, suddenDeath: boolean): void => {
    for (let t = from; t < to; t += STEP) {
      for (const s of [0, 1]) {
        shiftLeft[s] -= STEP
        if (shiftLeft[s] <= 0) {
          current[s] = pickWeighted(sides[s].even.map((u) => u.share), rng)
          shiftLeft[s] = 30 + Math.floor(rng() * 7) * 5
        }
      }
      const ice = [onIce(0, t), onIce(1, t)]
      for (const s of [0, 1]) {
        for (const i of ice[s].unit) sides[s].line.players[i].toiSecs += STEP
        sides[s].line.players[sides[s].goalie].toiSecs += STEP
      }
      for (const s of [0, 1]) {
        const o = 1 - s, sd = sides[s], unit = ice[s].unit
        if (!unit.length) continue
        const off = unitR(s, unit, 'offence'), def = unitR(o, ice[o].unit, 'defence')
        const strengthFactor = clamp(Math.exp(T.effect.offence * (off - L.offence) - T.effect.defence * (def - L.defence)))
        // Time in the attacking zone, and the play that comes with it.
        if (rng() < 2 * T.attackZoneShare * strengthFactor / (strengthFactor + 1)) sd.line.attackZoneSecs += STEP
        if (rng() < perMin(T.passesPerMin) * strengthFactor ** 0.5) {
          sd.line.passesTried++
          if (rng() < T.passPct * clamp(Math.exp(unitR(s, unit, 'passing') - L.passing))) sd.line.passesMade++
        }
        if (rng() < perMin(T.checksPerMin) * clamp(Math.exp(unitR(s, unit, 'checking') - L.checking))) {
          sd.line.checks++
          const them = ice[o].unit
          if (them.length) sides[o].line.players[them[Math.floor(rng() * them.length)]].hitsTaken++
        }
        if (rng() < perMin(T.breakawaysPerMin) * strengthFactor) sd.line.breakaways++
        if (rng() < perMin(T.oneTimersPerMin) * strengthFactor) sd.line.oneTimers++
        // Shots and goals.
        const base = ice[s].strength === 'PP' ? T.ppShotsPerMin : ice[s].strength === 'SH' ? T.shShotsPerMin : T.evShotsPerMin
        const edge = s === 0 ? T.homeEdge : 1 / T.homeEdge
        if (rng() >= perMin(base) * strengthFactor * edge * (t >= regulation ? otRate : 1)) continue
        const shooter = unit[pickWeighted(unit.map((i) => (sd.isD.has(i) ? T.dShotWeight : 1) * (0.2 + sd.r(i).shooting) ** (opt.era ? ERA_TUNE.shooterPower : 1)), rng)]
        sd.line.shots++; sd.line.players[shooter].shots++
        const gl = sides[o].line
        gl.players[sides[o].goalie].shots++                       // goalie: shots against
        let p = T.shootingPct * clamp(Math.exp(T.effect.shooter * (sd.r(shooter).shooting - L.shooting) - T.effect.goalie * (sides[o].goalieQ - L.goalie)))
        if (ice[s].strength === 'PP') p *= T.ppShootingFactor
        if (ice[s].strength === 'SH') p *= T.shShootingFactor
        if (sd.isD.has(shooter)) p *= T.dGoalFactor
        if (rng() >= p) continue
        sd.line.goals++; sd.line.players[shooter].goals++
        gl.players[sides[o].goalie].goals++                       // goalie: goals against
        if (rng() < T.breakawayGoalShare) { sd.line.breakawayGoals++; sd.line.breakaways = Math.max(sd.line.breakaways, sd.line.breakawayGoals) }
        else if (rng() < T.oneTimerGoalShare / (1 - T.breakawayGoalShare)) { sd.line.oneTimerGoals++; sd.line.oneTimers = Math.max(sd.line.oneTimers, sd.line.oneTimerGoals) }
        const mates = unit.filter((i) => i !== shooter)
        const nA = Math.min(mates.length, pickWeighted(T.assistsMix, rng))
        const assists: number[] = []
        for (let k = 0; k < nA; k++) {
          const pool = mates.filter((i) => !assists.includes(i))
          const a = pool[pickWeighted(pool.map((i) => (0.2 + sd.r(i).passing + 0.5 * sd.r(i).offence) ** (opt.era ? ERA_TUNE.assistPower : 1) * (opt.era && sd.isD.has(i) ? ERA_D_ASSIST_WEIGHT : 1)), rng)]
          assists.push(a); sd.line.players[a].assists++
        }
        if (ice[s].strength === 'PP') {
          sd.line.ppGoals++
          const minor = box[o].filter((b) => b.ends > t).sort((a, b) => a.ends - b.ends)[0]
          if (minor) minor.ends = t + STEP                         // a power-play goal ends the minor
        }
        if (ice[s].strength === 'SH') sd.line.shGoals++
        const period = Math.min(3, Math.floor(t / per))
        const strength = ice[s].strength === 'PP' ? (ice[o].unit.length <= 3 ? 'PP2' : 'PP') : ice[s].strength
        goals.push({ period, secs: t - period * per + Math.floor(rng() * STEP), side: s === 0 ? 'home' : 'away', strength, scorer: shooter, assists })
        if (suddenDeath) return
      }
      // Penalties (minors only, as in NHL 94).
      if (opt.penalties !== false) {
        for (const s of [0, 1]) {
          if (rng() >= penaltyRate[s]) continue
          const unit = ice[s].unit.length ? ice[s].unit : sides[s].even[0].skaters
          const who = unit[pickWeighted(unit.map((i) => 0.2 + sides[s].r(i).discipline), rng)]
          if (who === undefined) continue
          box[s].push({ player: who, ends: t + 120 })
          sides[s].line.penalties++; sides[s].line.pim += 2; sides[s].line.players[who].pim += 2
          // A power play unless the other side is already short too.
          if (box[1 - s].filter((b) => b.ends > t).length === 0) sides[1 - s].line.powerPlays++
        }
      }
      // Faceoffs: shared by the centres on the ice.
      if (rng() < perMin(T.faceoffsPerMin)) {
        const c = [0, 1].map((s) => { const u = ice[s].unit; return u.length ? Math.max(...u.map((i) => sides[s].r(i).faceoff)) : 0.3 })
        const homeWins = rng() < 1 / (1 + Math.exp(-4 * (c[0] - c[1])))
        sides[homeWins ? 0 : 1].line.faceoffsWon++
      }
    }
  }

  play(0, regulation, false)
  // An era's empty-net goals: the team ahead by one or two, now and then, scores into the empty net.
  if (opt.era) {
    const extra = emptyNetGoals(opt.era)
    const margin = sides[0].line.goals - sides[1].line.goals
    if (extra > 0 && Math.abs(margin) >= 1 && Math.abs(margin) <= 2 && rng() < Math.min(1, extra * EN_CHANCE)) {
      const s = margin > 0 ? 0 : 1, sd = sides[s]
      const unit = sd.even[0].skaters
      const shooter = unit[pickWeighted(unit.map((i) => 0.2 + sd.r(i).shooting), rng)]
      sd.line.shots++; sd.line.goals++; sd.line.players[shooter].shots++; sd.line.players[shooter].goals++
      const mates = unit.filter((i) => i !== shooter), assists: number[] = []
      const nA = Math.min(mates.length, pickWeighted(T.assistsMix, rng))
      for (let k = 0; k < nA; k++) { const pool = mates.filter((i) => !assists.includes(i)); const a = pool[Math.floor(rng() * pool.length)]; assists.push(a); sd.line.players[a].assists++ }
      goals.push({ period: 2, secs: per - 5 - Math.floor(rng() * 40), side: s === 0 ? 'home' : 'away', strength: 'EV', scorer: shooter, assists })
    }
  }
  let overtime = false
  // With a real season's scoring, overtime is the same share of a game as the NHL's (5:00 of 60:00
  // at 20-minute periods): with 5-minute periods NHL 94's 5:00 would be a third of a game, and
  // overtime would hardly ever reach a shootout.
  const ot = (opt.overtimeSeconds ?? 600) * (opt.era ? Math.min(1, per / 1200) : 1)
  const po = opt.playoffOvertime, lead = opt.homeLead ?? 0
  const level = () => sides[0].line.goals + (po === 'aggregate' ? lead : 0) === sides[1].line.goals
  let shootout: [number, number] | undefined
  // A shootout: five shooters a side, the best shooters first, then one each until a team is ahead;
  // its winner's score one more (as NHL 94's shootout does it).
  const runShootout = () => {
    const shooters = [0, 1].map((s) => {
      const t = s === 0 ? homeTeam : awayTeam
      const dressed = [...new Set(t.lines.slice(1, 4).flatMap((l) => [l[3], l[4], l[5], l[1], l[2]]).filter((p) => p > 0).map((p) => p - 1))]
      return dressed.sort((a, b) => sides[s].r(b).shooting - sides[s].r(a).shooting).slice(0, 5)
    })
    const score: [number, number] = [0, 0]
    const shot = (s: number, i: number) => {
      const sh = sides[s].r(shooters[s][i % shooters[s].length]).shooting
      return rng() < 0.33 * clamp(Math.exp(1.2 * (sh - L.shooting) - 1.2 * (sides[1 - s].goalieQ - L.goalie)))
    }
    for (let i = 0; i < 40; i++) {
      if (shot(0, i)) score[0]++
      if (shot(1, i)) score[1]++
      if (i >= 4 && score[0] !== score[1]) break
      if (i < 4) { const left = 4 - i; if (score[0] > score[1] + left || score[1] > score[0] + left) break }
    }
    if (score[0] === score[1]) score[rng() < 0.5 ? 0 : 1]++
    sides[score[0] > score[1] ? 0 : 1].line.goals++
    shootout = score
  }
  if (po === 'aggregate') {
    // An aggregate series' second game: no overtime; level over the two games, a shootout.
    if (level()) runShootout()
  } else if (po === 'sudden' || (!po && opt.afterOvertime === 'sudden')) {
    // Overtimes until it isn't level (a cap only so a run can't go forever).
    for (let n = 0; level() && n < 40; n++) { overtime = true; play(regulation + n * ot, regulation + (n + 1) * ot, true) }
  } else if (po !== 'none') {
    if (level() && ot > 0) { overtime = true; play(regulation, regulation + ot, true) }
    if (!po && opt.afterOvertime === 'shootout' && level()) runShootout()
  }
  return { period: 4, clock: 0, screen: 0, home: sides[0].line, away: sides[1].line, goals, controllers: [0, 0], overtime, shootout }
}

// League averages from the teams' dressed lineups, so a sim rates teams against their league.
export function leagueAverages(teams: SimTeam[], wide: boolean): LeagueAverages {
  const sk: ReturnType<typeof skaterRatings>[] = [], gs: number[] = []
  for (const t of teams) {
    const g = goalieCount(t)
    gs.push(goalieRating(t.players[startingGoalie(t)]?.attributes ?? [], wide))
    const used = new Set(t.lines.slice(1, 4).flatMap((l) => [1, 2, 3, 4, 5].map((s) => l[s] - 1)).filter((i) => i >= g && i < t.players.length))
    for (const i of used) sk.push(skaterRatings(t.players[i].attributes, wide))
  }
  const m = (k: keyof ReturnType<typeof skaterRatings>) => avg(sk.map((r) => r[k]))
  return { offence: m('offence'), defence: m('defence'), shooting: m('shooting'), goalie: avg(gs), discipline: m('discipline'), passing: m('passing'), faceoff: m('faceoff'), checking: m('checking') }
}

export const simSeed = (gameId: number, seasonSeed: number) => (Math.imul(gameId, 2654435761) ^ seasonSeed) >>> 0
void poisson
