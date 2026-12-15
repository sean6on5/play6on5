// The NHL entry draft (Sean 2026-12-04): the lottery (draft-lottery.ts), then 3 rounds from the
// season's draft pool, ranked as the pool is (potential, then ability, then the younger).
// The user picks from a board; the CPU takes the best available by the ranking, a near-tie (within
// half a star of potential, among the next few) going to the position its organization needs most.
// Draftees join their team's prospects. Rights: 2 years for a player in the CHL (OHL, WHL, QMJHL),
// 4 for everyone else (college, Europe), as today's CBA has it.
import type { GameConfig } from '../../../NOSE4Web Source/src/core/games'
import type { Franchise } from './franchise'
import type { PoolPlayer } from './bio'
import { rolesOf } from '../franchise/expansion'
import { draftOrder, type DraftOrder } from '../franchise/draft-lottery'

export const DRAFT_ROUNDS = 3
export interface DraftPick { overall: number; round: number; team: string; owner: string; player?: string }
export interface DraftState { year: number; lottery?: DraftOrder['lottery']; picks: DraftPick[]; done: boolean }

const CHL = new Set(['OHL', 'WHL', 'QMJHL', 'CHL'])
// Older FHM exports put juniors in a league called 'Jr', the real league in `team` ('QMJHL').
export const rightsYears = (league: string | undefined, team?: string) => (CHL.has(league ?? '') || CHL.has(team ?? '') ? 2 : 4)

// Runs the lottery and lays out every pick.
export function startDraft(f: Franchise, rnd: () => number = Math.random): DraftState {
  const year = Number(f.structure.season.slice(0, 4)) + 1
  const rows = f.standings(), o = draftOrder(year, rows, f.playoffs, rnd)
  // Rounds after the first: the order without the lottery's moves.
  const later = o.lottery ? [...o.lottery.teams, ...o.order.filter((k) => !o.lottery!.teams.includes(k))] : o.order
  const owners = new Map((f.extra?.draftPicks ?? []).filter((d) => d.year === year).map((d) => [`${d.round}-${d.team}`, d.owner]))
  const picks: DraftPick[] = []
  for (let r = 1; r <= DRAFT_ROUNDS; r++) for (const team of r === 1 ? o.order : later) picks.push({ overall: picks.length + 1, round: r, team, owner: owners.get(`${r}-${team}`) ?? team })
  return { year, lottery: o.lottery, picks, done: false }
}

export const draftable = (f: Franchise, d: DraftState): PoolPlayer[] => {
  const taken = new Set(d.picks.map((p) => p.player).filter(Boolean))
  return (f.extra?.draftPool ?? []).filter((p) => !taken.has(p.name))
}
export const onClock = (d: DraftState) => d.picks.find((p) => !p.player)

// The position an organization needs most: furthest below 13 F : 7 D : 3 G, over its roster and prospects.
function need(f: Franchise, team: string): Record<'F' | 'D' | 'G', number> {
  const n = { F: 0, D: 0, G: 0 }
  const t = f.team(team), roles = rolesOf(t)
  roles.forEach((r) => { n[r === 'G' ? 'G' : r === 'D' ? 'D' : 'F']++ })
  for (const p of f.extra?.prospects[team] ?? []) n[p.role]++
  const total = n.F + n.D + n.G || 1
  return { F: 13 / 23 - n.F / total, D: 7 / 23 - n.D / total, G: 3 / 23 - n.G / total }
}

export function cpuChoice(f: Franchise, d: DraftState, team: string): PoolPlayer | undefined {
  const pool = draftable(f, d)
  if (!pool.length) return undefined
  const best = pool[0], pot = (p: PoolPlayer) => Number(p.bio?.potential ?? 0)
  const near = pool.slice(0, 5).filter((p) => pot(p) >= pot(best) - 0.5)
  if (near.length < 2) return best
  const nd = need(f, team)
  return near.slice().sort((a, b) => nd[b.role] - nd[a.role] || pool.indexOf(a) - pool.indexOf(b))[0]
}

// Makes the pick on the clock.
export function makePick(f: Franchise, d: DraftState, p: PoolPlayer) {
  const pick = onClock(d)
  if (!pick) return
  pick.player = p.name
  const drafted: PoolPlayer = { ...p, bio: { ...p.bio, draft: { year: d.year, round: pick.round, overall: pick.overall, team: pick.owner }, rightsUntil: d.year + rightsYears(p.bio?.league as string | undefined, p.bio?.team as string | undefined) } as PoolPlayer['bio'] }
  ;((f.save.drafted ??= {})[pick.owner] ??= []).push(drafted)
  if (!onClock(d)) { d.done = true; f.save.lastDraftYear = d.year }
}

// CPU picks until the user's turn (or the end, with `all`; the user's own picks then go by the CPU's choice).
export function simPicks(f: Franchise, d: DraftState, all = false) {
  for (let pick = onClock(d); pick; pick = onClock(d)) {
    if (pick.owner === f.user.key && !all) return
    const p = cpuChoice(f, d, pick.owner)
    if (!p) { d.done = true; f.save.lastDraftYear = d.year; return }
    makePick(f, d, p)
  }
}

export const draftOvr = (p: PoolPlayer, game: GameConfig, overall: (a: number[], g: boolean, game: GameConfig) => number) => overall(p.attributes, p.role === 'G', game)
