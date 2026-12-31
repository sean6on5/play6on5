// Play Now's featured match-ups (Sean 2026-12-21): the Play Now tab opens on a game ready to go, always
// one worth playing, picked at random from five kinds:
//   - a Stanley Cup Final from 1968 on (its two teams, that season)
//   - two 2026-27 NHL division rivals
//   - one of college hockey's great rivalries (2026-27)
//   - the final of a historic tournament, with its real rosters
//   - two of the big six (CAN, USA, RUS, SWE, FIN, CZE) with 2026-27 rosters
// Play Now also offers Men's Int'l: any tournament's countries (historic ones with their real
// rosters, filled out with the best available; 2026-27 with the best available), and World Juniors:
// 2026-27's countries with the best everyone eligible could be (NHL and college players too), for now.
import type { GameConfig } from '../../../NOSE4Web Source/src/core/games'
import type { RomProject } from '../../../NOSE4Web Source/src/core/rom'
import type { League, LeagueTeam } from '../league-data'
import type { TeamLeagueEntry } from '../franchise/structure'
import type { TeamEdit } from '../franchise/team-edits'
import { ROSTER_MOST, GOALIES_MOST, SKATER_GROUP_MOST } from '../franchise/team-edits'
import { rolesOf } from '../franchise/expansion'
import { ALL_COUNTRIES, WJC_COUNTRIES, countryOf, countryTeam, defaultRoster, isEligible, overallOfPlayer, type WjcPlayer } from '../franchise/wjc'
import { HISTORIC, nationName, isEligibleFor, defaultCountries, nationsIn, type IntlEvent } from '../franchise/intl'
import { realRoster, matchNames } from '../franchise/intl-rosters'
import { seasonOfEvent } from './tournament-mode'
import { intlPoolFor } from './intl-pool'
import { realWjc, wjcEligible, wjcPresetPool, wjcRoster } from './wjc-pool'
import { countryEdit } from './country-looks'
import type { NeutralLogo } from '../neutral-ice-logos'

// ------------------------------------------------------------------ International
// A tournament as Play Now's "season": intl:<event id>, or intl:now (2026-27 rosters).
export interface PnIntl { id: string; label: string; season: string; year: number; event?: IntlEvent; countries: string[]; wjc?: boolean }
const NOW_YEAR = 2027
const BIG6 = ['CAN', 'USA', 'RUS', 'SWE', 'FIN', 'CZE']
export const PN_INTL: PnIntl[] = [
  { id: 'intl:now', label: '2026-27', season: '2026-27', year: NOW_YEAR, countries: [...new Set([...defaultCountries(NOW_YEAR, 16), ...BIG6, ...nationsIn(NOW_YEAR).map((n) => n.code)])] },
  ...HISTORIC.slice().sort((a, b) => b.start.localeCompare(a.start)).map((e): PnIntl => ({ id: `intl:${e.id}`, label: e.name, season: seasonOfEvent(e), year: e.year, event: e, countries: [...new Set(e.groups.flat())] })),
]
// The World Juniors (2026-27): its ten countries.
export const PN_WJC: PnIntl[] = [{ id: 'wjc:2027', label: '2026-27', season: '2026-27', year: NOW_YEAR, countries: WJC_COUNTRIES.map((c) => c.code), wjc: true }]
export const PN_MENS = "Men's Int'l", PN_JUNIORS = 'World Juniors'
export const isIntlId = (id: string) => id.startsWith('intl:') || id.startsWith('wjc:')
export const pnIntlOf = (id: string) => [...PN_INTL, ...PN_WJC].find((x) => x.id === id)
// How a side's season reads in a title: 1987 Canada Cup's "1987", 2026-27's "2026-27".
export const pnIntlShort = (id: string) => { const x = pnIntlOf(id); return x?.event ? String(x.event.year) : x?.wjc ? `${x.season} World Juniors` : (x?.season ?? '') }

// Centre ice in a Play Now game between countries (Sean 2026-12-31): the Olympic rings when both are
// Olympic teams, the IIHF's for the World Juniors, else the 6on5 logo (Canada Cup, World Cup, Summit
// Series, 4 Nations, 2026-27's teams, or teams from two kinds of event). None for clubs: the home rink's own.
export function pnNeutralLogo(away: string, home: string): NeutralLogo | undefined {
  if (!isIntlId(away) || !isIntlId(home)) return undefined
  const [a, h] = [pnIntlOf(away), pnIntlOf(home)]
  if (a?.wjc && h?.wjc) return 'iihf'
  return a?.event?.kind === 'olympics' && h?.event?.kind === 'olympics' ? 'olympics' : 'generic'
}

