// The real league between seasons (Sean 2026-12-15): a save begun from a prepared NHL season follows
// the real NHL from one season to the next. When the next season is set up (after the off-season),
// that season's prepared files are compared with the league as it stands, and the set-up takes in
// what changed:
//   - new teams join, with an expansion draft before the season (Settings > Teams);
//   - teams that moved or were renamed take their new names and look; their players, contracts,
//     records and history stay (the save keeps its own key for them: only what's shown changes);
//   - the conferences and divisions, and where each team plays;
//   - the schedule's length and dates;
//   - the season's playoffs, tied games and simmed scoring.
// A team that left the real league stays in yours (the change list says so). Settings can turn it
// off (the switch is kept with the save); turning it off undoes this season's changes, until the
// season begins.
//
// Teams are matched by their key in the real league, then by Franchise Hockey Manager's franchise
// id, then by the few moves neither finds (MOVES).
import type { League, LeagueTeam } from '../league-data'
import type { LeagueStructure, TeamLeagueEntry } from '../franchise/structure'
import type { TeamEdit } from '../franchise/team-edits'
import type { TiedGames } from '../franchise/season'
import type { LeagueSettings } from '../league'
import { newTeamFrom, DEFAULT_PROTECT, DEFAULT_TARGET, ROSTER_LEAST, type NewTeam, type ExpansionDraft } from '../franchise/expansion'
import { realNhlPlayoffs, realNhlTies } from '../franchise/nhl-playoff-history'
import { playoffLabel } from '../franchise/playoffs'
import { scoringFor } from '../franchise/scoring'
import { NHL_SEASONS } from './preset-seasons'
import type { Franchise } from './franchise'

export type RealTeam = LeagueTeam & { league?: TeamLeagueEntry; fhm?: { teamId?: number; colours?: string[] } }

export interface RealLeague {
  preset: string                    // the prepared season the save began from (nhl-1993-94)
  follow: boolean                   // the switch: follow the real league's changes
  keys?: Record<string, string>     // a team's key in the real league now, where it isn't the save's
  ids?: Record<string, number>      // its franchise id now, where it isn't its league file's
  names?: Record<string, string[]>  // its real names now, where they aren't its league file's
  added?: string[]                  // the teams these changes added (they follow the real league too)
  gone?: string[]                   // teams no longer in the real league (already said)
  season?: string                   // the season whose changes were last worked out
  changes?: string[]                // what changed, as the set-up shows it
  before?: RealBefore               // the save as it was before them, to undo (until the season begins)
}
export interface RealBefore {
  structure?: LeagueStructure
  alignment?: Record<string, { conference: string; division: string }>
  newTeams?: NewTeam[]
  teamEdits?: Record<string, TeamEdit>
  expansion?: ExpansionDraft
  leagueSettings?: LeagueSettings
  tiedGames?: TiedGames
  useScheduleFile?: boolean
  real: Omit<RealLeague, 'before' | 'changes'>
}

// The next season's prepared files.
export interface NextSeason { id: string; league: League; structure: LeagueStructure }
// A team's look for the season (its names aside): the season's default look for it, else one made
// from its colours and logo. `slot` is its place in the ROM.
export type LookMaker = (team: RealTeam, slot: number, edit: TeamEdit) => Promise<TeamEdit>

// Moves the key and franchise id don't find: Arizona's franchise became Utah's under a new id.
const MOVES: { season: string; from: string; to: string }[] = [
  { season: '2024-25', from: 'ARZ', to: 'UTA' },
]

// The prepared season after this one, if there is one.
export const realSeasonId = (season: string) => { const id = `nhl-${season}`; return NHL_SEASONS.includes(id) ? id : null }
export const isRealPreset = (id: string | null | undefined) => !!id && /^nhl-\d{4}-\d{2}$/.test(id) && NHL_SEASONS.includes(id)

const full = (names: string[]) => `${names[0]} ${names[2]}`.trim()
const sameNames = (a: string[], b: string[]) => [0, 1, 2].every((i) => (a[i] ?? '') === (b[i] ?? ''))
const clone = <T>(x: T): T => (x === undefined ? x : structuredClone(x))

function tiesText(t: TiedGames): string {
  if (t.style === 'untilGoal') return 'overtime until somebody scores'
  if (t.style === 'noOT') return 'no overtime: a tie'
  if (t.style === 'shootoutOnly') return 'a shootout, no overtime'
  if (t.style === 'shootout') return `${t.threeOnThree ? '3-on-3' : t.fourOnFour ? '4-on-4' : ''} overtime, then a shootout, a point for losing after regulation`.trim()
  return `${t.fourOnFour ? '4-on-4 ' : ''}overtime, then a tie${t.loserPoint ? ', a point for an overtime loss' : ''}`
}

