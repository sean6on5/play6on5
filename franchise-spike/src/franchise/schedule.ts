// Makes a season's schedule from the league structure: how many times each pair of teams
// meets, who is at home, and on which day. Works for any league the structure describes.
import { gameType, rangeTotals, type GameType, type LeagueStructure, type LeagueTeamRef, type OpponentKind } from './structure'
import { makeRng, shuffle, type Rng } from './rng'

export interface ScheduledGame {
  id: number
  date: string      // YYYY-MM-DD
  home: string      // team keys
  away: string
  type: GameType
  // Playoff overtime: 'sudden' plays overtimes until a goal; 'none' (an aggregate series' first
  // game) none at all; 'aggregate' (its second) no overtime, but a shootout if the two games are
  // level after regulation, with `homeLead` the home team's lead from the first game.
  rule?: { ot: 'none' | 'sudden' | 'aggregate'; homeLead?: number; leg?: number }
  // College: a neutral site's name (the home team is just the one listed first), the event
  // (a tournament's round), and a game that doesn't count against the most a team plays.
  site?: string
  event?: string
  exempt?: boolean
}

export interface Schedule {
  file: 'NHL94 Franchise schedule'
  format: 1
  league: string
  season: string
  seed: number
  teams: Record<string, string>   // key -> name, for reading the file
  games: ScheduledGame[]
  notes: string[]
  // College tournaments' second-day games, made once their first day is played.
  pending?: import('./college').PendingGame[]
}

// ------------------------------------------------------------------ who plays whom, how often

interface Plan { count: number[][]; type: GameType[][]; notes: string[] }

function planMeetings(teams: LeagueTeamRef[], s: LeagueStructure['schedule'], rng: Rng): Plan {
  const n = teams.length
  const type = teams.map((a) => teams.map((b) => gameType(a, b)))
  const count = teams.map((_, i) => teams.map((_, j) => (i === j ? 0 : s.gamesPerOpponent[type[i][j]])))
  const notes: string[] = []
  const total = (i: number) => count[i].reduce((a, b) => a + b, 0)

  // Each team's games to take off (or add), shared out over the kinds of game in the given order.
  const need = teams.map(() => ({ division: 0, conference: 0, nonConference: 0 } as Record<GameType, number>))
  const sign = teams.map((_, i) => Math.sign(s.gamesPerTeam - total(i)))
  teams.forEach((_, i) => {
    const diff = Math.abs(s.gamesPerTeam - total(i))
    const order = sign[i] < 0 ? s.trimOrder : s.addOrder
    for (let r = 0; r < diff; r++) need[i][order[r % order.length]]++
  })

  // For each kind of game, find pairs so that each team gets exactly its share: a pair takes one
  // game off (or on) both teams. Teams adding are only paired with teams adding, and the same
  // for removing. Where it can't be done exactly, what's left moves to the next kind in the order.
  const kinds: GameType[] = ['division', 'conference', 'nonConference']
  for (const dir of [-1, 1]) {
    const order = dir < 0 ? s.trimOrder : s.addOrder
    const sequence = [...order, ...kinds.filter((k) => !order.includes(k))]
    for (let pass = 0; pass < sequence.length; pass++) {
      const kind = sequence[pass]
      const want = teams.map((_, i) => (sign[i] === dir ? need[i][kind] : 0))
      if (want.every((w) => w === 0)) continue
      const pairs: [number, number][] = []
      for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
        if (type[i][j] !== kind || want[i] === 0 || want[j] === 0) continue
        if (dir < 0 && count[i][j] === 0) continue
        pairs.push([i, j])
      }
      const chosen = degreeSubgraph(want, pairs, rng)
      for (const [i, j] of chosen.edges) { count[i][j] += dir; count[j][i] += dir }
      // Whatever couldn't be matched goes to the next kind of game.
      const next = sequence[pass + 1]
      chosen.left.forEach((left, i) => {
        if (!left) return
        if (next) need[i][next] += left
        else notes.push(`${teams[i].name} ends up ${left} game${left > 1 ? 's' : ''} ${dir < 0 ? 'over' : 'short of'} ${s.gamesPerTeam}.`)
      })
    }
  }
  return { count, type, notes }
}

