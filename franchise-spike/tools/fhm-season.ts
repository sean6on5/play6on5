// Makes a league (league file, structure and schedule) for one season of one league from a
// Franchise Hockey Manager export (a season's .lg folder of CSVs), on the SNES franchise base.
//
// Ratings: every FHM rating is ranked within the league (by position: forwards, defencemen,
// goalies) and given the NHL 94 rating (0-6) that the same share of the original game's players
// (SNES '94, by position) have: if 5% of the original game's forwards have 6 for speed, the top 5%
// of the league's forwards by FHM speed get 6. Prospects, free agents and the draft pool are
// ranked against the NHL's players.
// Shooting bias: the share of goals in goals + assists over the player's last three seasons with
// stats (all leagues), ranked the same way.
//
// Usage: tsx tools/fhm-season.ts <season .lg folder> <league id> <out folder> [name] [base league file]
//   league id: FHM's (0 NHL, 14 NCAA, ...). The base league file (the SNES 2025-26 league, by
//   default "../SNES 2025-26 League/nhl94snes_2025-26_league.json") gives each team's place in
//   the ROM, its uniforms and its line slots. tools/nhl94-curves.json: the original game's curves.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildPositionLines } from '../src/franchise/position-lines'
import { emptyLineSlots } from '../../NOSE4Web Source/src/core/lines'
import { NHL94_SNES } from '../../NOSE4Web Source/src/core/games'
import { overallRating } from '../../NOSE4Web Source/src/core/rating'
import { nearestColorWord, colorRgb, SNES_COLORS } from '../../NOSE4Web Source/src/core/color'
import type { Team, Player } from '../../NOSE4Web Source/src/core/team'
import { snesBannerNameProblem } from '../../NOSE4Web Source/src/core/snesblockpicture'
import { nhlLogo, collegeLogo } from './team-logos'
// The banner's name: the place name if the game can draw it on the banner (letters, spaces and "."
// only, not wider than the banner), else the team's initials.
const bannerName = (name: string, abbr: string) => { const n = name.replace(/[^A-Za-z. ]+/g, ' ').replace(/\s+/g, ' ').trim(); return n && !snesBannerNameProblem(n) ? n : abbr }

const [dir, leagueArg, out, nameArg, baseArg] = process.argv.slice(2)
const LEAGUE = leagueArg
// The project's Logos folder (beside FHM Season Exports), or LOGOS.
const LOGOS = process.env.LOGOS ?? path.join(dir, '../../Logos')
const BASE_LEAGUE = baseArg ?? fileURLToPath(new URL('../../SNES 2025-26 League/nhl94snes_2025-26_league.json', import.meta.url))
const CURVES: Record<'F' | 'D' | 'G', Record<number, number[]>> = JSON.parse(fs.readFileSync(new URL('./nhl94-curves.json', import.meta.url), 'utf8'))

// ------------------------------------------------------------------ reading the CSVs
function csv(file: string): Record<string, string>[] {
  const p = path.join(dir, file)
  if (!fs.existsSync(p)) return []
  // UTF-8, or (older exports) Windows-1252.
  const bytes = fs.readFileSync(p)
  let text: string
  try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes) } catch { text = new TextDecoder('windows-1252').decode(bytes) }
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter(Boolean)
  const head = lines[0].split(';')
  return lines.slice(1).map((l) => { const v = l.split(';'); const o: Record<string, string> = {}; head.forEach((h, i) => (o[h] = v[i] ?? '')); return o })
}
const num = (s: string | undefined) => (s === undefined || s === '' ? NaN : Number(s))

const leagues = csv('league_data.csv')
const leagueRow = leagues.find((l) => l.LeagueId === LEAGUE)!
const teamsCsv = csv('team_data.csv')
const master = csv('player_master.csv')
const ratingsCsv = csv('player_ratings.csv')
const contracts = csv('player_contract.csv')
const rights = csv('player_rights.csv')
const draftInfo = csv('draft_info.csv')
const draftIndex = csv('draft_index.csv')
const skaterStats = csv('player_skater_career_stats_rs.csv')
const goalieStats = csv('player_goalie_career_stats_rs.csv')
const schedules = csv('schedules.csv')
const confs = csv('conferences.csv'), divs = csv('divisions.csv')

// The season: its first year from the schedule (or the folder's name).
const regular = schedules.filter((g) => g['League Id'] === LEAGUE && g.Type === 'Regular Season')
const startYear = Number(path.basename(dir).slice(0, 4))
const SEASON = `${startYear}-${String(startYear + 1).slice(2)}`
const AS_OF = new Date(`${startYear}-10-01`)
const ageOn = (dob: string, on: Date) => { const d = new Date(dob); let a = on.getFullYear() - d.getFullYear(); if (on.getMonth() < d.getMonth() || (on.getMonth() === d.getMonth() && on.getDate() < d.getDate())) a--; return a }

// NCAA teams under Sean's names (tools/ncaa-names.json): their abbreviation wherever a player's team is shown.
const NCAA: Record<string, { name: string; abbr: string; banner: string }> = JSON.parse(fs.readFileSync(new URL('./ncaa-names.json', import.meta.url), 'utf8')).teams
for (const t of teamsCsv) if (t.LeagueId === '14' && NCAA[t.Name]) { t.FhmAbbr = t.Abbr; t.Abbr = NCAA[t.Name].abbr }
const teamById = new Map(teamsCsv.map((t) => [t.TeamId, t]))
const leagueTeams = teamsCsv.filter((t) => t.LeagueId === LEAGUE)
const leagueTeamIds = new Set(leagueTeams.map((t) => t.TeamId))
const nhlTeamIds = new Set(teamsCsv.filter((t) => t.LeagueId === '0').map((t) => t.TeamId))
const ratingById = new Map(ratingsCsv.map((r) => [r.PlayerId, r]))
const contractById = new Map(contracts.map((c) => [c.PlayerId, c]))
const nhlRights = new Map(rights.filter((r) => r.League === '0').map((r) => [r.PlayerId, r.Team]))
const nhlDraftIds = new Set(draftIndex.filter((d) => /NHL (Entry|Amateur)/i.test(d['Draft Name'])).map((d) => d.DraftId))
const draftById = new Map<string, Record<string, string>>()
for (const d of draftInfo) if (nhlDraftIds.has(d.DraftId) && !draftById.has(d.PlayerId)) draftById.set(d.PlayerId, d)

