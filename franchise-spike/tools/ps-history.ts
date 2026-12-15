// Every NHL season's rolling point shares per game (tools/point-shares.ts, perGame), for the history
// percentiles: season T's from the export after it (its career stats hold T and T-1), for players who
// played T. Writes tools/data/nhl-ps-history.json: { "<T>": [[role, PS per game], ...] }.
// Usage: tsx tools/ps-history.ts <folder of FHM .lg exports>
import fs from 'node:fs'
import path from 'node:path'
import { lastTwoSeasons, perGame } from './point-shares'
const root = process.argv[2] ?? '/root/fhm'
const out: Record<string, [string, number][]> = {}
for (const d of fs.readdirSync(root).filter((x) => /^\d{4}-\d{4}\.lg$/.test(x)).sort()) {
  const y = Number(d.slice(0, 4))
  if (y < 1918) continue
  out[y - 1] = []
  for (const t of lastTwoSeasons(path.join(root, d), y).values()) {
    if (!t.last) continue
    const m = perGame(t)
    if (m) out[y - 1].push([t.role, Math.round(m.rate * 10000) / 10000])
  }
  console.log(y - 1, out[y - 1].length)
}
fs.writeFileSync(path.join(import.meta.dirname, 'data/nhl-ps-history.json'), JSON.stringify(out))