// Picks pairs so that team i is in exactly want[i] of them, each pair at most once if possible.
// Random greedy with restarts; returns the best found and what each team still lacks.
function degreeSubgraph(want: number[], pairs: [number, number][], rng: Rng): { edges: [number, number][]; left: number[] } {
  let best: { edges: [number, number][]; left: number[] } = { edges: [], left: want.slice() }
  let bestLeft = Infinity
  for (let attempt = 0; attempt < 4000 && bestLeft > 0; attempt++) {
    const left = want.slice()
    const edges: [number, number][] = []
    // Most-needy teams first, then random: helps odd-sized groups close up.
    const order = shuffle(pairs, rng).sort((a, b) => (left[b[0]] + left[b[1]]) - (left[a[0]] + left[a[1]]))
    for (const [i, j] of order) {
      if (left[i] > 0 && left[j] > 0) { edges.push([i, j]); left[i]--; left[j]-- }
    }
    const sum = left.reduce((a, b) => a + b, 0)
    if (sum < bestLeft) { bestLeft = sum; best = { edges, left } }
  }
  return best
}

// From a range of games against each kind of opponent: every pair starts at its kind's fewest,
// then games are added to pairs whose teams both still need games, the least-played pairs first
// (so the extra games spread out), never past a kind's most. Where that leaves a team short, a
// game between two other teams is moved to it (k-l becomes i-k and i-l, or i-k and j-l).
function planRange(teams: LeagueTeamRef[], s: LeagueStructure['schedule'], rng: Rng): Plan | null {
  const n = teams.length, G = s.gamesPerTeam, range = s.range!
  const type = teams.map((a) => teams.map((b) => gameType(a, b)))
  const lo = (i: number, j: number) => range[type[i][j] as OpponentKind][0]
  const hi = (i: number, j: number) => range[type[i][j] as OpponentKind][1]
  const count = teams.map((_, i) => teams.map((_, j) => (i === j ? 0 : lo(i, j))))
  const need = teams.map((_, i) => G - count[i].reduce((a, b) => a + b, 0))
  if (need.some((x) => x < 0)) return null
  const room = (i: number, j: number) => i !== j && count[i][j] < hi(i, j)
  const fill = (i: number, j: number) => (count[i][j] - lo(i, j)) / (hi(i, j) - lo(i, j) + 1)
  const add = (i: number, j: number, d: number) => { count[i][j] += d; count[j][i] += d; extra[i][type[i][j] as OpponentKind] += d; extra[j][type[i][j] as OpponentKind] += d }
  // Each team's games past the fewest, by kind, against how many the kind could take: added games
  // go to the kind a team has had fewest of, so each team's extra games spread over the kinds.
  const extra = teams.map(() => ({ division: 0, conference: 0, nonConference: 0 } as Record<OpponentKind, number>))
  const span = teams.map((_, i) => {
    const out = { division: 0, conference: 0, nonConference: 0 } as Record<OpponentKind, number>
    teams.forEach((_, j) => { if (j !== i) out[type[i][j] as OpponentKind] += hi(i, j) - lo(i, j) })
    return out
  })
  const kindFill = (i: number, j: number) => { const k = type[i][j] as OpponentKind; return span[i][k] ? extra[i][k] / span[i][k] : 1 }
  for (let guard = 0; guard < n * G; guard++) {
    const needy = need.map((x, i) => [x, i] as const).filter(([x]) => x > 0)
    if (!needy.length) break
    const top = Math.max(...needy.map(([x]) => x))
    const i = shuffle(needy.filter(([x]) => x === top), rng)[0][1]
    const options = shuffle(teams.map((_, j) => j).filter((j) => need[j] > 0 && room(i, j)), rng)
    if (options.length) {
      const score = (j: number) => kindFill(i, j) + kindFill(j, i) + fill(i, j)
      options.sort((a, b) => score(a) - score(b) || need[b] - need[a])
      const j = options[0]
      add(i, j, 1); need[i]--; need[j]--
      continue
    }
    // Stuck: move a game between two other teams k-l to i.
    let fixed = false
    const others = shuffle(teams.map((_, k) => k).filter((k) => k !== i), rng)
    for (const k of others) {
      for (const l of others) {
        if (l <= k || count[k][l] <= lo(k, l) || !room(i, k)) continue
        if (need[i] >= 2 && room(i, l)) { add(k, l, -1); add(i, k, 1); add(i, l, 1); need[i] -= 2; fixed = true; break }
        const j = teams.findIndex((_, x) => x !== i && x !== k && x !== l && need[x] > 0 && room(x, l))
        if (j >= 0 && room(i, k)) { add(k, l, -1); add(i, k, 1); add(j, l, 1); need[i]--; need[j]--; fixed = true; break }
      }
      if (fixed) break
    }
    if (!fixed) return null
  }
  if (need.some((x) => x !== 0)) return null
  return { count, type, notes: [] }
}

