// The league's structure: conferences, divisions, how many games each team plays and against
// whom, and the season's dates. Kept in league_structure.json. Each team in the league file
// (nhl94_project.json) has a "league" entry saying where it plays and who its rival is; a team
// without one (the All-Star teams, say) is not in the league.

export type GameType = 'division' | 'conference' | 'nonConference' | 'playoff'
export type OpponentKind = 'division' | 'conference' | 'nonConference'
export const OPPONENT_KINDS: OpponentKind[] = ['division', 'conference', 'nonConference']

export interface LeagueStructure {
  file: 'NHL94 Franchise league structure'
  format: 1
  name: string
  season: string
  conferences: { name: string; divisions: string[] }[]
  schedule: {
    gamesPerTeam: number
    // Games against each opponent of a kind, half at home and half away.
    gamesPerOpponent: Record<GameType, number>
    // Where a team has too many games, they come off in this order, round and round.
    trimOrder: GameType[]
    // Where a team has too few, they are added in this order, round and round.
    addOrder: GameType[]
    // The fewest and most games against each opponent of a kind. When set, the schedule is made
    // from these and gamesPerTeam alone (gamesPerOpponent and the orders are then not used).
    range?: Record<OpponentKind, [number, number]>
    firstDay: string        // YYYY-MM-DD
    lastDay: string
    noGames: string[]       // days without games (holidays, the All-Star break)
    // A college (NCAA) season: made weekend by weekend from these rules (src/franchise/college.ts)
    // in place of the range above.
    college?: import('./college').CollegeRules
  }
  // The real season's scoring (Hockey-Reference's G, SA, SV%), used for League Settings' simmed
  // scoring when a season of this league starts.
  era?: { goals: number; shots: number; savePct: number }
}

// A team's entry in the league file.
export interface TeamLeagueEntry {
  key: string               // short, unique: the team's initials unless they clash
  conference: string
  division: string
  rival: string | null      // the rival's key
  // SNES: the base ROM's team place whose look (logos, centre ice, banners) the team has. A game
  // writes the team into that place.
  look?: number
  // An added team (Settings › Teams), borrowing that place: in a game against the team whose place
  // it is, it is the one that moves to another place.
  borrowed?: boolean
  // The team's home state or province (two letters): where it is, for a college schedule's
  // nearby opponents.
  state?: string
  // College (Sean 2026-11-25, tools/ncaa-school-ratings.ts): its rivals (keys; `rival` is the
  // first) and its school grades.
  rivals?: string[]
  school?: import('./grades').SchoolGrades
}

export const STRUCTURE_MARK = 'NHL94 Franchise league structure'

// What a schedule or the standings need to know about each team.
export interface LeagueTeamRef { index: number; key: string; name: string; place?: string; conference: string; division: string; rival: string | null; rivals?: string[] }   // place: the location alone ("Boston University")

export function leagueTeams(teams: { names: string[]; league?: TeamLeagueEntry }[], structure: LeagueStructure): LeagueTeamRef[] {
  const out: LeagueTeamRef[] = []
  const divisions = new Map(structure.conferences.flatMap((c) => c.divisions.map((d) => [d, c.name] as const)))
  const keys = new Set<string>()
  teams.forEach((t, index) => {
    const e = t.league
    if (!e) return
    const name = `${t.names[0]} ${t.names[2]}`.trim()
    if (keys.has(e.key)) throw new Error(`Two teams share the key ${e.key}.`)
    keys.add(e.key)
    if (divisions.get(e.division) !== e.conference) throw new Error(`${name}: ${e.division} is not a division of the ${e.conference} conference.`)
    out.push({ index, key: e.key, name, place: t.names[0] || name, conference: e.conference, division: e.division, rival: e.rival, rivals: e.rivals })
  })
  // A rival no longer in the league (a team taken out) is dropped.
  for (const t of out) { if (t.rival && !keys.has(t.rival)) t.rival = null; if (t.rivals) t.rivals = t.rivals.filter((k) => keys.has(k)) }
  return out
}

export function gameType(a: LeagueTeamRef, b: LeagueTeamRef): GameType {
  if (a.division === b.division) return 'division'
  if (a.conference === b.conference) return 'conference'
  return 'nonConference'
}

// The structure's games against each kind of opponent as a range: its own if it has one, otherwise
// gamesPerOpponent, reaching one lower for kinds games are taken off and one higher for kinds they
// are added to when the totals don't come out at gamesPerTeam.
export function scheduleRange(s: LeagueStructure['schedule'], teams?: LeagueTeamRef[]): Record<OpponentKind, [number, number]> {
  if (s.range) return { division: [...s.range.division], conference: [...s.range.conference], nonConference: [...s.range.nonConference] } as Record<OpponentKind, [number, number]>
  const out = {} as Record<OpponentKind, [number, number]>
  // A typical team's games at gamesPerOpponent: over the total, the trimmed kinds reach one lower;
  // under it, the added kinds one higher.
  const per = s.gamesPerOpponent
  const at = teams ? Math.round(rangeTotals(teams, { division: [per.division, per.division], conference: [per.conference, per.conference], nonConference: [per.nonConference, per.nonConference] })
    .reduce((t, x) => t + x.lo, 0) / teams.length) : s.gamesPerTeam
  for (const k of OPPONENT_KINDS) {
    const n = per[k] ?? 0
    out[k] = [at > s.gamesPerTeam && s.trimOrder.includes(k) ? Math.max(0, n - 1) : n, at < s.gamesPerTeam && s.addOrder.includes(k) ? n + 1 : n]
  }
  return out
}

// Each team's opponents of each kind, and the fewest and most games the range allows it.
export function rangeTotals(teams: LeagueTeamRef[], range: Record<OpponentKind, [number, number]>) {
  return teams.map((a) => {
    const opp = { division: 0, conference: 0, nonConference: 0 } as Record<OpponentKind, number>
    for (const b of teams) if (b !== a) opp[gameType(a, b) as OpponentKind]++
    const lo = OPPONENT_KINDS.reduce((t, k) => t + opp[k] * range[k][0], 0)
    const hi = OPPONENT_KINDS.reduce((t, k) => t + opp[k] * range[k][1], 0)
    return { key: a.key, opponents: opp, lo, hi }
  })
}
