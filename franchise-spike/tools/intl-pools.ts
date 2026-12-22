// International pools (Sean 2026-12-15): for each season's FHM export, the best players of each hockey
// country who aren't on an NHL roster (the Soviet league's, Europe's, the WHA's, juniors), rated on
// the NHL's curve as the league files' players are (tools/fhm-season.ts). The app builds national
// teams for the NHL's international tournaments (src/franchise/intl.ts) from the league's own players
// and these.
//
// Usage: tsx tools/intl-pools.ts <FHM Season Exports folder> <out folder> [first year] [last year]
//   Each season with a historic tournament also gets every player of its real rosters (intl-rosters.ts)
//   who isn't on an NHL roster, whatever his rank (Sean 2026-12-21: the original rosters).
//   Writes <out>/<season>.json ("1987-88.json") for each export found, and <out>/index.json.
import fs from 'node:fs'
import path from 'node:path'
import { HISTORIC, nationOf } from '../src/franchise/intl'
import { realRoster, matchNames } from '../src/franchise/intl-rosters'

const [root, out, firstArg, lastArg] = process.argv.slice(2)
const CURVES: Record<'F' | 'D' | 'G', Record<number, number[]>> = JSON.parse(fs.readFileSync(new URL('./nhl94-curves.json', import.meta.url), 'utf8'))
// FHM's nationalities the tournaments' countries take players from (intl.ts NATIONS).
const NATIONALITIES = ['Canada', 'United States', 'Russia', 'Ukraine', 'Belarus', 'Latvia', 'Lithuania', 'Estonia', 'Kazakhstan', 'Czechia', 'Slovakia',
  'Sweden', 'Finland', 'Germany', 'Switzerland', 'Norway', 'Denmark', 'Austria', 'Italy', 'France', 'Slovenia', 'Japan', 'Poland', 'Hungary',
  'England', 'Scotland', 'Wales', 'Northern Ireland', 'Romania', 'Netherlands']
// Per country and role, the best this many by ability (a 23-man roster: 13 F, 7 D, 3 G) and, for the
// small nations, enough to fill one with none from the NHL.
const PER = { F: 16, D: 9, G: 4 }

function csv(dir: string, file: string): Record<string, string>[] {
  const p = path.join(dir, file)
  if (!fs.existsSync(p)) return []
  const bytes = fs.readFileSync(p)
  let text: string
  try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes) } catch { text = new TextDecoder('windows-1252').decode(bytes) }
  const lines = text.replace(/^﻿/, '').split(/\r?\n/).filter(Boolean)
  const head = lines[0].split(';')
  return lines.slice(1).map((l) => { const v = l.split(';'); const o: Record<string, string> = {}; head.forEach((h, i) => (o[h] = v[i] ?? '')); return o })
}
const num = (s: string | undefined) => (s === undefined || s === '' ? NaN : Number(s))
const ageOn = (dob: string, on: Date) => { const d = new Date(dob); let a = on.getFullYear() - d.getFullYear(); if (on.getMonth() < d.getMonth() || (on.getMonth() === d.getMonth() && on.getDate() < d.getDate())) a--; return a }
const pad = (d: string) => d.replace(/^(\d{4})-(\d{1,2})-(\d{1,2})$/, (_, y, m, dd) => `${y}-${m.padStart(2, '0')}-${dd.padStart(2, '0')}`)