// Whether a range can make a schedule at all, and why not: in words for the Schedule page.
export function rangeProblems(teams: LeagueTeamRef[], s: LeagueStructure['schedule']): string[] {
  const out: string[] = []
  const G = s.gamesPerTeam, range = s.range
  if (!range) return out
  for (const [k, [a, b]] of Object.entries(range)) if (a > b) out.push(`The fewest games against ${KIND_WORDS[k as OpponentKind]} is more than the most.`)
  if ((G * teams.length) % 2) out.push(`${teams.length} teams can't each play ${G} games (one game would have no opponent): make it an even number.`)
  const totals = rangeTotals(teams, range)
  const low = totals.filter((t) => t.hi < G), high = totals.filter((t) => t.lo > G)
  const who = (xs: typeof totals) => (xs.length === totals.length ? 'Every team' : xs.length > 6 ? `${xs.length} teams` : xs.map((t) => t.key).join(', '))
  const one = (xs: typeof totals) => xs.length === totals.length || xs.length === 1
  if (low.length) out.push(`${who(low)} can play at most ${Math.max(...low.map((t) => t.hi))} games with these limits; raise the most games, or lower the total.`)
  if (high.length) out.push(`${who(high)} ${one(high) ? 'plays' : 'play'} at least ${Math.min(...high.map((t) => t.lo))} games with these limits; lower the fewest games, or raise the total.`)
  return out
}
export const KIND_WORDS: Record<OpponentKind, string> = { division: 'each division opponent', conference: 'each other team in the conference', nonConference: 'each team in the other conference' }

// ------------------------------------------------------------------ home and away

// Each pair's games split evenly; where a pair meets an odd number of times, the extra home
// game goes so that every team ends up with as many home games as away ones (an Euler tour of
// the pairs with odd counts orients them so).
function homeCounts(count: number[][], rng: Rng): number[][] {
  const n = count.length
  const home = count.map((row) => row.map((c) => Math.floor(c / 2)))
  const odd: [number, number][] = []
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (count[i][j] % 2) odd.push([i, j])
  // Adjacency of the odd pairs, plus a dummy vertex joined to any team with an odd number of them.
  const DUMMY = n
  const adj: { to: number; id: number }[][] = Array.from({ length: n + 1 }, () => [])
  const used: boolean[] = []
  shuffle(odd, rng).forEach(([i, j], id) => { adj[i].push({ to: j, id }); adj[j].push({ to: i, id }); used.push(false) })
  let id = odd.length
  for (let v = 0; v < n; v++) if (adj[v].length % 2) { adj[v].push({ to: DUMMY, id }); adj[DUMMY].push({ to: v, id }); used.push(false); id++ }
  // Walk circuits; each step v -> w gives v the extra home game against w.
  const ptr = new Array(n + 1).fill(0)
  for (let start = 0; start <= n; start++) {
    let v = start
    for (;;) {
      while (ptr[v] < adj[v].length && used[adj[v][ptr[v]].id]) ptr[v]++
      if (ptr[v] >= adj[v].length) break
      const e = adj[v][ptr[v]]
      used[e.id] = true
      if (v !== DUMMY && e.to !== DUMMY) home[v][e.to]++
      v = e.to
    }
  }
  // Any odd pair not given its extra game (only through the dummy) goes to the team with fewer.
  for (const [i, j] of odd) {
    if (home[i][j] + home[j][i] === count[i][j]) continue
    const hi = home[i].reduce((a, b) => a + b, 0), hj = home[j].reduce((a, b) => a + b, 0)
    if (hi <= hj) home[i][j]++; else home[j][i]++
  }
  return home
}

