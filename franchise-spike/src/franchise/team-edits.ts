import type { TeamLeagueEntry } from './structure'
// A team as the player has changed it in the Team editor: names, home and away colours, organ
// songs, logos, banners and banner colours, and its players (names, numbers and ratings: the only
// part that changes how a team plays).
// Edits are kept with the season (by team key) and laid over the league file's teams, so the
// hub, the banners and every game's ROM see the team as edited.
import type { PictureKind } from '../../../NOSE4Web Source/src/core/pictureset'
import type { League } from '../league-data'
import type { Picture } from '../../../NOSE4Web Source/src/core/graphics'

// A default logo (a crest): a ring, its inside, a letter and a stripe under the letter, each one of
// the team's home uniform colours (slot numbers), so the centre-ice logo can use them too.
export interface CrestStyle {
  ring: number
  fill: number
  letter: number
  stripe: number | null   // null: no stripe
  text: string            // the letter, or two letters (the SNES's default logo)
}

export interface AlternateJersey {
  name: string                                   // "Third", "Heritage"...
  palette: number[]                              // its 16 colours, as a uniform's
  logo?: { picture: Picture; palette: number[] } // its menu logo
  centreIce?: Picture                            // its centre ice logo
  centreIceColours?: number[]                    // that logo's own 16 colours (missing: the rink's)
  centreIceJersey?: boolean                      // drawn in this jersey's colours (they follow it)
  bannerColours?: number[]                       // the team banner's 16 colours in its games (missing: the team's)
}
export const MAX_ALTERNATES = 3

export interface TeamEdit {
  names?: string[]                  // location, initials, name, stadium
  palette?: number[]                // 32 colour words: the home strip's 16, then the away strip's
  songs?: number[]                  // the six organ songs (SNES: song pointers)
  bannerColours?: number[]          // Genesis: the menu banners' top and bottom stripes; SNES: the banner block's 16 colours
  bannerText?: string               // Genesis: what lettered banners read; SNES: the banner name (placeName)
  snesLogo?: { picture: Picture; palette: number[] }  // SNES: the team logo and its colours
  snesCentreIce?: Picture                             // SNES: the centre ice logo, in the colours it is drawn in
  // SNES: the team's own centre ice colours (16 words, colour 0 unused), for a logo brought from
  // another team's look; none: its place's own.
  snesCentreIceColours?: number[]
  // SNES: the centre ice logo is drawn in the home uniform's colours (its colour k is the uniform's
  // colour k), so it follows the uniform as it changes.
  snesCentreIceJersey?: boolean
  // SNES: which half of the palette is the home uniform, set by the Team editor (Sean 2026-11-27: so
  // editing or swapping uniforms never moves them). Missing: the season's rule (the first half, or
  // the lighter one where teams wear light at home).
  homeHalf?: 0 | 1
  // SNES: the score box's small logo (24x16, NOSE4Web's snesscorelogos), or 'letters' for the
  // team's three letters in its place.
  snesScoreLogo?: { picture: Picture; palette: number[] } | 'letters'
  // SNES: shows its score logo while the league's switch (FranchiseSave.scoreLogos) has them off.
  snesScoreLogoOn?: boolean
  crest?: CrestStyle                // how the default logo looks
  // SNES: alternate jerseys (Sean 2026-11-27), up to 3 (5 with home and away), picked per game
  // before Play or Watch; each may bring its own menu logo and centre ice logo for that game.
  alternates?: AlternateJersey[]
  // The roster as edited: each player's name, jersey number (two decimal digits in a byte, 0x61 for
  // 61) and 14 ratings, in the league file's order. photo: his own picture (SNES: 48x48 in the
  // team's photo colours) or 'default' (the game's stand-in); photoOf: the player whose photo he
  // shows (by name), when copied from another.
  players?: PlayerEdit[]
  // Skaters moved between forward and defence, by league-file roster index (the roster is reordered
  // to match, and the lines with it).
  positions?: Record<number, 'F' | 'D'>
  // Players created in the Team editor, after the league file's (roster index = league count + n).
  added?: AddedPlayer[]
  // A picture as a PNG the editor made, 'letter' for a banner lettered with bannerText, or 'crest'
  // for a logo that is the default logo (crest).
  pictures?: Partial<Record<PictureKind, Uint8Array | 'letter' | 'crest'>>
  // College (Sean 2026-11-25, Team editor > Names): the school's home state, rivals (keys) and grades.
  school?: { state?: string; rivals?: string[]; grades?: Partial<import('./grades').SchoolGrades> }
}

