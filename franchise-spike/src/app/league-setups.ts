// Conference setups for a college league being set up (Sean 2026-12-21, Teams > Import a conference
// setup): pre-built schools added and schools of the league moved, in one go, with new conferences'
// prestige and playoff formats. Made from Sean's sheet by tools/ncaa-import-setups.py.
import type { Franchise } from './franchise'
import { confTournament, conferenceDefaults, fitConference, type CollegeConference, type ConfTournament } from '../franchise/college'
import { MCINTYRE_TEAMS, mcintyreRounds } from '../franchise/playoffs'
import { gradeValue } from '../franchise/grades'

export interface LeagueSetup {
  name: string
  schools: Record<string, string>   // a school's location: the conference it plays in
  conferences: Record<string, { prestige?: string; playoffs?: string; teams?: number | 'all' }>   // playoffs: the conference whose format it uses (its own: kept), with `teams` of its teams in it, or as many as that has
}
let loading: Promise<LeagueSetup[]> | null = null
export const loadSetups = () => (loading ??= fetch('./looks/NCAA_Import_Setups.json').then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
  .then((x: { setups: LeagueSetup[] }) => x.setups).catch(() => { loading = null; return [] }))

export interface SetupPlan {
  setup: LeagueSetup
  add: { school: string; to: string }[]
  move: { key: string; school: string; from: string; to: string }[]
  created: string[]    // conferences the league doesn't have
  emptied: string[]    // conferences left with no schools: removed
  missing: string[]    // schools neither in the league nor pre-built
}

export function planSetup(f: Franchise, setup: LeagueSetup, preBuilt: string[]): SetupPlan {
  // A school renamed in the Team editor is still found by the league file's name.
  const at = new Map(f.refs.flatMap((r) => [[r.name, r] as const, [f.team(r.key).names[0], r] as const]))
  const plan: SetupPlan = { setup, add: [], move: [], created: [], emptied: [], missing: [] }
  for (const [school, to] of Object.entries(setup.schools)) {
    const r = at.get(school)
    if (r) { if (r.conference !== to) plan.move.push({ key: r.key, school, from: r.conference, to }) }
    else if (preBuilt.includes(school)) plan.add.push({ school, to })
    else plan.missing.push(school)
  }
  const has = f.structure.conferences.map((c) => c.name)
  plan.created = [...new Set([...plan.add, ...plan.move].map((x) => x.to))].filter((c) => !has.includes(c))
  const left = (c: string) => sizeOf(f, c) - plan.move.filter((m) => m.from === c).length + [...plan.move, ...plan.add].filter((m) => m.to === c).length
  plan.emptied = has.filter((c) => sizeOf(f, c) > 0 && left(c) === 0)
  return plan
}
const sizeOf = (f: Franchise, conf: string) => f.refs.filter((r) => r.conference === conf).length

// `addSchool` puts a pre-built school in a division. If anything fails, the league is as it was.
export async function applySetup(f: Franchise, plan: SetupPlan, addSchool: (school: string, division: string) => Promise<void>) {
  const { newTeams, teamEdits, alignment, structure, conferencePrestige, expansion, useScheduleFile, lines } = f.save
  const before = structuredClone({ newTeams, teamEdits, alignment, structure, conferencePrestige, expansion, useScheduleFile, lines })
  try {
    const rules = f.collegeRules, size = new Map(f.structure.conferences.map((c) => [c.name, sizeOf(f, c.name)]))
    const confs = f.structure.conferences.map((c) => ({ name: c.name, divisions: c.divisions.slice() }))
    for (const name of plan.created) confs.push({ name, divisions: [name] })
    const divisionOf = (conf: string) => { const c = confs.find((x) => x.name === conf)!; if (!c.divisions.length) c.divisions.push(conf); return c.divisions[0] }
    const where = Object.fromEntries(f.refs.map((r) => [r.key, { conference: r.conference, division: r.division }]))
    for (const m of plan.move) where[m.key] = { conference: m.to, division: divisionOf(m.to) }
    for (const a of plan.add) divisionOf(a.to)
    f.setAlignment(confs.filter((c) => !plan.emptied.includes(c.name)), where)
    for (const a of plan.add) await addSchool(a.school, divisionOf(a.to))

    for (const [name, c] of Object.entries(plan.setup.conferences)) {
      const grade = c.prestige ? gradeValue(c.prestige) : undefined
      if (grade !== undefined) f.setConferencePrestige(name, grade)
    }
    if (rules) f.setCollegeRules({ ...f.collegeRules!, conferences: f.structure.conferences.map(({ name }) => {
      const n = sizeOf(f, name), own = rules.conferences.find((c) => c.name === name), like = plan.setup.conferences[name]?.playoffs
      // A new conference's schedule is made the way the conference it takes its format from has it.
      const c: CollegeConference = own ? (n === size.get(name) ? own : fitConference(own, size.get(name) ?? n, n)) : { ...conferenceDefaults(like ?? name, n), name }
      if (!like) return c
      const model = rules.conferences.find((x) => x.name === like) ?? conferenceDefaults(like, 99)
      return { ...c, tournament: formatFrom(confTournament(model, 99), own ? confTournament(own, 99) : null, n, plan.setup.conferences[name].teams) }
    }) })
  } catch (e) {
    Object.assign(f.save, before)
    f.relay()
    throw e
  }
}

// Another conference's playoff format: its teams, series, re-seeding and which rounds are at a neutral
// site; the arena is the conference's own if it has one, not the other's.
function formatFrom(model: ConfTournament, own: ConfTournament | null, size: number, want: number | 'all' = model.teams): ConfTournament {
  // A McIntyre final eight stays one with 8 teams; otherwise it's a bracket again.
  if (model.mcintyre && Math.max(2, want === 'all' ? size : Math.min(size, want)) === MCINTYRE_TEAMS) return { ...model, sites: (model.sites ?? []).map((x) => (typeof x === 'string' ? own?.sites?.filter((s) => s).at(-1) ?? '' : null)) }
  if (model.mcintyre) model = { ...model, mcintyre: false, rounds: mcintyreRounds(model.rounds, false), sites: mcintyreRounds(model.sites ?? [], false) }
  const teams = Math.max(2, want === 'all' ? size : Math.min(size, want)), count = (n: number) => Math.ceil(Math.log2(n))
  const total = count(teams), skip = count(model.teams) - total   // fewer teams: the later rounds; more: first rounds like its first
  const arena = own?.sites?.filter((s) => s).at(-1) ?? ''
  return { ...model, teams, rounds: Array.from({ length: total }, (_, r) => model.rounds[Math.max(0, skip + r)] ?? 'single'),
    sites: Array.from({ length: total }, (_, r) => (typeof model.sites?.[skip + r] === 'string' ? arena : null)) }
}
