// Adding teams to the league while a season is set up: a new team with its own names and key,
// borrowing an existing team's place in the ROM (its uniform design) until it has graphics of its
// own (the Team editor's, which the app makes as a default crest when the team is added), and a
// roster either built (each group of players copied from a team, or made up) or drafted.
//
// The expansion draft: one or two new teams, each drafted by the CPU or by the person. Every other
// team protects some players (the CPU its best: by default 6 forwards, 3 defencemen and a goalie),
// and each new team takes at most one player from each team, until it has the roster it drafts to.
// The CPU takes the best player left at a position it still needs.
import type { LeagueTeam } from '../league-data'
import type { TeamLeagueEntry } from './structure'
import type { Player } from '../../../NOSE4Web Source/src/core/team'
import { overallRating } from '../../../NOSE4Web Source/src/core/rating'
import { randomName } from '../../../NOSE4Web Source/src/core/randomnames'

export type Role = 'G' | 'F' | 'D'
export type Counts = Record<Role, number>
export type NewLeagueTeam = LeagueTeam & { league: TeamLeagueEntry }

export interface NewTeam {
  team: NewLeagueTeam         // its names, colours (the borrowed place's design) and players
  roster: 'draft' | 'built'
}

export interface DraftPick { to: string; from: string; name: string; role: Role; overall: number; callUp?: string }

export interface ExpansionDraft {
  protect: Counts             // how many of each a team keeps out of the draft
  target: Counts              // the roster each new team drafts to
  order: string[]             // the new teams, in the order they pick
  you: string | null          // the new team the person drafts for (their team), or null: the CPU drafts for both
  // How many players a team can lose in the whole draft (missing: one to each new team), how many
  // a new team can take from any one team (missing: one), and the order: the new teams in the same
  // order every round, or serpentine (the order turned round each round).
  mostLost?: number
  mostFromEach?: number
  serpentine?: boolean
  drawn?: string             // how the order was last drawn (a coin flip or a lottery), to show
  // The person's own team's protected players (by name), when it's an existing team; missing: the CPU's choice.
  yours?: string[]
  started: boolean
  picks: DraftPick[]
  // The save's parts the draft changes, as they were before the first pick, for Reset.
  before?: { teamEdits?: unknown; departed?: unknown; newTeams?: unknown; lines?: unknown; goalieOrder?: unknown }
}

// The fewest of each a team can play with: a team the draft takes below these calls up a made-up
// player in that position (every team in the 2025-26 league has just two goalies).
export const ROSTER_LEAST: Counts = { G: 2, F: 9, D: 6 }
export const CALL_UP_LEVEL = 2   // D: a minor-league call-up

export const DEFAULT_PROTECT: Counts = { F: 6, D: 3, G: 1 }
export const DEFAULT_TARGET: Counts = { F: 13, D: 8, G: 3 }

type Game = { overallIsEstimate: boolean; platform?: 'genesis' | 'snes'; edition?: 95 }

const goalieCount = (t: { goalieNibbles: number[] }) => { for (let i = 3; i >= 0; i--) if (t.goalieNibbles[i]) return i + 1; return 0 }
// Each player's role by roster place: goalies first, then forwards, then defencemen.
export function rolesOf(t: { goalieNibbles: number[]; forwards: number; players: unknown[] }): Role[] {
  const g = goalieCount(t)
  return t.players.map((_, k) => (k < g ? 'G' : k - g < t.forwards ? 'F' : 'D'))
}
export const overallOf = (p: Player, role: Role, game: Game) => overallRating(p.attributes, role === 'G', game)

// A team's best players by role, as many of each as `limits` allows: those the CPU protects.
export function bestProtected(t: LeagueTeam, limits: Counts, game: Game): Set<string> {
  const roles = rolesOf(t)
  const out = new Set<string>()
  for (const role of ['G', 'F', 'D'] as const) {
    t.players.map((p, k) => ({ p, k })).filter(({ k }) => roles[k] === role)
      .sort((a, b) => overallOf(b.p, role, game) - overallOf(a.p, role, game))
      .slice(0, limits[role]).forEach(({ p }) => out.add(p.name))
  }
  return out
}

export interface PoolPlayer { from: string; name: string; role: Role; overall: number; player: Player }

