// Potential from real careers (Sean 2026-12-03). For a player we've seen at 28 or older in any FHM
// export (his prime: we know what he became), his potential is his real peak: the best FHM Ability he
// ever had, across every season's export up to 2026-27 (found by name and date of birth, since FHM's
// ids change from export to export). Players never seen at 28 keep FHM's potential.
// Writes each NHL preset's league.json: bio.potential / potentialGrade, FHM's own kept as
// bio.fhmPotential. Usage: tsx tools/real-potential.ts [folder of FHM .lg exports]
import fs from 'node:fs'
import path from 'node:path'
const root = process.argv[2] ?? '/root/fhm'
const PRIME_SEEN = 28
const POTENTIAL: Record<string, string> = { '5': 'S+', '4.5': 'S', '4': 'A', '3.5': 'B', '3': 'C', '2.5': 'D', '2': 'E', '1.5': 'F', '1': 'F-', '0.5': 'F-' }
const grade = (s: number) => POTENTIAL[String(s)] ?? (s > 5 ? 'S+' : 'F-')

function read(file: string): string[][] {
  if (!fs.existsSync(file)) return []
  const b = fs.readFileSync(file)
  let t: string
  try { t = new TextDecoder('utf-8', { fatal: true }).decode(b) } catch { t = new TextDecoder('windows-1252').decode(b) }
  return t.replace(/^﻿/, '').split(/\r?\n/).filter(Boolean).map((l) => l.split(';'))
}
const dob = (s: string) => { const [y, m, d] = s.split(/[-/]/).map(Number); return `${y}-${m}-${d}` }
const key = (first: string, last: string, born: string) => `${first.trim().toLowerCase()}|${last.trim().toLowerCase()}|${dob(born)}`

// Every export: each player's ability that season and his age then.
const peak = new Map<string, { ability: number; oldest: number }>()
for (const d of fs.readdirSync(root).filter((x) => /^\d{4}-\d{4}\.lg$/.test(x)).sort()) {
  const y = Number(d.slice(0, 4))
  const master = read(path.join(root, d, 'player_master.csv')), ratings = read(path.join(root, d, 'player_ratings.csv'))
  if (!master.length || !ratings.length) continue
  const mh = master[0], rh = ratings[0]
  const fi = mh.indexOf('First Name'), li = mh.indexOf('Last Name'), bi = mh.indexOf('Date Of Birth'), ai = rh.indexOf('Ability')
  const ability = new Map(ratings.slice(1).map((r) => [r[0], Number(r[ai])]))
  for (const m of master.slice(1)) {
    const a = ability.get(m[0]), born = m[bi]
    if (a === undefined || !born) continue
    const k = key(m[fi], m[li], born), age = y - Number(born.split(/[-/]/)[0]) // age in the season's first year
    const p = peak.get(k)
    if (!p) peak.set(k, { ability: a, oldest: age })
    else { p.ability = Math.max(p.ability, a); p.oldest = Math.max(p.oldest, age) }
  }
}
console.log('players indexed', peak.size)

for (const d of fs.readdirSync('public/presets').filter((x) => /^nhl-\d{4}-\d{2}$/.test(x)).sort()) {
  const file = path.join('public/presets', d, 'league.json')
  const l = JSON.parse(fs.readFileSync(file, 'utf8'))
  if (!l.franchise?.prospects) continue
  let changed = 0, up = 0, down = 0, n = 0
  const fix = (p: any) => {
    const b = p.bio
    if (!b?.born || !b.first || !b.last) return
    const real = peak.get(key(b.first, b.last, b.born))
    const fhm = b.fhmPotential ?? b.potential
    if (!real || real.oldest < PRIME_SEEN) { if (b.fhmPotential !== undefined) { b.potential = b.fhmPotential; b.potentialGrade = grade(b.potential); delete b.fhmPotential } return }
    n++
    b.fhmPotential = fhm
    b.potential = real.ability
    b.potentialGrade = grade(real.ability)
    if (real.ability !== fhm) { changed++; if (real.ability > fhm) up++; else down++ }
  }
  for (const t of l.teams) for (const p of t.players) fix(p)
  for (const list of Object.values(l.franchise.prospects) as any[][]) for (const p of list) fix(p)
  for (const p of l.franchise.freeAgentPool ?? []) fix(p)
  for (const p of l.franchise.draftPool ?? []) fix(p)
  fs.writeFileSync(file, JSON.stringify(l))
  console.log(`${d}: ${n} seen at ${PRIME_SEEN}+, ${changed} changed (${up} up, ${down} down)`)
}
