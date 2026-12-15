import fs from 'node:fs'
import { Snes } from '../src/snes.js'
import { buildSnesMatchupRom } from '../src/snes-matchup'
import { bootSnesMatchup } from '../src/snes-boot'
import { DEFAULT_LEAGUE } from '../src/league'
const base = new Uint8Array(fs.readFileSync('/mnt/user-data/uploads/NHL 94 Franchise Mode Project/NHL 94 SNES Franchise Base.sfc'))
const lg = JSON.parse(fs.readFileSync('/mnt/user-data/uploads/NHL 94 Franchise Mode Project/SNES 2025-26 League/nhl94snes_2025-26_league.json', 'utf8'))
const s: any = await Snes.create(new Uint8Array(fs.readFileSync('public/snes9x.wasm')))
for (const [home, logo] of [[0, 'generic'], [3, 'ncaa'], [7, 'iihf'], [12, 'olympics']] as const) {
  const m = buildSnesMatchupRom(base, lg.teams, { home, away: home + 1, players: 0, settings: DEFAULT_LEAGUE, neutral: true, neutralLogo: logo })
  if (m.notes?.length) console.log(logo, m.notes)
  s.load(m.rom)
  await bootSnesMatchup(s, 0)
  for (let i = 0; i < 2; i++) s.frame()
  const v = s.video()
  fs.writeFileSync(`/tmp/nl-${logo}.raw`, Buffer.from(v.data)); console.log(logo, v.width, v.height)
}