export interface PlayerEdit {
  name: string
  jersey: number
  attributes: number[]
  photo?: Picture | 'default'
  photoOf?: string
  // His preferred position (C, LW, RW, LD, RD), for the app's lines; the game itself only knows F/D/G.
  pref?: string
}

// `prospect`: called up from the team's prospects (Players tab), with his biography.
export interface AddedPlayer extends PlayerEdit { role: 'G' | 'F' | 'D'; prospect?: boolean; bio?: unknown }

// NOSE4Web's roster limits (roster.ts): 26 players, 4 goalies, 15 forwards and 15 defencemen.
export const ROSTER_MOST = 26, GOALIES_MOST = 4, SKATER_GROUP_MOST = 15

export type TeamPart = 'names' | 'palette' | 'songs' | 'bannerColours' | 'bannerText' | 'pictures'

export const isEmptyEdit = (e: TeamEdit) =>
  Object.entries(e).every(([, v]) => v === undefined || (typeof v === 'object' && !Array.isArray(v) && !(v instanceof Uint8Array) && Object.keys(v).length === 0))

// The centre ice colours of a logo drawn in the home uniform's: the uniform's colours 1 to 15.
export const jerseyIceColours = (palette: number[], half: 0 | 1 = 0) => [0, ...palette.slice(half * 16 + 1, half * 16 + 16)]

// The league with each edited team (by team number from 0) as edited.
// `scoreLogos`: the league's switch for score box logos; off, a team shows its letters unless its edit
// turns its logo on.
function schoolOf(l: TeamLeagueEntry, s: NonNullable<TeamEdit['school']>): TeamLeagueEntry {
  const rivals = s.rivals ?? l.rivals
  return {
    ...l, state: s.state ?? l.state, rivals, rival: s.rivals ? s.rivals[0] ?? null : l.rival,
    ...(s.grades ? { school: { nhlPotential: 50, tradition: 50, facilities: 50, academics: 50, ...l.school, ...Object.fromEntries(Object.entries(s.grades).filter(([, v]) => v !== undefined)) } } : {}),
  }
}

export function withTeamEdits(league: League, edits: Map<number, TeamEdit>, scoreLogos = false): League {
  if (edits.size === 0 && scoreLogos) return league
  const teams = league.teams.map((t, i) => {
    const e = edits.get(i)
    if (!e) return t
    const snes = t.snesSongs !== undefined || t.placeName !== undefined
    // Edited players keep the name the league file gave them for finding their photo (snes-photos.ts).
    const own = e.players && e.players.length === t.players.length
      ? e.players.map((pl, k) => ({ ...t.players[k], ...pl, photoName: pl.photoOf ?? (t.players[k] as { photoName?: string }).photoName ?? t.players[k].name }))
      : t.players
    // Created players (their photo: copied from someone, else the game's default).
    const edited = [...own, ...(e.added ?? []).map(({ role: _r, ...pl }) => ({ ...pl, photoName: pl.photoOf ?? pl.name }))]
    // Forwards and defencemen moved: the roster in its new order, and the lines renumbered.
    const order = rosterOrder(t, e)
    const players = order.map((k) => edited[k])
    const newOf = new Map(order.map((k, at) => [k + 1, at + 1]))
    const lines = !isIdentityOrder(order) ? t.lines.map((line) => line.map((x) => (x > 0 ? newOf.get(x) ?? x : x))) : t.lines
    const same = isIdentityOrder(order) && !e.added?.length
    const forwards = same ? t.forwards : countRole(t, e, 'F')
    const g = countRole(t, e, 'G')
    return {
      ...t, names: e.names ?? t.names, palette: e.palette ?? t.palette, players, lines,
      ...(e.school && (t as { league?: object }).league ? { league: schoolOf((t as unknown as { league: TeamLeagueEntry }).league, e.school) } : {}),
      ...(same ? {} : { forwards, defense: countRole(t, e, 'D'), goalieNibbles: [0, 1, 2, 3].map((i) => (i < g ? t.goalieNibbles[i] || 1 : 0)) }),
      ...(snes
        ? { snesSongs: e.songs ?? t.snesSongs, placeName: e.bannerText ?? t.placeName }
        : { songs: e.songs ?? t.songs }),
    }
  })
  const snesPictures = { logos: { ...(league.snesPictures?.logos ?? {}) }, centreIce: { ...(league.snesPictures?.centreIce ?? {}) } }
  for (const [i, e] of edits) {
    if (e.snesLogo) snesPictures.logos[i] = e.snesLogo
    if (e.snesCentreIce) snesPictures.centreIce[i] = e.snesCentreIce
  }
  const snesScoreLogos = { ...(league.snesScoreLogos ?? {}) }
  for (const [i, e] of edits) if (e.snesScoreLogo) snesScoreLogos[i] = e.snesScoreLogo
  // Off: letters for every team not turned on (one with no logo of its own shows its place's).
  if (!scoreLogos) league.teams.forEach((_, i) => { if (!edits.get(i)?.snesScoreLogoOn) snesScoreLogos[i] = 'letters' })
  const snesCentreIceColours = { ...(league.snesCentreIceColours ?? {}) }
  for (const [i, e] of edits) {
    if (e.snesCentreIce && e.snesCentreIceJersey) snesCentreIceColours[i] = jerseyIceColours(teams[i].palette, e.homeHalf ?? 0)
    else if (e.snesCentreIceColours?.length === 16) snesCentreIceColours[i] = e.snesCentreIceColours
  }
  const pictures = new Map(league.pictures)
  const bannerColours = { ...(league.bannerColours ?? {}) }
  const bannerText = { ...(league.bannerText ?? {}) }
  const crests = { ...(league.crests ?? {}) }
  for (const [i, e] of edits) {
    if (e.bannerColours) bannerColours[i] = e.bannerColours
    if (e.bannerText !== undefined) bannerText[i] = e.bannerText
    if (e.crest) crests[i] = e.crest
    const own = e.pictures
    if (!own || Object.keys(own).length === 0) continue
    const kept = (pictures.get(i) ?? []).filter((p) => !(p.kind in own))
    const made = Object.entries(own).flatMap(([kind, v]) =>
      v instanceof Uint8Array ? [{ kind: kind as PictureKind, file: { name: `edited_${kind}.png`, bytes: v } }] : [])
    pictures.set(i, [...kept, ...made])
  }
  const snesAlternates = { ...(league.snesAlternates ?? {}) }
  for (const [i, e] of edits) if (e.alternates?.length) snesAlternates[i] = e.alternates
  const snesHomeHalf = { ...(league.snesHomeHalf ?? {}) }
  for (const [i, e] of edits) if (e.homeHalf !== undefined) snesHomeHalf[i] = e.homeHalf
  return { ...league, teams, pictures, bannerColours, bannerText, crests, snesPictures, snesScoreLogos, snesCentreIceColours, snesAlternates, snesHomeHalf }
}

