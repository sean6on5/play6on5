// The NCAA expansion presets (Sean, 2026-12-21): schools without a team, for Teams > Create a school.
// One look per row of Create-A-School Pool\ncaa-expansion-schools.csv (Sean's Info.xlsx with each
// school's colours, logo file, banner name and second initials): its uniforms in the row's jersey
// style (jersey-styles.mjs), menu, centre ice and score logos from its logo file, a banner in its
// colours; and its grades, conference, state, rivals and roster grades to fill the form in with.
//
//   npx tsx tools/ncaa-expansion-presets.ts <rom.sfc> "../Create-A-School Pool" public/looks/NCAA_Expansion_Presets.nhl94look.json
import fs from 'node:fs'
import path from 'node:path'
import { PNG } from 'pngjs'
import { Resvg } from '@resvg/resvg-js'
import { openRom } from '../../NOSE4Web Source/src/core/rom'
import { colorRgb, SNES_COLORS } from '../../NOSE4Web Source/src/core/color'
import { NO_SNES_PICTURE_EDITS, snesCentreIce } from '../../NOSE4Web Source/src/core/snespictures'
import { snesBlockColours } from '../../NOSE4Web Source/src/core/snesblockcolours'
import { snesBannerNameProblem } from '../../NOSE4Web Source/src/core/snesblockpicture'
import { scoreLogoFromTeamLogo } from '../../NOSE4Web Source/src/core/snesscorecode'
import { centreIceFrom, jerseyIceSlots, logoMayUse, looksFileText, LOOK_FILE, type TeamLook } from '../src/app/team-looks'
import { logoSource, menuLogoFrom, shrinkLogo } from '../src/app/logo-scale'
import { shadedBanner } from '../src/app/team-editor'
import { defaultSnesCrest, HOME_SLOT } from '../src/matchup-rom'
import { gradeValue, type SchoolGradeKey } from '../src/franchise/grades'
import { STATE_NAMES } from '../src/franchise/college'
// @ts-expect-error plain JavaScript
import { STYLES, styleUniforms, wordOfHex, levels, word, WHITE_SHADING } from './jersey-styles.mjs'

const STYLE: Record<string, string> = { AHS: 'arm-hem-stripes', SWS: 'shoulders-with-stripes', CS: 'chest-stripe' }
const CONFERENCE: Record<string, string> = { CCHA: 'Central Collegiate Hockey Association' }
const GRADES: [string, SchoolGradeKey][] = [['NHL Potential', 'nhlPotential'], ['Tradition', 'tradition'], ['Facilities', 'facilities'], ['Campus Lifestyle', 'campusLifestyle'],
  ['Arena Atmosphere', 'arenaAtmosphere'], ['NIL Opportunities', 'nilOpportunities'], ['Academics', 'academics']]
const US_ONLY = ['Navy']   // a service academy, as Army and Air Force are in the NCAA season

const [romPath, pool, out] = process.argv.slice(2)
const rom = new Uint8Array(fs.readFileSync(romPath)), p = openRom(rom)
const like = snesCentreIce(rom, p.teams.length, NO_SNES_PICTURE_EDITS, HOME_SLOT), { width: iceW, height: iceH } = like.picture

// The logo file's pixels, its see-through margin gone, its longest side at most 512 (each pixel the
// source's at its middle: no blending, so its colours stay exact).
function readLogo(file: string) {
  let data: Uint8Array, w: number, h: number
  if (/\.svg$/i.test(file)) { const r = new Resvg(fs.readFileSync(file), { fitTo: { mode: 'width', value: 1200 } }).render(); data = new Uint8Array(r.pixels); w = r.width; h = r.height }
  else { const r = PNG.sync.read(fs.readFileSync(file)); data = r.data; w = r.width; h = r.height }
  let x0 = w, y0 = h, x1 = -1, y1 = -1
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (data[(y * w + x) * 4 + 3] >= 16) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y) }
  const cw = x1 - x0 + 1, ch = y1 - y0 + 1, k = Math.min(1, 512 / Math.max(cw, ch))
  const width = Math.max(1, Math.round(cw * k)), height = Math.max(1, Math.round(ch * k)), rgba = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const s = ((y0 + Math.min(ch - 1, Math.floor((y + 0.5) / k))) * w + x0 + Math.min(cw - 1, Math.floor((x + 0.5) / k))) * 4
    rgba.set(data.subarray(s, s + 4), (y * width + x) * 4)
  }
  return { rgba, width, height }
}
// A jersey's black is 2-2-2 (as the league's looks have it), so its shading shows.
const jerseyWord = (hex: string): number => { const w = wordOfHex(hex); return Math.max(...levels(w)) <= 2 ? word(2, 2, 2) : w }