// Stats by player, by season.
type Line = { year: number; league: string; gp: number; g: number; a: number; w?: number; l?: number; so?: number; ga?: number; sa?: number; min?: number }
const statsBy = new Map<string, Line[]>()
for (const s of skaterStats) { const k = s.PlayerId; (statsBy.get(k) ?? statsBy.set(k, []).get(k)!).push({ year: num(s.Year), league: s['League Id'], gp: num(s.GP), g: num(s.G), a: num(s.A) }) }
const goalieBy = new Map<string, Line[]>()
for (const s of goalieStats) { const k = s.PlayerId; (goalieBy.get(k) ?? goalieBy.set(k, []).get(k)!).push({ year: num(s.Year), league: s['League Id'], gp: num(s.GP), g: 0, a: 0, w: num(s.W), l: num(s.L), so: num(s.SO), ga: num(s.GA), sa: num(s.SA), min: num(s.Min) }) }

// ------------------------------------------------------------------ the players
type Role = 'F' | 'D' | 'G'
interface Fhm { id: string; m: Record<string, string>; r: Record<string, string>; role: Role; pos: string; ability: number; potential: number; age: number }
const POS = ['G', 'LD', 'RD', 'LW', 'C', 'RW']
const people: Fhm[] = []
for (const m of master) {
  if (m.Retired !== '0') continue
  const r = ratingById.get(m.PlayerId)
  if (!r) continue
  const pos = POS.reduce((a, b) => (num(r[b]) > num(r[a]) ? b : a), 'C')
  const role: Role = pos === 'G' ? 'G' : pos === 'LD' || pos === 'RD' ? 'D' : 'F'
  people.push({ id: m.PlayerId, m, r, role, pos, ability: num(r.Ability), potential: num(r.Potential), age: ageOn(m['Date Of Birth'], AS_OF) })
}
const byId = new Map(people.map((p) => [p.id, p]))

// The FHM rating(s) behind each NHL 94 rating, by attribute index.
const SKATER_SOURCE: Record<number, string[]> = { 1: ['Agility'], 2: ['Speed'], 3: ['Offensive Read'], 4: ['Defensive Read'], 5: ['Shooting Range'], 6: ['Checking'], 8: ['Puck Handling'], 9: ['Shooting Accuracy'], 10: ['Stamina'], 12: ['Passing'], 13: ['Aggression'] }
const GOALIE_SOURCE: Record<number, string[]> = { 1: ['Recovery', 'Reflexes'], 2: ['G Skating'], 3: ['G Passing'], 4: ['G Positioning'], 5: ['Rebound'], 10: ['Blocker'], 11: ['Blocker'], 12: ['Glove'], 13: ['Glove'] }
// Ties (FHM rates in whole steps of 1-20) broken by the rating's family in FHM's summary ratings,
// then the player's ability, so a league's players spread over the curve as the original's do.
const FAMILY: Record<string, string> = {
  Agility: 'Skating', Speed: 'Skating', 'Offensive Read': 'Hockey Sense', 'Defensive Read': 'Defending', 'Shooting Range': 'Shooting',
  'Shooting Accuracy': 'Shooting', Checking: 'Physicality', 'Puck Handling': 'Playmaking', Passing: 'Playmaking', Stamina: 'Conditioning',
  Aggression: 'Physicality', Fighting: 'Strength', Recovery: 'Goalie Technique', Reflexes: 'Goalie Technique', 'G Skating': 'Goalie Technique',
  'G Passing': 'Goalie Technique', 'G Positioning': 'Goalie Overall Positioning', Rebound: 'Goalie Technique', Blocker: 'Goalie Technique', Glove: 'Goalie Technique',
}
const valueOf = (p: Fhm, cols: string[]) => cols.reduce((s, c) => s + num(p.r[c]) + (num(p.r[FAMILY[c]]) || 0) / 100 + (p.ability || 0) / 10000, 0)
// Shooting bias: goals' share of points over the last three seasons with stats (all leagues).
function goalShare(p: Fhm): number | null {
  const lines = (statsBy.get(p.id) ?? []).filter((l) => l.gp > 0 && l.year < startYear)
  const years = [...new Set(lines.map((l) => l.year))].sort((a, b) => b - a).slice(0, 3)
  let g = 0, a = 0
  for (const l of lines) if (years.includes(l.year)) { g += l.g; a += l.a }
  return g + a > 0 ? g / (g + a) : null
}

// A pool's values, sorted, to rank a value in: the share of the pool below it (ties counted half).
class Pool {
  sorted: number[]
  constructor(values: number[]) { this.sorted = values.filter((v) => !isNaN(v)).sort((a, b) => a - b) }
  share(v: number) {
    const s = this.sorted; let lo = 0, hi = s.length
    while (lo < hi) { const mid = (lo + hi) >> 1; if (s[mid] < v) lo = mid + 1; else hi = mid }
    let eq = lo; while (eq < s.length && s[eq] === v) eq++
    return s.length ? (lo + (eq - lo) / 2) / s.length : 0.5
  }
}
// A share placed on the original game's curve: the step whose band of the original's players holds it.
function onCurve(share: number, counts: number[]) {
  const total = counts.reduce((a, b) => a + b, 0)
  let cum = 0
  for (let k = 0; k < counts.length; k++) { cum += counts[k] / total; if (share < cum - 1e-9) return k }
  return counts.length - 1
}

// The pools a league's players are ranked in: by role, every rating, plus shooting bias and fighting.
type Pools = Record<Role, Record<string, Pool>>
function poolsOf(members: Fhm[]): Pools {
  const out = { F: {}, D: {}, G: {} } as Pools
  for (const role of ['F', 'D', 'G'] as const) {
    const ps = members.filter((p) => p.role === role)
    const src = role === 'G' ? GOALIE_SOURCE : SKATER_SOURCE
    for (const cols of Object.values(src)) out[role][cols.join('+')] = new Pool(ps.map((p) => valueOf(p, cols)))
    out[role].Fighting = new Pool(ps.map((p) => valueOf(p, ['Fighting'])))
    out[role].share = new Pool(ps.map((p) => goalShare(p)).filter((v): v is number => v !== null))
  }
  return out
}
const BCD = (n: number) => parseInt(String(n), 16)
const weightStep = (lbs: number) => Math.max(0, Math.min(15, Math.round((lbs - 140) / 8)))
function attributesOf(p: Fhm, pools: Pools): number[] {
  const role = p.role, curve = CURVES[role], pool = pools[role]
  const at = new Array(14).fill(0)
  const right = p.m.Hand === 'Right' ? 1 : 0
  if (role === 'G') {
    for (const [i, cols] of Object.entries(GOALIE_SOURCE)) at[+i] = onCurve(pool[cols.join('+')].share(valueOf(p, cols)), curve[+i])
    at[0] = weightStep(num(p.m.Weight))   // (the original game gives goalies weights too)
    at[7] = right   // the glove hand (catches right = 1)
    // NHL 94's other goalie bytes as the original game has them (all goalies 0)
    return at
  }
  for (const [i, cols] of Object.entries(SKATER_SOURCE)) at[+i] = onCurve(pool[cols.join('+')].share(valueOf(p, cols)), curve[+i])
  at[0] = weightStep(num(p.m.Weight))
  const fight = onCurve(pool.Fighting.share(valueOf(p, ['Fighting'])), curve[7])
  at[7] = (fight << 1) | right
  const gs = goalShare(p)
  at[11] = gs === null ? onCurve(0.5, curve[11]) : onCurve(pool.share.share(gs), curve[11])
  return at
}