// The roster's order with the edit's moves between forward and defence: the goalies as they are,
// then the forwards, then the defencemen, each in the league file's order. Each entry is a league
// file roster index (0-based); IDENTITY where nothing moved.
const goalies = (t: { goalieNibbles: number[] }) => { for (let i = 3; i >= 0; i--) if (t.goalieNibbles[i]) return i + 1; return 0 }
type RosterTeam = { goalieNibbles: number[]; forwards: number; players: unknown[] }
// A player's role by roster index: the league file's (with moves), then the created players'.
export const roleOf = (t: RosterTeam, e: TeamEdit, k: number): 'G' | 'F' | 'D' =>
  k >= t.players.length ? e.added?.[k - t.players.length]?.role ?? 'F'
    : k < goalies(t) ? 'G' : e.positions?.[k] ?? (k - goalies(t) < t.forwards ? 'F' : 'D')
const rosterSize = (t: RosterTeam, e: TeamEdit) => t.players.length + (e.added?.length ?? 0)
export const countRole = (t: RosterTeam, e: TeamEdit, r: 'G' | 'F' | 'D') =>
  Array.from({ length: rosterSize(t, e) }, (_, k) => roleOf(t, e, k)).filter((x) => x === r).length
export function rosterOrder(t: RosterTeam, e: TeamEdit): number[] {
  const n = rosterSize(t, e)
  if ((!e.positions || !Object.keys(e.positions).length) && !e.added?.length) return withIdentity(n)
  const all = Array.from({ length: n }, (_, k) => k)
  const order = [...all.filter((k) => roleOf(t, e, k) === 'G'), ...all.filter((k) => roleOf(t, e, k) === 'F'), ...all.filter((k) => roleOf(t, e, k) === 'D')]
  return order.every((k, at) => k === at) ? withIdentity(n) : order
}
// The unchanged order, marked as such (the same array object each time for a length).
const identities = new Map<number, number[]>()
function withIdentity(n: number): number[] {
  let id = identities.get(n)
  if (!id) { id = Array.from({ length: n }, (_, k) => k); identities.set(n, id); (id as unknown as { identity: true }).identity = true }
  return id
}
export const isIdentityOrder = (order: number[]) => !!(order as unknown as { identity?: true }).identity
