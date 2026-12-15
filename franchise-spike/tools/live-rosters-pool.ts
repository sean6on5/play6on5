// The players tools/live-rosters.ts can find for a name on today's NHL rosters that the 2026-27 league
// file doesn't have (Sean 2026-12-09): from FHM's 2026-27 export, everyone on an NHL or AHL team,
// signed by or with rights held by an NHL team, and the best 1500 others (tools/fhm-season.ts
// LIVE_POOL_OUT), rated as the league file's prospects are, then point shares put on them as on the
// league file's players (tools/apply-point-shares.ts). Writes tools/data/live-rosters-pool-2026-27.json.
// Run again only when the FHM export changes.
// Usage: tsx tools/live-rosters-pool.ts [FHM .lg export]
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'

const lg = process.argv[2] ?? '../FHM Season Exports/2026-2027.lg'
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'live-pool-'))
const run = (script: string, args: string[], env: Record<string, string> = {}) => {
  const r = spawnSync(process.execPath, [...process.execArgv, script, ...args], { stdio: 'inherit', env: { ...process.env, ...env } })
  if (r.status !== 0) { console.error(`${script} failed`); process.exit(1) }
}
const raw = path.join(tmp, 'raw.json')
run('tools/fhm-season.ts', [lg, '0', path.join(tmp, 'league')], { LIVE_POOL_OUT: raw })
const pool = JSON.parse(fs.readFileSync(raw, 'utf8'))
// Point shares: the pool as a league file's free agents (a copy of 2026-27's, in a scratch folder).
const preset = path.join(tmp, 'nhl-2026-27')
fs.mkdirSync(preset)
const league = JSON.parse(fs.readFileSync('public/presets/nhl-2026-27/league.json', 'utf8'))
league.franchise = { ...league.franchise, prospects: {}, draftPool: [], freeAgentPool: pool }
fs.writeFileSync(path.join(preset, 'league.json'), JSON.stringify(league))
run('tools/apply-point-shares.ts', [preset, lg])
const done = JSON.parse(fs.readFileSync(path.join(preset, 'league.json'), 'utf8')).franchise.freeAgentPool
fs.writeFileSync('tools/data/live-rosters-pool-2026-27.json', JSON.stringify(done))
console.log(`tools/data/live-rosters-pool-2026-27.json: ${done.length} players, ${done.filter((p: any) => p.bio?.pointShares).length} with point shares`)
fs.rmSync(tmp, { recursive: true, force: true })