// ------------------------------------------------------------------ dates

const addDays = (iso: string, d: number) => {
  const t = new Date(iso + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + d); return t.toISOString().slice(0, 10)
}
// How busy each day of the week is, Sunday first (Saturday the busiest, as in the NHL).
const WEEKDAY_WEIGHT = [1.0, 0.6, 1.1, 1.0, 1.1, 0.8, 1.6]

function placeOnDays(matchups: { home: number; away: number; type: GameType }[], n: number, s: LeagueStructure['schedule'], rng: Rng) {
  const days: string[] = []
  for (let d = s.firstDay; d <= s.lastDay; d = addDays(d, 1)) if (!s.noGames.includes(d)) days.push(d)
  const weight = days.map((d) => WEEKDAY_WEIGHT[new Date(d + 'T12:00:00Z').getUTCDay()])
  const pool = shuffle(matchups, rng)
  const left = new Array(n).fill(0)
  for (const g of pool) { left[g.home]++; left[g.away]++ }
  const lastPlayed: number[][] = Array.from({ length: n }, () => [])     // day indexes each team played
  const lastMet = new Map<string, number>()
  const placed: { game: (typeof matchups)[number]; day: number }[] = []
  let remaining = pool.slice()

  for (let d = 0; d < days.length && remaining.length; d++) {
    const weightLeft = weight.slice(d).reduce((a, b) => a + b, 0)
    let quota = Math.round((remaining.length * weight[d]) / weightLeft)
    if (d === days.length - 1) quota = remaining.length
    const busy = new Set<number>()
    // A team can't play three days running.
    const blocked = (t: number) => lastPlayed[t].includes(d - 1) && lastPlayed[t].includes(d - 2)
    const daysLeft = days.length - d
    const urgency = (t: number) => left[t] / daysLeft
    const scored = remaining.map((g) => {
      let score = urgency(g.home) + urgency(g.away) + rng() * 0.05
      if (lastPlayed[g.home].includes(d - 1)) score -= 0.35   // back-to-backs: fine, but not too many
      if (lastPlayed[g.away].includes(d - 1)) score -= 0.35
      const met = lastMet.get(g.home < g.away ? `${g.home}-${g.away}` : `${g.away}-${g.home}`)
      if (met !== undefined && d - met < 10) score -= (10 - (d - met)) * 0.06   // spread out meetings
      return { g, score }
    }).sort((a, b) => b.score - a.score)
    const today: typeof remaining = []
    for (const { g } of scored) {
      if (today.length >= quota) break
      if (busy.has(g.home) || busy.has(g.away) || blocked(g.home) || blocked(g.away)) continue
      today.push(g); busy.add(g.home); busy.add(g.away)
    }
    for (const g of today) {
      placed.push({ game: g, day: d })
      lastPlayed[g.home].push(d); lastPlayed[g.away].push(d)
      left[g.home]--; left[g.away]--
      lastMet.set(g.home < g.away ? `${g.home}-${g.away}` : `${g.away}-${g.home}`, d)
    }
    const todaySet = new Set(today)
    remaining = remaining.filter((g) => !todaySet.has(g))
  }
  return { placed, days, unplaced: remaining }
}

