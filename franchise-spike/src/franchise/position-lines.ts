// Lines that respect each player's preferred position (C, LW, RW, LD, RD), as Franchise Hockey
// Manager has it. NHL 94 itself only knows forwards, defencemen and goalies; this is how the app
// builds lines. Each line's spots go to the best player there who prefers that spot. A player
// plays out of position only when he's at least 6 overall points better than the player he'd
// replace there (Sean, 2026-11-23): a 62 C with no room at C goes in over a 56 LW.
//
// The lines are NOSE4Web's (linebuilder.ts): which players each kind of line wants (scoring,
// checking, power play, penalty kill) is the same, only who plays where changes. A team with no
// preferred positions at all gets NOSE4Web's lines.
import type { GameConfig } from '../../../NOSE4Web Source/src/core/games'
import { goalieCount, type Team } from '../../../NOSE4Web Source/src/core/team'
import { LINE_SLOTS, playerRole } from '../../../NOSE4Web Source/src/core/lines'
import { overallRating } from '../../../NOSE4Web Source/src/core/rating'
import { buildLines, type BuiltLines } from '../../../NOSE4Web Source/src/core/linebuilder'

export type Pref = 'C' | 'LW' | 'RW' | 'LD' | 'RD' | 'G'
export const FORWARD_PREFS: Pref[] = ['C', 'LW', 'RW']
export const DEFENCE_PREFS: Pref[] = ['LD', 'RD']
export const OUT_OF_POSITION = 6

const PREFS = new Set<string>(['C', 'LW', 'RW', 'LD', 'RD', 'G'])
// A player's preferred position: his own (set on the player card), else FHM's.
export function prefOf(p: { pref?: string; bio?: { position?: string } | null } | undefined): Pref | undefined {
  const x = p?.pref ?? p?.bio?.position
  return x && PREFS.has(x) ? (x as Pref) : undefined
}
// The preferred position if it suits the player's group (F/D/G), else none (he fits anywhere in it).
export function prefFor(p: Parameters<typeof prefOf>[0], role: 'F' | 'D' | 'G'): Pref | undefined {
  const x = prefOf(p)
  if (!x) return undefined
  return role === 'F' ? (FORWARD_PREFS.includes(x) ? x : undefined) : role === 'D' ? (DEFENCE_PREFS.includes(x) ? x : undefined) : x === 'G' ? x : undefined
}

const G = 0, LD = 1, RD = 2, LW = 3, C = 4, RW = 5, EA = 6

type LineKind = 'best' | 'scoring' | 'checking' | 'powerPlay' | 'penaltyKill'
const LINE_KINDS: Record<string, LineKind> = { NLC: 'best', Sc1: 'scoring', Sc2: 'scoring', Chk: 'checking', PP1: 'powerPlay', PP2: 'powerPlay', PK1: 'penaltyKill', PK2: 'penaltyKill' }
type Weights = Record<string, number>
const FORWARD_SCORING: Weights = { OfA: 2, ShP: 1.5, ShA: 1.5, StH: 1.5, Pas: 1.5, Spd: 1, Agl: 1 }
const FORWARD_CHECKING: Weights = { Chk: 2, DfA: 2, Spd: 1, Agl: 1, Agr: 1, Rgh: 0.5, Wgt: 0.5, End: 0.5 }
const FORWARD_PENALTY_KILL: Weights = { DfA: 2, Spd: 1.5, Agl: 1, Chk: 1, StH: 0.5, End: 0.5 }
const DEFENCE: Weights = { DfA: 2, Chk: 1.5, Spd: 1, Agl: 1, Wgt: 0.5, Pas: 0.5, ShP: 0.5 }
const DEFENCE_POWER_PLAY: Weights = { OfA: 1.5, ShP: 1.5, Pas: 1.5, ShA: 1, StH: 1, DfA: 0.5, Spd: 0.5 }
const DEFENCE_PENALTY_KILL: Weights = { DfA: 2, Chk: 1.5, Spd: 1, Agl: 1, Wgt: 0.5 }

export function buildPositionLines(team: Team, game: GameConfig, which: number[], empty: boolean[][] = []): BuiltLines {
  const players = team.players as (Team['players'][number] & { pref?: string; bio?: { position?: string } })[]
  const roleAt = (p: number) => playerRole(team, p)
  const prefs = players.map((pl, i) => { const r = roleAt(i + 1); return prefFor(pl, r === 'goalie' ? 'G' : r === 'forward' ? 'F' : 'D') })
  if (!prefs.some((x) => x && x !== 'G')) return buildLines(team, game, which, empty)
  const plan = planLines(team, game, empty, prefs)
  const lines = team.lines.map((line, l) => {
    if (!which.includes(l) || !plan[l]) return line
    const next = line.slice()
    for (let slot = 0; slot < LINE_SLOTS; slot++) next[slot] = empty[l]?.[slot] ? 0 : plan[l]![slot]
    return next
  })
  const changed = lines.map((_, l) => l).filter((l) => lines[l].some((v, i) => v !== team.lines[l][i]))
  return { lines, changed }
}

