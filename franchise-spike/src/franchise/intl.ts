// The NHL's international tournaments (Sean 2026-12-15): best-on-best tournaments with the league's
// players, played beside an NHL season.
//
// - Historic ones happen by themselves in the seasons they were held, with their real countries and
//   format: the 1972 Summit Series; the Canada Cups (1976, 1981, 1984, 1987, 1991) and the World
//   Cups of Hockey (1996, 2004) before the season, in late August and September; the Olympics with
//   NHL players (1998, 2002, 2006, 2010, 2014, 2026) and the 4 Nations Face-Off (2025) in February,
//   the NHL stopping for them.
// - In a historic save (a season up to 2025-26), an Olympics with NHL players can be added in any
//   winter Olympic year (February), and an NHL tournament (a Canada Cup / World Cup) in September of
//   any year without winter Olympics.
// - Future seasons have the NHL's plan by themselves: the Olympics in 2030, 2034, ... and a World Cup
//   of Hockey in February 2028, 2032, ... Their countries and format can be changed when they're set up.
//
// Each tournament is set up the day before its first game (the hub asks, as for the World Juniors):
// the country the user manages (or none) and its roster, or skip it. Players: the league's (who
// leave their clubs while their country plays) and the international pool for the season (tools/
// intl-pools.ts: every country's best players outside the NHL), by FHM's first nationality.
import type { Schedule, ScheduledGame } from './schedule'
import { newSeason, type Season, type GameResult, type TiedGames } from './season'
import { countryOf, mcintyrePairs, type WjcPlayer } from './wjc'

// ------------------------------------------------------------------ countries
// Each country, the FHM nationalities its players have, and the years it played as itself.
export interface Nation { code: string; fhm: string[]; from?: number; to?: number }
export const NATIONS: Nation[] = [
  { code: 'CAN', fhm: ['Canada'] }, { code: 'USA', fhm: ['United States'] },
  { code: 'URS', fhm: ['Russia', 'Ukraine', 'Belarus', 'Latvia', 'Lithuania', 'Estonia', 'Kazakhstan'], from: 1946, to: 1991 },
  { code: 'EUN', fhm: ['Russia', 'Ukraine', 'Belarus', 'Kazakhstan'], from: 1992, to: 1992 },
  { code: 'RUS', fhm: ['Russia'], from: 1992 },
  { code: 'TCH', fhm: ['Czechia', 'Slovakia'], from: 1919, to: 1992 },
  { code: 'CZE', fhm: ['Czechia'], from: 1993 }, { code: 'SVK', fhm: ['Slovakia'], from: 1993 },
  { code: 'SWE', fhm: ['Sweden'] }, { code: 'FIN', fhm: ['Finland'] },
  { code: 'FRG', fhm: ['Germany'], from: 1949, to: 1990 }, { code: 'GER', fhm: ['Germany'] },
  { code: 'SUI', fhm: ['Switzerland'] }, { code: 'NOR', fhm: ['Norway'] }, { code: 'DEN', fhm: ['Denmark'] },
  { code: 'AUT', fhm: ['Austria'] }, { code: 'ITA', fhm: ['Italy'] }, { code: 'FRA', fhm: ['France'] },
  { code: 'LAT', fhm: ['Latvia'], from: 1992 }, { code: 'BLR', fhm: ['Belarus'], from: 1992 }, { code: 'UKR', fhm: ['Ukraine'], from: 1992 },
  { code: 'KAZ', fhm: ['Kazakhstan'], from: 1992 }, { code: 'SLO', fhm: ['Slovenia'], from: 1992 },
  { code: 'POL', fhm: ['Poland'] }, { code: 'JPN', fhm: ['Japan'] }, { code: 'HUN', fhm: ['Hungary'] },
  { code: 'GBR', fhm: ['England', 'Scotland', 'Wales', 'Northern Ireland'] }, { code: 'ROU', fhm: ['Romania'] }, { code: 'NED', fhm: ['Netherlands'] },
]
export const nationOf = (code: string) => NATIONS.find((n) => n.code === code)!
// GER is Germany before 1949 and from 1991 (West Germany between).
export const nationsIn = (year: number) => NATIONS.filter((n) => (n.from ?? 0) <= year && year <= (n.to ?? 9999) && !(n.code === 'GER' && year >= 1949 && year <= 1990))
// Its name that year: the Czech Republic until Czechia (2022).
export const nationName = (code: string, year: number) => code === 'CZE' ? (year >= 2022 ? 'Czechia' : 'Czech Republic') : code === 'USA' ? 'United States' : countryOf(code).name
export const isEligibleFor = (p: WjcPlayer, code: string) => !!p.bio?.nationality && nationOf(code).fhm.includes(p.bio.nationality)

