// The NCAA's school grades, state and rivals (Sean 2026-11-25), into the NCAA league file in place:
//   tsx tools/ncaa-school-ratings.ts [league.json] [schools.csv] [conferences.csv]
// Schools: Key,School,Conference,Rival 1,Rival 2,Rival 3,State,[Recruiting Strategy,]NHL Potential,Tradition,Facilities,[Campus Lifestyle,Arena Atmosphere,NIL Opportunities,]Academics
// (rivals by school name). Conferences: Conference,Conference Prestige. Grades as letters (B+, C-).
// Rerun after regenerating the NCAA season from FHM.
import fs from 'node:fs'
import { gradeValue, RECRUITING_STRATEGIES } from '../src/franchise/grades'
const [file = 'public/presets/ncaa-2026-27/league.json', schools = 'tools/ncaa-school-ratings.csv', confs = 'tools/ncaa-conference-prestige.csv'] = process.argv.slice(2)
const csv = (f: string) => fs.readFileSync(f, 'utf8').replace(/^﻿/, '').split(/\r?\n/).filter((l) => l.trim()).map((l) => {
  const out: string[] = []; let cur = '', q = false
  for (const ch of l) { if (ch === '"') q = !q; else if (ch === ',' && !q) { out.push(cur); cur = '' } else cur += ch }
  return [...out, cur].map((s) => s.trim())
})
const lg = JSON.parse(fs.readFileSync(file, 'utf8'))
const plain = (s: string) => s.toLowerCase().replace(/[^a-z]/g, '')
const byName = new Map<string, any>()
for (const t of lg.teams) for (const n of [t.names[0], t.league.key]) byName.set(plain(n), t)
const ALIASES: Record<string, string> = { umass: 'UMA', massachusetts: 'UMA' }
const find = (s: string) => byName.get(plain(s)) ?? lg.teams.find((t: any) => t.league.key === ALIASES[plain(s)])
const grade = (s: string, what: string) => { const v = gradeValue(s); if (v === undefined) throw new Error(`${what}: "${s}" isn't a grade`); return v }
const [head, ...rows] = csv(schools)
const col = (name: string) => { const i = head.indexOf(name); if (i < 0) throw new Error(`no ${name} column`); return i }
// Recruiting Strategy (Sean 2026-12-03): Big Game Hunter, Balanced or Experience Focused (blank: Balanced).
const strategy = (s: string, what: string) => {
  if (!s) return undefined
  const k = RECRUITING_STRATEGIES.find((x) => plain(x) === plain(s) || plain(x).startsWith(plain(s)))
  if (!k) throw new Error(`${what}: "${s}" isn't a recruiting strategy (${RECRUITING_STRATEGIES.join(', ')})`)
  return k
}
let n = 0
for (const r of rows) {
  const t = lg.teams.find((x: any) => x.league.key === r[col('Key')])
  if (!t) { console.warn(`no team ${r[col('Key')]}`); continue }
  const rivals = ['Rival 1', 'Rival 2', 'Rival 3'].map((c) => r[col(c)]).filter(Boolean).map((s) => {
    const x = find(s); if (!x) throw new Error(`${r[1]}: rival "${s}" isn't a team`); return x.league.key as string
  })
  t.league.state = r[col('State')] || undefined
  t.league.rivals = rivals
  t.league.rival = rivals[0] ?? null
  const opt = (name: string) => (head.includes(name) && r[col(name)] ? grade(r[col(name)], r[1]) : undefined)
  t.league.school = { nhlPotential: grade(r[col('NHL Potential')], r[1]), tradition: grade(r[col('Tradition')], r[1]), facilities: grade(r[col('Facilities')], r[1]), academics: grade(r[col('Academics')], r[1]),
    campusLifestyle: opt('Campus Lifestyle'), arenaAtmosphere: opt('Arena Atmosphere'), nilOpportunities: opt('NIL Opportunities'),
    sat25: head.includes('SAT 25th') && r[col('SAT 25th')] ? Number(r[col('SAT 25th')]) : undefined,
    usOnly: head.includes('US Only') && /^y/i.test(r[col('US Only')] ?? '') ? true : undefined,
    recruitingStrategy: strategy(head.includes('Recruiting Strategy') ? r[col('Recruiting Strategy')] : '', r[1]) }
  n++
}
// The league file's teams say FHM's long name; the league structure says CCHA: kept under both.
const CONF_ALIASES: Record<string, string> = { CCHA: 'Central Collegiate Hockey Association' }
const prestige: Record<string, number> = {}
for (const [c, g] of csv(confs).slice(1)) if (g) { prestige[c] = grade(g, c); if (CONF_ALIASES[c]) prestige[CONF_ALIASES[c]] = prestige[c] }
lg.franchise.conferencePrestige = prestige
fs.writeFileSync(file, JSON.stringify(lg))
console.log(`${n} schools, ${Object.keys(prestige).length} conferences`)