// Everyone in a season (the NHL's players with their clubs, then its international pool), cached.
const everyoneCache = new Map<string, Promise<WjcPlayer[]>>()
function everyone(season: string, load: (id: string) => Promise<League>): Promise<WjcPlayer[]> {
  let got = everyoneCache.get(season)
  if (!got) {
    got = (async () => {
      const lg = await load(`nhl-${season}`)
      const list: WjcPlayer[] = []
      for (const t of lg.teams) {
        const roles = rolesOf(t as never), club = (t as { league?: TeamLeagueEntry }).league?.key ?? t.names[1]
        t.players.forEach((p, i) => list.push({ ...(p as unknown as WjcPlayer), role: roles[i], club }))
      }
      const ids = new Set(list.map((p) => p.bio?.fhmId).filter((x) => x !== undefined)), names = new Set(list.map((p) => p.name))
      return [...list, ...(await intlPoolFor(season)).filter((p) => !ids.has(p.bio?.fhmId as number) && !names.has(p.name))]
    })()
    everyoneCache.set(season, got)
  }
  return got
}

// A country's roster: the real one where the tournament has it (the best by overall kept to the
// roster's limits, then the best available for any place it's short of), else the best available.
// The World Juniors pool (FHM's juniors and Europeans), then the NHL's and college's own players.
const juniorsCache = new Map<string, Promise<WjcPlayer[]>>()
function juniors(season: string, load: (id: string) => Promise<League>): Promise<WjcPlayer[]> {
  let got = juniorsCache.get(season)
  if (!got) {
    got = (async () => {
      const list: WjcPlayer[] = []
      for (const id of [`nhl-${season}`, `ncaa-${season}`]) {
        let lg: League
        try { lg = await load(id) } catch { continue }
        for (const t of lg.teams) {
          const roles = rolesOf(t as never), club = (t as { league?: TeamLeagueEntry }).league?.key ?? t.names[1]
          t.players.forEach((p, i) => list.push({ ...(p as unknown as WjcPlayer), role: roles[i], club }))
        }
      }
      const ids = new Set(list.map((p) => p.bio?.fhmId).filter((x) => x !== undefined)), names = new Set(list.map((p) => p.name))
      return [...list, ...(await wjcPresetPool(season)).filter((p) => !ids.has(p.bio?.fhmId as number) && !names.has(p.name))]
    })()
    juniorsCache.set(season, got)
  }
  return got
}

async function countryRoster(x: PnIntl, code: string, load: (id: string) => Promise<League>, game: GameConfig): Promise<WjcPlayer[]> {
  // World Juniors: the real roster; for a country without one, the best of everyone
  // eligible (born in the right years), wherever they play.
  if (x.wjc) {
    const real = await realWjc(x.season)
    return wjcRoster(wjcEligible(await juniors(x.season, load), code, real, (p) => isEligible(p, countryOf(code), x.year)), code, real, game)
  }
  const all = await everyone(x.season, load)
  const nhlOnly = !!x.event?.nhlOnly?.includes(code)
  const eligible = all.filter((p) => (!nhlOnly || p.club) && isEligibleFor(p, code))
  const r = x.event ? realRoster(x.event.id, code) : null
  if (!r) return defaultRoster(eligible, game)
  const found = matchNames([...r.G, ...r.D, ...r.F], nhlOnly ? all.filter((p) => p.club) : all, (p) => isEligibleFor(p, code)).filter((p): p is WjcPlayer => !!p)
  const ovr = (p: WjcPlayer) => overallOfPlayer(p, game)
  const most = { G: GOALIES_MOST, F: SKATER_GROUP_MOST, D: SKATER_GROUP_MOST }, least = { F: 12, D: 7, G: 3 }
  let out: WjcPlayer[] = []
  for (const role of ['G', 'D', 'F'] as const) out.push(...found.filter((p) => p.role === role).sort((a, b) => ovr(b) - ovr(a)).slice(0, most[role]))
  while (out.length > ROSTER_MOST) {
    const role = (['F', 'D', 'G'] as const).filter((k) => out.filter((p) => p.role === k).length > least[k]).sort((a, b) => out.filter((p) => p.role === b).length - out.filter((p) => p.role === a).length)[0]
    if (!role) break
    const worst = out.filter((p) => p.role === role).sort((a, b) => ovr(a) - ovr(b))[0]
    out = out.filter((p) => p !== worst)
  }
  const pool = [...eligible, ...found].filter((p) => !out.includes(p)).sort((a, b) => ovr(b) - ovr(a))
  for (const role of ['G', 'D', 'F'] as const) {
    let n = out.filter((p) => p.role === role).length
    for (const p of pool) { if (n >= least[role] || out.length >= ROSTER_MOST) break; if (p.role === role) { out.push(p); n++ } }
  }
  return out
}

