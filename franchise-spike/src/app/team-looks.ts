// Team looks: a team's identity (names, uniform colours, logos, banner, score logo, organ songs) in
// a file of its own, to share with a friend or to keep a library of looks by era.
//
// A file holds one look or many. Each look can say which team it's for (the team's short name, and
// Franchise Hockey Manager's franchise id, which stays the same when a team moves or renames) and
// the seasons it's for (from-to, by the year a season starts). A library applies to every team it
// has a look for in the season's year: era-correct looks for historic seasons.
//
// SNES only for now. Logos and score logos carry their own colours. The centre ice logo is kept as
// a picture in full colour and fitted to the team's place on import, as the Team editor's Import
// does (a place's centre ice has only its own colours).
import { colorRgb, nearestColorWord, SNES_COLORS } from '../../../NOSE4Web Source/src/core/color'
import type { Picture } from '../../../NOSE4Web Source/src/core/graphics'
import type { RomProject } from '../../../NOSE4Web Source/src/core/rom'
import { snesBlockColours } from '../../../NOSE4Web Source/src/core/snesblockcolours'
import { NO_SNES_PICTURE_EDITS, snesCentreIce, snesCentreIceFromImage, snesLogo, type SnesPictureEdits } from '../../../NOSE4Web Source/src/core/snespictures'
import { snesScoreLogo, snesScoreLogosSupported } from '../../../NOSE4Web Source/src/core/snesscorelogos'
import { jerseyIceColours, type AlternateJersey, type CrestStyle, type TeamEdit } from '../franchise/team-edits'
import type { SchoolGradeKey } from '../franchise/grades'
import { decodeJson, encodeJson } from './saves'
import { loadValue, saveValue, deleteValue } from '../store'
import type { Franchise } from './franchise'
import { logoSource, menuLogoFrom, readLogoSource, shrinkLogo } from './logo-scale'

export const LOOK_FILE = 'NHL94 Franchise team looks'

export interface TeamLook {
  name: string                 // "Mighty Ducks of Anaheim, 1993-2006"
  team?: string                // the team's short name (key) it's for
  fhmTeamId?: number           // or Franchise Hockey Manager's franchise id
  from?: number                // the seasons it's for, by the year each starts (1993 for 1993-94)
  to?: number
  platform: 'snes'
  names?: string[]             // location, initials, name, arena
  palette: number[]            // 32 colour words: home, then away
  bannerText?: string
  bannerColours?: number[]     // the banner block's 16 colours
  songs?: number[]
  crest?: CrestStyle
  logo?: { picture: Picture; palette: number[] }
  centreIce?: { width: number; height: number; rgba: Uint8Array }
  scoreLogo?: { picture: Picture; palette: number[] } | 'letters'
  alternates?: AlternateJersey[]   // alternate jerseys and their own logos (Sean 2026-11-27)
  homeHalf?: 0 | 1                 // which uniform is home, where set (Sean 2026-11-27)
  presetKeys?: string[]            // an expansion preset's short names to try, in order (tools/expansion-presets.mjs)
  school?: PresetSchool            // an NCAA expansion preset's school (tools/ncaa-expansion-presets.ts)
}
// What an NCAA expansion preset fills Create a school in with, beside its names and look.
export interface PresetSchool {
  state: string
  conference: string
  rivals: string[]                               // schools' locations ("Georgia Tech")
  roster: { F: number; D: number; G: number }    // made-up players' grades, 1 (E) to 5 (A)
  grades: Record<SchoolGradeKey, number>
  usOnly?: boolean                               // a service academy
}
export interface LooksFile { file: typeof LOOK_FILE; version: 1; name: string; looks: TeamLook[] }

export const looksFileText = (f: LooksFile) => encodeJson(f)
export function readLooksFile(text: string): LooksFile {
  let data: LooksFile
  try { data = decodeJson<LooksFile>(text) } catch { throw new Error("That file isn't a team look (it isn't JSON).") }
  if (data?.file !== LOOK_FILE || !Array.isArray(data.looks)) throw new Error("That file isn't a team look from this app.")
  return data
}
export const lookFileName = (name: string) => `${name.replace(/[^A-Za-z0-9 _-]+/g, '').trim().replace(/\s+/g, '_') || 'team_look'}.nhl94look.json`

// "1993-2006", "1993", "1993-" or blank.
export function parseYears(text: string): { from?: number; to?: number } | null {
  const t = text.trim()
  if (!t) return {}
  const m = /^(\d{4})\s*(?:[--to]+\s*(\d{4})?)?$/.exec(t)
  if (!m) return null
  const from = Number(m[1]), to = m[2] ? Number(m[2]) : /[--]|to/.test(t) ? undefined : from
  return { from, ...(to !== undefined ? { to } : {}) }
}
export const yearsText = (l: TeamLook) => (l.from === undefined && l.to === undefined ? 'any season' : l.from === l.to ? `${l.from}-${String((l.from ?? 0) + 1).slice(2)}` : `${l.from ?? '...'} to ${l.to ?? 'now'}`)

