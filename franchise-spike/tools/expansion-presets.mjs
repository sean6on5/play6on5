// The NHL expansion team presets (Sean, 2026-12-21): looks of teams that moved or folded, for a new
// team in Teams > Add a team. One look per team, in the era picked, from Team Looks\NHL.
//
//   node tools/expansion-presets.mjs "../Team Looks/NHL" public/looks/NHL_Expansion_Presets.nhl94look.json
//   then: npx tsx tools/expansion-presets-ice.ts <rom.sfc> public/looks/NHL_Expansion_Presets.nhl94look.json ../Logos   (48 x 48 centre ice for the 64 x 32 ones)
//
// Each look is made for a new team, not the old franchise: its team key, FHM id and seasons are
// left out (so a looks library never fits it to a team in the league), and `presetKeys` lists short
// names to try, the first one free in the league taken.
// A look whose home jersey (slot 12 of the uniform worn at home in a dark-at-home season: `homeHalf`,
// or the first 16 colours) is white has home and away flipped: the dark uniform's colours become the
// first 16 (home) and the white's the last 16, and no uniform is pinned as home, so the team wears
// dark at home today and white at home in the light-at-home seasons (1970-71 to 2002-03), as the
// league does. The centre ice logo is fitted to the first 16 colours (the dark uniform's) when the
// look is put on the team (team-looks withLook), so it matches the home ice.
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const [root = '../Team Looks/NHL', out = 'public/looks/NHL_Expansion_Presets.nhl94look.json'] = process.argv.slice(2)

// [folder, file (the era), short names to try]. Sean named the era for most; for the others the
// longest dark-jersey era: Hamilton 1921-24, Maroons 1924-30, St. Patricks 1925-26 (1922-24 is
// white both home and away).
const PRESETS = [
  ['Atlanta Thrashers', '2003-2005', ['ATL', 'ATH']],
  ['Atlanta Flames', '1972-1979', ['ATL', 'AFL']],
  ['California Golden Seals', '1970-1973', ['CAL', 'CGS']],
  ['Cleveland Barons', '1976-1977', ['CLE', 'CLB']],
  ['Hamilton Tigers', '1921-1924', ['HAM', 'HTI']],
  ['Hartford Whalers', '1979-1991', ['HAR', 'HFD']],
  ['Kansas City Scouts', '1974-1975', ['KCS', 'KC']],
  ['Montreal Maroons', '1924-1930', ['MTM', 'MMR']],
  ['Montreal Wanderers', '1917', ['MTW', 'MWA']],
  ['Phoenix Coyotes', '1996-2002', ['PHX', 'PHO']],
  ['Quebec Nordiques', '1979-1994', ['QUE', 'QUN']],
  ['Toronto St. Patricks', '1925-1926', ['TSP', 'TOR']],
]

// How light a uniform's jersey (slot 12) is, as snes-matchup's jerseyLight: the sum of its levels.
const light = (pal, half) => { const w = pal[half * 16 + 12] ?? 0; return (w & 31) + ((w >> 5) & 31) + ((w >> 10) & 31) }
const WHITE = 84   // 28 of 31 in each of red, green and blue or more

// A picture (rgba, as encodeJson keeps it) cut to what's drawn in it and centred in w x h.
function fitIce(ice, w, h) {
  if (ice.width === w && ice.height === h) return ice
  const src = ice.rgba?.$bytes !== undefined ? Buffer.from(ice.rgba.$bytes, 'base64') : Uint8Array.from(ice.rgba)
  let x0 = ice.width, y0 = ice.height, x1 = -1, y1 = -1
  for (let y = 0; y < ice.height; y++) for (let x = 0; x < ice.width; x++) if (src[(y * ice.width + x) * 4 + 3] >= 128) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y) }
  const cw = x1 - x0 + 1, ch = y1 - y0 + 1
  if (x1 < 0 || cw > w || ch > h) throw new Error(`centre ice ${ice.width}x${ice.height} doesn't fit in ${w}x${h}`)
  const ox = Math.floor((w - cw) / 2), oy = Math.floor((h - ch) / 2)
  const out = new Uint8Array(w * h * 4)
  for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
    const s = ((y0 + y) * ice.width + x0 + x) * 4, d = ((oy + y) * w + ox + x) * 4
    for (let k = 0; k < 4; k++) out[d + k] = src[s + k]
  }
  return { width: w, height: h, rgba: { $type: 'Uint8Array', $bytes: Buffer.from(out).toString('base64') } }
}

const looks = []
for (const [folder, era, keys] of PRESETS) {
  const file = JSON.parse(readFileSync(join(root, folder, `${era}.json`), 'utf8'))
  const src = file.looks[0]
  const { team: _t, fhmTeamId: _f, from: _from, to: _to, ...look } = src
  look.name = `${folder} (${era})`
  look.presetKeys = keys
  const home = src.homeHalf ?? 0
  let note = ''
  if (light(src.palette, home) >= WHITE) {
    if (light(src.palette, 1 - home) < WHITE) {
      const pal = src.palette, dark = 1 - home
      look.palette = [...pal.slice(dark * 16, dark * 16 + 16), ...pal.slice(home * 16, home * 16 + 16)]
      delete look.homeHalf
      note = 'white at home: home and away flipped'
    }
    else note = 'white home and away: kept as is'
  }
  // The new team's centre ice (the home place's) is 48 x 48. A look made on a place whose centre ice
  // is 64 x 32 (Cleveland, Hartford, the Wanderers) has its logo in the middle 32 columns: cut to the
  // logo and centred in 48 x 48, or it would show cut off and to one side (Sean 2026-12-21).
  if (look.centreIce) look.centreIce = fitIce(look.centreIce, 48, 48)
  looks.push(look)
  console.log(`${look.name.padEnd(36)} ${keys[0]}  home ${look.homeHalf ?? 0}${note ? `  (${note})` : ''}`)
}
writeFileSync(out, JSON.stringify({ file: 'NHL94 Franchise team looks', version: 1, name: 'NHL expansion presets', looks }))
console.log(`\n${looks.length} looks written to ${out}`)