// A country as a Play Now side: its team (from the season's first NHL team's game bytes), its look
// in the ROM slot given, and the season's league (for the two-team league's base).
export async function pnIntlTeam(id: string, i: number, slot: number, deps: { load: (id: string) => Promise<League>; rom: Uint8Array; project: RomProject; game: GameConfig }) {
  const x = pnIntlOf(id)!, code = x.countries[i]
  const base = await deps.load(`nhl-${x.season}`)
  const roster = await countryRoster(x, code, deps.load, deps.game)
  const made = countryTeam(code, roster, base.teams[0], deps.game) as LeagueTeam & { league: TeamLeagueEntry }
  const name = nationName(code, x.year)
  const team = { ...made, names: [name, code, '', x.label], placeName: name.toUpperCase(), league: { ...made.league, look: slot, conference: x.label, division: x.label } } as LeagueTeam
  const edit: TeamEdit = await countryEdit(deps.rom, deps.project, slot, code, base.teams[0].palette, x.event ? (x.event.slot === 'mid' ? x.year - 1 : x.year) : NOW_YEAR - 1)
  return { team, edit, base }
}
// The ROM slot a country's look goes in (as tournaments place them).
export const countrySlot = (code: string, slots: number) => ALL_COUNTRIES.findIndex((c) => c.code === code) % slots

// ------------------------------------------------------------------ the featured match-ups
// Stanley Cup finalists, by the final's year (the season ending then): winner, then loser, by nickname.
const FINALS: [number, string, string][] = [
  [1968, 'Canadiens', 'Blues'], [1969, 'Canadiens', 'Blues'], [1970, 'Bruins', 'Blues'], [1971, 'Canadiens', 'Black Hawks'], [1972, 'Bruins', 'Rangers'],
  [1973, 'Canadiens', 'Black Hawks'], [1974, 'Flyers', 'Bruins'], [1975, 'Flyers', 'Sabres'], [1976, 'Canadiens', 'Flyers'], [1977, 'Canadiens', 'Bruins'],
  [1978, 'Canadiens', 'Bruins'], [1979, 'Canadiens', 'Rangers'], [1980, 'Islanders', 'Flyers'], [1981, 'Islanders', 'North Stars'], [1982, 'Islanders', 'Canucks'],
  [1983, 'Islanders', 'Oilers'], [1984, 'Oilers', 'Islanders'], [1985, 'Oilers', 'Flyers'], [1986, 'Canadiens', 'Flames'], [1987, 'Oilers', 'Flyers'],
  [1988, 'Oilers', 'Bruins'], [1989, 'Flames', 'Canadiens'], [1990, 'Oilers', 'Bruins'], [1991, 'Penguins', 'North Stars'], [1992, 'Penguins', 'Blackhawks'],
  [1993, 'Canadiens', 'Kings'], [1994, 'Rangers', 'Canucks'], [1995, 'Devils', 'Red Wings'], [1996, 'Avalanche', 'Panthers'], [1997, 'Red Wings', 'Flyers'],
  [1998, 'Red Wings', 'Capitals'], [1999, 'Stars', 'Sabres'], [2000, 'Devils', 'Stars'], [2001, 'Avalanche', 'Devils'], [2002, 'Red Wings', 'Hurricanes'],
  [2003, 'Devils', 'Ducks'], [2004, 'Lightning', 'Flames'], [2006, 'Hurricanes', 'Oilers'], [2007, 'Ducks', 'Senators'], [2008, 'Red Wings', 'Penguins'],
  [2009, 'Penguins', 'Red Wings'], [2010, 'Blackhawks', 'Flyers'], [2011, 'Bruins', 'Canucks'], [2012, 'Kings', 'Devils'], [2013, 'Blackhawks', 'Bruins'],
  [2014, 'Kings', 'Rangers'], [2015, 'Blackhawks', 'Lightning'], [2016, 'Penguins', 'Sharks'], [2017, 'Penguins', 'Predators'], [2018, 'Capitals', 'Golden Knights'],
  [2019, 'Blues', 'Bruins'], [2020, 'Lightning', 'Stars'], [2021, 'Lightning', 'Canadiens'], [2022, 'Avalanche', 'Lightning'], [2023, 'Golden Knights', 'Panthers'],
  [2024, 'Panthers', 'Oilers'], [2025, 'Panthers', 'Oilers'], [2026, 'Hurricanes', 'Golden Knights'],
]
const NCAA_RIVALS: [string, string][] = [
  ['Minnesota', 'North Dakota'], ['Michigan', 'Michigan State'], ['Boston University', 'Boston College'], ['Maine', 'New Hampshire'],
  ['Cornell', 'Harvard'], ['Alaska', 'Alaska Anchorage'], ['Denver', 'Colorado College'],
]
// Historic finals (Sean's list; the 2016 World Cup isn't one of the app's tournaments yet).
const INTL_FINALS: [string, string, string][] = [
  ['summit-1972', 'CAN', 'URS'], ['canadacup-1976', 'CAN', 'TCH'], ['canadacup-1981', 'CAN', 'URS'], ['canadacup-1984', 'CAN', 'SWE'],
  ['canadacup-1987', 'CAN', 'URS'], ['canadacup-1991', 'CAN', 'USA'], ['worldcup-1996', 'CAN', 'USA'], ['olympics-1998', 'CZE', 'RUS'],
  ['olympics-2002', 'CAN', 'USA'], ['worldcup-2004', 'CAN', 'FIN'], ['olympics-2006', 'FIN', 'SWE'], ['olympics-2010', 'CAN', 'USA'],
  ['olympics-2014', 'CAN', 'SWE'], ['fournations-2025', 'CAN', 'USA'], ['olympics-2026', 'CAN', 'USA'],
]