// ------------------------------------------------------------------ biography
const POTENTIAL: Record<string, string> = { '5': 'S+', '4.5': 'S', '4': 'A', '3.5': 'B', '3': 'C', '2.5': 'D', '2': 'E', '1.5': 'F', '1': 'F-' }
const potentialGrade = (stars: number) => POTENTIAL[String(stars)] ?? (stars > 5 ? 'S+' : 'F-')
function career(p: Fhm) {
  const goalie = p.role === 'G'
  const lines = (goalie ? goalieBy.get(p.id) : statsBy.get(p.id)) ?? []
  const sum = (ls: Line[]) => goalie
    ? { gp: ls.reduce((s, l) => s + l.gp, 0), w: ls.reduce((s, l) => s + (l.w ?? 0), 0), l: ls.reduce((s, l) => s + (l.l ?? 0), 0), so: ls.reduce((s, l) => s + (l.so ?? 0), 0), ga: ls.reduce((s, l) => s + (l.ga ?? 0), 0), min: ls.reduce((s, l) => s + (l.min ?? 0), 0) }
    : { gp: ls.reduce((s, l) => s + l.gp, 0), g: ls.reduce((s, l) => s + l.g, 0), a: ls.reduce((s, l) => s + l.a, 0) }
  const done = lines.filter((l) => l.year < startYear)
  return { all: sum(done), nhl: sum(done.filter((l) => l.league === '0')), here: sum(done.filter((l) => l.league === LEAGUE)), seasonsHere: new Set(done.filter((l) => l.league === LEAGUE && l.gp > 0).map((l) => l.year)).size }
}
function contractOf(p: Fhm) {
  const c = contractById.get(p.id)
  if (!c) return null
  const years: { season: string; major: number; minor: number }[] = []
  for (let y = startYear; y < startYear + 15; y++) {
    const major = num(c[`Major ${y}`]), minor = num(c[`Minor ${y}`])
    if (!(major > 0) && !(minor > 0)) continue
    years.push({ season: `${y}-${String(y + 1).slice(2)}`, major, minor })
  }
  return { team: teamById.get(c.Team)?.Abbr ?? null, salary: num(c['Average Salary']), years, elc: c.ELC === 'Yes', ufa: c.UFA === 'Yes', ntc: c.NTC === 'Yes', nmc: c.NMC === 'Yes' }
}
function bioOf(p: Fhm) {
  const m = p.m, d = draftById.get(p.id)
  const cr = career(p)
  return {
    fhmId: Number(p.id), first: m['First Name'], last: m['Last Name'], nickname: m['Nick Name'] || undefined,
    born: m['Date Of Birth'], age: p.age, height: num(m.Height), weight: num(m.Weight),
    birthplace: m.Birthcity, birthState: m.Birthstate || undefined,
    nationality: m.Nationality_One, nationality2: m.Nationality_Two || undefined,
    shoots: m.Hand === 'Right' ? 'R' : 'L', position: p.pos,
    draft: d ? { year: num(d.Year), round: num(d.Round), overall: num(d.Overall), team: teamById.get(d.Team ?? d.Tam)?.Abbr ?? null } : null,
    career: cr.all, nhlCareer: cr.nhl, leagueCareer: cr.here, leagueSeasons: cr.seasonsHere,
    ability: p.ability, potential: p.potential, potentialGrade: potentialGrade(p.potential),
    role: null as string | null,   // FHM's role type: not in the export
    contract: contractOf(p),
    team: teamById.get(p.m.TeamId)?.Abbr ?? null, league: leagues.find((l) => l.LeagueId === teamById.get(p.m.TeamId)?.LeagueId)?.Abbr ?? null,
  }
}

// ------------------------------------------------------------------ the teams
const base = JSON.parse(fs.readFileSync(BASE_LEAGUE, 'utf8'))
const baseTeams: (Team & { league: { key: string; look: number; rival: string | null } })[] = base.teams
const placeByKey = new Map(baseTeams.map((t) => [t.league.key, t]))
const now = new Map(baseTeams.map((t) => [t.league.key, t]))
// FHM's team ids stay with a franchise; the 2026-27 export names today's franchises.
const toKey = (abbr: string) => ({ WAS: 'WSH', NAS: 'NSH', CBS: 'CBJ', PHX: 'UTA', CAL: 'SJS' } as Record<string, string>)[abbr] ?? abbr
// Each NHL franchise's primary and secondary colour in the 2026-27 export (beside this one), by FHM id.
const todayColours = (() => {
  try {
    const lines = fs.readFileSync(path.join(dir, '../2026-2027.lg/team_data.csv'), 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/)
    const h = lines[0].split(';'), at = (n: string) => h.indexOf(n)
    return new Map(lines.slice(1).filter(Boolean).map((l) => l.split(';')).filter((v) => v[at('LeagueId')] === '0').map((v) => [v[at('TeamId')], [v[at('Primary Color')], v[at('Secondary Color')]]]))
  } catch { return new Map<string, string[]>() }
})()
const today = (() => { try { return new Map(fs.readFileSync(path.join(dir, '../2026-2027.lg/team_data.csv'), 'utf8').replace(/^﻿/, '').split(/\r?\n/).slice(1).filter(Boolean).map((l) => l.split(';')).filter((v) => v[1] === '0').map((v) => [v[0], v[4]])) } catch { return new Map<string, string>() } })()
// The jersey numbers of 2025-26's players, by name (the export has none).
const knownNumber = new Map<string, number>()
for (const t of baseTeams) for (const pl of t.players) knownNumber.set(pl.name, Number(pl.jersey.toString(16)))

