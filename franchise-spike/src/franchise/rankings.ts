// College rankings (Sean 2026-11-24): KRACH, which picks and seeds the national tournament, and a
// "poll" for the season as it goes.
//
// KRACH (as College Hockey News computes it, collegehockeynews.com/info/?d=krach): a team's rating
// is its winning ratio (wins + half its ties, over losses + half its ties) times its strength of
// schedule, the opponents' ratings weighted by games against each over the sum of the two ratings.
// Each rating depends on the others, so it's solved by going round until nothing changes; then
// scaled so a typical team is 100. Equivalently: wins + ties/2 = Σ games × R_i / (R_i + R_j).
// A game decided by 3-on-3 overtime or a shootout counts as a tie (the NCAA's rule); a 5-on-5
// overtime win is a win. No fictitious games, except that a team with no wins (or no losses) yet
// gets a tie against a 100 team, so its rating is a number and not 0 (or infinite).
//
// The poll: the average of a team's ranks in its overall rating (its lines, as the Team ratings
// have it), then from its 5th game its goal difference per game, then from its 10th its KRACH.

export interface RankGame { home: string; away: string; homeGoals: number; awayGoals: number; tie?: boolean }
export interface KrachRow {
  key: string
  w: number; l: number; t: number   // as KRACH counts them (3-on-3 and shootout results as ties)
  gp: number
  krach: number
  sos: number
  rrwp: number                       // expected winning percentage against every other team once
}

export function krach(keys: string[], games: RankGame[]): KrachRow[] {
  const idx = new Map(keys.map((k, i) => [k, i]))
  const n = keys.length
  const w = new Array(n).fill(0), l = new Array(n).fill(0), t = new Array(n).fill(0)
  const met = new Map<number, number>()   // i * n + j -> games
  for (const g of games) {
    const h = idx.get(g.home), a = idx.get(g.away)
    if (h === undefined || a === undefined) continue
    if (g.tie || g.homeGoals === g.awayGoals) { t[h]++; t[a]++ } else if (g.homeGoals > g.awayGoals) { w[h]++; l[a]++ } else { w[a]++; l[h]++ }
    met.set(h * n + a, (met.get(h * n + a) ?? 0) + 1)
    met.set(a * n + h, (met.get(a * n + h) ?? 0) + 1)
  }
  const opps: [number, number][][] = Array.from({ length: n }, () => [])
  for (const [k, c] of met) opps[Math.floor(k / n)].push([k % n, c])
  // A tie with a 100 team for a team with no wins or no losses (only while that lasts).
  const ghost = keys.map((_, i) => (w[i] + t[i] === 0 || l[i] + t[i] === 0) && w[i] + l[i] + t[i] > 0)
  const value = (i: number) => w[i] + t[i] / 2 + (ghost[i] ? 0.5 : 0)
  let r = new Array(n).fill(100)
  for (let it = 0; it < 5000; it++) {
    const next = r.map((ri, i) => {
      let d = ghost[i] ? 1 / (ri + 100) : 0
      for (const [j, c] of opps[i]) d += c / (ri + r[j])
      return d > 0 ? value(i) / d : 100
    })
    // Scale: the geometric mean of teams that have played is 100.
    const played = next.filter((_, i) => opps[i].length)
    const gm = played.length ? Math.exp(played.reduce((s, x) => s + Math.log(Math.max(x, 1e-9)), 0) / played.length) : 100
    const scaled = next.map((x) => (x * 100) / gm)
    const change = Math.max(...scaled.map((x, i) => Math.abs(x - r[i]) / Math.max(r[i], 1e-9)))
    r = scaled
    if (change < 1e-10) break
  }
  return keys.map((key, i) => {
    let num = 0, den = 0
    for (const [j, c] of opps[i]) { num += (c * r[j]) / (r[i] + r[j]); den += c / (r[i] + r[j]) }
    const others = r.filter((_, j) => j !== i)
    const rrwp = others.length ? others.reduce((s, rj) => s + r[i] / (r[i] + rj), 0) / others.length : 0.5
    return { key, w: w[i], l: l[i], t: t[i], gp: w[i] + l[i] + t[i], krach: opps[i].length ? r[i] : 0, sos: den ? num / den : 0, rrwp }
  }).sort((a, b) => b.krach - a.krach || b.rrwp - a.rrwp)
}

export interface PollRow {
  key: string
  gp: number
  score: number                                    // the average rank (lower is better)
  ratingRank: number; gdRank?: number; krachRank?: number
}
// The poll: each team's average rank in what counts for it so far.
export function poll(rating: Map<string, number>, gd: Map<string, { gp: number; diff: number }>, kr: KrachRow[]): PollRow[] {
  const keys = [...rating.keys()]
  const rankBy = (val: (k: string) => number) => {
    const sorted = keys.slice().sort((a, b) => val(b) - val(a))
    const out = new Map<string, number>()
    sorted.forEach((k, i) => out.set(k, i > 0 && val(k) === val(sorted[i - 1]) ? out.get(sorted[i - 1])! : i + 1))
    return out
  }
  const ratingRank = rankBy((k) => rating.get(k) ?? 0)
  const gdRank = rankBy((k) => { const g = gd.get(k); return g && g.gp ? g.diff / g.gp : 0 })
  const krachOf = new Map(kr.map((x) => [x.key, x.krach]))
  const krachRank = rankBy((k) => krachOf.get(k) ?? 0)
  return keys.map((key) => {
    const gp = gd.get(key)?.gp ?? 0
    const parts = [ratingRank.get(key)!]
    const row: PollRow = { key, gp, score: 0, ratingRank: ratingRank.get(key)! }
    if (gp >= 5) { row.gdRank = gdRank.get(key)!; parts.push(row.gdRank) }
    if (gp >= 10) { row.krachRank = krachRank.get(key)!; parts.push(row.krachRank) }
    row.score = parts.reduce((a, b) => a + b, 0) / parts.length
    return row
  }).sort((a, b) => a.score - b.score || a.ratingRank - b.ratingRank)
}
