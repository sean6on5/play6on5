// Point shares (Sean 2026-12-03), after Hockey-Reference's (hockey-reference.com/about/point_shares.html),
// from an FHM export's career stats (the NHL, league 0, unless another league is given: the NCAA's
// ratings use league 14, tools/apply-ncaa-point-shares.ts), and the rating adjustments built on them.
//
// A season's point shares (seasonPointShares), per team then summed:
// - Goals created = (G + A/2) x team G / (team G + team A/2).
// - Offence: marginal goals = goals created - 7/12 x TOI x (league skaters' goals created / TOI);
//   offensive PS = marginal goals / (league goals / league standings points).
// - Defence: team marginal goals against = (1 + 7/12) x team games x league goals a game - team GA;
//   the skaters' share (7 - 2 x team shots against / league average) / 7 (5/7 with no shots data);
//   a skater's: TOI / team skater TOI x that share x 5/7 (F) or 10/7 (D) x team MGA, plus
//   1/7 x the same 5/7 or 10/7 x (his +/- - TOI x his position's team +/- per TOI);
//   defensive PS = that / marginal goals a point.
// - Goalies: marginal goals saved = (1 + 7/12) x shots against x league GA/SA - GA (with no shots
//   data, by minutes and league goals-against average), times the goalies' share of team MGA
//   (2 x team shots against / league average / 7, or 2/7), over marginal goals a point.
// TOI before FHM has it: the team's skater minutes (games x 60 x 5) shared by games played,
// defencemen counting 1.4 (they play more). F or D from FHM's position ratings.
// Hockey-Reference's goalie formula isn't fully published; this one ranks goalies the same way
// (shots saved over a replacement goalie), and goalies are only compared with goalies.
import fs from 'node:fs'
import path from 'node:path'

export type Row = Record<string, string>
export function csv(dir: string, file: string, keep?: (line: string) => boolean): Row[] {
  const p = path.join(dir, file)
  if (!fs.existsSync(p)) return []
  const bytes = fs.readFileSync(p)
  let text: string
  try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes) } catch { text = new TextDecoder('windows-1252').decode(bytes) }
  const lines = text.replace(/^﻿/, '').split(/\r?\n/).filter(Boolean)
  const head = lines[0].split(';')
  const out: Row[] = []
  for (const l of lines.slice(1)) {
    if (keep && !keep(l)) continue
    const v = l.split(';'), o: Row = {}
    head.forEach((h, i) => (o[h] = v[i] ?? ''))
    out.push(o)
  }
  return out
}
const n = (s: string | undefined) => (s ? Number(s) || 0 : 0)

export type PsRole = 'F' | 'D' | 'G'
export interface PlayerPs { id: string; role: PsRole; gp: number; ps: number }

// Every NHL season's rows in one export, read once.
interface ExportData { roles: Map<string, 'F' | 'D'>; skaters: Row[]; goalies: Row[] }
const cache = new Map<string, ExportData>()
function readExport(dir: string, league = 0): ExportData {
  const key = `${dir}|${league}`
  let d = cache.get(key)
  if (d) return d
  const nhl = (l: string) => l.split(';')[3] === String(league)
  const roles = new Map<string, 'F' | 'D'>()
  for (const r of csv(dir, 'player_ratings.csv')) {
    const d2 = Math.max(n(r.LD), n(r.RD)), f2 = Math.max(n(r.LW), n(r.C), n(r.RW))
    roles.set(r.PlayerId, d2 > f2 ? 'D' : 'F')
  }
  d = { roles, skaters: csv(dir, 'player_skater_career_stats_rs.csv', nhl), goalies: csv(dir, 'player_goalie_career_stats_rs.csv', nhl) }
  cache.set(key, d)
  return d
}

// Point shares for every NHL player (or `league`'s) in season `year` (FHM's Year: the season's first year).
export function seasonPointShares(dir: string, year: number, league = 0): PlayerPs[] {
  const { roles, skaters: allS, goalies: allG } = readExport(dir, league)
  const sk = allS.filter((r) => n(r.Year) === year && n(r.GP) > 0)
  const gl = allG.filter((r) => n(r.Year) === year && n(r.GP) > 0)
  return pointSharesOf(sk, gl, (id) => roles.get(id) ?? 'F')
}