// ------------------------------------------------------------------ formats
// How a tournament is played after its groups:
//   series      two countries play a series of games, the most points wins (the 1972 Summit Series)
//   final3      one group; first and second play a best-of-three final (1976)
//   final1      one group; first and second play a final (2025)
//   sf-final1   one group; the top four play semi-finals (1 v 4, 2 v 3), then a final (1981)
//   sf-final3   the same with a best-of-three final (1984, 1987, 1991)
//   wch1996     two groups of four; the winners go to the semi-finals, second and third play
//               quarter-finals across (2nd v the other's 3rd); a best-of-three final
//   wch2004     two groups of four, all to quarter-finals within the group (1 v 4, 2 v 3), semi-
//               finals across, a final
//   groups5-qf  two groups of five; the top four of each to quarter-finals (A1 v B4, A2 v B3, B1 v
//               A4, B2 v A3), semi-finals, a final
//   groups2-mcintyre, groups5-mcintyre  two groups of four (everyone) or five (the top four of
//               each), ranked 1 to 8, then a McIntyre final eight (Sean 2026-12-31; playoffs.ts)
//   groups2-sf  two groups; the top two of each to semi-finals (1A v 2B, 1B v 2A), a final
//   oly1998     a preliminary round (groups A and B; their winners go on) and a final round
//               (groups C and D), all of which go to quarter-finals (C1 v D4, C2 v D3, ...),
//               semi-finals, bronze and gold (1998, 2002)
//   oly2006     two groups of six; the top four to quarter-finals (A1 v B4, A2 v B3, ...) (2006)
//   oly2010     three groups of four, ranked 1 to 12; the top four to the quarter-finals, 5 to 12
//               play qualification games (5 v 12, ...); quarter-finals 1 v 8/9, 2 v 7/10, ...
//               (2010, 2014, 2026)
export type FormatKey = 'groups2-mcintyre' | 'groups5-mcintyre' | 'groups5-qf' | 'series' | 'final3' | 'final1' | 'sf-final1' | 'sf-final3' | 'wch1996' | 'wch2004' | 'groups2-sf' | 'oly1998' | 'oly2006' | 'oly2010'
export interface FormatInfo { key: FormatKey; label: string; groups: number[]; customizable: boolean }
export const FORMATS: FormatInfo[] = [
  { key: 'groups2-sf', label: 'Two groups of four, semi-finals and a final (8 countries)', groups: [4, 4], customizable: true },
  { key: 'groups5-qf', label: 'Two groups of five, quarter-finals, semi-finals and a final (10 countries)', groups: [5, 5], customizable: true },
  { key: 'groups2-mcintyre', label: 'Two groups of four, everyone to a McIntyre final eight (8)', groups: [4, 4], customizable: true },
  { key: 'groups5-mcintyre', label: 'Two groups of five, the top eight to a McIntyre final eight (10)', groups: [5, 5], customizable: true },
  { key: 'oly2010', label: 'Olympic: three groups of four, qualification games, quarter-finals, medal games (12)', groups: [4, 4, 4], customizable: true },
  { key: 'wch2004', label: 'Two groups of four, everyone to the quarter-finals, a final (8)', groups: [4, 4], customizable: true },
  { key: 'oly2006', label: 'Olympic: two groups of six, quarter-finals, medal games (12)', groups: [6, 6], customizable: true },
  { key: 'sf-final3', label: 'Round robin of six, semi-finals, a best-of-three final (6, Canada Cup)', groups: [6], customizable: true },
  { key: 'sf-final1', label: 'Round robin of six, semi-finals, a final (6)', groups: [6], customizable: true },
  { key: 'final3', label: 'Round robin of six, a best-of-three final (6)', groups: [6], customizable: true },
  { key: 'final1', label: 'Round robin of four, a final (4, 4 Nations)', groups: [4], customizable: true },
  { key: 'wch1996', label: 'Two groups of four, quarter-finals, semi-finals, a best-of-three final (8)', groups: [4, 4], customizable: true },
  { key: 'oly1998', label: 'Olympic: preliminary round, final round, quarter-finals, medal games (14)', groups: [4, 4, 3, 3], customizable: false },
  { key: 'series', label: 'A series of eight games between two countries', groups: [2], customizable: false },
]
export const formatOf = (k: FormatKey) => FORMATS.find((f) => f.key === k)!

// ------------------------------------------------------------------ the tournaments
export type Slot = 'pre' | 'mid'   // before the season (August-September) or during it (February)
export type Kind = 'olympics' | 'worldcup' | 'canadacup' | 'summit' | 'fournations'
export interface IntlEvent {
  id: string                // 'summit-1972', 'olympics-2026', 'olympics-1988' (added), 'worldcup-2032' ...
  name: string              // "1972 Summit Series"
  short: string             // "Summit Series": the hub's "View ..." button
  kind: Kind
  slot: Slot
  year: number              // the calendar year it's played in
  real: boolean             // as it happened (its countries and format fixed)
  format: FormatKey
  groups: string[][]        // each group's countries (oly1998: A, B, then C and D without the A and B winners)
  groupNames: string[]
  feeds?: Record<string, string>   // oly1998: the final round group each preliminary group's winner joins ({ C: 'B', D: 'A' })
  tied: TiedGames           // a group game tied after regulation
  start: string             // the first game's day
  breakFrom: string         // the NHL stops from this day to the last day (the preliminary round's countries play before it)
  sites?: string[]          // the series' places, by game (the Summit Series)
  nhlOnly?: string[]        // countries that took only NHL players (Canada in 1972)
}

const TIE: TiedGames = { style: 'noOT', threeOnThree: false, loserPoint: false }
const TIE_OT: TiedGames = { style: 'tie', threeOnThree: false, loserPoint: false }
const SO4: TiedGames = { style: 'shootout', threeOnThree: false, fourOnFour: true, loserPoint: true }
const SO3: TiedGames = { style: 'shootout', threeOnThree: true, loserPoint: true }
const SIX = ['CAN', 'USA', 'URS', 'TCH', 'SWE', 'FIN']