// ------------------------------------------------------------------ a team's look, as it is now

interface TeamLike { names: string[]; palette: number[]; placeName?: string; snesSongs?: number[]; fhm?: { teamId?: number }; league?: { key?: string } }

export function currentLook(rom: Uint8Array, p: RomProject, slot: number, team: TeamLike, edit: TeamEdit, name: string): TeamLook {
  const count = p.teams.length
  const edits: SnesPictureEdits = {
    logos: edit.snesLogo ? { [slot]: edit.snesLogo } : {},
    centreIce: edit.snesCentreIce ? { [slot]: edit.snesCentreIce } : {},
  }
  const look: TeamLook = {
    name, team: team.league?.key, ...(team.fhm?.teamId !== undefined ? { fhmTeamId: team.fhm.teamId } : {}), platform: 'snes',
    names: team.names.slice(), palette: team.palette.slice(), bannerText: edit.bannerText ?? team.placeName,
  }
  try { look.bannerColours = edit.bannerColours?.length === 16 ? edit.bannerColours.slice() : snesBlockColours(p, slot) ?? undefined } catch { /* not in this ROM */ }
  if (edit.songs) look.songs = edit.songs.slice()
  if (edit.crest) look.crest = edit.crest
  if (edit.alternates?.length) look.alternates = edit.alternates
  if (edit.homeHalf !== undefined) look.homeHalf = edit.homeHalf
  try { look.logo = snesLogo(rom, count, edits, slot) } catch { /* not readable */ }
  try {
    const ice = snesCentreIce(rom, count, edits, slot)
    const own = edit.snesCentreIceJersey ? jerseyIceColours(edit.palette ?? team.palette, edit.homeHalf ?? 0) : edit.snesCentreIceColours
    if (ice.ownColours && own?.length === 16) { const row = ice.rows[0]; for (let i = 1; i < 16; i++) ice.palette[row * 16 + i] = own[i] }
    const { width, height, pixels } = ice.picture, rgba = new Uint8Array(width * height * 4)
    pixels.forEach((px, i) => { if (px) rgba.set([...colorRgb(ice.palette[px], SNES_COLORS), 255], i * 4) })
    look.centreIce = { width, height, rgba }
  } catch { /* not readable */ }
  if (snesScoreLogosSupported(p)) {
    try { look.scoreLogo = edit.snesScoreLogo ?? snesScoreLogo(p, slot) ?? 'letters' } catch { /* not readable */ }
  }
  return look
}

// The team's edit with the look's identity in it (players and lines untouched). `names`: the
// look's names too, or the team keeps its own.
export function withLook(rom: Uint8Array, p: RomProject, slot: number, edit: TeamEdit, look: TeamLook, names: boolean, teamPalette: number[]): { edit: TeamEdit; notes: string[] } {
  const notes: string[] = []
  const next: TeamEdit = { ...edit }
  // The parts a look replaces: what it has, and nothing left from the team's old look.
  for (const k of ['palette', 'bannerText', 'bannerColours', 'songs', 'crest', 'snesLogo', 'snesCentreIce', 'snesCentreIceColours', 'snesCentreIceJersey', 'snesScoreLogo', 'pictures', 'alternates', 'homeHalf'] as const) delete next[k]
  if (names && look.names?.length === 4) next.names = look.names.slice()
  if (look.palette?.length === 32) next.palette = look.palette.slice()
  if (look.bannerText !== undefined) next.bannerText = look.bannerText
  if (look.bannerColours?.length === 16) next.bannerColours = look.bannerColours.slice()
  if (look.songs) next.songs = look.songs.slice()
  if (look.crest) next.crest = look.crest
  if (look.logo) next.snesLogo = look.logo
  if (look.scoreLogo) next.snesScoreLogo = look.scoreLogo
  if (look.alternates?.length) next.alternates = look.alternates.slice(0, 3)
  if (look.homeHalf !== undefined) next.homeHalf = look.homeHalf
  if (look.centreIce) {
    try {
      // In the logo uniform's colours (the home half where set: Sean 2026-11-29, the whole palette went
      // in, so its first half's colours were matched while the game showed the other's).
      const pal = next.palette ?? teamPalette, h = next.homeHalf ?? 0
      const made = centreIceFrom(rom, p, slot, look.centreIce.rgba, look.centreIce.width, look.centreIce.height, pal.slice(h * 16, h * 16 + 16))
      Object.assign(next, iceEdit(made))
    } catch (e) { notes.push(`Centre ice: ${(e as Error).message}`) }
  }
  return { edit: next, notes }
}

