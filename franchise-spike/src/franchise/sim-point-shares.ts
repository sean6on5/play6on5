// Point shares from a simmed season's regular-season games (Sean 2026-12-04: the Norris and Calder
// Trophies), after Hockey-Reference's, as tools/point-shares.ts works them out from FHM's stats; the
// sim keeps no plus-minus, so a skater's defence is his share of his team's ice time alone.
//   Goals created = (G + A/2) x team G / (team G + team A/2).
//   Offence: marginal goals = goals created - 7/12 x TOI x (league skaters' goals created / TOI);
//     offensive PS = marginal goals / (league goals / league standings points).
//   Defence: team marginal goals against = (1 + 7/12) x team games x league goals a team-game - team GA;
//     skaters' share (7 - 2 x team shots against / league average) / 7; a skater's: TOI / team skater
//     TOI x that share x 5/7 (F) or 10/7 (D) x team MGA, over marginal goals a point.
//   Goalies: marginal goals saved = (1 + 7/12) x shots against x league GA/SA - GA, times the goalies'
//     share of team MGA (2 x team shots against / league average / 7), over marginal goals a point.
import type { SkaterTotals, GoalieTotals } from './season'

export interface PsRow { team: string; name: string; ops: number; dps: number; ps: number; goalie: boolean }

export function seasonPointShares(skaters: SkaterTotals[], goalies: GoalieTotals[], isD: (team: string, name: string) => boolean,
  teams: { key: string; gp: number; gf: number; ga: number; pts: number }[]): PsRow[] {
  const T = new Map(teams.map((t) => [t.key, { ...t, g: 0, a: 0, sa: 0, toi: 0 }]))
  for (const s of skaters) { const t = T.get(s.team); if (t) { t.g += s.g; t.a += s.a; t.toi += s.toiSecs } }
  for (const g of goalies) { const t = T.get(g.team); if (t) t.sa += g.sa }
  const lgGoals = teams.reduce((n, t) => n + t.gf, 0), lgPts = teams.reduce((n, t) => n + t.pts, 0), lgGames = teams.reduce((n, t) => n + t.gp, 0)
  const mgPerPt = lgPts > 0 ? lgGoals / lgPts : 1
  const gpg = lgGames > 0 ? lgGoals / lgGames : 0
  const lgSa = [...T.values()].reduce((n, t) => n + t.sa, 0), avgSa = T.size ? lgSa / T.size : 0
  const lgGa = goalies.reduce((n, g) => n + g.ga, 0)
  const gc = (s: SkaterTotals) => { const t = T.get(s.team)!; const d = t.g + t.a / 2; return d > 0 ? ((s.g + s.a / 2) * t.g) / d : 0 }
  const lgGc = skaters.reduce((n, s) => n + (T.has(s.team) ? gc(s) : 0), 0), lgToi = skaters.reduce((n, s) => n + s.toiSecs, 0)
  const gcPerToi = lgToi > 0 ? lgGc / lgToi : 0
  const mga = (t: { gp: number; ga: number }) => (1 + 7 / 12) * t.gp * gpg - t.ga
  const out: PsRow[] = []
  for (const s of skaters) {
    const t = T.get(s.team)
    if (!t) continue
    const ops = (gc(s) - (7 / 12) * s.toiSecs * gcPerToi) / mgPerPt
    const share = avgSa > 0 ? (7 - (2 * t.sa) / avgSa) / 7 : 5 / 7
    const dps = t.toi > 0 ? ((s.toiSecs / t.toi) * share * (isD(s.team, s.name) ? 10 / 7 : 5 / 7) * mga(t)) / mgPerPt : 0
    out.push({ team: s.team, name: s.name, ops, dps, ps: ops + dps, goalie: false })
  }
  for (const g of goalies) {
    const t = T.get(g.team)
    if (!t) continue
    const saved = lgSa > 0 ? (1 + 7 / 12) * g.sa * (lgGa / lgSa) - g.ga : 0
    const share = avgSa > 0 ? (2 * t.sa) / avgSa / 7 : 2 / 7
    out.push({ team: g.team, name: g.name, ops: 0, dps: (saved * share) / mgPerPt, ps: (saved * share) / mgPerPt, goalie: true })
  }
  return out
}
