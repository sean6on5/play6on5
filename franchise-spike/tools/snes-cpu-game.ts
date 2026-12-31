// One SNES CPU v CPU game, headless: builds the game ROM for two league teams, boots it, plays to
// the final and prints the box score. Usage: ROM=<base.sfc> LEAGUE=<league.json> tsx tools/snes-cpu-game.ts HOME AWAY
import fs from 'node:fs'
import { Snes } from '../src/snes.js'
import { buildSnesMatchupRom } from '../src/snes-matchup'
import { bootSnesMatchup } from '../src/snes-boot'
import { readSnesBoxScore, isSnesFinal, SnesIceTime } from '../src/snes-boxscore'
import { DEFAULT_LEAGUE } from '../src/league'

export async function snesCpuGame(base: Uint8Array, teams: any[], home: number, away: number, settings = DEFAULT_LEAGUE, wait = 0) {
  const m = buildSnesMatchupRom(base, teams, { home, away, players: 0, settings })
  const s: any = await Snes.create(new Uint8Array(fs.readFileSync('public/snes9x.wasm')))
  s.load(m.rom)
  const boot = await bootSnesMatchup(s, 0, undefined, false, false, m.goalies)
  if (!boot.ok) throw new Error(boot.note)
  for (let i = 0; i < wait; i++) s.frame()     // varies the game's random numbers
  const ice = new SnesIceTime()
  for (let f = 0; f < 400000; f++) {
    // Intermissions wait for Start.
    s.setPad(0, s.sramWord(0x1A10 + 0x6000) === 1 && f % 60 < 3 ? 8 : 0)
    s.frame(); ice.update(s)
    if (process.env.DEBUG && f % 6000 === 0) console.log(f, 'period', s.sramWord(0x7630), 'clock', s.sramWord(0x7632), 'inter', s.sramWord(0x1A10 + 0x6000))
    if (isSnesFinal(s)) return { box: readSnesBoxScore(s, ice), frames: f, slots: m.slots }
  }
  throw new Error('no final')
}

if (process.argv[1]?.endsWith('snes-cpu-game.ts')) {
  const league = JSON.parse(fs.readFileSync(process.env.LEAGUE!, 'utf8'))
  const k = (key: string) => league.teams.findIndex((t: any) => t.league.key === key)
  const [h, a] = process.argv.slice(2)
  const t = Date.now()
  const r = await snesCpuGame(new Uint8Array(fs.readFileSync(process.env.ROM!)), league.teams, k(h), k(a))
  const x = r.box
  console.log(`${h} ${x.home.goals} - ${x.away.goals} ${a}  (${r.frames} frames, ${((Date.now() - t) / 1000).toFixed(0)} s)  slots ${r.slots} teams ${x.home.teamIndex}/${x.away.teamIndex}`)
  for (const [side, tl, key] of [['home', x.home, h], ['away', x.away, a]] as const) {
    const roster = league.teams[k(key)].players
    console.log(` ${key}: shots ${tl.shots} pp ${tl.ppGoals}/${tl.powerPlays} pim ${tl.pim} checks ${tl.checks} fo ${tl.faceoffsWon} passes ${tl.passesMade}/${tl.passesTried}`)
    console.log('   ' + tl.players.map((p, i) => (p.goals || p.assists || p.shots ? `${roster[i]?.name} ${p.goals}-${p.assists} s${p.shots} ${Math.round(p.toiSecs / 60)}m` : '')).filter(Boolean).join(' | '))
    void side
  }
  for (const g of x.goals) console.log(`  P${g.period + 1} ${Math.floor(g.secs / 60)}:${String(g.secs % 60).padStart(2, '0')} ${g.side} ${g.strength} #${g.scorer} (${g.assists.join(',')})`)
}
