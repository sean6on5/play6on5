// Real contracts (Sean 2026-12-04): the FHM historical exports carry contracts FHM made up, capped at
// a creeping maximum (Stamkos $5.9M in 2020-21; he was paid $8.5M). This puts the real ones in every
// preset from 2005-06 to 2025-26 where tools/data/nhl-contracts.json has the player, from the
// ehlersio/nhl-contracts dataset (CC0): CapFriendly's archived team cap sheets for 2019-20 to
// 2023-24 (matched by name and birth date), its contract list for the rest (by name, skipped when two
// players share the name). Players with no match keep FHM's contract (Sean: option 1).
// The FHM contract is kept in bio.fhmContract, and is put back first, so this can be run again.
// Usage: tsx tools/real-contracts.ts
import fs from 'node:fs'
import path from 'node:path'

const D = JSON.parse(fs.readFileSync('tools/data/nhl-contracts.json', 'utf8'))
const norm = (n: string) => n.normalize('NFKD').replace(/[^\x00-\x7f]/g, '').toLowerCase().replace(/[^a-z ]/g, '').replace(/\s+/g, ' ').trim()
const season = (y: number) => `${y}-${String(y + 1).slice(2)}`
const ageAt = (born: string, y: number) => y - Number(born.split('-')[0]) - (Number(born.split('-')[1]) > 6 ? 1 : 0)

interface Real { cap: number; end: number; exp: string; elc: boolean; oneWay: boolean; clause: string }
function find(p: any, y: number): Real | null {
  const b = p.bio ?? {}, name = norm(b.first && b.last ? `${b.first} ${b.last}` : p.name)
  const r = D.rosters[String(y)]?.[`${name}|${b.born ?? ''}`]
  if (r) return { cap: r.cap, end: r.e, exp: r.exp, elc: false, oneWay: r.ow, clause: r.clause }
  const cs = (D.contracts[name] ?? []).filter((c: any) => c.s <= y && c.e >= y)
  if (!cs.length || new Set(cs.map((c: any) => c.pid)).size > 1) return null
  const c = cs.sort((a: any, z: any) => z.s - a.s)[0]
  return { cap: c.cap, end: c.e, exp: c.exp, elc: c.type === 'ELC', oneWay: c.ow, clause: '' }
}

for (const d of fs.readdirSync('public/presets').filter((x) => /^nhl-\d{4}-\d{2}$/.test(x)).sort()) {
  const y = Number(d.slice(4, 8))
  if (y < 2005 || y > 2025) continue
  const file = path.join('public/presets', d, 'league.json')
  const l = JSON.parse(fs.readFileSync(file, 'utf8'))
  let n = 0, real = 0
  const fix = (p: any) => {
    const b = p.bio
    if (!b) return
    if (b.fhmContract !== undefined) { b.contract = b.fhmContract; delete b.fhmContract }
    if (b.contract === undefined) return
    n++
    const r = find(p, y)
    if (!r || r.end < y) return
    real++
    // Expiry: as the source states it; when it doesn't, an ELC ends in RFA, else UFA at 27 or older.
    const ufa = r.exp ? r.exp.startsWith('UFA') : !r.elc && !!b.born && ageAt(b.born, r.end + 1) >= 27
    const years = []
    for (let s = y; s <= r.end; s++) years.push({ season: season(s), major: r.cap, minor: r.oneWay ? -1 : r.cap })
    b.fhmContract = b.contract
    b.contract = { team: b.contract?.team ?? null, salary: r.cap, years, elc: r.elc, ufa, ntc: /NTC/.test(r.clause), nmc: /NMC/.test(r.clause) }
  }
  for (const t of l.teams) for (const p of t.players) fix(p)
  for (const list of Object.values(l.franchise?.prospects ?? {}) as any[][]) for (const p of list) fix(p)
  for (const p of l.franchise?.freeAgentPool ?? []) fix(p)
  fs.writeFileSync(file, JSON.stringify(l))
  console.log(`${d}: ${real}/${n} contracts real`)
}