// The players a new team can take now: from each existing team it hasn't taken one from yet, those
// the team doesn't protect.
export function draftPool(teams: { key: string; team: LeagueTeam }[], draft: ExpansionDraft, to: string, userTeam: string, game: Game): PoolPlayer[] {
  const fromEach = draft.mostFromEach ?? 1, lost = mostLost(draft)
  const count = (pred: (p: DraftPick) => boolean) => { const m = new Map<string, number>(); for (const p of draft.picks) if (pred(p)) m.set(p.from, (m.get(p.from) ?? 0) + 1); return m }
  const takenByMe = count((p) => p.to === to), takenAll = count(() => true)
  // Players called up to fill a team the draft left short can't be drafted themselves.
  const calledUp = new Set(draft.picks.flatMap((p) => (p.callUp ? [`${p.from}|${p.callUp}`] : [])))
  const out: PoolPlayer[] = []
  for (const { key, team } of teams) {
    if (draft.order.includes(key) || (takenByMe.get(key) ?? 0) >= fromEach || (takenAll.get(key) ?? 0) >= lost) continue
    const keep = key === userTeam && draft.yours ? new Set(draft.yours) : bestProtected(team, draft.protect, game)
    const roles = rolesOf(team)
    team.players.forEach((p, k) => {
      if (!keep.has(p.name) && !calledUp.has(`${key}|${p.name}`)) out.push({ from: key, name: p.name, role: roles[k], overall: overallOf(p, roles[k], game), player: p })
    })
  }
  return out.sort((a, b) => b.overall - a.overall)
}

// The draft order drawn at random: a coin flip for two new teams, a lottery for more.
export function drawOrder(d: ExpansionDraft, name: (k: string) => string, random: () => number = Math.random) {
  const order = d.order.slice()
  for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [order[i], order[j]] = [order[j], order[i]] }
  d.order = order
  d.drawn = order.length === 2
    ? `Coin flip: ${random() < 0.5 ? 'heads' : 'tails'}, the ${name(order[0])} pick first.`
    : `Lottery: ${order.map((k, i) => `${i + 1}. ${name(k)}`).join(', ')}.`
}

// Whether the league has the players the new teams need: for each position, the players the
// protection rules leave unprotected (each team giving up at most `mostLost` in all), against the
// new teams' targets, and the fewest a team can play with (ROSTER_LEAST). A team the draft takes
// below that calls up a made-up player, so the existing teams never drop below it.
export interface DraftSupply { available: Counts; wanted: Counts; least: Counts; perTeam: number; short: string[]; fewer: string[] }
export function draftSupply(teams: { key: string; team: LeagueTeam }[], draft: ExpansionDraft, userTeam: string, game: Game): DraftSupply {
  const n = draft.order.length, lost = mostLost(draft), each = draft.mostFromEach ?? 1
  const available: Counts = { G: 0, F: 0, D: 0 }
  let perTeam = 0
  for (const { key, team } of teams) {
    if (draft.order.includes(key)) continue
    const keep = key === userTeam && draft.yours ? new Set(draft.yours) : bestProtected(team, draft.protect, game)
    const roles = rolesOf(team)
    const open: Counts = { G: 0, F: 0, D: 0 }
    team.players.forEach((p, k) => { if (!keep.has(p.name)) open[roles[k]]++ })
    for (const r of ['G', 'F', 'D'] as const) available[r] += Math.min(open[r], lost)
    perTeam += Math.min(open.G + open.F + open.D, each, lost)
  }
  const wanted: Counts = { G: n * draft.target.G, F: n * draft.target.F, D: n * draft.target.D }
  const least: Counts = { G: n * ROSTER_LEAST.G, F: n * ROSTER_LEAST.F, D: n * ROSTER_LEAST.D }
  const word: Record<Role, string> = { G: 'goalies', F: 'forwards', D: 'defencemen' }
  const short: string[] = [], fewer: string[] = []
  for (const r of ['F', 'D', 'G'] as const) {
    if (available[r] < least[r]) short.push(`${n} new team${n > 1 ? 's' : ''} need at least ${least[r]} ${word[r]} between them, and only ${available[r]} are left unprotected`)
    else if (available[r] < wanted[r]) fewer.push(`${available[r]} of the ${wanted[r]} ${word[r]} wanted`)
  }
  const most = ROSTER_LEAST.G + ROSTER_LEAST.F + ROSTER_LEAST.D
  if (perTeam < most) short.push(`a new team can take only ${perTeam} players in all (one team's ${each === 1 ? 'one' : each}), fewer than the ${most} a team needs`)
  return { available, wanted, least, perTeam, short, fewer }
}

export const mostLost = (d: ExpansionDraft) => d.mostLost ?? d.order.length

// What a new team still needs to reach its target.
export function needs(t: LeagueTeam, target: Counts): Counts {
  const have = { G: 0, F: 0, D: 0 }
  for (const r of rolesOf(t)) have[r]++
  return { G: Math.max(0, target.G - have.G), F: Math.max(0, target.F - have.F), D: Math.max(0, target.D - have.D) }
}
export const needsAny = (n: Counts) => n.G + n.F + n.D > 0