// Real jersey numbers (Sean's friend Puck, 2026-11-23: tools/jersey-numbers.csv, from FHM's historical.db:
// player, season, team, number, date of birth; NHL 1917-18 to 2026-27). Matched by date of birth and
// last name (accents ignored), else the full name.
const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z]/g, '')
const ymd = (d: string) => { const [y, m, dd] = d.split(/[-/]/).map(Number); return y && m && dd ? `${y}-${String(m).padStart(2, '0')}-${String(dd).padStart(2, '0')}` : '' }
type Worn = { start: number; team: string; n: number }
const wornByDob = new Map<string, Worn[]>(), wornByName = new Map<string, Worn[]>()
{
  const text = fs.readFileSync(new URL('./jersey-numbers.csv', import.meta.url), 'utf8').replace(/^\uFEFF/, '')
  for (const line of text.split(/\r?\n/).slice(1)) {
    if (!line) continue
    // player_name,season,start,end,team,team_abbreviation,league,jersey_number,captaincy,person_id,slug,dob,team_key,notes
    const v = line.match(/("([^"]|"")*"|[^,]*)(,|$)/g)!.map((x) => x.replace(/,$/, '').replace(/^"|"$/g, ''))
    if (v[6] !== 'NHL' || !/^\d+$/.test(v[7])) continue
    const w: Worn = { start: Number(v[2]), team: v[5], n: Number(v[7]) }
    const name = v[0], last = plain(name.split(' ').slice(1).join(' ') || name)
    const dob = ymd(v[11])
    if (dob) { const k = `${dob}|${last}`; (wornByDob.get(k) ?? wornByDob.set(k, []).get(k)!).push(w) }
    const k2 = plain(name); (wornByName.get(k2) ?? wornByName.set(k2, []).get(k2)!).push(w)
  }
}
// The number he wore this season (for this team if he wore several), else his latest before it, else
// his first after it.
function realNumber(first: string, last: string, dob: string, team: string): number | undefined {
  if (LEAGUE !== '0') return undefined   // NHL numbers only: not a college player's later NHL number
  const worn = wornByDob.get(`${ymd(dob)}|${plain(last)}`) ?? wornByName.get(plain(`${first} ${last}`))
  if (!worn?.length) return undefined
  const now = worn.filter((w) => w.start === startYear)
  if (now.length) return (now.find((w) => w.team === team) ?? now[now.length - 1]).n
  const before = worn.filter((w) => w.start < startYear).sort((x, y) => y.start - x.start)
  if (before.length) return before[0].n
  return worn.filter((w) => w.start > startYear).sort((x, y) => x.start - y.start)[0]?.n
}

const leaguePeople = people.filter((p) => leagueTeamIds.has(p.m.TeamId))
const pools = poolsOf(leaguePeople)
const nhlPools = LEAGUE === '0' ? pools : poolsOf(people.filter((p) => nhlTeamIds.has(p.m.TeamId)))
const rank = (a: Fhm, b: Fhm) => b.ability - a.ability || b.potential - a.potential || valueOf(b, ['Skating', 'Shooting', 'Playmaking', 'Defending']) - valueOf(a, ['Skating', 'Shooting', 'Playmaking', 'Defending'])
// By potential; level potentials by ability, then the younger. (Sean 2026-11-23: Jacob Fowler, 2.5★ like
// three younger goalies but 1.5★ now, comes first.)
const rankPotential = (a: Fhm, b: Fhm) => b.potential - a.potential || b.ability - a.ability || a.age - b.age

// The colours: the place's own uniforms for a team that is the place's franchise; FHM's colours on
// the dark (home) uniform, and the away uniform in its text colour, for the rest.
const word = (hex: string) => nearestColorWord(hex, SNES_COLORS)
const shade = (hex: string, k: number) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * k).toString(16).padStart(2, '0')).join('')
const lum = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).reduce((s, v, i) => s + v * [0.3, 0.59, 0.11][i], 0)
// Distance between a #rrggbb colour and a SNES colour word.
function rgbDist(hex: string, w: number): number {
  const a = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)), b = [w & 31, (w >> 5) & 31, (w >> 10) & 31].map((v) => v * 255 / 31)
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
}
function fhmPalette(placePalette: number[], primary: string, secondary: string, text: string): number[] {
  const pal = placePalette.slice()
  // The dark jersey in the darker of the two colours when the first is light (Boston's and
  // Pittsburgh's gold, Utah's light blue): the light one goes to the trim.
  let [a, b] = [primary, secondary]
  if (lum(a) > 140 && lum(b) < lum(a)) [a, b] = [b, a]
  const dark = lum(a) < lum(b) ? a : b
  const pants = lum(dark) < 90 ? dark : '#101010'
  // Stripes mostly in the text colour (white, as most of the game's are), one in the second colour.
  const home: Record<number, string> = { 12: a, 11: shade(a, 0.72), 3: a, 6: a, 13: text, 8: text, 10: b, 9: text, 4: pants, 5: a }
  const away: Record<number, string> = { 12: text, 11: shade(text, 0.78), 3: text, 6: text, 13: a, 8: a, 10: b, 9: a, 4: pants, 5: text }
  for (const [i, c] of Object.entries(home)) pal[+i] = word(c)
  for (const [i, c] of Object.entries(away)) pal[16 + +i] = word(c)
  return pal
}
// A place for a team without one: the place whose home jersey is nearest its colour, used least.
const placeUse = new Map<number, number>()
function nearestPlace(primary: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(primary.slice(i, i + 2), 16))
  let best = 0, bestScore = Infinity
  baseTeams.forEach((t, i) => {
    const [r2, g2, b2] = colorRgb(t.palette[12], SNES_COLORS)
    const score = Math.hypot(r - r2, g - g2, b - b2) + (placeUse.get(i) ?? 0) * 40
    if (score < bestScore) { bestScore = score; best = i }
  })
  placeUse.set(best, (placeUse.get(best) ?? 0) + 1)
  return best
}

