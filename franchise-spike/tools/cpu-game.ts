// Plays one CPU-v-CPU game of a league matchup headless, with the given League Settings,
// and returns the final box score (read from the game's memory, as for a played game).
import fs from 'fs'
import path from 'path'
import { PNG } from 'pngjs'
import { Genesis, PAD } from '../src/gx.js'
import { bootToMatchup } from '../src/boot'
import { type LeagueSettings } from '../src/league'
import { readLeague, type League } from '../src/league-data'
import { buildMatchupRom } from '../src/matchup-rom'
import { readBoxScore, isFinal, type BoxScore } from '../src/boxscore'

export function loadLeague(dir: string): League {
  const pdir = path.join(dir, 'Original Pictures')
  const walk = (d: string): string[] => fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]) : []
  const pics = walk(pdir).map((f) => ({ name: path.relative(pdir, f), bytes: new Uint8Array(fs.readFileSync(f)) }))
  return readLeague({ name: 'nhl94_project.json', bytes: new Uint8Array(fs.readFileSync(path.join(dir, 'nhl94_project.json'))) }, pics)
}

const decode = async (f: { bytes: Uint8Array }) => { const png = PNG.sync.read(Buffer.from(f.bytes)); return { rgba: new Uint8Array(png.data), width: png.width, height: png.height } }

export async function cpuGame(baseRom: Uint8Array, wasm: Uint8Array, league: League, home: number, away: number, settings: LeagueSettings, delay: number, skipVideo = true) {
  const built = await buildMatchupRom(baseRom, league, { home, away, players: 0, settings }, decode)
  const g = await Genesis.create(wasm)
  g.load(built.rom)
  g.setSkipVideo(false)                          // the boot watches the screen fade
  const boot = await bootToMatchup(g, settings, { home: 0, away: 1, players: 0 }, async () => {})
  if (!boot.ok) throw new Error('boot: ' + boot.note)
  g.setSkipVideo(skipVideo)
  // Wait a little at Ron Barr's screen (varies the game's random numbers), then Start through to play.
  for (let i = 0; i < delay; i++) g.frame()
  let f = 0, box: BoxScore | null = null
  let otStartClock: number | null = null
  while (!box && f++ < 1500000) {
    // Start now and then gets through the matchup screens and cuts intermissions short.
    const screen = g.ramByte(0xFFF7)
    g.setPad(0, screen !== 0 && f % 90 < 3 ? PAD.START : 0)
    g.frame()
    if (otStartClock === null && g.ramWord(0xFFC466) === 3) otStartClock = g.ramWord(0xFFC468)
    if (isFinal(g)) box = readBoxScore(g)
  }
  if (!box) throw new Error('no final')
  return { box, frames: g.frameCount, otStartClock, rosters: { home: league.teams[home].players.map((p) => p.name), away: league.teams[away].players.map((p) => p.name) } }
}