// The CPU's pick: the best player left at a position it still needs.
export function cpuChoice(pool: PoolPlayer[], need: Counts): PoolPlayer | null {
  return pool.find((p) => need[p.role] > 0) ?? null
}

// The round's order: the new teams as listed, or turned round every other round (serpentine).
export function roundOrder(draft: ExpansionDraft, round: number): string[] {
  return draft.serpentine && round % 2 === 1 ? draft.order.slice().reverse() : draft.order
}
// Whose pick it is: the next in the round's order, each skipping once it's full or has nobody left to take.
export function onTheClock(draft: ExpansionDraft, canPick: (key: string) => boolean): string | null {
  if (!draft.started) return null
  const n = draft.order.length
  const i = draft.picks.length
  const order = roundOrder(draft, Math.floor(i / n)), next = roundOrder(draft, Math.floor(i / n) + 1)
  const queue = [...order.slice(i % n), ...next]
  for (const key of queue) if (canPick(key)) return key
  return null
}

// A roster's players in the game's order (goalies, forwards, defencemen) with its counts.
export function withRoster(t: NewLeagueTeam, players: { player: Player; role: Role }[]): NewLeagueTeam {
  const by = (r: Role) => players.filter((p) => p.role === r).map((p) => p.player)
  const g = by('G'), f = by('F'), d = by('D')
  return {
    ...t, players: [...g, ...f, ...d], forwards: f.length, defense: d.length,
    goalieNibbles: [0, 1, 2, 3].map((i) => (i < g.length ? 1 : 0)),
  }
}
export function rosterWithRoles(t: LeagueTeam): { player: Player; role: Role }[] {
  const roles = rolesOf(t)
  return t.players.map((player, k) => ({ player, role: roles[k] }))
}

// Made-up players for a group: random names, every rating near `level` (0-6, F to S).
export function madeUp(role: Role, count: number, level: number, taken: Set<string>, random: () => number = Math.random): Player[] {
  const out: Player[] = []
  const usedNumbers = new Set<number>()
  for (let i = 0; i < count; i++) {
    const near = () => Math.max(0, Math.min(6, level + Math.round((random() - 0.5) * 2.4)))
    const hand = random() < 0.35 ? 1 : 0
    const weight = 5 + Math.floor(random() * 5)
    const attributes = role === 'G'
      ? [weight, near(), near(), near(), near(), near(), 0, hand, 0, 0, near(), near(), near(), near()]
      : [weight, near(), near(), near(), near(), near(), near(), (Math.floor(random() * 5) << 1) | hand, near(), near(), near(), near(), near(), near()]
    let n = role === 'G' ? 30 + Math.floor(random() * 10) : 2 + Math.floor(random() * 96)
    while (usedNumbers.has(n)) n = (n % 98) + 1
    usedNumbers.add(n)
    // A preferred position: forwards C, LW and RW in turn; defencemen by the hand they shoot with.
    const pref = role === 'G' ? 'G' : role === 'D' ? (hand ? 'RD' : 'LD') : ['C', 'LW', 'RW'][i % 3]
    out.push({ name: randomName(taken, random), jersey: parseInt(String(n).padStart(2, '0'), 16), attributes, pref } as Player)
  }
  return out
}