// The real ones, as played (Wikipedia's accounts of each).
export const HISTORIC: IntlEvent[] = [
  { id: 'summit-1972', name: '1972 Summit Series', short: 'Summit Series', kind: 'summit', slot: 'pre', year: 1972, real: true, format: 'series', groups: [['CAN', 'URS']], groupNames: ['Series'], tied: TIE, start: '1972-09-02', breakFrom: '1972-09-02',
    sites: ['Montreal Forum', 'Maple Leaf Gardens', 'Winnipeg Arena', 'Pacific Coliseum', 'Luzhniki Palace of Sports', 'Luzhniki Palace of Sports', 'Luzhniki Palace of Sports', 'Luzhniki Palace of Sports'], nhlOnly: ['CAN'] },
  { id: 'canadacup-1976', name: '1976 Canada Cup', short: 'Canada Cup', kind: 'canadacup', slot: 'pre', year: 1976, real: true, format: 'final3', groups: [SIX], groupNames: ['Round robin'], tied: TIE, start: '1976-09-02', breakFrom: '1976-09-02' },
  { id: 'canadacup-1981', name: '1981 Canada Cup', short: 'Canada Cup', kind: 'canadacup', slot: 'pre', year: 1981, real: true, format: 'sf-final1', groups: [SIX], groupNames: ['Round robin'], tied: TIE, start: '1981-09-01', breakFrom: '1981-09-01' },
  { id: 'canadacup-1984', name: '1984 Canada Cup', short: 'Canada Cup', kind: 'canadacup', slot: 'pre', year: 1984, real: true, format: 'sf-final3', groups: [['CAN', 'USA', 'URS', 'TCH', 'SWE', 'FRG']], groupNames: ['Round robin'], tied: TIE, start: '1984-09-01', breakFrom: '1984-09-01' },
  { id: 'canadacup-1987', name: '1987 Canada Cup', short: 'Canada Cup', kind: 'canadacup', slot: 'pre', year: 1987, real: true, format: 'sf-final3', groups: [SIX], groupNames: ['Round robin'], tied: TIE, start: '1987-08-28', breakFrom: '1987-08-28' },
  { id: 'canadacup-1991', name: '1991 Canada Cup', short: 'Canada Cup', kind: 'canadacup', slot: 'pre', year: 1991, real: true, format: 'sf-final3', groups: [SIX], groupNames: ['Round robin'], tied: TIE, start: '1991-08-31', breakFrom: '1991-08-31' },
  { id: 'worldcup-1996', name: '1996 World Cup of Hockey', short: 'World Cup', kind: 'worldcup', slot: 'pre', year: 1996, real: true, format: 'wch1996', groups: [['CAN', 'USA', 'RUS', 'SVK'], ['SWE', 'FIN', 'GER', 'CZE']], groupNames: ['North American pool', 'European pool'], tied: TIE_OT, start: '1996-08-26', breakFrom: '1996-08-26' },
  { id: 'worldcup-2004', name: '2004 World Cup of Hockey', short: 'World Cup', kind: 'worldcup', slot: 'pre', year: 2004, real: true, format: 'wch2004', groups: [['CAN', 'USA', 'RUS', 'SVK'], ['FIN', 'SWE', 'CZE', 'GER']], groupNames: ['North American pool', 'European pool'], tied: TIE_OT, start: '2004-08-30', breakFrom: '2004-08-30' },
  { id: 'olympics-1998', name: '1998 Olympics (Nagano)', short: 'Olympics', kind: 'olympics', slot: 'mid', year: 1998, real: true, format: 'oly1998',
    groups: [['KAZ', 'SVK', 'ITA', 'AUT'], ['BLR', 'GER', 'FRA', 'JPN'], ['CAN', 'SWE', 'USA'], ['RUS', 'CZE', 'FIN']], groupNames: ['Group A', 'Group B', 'Group C', 'Group D'], feeds: { C: 'B', D: 'A' }, tied: TIE, start: '1998-02-07', breakFrom: '1998-02-08' },
  { id: 'olympics-2002', name: '2002 Olympics (Salt Lake City)', short: 'Olympics', kind: 'olympics', slot: 'mid', year: 2002, real: true, format: 'oly1998',
    groups: [['GER', 'LAT', 'AUT', 'SVK'], ['BLR', 'UKR', 'SUI', 'FRA'], ['SWE', 'CZE', 'CAN'], ['FIN', 'USA', 'RUS']], groupNames: ['Group A', 'Group B', 'Group C', 'Group D'], feeds: { C: 'A', D: 'B' }, tied: TIE, start: '2002-02-09', breakFrom: '2002-02-14' },
  { id: 'olympics-2006', name: '2006 Olympics (Turin)', short: 'Olympics', kind: 'olympics', slot: 'mid', year: 2006, real: true, format: 'oly2006',
    groups: [['FIN', 'SUI', 'CAN', 'CZE', 'GER', 'ITA'], ['SVK', 'RUS', 'SWE', 'USA', 'KAZ', 'LAT']], groupNames: ['Group A', 'Group B'], tied: TIE, start: '2006-02-15', breakFrom: '2006-02-13' },
  { id: 'olympics-2010', name: '2010 Olympics (Vancouver)', short: 'Olympics', kind: 'olympics', slot: 'mid', year: 2010, real: true, format: 'oly2010',
    groups: [['USA', 'CAN', 'SUI', 'NOR'], ['RUS', 'CZE', 'SVK', 'LAT'], ['SWE', 'FIN', 'BLR', 'GER']], groupNames: ['Group A', 'Group B', 'Group C'], tied: SO4, start: '2010-02-16', breakFrom: '2010-02-15' },
  { id: 'olympics-2014', name: '2014 Olympics (Sochi)', short: 'Olympics', kind: 'olympics', slot: 'mid', year: 2014, real: true, format: 'oly2010',
    groups: [['RUS', 'USA', 'SVK', 'SLO'], ['CAN', 'FIN', 'AUT', 'NOR'], ['SWE', 'CZE', 'SUI', 'LAT']], groupNames: ['Group A', 'Group B', 'Group C'], tied: SO4, start: '2014-02-13', breakFrom: '2014-02-09' },
  { id: 'fournations-2025', name: '2025 4 Nations Face-Off', short: '4 Nations', kind: 'fournations', slot: 'mid', year: 2025, real: true, format: 'final1',
    groups: [['CAN', 'USA', 'SWE', 'FIN']], groupNames: ['Round robin'], tied: SO3, start: '2025-02-12', breakFrom: '2025-02-10' },
  { id: 'olympics-2026', name: '2026 Olympics (Milan-Cortina)', short: 'Olympics', kind: 'olympics', slot: 'mid', year: 2026, real: true, format: 'oly2010',
    groups: [['CAN', 'SUI', 'CZE', 'FRA'], ['FIN', 'SWE', 'SVK', 'ITA'], ['USA', 'GER', 'LAT', 'DEN']], groupNames: ['Group A', 'Group B', 'Group C'], tied: SO3, start: '2026-02-11', breakFrom: '2026-02-06' },
]

// The seasons: "1987-88" starts in 1987 (a September tournament) and ends in 1988 (February).
export const startYearOf = (season: string) => Number(season.slice(0, 4))
// Winter Olympic years: 1924 to 1936, 1948 to 1992 every four years, then 1994 and every four after.
export const isOlympicYear = (y: number) => (y >= 1924 && y <= 1936 && y % 4 === 0) || (y >= 1948 && y <= 1992 && y % 4 === 0) || (y >= 1994 && (y - 1994) % 4 === 0)
const LAST_HISTORIC = 2026   // seasons ending up to 2026 (2025-26) are history; from 2026-27 the NHL's plan
// The NHL's plan: the Olympics from 2030, a World Cup of Hockey in February 2028 and every four years.
const futureOlympics = (y: number) => y >= 2030 && isOlympicYear(y)
const futureWorldCup = (y: number) => y >= 2028 && y % 4 === 0

