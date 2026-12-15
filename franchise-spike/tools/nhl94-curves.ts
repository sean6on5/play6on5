// The original game's ratings, by position: how many of SNES '94's NHL players (All-Stars left
// out) have each step (0-6; weight 0-15, fighting 0-7) of each rating. tools/fhm-season.ts places
// FHM's ratings on these curves.
// Usage: tsx tools/nhl94-curves.ts <SNES '94 (Base).sfc>   (writes tools/nhl94-curves.json)
import fs from 'fs'
import { openRom } from '../../NOSE4Web Source/src/core/rom'
const p = openRom(new Uint8Array(fs.readFileSync(process.argv[2])))
console.log('teams', p.teams.length, p.teams.map((t) => t.names[1]).join(' '))
const out: Record<string, number[][]> = { F: [], D: [], G: [] }
for (const t of p.teams) {
  if (/all/i.test(t.names.join(' '))) continue
  const g = t.goalieNibbles.filter(Boolean).length
  t.players.forEach((pl, k) => { const role = k < g ? 'G' : k - g < t.forwards ? 'F' : 'D'; out[role].push(pl.attributes) })
}
const names = ['Wgt', 'Agl', 'Spd', 'OfA', 'DfA', 'ShP', 'Chk', 'H/F', 'StH', 'ShA', 'End', 'Rgh', 'Pas', 'Agr']
const curves: Record<string, Record<number, number[]>> = {}
for (const role of ['F', 'D', 'G']) {
  console.log(`== ${role} (${out[role].length})`)
  curves[role] = {}
  for (let a = 0; a < 14; a++) {
    const counts = new Array(16).fill(0)
    for (const at of out[role]) counts[a === 7 ? at[a] >> 1 : at[a]]++
    const max = a === 0 ? 15 : a === 7 ? 7 : 6
    curves[role][a] = counts.slice(0, max + 1)
    console.log(names[a].padEnd(4), counts.slice(0, max + 1).join(' '))
  }
}
fs.writeFileSync(new URL('./nhl94-curves.json', import.meta.url), JSON.stringify(curves))
