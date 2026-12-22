// Centre ice logos remade at the new team's size (48 x 48, the home place's) for expansion presets
// whose look was made on a place with a 64 x 32 centre ice (Sean 2026-12-21: Cleveland, Hartford and
// the Wanderers showed small). As tools/reimport-centre-ice.ts makes them: the logos archive's dated
// logo for the look's era, shrunk keeping its colours, then each pixel the nearest of the home
// uniform's colours. Run after tools/expansion-presets.mjs.
//
//   npx tsx tools/expansion-presets-ice.ts <rom.sfc> public/looks/NHL_Expansion_Presets.nhl94look.json <Logos folder>
import fs from 'node:fs'
import { PNG } from 'pngjs'
import { openRom } from '../../NOSE4Web Source/src/core/rom'
import { colorRgb, SNES_COLORS } from '../../NOSE4Web Source/src/core/color'
import { NO_SNES_PICTURE_EDITS, snesCentreIce } from '../../NOSE4Web Source/src/core/snespictures'
import { centreIceFrom, readLooksFile, looksFileText } from '../src/app/team-looks'
import { logoSource, shrinkLogo } from '../src/app/logo-scale'
import { HOME_SLOT } from '../src/matchup-rom'
import { nhlLogo } from './team-logos'

// The preset (its name's start), and the archive's abbreviation, nickname and season for its logo.
const REMAKE: [string, string, string, number][] = [
  ['Cleveland Barons', 'CLE', 'Barons', 1976],
  ['Hartford Whalers', 'HFD', 'Whalers', 1979],
  ['Montreal Wanderers', 'MWN', 'Wanderers', 1917],
]

const [romPath, file, logos] = process.argv.slice(2)
const rom = new Uint8Array(fs.readFileSync(romPath)), p = openRom(rom)
const lib = readLooksFile(fs.readFileSync(file, 'utf8'))
const like = snesCentreIce(rom, p.teams.length, NO_SNES_PICTURE_EDITS, HOME_SLOT), { width: w, height: h } = like.picture

function trimmedPng(b64: string) {
  const png = PNG.sync.read(Buffer.from(b64, 'base64'))
  let x0 = png.width, y0 = png.height, x1 = -1, y1 = -1
  for (let y = 0; y < png.height; y++) for (let x = 0; x < png.width; x++) if (png.data[(y * png.width + x) * 4 + 3] > 0) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y) }
  const width = x1 - x0 + 1, height = y1 - y0 + 1, rgba = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y++) rgba.set(png.data.subarray(((y0 + y) * png.width + x0) * 4, ((y0 + y) * png.width + x1 + 1) * 4), y * width * 4)
  return { rgba, width, height }
}

for (const [name, abbr, nickname, year] of REMAKE) {
  const look = lib.looks.find((l) => l.name.startsWith(name))
  if (!look) { console.log(`  no preset ${name}`); continue }
  const got = nhlLogo(logos, abbr, nickname, year)
  if (!got?.dated) { console.log(`  no dated logo for ${name} (${abbr} ${year}): left as it is`); continue }
  const half = look.homeHalf ?? 0, jersey = look.palette.slice(half * 16, half * 16 + 16)
  const raw = trimmedPng(got.png)
  const made = centreIceFrom(rom, p, HOME_SLOT, shrinkLogo(logoSource(raw.rgba, raw.width, raw.height, 15), w, h), w, h, jersey)
  const rgba = new Uint8Array(w * h * 4)
  made.picture.pixels.forEach((px, i) => { if (px) rgba.set([...colorRgb(made.palette[px], SNES_COLORS), 255], i * 4) })
  look.centreIce = { width: w, height: h, rgba }
  console.log(`${look.name}: ${got.file}, ${w}x${h}`)
}
fs.writeFileSync(file, looksFileText(lib))