// The same from one season's rows, a row for each player on each team he played for, with FHM's
// column names: PlayerId, Team Id, GP and G, A, +/-, TOI (seconds); goalies GA, SA, Min, W, L, T/OL
// (tools/live-rosters.ts makes them from the NHL's stats).
export function pointSharesOf(sk: Row[], gl: Row[], roleOf: (id: string) => 'F' | 'D'): PlayerPs[] {
  if (!sk.length) return []
  const goalieIds = new Set(gl.map((r) => r.PlayerId))

  // Teams.
  interface T { g: number; a: number; ga: number; sa: number; min: number; w: number; l: number; t: number; gp: number; toi: number; rows: Row[]; pm: Record<'F' | 'D', number>; tp: Record<'F' | 'D', number> }
  const teams = new Map<string, T>()
  const team = (id: string) => { let t = teams.get(id); if (!t) teams.set(id, t = { g: 0, a: 0, ga: 0, sa: 0, min: 0, w: 0, l: 0, t: 0, gp: 0, toi: 0, rows: [], pm: { F: 0, D: 0 }, tp: { F: 0, D: 0 } }); return t }
  for (const r of sk) { if (goalieIds.has(r.PlayerId) && n(r.G) + n(r.A) === 0) continue; const t = team(r['Team Id']); t.g += n(r.G); t.a += n(r.A); t.gp = Math.max(t.gp, n(r.GP)); t.rows.push(r) }
  for (const r of gl) { const t = team(r['Team Id']); t.ga += n(r.GA); t.sa += n(r.SA); t.min += n(r.Min); t.w += n(r.W); t.l += n(r.L); t.t += n(r['T/OL']) }
  const games = (t: T) => Math.max(t.w + t.l + t.t, t.gp, 1)

  // Time on ice: FHM's, or estimated where a team has none.
  const toi = new Map<Row, number>()
  for (const t of teams.values()) {
    const recorded = t.rows.reduce((s, r) => s + n(r.TOI), 0)
    if (recorded > 0) for (const r of t.rows) toi.set(r, n(r.TOI))
    else {
      const w = (r: Row) => n(r.GP) * (roleOf(r.PlayerId) === 'D' ? 1.4 : 1)
      const tw = t.rows.reduce((s, r) => s + w(r), 0) || 1
      for (const r of t.rows) toi.set(r, (games(t) * 3600 * 5 * w(r)) / tw)
    }
    for (const r of t.rows) { const x = toi.get(r)!, p = roleOf(r.PlayerId); t.toi += x; t.tp[p] += x; t.pm[p] += n(r['+/-']) }
  }

  // League.
  const all = [...teams.values()]
  const lgG = all.reduce((s, t) => s + t.g, 0), lgGA = all.reduce((s, t) => s + t.ga, 0), lgSA = all.reduce((s, t) => s + t.sa, 0)
  const lgGames = all.reduce((s, t) => s + games(t), 0)
  const lgPts = all.reduce((s, t) => s + 2 * t.w + t.t, 0) || lgGames
  const lgGpg = lgG / lgGames, perPoint = lgG / lgPts
  const withShots = all.filter((t) => t.sa > 0)
  const avgSa = withShots.length === all.length ? lgSA / all.length : 0
  const lgMin = all.reduce((s, t) => s + t.min, 0)
  const gc = (r: Row, t: T) => (n(r.G) + n(r.A) / 2) * (t.g / Math.max(1, t.g + t.a / 2))
  let lgGc = 0, lgToi = 0
  for (const t of all) for (const r of t.rows) { lgGc += gc(r, t); lgToi += toi.get(r)! }

  const out = new Map<string, PlayerPs>()
  const add = (id: string, role: PsRole, gp: number, ps: number) => { const p = out.get(id); if (p) { p.ps += ps; p.gp += gp } else out.set(id, { id, role, gp, ps }) }
  for (const t of all) {
    const mga = (1 + 7 / 12) * games(t) * lgGpg - t.ga
    const skShare = avgSa > 0 ? (7 - 2 * (t.sa / avgSa)) / 7 : 5 / 7
    for (const r of t.rows) {
      const p = roleOf(r.PlayerId), adj = p === 'D' ? 10 / 7 : 5 / 7, x = toi.get(r)!
      const mg = gc(r, t) - (7 / 12) * x * (lgGc / lgToi)
      const pmAdj = (1 / 7) * adj * (n(r['+/-']) - x * (t.pm[p] / Math.max(1, t.tp[p])))
      const dmga = (x / Math.max(1, t.toi)) * skShare * adj * mga + pmAdj
      add(r.PlayerId, p, n(r.GP), (mg + dmga) / perPoint)
    }
  }
  // Goalies (Sean 2026-12-05): goals saved above average instead of point shares, as the share of
  // team defence the point-shares formula gives a goalie shrinks behind a team that allows few shots
  // (Saros's .927 in 2020-21 came out below the median): the goals an average goalie would have let in
  // on his shots (league GA/SA; before shots were kept, on his minutes, league GA a minute) less his.
  for (const r of gl) {
    const gsaa = avgSa > 0 && n(r.SA) > 0 ? n(r.SA) * (lgGA / lgSA) - n(r.GA) : n(r.Min) * (lgGA / Math.max(1, lgMin)) - n(r.GA)
    add(r.PlayerId, 'G', n(r.GP), gsaa)
  }
  void perPoint
  return [...out.values()]
}

