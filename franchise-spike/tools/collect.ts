// Plays CPU-v-CPU games of random league matchups with the default League Settings and appends
// each final box score (from the game's memory) to a JSON-lines file.
// npx tsx tools/collect.ts <league dir> <out.jsonl> <worker> <workers> <games> [seed]
// Optional: PLAN=<file.json> (a list of { home, away } league team numbers from 0) instead of random
// pairings; PERIOD=0|1|2 (5, 10, 20-minute periods) instead of the default League Settings.
import fs from 'fs'
import { cpuGame, loadLeague } from './cpu-game'
import { DEFAULT_LEAGUE } from '../src/league'
import { makeRng } from '../src/franchise/rng'

const [dir, out, workerArg, workersArg, gamesArg, seedArg] = process.argv.slice(2)
const worker = Number(workerArg), workers = Number(workersArg), games = Number(gamesArg)
const league = loadLeague(dir)
const inLeague = league.teams.map((t, i) => ((t as { league?: unknown }).league ? i : -1)).filter((i) => i >= 0)
const rng = makeRng(Number(seedArg ?? 94))
const settings = { ...DEFAULT_LEAGUE, ...(process.env.PERIOD ? { periodLength: Number(process.env.PERIOD) as 0 | 1 | 2 } : {}) }
const plan = process.env.PLAN ? (JSON.parse(fs.readFileSync(process.env.PLAN, 'utf8')) as { home: number; away: number }[]).map((m) => ({ ...m, delay: Math.floor(rng() * 600) })) : Array.from({ length: games }, () => {
  const a = inLeague[Math.floor(rng() * inLeague.length)]
  let b = a
  while (b === a) b = inLeague[Math.floor(rng() * inLeague.length)]
  return { home: a, away: b, delay: Math.floor(rng() * 600) }
})
const rom = new Uint8Array(fs.readFileSync(process.env.ROM ?? '/root/roms/nhl94.bin'))
const wasm = new Uint8Array(fs.readFileSync('public/gpgx.wasm'))
for (let k = worker; k < plan.length; k += workers) {
  const { home, away, delay } = plan[k]
  try {
    const r = await cpuGame(rom, wasm, league, home, away, settings, delay)
    fs.appendFileSync(out, JSON.stringify({ n: k, home, away, delay, settings, ...r }) + '\n')
  } catch (e) {
    fs.appendFileSync(out, JSON.stringify({ n: k, home, away, delay, error: String(e) }) + '\n')
  }
}