// What a season can have in each slot: 'real' (as it happened, on unless turned off), 'olympics' or
// 'worldcup' (added in a historic season, off unless turned on; the NHL's plan in the future, on).
export type Choice = 'off' | 'real' | 'olympics' | 'worldcup'
export interface SlotOptions { choices: Choice[]; default: Choice; real?: IntlEvent }
export function slotOptions(season: string, slot: Slot): SlotOptions {
  const y = slot === 'pre' ? startYearOf(season) : startYearOf(season) + 1
  const real = HISTORIC.find((e) => e.slot === slot && e.year === y)
  if (real) return { choices: ['real', 'off'], default: 'real', real }
  if (slot === 'mid') {
    if (y <= LAST_HISTORIC) return isOlympicYear(y) && y >= 1924 ? { choices: ['off', 'olympics'], default: 'off' } : { choices: ['off'], default: 'off' }
    if (futureOlympics(y)) return { choices: ['olympics', 'off'], default: 'olympics' }
    if (futureWorldCup(y)) return { choices: ['worldcup', 'off'], default: 'worldcup' }
    return { choices: ['off'], default: 'off' }
  }
  // September: an NHL tournament in a historic year without winter Olympics (the season's own
  // February or the year itself).
  if (y <= LAST_HISTORIC && y >= 1920 && !isOlympicYear(y)) return { choices: ['off', 'worldcup'], default: 'off' }
  return { choices: ['off'], default: 'off' }
}
export const choiceLabel = (c: Choice, o: SlotOptions, slot: Slot, y: number) =>
  c === 'off' ? 'None' : c === 'real' ? `${o.real!.name} (as it was)` : c === 'olympics' ? `${y} Olympics with NHL players` : slot === 'pre' ? `${y} NHL tournament (September)` : `${y} World Cup of Hockey (February)`

// The default countries for an added or future tournament: the best eight (or twelve, six, four)
// hockey countries of the time.
export function defaultCountries(year: number, n: number): string[] {
  const order = year <= 1991
    ? ['CAN', 'URS', 'TCH', 'SWE', 'USA', 'FIN', 'FRG', 'SUI', 'NOR', 'POL', 'ITA', 'AUT', 'JPN', 'ROU', 'FRA', 'GBR', 'HUN', 'NED']
    : year === 1992 ? ['CAN', 'EUN', 'TCH', 'SWE', 'USA', 'FIN', 'GER', 'SUI', 'NOR', 'ITA', 'FRA', 'POL']
    : year >= 2023 ? ['CAN', 'USA', 'SWE', 'FIN', 'CZE', 'SUI', 'SVK', 'GER', 'LAT', 'DEN', 'AUT', 'NOR', 'FRA', 'KAZ', 'SLO', 'ITA', 'RUS']
    : ['CAN', 'RUS', 'SWE', 'FIN', 'USA', 'CZE', 'SVK', 'SUI', 'GER', 'LAT', 'BLR', 'NOR', 'DEN', 'AUT', 'KAZ', 'SLO', 'FRA', 'ITA', 'UKR']
  const ok = new Set(nationsIn(year).map((x) => x.code))
  return order.filter((c) => ok.has(c)).slice(0, n)
}
// Snake seeding into groups: 1 to A, 2 to B, 3 to C, 4 to C, 5 to B...
export function seedGroups(countries: string[], sizes: number[]): string[][] {
  const groups = sizes.map(() => [] as string[]), k = sizes.length
  countries.forEach((c, i) => {
    const round = Math.floor(i / k), pos = i % k
    let g = round % 2 ? k - 1 - pos : pos
    for (let n = 0; n < k && groups[g].length >= sizes[g]; n++) g = (g + 1) % k
    if (groups[g].length < sizes[g]) groups[g].push(c)
  })
  return groups
}
const day = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
export const addDays = (iso: string, n: number) => { const t = new Date(iso + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10) }
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 86400000)

// An added or future tournament as it starts out (its countries and format can be changed at its set-up).
export function plannedEvent(season: string, slot: Slot, choice: Choice): IntlEvent | null {
  const o = slotOptions(season, slot)
  if (choice === 'off' || !o.choices.includes(choice)) return null
  if (choice === 'real') return o.real ?? null
  const y = slot === 'pre' ? startYearOf(season) : startYearOf(season) + 1
  if (choice === 'olympics') {
    // The second Wednesday of February.
    const feb1 = new Date(Date.UTC(y, 1, 1)).getUTCDay(), start = day(y, 2, 1 + ((3 - feb1 + 7) % 7) + 7)
    const sizes = formatOf('oly2010').groups
    return { id: `olympics-${y}`, name: `${y} Olympics`, short: 'Olympics', kind: 'olympics', slot, year: y, real: false, format: 'oly2010',
      groups: seedGroups(defaultCountries(y, 12), sizes), groupNames: ['Group A', 'Group B', 'Group C'], tied: SO3, start, breakFrom: addDays(start, -2) }
  }
  const sizes = formatOf('groups2-sf').groups
  // February (the NHL's plan): the second Wednesday. September: the first Saturday before the 3rd.
  const feb1 = new Date(Date.UTC(y, 1, 1)).getUTCDay()
  const start = slot === 'mid' ? day(y, 2, 1 + ((3 - feb1 + 7) % 7) + 7) : day(y, 8, 30)
  const name = slot === 'mid' ? `${y} World Cup of Hockey` : y < 1996 ? `${y} Canada Cup` : `${y} World Cup of Hockey`
  return { id: `worldcup-${y}`, name, short: slot === 'pre' && y < 1996 ? 'Canada Cup' : 'World Cup', kind: slot === 'pre' && y < 1996 ? 'canadacup' : 'worldcup', slot, year: y, real: false, format: 'groups2-sf',
    groups: seedGroups(defaultCountries(y, 8), sizes), groupNames: ['Group A', 'Group B'], tied: y >= 2015 ? SO3 : y >= 2005 ? SO4 : TIE_OT, start, breakFrom: start }
}

