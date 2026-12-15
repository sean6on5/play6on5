// Each NHL season's real playoff format (Sean 2026-12-04: a new save of a real season defaults to
// that season's own format), as near as the playoff engine (playoffs.ts) can make it. By the
// season's first year:
//   1917–1923  the top 2; a two-game, total-goals final (1918-19: best of 7; 1919-20 had no playoff,
//              Ottawa having won both halves: a best-of-7 final between the top 2 here).
//   1924–1925  the top 3: 2nd v 3rd, then the winner v 1st, both two games on total goals.
//   1926–1937  two divisions: the top 3 in each (1st gets a bye; the real cross-division pairings are
//              beyond the engine); total-goals series, a best-of-5 final.
//   1938–1941  one division: the top 6 (1st and 2nd get byes; really 1 v 2 went straight to the
//              final); best of 3, then best of 3 and a best-of-7 final.
//   1942–1966  the top 4, all best of 7 (really 1 v 3 and 2 v 4; here 1 v 4 and 2 v 3).
//   1967–1973  the top 4 in each division, best of 7.
//   1974–1978  the top 12 in the league (4 byes; really the 4 division winners), best-of-3 first
//              round, then best of 7, re-seeded.
//   1979–1980  the top 16 in the league: best of 5, then best of 7, re-seeded.
//   1981–1985  the top 4 in each division: best of 5, then best of 7.
//   1986–1992  the top 4 in each division, best of 7.
//   1993–2012  the top 8 in each conference, best of 7, re-seeded (really the division winners were
//              seeded first).
//   2013–      the modern NHL format (top 3 per division and 2 wild cards); 2020-21 the top 4 in
//              each division.
import type { PlayoffFormat, SeriesFormat } from './playoffs'
import type { TiedGames } from './season'

export interface RealPlayoffs { format: PlayoffFormat; teams: number; reseed: boolean; rounds: SeriesFormat[] }

export function realNhlPlayoffs(season: string): RealPlayoffs | null {
  const y = Number(season.slice(0, 4))
  if (!y || y < 1917) return null
  const all = (s: SeriesFormat, n = 6) => Array<SeriesFormat>(n).fill(s)
  if (y <= 1923) return { format: 'league16', teams: 2, reseed: false, rounds: [y === 1918 || y === 1919 ? 'bo7' : 'aggregate'] }
  if (y <= 1925) return { format: 'league16', teams: 3, reseed: false, rounds: ['aggregate', 'aggregate'] }
  if (y <= 1937) return { format: 'division4', teams: 3, reseed: false, rounds: ['aggregate', 'aggregate', 'bo5'] }
  if (y <= 1941) return { format: 'league16', teams: 6, reseed: false, rounds: ['bo3', 'bo3', 'bo7'] }
  if (y <= 1966) return { format: 'league16', teams: 4, reseed: false, rounds: all('bo7') }
  if (y <= 1973) return { format: 'division4', teams: 4, reseed: false, rounds: all('bo7') }
  if (y <= 1978) return { format: 'league16', teams: 12, reseed: true, rounds: ['bo3', 'bo7', 'bo7', 'bo7'] }
  if (y <= 1980) return { format: 'league16', teams: 16, reseed: true, rounds: ['bo5', 'bo7', 'bo7', 'bo7'] }
  if (y <= 1985) return { format: 'division4', teams: 4, reseed: false, rounds: ['bo5', 'bo7', 'bo7', 'bo7'] }
  if (y <= 1992) return { format: 'division4', teams: 4, reseed: false, rounds: all('bo7') }
  if (y <= 2012) return { format: 'conference8', teams: 8, reseed: true, rounds: all('bo7') }
  if (y === 2020) return { format: 'division4', teams: 4, reseed: false, rounds: all('bo7') }
  return { format: 'nhl', teams: 16, reseed: false, rounds: all('bo7') }
}

// A real NHL season's tied games (Sean 2026-12-09: the default set-ups as that season had them),
// as near as League › Tied games can say it (overtime is always the game's 5:00):
//   1917-18 to 1920-21  overtime until a goal
//   1921-22 to 1941-42  overtime, then a tie (20:00 to 1927-28, then 10:00; the game's is 5:00)
//   1942-43 to 1982-83  no overtime: a tie
//   1983-84 to 1998-99  5:00 overtime, then a tie
//   1999-00 to 2003-04  a tie, a point for an overtime loss (4-on-4 overtime)
//   2005-06 to 2014-15  overtime (4-on-4), then a shootout, a point for an overtime or shootout loss
//   2015-16 on          3-on-3 overtime, then a shootout, the same points
export function realNhlTies(season: string): TiedGames | null {
  const y = Number(season.slice(0, 4))
  if (!Number.isFinite(y) || y < 1917) return null
  if (y < 1921) return { style: 'untilGoal', threeOnThree: false, loserPoint: false }
  if (y >= 1942 && y < 1983) return { style: 'noOT', threeOnThree: false, loserPoint: false }
  if (y < 1999) return { style: 'tie', threeOnThree: false, loserPoint: false }
  if (y < 2005) return { style: 'tie', threeOnThree: false, fourOnFour: true, loserPoint: true }
  if (y < 2015) return { style: 'shootout', threeOnThree: false, fourOnFour: true, loserPoint: true }
  return { style: 'shootout', threeOnThree: true, loserPoint: true }
}