// Names for NCAA teams (tools/ncaa-names.json, from Sean), by FHM's team name.
const NAMES = LEAGUE === '14' ? NCAA : {} as typeof NCAA
for (const ft of leagueTeams) if (LEAGUE === '14' && !NAMES[ft.Name]) console.log(`No name for ${ft.Name}: FHM's kept`)
const notes: string[] = []
const usedKeys = new Set<string>()
const teams = leagueTeams.map((ft) => {
  // Its place: the same franchise's today, else one near its colours.
  const named = NAMES[ft.Name]
  // Phoenix keeps PHX as its own letters (its place is still today's Utah, via placeKey below).
  let key = named?.abbr ?? (ft.Abbr === 'PHX' ? 'PHX' : toKey(ft.Abbr))
  const franchiseNow = today.get(ft.TeamId)
  const placeKey = LEAGUE === '0' ? toKey(franchiseNow ?? ft.Abbr) : null
  const placeIdx = placeKey && placeByKey.has(placeKey) ? baseTeams.findIndex((t) => t.league.key === placeKey) : nearestPlace(ft['Primary Color'])
  const place = baseTeams[placeIdx]
  // The same franchise as the place's, under the same name (spacing aside: "Black Hawks").
  const plain = (x: string) => x.toLowerCase().replace(/[^a-z]/g, '')
  const same = LEAGUE === '0' && plain(place.names[2]) === plain(ft.Nickname)
  // Its colours that season, where they're not the ROM jersey's (Sean 2026-11-24: the Kings' purple and
  // gold, the Penguins' powder blue, the Sabres' black and red): FHM's primary or secondary isn't near
  // any of the place's home uniform colours (~70 levels apart in RGB), so the team wears FHM's.
  // Both must hold: far from the ROM jersey, and (where the 2026-27 export is beside this one) far from
  // the franchise's colours today, so the shade FHM picks for today's team doesn't count as a change.
  const nowCols = todayColours.get(ft.TeamId)
  const hexDist = (x: string, y: string) => Math.hypot(...[1, 3, 5].map((i) => parseInt(x.slice(i, i + 2), 16) - parseInt(y.slice(i, i + 2), 16)))
  const changedSinceToday = !nowCols || [ft['Primary Color'], ft['Secondary Color']].some((c) => nowCols.every((n) => hexDist(c, n) > 70))
  const eraColours = same && changedSinceToday && [ft['Primary Color'], ft['Secondary Color']].some((c) => !place.palette.slice(1, 16).some((w, i) => ![7, 15].includes(i + 1) && rgbDist(c, w) <= 70))
  if (eraColours) console.log(`${ft.Abbr}: era colours ${ft['Primary Color']} / ${ft['Secondary Color']}`)
  while (usedKeys.has(key)) key = key + 'X'
  usedKeys.add(key)
  // Its players. NHL (Sean 2026-11-23): the best 13 forwards, 7 defencemen and 3 goalies on its
  // roster by NHL 94 overall (the ratings as made here); its prospects are kept apart (below).
  // Other leagues: the best 13, 8 and 3 by FHM ability.
  const ovrOf = (p: Fhm) => overallRating(attributesOf(p, pools), p.role === 'G', NHL94_SNES)
  const byOverall = (a: Fhm, b: Fhm) => ovrOf(b) - ovrOf(a) || rank(a, b)
  const roster = leaguePeople.filter((p) => p.m.TeamId === ft.TeamId).sort(LEAGUE === '0' ? byOverall : rank)
  const pick = (role: Role, n: number) => roster.filter((p) => p.role === role).slice(0, n)
  const chosen = [...pick('G', 3), ...pick('F', 13), ...pick('D', LEAGUE === '0' ? 7 : 8)]
  for (const [role, least] of [['G', 2], ['F', 9], ['D', 6]] as const) if (chosen.filter((p) => p.role === role).length < least) notes.push(`${ft.Abbr}: only ${chosen.filter((p) => p.role === role).length} ${role}`)
  // Jersey numbers: his real one (tools/jersey-numbers.csv), else 2025-26's where the name matches,
  // else free ones.
  const taken = new Set<number>()
  const players: (Player & { pref?: string; bio: ReturnType<typeof bioOf> })[] = chosen.map((p) => {
    const name = `${p.m['First Name']} ${p.m['Last Name']}`
    let n = realNumber(p.m['First Name'], p.m['Last Name'], p.m['Date Of Birth'], ft.Abbr)
    if (n === undefined || taken.has(n)) n = knownNumber.get(name)
    if (n === undefined || taken.has(n)) {
      const prefs = p.role === 'G' ? [30, 31, 35, 1, 29, 33, 34, 40, 32, 39] : []
      n = prefs.find((x) => !taken.has(x))
      if (n === undefined) { let h = 0; for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0; n = 2 + (h % 97); while (taken.has(n) || n === 30 || n === 31 || n === 35) n = (n % 98) + 1 }
    }
    taken.add(n)
    // pref: his preferred position (C, LW, RW, LD, RD, G), for the app's lines.
    const bio = bioOf(p)
    return { name, jersey: BCD(n), attributes: attributesOf(p, pools), pref: bio.position, bio }
  })
  const g = players.filter((_, i) => chosen[i].role === 'G').length
  const team = {
    ...place, players, forwards: chosen.filter((p) => p.role === 'F').length, defense: chosen.filter((p) => p.role === 'D').length,
    goalieNibbles: [0, 1, 2, 3].map((i) => (i < g ? 1 : 0)),
    names: [named?.name ?? ft.Name, key, ft.Nickname, same ? place.names[3] : `${named?.name ?? ft.Name} Arena`],
    placeName: same ? place.placeName : named && !snesBannerNameProblem(named.banner) ? named.banner : bannerName(named?.name ?? ft.Name, key),
    palette: same && !eraColours ? place.palette : fhmPalette(place.palette, ft['Primary Color'], ft['Secondary Color'], ft['Text Color']),
    ...(same && eraColours ? { eraColours: true } : {}),
    league: { key, conference: '', division: '', rival: null as string | null, look: placeIdx, ...(same ? {} : { borrowed: true }) },
    fhm: { teamId: Number(ft.TeamId), colours: [ft['Primary Color'], ft['Secondary Color'], ft['Text Color']] },
  }
  // Its logo (tools/team-logos.ts): the era's dark logo; today's only where the team has no ROM place
  // of its own (the ROM's hand-drawn logo beats one shrunk from a picture). Colleges by name.
  try {
    const logo = LEAGUE === '0' ? nhlLogo(LOGOS, ft.Abbr, ft.Nickname, startYear) : collegeLogo(LOGOS, ft.Name, named?.name ?? '')
    if (logo && (logo.dated || !same)) Object.assign(team.league, { logo: logo.png, logoFile: logo.file })
  } catch (e) { console.log(`${key}: logo not read (${(e as Error).message})`) }
  return { ft, team }
})
// Lines, by NOSE4Web's line builder.
const empty = emptyLineSlots(teams.map((t) => t.team) as unknown as Team[])
for (const t of teams) t.team.lines = buildPositionLines({ ...t.team, freeBytes: 0 } as unknown as Team, NHL94_SNES, t.team.lines.map((_, i) => i), empty).lines