// ------------------------------------------------------------------ a tournament in progress
export interface Intl extends IntlEvent {
  status: 'on' | 'skipped' | 'done'
  user: string | null
  rosters: Record<string, WjcPlayer[]>
  schedule: Schedule
  season: Season
  rounds: Record<number, string>   // each game's round: a group's name, "Quarter-final", "Final, game 2" ...
  medals?: string[]                 // gold, silver (and bronze) once it's over
  lines?: Record<string, number[][]>      // the user's own lines for his country (else built from ratings)
  goalieOrder?: Record<string, number[]>
  recapSeen?: boolean                     // the end-of-tournament recap has been shown
}
// Each round's days after the groups (days after the groups' last day).
interface Ko { round: string; after: number }
const MCINTYRE: Ko[] = [{ round: 'Qualifying round', after: 2 }, { round: 'Elimination round', after: 4 }, { round: 'Semi-final', after: 6 }, { round: 'Final', after: 8 }]
export const isMcIntyre = (f: FormatKey) => f === 'groups2-mcintyre' || f === 'groups5-mcintyre'
const KO: Record<FormatKey, Ko[]> = {
  'groups2-mcintyre': MCINTYRE,
  'groups5-mcintyre': MCINTYRE,
  series: [],
  final3: [{ round: 'Final', after: 2 }],
  final1: [{ round: 'Final', after: 3 }],
  'sf-final1': [{ round: 'Semi-final', after: 2 }, { round: 'Final', after: 4 }],
  'sf-final3': [{ round: 'Semi-final', after: 2 }, { round: 'Final', after: 5 }],
  wch1996: [{ round: 'Quarter-final', after: 2 }, { round: 'Semi-final', after: 4 }, { round: 'Final', after: 6 }],
  wch2004: [{ round: 'Quarter-final', after: 2 }, { round: 'Semi-final', after: 5 }, { round: 'Final', after: 9 }],
  'groups2-sf': [{ round: 'Semi-final', after: 2 }, { round: 'Final', after: 4 }],
  'groups5-qf': [{ round: 'Quarter-final', after: 2 }, { round: 'Semi-final', after: 4 }, { round: 'Final', after: 6 }],
  oly1998: [{ round: 'Quarter-final', after: 2 }, { round: 'Semi-final', after: 4 }, { round: 'Bronze medal game', after: 5 }, { round: 'Gold medal game', after: 6 }],
  oly2006: [{ round: 'Quarter-final', after: 3 }, { round: 'Semi-final', after: 5 }, { round: 'Bronze medal game', after: 6 }, { round: 'Gold medal game', after: 7 }],
  oly2010: [{ round: 'Qualification game', after: 2 }, { round: 'Quarter-final', after: 3 }, { round: 'Semi-final', after: 5 }, { round: 'Bronze medal game', after: 6 }, { round: 'Gold medal game', after: 7 }],
}
const BEST_OF_3 = new Set<FormatKey>(['final3', 'sf-final3', 'wch1996'])
// A format's knockout rounds, in order, and how many matchups each has.
export const koRounds = (f: FormatKey): { round: string; matchups: number }[] =>
  KO[f].map(({ round }) => ({ round, matchups: round === 'Qualification game' || round === 'Qualifying round' ? 4 : round === 'Elimination round' ? 2 : round === 'Quarter-final' ? (f === 'wch1996' ? 2 : 4) : round === 'Semi-final' ? 2 : 1 }))

// A round robin's rounds (the circle method): each a list of [home, away] places; a bye for an odd number.
function roundRobin(n: number): [number, number][][] {
  const m = n % 2 ? n + 1 : n, idx = [...Array(m).keys()], out: [number, number][][] = []
  for (let r = 0; r < m - 1; r++) {
    const pairs: [number, number][] = []
    for (let i = 0; i < m / 2; i++) {
      const a = idx[i], b = idx[m - 1 - i]
      if (a < n && b < n) pairs.push(r % 2 ? [b, a] : [a, b])
    }
    out.push(pairs)
    idx.splice(1, 0, idx.pop()!)
  }
  return out
}
// The group stage's days: a group's rounds on alternate days (four-team groups: every other day,
// two groups sharing the days). The Olympics of 1998 and 2002: the preliminary round, then the final round.
function groupDays(e: IntlEvent): string[][] {
  const per = e.format === 'oly2006' || e.format === 'final1' || e.format === 'groups5-qf' || e.format === 'groups5-mcintyre' ? 1 : 2
  if (e.format === 'series') return [[0, 2, 4, 6, 20, 22, 24, 26].map((d) => addDays(e.start, d))]
  if (e.format === 'oly1998') {
    const pre = [0, 2, 4].map((d) => addDays(e.start, d)), fin = [6, 7, 9].map((d) => addDays(e.start, d))
    return [pre, pre, fin, fin]
  }
  return e.groups.map((g) => roundRobin(g.length).map((_, r) => addDays(e.start, r * per)))
}
export function lastGroupDay(e: IntlEvent): string { return groupDays(e).flat().sort().at(-1)! }
// Every day the tournament may have games on (the knockout's before they're drawn).
export function eventDays(e: IntlEvent): string[] {
  const last = lastGroupDay(e)
  const ko = KO[e.format].flatMap((k) => (BEST_OF_3.has(e.format) && k.round === 'Final' ? [0, 2, 4].map((d) => addDays(last, k.after + d)) : [addDays(last, k.after)]))
  return [...new Set([...groupDays(e).flat(), ...ko])].sort()
}
export const setupDay = (e: IntlEvent) => addDays(e.start, -1)
export const lastDay = (e: IntlEvent) => eventDays(e).at(-1)!

export function makeIntl(e: IntlEvent, user: string | null, rosters: Record<string, WjcPlayer[]>, seed: number): Intl {
  const games: ScheduledGame[] = [], rounds: Record<number, string> = {}
  let id = 1
  const days = groupDays(e)
  if (e.format === 'series') {
    const [a, b] = e.groups[0]
    days[0].forEach((d, i) => { games.push({ id, date: d, home: i < 4 ? a : b, away: i < 4 ? b : a, type: 'nonConference', event: `Game ${i + 1}`, site: e.sites?.[i] }); rounds[id++] = e.groupNames[0] })
  } else {
    e.groups.forEach((g, gi) => {
      // oly1998's final round groups: three countries now, the preliminary winner added later.
      if (e.format === 'oly1998' && gi >= 2) return
      roundRobin(g.length).forEach((pairs, r) => { for (const [h, a] of pairs) { games.push({ id, date: days[gi][r], home: g[h], away: g[a], type: 'nonConference', event: e.groupNames[gi] }); rounds[id++] = e.groupNames[gi] } })
    })
  }
  const all = [...new Set(e.groups.flat())]
  const schedule = { file: 'NHL94 Franchise schedule', format: 1, league: e.name, season: String(e.year), seed, teams: Object.fromEntries(all.map((k) => [k, nationName(k, e.year)])), games, notes: [] } as Schedule
  return { ...structuredClone(e), status: 'on', user, rosters, schedule, season: newSeason(schedule, user ? [user] : [], seed), rounds }
}