const [head, ...rows] = fs.readFileSync(path.join(pool, 'ncaa-expansion-schools.csv'), 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.trim()).map((l) => l.split(','))
const looks: TeamLook[] = []
for (const r of rows) {
  const v = (name: string) => { const i = head.indexOf(name); if (i < 0) throw new Error(`No column ${name}.`); return (r[i] ?? '').trim() }
  const need = <T>(x: T | undefined, what: string): T => { if (x === undefined) throw new Error(`${v('Location')}: ${what}`); return x }
  const location = v('Location')
  const primary = jerseyWord(v('Primary')), second = jerseyWord(v('Secondary'))
  const palette: number[] = styleUniforms(STYLES[need(STYLE[v('Jersey Base')], `no jersey style ${v('Jersey Base')}`)], primary, second)
  const jersey = palette.slice(0, 16)
  // The logos, as team-looks logosFromPng makes them.
  const raw = readLogo(path.join(pool, 'Logos', v('Logo File')))
  const found = logoSource(raw.rgba, raw.width, raw.height, 64).found
  const src = logoSource(raw.rgba, raw.width, raw.height, Math.max(1, Math.min(15, found)))
  const home = jerseyIceSlots(jersey).map((k) => ({ k, rgb: colorRgb(jersey[k], SNES_COLORS) }))
  src.colours = src.colours.map((c) => {
    let best = c, bd = 48 * 48 * 3
    for (const { k, rgb: h } of home) { if (!logoMayUse(k, c)) continue; const d = (h[0] - c[0]) ** 2 + (h[1] - c[1]) ** 2 + (h[2] - c[2]) ** 2; if (d < bd) { bd = d; best = [h[0], h[1], h[2]] } }
    return best
  })
  const menu = menuLogoFrom(src), logo = { picture: menu.picture, palette: menu.palette }
  const ice = centreIceFrom(rom, p, HOME_SLOT, shrinkLogo(src, iceW, iceH), iceW, iceH, jersey)
  const rgba = new Uint8Array(iceW * iceH * 4)
  ice.picture.pixels.forEach((px, i) => { if (px) rgba.set([...colorRgb(ice.palette[px], SNES_COLORS), 255], i * 4) })
  const scoreLogo = scoreLogoFromTeamLogo({ ...p, snesPictures: { logos: { [HOME_SLOT]: logo }, centreIce: {} } }, HOME_SLOT)
  const block = snesBlockColours(p, HOME_SLOT)!
  const banner = v('Banner'), problem = snesBannerNameProblem(banner)
  if (problem) console.log(`  ${location}: the banner ${problem.message}`)
  const letter = (c: string) => ' EDCBA'.indexOf(v(c))   // the form's roster grades: 1 E to 5 A
  const state = need(Object.entries(STATE_NAMES).find(([, n]) => n === v('State'))?.[0], `no state ${v('State')}`)
  looks.push({
    name: `${location} ${v('Name')}`, platform: 'snes', names: [location, v('Initials'), v('Name'), `${location} Arena`],
    palette, bannerText: banner, bannerColours: shadedBanner(block, primary, Math.min(...levels(second)) >= 28 ? WHITE_SHADING : second, block[15]),
    crest: defaultSnesCrest(palette, location), logo, centreIce: { width: iceW, height: iceH, rgba }, scoreLogo,
    presetKeys: [v('Initials'), v('Second Initials')].filter(Boolean),
    school: {
      state, conference: CONFERENCE[v('Suggested Conference (Solo Import)')] ?? v('Suggested Conference (Solo Import)'),
      rivals: [v('Rival 1'), v('Rival 2')].filter(Boolean),
      roster: { F: letter('Forwards'), D: letter('Defense'), G: letter('Goalies') },
      grades: Object.fromEntries(GRADES.map(([c, k]) => [k, need(gradeValue(v(c)), `no grade ${v(c)}`)])) as Record<SchoolGradeKey, number>,
      ...(US_ONLY.includes(location) ? { usOnly: true } : {}),
    },
  })
}
looks.sort((a, b) => a.name.localeCompare(b.name))
fs.writeFileSync(out, looksFileText({ file: LOOK_FILE, version: 1, name: 'NCAA expansion presets', looks }))
console.log(`${looks.length} schools written to ${out}`)
