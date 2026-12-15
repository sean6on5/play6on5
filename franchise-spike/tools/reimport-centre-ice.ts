// Centre ice logos remade for Sean's Team Looks/NHL files (2026-11-29): each look's centre ice from
// the NHL logos archive's dated logo for its first season (else one made from the look's menu logo) (as the season's league file carries it,
// tools/team-logos.ts), made as the Team editor's Import makes it: shrunk keeping its own colours,
// then each pixel the nearest of the look's logo uniform's colours (its home half). Kept as the
// look keeps it: the full-colour picture in those colours.
//
//   npx tsx tools/reimport-centre-ice.ts <rom.sfc> "<Team Looks/NHL>" public/presets <Logos folder>
import fs from 'node:fs'
import path from 'node:path'
import { PNG } from 'pngjs'
import { openRom } from '../../NOSE4Web Source/src/core/rom'
import { colorRgb, SNES_COLORS } from '../../NOSE4Web Source/src/core/color'
import { NO_SNES_PICTURE_EDITS, snesCentreIce } from '../../NOSE4Web Source/src/core/snespictures'
import { centreIceFrom } from '../src/app/team-looks'
import { logoSource, shrinkLogo } from '../src/app/logo-scale'
import { decodeJson, encodeJson } from '../src/app/saves'
import { nhlLogo } from './team-logos'

const [romPath, root, presets, logos] = process.argv.slice(2)
const rom = new Uint8Array(fs.readFileSync(romPath)), p = openRom(rom)
const RANGE = /^(\d{4})(?:-(\d{4})?)?\.json$/
const seasons = fs.readdirSync(presets).filter((s) => s.startsWith('nhl-')).sort()
const leagues = new Map<string, { teams: { names: string[]; fhm?: { teamId?: number }; league: { look?: number; logo?: string } }[] }>()
const leagueOf = (sid: string) => { let l = leagues.get(sid); if (!l) { l = JSON.parse(fs.readFileSync(path.join(presets, sid, 'league.json'), 'utf8')); leagues.set(sid, l!) } return l! }

// A PNG's pixels without its see-through margins (as the Team editor's readLogoSource has them).
function trimmedPng(b64: string) {
  const png = PNG.sync.read(Buffer.from(b64, 'base64'))
  return trimmed(png.data, png.width, png.height)
}
function trimmed(data: Uint8Array | Uint8ClampedArray, pw: number, ph: number) {
  const png = { data, width: pw, height: ph }
  let x0 = png.width, y0 = png.height, x1 = -1, y1 = -1
  for (let y = 0; y < png.height; y++) for (let x = 0; x < png.width; x++) if (png.data[(y * png.width + x) * 4 + 3] > 0) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y) }
  const width = x1 - x0 + 1, height = y1 - y0 + 1, rgba = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y++) rgba.set(png.data.subarray(((y0 + y) * png.width + x0) * 4, ((y0 + y) * png.width + x1 + 1) * 4), y * width * 4)
  return { rgba, width, height }
}

let done = 0
for (const team of fs.readdirSync(root).sort()) {
  const dir = path.join(root, team)
  if (!fs.statSync(dir).isDirectory()) continue
  for (const f of fs.readdirSync(dir).sort()) {
    const m = RANGE.exec(f)
    if (!m) continue
    const from = Number(m[1]), to = m[2] ? Number(m[2]) : f.endsWith('-.json') ? 9999 : from
    // The first season in the file's years that has the team, with a logo.
    let found: { slot: number; logo: string | null; sid: string } | null = null
    for (const sid of seasons) {
      const y = Number(sid.slice(4, 8))
      if (y < from || y > to) continue
      const t = leagueOf(sid).teams.find((t) => `${t.names[0]} ${t.names[2]}`.trim() === team)
      if (!t) continue
      // Sean 2026-11-29: where the archive's logo isn't dated (today's), one from the look's menu logo.
      const got = nhlLogo(logos, t.names[1], t.names[2], y)
      found = { slot: t.league.look ?? 0, logo: got?.dated ? got.png : null, sid }
      break
    }
    const file = path.join(dir, f)
    if (!found) { console.log(`  no season has ${team} in ${f}'s years: left as it is`); continue }
    const text = fs.readFileSync(file, 'utf8'), data = decodeJson<{ looks: { palette: number[]; homeHalf?: 0 | 1; centreIce?: unknown; logo?: { picture: { width: number; height: number; pixels: Uint8Array }; palette: number[] } }[] }>(text)
    const look = data.looks[0]
    const h = look.homeHalf ?? 0, jersey = look.palette.slice(h * 16, h * 16 + 16)
    const like = snesCentreIce(rom, p.teams.length, NO_SNES_PICTURE_EDITS, found.slot), { width: w, height: hh } = like.picture
    let made
    if (found.logo) { const raw = trimmedPng(found.logo); made = centreIceFrom(rom, p, found.slot, shrinkLogo(logoSource(raw.rgba, raw.width, raw.height, 15), w, hh), w, hh, jersey) }
    else if (look.logo) {
      // Sean 2026-11-29: from the look's own menu logo, as an import of it.
      const { picture: pic, palette } = look.logo, full = new Uint8ClampedArray(pic.width * pic.height * 4)
      pic.pixels.forEach((px, i) => { if (px) full.set([...colorRgb(palette[px], SNES_COLORS), 255], i * 4) })
      const raw = trimmed(full, pic.width, pic.height)
      made = centreIceFrom(rom, p, found.slot, shrinkLogo(logoSource(raw.rgba, raw.width, raw.height, 15), w, hh), w, hh, jersey)
    } else { console.log(`  no dated logo and no menu logo: ${team}/${f} left as it is`); continue }
    const rgba = new Uint8Array(w * hh * 4)
    made.picture.pixels.forEach((px, i) => { if (px) rgba.set([...colorRgb(made.palette[px], SNES_COLORS), 255], i * 4) })
    look.centreIce = { width: w, height: hh, rgba }
    fs.writeFileSync(file, encodeJson(data))
    done++
    console.log(`${team}/${f}: ${found.logo ? `the archive's, ${found.sid}` : 'from its menu logo'}`)
  }
}
console.log(`${done} centre ice logos remade.`)