// ------------------------------------------------------------------ standings
export interface Row { key: string; gp: number; w: number; otw: number; otl: number; l: number; t: number; gf: number; ga: number; pts: number }
// Points: with shootouts, the IIHF's (3 a regulation win, 2 an overtime or shootout win, 1 an overtime
// or shootout loss); with ties, 2 a win and 1 a tie. Ties on points: the games between those tied
// (points, goal difference, goals), then goal difference and goals over the group.
export function table(t: Intl, group: number): Row[] {
  const keys = groupMembers(t, group), name = t.groupNames[group]
  const results = Object.entries(t.rounds).filter(([, r]) => r === name).map(([id]) => t.season.results[Number(id)]).filter((r): r is GameResult => !!r)
  const iihf = t.tied.loserPoint
  const rowsOf = (among: string[], rs: GameResult[]) => {
    const rows = new Map(among.map((k) => [k, { key: k, gp: 0, w: 0, otw: 0, otl: 0, l: 0, t: 0, gf: 0, ga: 0, pts: 0 }]))
    for (const r of rs) for (const [s, o] of [['home', 'away'], ['away', 'home']] as const) {
      const row = rows.get(r[s].key); if (!row || !rows.has(r[o].key)) continue
      const extra = r.overtime || !!r.shootout, gs = r[s].goals, go = r[o].goals
      row.gp++; row.gf += gs; row.ga += go
      if (gs === go) { row.t++; row.pts += 1 }
      else if (gs > go) { if (iihf && extra) { row.otw++; row.pts += 2 } else { row.w++; row.pts += iihf ? 3 : 2 } }
      else if (iihf && extra) { row.otl++; row.pts += 1 } else row.l++
    }
    return rows
  }
  const sorted = [...rowsOf(keys, results).values()].sort((a, b) => b.pts - a.pts)
  const out: Row[] = []
  for (let i = 0; i < sorted.length;) {
    let j = i; while (j < sorted.length && sorted[j].pts === sorted[i].pts) j++
    const tied = sorted.slice(i, j)
    if (tied.length > 1) {
      const h2h = rowsOf(tied.map((x) => x.key), results)
      tied.sort((a, b) => { const x = h2h.get(a.key)!, y = h2h.get(b.key)!; return y.pts - x.pts || (y.gf - y.ga) - (x.gf - x.ga) || y.gf - x.gf || (b.gf - b.ga) - (a.gf - a.ga) || b.gf - a.gf || a.key.localeCompare(b.key) })
    }
    out.push(...tied); i = j
  }
  return out
}
// A group's countries now (oly1998's final round groups with the preliminary winner once known).
export function groupMembers(t: Intl | IntlEvent, group: number): string[] {
  const g = t.groups[group].slice()
  if (t.format === 'oly1998' && group >= 2 && 'season' in t) {
    const from = t.feeds?.[t.groupNames[group].replace('Group ', '')]
    const fi = t.groupNames.findIndex((n) => n === `Group ${from}`)
    if (fi >= 0 && groupDone(t, fi)) g.push(table(t, fi)[0].key)
  }
  return g
}
const idsOf = (t: Intl, round: string) => Object.entries(t.rounds).filter(([, r]) => r === round || r.startsWith(`${round}, game`)).map(([id]) => Number(id)).sort((a, b) => a - b)
const groupDone = (t: Intl, gi: number) => { const ids = idsOf(t, t.groupNames[gi]); return ids.length > 0 && ids.every((id) => t.season.results[id]) }
const roundDone = (t: Intl, round: string) => { const ids = idsOf(t, round); return ids.length > 0 && ids.every((id) => t.season.results[id]) }
const winnerOf = (t: Intl, id: number) => { const r = t.season.results[id]; return r.home.goals > r.away.goals ? r.home.key : r.away.key }
const loserOf = (t: Intl, id: number) => { const r = t.season.results[id]; return r.home.goals > r.away.goals ? r.away.key : r.home.key }
function add(t: Intl, date: string, home: string, away: string, round: string) {
  const id = Math.max(0, ...t.schedule.games.map((g) => g.id)) + 1
  t.schedule.games.push({ id, date, home, away, type: 'playoff', rule: { ot: 'sudden' }, event: round })
  t.rounds[id] = round
}
const koDay = (t: Intl, round: string) => addDays(lastGroupDay(t), KO[t.format].find((k) => k.round === round)!.after)

// A best-of-three (or single game) between `a` (the better seed, at home in games 1 and 3) and `b`:
// adds the next game; the winner once decided (null while it goes on).
function series(t: Intl, round: string, a: string, b: string, games: number): string | null {
  const ids = idsOf(t, round).filter((id) => { const g = t.schedule.games.find((x) => x.id === id)!; return [g.home, g.away].includes(a) && [g.home, g.away].includes(b) })
  const need = Math.ceil(games / 2)
  const wins = (k: string) => ids.filter((id) => t.season.results[id] && winnerOf(t, id) === k).length
  if (wins(a) >= need) return a
  if (wins(b) >= need) return b
  if (ids.some((id) => !t.season.results[id])) return null
  const n = ids.length
  add(t, addDays(koDay(t, round), 2 * n), n === 1 ? b : a, n === 1 ? a : b, games > 1 ? `${round}, game ${n + 1}` : round)
  return null
}

// The group stage's order: the countries by their place in their group, then points, goal
// difference and goals (oly2010's ranking of 1 to 12; anyone's seeding).
export function ranking(t: Intl, groups: number[]): string[] {
  const rows = groups.flatMap((g) => table(t, g).map((r, i) => ({ r, i })))
  return rows.sort((x, y) => x.i - y.i || y.r.pts - x.r.pts || (y.r.gf - y.r.ga) - (x.r.gf - x.r.ga) || y.r.gf - x.r.gf).map((x) => x.r.key)
}

