// NCAA jersey numbers (Sean 2026-11-24: real 2026-27 rosters, "Player Name,Team,Jersey #"):
//   tsx tools/ncaa-numbers.ts <league.json> [numbers.csv]
// Writes each player's number into the NCAA league file in place (matched by team, then full name,
// accents ignored, else a last name only one CSV player on the team has). A player not on the CSV
// keeps his number unless a listed teammate has it (or it is past 99); then he gets a free one
// (goalies 30-39 first).
// Rerun after regenerating the NCAA season from FHM.
import fs from 'node:fs'
const [file, csvFile = 'tools/ncaa-jersey-numbers-2026-27.csv'] = process.argv.slice(2)
// Numbers are kept as the game keeps them: BCD (#27 is 0x27).
const bcd = (n: number) => parseInt(String(n), 16)
const isBcd = (j: number) => j >= 0 && j <= 0x99 && (j & 15) <= 9
const plain = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z]/g, '')
const rows = fs.readFileSync(csvFile, 'utf8').replace(/^﻿/, '').split(/\r?\n/).slice(1).filter(Boolean).map((l) => {
  const parts = l.split(','); const num = parts.pop()!, team = parts.pop()!
  return { name: parts.join(','), team, num: Number(num) }
})
const lg = JSON.parse(fs.readFileSync(file, 'utf8'))
const names = JSON.parse(fs.readFileSync('tools/ncaa-names.json', 'utf8')).teams as Record<string, { name: string; abbr: string }>
const ALIASES: Record<string, string> = { 'Army West Point': 'Army' }
const teamFor = (csvTeam: string) => {
  const want = plain(ALIASES[csvTeam] ?? csvTeam)
  return lg.teams.find((t: any) => [t.names[0], t.names[1], t.league.key].some((n: string) => plain(n) === want))
    ?? lg.teams.find((t: any) => Object.entries(names).some(([fhm, v]) => plain(fhm) === want && (t.league.key === v.abbr || t.names[0] === v.name)))
}
const byTeam = new Map<any, typeof rows>()
const lost = new Set<string>()
for (const r of rows) { const t = teamFor(r.team); if (!t) { lost.add(r.team); continue } byTeam.set(t, [...(byTeam.get(t) ?? []), r]) }
let numbered = 0, renumbered = 0
const missing: string[] = []
for (const [t, rs] of byTeam) {
  const full = new Map(rs.map((r) => [plain(r.name), r]))
  const last = new Map<string, typeof rows>()
  for (const r of rs) { const k = plain(r.name.split(' ').at(-1)!); last.set(k, [...(last.get(k) ?? []), r]) }
  const taken = new Set<number>(), unlisted: any[] = []
  for (const p of t.players) {
    let r = full.get(plain(p.name))
    if (!r) { const c = last.get(plain(p.bio?.last ?? p.name.split(' ').at(-1))); if (c?.length === 1) r = c[0] }
    if (r && Number.isInteger(r.num)) { p.jersey = bcd(r.num); taken.add(p.jersey); numbered++ } else unlisted.push(p)
  }
  for (const p of unlisted) {
    missing.push(`${t.league.key} ${p.name} #${p.jersey.toString(16)}`)
    if (isBcd(p.jersey) && !taken.has(p.jersey)) { taken.add(p.jersey); continue }
    const goalie = p.pref === 'G'
    const free = [...(goalie ? [30, 31, 35, 33, 34, 37, 39, 1] : []), ...Array.from({ length: 97 }, (_, i) => i + 2)].map(bcd).find((n) => !taken.has(n))!
    p.jersey = free; taken.add(free); renumbered++
  }
}
fs.writeFileSync(file, JSON.stringify(lg))
console.log(`${numbered} players numbered from the CSV; ${missing.length} not on it (${renumbered} given a free number):`, missing.join(', '))
if (lost.size) console.log('CSV teams not in the league:', [...lost].join(', '))
