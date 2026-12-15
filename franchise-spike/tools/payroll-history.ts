// League average payroll by season (first year), from the presets' real salaries: the table behind
// pre-cap budget growth (cap.ts AVERAGE_PAYROLL). Usage: tsx tools/payroll-history.ts
import fs from 'node:fs'
const { readLeague } = await import('../src/league-data')
const out: Record<number, number> = {}
for (let y = 1917; y <= 2003; y++) {
  const dir = `public/presets/nhl-${y}-${String(y + 1).slice(2)}`
  if (!fs.existsSync(`${dir}/league.json`)) continue
  const L: any = readLeague({ name: 'league.json', bytes: fs.readFileSync(`${dir}/league.json`) } as any)
  const tot = L.teams.reduce((s: number, t: any) => s + t.players.reduce((a: number, p: any) => a + (p.bio?.contract?.salary ?? 0), 0), 0)
  out[y] = Math.round(tot / L.teams.length)
}
console.log(JSON.stringify(out))