// A centre ice logo from a full-colour picture, for a team's place: where the place has centre ice
// colours of its own, they become the picture's (its 15 most used), so it shows in its own colours;
// otherwise the rink's nearest colours.
export function centreIceFrom(rom: Uint8Array, p: RomProject, slot: number, rgba: Uint8Array | Uint8ClampedArray, width: number, height: number, jersey?: number[]): { picture: Picture; colours?: number[]; palette: number[]; jersey?: boolean } {
  const like = snesCentreIce(rom, p.teams.length, NO_SNES_PICTURE_EDITS, slot)
  if (!(like.ownColours && width * height <= like.picture.width * like.picture.height)) {
    return { picture: snesCentreIceFromImage(rgba, width, height, like), palette: like.palette }
  }
  const row = like.rows[0]
  // In the home uniform's colours only: each pixel its nearest of them (colour k is the uniform's k).
  if (jersey) {
    const colours = jerseyIceColours(jersey)
    const slots = jerseyIceSlots(jersey).map((k) => ({ k, rgb: colorRgb(colours[k], SNES_COLORS) }))
    const pixels = new Uint8Array(width * height)
    for (let i = 0; i < width * height; i++) {
      if (rgba[i * 4 + 3] < 128) continue
      let best = slots[0].k, d = Infinity
      const px = [rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2]]
      for (const { k, rgb: [r, g, b] } of slots) { if (!logoMayUse(k, px)) continue; const e = (r - rgba[i * 4]) ** 2 + (g - rgba[i * 4 + 1]) ** 2 + (b - rgba[i * 4 + 2]) ** 2; if (e < d) { d = e; best = k } }
      pixels[i] = row * 16 + best
    }
    const palette = like.palette.slice()
    for (let i = 1; i < 16; i++) palette[row * 16 + i] = colours[i]
    return { picture: { width, height, pixels }, colours, palette, jersey: true }
  }
  const counts = new Map<number, number>()
  const wordAt = (i: number) => nearestColorWord(`#${[rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2]].map((v) => v.toString(16).padStart(2, '0')).join('')}`, SNES_COLORS)
  for (let i = 0; i < width * height; i++) if (rgba[i * 4 + 3] >= 128) { const w = wordAt(i); counts.set(w, (counts.get(w) ?? 0) + 1) }
  const words = [...counts].sort((a, b) => b[1] - a[1]).slice(0, 15).map(([w]) => w)
  const rgb = words.map((w) => colorRgb(w, SNES_COLORS))
  const nearest = (i: number) => {
    let best = 0, d = Infinity
    rgb.forEach(([r, g, b], k) => { const e = (r - rgba[i * 4]) ** 2 + (g - rgba[i * 4 + 1]) ** 2 + (b - rgba[i * 4 + 2]) ** 2; if (e < d) { d = e; best = k } })
    return best
  }
  const pixels = new Uint8Array(width * height)
  for (let i = 0; i < width * height; i++) if (rgba[i * 4 + 3] >= 128) pixels[i] = row * 16 + 1 + nearest(i)
  const colours = [0, ...words, ...new Array(15 - words.length).fill(0)]
  const palette = like.palette.slice()
  for (let i = 1; i < 16; i++) palette[row * 16 + i] = colours[i]
  return { picture: { width, height, pixels }, colours, palette }
}

// The home uniform's colours 1 to 15 a logo may use, each different colour once (its first place):
// never skin (7); the stick (14) only for a logo's yellows, golds and browns (Sean 2026-11-24:
// greys went to the stick, and the shadow (15) suits them better; warm colours may have it).
export const NOT_LOGO_SLOTS = [7]
export const STICK_SLOT = 14
// A yellow, gold or brown (yellows and golds: hue 35-70°; browns: 15-35° and dark, so not orange; not greyish): the logo colours that may go to the stick.
export function isWarm(c: ArrayLike<number>): boolean {
  const r = c[0], g = c[1], b = c[2]
  const max = Math.max(r, g, b), min = Math.min(r, g, b)
  if (max < 40 || max - min < 0.25 * max) return false
  const h = max === r ? 60 * (((g - b) / (max - min)) % 6) : max === g ? 60 * ((b - r) / (max - min) + 2) : 60 * ((r - g) / (max - min) + 4)
  const hue = (h + 360) % 360
  return (hue >= 35 && hue <= 70) || (hue >= 15 && hue < 35 && max < 170)   // yellows and golds; browns (dark oranges)
}
// May a logo colour (rgb) take uniform slot k?
export const logoMayUse = (k: number, rgb: ArrayLike<number>) => k !== STICK_SLOT || isWarm(rgb)
export function jerseyIceSlots(palette: number[]): number[] {
  const seen = new Set<number>(), out: number[] = []
  // The stick last, so a colour it shares with another slot is that slot's (any logo colour may use it).
  for (const k of [1, 2, 3, 4, 5, 6, 8, 9, 10, 11, 12, 13, 15, STICK_SLOT]) if (!NOT_LOGO_SLOTS.includes(k) && !seen.has(palette[k])) { seen.add(palette[k]); out.push(k) }
  return out
}