// Adds what comes next once the games before it are played; at the end, the medals. True if
// something changed (call until false).
export function advanceIntl(t: Intl): boolean {
  if (t.status !== 'on') return false
  const f = t.format
  // oly1998: the final round's games once the preliminary round's winners are known.
  if (f === 'oly1998') {
    for (const gi of [2, 3]) {
      const name = t.groupNames[gi]
      const members = groupMembers(t, gi)
      if (members.length === 4 && !idsOf(t, name).length) {
        const days = groupDays(t)[gi]
        roundRobin(4).forEach((pairs, r) => { for (const [h, a] of pairs) { const id = Math.max(0, ...t.schedule.games.map((g) => g.id)) + 1; t.schedule.games.push({ id, date: days[r], home: members[h], away: members[a], type: 'nonConference', event: name }); t.rounds[id] = name } })
        return true
      }
    }
  }
  const groups = t.groups.map((_, i) => i).filter((i) => f !== 'oly1998' || i >= 2)
  if (!groups.every((g) => groupDone(t, g))) return false
  if (f === 'series') {
    if (t.medals) return false
    const r = table(t, 0)
    const level = r[0].pts === r[1].pts && r[0].gf - r[0].ga === r[1].gf - r[1].ga && r[0].gf === r[1].gf
    t.medals = level ? [] : [r[0].key, r[1].key]
    t.status = 'done'
    return true
  }
  const T = (g: number) => table(t, g).map((r) => r.key)
  const finish = (medals: string[]) => { if (t.medals) return false; t.medals = medals; t.status = 'done'; return true }
  const single = (round: string, pairs: [string, string][]) => {
    if (!idsOf(t, round).length) { for (const [h, a] of pairs) add(t, koDay(t, round), h, a, round); return 'added' as const }
    return roundDone(t, round) ? idsOf(t, round).map((id) => winnerOf(t, id)) : null
  }
  const final = (a: string, b: string, games: number): boolean => {
    if (!idsOf(t, 'Final').length) { add(t, koDay(t, 'Final'), a, b, games > 1 ? 'Final, game 1' : 'Final'); return true }
    const w = series(t, 'Final', a, b, games)
    return w ? finish([w, w === a ? b : a]) : false
  }
  const bo = BEST_OF_3.has(f) ? 3 : 1
  // The series function adds game 2 and 3 itself; a changed schedule counts as progress.
  const before = t.schedule.games.length
  const progressed = () => t.schedule.games.length !== before
  if (f === 'final3' || f === 'final1') { const r = T(0); const done = final(r[0], r[1], bo); return done || progressed() }
  if (f === 'sf-final1' || f === 'sf-final3') {
    const r = T(0), sf = single('Semi-final', [[r[0], r[3]], [r[1], r[2]]])
    if (sf === 'added') return true
    if (!sf) return false
    const sfIds = idsOf(t, 'Semi-final'), w = sfIds.map((id) => winnerOf(t, id))
    return final(w[0], w[1], bo) || progressed()
  }
  if (f === 'groups2-sf') {
    const a = T(0), b = T(1), sf = single('Semi-final', [[a[0], b[1]], [b[0], a[1]]])
    if (sf === 'added') return true
    if (!sf) return false
    const order = ranking(t, [0, 1]), w = idsOf(t, 'Semi-final').map((id) => winnerOf(t, id)).sort((x, y) => order.indexOf(x) - order.indexOf(y))
    return final(w[0], w[1], 1) || progressed()
  }
  if (isMcIntyre(f)) {
    const order = ranking(t, [0, 1]).slice(0, 8), byRank = (x: string, y: string) => order.indexOf(x) - order.indexOf(y)
    const q = single('Qualifying round', [[order[0], order[7]], [order[1], order[6]], [order[2], order[5]], [order[3], order[4]]])
    if (q === 'added') return true
    if (!q) return false
    const { late, through } = mcintyrePairs(q, idsOf(t, 'Qualifying round').map((id) => loserOf(t, id)), byRank)
    const el = single('Elimination round', late)
    if (el === 'added') return true
    if (!el) return false
    const sf = single('Semi-final', [[through[0], el[0]], [through[1], el[1]]])
    if (sf === 'added') return true
    if (!sf) return false
    const w = sf.slice().sort(byRank)
    return final(w[0], w[1], 1) || progressed()
  }
  if (f === 'groups5-qf') {
    const a = T(0), b = T(1), qf = single('Quarter-final', [[a[0], b[3]], [b[1], a[2]], [b[0], a[3]], [a[1], b[2]]])
    if (qf === 'added') return true
    if (!qf) return false
    const q = idsOf(t, 'Quarter-final').map((id) => winnerOf(t, id))
    const sf = single('Semi-final', [[q[0], q[1]], [q[2], q[3]]])
    if (sf === 'added') return true
    if (!sf) return false
    const order = ranking(t, [0, 1]), w = idsOf(t, 'Semi-final').map((id) => winnerOf(t, id)).sort((x, y) => order.indexOf(x) - order.indexOf(y))
    return final(w[0], w[1], 1) || progressed()
  }
  if (f === 'wch1996') {
    const na = T(0), eu = T(1), qf = single('Quarter-final', [[na[1], eu[2]], [na[2], eu[1]]])
    if (qf === 'added') return true
    if (!qf) return false
    const [w1, w2] = idsOf(t, 'Quarter-final').map((id) => winnerOf(t, id))
    // The North American winner plays the winner of its third and the Europeans' second; the European winner the other.
    const sf = single('Semi-final', [[na[0], w2], [eu[0], w1]])
    if (sf === 'added') return true
    if (!sf) return false
    const order = ranking(t, [0, 1]), w = idsOf(t, 'Semi-final').map((id) => winnerOf(t, id)).sort((x, y) => order.indexOf(x) - order.indexOf(y))
    return final(w[0], w[1], 3) || progressed()
  }
  if (f === 'wch2004') {
    const a = T(0), b = T(1), qf = single('Quarter-final', [[a[0], a[3]], [a[1], a[2]], [b[0], b[3]], [b[1], b[2]]])
    if (qf === 'added') return true
    if (!qf) return false
    const [qa1, qa2, qb1, qb2] = idsOf(t, 'Quarter-final').map((id) => winnerOf(t, id))
    const sf = single('Semi-final', [[qa1, qb2], [qb1, qa2]])
    if (sf === 'added') return true
    if (!sf) return false
    const order = ranking(t, [0, 1]), w = idsOf(t, 'Semi-final').map((id) => winnerOf(t, id)).sort((x, y) => order.indexOf(x) - order.indexOf(y))
    return final(w[0], w[1], 1) || progressed()
  }
  // The Olympics: quarter-finals, semi-finals (1/8 v 4/5 and 2/7 v 3/6 sides of the bracket), bronze, gold.
  let qfPairs: [string, string][]
  if (f === 'oly2010') {
    const order = ranking(t, [0, 1, 2])
    const q = single('Qualification game', [[order[4], order[11]], [order[5], order[10]], [order[6], order[9]], [order[7], order[8]]])
    if (q === 'added') return true
    if (!q) return false
    const [w512, w611, w710, w89] = idsOf(t, 'Qualification game').map((id) => winnerOf(t, id))
    qfPairs = [[order[0], w89], [order[3], w512], [order[1], w710], [order[2], w611]]
  } else if (f === 'oly2006') {
    const a = T(0), b = T(1)
    qfPairs = [[a[0], b[3]], [a[2], b[1]], [a[1], b[2]], [a[3], b[0]]]
  } else {
    const c = T(2), d = T(3)
    qfPairs = [[c[0], d[3]], [c[2], d[1]], [c[1], d[2]], [c[3], d[0]]]
  }
  const qf = single('Quarter-final', qfPairs)
  if (qf === 'added') return true
  if (!qf) return false
  const qw = idsOf(t, 'Quarter-final').map((id) => winnerOf(t, id))
  const sf = single('Semi-final', [[qw[0], qw[1]], [qw[2], qw[3]]])
  if (sf === 'added') return true
  if (!sf) return false
  const sfIds = idsOf(t, 'Semi-final')
  const medalGames = single('Gold medal game', [[winnerOf(t, sfIds[0]), winnerOf(t, sfIds[1])]])
  const bronze = single('Bronze medal game', [[loserOf(t, sfIds[0]), loserOf(t, sfIds[1])]])
  if (medalGames === 'added' || bronze === 'added') return true
  if (!medalGames || !bronze) return false
  const g = idsOf(t, 'Gold medal game')[0], b = idsOf(t, 'Bronze medal game')[0]
  return finish([winnerOf(t, g), loserOf(t, g), winnerOf(t, b)])
}