// A player's two seasons before `year` in the NHL (by FHM id in this export): point shares and games
// in each (year-1 first; null where he didn't play).
export interface TwoSeasons { id: string; role: PsRole; last: PlayerPs | null; before: PlayerPs | null }
// Seasons with no NHL games (the 2004-05 lockout) are skipped: the two before it count.
export function lastTwoSeasons(dir: string, year: number): Map<string, TwoSeasons> {
  const played: PlayerPs[][] = []
  for (let y = year - 1; y >= year - 4 && played.length < 2; y--) { const s = seasonPointShares(dir, y); if (s.length >= 50) played.push(s) }
  const a = new Map((played[0] ?? []).map((p) => [p.id, p]))
  const b = new Map((played[1] ?? []).map((p) => [p.id, p]))
  const out = new Map<string, TwoSeasons>()
  for (const id of new Set([...a.keys(), ...b.keys()])) { const x = a.get(id) ?? null, y = b.get(id) ?? null; out.set(id, { id, role: (x ?? y)!.role, last: x, before: y }) }
  return out
}

// The measure compared with history (Sean 2026-12-03): point shares per game over those seasons in
// which he played enough to count (MIN_GAMES), so an injured season counts at its rate, not its
// total, and short old seasons don't drag history down. Null: no season counts.
// Goalies: 20 games (Sean 2026-12-05; was 10), so a backup's short run doesn't rate him.
export const MIN_GAMES: Record<'skater' | 'goalie', number> = { skater: 20, goalie: 20 }
export function perGame(t: TwoSeasons): { rate: number; games: number; seasons: number } | null {
  const min = t.role === 'G' ? MIN_GAMES.goalie : MIN_GAMES.skater
  const ok = [t.last, t.before].filter((s): s is PlayerPs => !!s && s.gp >= min)
  if (!ok.length) return null
  const games = ok.reduce((s, x) => s + x.gp, 0)
  return { rate: ok.reduce((s, x) => s + x.ps, 0) / games, games, seasons: ok.length }
}

// The same for a season still being played (2026-27 (live), Sean 2026-12-31): `last` is the season so
// far. Its games count from the first one, each as much as one of the season before's, so it weighs
// more as it goes on (40 games beside a full 82: a third). The season before counts from MIN_GAMES,
// as ever, and the games counted must come to MIN_GAMES, so a short call-up doesn't rate anyone.
export function perGameSoFar(t: TwoSeasons): { rate: number; games: number; seasons: number } | null {
  const min = t.role === 'G' ? MIN_GAMES.goalie : MIN_GAMES.skater
  const ok = [t.last, t.before && t.before.gp >= min ? t.before : null].filter((s): s is PlayerPs => !!s && s.gp > 0)
  const games = ok.reduce((s, x) => s + x.gp, 0)
  if (games < min) return null
  return { rate: ok.reduce((s, x) => s + x.ps, 0) / games, games, seasons: ok.length }
}