// No line changes (Play Now, Sean 2026-12-31): the best three forwards and best two defencemen by
// overall play all game, wherever their preferred positions are. The game plays the NLC line when
// its Line Changes are off; the other lines stay as they are.
//   - Best first, each takes his preferred position if it's open; anyone left (his position went to
//     a better player, or he has none) takes a leftover spot, best first (C, LW, RW; LD, RD).
//   - Three forwards of the same position: the best plays C, the next his preferred position (LW
//     when that's C), the last what's left.
export function withBestLine<T extends Team>(team: T, game: GameConfig): T {
  const at = game.lineLabels.indexOf('NLC')
  if (at < 0 || !team.lines[at]) return team
  const ovr = (p: number) => overallRating(team.players[p - 1].attributes, false, game)
  const ranked = (role: 'forward' | 'defence') => team.players.map((_, i) => i + 1).filter((p) => playerRole(team, p) === role).sort((a, b) => ovr(b) - ovr(a) || a - b)
  const pref = (p: number, role: 'F' | 'D') => prefFor(team.players[p - 1] as Parameters<typeof prefOf>[0], role)
  const forwards = ranked('forward'), top = forwards.slice(0, 3)
  // A roster short of defencemen (Hamilton, 1924-25) has its next best forwards there.
  const defence = [...ranked('defence'), ...forwards.slice(3)].slice(0, 2)
  if (top.length < 3 || defence.length < 2) return team
  const line = team.lines[at].slice()
  const place = (players: number[], role: 'F' | 'D', spots: [Pref, number][]) => {
    const open = new Map(spots), left: number[] = []
    const put = (p: number, x: Pref) => { line[open.get(x)!] = p; open.delete(x) }
    const same = players.length === 3 && !!pref(players[0], role) && players.every((p) => pref(p, role) === pref(players[0], role))
    players.forEach((p, i) => {
      const x = same && i === 0 ? 'C' : pref(p, role)
      if (x && open.has(x)) put(p, x); else left.push(p)
    })
    for (const p of left) put(p, [...open.keys()][0])
  }
  place(top, 'F', [['C', C], ['LW', LW], ['RW', RW]])
  place(defence, 'D', [['LD', LD], ['RD', RD]])
  line[EA] = forwards.slice(3).find((p) => !defence.includes(p)) ?? line[EA]   // on when the goalie is pulled: the next best forward
  return { ...team, lines: team.lines.map((l, i) => (i === at ? line : l)) }
}

