// Placeholder looks for the World Juniors' countries (Sean 2026-11-30): the flag as the logo, a light
// home jersey and a dark away jersey in the flag's colours, the banner in them too.
import { nearestColorWord, SNES_COLORS } from '../../../NOSE4Web Source/src/core/color'
import type { RomProject } from '../../../NOSE4Web Source/src/core/rom'
import type { TeamEdit } from '../franchise/team-edits'
import { countryOf } from '../franchise/wjc'
import { logosFromPng, withLook, lookFor, loadLibrary, readLooksFile, type TeamLook } from './team-looks'
import { fhmBanner } from './team-editor'

const hex = (r: number, g: number, b: number) => '#' + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('')
const rgbOf = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))
const lum = (h: string) => { const [r, g, b] = rgbOf(h); return r * 0.3 + g * 0.59 + b * 0.11 }
const shade = (h: string, k: number) => { const [r, g, b] = rgbOf(h); return hex(r * k, g * k, b * k) }
const dist = (a: string, b: string) => Math.hypot(...rgbOf(a).map((v, i) => v - rgbOf(b)[i]))

// A flag's colours by how much of it each covers (near shades merged), the biggest first.
async function flagColours(bytes: Uint8Array): Promise<string[]> {
  const bmp = await createImageBitmap(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'image/png' }))
  const c = new OffscreenCanvas(bmp.width, bmp.height), g = c.getContext('2d')!
  g.drawImage(bmp, 0, 0)
  const px = g.getImageData(0, 0, bmp.width, bmp.height).data
  const found: { c: string; n: number }[] = []
  for (let i = 0; i < px.length; i += 4) {
    if (px[i + 3] < 128) continue
    const h = hex(px[i], px[i + 1], px[i + 2])
    const near = found.find((f) => dist(f.c, h) < 60)
    if (near) near.n++; else found.push({ c: h, n: 1 })
  }
  const total = found.reduce((s, f) => s + f.n, 0)
  return found.filter((f) => f.n / total > 0.04).sort((a, b) => b.n - a.n).map((f) => f.c)
}

const cache = new Map<string, Promise<TeamEdit>>()
// The country's look on a ROM place (`slot`), over the template's palette (its other colours: skin,
// sticks). Sean's own country looks first (Sean 2026-12-15): the looks library kept in this browser,
// then Team Looks\International as the app has it (public/looks/international.nhl94look.json), by
// the country's short name and the season (`year`: the year it starts); else the flag look below.
export function countryEdit(rom: Uint8Array, project: RomProject, slot: number, code: string, template: number[], year = new Date().getFullYear()): Promise<TeamEdit> {
  const k = `${code}:${slot}:${year}`
  let got = cache.get(k)
  if (!got) {
    got = (async () => {
      const look = await countryLook(code, year)
      if (look) { try { return withLook(rom, project, slot, {}, look, false, template).edit } catch (e) { console.warn('country look', code, e) } }
      return make(rom, project, slot, code, template)
    })()
    cache.set(k, got)
  }
  return got
}
let builtIn: Promise<TeamLook[]> | null = null
async function countryLook(code: string, year: number): Promise<TeamLook | undefined> {
  builtIn ??= fetch('looks/international.nhl94look.json', { cache: 'no-cache' }).then(async (r) => (r.ok ? readLooksFile(await r.text()).looks : [])).catch(() => [])
  const team = { league: { key: code } } as unknown as Parameters<typeof lookFor>[1]
  const lib = (await loadLibrary().catch(() => undefined))?.looks ?? []
  return lookFor(lib, team, year) ?? lookFor(await builtIn, team, year)
}

async function make(rom: Uint8Array, project: RomProject, slot: number, code: string, template: number[]): Promise<TeamEdit> {
  const bytes = new Uint8Array(await (await fetch(`flags/${countryOf(code).flag}.png`)).arrayBuffer())
  const cols = await flagColours(bytes)
  // Light: the flag's lightest colour if it's light (white mostly), else white. Dark: its biggest
  // other colour (darkened if it's light itself). Stripe: the next one, else the light.
  const lightest = cols.slice().sort((a, b) => lum(b) - lum(a))[0] ?? '#ffffff'
  const L = lum(lightest) > 170 ? lightest : '#ffffff'
  let D = cols.find((c) => dist(c, L) > 60) ?? '#202060'
  if (lum(D) > 150) D = shade(D, 0.6)
  const S = cols.find((c) => dist(c, L) > 60 && dist(c, D) > 60) ?? L
  const pants = lum(D) < 90 ? D : '#101010'
  const w = (h: string) => nearestColorWord(h, SNES_COLORS)
  const palette = template.slice()
  const home: Record<number, string> = { 12: L, 11: shade(L, 0.78), 3: L, 6: L, 13: D, 8: D, 10: S, 9: D, 4: pants, 5: L }
  const away: Record<number, string> = { 12: D, 11: shade(D, 0.72), 3: D, 6: D, 13: L, 8: L, 10: S, 9: L, 4: pants, 5: D }
  for (const [i, c] of Object.entries(home)) palette[+i] = w(c)
  for (const [i, c] of Object.entries(away)) palette[16 + +i] = w(c)
  let edit: TeamEdit = { palette, homeHalf: 0 }
  const banner = fhmBanner(project, slot, [D, S, L])
  if (banner) edit = { ...edit, bannerColours: banner }
  try {
    let b64 = ''; for (const x of bytes) b64 += String.fromCharCode(x)
    const logos = await logosFromPng(rom, project, slot, btoa(b64), palette.slice(0, 16))
    edit = { ...edit, ...logos }
  } catch (e) { console.warn('flag logo', code, e) }
  return edit
}
