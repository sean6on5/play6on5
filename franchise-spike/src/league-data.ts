// League data: a NOSE4Web project file (nhl94_project.json) with any number of teams, and
// optionally the picture set NOSE4Web exports alongside it ("Original Pictures"): each team's
// "NN_Team_Name_rink_logo.png" and the like, and "photos/NN_Team_Name/Player_Name.png".
// NN is the team's number in the file (01 = the first team).
import type { Team } from '../../NOSE4Web Source/src/core/team'
import type { HackChoices } from '../../NOSE4Web Source/src/core/hacks'
import { identifyPictureFile, type PictureKind } from '../../NOSE4Web Source/src/core/pictureset'
import { identifyPhotoFile } from '../../NOSE4Web Source/src/core/photoset'
import type { CrestStyle } from './franchise/team-edits'
import type { Picture } from '../../NOSE4Web Source/src/core/graphics'
import { MAX_ROSTER } from '../../NOSE4Web Source/src/core/roster'

export type LeagueTeam = Omit<Team, 'freeBytes'>

export interface LeagueFile { name: string; bytes: Uint8Array }

export interface League {
  name: string
  game: string
  platform: 'genesis' | 'snes'
  productCode: string
  teams: LeagueTeam[]
  // The hacks the league is played with (its ratings scale among them), where the file has them.
  hacks: Partial<HackChoices> | null
  // By team number from 0: that team's pictures, and its players' photos by file name of the player.
  pictures: Map<number, { kind: PictureKind; file: LeagueFile }[]>
  photos: Map<number, { player: string; file: LeagueFile }[]>
  // Banner and menu colours the league file changed from the ROM's, by team number from 0.
  menuPalettes: Record<number, number[]>
  // From the Team editor (team-edits.ts): banner stripe colours (top, bottom) and banner lettering.
  bannerColours?: Record<number, number[]>
  bannerText?: Record<number, string>
  crests?: Record<number, CrestStyle>   // the default logo's look, where the Team editor set it
  // SNES, from the Team editor, by league team: logos and centre ice logos (bannerColours holds the
  // banner block's 16 colours, and the teams' placeName their banner names).
  snesPictures?: { logos: Record<number, { picture: Picture; palette: number[] }>; centreIce: Record<number, Picture> }
  snesScoreLogos?: Record<number, { picture: Picture; palette: number[] } | 'letters'>   // the score box's logos
  snesCentreIceColours?: Record<number, number[]>   // centre ice colours of a team's own (from a team look)
  snesHomeHalf?: Record<number, 0 | 1>   // SNES: a team's home uniform's half, where the Team editor set it
  snesAlternates?: Record<number, import('./franchise/team-edits').AlternateJersey[]>   // SNES: each team's alternate jerseys
  snesHacks?: import('./snes-hacks').SeasonHacks   // the season's hack changes (Settings > Hacks), for building games
  // From a Franchise Hockey Manager season (tools/fhm-season.ts): prospects, free agents, the draft.
  extra?: import('./app/bio').LeagueExtra
  notes: string[]
}

export class LeagueError extends Error {}

const isInts = (v: unknown, length: number | null, max: number) =>
  Array.isArray(v) && (length === null || v.length === length) && v.every((n) => Number.isInteger(n) && n >= 0 && n <= max)

function checkTeam(t: LeagueTeam): string | null {
  if (!isInts(t?.palette, 32, 0xffff)) return 'colours'
  if (!isInts(t.teamBytes, null, 0xff)) return 'team ratings'
  if (!isInts(t.goalieNibbles, 4, 15)) return 'goalie lines'
  if (!Number.isInteger(t.forwards) || !Number.isInteger(t.defense)) return 'forward and defence counts'
  if (!Array.isArray(t.lines) || !t.lines.every((l) => isInts(l, null, 0xff))) return 'lines'
  if (!Array.isArray(t.players) || t.players.length < 1 || t.players.length > MAX_ROSTER) return `roster (1 to ${MAX_ROSTER} players)`
  if (!t.players.every((p) => typeof p?.name === 'string' && Number.isInteger(p.jersey) && isInts(p.attributes, 14, 15))) return 'players'
  if (!Array.isArray(t.names) || t.names.length !== 4 || !t.names.every((n) => typeof n === 'string')) return 'names'
  return null
}

export const leagueTeamName = (t: LeagueTeam) => `${t.names[0]} ${t.names[2]}`.trim()

export function readLeague(json: LeagueFile, pictureFiles: LeagueFile[] = []): League {
  let file: {
    file?: string; name?: string; game?: string; productCode?: string; teams?: LeagueTeam[]; hacks?: Partial<HackChoices>; menuPalettes?: Record<number, number[]>
    franchise?: import('./app/bio').LeagueExtra
  }
  try { file = JSON.parse(new TextDecoder().decode(json.bytes)) } catch { throw new LeagueError(`${json.name} isn't a JSON file.`) }
  if (file?.file !== 'NOSE4Web project') throw new LeagueError(`${json.name} isn't a NOSE4Web project file.`)
  const platform = file.game === 'NHL 94' ? 'genesis' : /^NHL '94 \(SNES\)/.test(file.game ?? '') ? 'snes' : null
  if (!platform) throw new LeagueError(`This league is for ${file.game ?? 'another game'}; only NHL 94 leagues (SNES or Genesis) work.`)
  if (!Array.isArray(file.teams) || file.teams.length < 2) throw new LeagueError('A league needs at least two teams.')
  file.teams.forEach((t, i) => {
    const bad = checkTeam(t)
    if (bad) throw new LeagueError(`Team ${i + 1} (${t?.names?.[0] ?? '?'}) in ${json.name}: its ${bad} can't be read.`)
  })

  const notes: string[] = []
  const pictures = new Map<number, { kind: PictureKind; file: LeagueFile }[]>()
  const photos = new Map<number, { player: string; file: LeagueFile }[]>()
  for (const f of pictureFiles) {
    const path = f.name.replace(/\\/g, '/')
    const photo = /(^|\/)photos\//i.test(path) ? identifyPhotoFile(path) : null
    if (photo) {
      if (photo.team < 0 || photo.team >= file.teams.length) { notes.push(`${path}: the league has no team ${photo.team + 1}.`); continue }
      photos.set(photo.team, [...(photos.get(photo.team) ?? []), { player: photo.player, file: f }])
      continue
    }
    const pic = identifyPictureFile(path)
    if (!pic) continue
    if (pic.team < 0 || pic.team >= file.teams.length) { notes.push(`${path}: the league has no team ${pic.team + 1}.`); continue }
    pictures.set(pic.team, [...(pictures.get(pic.team) ?? []), { kind: pic.kind, file: f }])
  }
  return {
    name: file.name ?? json.name.replace(/\.json$/i, ''),
    game: file.game!, platform, productCode: file.productCode ?? '',
    teams: file.teams, hacks: file.hacks ?? null, pictures, photos, notes,
    menuPalettes: file.menuPalettes && typeof file.menuPalettes === 'object' ? file.menuPalettes : {},
    ...(file.franchise && Array.isArray(file.franchise.draftPool) ? { extra: file.franchise } : {}),
  }
}