// A country is out (its players back with their clubs after its last game): lost a knockout game it
// can't come back from, or wasn't in the next round once it was drawn.
export function lastDayOf(t: Intl, code: string): string | null {
  const mine = t.schedule.games.filter((g) => g.home === code || g.away === code)
  if (!mine.length) return null
  if (t.status === 'done') return mine.map((g) => g.date).sort().at(-1)!
  // All its games played and no game left for it, however the rest goes.
  return isOutOf(t, code) ? mine.map((g) => g.date).sort().at(-1)! : lastDay(t)
}

// A country is out: the tournament is over, or it has played all its games and gets no other even
// if it wins every game from here (a bye to a later round isn't out; Sean 2026-12-15). While other
// countries' group games are still to play, it isn't out yet.
const outCache = new Map<string, boolean>()
export function isOutOf(t: Intl, code: string): boolean {
  if (t.status === 'done') return true
  const mine = (x: Intl) => x.schedule.games.filter((g) => g.home === code || g.away === code)
  if (mine(t).some((g) => !t.season.results[g.id])) return false
  if (t.schedule.games.some((g) => g.type !== 'playoff' && !t.season.results[g.id])) return false
  const k = `${t.id}|${t.format}|${t.groups.flat().join()}|${code}|${t.schedule.games.length}|${Object.keys(t.season.results).length}`
  const known = outCache.get(k)
  if (known !== undefined) return known
  const c = structuredClone(t), played = mine(c).length
  let out = true
  for (let guard = 0; guard < 60; guard++) {
    while (advanceIntl(c)) { /* the next round */ }
    if (mine(c).length > played) { out = false; break }
    const open = c.schedule.games.filter((g) => !c.season.results[g.id])
    if (c.status !== 'on' || !open.length) break
    for (const g of open) {
      const homeWins = g.away !== code
      c.season.results[g.id] = { id: g.id, home: { key: g.home, goals: homeWins ? 1 : 0 }, away: { key: g.away, goals: homeWins ? 0 : 1 }, overtime: false, shootout: false } as unknown as GameResult
    }
  }
  outCache.set(k, out)
  return out
}

// The tied-games rule a game is played with: the group's, or sudden-death overtime in the knockout.
export const gameTied = (t: Intl, g: ScheduledGame): TiedGames => (g.type === 'playoff' ? { style: 'untilGoal', threeOnThree: false, loserPoint: false } : t.tied)
export const describeTied = (x: TiedGames) => x.style === 'noOT' ? 'a tie after regulation' : x.style === 'tie' ? 'one overtime, then a tie' : x.style === 'shootout' ? `overtime${x.threeOnThree ? ' 3 on 3' : x.fourOnFour ? ' 4 on 4' : ''}, then a shootout` : 'overtime until a goal'

// ------------------------------------------------------------------ the NHL's break
// Makes room for a February tournament in the NHL's schedule: the games on the break's days (none
// played yet) and every game after them move on by the break's length. Seasons that already stop
// for it (the real schedules of 1998 to 2026, mostly) aren't changed. Returns the number of games moved.
export function clearBreak(schedule: Schedule, played: (id: number) => boolean, from: string, to: string): number {
  const inside = schedule.games.filter((g) => g.date >= from && g.date <= to)
  if (!inside.length || inside.some((g) => played(g.id))) return 0
  const n = daysBetween(from, to) + 1
  let moved = 0
  for (const g of schedule.games) if (g.date >= from && !played(g.id)) { g.date = addDays(g.date, n); moved++ }
  return moved
}
