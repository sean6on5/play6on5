// Team logos for FHM seasons (Sean 2026-11-23): the project's `Logos` folder, beside `FHM Season
// Exports`:
//   Historical (NHL)/ABR_19931994-19951996_dark.svg  a logo with the seasons it was used
//   Historical (NHL)/ABR_dark.svg, 2026-27 (NHL)/     today's logo
//   2026-27 (NCAA)/<School>.png                       college logos, by school name
// The "light" version is used (Sean 2026-11-24; was dark), else the dark one where a logo has no light file. Each is drawn to a picture, cropped to the logo and kept as a PNG
// (base64) in the league file; the app makes the menu and centre ice logos from it at set-up.
import fs from 'node:fs'
import path from 'node:path'
import { Resvg } from '@resvg/resvg-js'
import { PNG } from 'pngjs'

const SIZE = 512   // the longest side kept

// FHM's abbreviation to the logo files' (by season where a franchise's letters changed).
export function logoAbbr(abbr: string, nickname: string, start: number): string {
  if (/north stars/i.test(nickname)) return 'MNS'
  if (/seals/i.test(nickname)) return start >= 1970 ? 'CGS' : 'OAK'
  if (/jets/i.test(nickname) && start < 1996) return 'WIN'
  if (/coyotes/i.test(nickname)) return start >= 2014 ? 'ARI' : 'PHX'
  if (/thrashers/i.test(nickname)) return 'ATL'
  if (/flames/i.test(nickname) && start < 1980) return 'AFM'
  if (/rockies/i.test(nickname)) return 'CLR'
  if (/scouts/i.test(nickname)) return 'KCS'
  return ({ WAS: 'WSH', HAR: 'HFD', NAS: 'NSH', CBS: 'CBJ', CAL: 'CGS' } as Record<string, string>)[abbr] ?? abbr
}

export interface TeamLogo { png: string; file: string; dated: boolean }

// The logo for a team in the season starting `start`: the dated dark logo whose seasons include it,
// else today's (dated: false), else none.
export function nhlLogo(dir: string, abbr: string, nickname: string, start: number): TeamLogo | null {
  const a = logoAbbr(abbr, nickname, start)
  const hist = path.join(dir, 'Historical (NHL)')
  const files = fs.existsSync(hist) ? fs.readdirSync(hist) : []
  for (const kind of ['light', 'dark']) {
    for (const f of files) {
      // ABR_19931994-19951996_light.svg, or one season: ABR_19931994_light.svg
      const m = f.match(new RegExp(`^([A-Z]+)_(\\d{4})\\d{4}(?:-(\\d{4})\\d{4})?_${kind}\\.svg$`))
      if (m && m[1] === a && Number(m[2]) <= start && start <= Number(m[3] ?? m[2])) return { png: svgPng(path.join(hist, f)), file: f, dated: true }
    }
  }
  for (const kind of ['light', 'dark']) {
    for (const p of [path.join(dir, '2026-27 (NHL)', `${a}_${kind}.svg`), path.join(hist, `${a}_${kind}.svg`)]) {
      if (fs.existsSync(p)) return { png: svgPng(p), file: path.basename(p), dated: false }
    }
  }
  return null
}

// A college's logo by its name (FHM's, or the app's NCAA name).
export function collegeLogo(dir: string, ...names: string[]): TeamLogo | null {
  const d = path.join(dir, '2026-27 (NCAA)')
  if (!fs.existsSync(d)) return null
  const files = fs.readdirSync(d)
  const plain = (s: string) => s.toLowerCase().replace(/[^a-z]/g, '')
  // Each name as it is, then without a final "State" ("St. Cloud.png" for St. Cloud State).
  for (const n of [...names, ...names.map((x) => x.replace(/\s+State$/i, ''))]) {
    if (!n) continue
    const f = files.find((x) => plain(x.replace(/\.png$/i, '')) === plain(n))
    if (f) return { png: pngPng(path.join(d, f)), file: f, dated: false }
  }
  return null
}

function svgPng(file: string): string {
  const r = new Resvg(fs.readFileSync(file), { fitTo: { mode: 'width', value: 1200 }, background: 'rgba(0,0,0,0)' }).render()
  return cropped(new Uint8Array(r.pixels), r.width, r.height)
}
function pngPng(file: string): string {
  const p = PNG.sync.read(fs.readFileSync(file))
  return cropped(new Uint8Array(p.data), p.width, p.height)
}
// Cropped to the logo (its see-through margin gone), the longest side at most SIZE.
function cropped(rgba: Uint8Array, w: number, h: number): string {
  let x0 = w, y0 = h, x1 = -1, y1 = -1
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (rgba[(y * w + x) * 4 + 3] >= 16) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y }
  if (x1 < 0) throw new Error('an empty logo')
  const cw = x1 - x0 + 1, ch = y1 - y0 + 1, k = Math.min(1, SIZE / Math.max(cw, ch))
  const ow = Math.max(1, Math.round(cw * k)), oh = Math.max(1, Math.round(ch * k))
  const out = new PNG({ width: ow, height: oh })
  // Each pixel takes the source pixel at its middle (no blending: the app picks colours by area).
  for (let y = 0; y < oh; y++) for (let x = 0; x < ow; x++) {
    const sx = x0 + Math.min(cw - 1, Math.floor((x + 0.5) / k)), sy = y0 + Math.min(ch - 1, Math.floor((y + 0.5) / k))
    const s = (sy * w + sx) * 4, o = (y * ow + x) * 4
    out.data[o] = rgba[s]; out.data[o + 1] = rgba[s + 1]; out.data[o + 2] = rgba[s + 2]; out.data[o + 3] = rgba[s + 3]
  }
  return PNG.sync.write(out).toString('base64')
}
