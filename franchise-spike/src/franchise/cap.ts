// NHL salary cap and team budgets (Sean 2026-12-03).
// - Cap seasons (2005-06 on): the real cap and floor (CAPS); after 2026-27, each season up a random
//   2-6% on the one before (capFor with a random source; the save keeps what it drew).
// - Before the cap: each team's budget = the league's average payroll that season x 1.3 (the leeway; Sean 2026-12-03, was 1.2),
//   then + its market (Large +20%, Medium 0, Small -20%) + its fanbase (Hardcore +10%, Passionate +5%,
//   Neutral 0, Laid back -5%, Disengaged -10%), added together (Large and Hardcore: x1.3 x 1.3).
//   A trade can't take a team over its budget. Markets: TEAM_MARKETS (tools/data/nhl-team-markets.csv).

export const CAPS: Record<number, { cap: number; floor: number }> = {
  2026: { cap: 104.0e6, floor: 76.9e6 }, 2025: { cap: 95.5e6, floor: 70.6e6 }, 2024: { cap: 88.0e6, floor: 65.0e6 },
  2023: { cap: 83.5e6, floor: 61.7e6 }, 2022: { cap: 82.5e6, floor: 61.0e6 }, 2021: { cap: 81.5e6, floor: 60.2e6 },
  2020: { cap: 81.5e6, floor: 60.2e6 }, 2019: { cap: 81.5e6, floor: 60.24e6 }, 2018: { cap: 79.5e6, floor: 55.4e6 },
  2017: { cap: 75.0e6, floor: 55.4e6 }, 2016: { cap: 73.0e6, floor: 54.0e6 }, 2015: { cap: 71.4e6, floor: 52.8e6 },
  2014: { cap: 69.0e6, floor: 51.0e6 }, 2013: { cap: 64.3e6, floor: 47.5e6 },
  2012: { cap: 70.2e6, floor: 44.0e6 },   // 2012-13 (shortened): $60.0M pro-rated to $70.2M
  2011: { cap: 64.3e6, floor: 48.3e6 }, 2010: { cap: 59.4e6, floor: 43.4e6 }, 2009: { cap: 56.8e6, floor: 40.8e6 },
  2008: { cap: 56.7e6, floor: 40.7e6 }, 2007: { cap: 50.3e6, floor: 34.3e6 }, 2006: { cap: 44.0e6, floor: 28.0e6 },
  2005: { cap: 39.0e6, floor: 23.0e6 },
}
export const FIRST_CAP_SEASON = 2005, LAST_KNOWN_CAP = 2026

// A season's cap (by its first year). Past 2026-27: grown 2-6% a season from the last one known;
// `drawn` holds the growth already drawn for each later season (kept in the save), `rnd` draws more.
export function capFor(year: number, drawn: Record<number, number> = {}, rnd: () => number = Math.random): { cap: number; floor: number } | null {
  if (year < FIRST_CAP_SEASON) return null
  if (CAPS[year]) return CAPS[year]
  let { cap, floor } = CAPS[LAST_KNOWN_CAP]
  for (let y = LAST_KNOWN_CAP + 1; y <= year; y++) {
    drawn[y] ??= 0.02 + rnd() * 0.04
    cap *= 1 + drawn[y]; floor *= 1 + drawn[y]
  }
  return { cap: Math.round(cap / 1e5) * 1e5, floor: Math.round(floor / 1e5) * 1e5 }
}

export type Market = 'Large' | 'Medium' | 'Small'
export type Fanbase = 'Hardcore' | 'Passionate' | 'Neutral' | 'Laid back' | 'Disengaged'
const MARKET: Record<Market, number> = { Large: 0.2, Medium: 0, Small: -0.2 }
const FANBASE: Record<Fanbase, number> = { Hardcore: 0.1, Passionate: 0.05, Neutral: 0, 'Laid back': -0.05, Disengaged: -0.1 }