// The changes worked out and made. Returns what changed (also kept in save.real.changes).
export async function applyRealLeague(f: Franchise, next: NextSeason, lookFor: LookMaker): Promise<string[]> {
  const real = f.save.real!
  const season = f.structure.season
  const changes: string[] = []
  // The save as it is, to undo.
  const before: RealBefore = {
    structure: clone(f.save.structure), alignment: clone(f.save.alignment), newTeams: clone(f.save.newTeams), teamEdits: clone(f.save.teamEdits),
    expansion: clone(f.save.expansion), leagueSettings: clone(f.save.leagueSettings), tiedGames: clone(f.save.tiedGames), useScheduleFile: f.save.useScheduleFile,
    real: clone({ preset: real.preset, follow: real.follow, keys: real.keys, ids: real.ids, names: real.names, added: real.added, gone: real.gone, season: real.season }),
  }
  const keys = { ...(real.keys ?? {}) }, ids = { ...(real.ids ?? {}) }, names = { ...(real.names ?? {}) }
  const added = [...(real.added ?? [])], gone = new Set(real.gone ?? [])

  // The league's teams that follow the real league: the league file's, and the teams these changes added.
  const base = (key: string) => f.baseLeague.teams[f.byKey.get(key)!.index] as RealTeam
  const ours = f.refs.filter((r) => !f.isNewTeam(r.key) || added.includes(r.key)).map((r) => r.key)
  const keyOf = (k: string) => keys[k] ?? k
  const idOf = (k: string) => ids[k] ?? base(k).fhm?.teamId
  const namesOf = (k: string) => names[k] ?? base(k).names

  // Next season's teams, matched to ours: by key, then franchise id, then the moves.
  const theirs = (next.league.teams as RealTeam[]).filter((t) => t.league)
  const match = new Map<string, RealTeam>(), taken = new Set<RealTeam>()
  const pass = (find: (k: string) => RealTeam | undefined) => {
    for (const k of ours) {
      if (match.has(k)) continue
      const t = find(k)
      if (t && !taken.has(t)) { match.set(k, t); taken.add(t) }
    }
  }
  pass((k) => theirs.find((t) => t.league!.key === keyOf(k)))
  pass((k) => { const id = idOf(k); return id === undefined ? undefined : theirs.find((t) => t.fhm?.teamId === id) })
  pass((k) => { const m = MOVES.find((x) => x.season === season && x.from === keyOf(k)); return m ? theirs.find((t) => t.league!.key === m.to) : undefined })

  // The conferences and divisions, and where each team plays.
  const conferences = next.structure.conferences.map((c) => ({ name: c.name, divisions: c.divisions.slice() }))
  const confOf = new Map(conferences.flatMap((c) => c.divisions.map((d) => [d, c.name] as const)))
  const alignment: Record<string, { conference: string; division: string }> = {}
  for (const [k, t] of match) alignment[k] = { conference: t.league!.conference, division: t.league!.division }
  // Teams the real league doesn't have (gone, or added by you): their division if it's still there,
  // else the smallest in their conference (or the league).
  const size = (d: string) => Object.values(alignment).filter((a) => a.division === d).length
  for (const r of f.refs) {
    if (alignment[r.key]) continue
    if (confOf.has(r.division)) { alignment[r.key] = { conference: confOf.get(r.division)!, division: r.division }; continue }
    const conf = conferences.find((c) => c.name === r.conference) ?? conferences[0]
    const pool = conf ? conf.divisions : [...confOf.keys()]
    const d = pool.slice().sort((a, b) => size(a) - size(b))[0]
    if (d) alignment[r.key] = { conference: confOf.get(d)!, division: d }
  }
  const was = JSON.stringify(f.structure.conferences), moved = f.refs.filter((r) => alignment[r.key] && (alignment[r.key].division !== r.division || alignment[r.key].conference !== r.conference)).length
  const realigned = was !== JSON.stringify(conferences)

  // Teams that moved or were renamed: their new names and look.
  for (const [k, t] of match) {
    const old = namesOf(k), now = t.league!
    if (!sameNames(old, t.names)) {
      const slot = (base(k).league?.look ?? f.byKey.get(k)!.index)
      const edit = await lookFor(t, slot, f.teamEdit(k))
      f.setTeamEdit(k, { ...edit, names: t.names.slice() })
      changes.push(old[0] !== t.names[0]
        ? `The ${full(old)} move to ${t.names[0]} and become the ${full(t.names)}.`
        : `The ${full(old)} are now the ${full(t.names)}.`)
    }
    if (now.key === k) delete keys[k]; else keys[k] = now.key
    if (t.fhm?.teamId === undefined || t.fhm.teamId === base(k).fhm?.teamId) delete ids[k]; else ids[k] = t.fhm.teamId
    if (sameNames(t.names, base(k).names) && t.names[3] === base(k).names[3]) delete names[k]; else names[k] = t.names.slice()
    if (gone.delete(k)) changes.push(`The ${full(t.names)} are back in the league.`)
  }
  // Teams that left the real league stay in yours.
  for (const k of ours) {
    if (match.has(k) || gone.has(k)) continue
    gone.add(k)
    changes.push(`The ${full(namesOf(k))} left the real NHL after last season. They stay in your league.`)
  }

  // The alignment first (the new teams' divisions are in it), then the new teams.
  f.setAlignment(conferences, alignment)
  if (realigned) changes.push(`The league is aligned as the real NHL was: ${conferences.map((c) => `${c.name} (${c.divisions.join(', ')})`).join('; ')}.`)
  else if (moved) changes.push(`${moved} team${moved > 1 ? 's change' : ' changes'} division.`)

  const fresh = theirs.filter((t) => !taken.has(t))
  const realToOurs = new Map([...match].map(([k, t]) => [t.league!.key, k]))
  for (const t of fresh) {
    let key = t.league!.key || t.names[1] || 'NEW'
    for (let n = 2; f.byKey.has(key); n++) key = `${t.league!.key || t.names[1]}${n}`
    const entry: TeamLeagueEntry = { key, conference: t.league!.conference, division: t.league!.division, rival: realToOurs.get(t.league!.rival ?? '') ?? null, look: t.league!.look ?? 0, borrowed: true }
    const slot = entry.look ?? 0
    const edit = await lookFor(t, slot, {})
    f.addTeam(newTeamFrom(t, t.names.slice(), entry), 'draft', { ...edit, names: t.names.slice() })
    added.push(key)
    if (key !== t.league!.key) keys[key] = t.league!.key
    changes.push(`The ${full(t.names)} join the league, with an expansion draft before the season.`)
  }
  // The draft's rules: one player from each team where that's enough, more where there are few teams
  // to draft from (1967's six).
  if (fresh.length && f.save.expansion && !f.save.expansion.started) {
    const d = f.save.expansion, from = f.refs.length - d.order.length
    const least = ROSTER_LEAST.G + ROSTER_LEAST.F + ROSTER_LEAST.D
    d.protect = { ...DEFAULT_PROTECT }; d.target = { ...DEFAULT_TARGET }
    if (from > 0 && from < least) { d.mostFromEach = Math.ceil(least / from); d.mostLost = d.mostFromEach * d.order.length }
  }

  // The schedule: the real season's length and dates.
  const s = next.structure.schedule
  if (s.gamesPerTeam !== f.structure.schedule.gamesPerTeam) changes.push(`The season is ${s.gamesPerTeam} games a team (it was ${f.structure.schedule.gamesPerTeam}).`)
  f.setScheduleRules({ ...clone(s), college: undefined } as LeagueStructure['schedule'])
  if (next.structure.era) f.structure = f.save.structure = { ...f.structure, era: { ...next.structure.era } }

  // The season's playoffs, tied games and simmed scoring.
  const ls = f.save.leagueSettings
  const po = realNhlPlayoffs(season)
  if (ls && po) {
    const label = playoffLabel(po.format, po.teams)
    if (ls.mcintyre || label !== playoffLabel(ls.playoffFormat, ls.playoffTeams) || JSON.stringify(po.rounds) !== JSON.stringify(ls.roundFormats.slice(0, po.rounds.length))) changes.push(`The playoffs: ${label}.`)
    f.save.leagueSettings = { ...ls, playoffFormat: po.format, playoffTeams: po.teams, reseed: po.reseed, mcintyre: false, roundFormats: [...po.rounds, ...Array(6).fill('bo7')].slice(0, 6), playoffSites: [] }
  }
  const ties = realNhlTies(season)
  if (ties) {
    if (JSON.stringify(ties) !== JSON.stringify(f.save.tiedGames ?? null)) changes.push(`Tied games: ${tiesText(ties)}.`)
    f.save.tiedGames = ties
  }
  const era = scoringFor(season, 'NHL')
  if (era && f.save.leagueSettings) f.save.leagueSettings = { ...f.save.leagueSettings, era }

  f.save.real = { ...real, keys, ids, names, added, gone: [...gone], season, changes, before }
  return changes
}

// Undo this season's changes (the switch turned off before the season begins).
export function undoRealLeague(f: Franchise) {
  const real = f.save.real, b = real?.before
  if (!real || !b) return
  if (f.save.expansion?.started) throw new Error('Reset the expansion draft first.')
  const put = <K extends keyof typeof f.save>(k: K, v: (typeof f.save)[K] | undefined) => { if (v === undefined) delete f.save[k]; else f.save[k] = v }
  put('structure', b.structure); put('alignment', b.alignment); put('newTeams', b.newTeams); put('teamEdits', b.teamEdits)
  put('expansion', b.expansion); put('leagueSettings', b.leagueSettings); put('tiedGames', b.tiedGames); put('useScheduleFile', b.useScheduleFile)
  f.save.real = { ...b.real, follow: false, season: f.structure.season, changes: [] }
  f.relay()
}