// ------------------------------------------------------------------ structure and schedule
const confName = (id: string) => (confs.find((c) => c['League Id'] === LEAGUE && c['Conference Id'] === id)?.Name ?? leagueRow.Abbr).replace(/ Conference$/, '')
const divName = (cid: string, id: string) => (divs.find((d) => d['League Id'] === LEAGUE && d['Conference Id'] === cid && d['Division Id'] === id)?.Name ?? 'League').replace(/ Division$/, '')
for (const { ft, team } of teams) {
  team.league.conference = ft['Conference Id'] === '-1' ? leagueRow.Abbr : confName(ft['Conference Id'])
  const div = divs.find((d) => d['League Id'] === LEAGUE && d['Division Id'] === ft['Division Id'] && (ft['Conference Id'] === '-1' || d['Conference Id'] === ft['Conference Id']))
  team.league.division = div ? div.Name.replace(/ Division$/, '') : team.league.conference
}
// Rivals: today's, where both teams are in the league.
const keys = new Set(teams.map((t) => t.team.league.key))
for (const { team } of teams) { const r = now.get(team.league.key)?.league.rival ?? null; team.league.rival = r && keys.has(r) ? r : null }
const conferences: { name: string; divisions: string[] }[] = []
for (const { team } of teams) {
  let c = conferences.find((x) => x.name === team.league.conference)
  if (!c) conferences.push(c = { name: team.league.conference, divisions: [] })
  if (!c.divisions.includes(team.league.division)) c.divisions.push(team.league.division)
}
const keyById = new Map(teams.map(({ ft, team }) => [ft.TeamId, team.league.key]))
// FHM writes some dates unpadded (2009-4-9): padded here, or the days sort and compare wrong.
const isoDay = (x: string) => { const [y, m, d] = x.split(/[-/]/).map(Number); return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}` }
const games = regular.filter((g) => keyById.has(g.Home) && keyById.has(g.Away)).map((g) => ({ ...g, Date: isoDay(g.Date) })).sort((a, b) => a.Date.localeCompare(b.Date))
const perTeam = games.length ? Math.round((games.length * 2) / teams.length) : 82
const days = games.map((g) => g.Date)
// Games against each kind of opponent, as FHM scheduled them: the most common count and the range seen.
const where = new Map(teams.map(({ team }) => [team.league.key, team.league]))
const pairCount = new Map<string, number>()
for (const g of games) { const k = [keyById.get(g.Home)!, keyById.get(g.Away)!].sort().join('|'); pairCount.set(k, (pairCount.get(k) ?? 0) + 1) }
const byKind: Record<'division' | 'conference' | 'nonConference', number[]> = { division: [], conference: [], nonConference: [] }
const tk = teams.map(({ team }) => team.league.key)
for (let i = 0; i < tk.length; i++) for (let j = i + 1; j < tk.length; j++) {
  const a = where.get(tk[i])!, b = where.get(tk[j])!
  const kind = a.division === b.division && a.conference === b.conference ? 'division' : a.conference === b.conference ? 'conference' : 'nonConference'
  byKind[kind].push(pairCount.get([tk[i], tk[j]].sort().join('|')) ?? 0)
}
const mode = (xs: number[], d: number) => { if (!xs.length) return d; const c = new Map<number, number>(); for (const x of xs) c.set(x, (c.get(x) ?? 0) + 1); return [...c].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0][0] }
const perOpp = { division: mode(byKind.division, 4), conference: mode(byKind.conference, 3), nonConference: mode(byKind.nonConference, 2) }
const span = (xs: number[], d: number): [number, number] => xs.length ? [Math.min(...xs), Math.max(...xs)] : [d, d]
const range = games.length ? { division: span(byKind.division, perOpp.division), conference: span(byKind.conference, perOpp.conference), nonConference: span(byKind.nonConference, perOpp.nonConference) } : undefined
// The season's scoring, from the season before's stats in this league.
// (The latest season with stats: 2004-05 had none, for the lockout.)
let prev = startYear - 1
while (prev > startYear - 4 && !goalieStats.some((s) => s['League Id'] === LEAGUE && num(s.Year) === prev && num(s.SA) > 0)) prev--
const pg = goalieStats.filter((s) => s['League Id'] === LEAGUE && num(s.Year) === prev)
const ga = pg.reduce((s, x) => s + num(x.GA), 0), sa = pg.reduce((s, x) => s + num(x.SA), 0), gp = pg.reduce((s, x) => s + num(x.Min), 0) / 3600
const era = sa > 0 && gp > 0 ? { goals: +(ga / gp).toFixed(2), shots: +(sa / gp).toFixed(1), savePct: +(1 - ga / sa).toFixed(3) } : undefined
const name = nameArg ?? `${leagueRow.Abbr} ${SEASON}`
const structure = {
  file: 'NHL94 Franchise league structure', format: 1, name, season: SEASON, ...(era ? { era } : {}), conferences,
  schedule: {
    gamesPerTeam: perTeam, gamesPerOpponent: perOpp, ...(range ? { range } : {}), trimOrder: ['division'], addOrder: ['conference', 'division'],
    firstDay: days[0] ?? `${startYear}-10-07`, lastDay: days[days.length - 1] ?? `${startYear + 1}-04-10`, noGames: [],
  },
}
const schedule = {
  file: 'NHL94 Franchise schedule', format: 1, league: name, season: SEASON, seed: startYear + 1,
  teams: Object.fromEntries(teams.map(({ team }) => [team.league.key, `${team.names[0]} ${team.names[2]}`])),
  games: games.map((g, i) => ({ id: i + 1, date: g.Date, home: keyById.get(g.Home)!, away: keyById.get(g.Away)!, type: 'regular' })),
  notes: ['From the Franchise Hockey Manager export'],
}

// ------------------------------------------------------------------ prospects, free agents, draft
const entry = (p: Fhm) => { const bio = bioOf(p); const number = realNumber(p.m['First Name'], p.m['Last Name'], p.m['Date Of Birth'], ''); return { name: `${p.m['First Name']} ${p.m['Last Name']}`, role: p.role, attributes: attributesOf(p, nhlPools), pref: bio.position, bio, ...(number !== undefined ? { number } : {}) } }
const onRoster = new Set(teams.flatMap(({ team }) => team.players.map((pl) => String(pl.bio.fhmId))))
let prospects: Record<string, ReturnType<typeof entry>[]> = {}, freeAgents: ReturnType<typeof entry>[] = [], draftPool: ReturnType<typeof entry>[] = []
// Drafted in the draft at the end of this season (an export taken after it).
const thisDraft = (p: Fhm) => num(draftById.get(p.id)?.Year) === startYear + 1
if (LEAGUE === '0') {
  // A team's prospects (Sean 2026-11-23): players it holds the rights to or has signed who aren't on
  // its game roster (in the minors, junior, college, Europe, or the NHL roster's extras); its best 6
  // forwards, 4 defencemen and 2 goalies by potential. They can be called up in the app.
  for (const { ft, team } of teams) {
    const mine = people.filter((p) => !onRoster.has(p.id) && !thisDraft(p) && (p.m.TeamId === ft.TeamId || (!nhlTeamIds.has(p.m.TeamId) && (nhlRights.get(p.id) === ft.TeamId || p.m.FranchiseId === ft.TeamId))))
      .sort(rankPotential)
    const take = (role: Role, n: number) => mine.filter((p) => p.role === role).slice(0, n)
    prospects[team.league.key] = [...take('F', 6), ...take('D', 4), ...take('G', 2)].sort(rankPotential).map(entry)
  }
  // Free agents: 20 or older, on no NHL team, signed to none, its rights held by none; the best 100.
  // (A player drafted but not signed is a prospect: his rights are held.)
  freeAgents = people.filter((p) => p.age >= 20 && !nhlTeamIds.has(p.m.TeamId) && !nhlTeamIds.has(p.m.FranchiseId) && !nhlRights.has(p.id))
    .sort(rank).slice(0, 100).map(entry)
  // The draft: undrafted players 18 by September 15 of the draft year and under 20 when the season starts; the best 120 by potential.
  const draftDay = new Date(`${startYear + 1}-09-15`)
  // An export taken after the season's draft (2023-24, 2024-25: Sean 2026-12-04) has that draft's
  // picks drafted already: they're still the draft's, as if undrafted (not on an NHL roster).
  draftPool = people.filter((p) => thisDraft(p) ? !onRoster.has(p.id) : !draftById.has(p.id) && !nhlRights.has(p.id) && !nhlTeamIds.has(p.m.TeamId) && !nhlTeamIds.has(p.m.FranchiseId) && ageOn(p.m['Date Of Birth'], draftDay) >= 18 && p.age < 20)
    .sort(rankPotential).slice(0, 120).map(entry).map((e) => ({ ...e, bio: { ...e.bio, draft: null } }))
} else prospects = {}
// Draft picks: the next three drafts, each team owning its own. Three rounds (Sean 2026-11-22: NHL 94
// has only so many roster spots and there's no minor league), whatever the era's real draft had.
const DRAFT_ROUNDS = 3
const rounds = DRAFT_ROUNDS
const draftPicks = LEAGUE !== '0' ? [] : [1, 2, 3].flatMap((y) => Array.from({ length: rounds }, (_, r) => teams.map(({ team }) => ({ year: startYear + y, round: r + 1, team: team.league.key, owner: team.league.key }))).flat())

// ------------------------------------------------------------------ the files
const file = { ...base, name, teams: teams.map((t) => t.team), freeAgents: [], snesPictures: undefined, menuPalettes: {},
  franchise: { source: 'Franchise Hockey Manager', season: SEASON, league: leagueRow.Abbr, leagueName: leagueRow.Name, prospects, freeAgentPool: freeAgents, draftPool, draftPicks,
    lookFrom: teams.map((t) => `${baseTeams[t.team.league.look].names[0]} ${baseTeams[t.team.league.look].names[2]}`) } }
fs.mkdirSync(out, { recursive: true })
const slug = name.replace(/\s+/g, '_')
fs.writeFileSync(path.join(out, `${slug}_league.json`), JSON.stringify(file))
fs.writeFileSync(path.join(out, 'league_structure.json'), JSON.stringify(structure, null, 2))
fs.writeFileSync(path.join(out, 'schedule.json'), JSON.stringify(schedule))

// A report.
console.log(`${name}: ${teams.length} teams, ${games.length} games (${perTeam} each), era ${JSON.stringify(era)}`)
console.log('conferences', JSON.stringify(conferences))
// POOL_FOR_DRAFT=<year> DRAFT_POOL_OUT=<file> (Sean 2026-12-04): the draft pool of an earlier draft, from
// this (later) export, for a season whose own export doesn't have its class yet (2023-24, 2024-25):
// that draft's picks (wherever they play now) and the players eligible for it who went undrafted, the
// best 120 by potential, without their draft records. Their ratings are a year on from draft day.
if (process.env.POOL_FOR_DRAFT && process.env.DRAFT_POOL_OUT && LEAGUE === '0') {
  const Y = Number(process.env.POOL_FOR_DRAFT), day = new Date(`${Y}-09-15`)
  const pool = people.filter((p) => num(draftById.get(p.id)?.Year) === Y || (!draftById.has(p.id) && !nhlRights.has(p.id) && !onRoster.has(p.id) && ageOn(p.m['Date Of Birth'], day) >= 18 && ageOn(p.m['Date Of Birth'], new Date(`${Y - 1}-10-01`)) < 20))
    .sort(rankPotential).slice(0, 120).map(entry).map((e) => ({ ...e, bio: { ...e.bio, draft: null } }))
  fs.writeFileSync(process.env.DRAFT_POOL_OUT, JSON.stringify(pool))
  console.log(`draft ${Y} pool from this export: ${pool.length} (${pool.slice(0, 6).map((p) => p.name).join(', ')})`)
}
// LIVE_POOL_OUT=<file> (Sean 2026-12-09, for tools/live-rosters.ts): everyone today's NHL rosters might
// hold who isn't in the league file already: players on NHL or AHL teams, signed by or with rights held
// by an NHL team, and the best 1500 others by ability; 18 or older. Rated as the prospects are (the
// NHL's pools). tools/live-rosters-pool.ts puts point shares on them and keeps them in tools/data.
if (process.env.LIVE_POOL_OUT && LEAGUE === '0') {
  const ahl = new Set(teamsCsv.filter((t) => leagues.find((l) => l.LeagueId === t.LeagueId)?.Abbr === 'AHL').map((t) => t.TeamId))
  const old = people.filter((p) => p.age >= 18 && !onRoster.has(p.id))
  const near = old.filter((p) => nhlTeamIds.has(p.m.TeamId) || nhlTeamIds.has(p.m.FranchiseId) || nhlRights.has(p.id) || ahl.has(p.m.TeamId) || nhlTeamIds.has(contractById.get(p.id)?.Team ?? ''))
  const nearIds = new Set(near.map((p) => p.id))
  const rest = old.filter((p) => !nearIds.has(p.id)).sort(rank).slice(0, 1500)
  const pool = [...near, ...rest].map(entry)
  fs.writeFileSync(process.env.LIVE_POOL_OUT, JSON.stringify(pool))
  console.log(`live rosters pool: ${pool.length} players (${near.length} NHL/AHL-connected, ${rest.length} others)`)
}
console.log('prospects', Object.values(prospects).reduce((s, x) => s + x.length, 0), '| free agents', freeAgents.length, '| draft pool', draftPool.length, '| draft picks', draftPicks.length, `(${rounds} rounds)`)
if (notes.length) console.log('notes', notes.join('; '))
for (const { team } of teams.slice(0, 4)) {
  const top = team.players.slice(3, 6).map((pl) => `${pl.name} [${pl.attributes.join('')}] ovr ${overallRating(pl.attributes, false, NHL94_SNES)}`)
  console.log(`${team.league.key} ${team.names[0]} ${team.names[2]} (place ${baseTeams[team.league.look].league.key}${team.league.borrowed ? ', borrowed' : ''}) G${team.goalieNibbles.filter(Boolean).length} F${team.forwards} D${team.defense} | ${top.join(' | ')}`)
}

// ------------------------------------------------------------------ World Juniors pool (Sean 2026-11-30)
// WJC_OUT=<file>: every World Junior country's players born in the eligible years for the tournament
// ending in January after this season starts (15 to 20 in that year), the best by potential for each
// country, birth year and role (future tournaments use the younger ones), rated on this league's curve
// (run with the NCAA, 14: "their FHM stats on the NCAA ratings curve"). The app builds each country's
// roster from these and the league's own players.
// WJC_ALL_OUT=<file> (Sean 2026-12-30, for tools/wjc-rosters.ts): everyone born in those years who could
// be on a real World Juniors roster, on an NHL team or not, any nationality, rated the same way.
if (process.env.WJC_ALL_OUT) {
  const ends = startYear + 1
  const all = people.filter((p) => { const y = Number(p.m['Date Of Birth'].slice(0, 4)); return y >= ends - 20 && y <= ends - 15 })
  fs.writeFileSync(process.env.WJC_ALL_OUT, JSON.stringify(all.map((p) => {
    const bio = bioOf(p)
    return { name: `${p.m['First Name']} ${p.m['Last Name']}`, role: p.role, attributes: attributesOf(p, pools), pref: bio.position,
      bio: { fhmId: bio.fhmId, first: bio.first, last: bio.last, born: bio.born, age: bio.age, height: bio.height, weight: bio.weight, birthplace: bio.birthplace,
        nationality: bio.nationality, nationality2: bio.nationality2, shoots: bio.shoots, position: bio.position, potential: bio.potential, potentialGrade: bio.potentialGrade,
        ability: bio.ability, team: bio.team, league: bio.league, draft: bio.draft, career: bio.career } }
  })))
  console.log(`World Juniors ages, everyone: ${all.length} players`)
}
if (process.env.WJC_OUT) {
  const COUNTRIES = ['Sweden', 'Finland', 'United States', 'Slovakia', 'Germany', 'Canada', 'Czechia', 'Switzerland', 'Latvia', 'Norway',
    'Denmark', 'Russia', 'Austria', 'Ukraine', 'Hungary', 'Kazakhstan', 'Slovenia', 'Belarus']
  const ends = startYear + 1, PER = { F: 12, D: 7, G: 3 } as const
  const out: ReturnType<typeof entryWjc>[] = []
  function entryWjc(p: Fhm) {
    const bio = bioOf(p)
    return { name: `${p.m['First Name']} ${p.m['Last Name']}`, role: p.role, attributes: attributesOf(p, pools), pref: bio.position,
      bio: { fhmId: bio.fhmId, first: bio.first, last: bio.last, born: bio.born, age: bio.age, height: bio.height, weight: bio.weight, birthplace: bio.birthplace,
        nationality: bio.nationality, nationality2: bio.nationality2, shoots: bio.shoots, position: bio.position, potential: bio.potential, potentialGrade: bio.potentialGrade,
        ability: bio.ability, team: bio.team, league: bio.league, draft: bio.draft, career: bio.career } }
  }
  for (const c of COUNTRIES) {
    for (let y = ends - 20; y <= ends - 15; y++) {
      // Not a player on an NHL roster (Sean 2026-11-30).
      const born = people.filter((p) => p.m.Nationality_One === c && Number(p.m['Date Of Birth'].slice(0, 4)) === y && !nhlTeamIds.has(p.m.TeamId))
      // The best by potential and the best now (ability), each role.
      for (const role of ['F', 'D', 'G'] as const) {
        const mine = born.filter((p) => p.role === role), n = PER[role] * (y >= ends - 16 ? 1 : 2)
        const keep = new Set([...mine.slice().sort(rankPotential).slice(0, n), ...mine.slice().sort(rank).slice(0, n)])
        out.push(...[...keep].map(entryWjc))
      }
    }
  }
  fs.writeFileSync(process.env.WJC_OUT, JSON.stringify({ file: 'NHL94 Franchise World Juniors pool', format: 1, season: SEASON, tournamentEnds: ends, curve: leagueRow.Abbr, players: out }))
  console.log(`World Juniors pool: ${out.length} players`)
}

// ------------------------------------------------------------------ fictional player pools (Sean 2026-12-01)
// POOL_OUT=<file>: this season's newcomers to the league, rated on its curve, for fictional players to
// be made from: NHL (0) rookies (fewer than 25 NHL games before), NCAA (14) freshmen (no NCAA games
// before). With NHL, also every NHL-drafted player of draft age (17 to 19) on the NHL curve, so a
// rookie can be matched to what he was at draft age (tools/fictional-pools.py joins the seasons).
if (process.env.POOL_OUT) {
  const lineYears = (p: Fhm) => ((p.role === 'G' ? goalieBy.get(p.id) : statsBy.get(p.id)) ?? []).filter((l) => l.year < startYear)
  const entry = (p: Fhm, on: typeof pools) => {
    const d = draftById.get(p.id)
    return { fhmId: Number(p.id), first: p.m['First Name'], last: p.m['Last Name'], nationality: p.m.Nationality_One, city: p.m.Birthcity, state: p.m.Birthstate || undefined,
      born: p.m['Date Of Birth'], age: p.age, height: num(p.m.Height), weight: num(p.m.Weight), shoots: p.m.Hand === 'Right' ? 'R' : 'L', position: p.pos, role: p.role,
      attributes: attributesOf(p, on), ability: p.ability, potential: p.potential, season: SEASON,
      draft: d ? { year: num(d.Year), round: num(d.Round), overall: num(d.Overall), team: teamById.get(d.Team)?.Abbr ?? null } : null }
  }
  const here = people.filter((p) => teamById.get(p.m.TeamId)?.LeagueId === LEAGUE)
  const newcomers = LEAGUE === '0'
    ? here.filter((p) => lineYears(p).filter((l) => l.league === '0').reduce((s, l) => s + l.gp, 0) < 25)
    : here.filter((p) => !lineYears(p).some((l) => l.league === LEAGUE && l.gp > 0))
  const draftAge = LEAGUE === '0' ? people.filter((p) => draftById.has(p.id) && p.age >= 17 && p.age <= 19 && !nhlTeamIds.has(p.m.TeamId)).map((p) => entry(p, pools)) : []
  fs.writeFileSync(process.env.POOL_OUT, JSON.stringify({ season: SEASON, league: leagueRow.Abbr, newcomers: newcomers.map((p) => entry(p, pools)), draftAge }))
  console.log(`Pool: ${newcomers.length} newcomers, ${draftAge.length} at draft age`)
}
