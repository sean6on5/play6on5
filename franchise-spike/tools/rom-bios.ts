// Bios for the ROM league (nhl-2025-26), which had none (Sean 2026-12-04: it needs real contracts too):
// each ROM player gets the bio of the same player in the league fhm-season.ts makes from FHM's
// 2025-26 export (made to a scratch folder first), matched by name on the same team, else by a name
// only one player has. The ROM's ratings and names stay. Then run tools/real-contracts.ts.
// Usage: tsx tools/rom-bios.ts <the FHM-made league file>
import fs from 'node:fs'
const file = 'public/presets/nhl-2025-26/league.json'
const rom = JSON.parse(fs.readFileSync(file, 'utf8')), fhm = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'))
const norm = (n: string) => n.normalize('NFKD').replace(/[^\x00-\x7f]/g, '').toLowerCase().replace(/[^a-z]/g, '')
const byName = new Map<string, { team: number; p: any }[]>()
fhm.teams.forEach((t: any, i: number) => t.players.forEach((p: any) => { const k = norm(p.name); byName.set(k, [...(byName.get(k) ?? []), { team: i, p }]) }))
let hit = 0, n = 0; const miss: string[] = []
rom.teams.forEach((t: any, i: number) => t.players.forEach((p: any) => {
  n++
  const xs = byName.get(norm(p.name)) ?? [], m = xs.find((x) => x.team === i) ?? (xs.length === 1 ? xs[0] : undefined)
  if (m?.p.bio) { p.bio = m.p.bio; hit++ } else if (miss.length < 30) miss.push(p.name)
}))
// The rest (not on an FHM NHL roster that season, or a shortened name like "U. Luukkonen"): the same
// player in the 2026-27 preset (rosters, prospects, free agents), a year younger, without his
// 2026-27 contract (real-contracts.ts gives him his 2025-26 one when the dataset has it).
const next = JSON.parse(fs.readFileSync('public/presets/nhl-2026-27/league.json', 'utf8'))
const later = new Map<string, any[]>()
const short = (n: string) => { const w = n.normalize('NFKD').replace(/[^\x00-\x7f]/g, '').toLowerCase().replace(/[^a-z .]/g, '').trim().split(/\s+/); return w.length > 1 ? `${w[0][0]}.${w[w.length - 1]}` : w[0] }
const addLater = (p: any) => { if (!p.bio) return; for (const k of [norm(p.name), short(p.name)]) later.set(k, [...(later.get(k) ?? []), p]) }
for (const t of next.teams) t.players.forEach(addLater)
for (const list of Object.values(next.franchise?.prospects ?? {}) as any[][]) list.forEach(addLater)
;(next.franchise?.freeAgentPool ?? []).forEach(addLater)
let late = 0; const still: string[] = []
for (const t of rom.teams) for (const p of t.players) {
  if (p.bio) continue
  const xs = later.get(norm(p.name)) ?? later.get(short(p.name)) ?? []
  if (xs.length !== 1) { still.push(p.name); continue }
  const b = JSON.parse(JSON.stringify(xs[0].bio))
  if (typeof b.age === 'number') b.age -= 1
  b.contract = null
  p.bio = b; late++
}
console.log(`${late} more from 2026-27; still none: ${still.length} (${still.slice(0, 20).join(', ')})`)
fs.writeFileSync(file, JSON.stringify(rom))
console.log(`${hit}/${n} ROM players got bios; no match: ${miss.join(', ')}`)