type Role = 'F' | 'D' | 'G'
interface Fhm { id: string; m: Record<string, string>; r: Record<string, string>; role: Role; pos: string; ability: number; potential: number; age: number }
const POS = ['G', 'LD', 'RD', 'LW', 'C', 'RW']
const SKATER_SOURCE: Record<number, string[]> = { 1: ['Agility'], 2: ['Speed'], 3: ['Offensive Read'], 4: ['Defensive Read'], 5: ['Shooting Range'], 6: ['Checking'], 8: ['Puck Handling'], 9: ['Shooting Accuracy'], 10: ['Stamina'], 12: ['Passing'], 13: ['Aggression'] }
const GOALIE_SOURCE: Record<number, string[]> = { 1: ['Recovery', 'Reflexes'], 2: ['G Skating'], 3: ['G Passing'], 4: ['G Positioning'], 5: ['Rebound'], 10: ['Blocker'], 11: ['Blocker'], 12: ['Glove'], 13: ['Glove'] }
const FAMILY: Record<string, string> = {
  Agility: 'Skating', Speed: 'Skating', 'Offensive Read': 'Hockey Sense', 'Defensive Read': 'Defending', 'Shooting Range': 'Shooting',
  'Shooting Accuracy': 'Shooting', Checking: 'Physicality', 'Puck Handling': 'Playmaking', Passing: 'Playmaking', Stamina: 'Conditioning',
  Aggression: 'Physicality', Fighting: 'Strength', Recovery: 'Goalie Technique', Reflexes: 'Goalie Technique', 'G Skating': 'Goalie Technique',
  'G Passing': 'Goalie Technique', 'G Positioning': 'Goalie Overall Positioning', Rebound: 'Goalie Technique', Blocker: 'Goalie Technique', Glove: 'Goalie Technique',
}
const valueOf = (p: Fhm, cols: string[]) => cols.reduce((s, c) => s + num(p.r[c]) + (num(p.r[FAMILY[c]]) || 0) / 100 + (p.ability || 0) / 10000, 0)
// Shooting bias without the stats (not read here): shooting over playmaking.
const shooter = (p: Fhm) => num(p.r.Shooting) - num(p.r.Playmaking) + (num(p.r['Shooting Accuracy']) - num(p.r.Passing)) / 20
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
function onCurve(share: number, counts: number[]) {
  const total = counts.reduce((a, b) => a + b, 0)
  let cum = 0
  for (let k = 0; k < counts.length; k++) { cum += counts[k] / total; if (share < cum - 1e-9) return k }
  return counts.length - 1
}
type Pools = Record<Role, Record<string, Pool>>
function poolsOf(members: Fhm[]): Pools {
  const o = { F: {}, D: {}, G: {} } as Pools
  for (const role of ['F', 'D', 'G'] as const) {
    const ps = members.filter((p) => p.role === role)
    const src = role === 'G' ? GOALIE_SOURCE : SKATER_SOURCE
    for (const cols of Object.values(src)) o[role][cols.join('+')] = new Pool(ps.map((p) => valueOf(p, cols)))
    o[role].Fighting = new Pool(ps.map((p) => valueOf(p, ['Fighting'])))
    o[role].share = new Pool(ps.map(shooter))
  }
  return o
}
const weightStep = (lbs: number) => Math.max(0, Math.min(15, Math.round((lbs - 140) / 8)))
function attributesOf(p: Fhm, pools: Pools): number[] {
  const role = p.role, curve = CURVES[role], pool = pools[role]
  const at = new Array(14).fill(0)
  const right = p.m.Hand === 'Right' ? 1 : 0
  if (role === 'G') {
    for (const [i, cols] of Object.entries(GOALIE_SOURCE)) at[+i] = onCurve(pool[cols.join('+')].share(valueOf(p, cols)), curve[+i])
    at[0] = weightStep(num(p.m.Weight)); at[7] = right
    return at
  }
  for (const [i, cols] of Object.entries(SKATER_SOURCE)) at[+i] = onCurve(pool[cols.join('+')].share(valueOf(p, cols)), curve[+i])
  at[0] = weightStep(num(p.m.Weight))
  at[7] = (onCurve(pool.Fighting.share(valueOf(p, ['Fighting'])), curve[7]) << 1) | right
  at[11] = onCurve(pool.share.share(shooter(p)), curve[11])
  return at
}

const seasons = fs.readdirSync(root).filter((d) => /^\d{4}-\d{4}\.lg$/.test(d)).sort()
  .filter((d) => { const y = Number(d.slice(0, 4)); return (!firstArg || y >= Number(firstArg)) && (!lastArg || y <= Number(lastArg)) })