// ------------------------------------------------------------------ the schedule

export function makeSchedule(teams: LeagueTeamRef[], structure: LeagueStructure, seed: number): Schedule {
  const s = structure.schedule
  // Some seeds pack the end of the season too tightly; try the next until every game fits.
  for (let attempt = 0; attempt < 50; attempt++) {
    const rng = makeRng(seed + attempt)
    const plan = s.range ? planRange(teams, s, rng) : planMeetings(teams, s, rng)
    if (!plan) { if (attempt < 49) continue; throw new Error(rangeProblems(teams, s)[0] ?? 'These limits don\'t make a schedule: widen the range of games against some opponents, or change the total.') }
    const home = homeCounts(plan.count, rng)
    const matchups: { home: number; away: number; type: GameType }[] = []
    teams.forEach((_, i) => teams.forEach((_, j) => {
      for (let k = 0; k < home[i][j]; k++) matchups.push({ home: i, away: j, type: plan.type[i][j] })
    }))
    const { placed, days, unplaced } = placeOnDays(matchups, teams.length, s, rng)
    if (unplaced.length) continue
    placed.sort((a, b) => a.day - b.day || teams[a.game.home].key.localeCompare(teams[b.game.home].key))
    return {
      file: 'NHL94 Franchise schedule', format: 1, league: structure.name, season: structure.season, seed: seed + attempt,
      teams: Object.fromEntries(teams.map((t) => [t.key, t.name])),
      games: placed.map((p, i) => ({ id: i + 1, date: days[p.day], home: teams[p.game.home].key, away: teams[p.game.away].key, type: p.game.type })),
      notes: plan.notes,
    }
  }
  throw new Error('Could not fit every game between the first and last day. Allow more days or fewer games.')
}

// ------------------------------------------------------------------ checking a schedule

export interface ScheduleCheck {
  perTeam: { key: string; games: number; home: number; away: number; byType: Record<GameType, number>; backToBacks: number; maxRun: number }[]
  problems: string[]
}

export function checkSchedule(schedule: Schedule, teams: LeagueTeamRef[], structure: LeagueStructure): ScheduleCheck {
  const problems: string[] = []
  const byDay = new Map<string, Set<string>>()
  const perTeam = teams.map((t) => {
    const games = schedule.games.filter((g) => g.home === t.key || g.away === t.key)
    const dates = [...new Set(games.map((g) => g.date))].sort()
    if (dates.length !== games.length) problems.push(`${t.key} plays twice on one day.`)
    let b2b = 0, run = 1, maxRun = 1
    for (let i = 1; i < dates.length; i++) {
      if (addDays(dates[i - 1], 1) === dates[i]) { b2b++; run++; maxRun = Math.max(maxRun, run) } else run = 1
    }
    const byType = { division: 0, conference: 0, nonConference: 0 } as Record<GameType, number>
    for (const g of games) byType[g.type]++
    return { key: t.key, games: games.length, home: games.filter((g) => g.home === t.key).length, away: games.filter((g) => g.away === t.key).length, byType, backToBacks: b2b, maxRun }
  })
  for (const p of perTeam) {
    if (p.games !== structure.schedule.gamesPerTeam) problems.push(`${p.key} plays ${p.games} games.`)
    if (p.home !== p.away) problems.push(`${p.key} has ${p.home} home and ${p.away} away games.`)
    if (p.maxRun > 2) problems.push(`${p.key} plays ${p.maxRun} days running.`)
  }
  for (const g of schedule.games) {
    if (structure.schedule.noGames.includes(g.date)) problems.push(`Game ${g.id} is on ${g.date}, a day without games.`)
    const set = byDay.get(g.date) ?? new Set(); byDay.set(g.date, set)
  }
  return { perTeam, problems }
}