// A made-up group with real tiers (Sean 2026-12-06): a grade (0-6, F to S) for the group, and
// players placed so the group lands on that grade on the team's ratings card (lines weighted 3/2/1,
// the starting goalie 3 to the backup's 1):
//   Forwards (13): 1st line a third of a letter above the grade, 2nd a sixth below, 3rd two thirds
//     below (the half letter between lines, balanced to average out), the 4 extras a letter below.
//   Defence (8): the pairs the same way, the 2 extras a letter below.
//   Goalies (3): the starter a quarter above, the backup three quarters below, the third 1.5 below.
// Each player is modelled on a real one from the league at about the overall he needs (his ratings,
// size and hand; a few ratings moved a step at random), then nudged a step at a time until his
// overall is within 2 of his target; a random name and number.
export const GROUP_STEPS: Record<Role, number[]> = {
  F: [1 / 3, 1 / 3, 1 / 3, -1 / 6, -1 / 6, -1 / 6, -2 / 3, -2 / 3, -2 / 3, -1, -1, -1, -1],
  D: [1 / 3, 1 / 3, -1 / 6, -1 / 6, -2 / 3, -2 / 3, -1, -1],
  G: [0.25, -0.75, -1.5],
}
export function madeUpGroup(role: Role, grade: number, templates: Player[], game: Game, toOverall: (step: number) => number, taken: Set<string>, random: () => number = Math.random): Player[] {
  const goalie = role === 'G', ovr = (a: number[]) => overallRating(a, goalie, game)
  const rated = templates.map((p) => ({ p, o: ovr(p.attributes) }))
  const slots = goalie ? [1, 2, 3, 4, 5, 10, 11, 12, 13] : [1, 2, 3, 4, 5, 6, 8, 9, 10, 11, 12, 13]
  const usedNumbers = new Set<number>()
  return GROUP_STEPS[role].map((off, i) => {
    const target = toOverall(grade + off)
    const near = rated.filter((x) => Math.abs(x.o - target) <= 3)
    const pool = near.length >= 3 ? near : rated.slice().sort((a, b) => Math.abs(a.o - target) - Math.abs(b.o - target)).slice(0, 8)
    const base = pool.length ? pool[Math.floor(random() * pool.length)].p : null
    const attributes = base ? base.attributes.slice() : madeUp(role, 1, Math.round(grade), new Set(), random)[0].attributes.slice()
    for (let k = 0; k < 3; k++) { const j = slots[Math.floor(random() * slots.length)]; attributes[j] = Math.max(0, Math.min(6, attributes[j] + (random() < 0.5 ? -1 : 1))) }
    for (let k = 0; k < 40; k++) {
      const o = ovr(attributes)
      if (Math.abs(o - target) <= 2) break
      const up = o < target, js = slots.filter((j) => (up ? attributes[j] < 6 : attributes[j] > 0))
      if (!js.length) break
      const j = js[Math.floor(random() * js.length)]
      attributes[j] += up ? 1 : -1
    }
    let n = goalie ? 30 + Math.floor(random() * 10) : 2 + Math.floor(random() * 96)
    while (usedNumbers.has(n)) n = (n % 98) + 1
    usedNumbers.add(n)
    const hand = attributes[7] & 1
    const pref = (base as (Player & { pref?: string }) | null)?.pref ?? (goalie ? 'G' : role === 'D' ? (hand ? 'RD' : 'LD') : ['C', 'LW', 'RW'][i % 3])
    return { name: randomName(taken, random), jersey: parseInt(String(n).padStart(2, '0'), 16), attributes, pref } as Player
  })
}

// The new team as a copy of the team whose place it borrows, with its own names and no players.
export function newTeamFrom(look: LeagueTeam & { league?: TeamLeagueEntry }, names: string[], entry: TeamLeagueEntry): NewLeagueTeam {
  return {
    ...look, names, placeName: names[0].toUpperCase(), players: [], forwards: 0, defense: 0, goalieNibbles: [0, 0, 0, 0],
    lines: look.lines.map((l) => l.map(() => 0)), league: { ...entry },
  }
}

// ------------------------------------------------------------------ lines without a player
// The line slots: goalie, two defence, three forwards, the extra attacker.
const SLOT_ROLE: Role[] = ['G', 'D', 'D', 'F', 'F', 'F', 'F']
// Lines with the players at `gone` (1-based roster places, in the team as it was) taken out and the
// rest renumbered; each place they left goes to the best player of that role not on the line.
export function linesWithout(was: LeagueTeam, now: LeagueTeam, gone: Set<number>, game: Game): number[][] {
  const map = new Map<number, number>()
  let next = 1
  for (let pos = 1; pos <= was.players.length; pos++) if (!gone.has(pos)) map.set(pos, next++)
  const roles = rolesOf(now)
  return was.lines.map((line) => {
    const out = line.map((v) => (v > 0 ? map.get(v) ?? -1 : v))
    out.forEach((v, slot) => {
      if (v !== -1) return
      const want = SLOT_ROLE[slot] ?? 'F'
      const free = (r: Role | null) => now.players.map((p, k) => ({ p, k })).filter(({ k }) => (r ? roles[k] === r : roles[k] !== 'G') && !out.includes(k + 1))
      const pool = free(want).length ? free(want) : free(want === 'G' ? 'G' : null)
      pool.sort((a, b) => overallOf(b.p, roles[b.k], game) - overallOf(a.p, roles[a.k], game))
      out[slot] = pool[0] ? pool[0].k + 1 : 0
    })
    return out
  })
}

// A team without the players at `gone` (0-based roster places), its counts and lines kept right.
export function teamWithout<T extends LeagueTeam>(t: T, gone: Set<number>, game: Game): T {
  const roles = rolesOf(t)
  const kept = t.players.map((player, k) => ({ player, role: roles[k], k })).filter(({ k }) => !gone.has(k))
  const g = kept.filter((p) => p.role === 'G').length
  const now = {
    ...t, players: kept.map((p) => p.player), forwards: kept.filter((p) => p.role === 'F').length, defense: kept.filter((p) => p.role === 'D').length,
    goalieNibbles: t.goalieNibbles.map((v, i) => (i < g ? v || 1 : 0)),
  }
  return { ...now, lines: linesWithout(t, now, new Set([...gone].map((k) => k + 1)), game) }
}
