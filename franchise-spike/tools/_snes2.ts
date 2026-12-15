import fs from 'node:fs'
import { PNG } from 'pngjs'
import { Snes, SNES_PAD } from '../src/snes.js'
import { buildSnesMatchupRom } from '../src/snes-matchup'
import { DEFAULT_LEAGUE } from '../src/league'
const league = JSON.parse(fs.readFileSync('/tmp/snes2526/nhl94snes_2025-26_league.json', 'utf8'))
const k = (key: string) => league.teams.findIndex((t: any) => t.league.key === key)
const m = buildSnesMatchupRom(new Uint8Array(fs.readFileSync(process.env.ROM!)), league.teams, { home: k('EDM'), away: k('TOR'), players: 0, settings: DEFAULT_LEAGUE })
fs.writeFileSync('/tmp/edm-tor.sfc', m.rom)
console.log('slots', m.slots)
const s: any = await Snes.create(new Uint8Array(fs.readFileSync('public/snes9x.wasm')))
s.load(m.rom)
const shot = (n: string) => { const v = s.video(); const png = new PNG({ width: v.width, height: v.height }); png.data = Buffer.from(v.data); fs.writeFileSync(n, PNG.sync.write(png)) }
const run = (n: number, pad = 0) => { for (let i = 0; i < n; i++) { s.setPad(0, pad); s.frame() } s.setPad(0, 0) }
run(400); shot('/tmp/sb-0.png')
for (let i = 1; i <= 7; i++) { run(4, SNES_PAD.START); run(240); shot(`/tmp/sb-${i}.png`) }