function planLines(team: Team, game: GameConfig, empty: boolean[][], prefs: (Pref | undefined)[]): (number[] | null)[] {
  const labels = game.playerAttributeLabels
  const score = (p: number, w: Weights) => labels.reduce((sum, label, a) => sum + (w[label] ?? 0) * team.players[p - 1].attributes[a], 0)
  const ovr = (p: number) => overallRating(team.players[p - 1].attributes, false, game)
  const positions = team.players.map((_, i) => i + 1)
  const goalies = positions.filter((p) => playerRole(team, p) === 'goalie')
  const forwards = positions.filter((p) => playerRole(team, p) === 'forward')
  const defence = positions.filter((p) => playerRole(team, p) === 'defence')
  const skaters = [...forwards, ...defence]
  const byScore = (pool: number[], w: Weights) => pool.slice().sort((a, b) => score(b, w) - score(a, w) || a - b)
  const byOverall = (pool: number[]) => pool.slice().sort((a, b) => ovr(b) - ovr(a) || a - b)
  const current = team.lines[0]?.[G] ?? 0
  void goalieCount
  const goalie = goalies.includes(current) ? current : (goalies.slice().sort((a, b) => overallRating(team.players[b - 1].attributes, true, game) - overallRating(team.players[a - 1].attributes, true, game) || a - b)[0] ?? 0)
  const pref = (p: number) => prefs[p - 1]

  // A line's spots (slot, the preferred positions that are natural there), from `ranked` (best
  // first for this kind of line): first the best natural player for each spot; then, where a
  // player not yet on the line is 6+ overall better than a spot's player, he takes it (the
  // biggest gain first); a spot no one is natural for takes the best left. Never two spots for
  // one player; past the line's own pool, anyone not on this line.
  const staff = (spots: [number, Pref[]][], ranked: number[], used: Set<number>, onLine: Set<number>, fallback: number[]): Map<number, number> => {
    const out = new Map<number, number>()
    const placed = () => new Set(out.values())
    const fits = (p: number, ok: Pref[]) => { const x = pref(p); return x === undefined || ok.includes(x) }
    const pools = [ranked.filter((p) => !used.has(p)), ranked, fallback]
    const avail = (tier: number) => pools[tier].filter((p) => !onLine.has(p) && !placed().has(p))
    for (const [slot, ok] of spots) {
      const nat = avail(0).find((p) => fits(p, ok))
      if (nat !== undefined) out.set(slot, nat)
    }
    for (;;) {
      let best: { slot: number; p: number; gain: number } | null = null
      for (const [slot, ok] of spots) {
        const cur = out.get(slot)
        // The bar: the spot's player, or a better natural player still free (who ranked lower
        // for this kind of line), whichever is better overall.
        const bar = cur === undefined ? -Infinity : Math.max(ovr(cur), ...avail(0).filter((p) => fits(p, ok)).map(ovr))
        for (const p of avail(0)) {
          if (cur !== undefined && fits(p, ok)) continue   // a natural player who ranked lower for this line
          const gain = cur === undefined ? Infinity : ovr(p) - bar
          if (gain >= OUT_OF_POSITION && (!best || gain > best.gain)) best = { slot, p, gain }
        }
      }
      if (!best) break
      out.set(best.slot, best.p)
    }
    // Still empty (too few players for this line): from the wider pools.
    for (const [slot, ok] of spots) {
      if (out.has(slot)) continue
      for (const tier of [1, 2]) {
        const p = avail(tier).find((x) => fits(x, ok)) ?? avail(tier)[0]
        if (p !== undefined) { out.set(slot, p); break }
      }
    }
    // Two players each in the other's preferred spot: swap them.
    const natural = (slot: number, p: number) => fits(p, spots.find(([x]) => x === slot)![1]) && pref(p) !== undefined
    for (const [a] of spots) for (const [b] of spots) {
      const pa = out.get(a), pb = out.get(b)
      if (a === b || pa === undefined || pb === undefined) continue
      const now = Number(natural(a, pa)) + Number(natural(b, pb)), swapped = Number(natural(a, pb)) + Number(natural(b, pa))
      if (swapped > now) { out.set(a, pb); out.set(b, pa) }
    }
    for (const p of out.values()) { used.add(p); onLine.add(p) }
    return out
  }

  const scorers = byScore(forwards, FORWARD_SCORING)
  const checkers = byScore(forwards, FORWARD_CHECKING)
  const killers = byScore(forwards, FORWARD_PENALTY_KILL)
  const defenders = byScore(defence, DEFENCE)
  const pointMen = byScore(defence, DEFENCE_POWER_PLAY)
  const killingD = byScore(defence, DEFENCE_PENALTY_KILL)
  const extraFor = (onLine: Set<number>) => scorers.find((p) => !onLine.has(p)) ?? skaters.find((p) => !onLine.has(p)) ?? 0

  // The even-strength lines share their players (Sc1, Sc2 and Chk are nine different forwards and
  // six different defencemen); the power play's and penalty kill's are their own.
  const used = { best: { f: new Set<number>(), d: new Set<number>() }, even: { f: new Set<number>(), d: new Set<number>() }, powerPlay: { f: new Set<number>(), d: new Set<number>() }, penaltyKill: { f: new Set<number>(), d: new Set<number>() } }
  const open = (l: number, spots: [number, Pref[]][]) => spots.filter(([slot]) => !empty[l]?.[slot])
  const FWD: [number, Pref[]][] = [[C, ['C']], [LW, ['LW']], [RW, ['RW']]]
  const DEF: [number, Pref[]][] = [[LD, ['LD']], [RD, ['RD']]]
  const lineOf = (l: number, fPool: number[], dPool: number[], u: { f: Set<number>; d: Set<number> }) => {
    const onLine = new Set<number>()
    const next = new Array<number>(LINE_SLOTS).fill(0)
    next[G] = goalie
    for (const [slot, p] of staff(open(l, DEF), dPool, u.d, onLine, skaters)) next[slot] = p
    for (const [slot, p] of staff(open(l, FWD), fPool, u.f, onLine, skaters)) next[slot] = p
    next[EA] = extraFor(onLine)
    return next
  }
  return game.lineLabels.map((label, l) => {
    const kind = LINE_KINDS[label]
    if (!kind) return null
    if (kind === 'best') return lineOf(l, byOverall(forwards), byOverall(defence), used.best)
    if (kind === 'scoring') return lineOf(l, scorers, byOverall(defence), used.even)
    if (kind === 'checking') return lineOf(l, checkers, defenders, used.even)
    if (kind === 'powerPlay') return lineOf(l, scorers, pointMen, used.powerPlay)
    // Penalty kill: two defencemen, a winger at LW and a centre at C; in RW the forward who comes
    // on when the team pulls its goalie while short-handed; the power play's forwards rest.
    const onLine = new Set<number>()
    const next = new Array<number>(LINE_SLOTS).fill(0)
    next[G] = goalie
    for (const [slot, p] of staff(open(l, DEF), killingD, used.penaltyKill.d, onLine, skaters)) next[slot] = p
    const rest = new Set([...used.penaltyKill.f, ...used.powerPlay.f])
    const pkUsed = new Set(rest)
    for (const [slot, p] of staff(open(l, [[C, ['C']], [LW, ['LW', 'RW']]]), killers, pkUsed, onLine, skaters)) { next[slot] = p; used.penaltyKill.f.add(p) }
    if (!empty[l]?.[RW]) { next[RW] = scorers.find((p) => !onLine.has(p)) ?? 0; if (next[RW]) onLine.add(next[RW]) }
    next[EA] = extraFor(onLine)
    return next
  })
}