// By the team's full name (place and nickname).
export const TEAM_MARKETS: Record<string, { market: Market; fanbase: Fanbase; region: string }> = {
  'Anaheim Ducks': { market: 'Large', fanbase: 'Laid back', region: 'California' },
  'Anaheim Mighty Ducks': { market: 'Large', fanbase: 'Laid back', region: 'California' },
  'Arizona Coyotes': { market: 'Medium', fanbase: 'Disengaged', region: 'Arizona' },
  'Atlanta Flames': { market: 'Medium', fanbase: 'Disengaged', region: 'Georgia' },
  'Atlanta Thrashers': { market: 'Medium', fanbase: 'Disengaged', region: 'Georgia' },
  'Boston Bruins': { market: 'Large', fanbase: 'Hardcore', region: 'Massachusetts' },
  'Brooklyn Americans': { market: 'Large', fanbase: 'Laid back', region: 'New York' },
  'Buffalo Sabres': { market: 'Medium', fanbase: 'Passionate', region: 'New York' },
  'California Golden Seals': { market: 'Medium', fanbase: 'Disengaged', region: 'California' },
  'Calgary Flames': { market: 'Small', fanbase: 'Hardcore', region: 'Alberta' },
  'Carolina Hurricanes': { market: 'Medium', fanbase: 'Passionate', region: 'North Carolina' },
  'Chicago Black Hawks': { market: 'Large', fanbase: 'Passionate', region: 'Illinois' },
  'Chicago Blackhawks': { market: 'Large', fanbase: 'Passionate', region: 'Illinois' },
  'Cleveland Barons': { market: 'Small', fanbase: 'Disengaged', region: 'Ohio' },
  'Colorado Avalanche': { market: 'Medium', fanbase: 'Passionate', region: 'Colorado' },
  'Colorado Rockies': { market: 'Small', fanbase: 'Disengaged', region: 'Colorado' },
  'Columbus Blue Jackets': { market: 'Small', fanbase: 'Laid back', region: 'Ohio' },
  'Dallas Stars': { market: 'Medium', fanbase: 'Laid back', region: 'Texas' },
  'Detroit Cougars': { market: 'Large', fanbase: 'Passionate', region: 'Michigan' },
  'Detroit Falcons': { market: 'Large', fanbase: 'Passionate', region: 'Michigan' },
  'Detroit Red Wings': { market: 'Large', fanbase: 'Passionate', region: 'Michigan' },
  'Edmonton Oilers': { market: 'Small', fanbase: 'Hardcore', region: 'Alberta' },
  'Florida Panthers': { market: 'Medium', fanbase: 'Laid back', region: 'Florida' },
  'Hamilton Tigers': { market: 'Small', fanbase: 'Passionate', region: 'Ontario' },
  'Hartford Whalers': { market: 'Small', fanbase: 'Passionate', region: 'Connecticut' },
  'Kansas City Scouts': { market: 'Small', fanbase: 'Laid back', region: 'Missouri' },
  'Los Angeles Kings': { market: 'Large', fanbase: 'Laid back', region: 'California' },
  'Minnesota North Stars': { market: 'Medium', fanbase: 'Passionate', region: 'Minnesota' },
  'Minnesota Wild': { market: 'Medium', fanbase: 'Passionate', region: 'Minnesota' },
  'Montreal Canadiens': { market: 'Medium', fanbase: 'Hardcore', region: 'Quebec' },
  'Montreal Maroons': { market: 'Medium', fanbase: 'Hardcore', region: 'Quebec' },
  'Montreal Wanderers': { market: 'Medium', fanbase: 'Hardcore', region: 'Quebec' },
  'Nashville Predators': { market: 'Medium', fanbase: 'Laid back', region: 'Tennessee' },
  'New Jersey Devils': { market: 'Medium', fanbase: 'Passionate', region: 'New Jersey' },
  'New York Americans': { market: 'Large', fanbase: 'Passionate', region: 'New York' },
  'New York Islanders': { market: 'Medium', fanbase: 'Passionate', region: 'New York' },
  'New York Rangers': { market: 'Large', fanbase: 'Passionate', region: 'New York' },
  'Oakland Seals': { market: 'Medium', fanbase: 'Disengaged', region: 'California' },
  'Ottawa Senators': { market: 'Small', fanbase: 'Hardcore', region: 'Ontario' },
  'Philadelphia Flyers': { market: 'Medium', fanbase: 'Passionate', region: 'Pennsylvania' },
  'Philadelphia Quakers': { market: 'Medium', fanbase: 'Passionate', region: 'Pennsylvania' },
  'Phoenix Coyotes': { market: 'Medium', fanbase: 'Disengaged', region: 'Arizona' },
  'Pittsburgh Penguins': { market: 'Medium', fanbase: 'Passionate', region: 'Pennsylvania' },
  'Pittsburgh Pirates': { market: 'Medium', fanbase: 'Passionate', region: 'Pennsylvania' },
  'Quebec Bulldogs': { market: 'Medium', fanbase: 'Hardcore', region: 'Quebec' },
  'Quebec Nordiques': { market: 'Medium', fanbase: 'Hardcore', region: 'Quebec' },
  'San Jose Sharks': { market: 'Medium', fanbase: 'Laid back', region: 'California' },
  'Seattle Kraken': { market: 'Medium', fanbase: 'Laid back', region: 'Washington' },
  'St. Louis Blues': { market: 'Medium', fanbase: 'Passionate', region: 'Missouri' },
  'St. Louis Eagles': { market: 'Medium', fanbase: 'Passionate', region: 'Missouri' },
  'Tampa Bay Lightning': { market: 'Medium', fanbase: 'Passionate', region: 'Florida' },
  'Toronto Arenas': { market: 'Large', fanbase: 'Hardcore', region: 'Ontario' },
  'Toronto Maple Leafs': { market: 'Large', fanbase: 'Hardcore', region: 'Ontario' },
  'Toronto St. Patricks': { market: 'Large', fanbase: 'Hardcore', region: 'Ontario' },
  'Utah Hockey Club': { market: 'Medium', fanbase: 'Laid back', region: 'Utah' },
  'Utah Mammoth': { market: 'Medium', fanbase: 'Laid back', region: 'Utah' },
  'Vancouver Canucks': { market: 'Medium', fanbase: 'Hardcore', region: 'British Columbia' },
  'Vegas Golden Knights': { market: 'Medium', fanbase: 'Laid back', region: 'Nevada' },
  'Washington Capitals': { market: 'Medium', fanbase: 'Passionate', region: 'District of Columbia' },
  'Winnipeg Jets': { market: 'Small', fanbase: 'Hardcore', region: 'Manitoba' },
}
export const marketOfTeam = (fullName: string) => TEAM_MARKETS[fullName] ?? { market: 'Medium' as Market, fanbase: 'Neutral' as Fanbase, region: '' }