fs.mkdirSync(out, { recursive: true })
const index: string[] = fs.existsSync(path.join(out, 'index.json')) ? JSON.parse(fs.readFileSync(path.join(out, 'index.json'), 'utf8')).seasons : []
for (const d of seasons) {
  const dir = path.join(root, d), y = Number(d.slice(0, 4))
  const SEASON = `${y}-${String(y + 1).slice(2)}`
  const leagues = csv(dir, 'league_data.csv'), teams = csv(dir, 'team_data.csv'), master = csv(dir, 'player_master.csv'), ratings = csv(dir, 'player_ratings.csv')
  if (!master.length || !ratings.length) { console.log(`${SEASON}: no players`); continue }
  const AS_OF = new Date(`${y}-10-01`)
  const teamById = new Map(teams.map((t) => [t.TeamId, t]))
  const nhl = new Set(teams.filter((t) => t.LeagueId === '0').map((t) => t.TeamId))
  const ratingById = new Map(ratings.map((r) => [r.PlayerId, r]))
  const people: Fhm[] = []
  for (const m of master) {
    if (m.Retired !== '0') continue
    const r = ratingById.get(m.PlayerId)
    if (!r) continue
    const pos = POS.reduce((a, b) => (num(r[b]) > num(r[a]) ? b : a), 'C')
    const role: Role = pos === 'G' ? 'G' : pos === 'LD' || pos === 'RD' ? 'D' : 'F'
    people.push({ id: m.PlayerId, m, r, role, pos, ability: num(r.Ability), potential: num(r.Potential), age: ageOn(m['Date Of Birth'], AS_OF) })
  }
  // Rated against the NHL's players, as the league files' prospects and free agents are.
  const nhlPeople = people.filter((p) => nhl.has(p.m.TeamId))
  if (nhlPeople.length < 30) { console.log(`${SEASON}: no NHL`); continue }
  const pools = poolsOf(nhlPeople)
  const rank = (a: Fhm, b: Fhm) => b.ability - a.ability || b.potential - a.potential
  const outside = people.filter((p) => !nhl.has(p.m.TeamId) && p.age >= 17 && p.age <= 40)
  const players: unknown[] = []
  for (const nat of NATIONALITIES) {
    const mine = outside.filter((p) => p.m.Nationality_One === nat)
    for (const role of ['F', 'D', 'G'] as const) {
      for (const p of mine.filter((x) => x.role === role).sort(rank).slice(0, PER[role])) {
        const t = teamById.get(p.m.TeamId)
        players.push({
          name: `${p.m['First Name']} ${p.m['Last Name']}`, role, attributes: attributesOf(p, pools), pref: p.pos,
          bio: { fhmId: Number(p.id), first: p.m['First Name'], last: p.m['Last Name'], born: pad(p.m['Date Of Birth']), age: p.age, height: num(p.m.Height), weight: num(p.m.Weight),
            nationality: nat, nationality2: p.m.Nationality_Two || undefined, shoots: p.m.Hand === 'Right' ? 'R' : 'L', position: p.pos, ability: p.ability, potential: p.potential,
            team: t?.Abbr ?? null, league: leagues.find((l) => l.LeagueId === t?.LeagueId)?.Abbr ?? null },
        })
      }
    }
  }
  // The real rosters' players from outside the NHL (any age or rank), each once.
  const have = new Set(players.map((p) => (p as { bio: { fhmId: number } }).bio.fhmId))
  const seasonOf = (e: typeof HISTORIC[number]) => (e.slot === 'pre' ? e.year : e.year - 1)
  let real = 0, missed: string[] = []
  const named = people.map((p) => ({ name: `${p.m['First Name']} ${p.m['Last Name']}`, bio: { first: p.m['First Name'], last: p.m['Last Name'], nick: p.m['Nick Name'] || undefined }, p }))
  for (const e of HISTORIC.filter((x) => seasonOf(x) === y)) {
    for (const code of e.groups.flat()) {
      const r = realRoster(e.id, code)
      if (!r) continue
      const names = [...r.G, ...r.D, ...r.F], fhm = nationOf(code).fhm
      const found = matchNames(names, named, (x) => [x.p.m.Nationality_One, x.p.m.Nationality_Two, x.p.m.Nationality_Three].some((n) => fhm.includes(n)))
      found.forEach((x, i) => {
        if (!x) { missed.push(`${e.id} ${code} ${names[i]}`); return }
        const p = x.p
        if (nhl.has(p.m.TeamId) || have.has(Number(p.id))) return
        have.add(Number(p.id)); real++
        const t = teamById.get(p.m.TeamId)
        players.push({
          name: x.name, role: p.role, attributes: attributesOf(p, pools), pref: p.pos,
          bio: { fhmId: Number(p.id), first: p.m['First Name'], last: p.m['Last Name'], nick: p.m['Nick Name'] || undefined, born: pad(p.m['Date Of Birth']), age: p.age, height: num(p.m.Height), weight: num(p.m.Weight),
            nationality: p.m.Nationality_One, nationality2: p.m.Nationality_Two || undefined, shoots: p.m.Hand === 'Right' ? 'R' : 'L', position: p.pos, ability: p.ability, potential: p.potential,
            team: t?.Abbr ?? null, league: leagues.find((l) => l.LeagueId === t?.LeagueId)?.Abbr ?? null, real: true },
        })
      })
    }
  }
  if (real || missed.length) console.log(`${SEASON}: ${real} real-roster players added; not in the export: ${missed.length}${missed.length ? ` (${missed.join(', ')})` : ''}`)
  fs.writeFileSync(path.join(out, `${SEASON}.json`), JSON.stringify({ file: 'NHL94 Franchise international pool', format: 1, season: SEASON, players }))
  if (!index.includes(SEASON)) index.push(SEASON)
  console.log(`${SEASON}: ${players.length} players`)
}
fs.writeFileSync(path.join(out, 'index.json'), JSON.stringify({ seasons: index.sort() }))