export interface PnSide { id: string; name: string }
// label: what a historic match-up is (Sean 2026-12-21: none for 2026-27 ones).
export interface Featured { league: string; label: string; away: PnSide; home: PnSide }

const pick = <T>(xs: T[]): T => xs[Math.floor(Math.random() * xs.length)]
const two = <T>(xs: T[]): [T, T] => { const a = pick(xs); const b = pick(xs.filter((x) => x !== a)); return [a, b] }
const shuffled = <T>(pair: [T, T]): [T, T] => (Math.random() < 0.5 ? pair : [pair[1], pair[0]])
const norm = (s: string) => s.toLowerCase().replace(/[^a-z]/g, '')
const teamName = (t: LeagueTeam) => `${t.names[0]} ${t.names[2]}`.trim()
const seasonEnding = (y: number) => `${y - 1}-${String(y).slice(2)}`

// One featured match-up (away, home), its teams named as Play Now's team lists name them.
export async function featuredMatchup(load: (id: string) => Promise<League>, has: (id: string) => boolean): Promise<Featured> {
  const kinds = ['finals', 'rivals', 'ncaa', 'intl', 'big6'] as const
  for (let tries = 0; tries < 6; tries++) {
    try {
      const kind = pick([...kinds])
      if (kind === 'finals') {
        // One real final: its two teams, from that season.
        const [y, w, l] = pick(FINALS.filter(([y]) => has(`nhl-${seasonEnding(y)}`)))
        const id = `nhl-${seasonEnding(y)}`, lg = await load(id)
        const side = (nick: string): PnSide => {
          const t = lg.teams.find((t) => norm(t.names[2]) === norm(nick) || norm(t.names[2]).endsWith(norm(nick)))
          if (!t) throw new Error(`No ${nick} in ${id}`)
          return { id, name: teamName(t) }
        }
        const [away, home] = shuffled([side(w), side(l)])
        return { league: 'NHL', label: `${y} Stanley Cup Final`, away, home }
      }
      if (kind === 'rivals') {
        const id = 'nhl-2026-27', lg = await load(id)
        const divs = new Map<string, LeagueTeam[]>()
        for (const t of lg.teams) { const d = (t as { league?: TeamLeagueEntry }).league?.division; if (d) divs.set(d, [...(divs.get(d) ?? []), t]) }
        const [div, teams] = pick([...divs.entries()].filter(([, ts]) => ts.length > 1))
        const [a, b] = two(teams)
        return { league: 'NHL', label: '', away: { id, name: teamName(a) }, home: { id, name: teamName(b) } }
      }
      if (kind === 'ncaa') {
        const id = 'ncaa-2026-27', lg = await load(id)
        const [a, b] = shuffled(pick(NCAA_RIVALS))
        const t = (n: string) => { const x = lg.teams.find((t) => t.names[0] === n); if (!x) throw new Error(`No ${n}`); return teamName(x) }
        return { league: 'NCAA', label: '', away: { id, name: t(a) }, home: { id, name: t(b) } }
      }
      if (kind === 'intl') {
        const [ev, a, b] = pick(INTL_FINALS.filter(([e]) => pnIntlOf(`intl:${e}`)))
        const x = pnIntlOf(`intl:${ev}`)!
        const [away, home] = shuffled([a, b])
        return { league: PN_MENS, label: x.event?.kind === 'summit' ? x.label : `${x.label} final`, away: { id: x.id, name: nationName(away, x.year) }, home: { id: x.id, name: nationName(home, x.year) } }
      }
      const x = pnIntlOf('intl:now')!
      const [a, b] = two(BIG6)
      return { league: PN_MENS, label: '', away: { id: x.id, name: nationName(a, x.year) }, home: { id: x.id, name: nationName(b, x.year) } }
    } catch (e) { console.warn('featured match-up', e) }
  }
  throw new Error('No featured match-up could be made.')
}