// A pre-cap team's budget from the league's average payroll that season.
// League average payroll by season (first year) before the cap, from the presets' real salaries
// (tools/payroll-history.ts). Pre-cap budgets grow as this did (Sean 2026-12-04: real history).
export const AVERAGE_PAYROLL: Record<number, number> = { 1917: 22675, 1918: 24167, 1919: 21500, 1920: 22525, 1921: 23250, 1922: 23925, 1923: 30975, 1924: 26983, 1925: 33814, 1926: 39030, 1927: 40540, 1928: 45090, 1929: 54070, 1930: 58130, 1931: 69925, 1932: 64367, 1933: 65900, 1934: 64100, 1935: 71338, 1936: 78663, 1937: 77075, 1938: 87814, 1939: 84400, 1940: 96686, 1941: 104571, 1942: 122717, 1943: 135083, 1944: 127267, 1945: 120517, 1946: 132350, 1947: 165667, 1948: 181350, 1949: 179467, 1950: 180600, 1951: 191217, 1952: 197667, 1953: 208867, 1954: 212683, 1955: 221867, 1956: 247783, 1957: 287083, 1958: 352367, 1959: 374533, 1960: 472900, 1961: 595150, 1962: 637667, 1963: 757117, 1964: 855867, 1965: 943833, 1966: 1043333, 1967: 754892, 1968: 924533, 1969: 1107950, 1970: 1232086, 1971: 1378250, 1972: 1345625, 1973: 1542063, 1974: 1588028, 1975: 1646083, 1976: 1693556, 1977: 1695583, 1978: 1808000, 1979: 1741286, 1980: 1924595, 1981: 2080286, 1982: 2217167, 1983: 2531952, 1984: 2941286, 1985: 3199048, 1986: 3648071, 1987: 4350595, 1988: 5285976, 1989: 6155452, 1990: 7537571, 1991: 8862068, 1992: 9870771, 1993: 10716538, 1994: 13108654, 1995: 15533269, 1996: 17357115, 1997: 19824423, 1998: 23249074, 1999: 25179464, 2000: 25386667, 2001: 27717000, 2002: 31302667, 2003: 31390500 }
// How much pre-cap payrolls grew from one season to another (1 when either isn't in the table).
export function payrollGrowth(from: number, to: number): number {
  const a = AVERAGE_PAYROLL[from], b = AVERAGE_PAYROLL[to]
  return a && b ? b / a : 1
}
export function budgetFor(fullName: string, leagueAveragePayroll: number): number {
  const m = marketOfTeam(fullName)
  return leagueAveragePayroll * 1.3 * (1 + MARKET[m.market] + FANBASE[m.fanbase])
}

// The most a team may spend this season: the cap, or before the cap its budget.
export function spendingLimit(year: number, fullName: string, leagueAveragePayroll: number, drawn?: Record<number, number>): { limit: number; floor: number; kind: 'cap' | 'budget' } {
  const c = capFor(year, drawn)
  return c ? { limit: c.cap, floor: c.floor, kind: 'cap' } : { limit: budgetFor(fullName, leagueAveragePayroll), floor: 0, kind: 'budget' }
}

// What counts against the cap or budget (Sean 2026-12-03): the game roster, as in the NHL's playoffs:
// 12 forwards (the 9 on its three forward lines, then the next 3 by overall), the 6 defencemen on its
// pairs and 2 goalies (its top two); anyone else is off the books, like a player in the minors.
export interface CapPlayer { role: 'F' | 'D' | 'G'; overall: number; salary: number; inLines: boolean }
export function countedPayroll<T extends CapPlayer>(players: T[]): { total: number; counted: T[] } {
  const by = (r: CapPlayer['role']) => players.filter((p) => p.role === r)
  const best = (xs: T[]) => xs.slice().sort((a, b) => b.overall - a.overall)
  const fIn = by('F').filter((p) => p.inLines), fOut = best(by('F').filter((p) => !p.inLines))
  const forwards = [...best(fIn).slice(0, 12), ...fOut].slice(0, 12)
  const dIn = by('D').filter((p) => p.inLines), defence = [...best(dIn), ...best(by('D').filter((p) => !p.inLines))].slice(0, 6)
  const goalies = best(by('G')).slice(0, 2)
  const counted = [...forwards, ...defence, ...goalies]
  return { total: counted.reduce((s, p) => s + p.salary, 0), counted }
}
// A trade a team over its limit may make (the NHL's rule): only one that lowers its counted payroll.
export const tradeFits = (before: number, after: number, limit: number) => after <= limit || after < before
