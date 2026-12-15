// Widescreen check (2026-12-14): a real game ROM gets the widescreen edits and plays at 384x224.
import fs from 'node:fs'
import { Snes, SNES_PAD } from '../src/snes.js'
import { buildSnesMatchupRom } from '../src/snes-matchup'
import { bootSnesMatchup } from '../src/snes-boot'
import { DEFAULT_LEAGUE } from '../src/league'
import { withSnesWidescreen, SNES_WIDESCREEN_COLUMNS } from '../src/snes-widescreen'
const base = new Uint8Array(fs.readFileSync('../NHL 94 SNES Franchise Base.sfc'))
const lg = JSON.parse(fs.readFileSync('../SNES 2025-26 League/nhl94snes_2025-26_league.json', 'utf8'))
const s: any = await Snes.create(new Uint8Array(fs.readFileSync('public/snes9x.wasm')))
let ok = 0, bad = 0
for (let home = 0; home < 32; home += 2) {
  const m = buildSnesMatchupRom(base, lg.teams, { home, away: home + 1, players: 0, settings: DEFAULT_LEAGUE }, lg)
  const w = withSnesWidescreen(m.rom)
  if (w) ok++; else { bad++; console.log('no widescreen for', home) }
  if (home === 0 && w) {
    s.setWidescreen(SNES_WIDESCREEN_COLUMNS); s.load(w)
    const boot = await bootSnesMatchup(s, 0)
    for (let i = 0; i < 1800; i++) s.frame()
    const v = s.video(); console.log('boot', boot.ok, 'video', v.width, v.height)
    fs.writeFileSync('/tmp/wt/frame.raw', Buffer.from(v.data))
  }
}
console.log('widescreen applied', ok, 'of', ok + bad)