// A team edit's centre ice fields for a made centre ice logo.
export function iceEdit(made: { picture: Picture; colours?: number[]; jersey?: boolean }): Pick<TeamEdit, 'snesCentreIce' | 'snesCentreIceColours' | 'snesCentreIceJersey'> {
  return { snesCentreIce: made.picture, snesCentreIceColours: made.jersey ? undefined : made.colours, snesCentreIceJersey: made.jersey || undefined }
}

// The library's look for a team in a season (by its year): FHM's franchise id first, then its short
// name; of several, the one for the fewest seasons.
export function lookFor(looks: TeamLook[], team: TeamLike, year: number): TeamLook | undefined {
  const inYears = (l: TeamLook) => (l.from === undefined || year >= l.from) && (l.to === undefined || year <= l.to)
  const span = (l: TeamLook) => (l.to ?? 9999) - (l.from ?? 0)
  const id = team.fhm?.teamId, key = team.league?.key
  const matches = (l: TeamLook) => inYears(l) && (id !== undefined && l.fhmTeamId !== undefined ? l.fhmTeamId === id : !!key && l.team === key)
  return looks.filter(matches).sort((a, b) => span(a) - span(b))[0]
}

// Every team the library has a look for in the season's year gets it. Returns the teams given one.
export function applyLibrary(f: Franchise, rom: Uint8Array, p: RomProject, lib: LooksFile): { applied: string[]; notes: string[] } {
  const year = Number(f.structure.season.slice(0, 4))
  const applied: string[] = [], notes: string[] = []
  for (const r of f.refs) {
    const team = f.league.teams[r.index] as unknown as TeamLike & { league?: { look?: number } }
    const look = lookFor(lib.looks, team, year)
    if (!look) continue
    const slot = team.league?.look ?? r.index
    const made = withLook(rom, p, slot, f.teamEdit(r.key), look, true, team.palette)
    f.save.teamEdits ??= {}
    f.save.teamEdits[r.key] = made.edit
    applied.push(r.key)
    notes.push(...made.notes.map((n) => `${r.name}: ${n}`))
  }
  if (applied.length) f.setTeamEdit(f.user.key, f.teamEdit(f.user.key))   // the league laid again with them
  return { applied, notes }
}

// The looks library kept in this browser, applied to every new season set up.
const LIBRARY = 'team-looks-library'
export const loadLibrary = () => loadValue<LooksFile>(LIBRARY)
export const saveLibrary = (f: LooksFile) => saveValue(LIBRARY, f)
export const forgetLibrary = () => deleteValue(LIBRARY)

export function download(name: string, text: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }))
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 2000)
}

// A team's menu logo and centre ice logo from a logo picture (a PNG, base64) that came with the
// league file (FHM seasons: tools/team-logos.ts), as Logos/Banners › Import a PNG makes them: the
// picture's main colours (at most 15), those close to a home uniform colour taken as it, the menu
// logo as big as fits, centre ice in the home uniform's colours.
export async function logosFromPng(rom: Uint8Array, p: RomProject, slot: number, png64: string, jersey: number[]): Promise<Partial<TeamEdit>> {
  const bytes = Uint8Array.from(atob(png64), (c) => c.charCodeAt(0))
  const raw = await readLogoSource(new Blob([bytes], { type: 'image/png' }))
  const found = logoSource(raw.rgba, raw.width, raw.height, 64).found
  const src = logoSource(raw.rgba, raw.width, raw.height, Math.max(1, Math.min(15, found)))
  const home = jerseyIceSlots(jersey).map((k) => ({ k, rgb: colorRgb(jersey[k], SNES_COLORS) }))
  src.colours = src.colours.map((c) => {
    let best = c, bd = 48 * 48 * 3
    for (const { k, rgb: h } of home) { if (!logoMayUse(k, c)) continue; const d = (h[0] - c[0]) ** 2 + (h[1] - c[1]) ** 2 + (h[2] - c[2]) ** 2; if (d < bd) { bd = d; best = [h[0], h[1], h[2]] } }
    return best as [number, number, number]
  })
  const out: Partial<TeamEdit> = {}
  const logo = menuLogoFrom(src)
  out.snesLogo = { picture: logo.picture, palette: logo.palette }
  const like = snesCentreIce(rom, p.teams.length, NO_SNES_PICTURE_EDITS, slot)
  const { width, height } = like.picture
  Object.assign(out, iceEdit(centreIceFrom(rom, p, slot, shrinkLogo(src, width, height), width, height, jersey)))
  return out
}
