// Tournaments mode (Sean 2026-12-21, v1.1): a tournament on its own, from the start page, with no
// franchise around it. The 2026-27 World Juniors and a World Cup of Hockey with 2026-27 rosters, or any
// historic tournament the NHL Franchise has (intl.ts HISTORIC). It's played as a save of the season's
// prepared league with no club games: the hub shows only the tournament (its set-up first, where the
// user picks a country and its roster: the original one, the best available, or a custom one).
import { HISTORIC, addDays, defaultCountries, formatOf, seedGroups, type IntlEvent } from '../franchise/intl'
import { hasRealRosters } from '../franchise/intl-rosters'
import type { TournamentSave } from './franchise'

export interface TournamentChoice { id: string; label: string; group: 'now' | 'past'; preset: string; kind: 'intl' | 'wjc'; event?: IntlEvent; real?: boolean }

// The season a tournament is played in: September's starts it, February's ends it.
export const seasonOfEvent = (e: IntlEvent) => { const y = e.slot === 'pre' ? e.year : e.year - 1; return `${y}-${String(y + 1).slice(2)}` }

// A World Cup of Hockey with 2026-27 rosters: in February 2027, the NHL's best eight (as the NHL's
// planned 2028 one: two groups of four, semi-finals and a final). Its countries and format can be changed.
function worldCupNow(): IntlEvent {
  const y = 2027, feb1 = new Date(Date.UTC(y, 1, 1)).getUTCDay()
  const start = `${y}-02-${String(1 + ((3 - feb1 + 7) % 7) + 7).padStart(2, '0')}`
  return {
    id: `worldcup-${y}`, name: 'World Cup of Hockey (2026-27)', short: 'World Cup', kind: 'worldcup', slot: 'mid', year: y, real: false, format: 'groups2-sf',
    groups: seedGroups(defaultCountries(y, 8), formatOf('groups2-sf').groups), groupNames: ['Group A', 'Group B'],
    tied: { style: 'shootout', threeOnThree: true, loserPoint: true }, start, breakFrom: addDays(start, -2),
  }
}

export const TOURNAMENTS: TournamentChoice[] = [
  { id: 'wjc-2027', label: 'World Junior Championship (2026-27)', group: 'now', preset: 'nhl-2026-27', kind: 'wjc' },
  { id: 'worldcup-2027', label: 'World Cup of Hockey (2026-27)', group: 'now', preset: 'nhl-2026-27', kind: 'intl', event: worldCupNow() },
  ...HISTORIC.slice().sort((a, b) => a.start.localeCompare(b.start)).map((e): TournamentChoice => ({ id: e.id, label: e.name, group: 'past', preset: `nhl-${seasonOfEvent(e)}`, kind: 'intl', event: e, real: hasRealRosters(e.id) })),
]
export const tournamentOf = (id: string) => TOURNAMENTS.find((t) => t.id === id)

export function tournamentSave(c: TournamentChoice): TournamentSave {
  return { id: c.id, name: c.label, preset: c.preset, kind: c.kind, ...(c.event ? { event: structuredClone(c.event) } : {}) }
}
