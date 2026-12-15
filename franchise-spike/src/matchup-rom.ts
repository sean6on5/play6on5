// Builds the ROM for one game: the base ROM, the league's hacks, and the two teams of the
// matchup written over the ROM's first two teams (home in team 1, visitors in team 2), with
// their colours, names, songs, logos, banners and player photos. Game Setup is preset to
// those two teams and the league's settings, so nothing about the ROM's own 28 teams matters.
import { openRom, buildRom, type RomProject } from '../../NOSE4Web Source/src/core/rom'
import { applyHacks, detectHacks, HackError, type HackChoices } from '../../NOSE4Web Source/src/core/hacks'
import { expandTeamSpace, nextExpansion } from '../../NOSE4Web Source/src/core/expand'
import { expandPictureSpace } from '../../NOSE4Web Source/src/core/graphics'
import { goalieCount, teamSpace, type Team } from '../../NOSE4Web Source/src/core/team'
import { pictureKinds, withPictureFromImage, type ImageData } from '../../NOSE4Web Source/src/core/pictureset'
import { importPhotoSet } from '../../NOSE4Web Source/src/core/photoset'
import { photosSupported, teamPhotos, withPhotoAdded, withPhotoRemoved } from '../../NOSE4Web Source/src/core/photos'
import { letterBanner } from '../../NOSE4Web Source/src/core/lettering'
import { withBanner, bannerKindsSupported, withBannerColors, menuPalette } from '../../NOSE4Web Source/src/core/graphics'
import { overallRating } from '../../NOSE4Web Source/src/core/rating'
import { colorRgb, nearestColorWord, GENESIS_COLORS, SNES_COLORS, type ColorFormat } from '../../NOSE4Web Source/src/core/color'
import { currentPicture } from '../../NOSE4Web Source/src/core/pictureset'
import { penaltiesValue, DIFFICULTIES, type LeagueSettings } from './league'
import { leagueTeamName, type League, type LeagueFile, type LeagueTeam } from './league-data'
import type { CrestStyle } from './franchise/team-edits'

export type Decode = (file: LeagueFile) => Promise<ImageData>

export interface MatchupOptions {
  home: number            // league team numbers, from 0
  away: number
  players: number         // Game Setup's Players line: 0 CPU vs CPU, 1 home, 2 visitors, 4 head to head
  settings: LeagueSettings
  playoff?: boolean       // a playoff game: overtimes until somebody scores, never a tie
  playMode?: number       // Game Setup's Play Mode: 0 regular season (default), 4 shootout
  // An aggregate series' second game: no overtime; a shootout if, with the first game's score
  // (the home team's lead from it), the two games are level after regulation.
  aggregateLead?: number
}

export interface MatchupRom {
  rom: Uint8Array
  project: RomProject     // the ROM as built: team 0 is home, team 1 the visitors
  notes: string[]
}

export const HOME_SLOT = 0
export const AWAY_SLOT = 1
const FEATURED = 6        // the team setup screen shows at least this many players' photos

export async function buildMatchupRom(baseRom: Uint8Array, league: League, opt: MatchupOptions, decode: Decode): Promise<MatchupRom> {
  if (opt.home === opt.away) throw new Error('Pick two different teams.')
  const notes: string[] = []
  let p = openBaseRom(baseRom)
  if (p.game.platform !== 'genesis' || p.game.edition === 95) throw new Error('This needs an NHL 94 ROM for the Genesis.')

  // The league's hacks (its rating scale among them), put into this ROM.
  // A playoff game also gets NOSE4Web's "tied regular-season games: overtime" (10:00 overtimes
  // until a goal), so it plays as a regular-season game with no ties: no playoff menus needed.
  const aggregate = opt.aggregateLead !== undefined
  if (league.hacks || opt.playoff || aggregate) {
    const now = detectHacks(p.bytes).choices
    const ties = aggregate ? { seasonTies: 'shootoutNow' } : opt.playoff ? { seasonTies: 'overtime' } : {}
    // From the league only its rating scale: the base ROM's own hacks (fighting, a mod's fixes and
    // tweaks) stay as they are.
    const scale = league.hacks ? { wideRatings: league.hacks.wideRatings ?? now.wideRatings, ...(league.hacks.bonuses ? { bonuses: league.hacks.bonuses } : {}) } : {}
    const wanted = { ...now, ...scale, ...ties } as HackChoices
    if (JSON.stringify(wanted) !== JSON.stringify(now)) p = applyHacksWithRoom(p, wanted)
  }
  if (aggregate) p = { ...p, bytes: withAggregateLead(p.bytes, opt.aggregateLead!) }
  // Room: NOSE4Web's two "free bytes" steps for rosters, and room for pictures.
  while (nextExpansion(p)) p = expandTeamSpace(p)
  if (p.graphicsSupported) { try { p = expandPictureSpace(p) } catch { /* already has room */ } }

  const base = p   // the ROM's own teams, for their colours
  // The two teams into slots 0 and 1.
  const slot = (from: LeagueTeam, like: Team): Team => ({
    ...from,
    freeBytes: like.freeBytes,
    placeName: like.placeName,
    songs: Array.isArray(from.songs) && from.songs.length === 6 ? from.songs : like.songs,
    shownOverall: from.shownOverall ?? like.shownOverall,
    lines: from.lines.length === like.lines.length ? from.lines : like.lines,
  })
  const teams = [...p.teams]
  teams[HOME_SLOT] = slot(league.teams[opt.home], teams[HOME_SLOT])
  teams[AWAY_SLOT] = slot(league.teams[opt.away], teams[AWAY_SLOT])
  // Difficulty: only when one person plays the CPU (players 1 = home, 2 = visitors).
  const level = DIFFICULTIES.find((d) => d.key === opt.settings.difficulty)
  if (level && (opt.players === 1 || opt.players === 2) && (level.user !== 0 || level.cpu !== 0)) {
    const wide = !!detectHacks(p.bytes).choices.wideRatings
    const userSlot = opt.players === 1 ? HOME_SLOT : AWAY_SLOT
    teams[userSlot] = withDifficulty(teams[userSlot], level.user, wide)
    teams[1 - userSlot] = withDifficulty(teams[1 - userSlot], level.cpu, wide)
  }
  p = { ...p, teams }

  // If the two rosters need more room than there is, the ROM's other teams (never seen in a
  // game) give some back: their players' names are shortened.
  let space = teamSpace(p.teams, p.layout)
  if (space.used > space.available) {
    const shrunk = p.teams.map((t, i) => (i === HOME_SLOT || i === AWAY_SLOT ? t : { ...t, players: t.players.map((pl, n) => ({ ...pl, name: `P${n}` })) }))
    p = { ...p, teams: shrunk }
    space = teamSpace(p.teams, p.layout)
    if (space.used > space.available) throw new Error(`These two rosters need ${space.used - space.available} bytes more than the ROM has.`)
  }

  p = await dressTeams(p, base, league, [[HOME_SLOT, opt.home], [AWAY_SLOT, opt.away]], decode, notes)

  // Player photos: each team's list of featured players made new, then the league's photos put in.
  if (photosSupported(p)) {
    for (const [s, n] of [[HOME_SLOT, opt.home], [AWAY_SLOT, opt.away]] as const) {
      const team = p.teams[s]
      const files = league.photos.get(n) ?? []
      const clean = (t: string) => t.replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '').toLowerCase()
      const withPhoto = team.players.flatMap((pl, i) => (files.some((f) => clean(f.player) === clean(pl.name)) ? [i] : []))
      // At least six featured: those with photos, then the best of the rest.
      const goalies = goalieCount(team)
      const rest = team.players.map((_, i) => i).filter((i) => !withPhoto.includes(i))
        .sort((a, b) => rating(p, team, b) - rating(p, team, a))
      // (A mod may feature more, every player: then as many as it had.)
      const old = teamPhotos(p, s).length
      const featured = [...withPhoto, ...rest].slice(0, Math.max(FEATURED, withPhoto.length, old))
      // A list that already features everyone we'd feature is kept (a full mod ROM may have no room
      // to build a new one); otherwise it's made afresh.
      const have = new Set(teamPhotos(p, s).map((e) => e.slot))
      if (!featured.every((i) => have.has(i))) {
        for (const i of featured) p = withPhotoAdded(p, s, i, i < goalies)
        for (let k = 0; k < old; k++) p = withPhotoRemoved(p, s, 0)
      }
      const renamed = files.map((f) => ({ name: `photos/${String(s + 1).padStart(2, '0')}_slot/${f.player}.png`, file: f.file }))
      const images = []
      for (const f of renamed) {
        try { images.push({ name: f.name, ...(await decode(f.file)) }) } catch (e) { notes.push(`${f.file.name}: ${e instanceof Error ? e.message : String(e)}`) }
      }
      const result = importPhotoSet(p, images)
      p = result.project
      notes.push(...result.problems.map((m) => m.replace(/^photos\/\d+_slot\//, `${leagueTeamName(league.teams[n])} photo `)))
    }
  }

  // Game Setup: these two teams, who plays, and the league's settings.
  const set = (caption: string, value: number) => { const m = p.settings.menu.find((m) => m.caption === caption); if (m) m.value = value }
  set('Play Mode', opt.playMode ?? 0)
  set('Players', opt.players)
  set('Team 1', HOME_SLOT); set('Home', HOME_SLOT)       // (a mod's menu may call them Home and Away)
  set('Team 2', AWAY_SLOT); set('Away', AWAY_SLOT)
  set('Per. Length', opt.settings.periodLength)
  set('Goalies', opt.settings.goalies); set('Goalie Ctrl', opt.settings.goalies)
  set('Penalties', penaltiesValue(opt.settings))
  set('Line Changes', opt.settings.lineChanges)

  return { rom: buildRom(p), project: p, notes }
}

// NOSE4Web puts new code in a 3 MB fighting ROM only below $1F9A00. A mod ROM may have no room
// there, but free space higher up, still under 2 MB, below a block of the mod's own code at the
// top (the NHL 2026 mod: $1F9B8A to $1FF000). Then the hacks are applied to a 2 MB copy with that
// block set aside, so the free space is the end of the ROM, and the block and everything past
// 2 MB go back afterwards. (tools/make-base.ts makes the base ROM the same way.)
export function applyHacksWithRoom(p: RomProject, wanted: HackChoices): RomProject {
  try { return applyHacks(p, wanted) } catch (e) {
    const TWO_MB = 0x200000, RUN = 0x1000
    const b = p.bytes
    if (!(e instanceof HackError) || b.length <= TWO_MB) throw e
    let last = TWO_MB - 1
    while (last > 0 && b[last] === 0xff) last--
    // Back from the last used byte to the long free run below the top block.
    let start = last, free = 0
    while (start > 0 && free < RUN) { start--; free = b[start] === 0xff ? free + 1 : 0 }
    if (free < RUN) throw e
    start += RUN
    const work = b.slice(0, TWO_MB); work.fill(0xff, start)
    const built = buildRom(applyHacks(openRom(work), wanted))
    if (built.length !== TWO_MB || !built.subarray(start).every((x) => x === 0xff)) throw e
    const out = b.slice()
    out.set(built.subarray(0, start))
    out.set(b.subarray(0x1a0, 0x1a8), 0x1a0)    // the header's ROM end, as it was
    return openBaseRom(out)
  }
}

// The words a team's lettered banners read: the Team editor's, or its location.
export const bannerTextOf = (league: League, n: number) => (league.bannerText?.[n] || league.teams[n].names[0] || '').toUpperCase()

// Dresses teams of the league (n) in ROM team slots (s): banner colours, logos and banners (the
// league's pictures, or lettered banners and plain crests where it has none). The slots' teams
// must already have the league teams' colours. `base` is the ROM's own teams, for their colours.
export async function dressTeams(p: RomProject, base: RomProject, league: League, pairs: (readonly [number, number])[], decode: Decode, notes: string[]): Promise<RomProject> {
  // Each team's banner stripe colours (menu colours 1 and 2) from the league file, or the base ROM's
  // for that team number where the file has none (NOSE4Web saves only colours someone changed).
  // They go in before the pictures: a banner picture is matched, colour by colour, to the palette
  // it's imported into, so its stripes only land on colours 1 and 2 (and so take the team's
  // colours) if those already are the team's.
  const stripes = (n: number): number[] | null => {
    const edited = league.bannerColours?.[n]
    if (edited) return edited.slice(0, 2)
    const own = league.menuPalettes[n]
    if (own) return [own[1], own[2]]
    return n < base.teams.length ? [menuPalette(base, n)[1], menuPalette(base, n)[2]] : null
  }
  const withLeagueBannerColours = (q: RomProject): RomProject => {
    let menuPalettes = { ...q.graphics.menuPalettes }
    for (const [slotNo, n] of pairs) {
      const c = stripes(n)
      if (c) menuPalettes = { ...menuPalettes, [slotNo]: withBannerColors(menuPalette({ ...q, graphics: { ...q.graphics, menuPalettes } }, slotNo), c) }
    }
    return { ...q, graphics: { ...q.graphics, menuPalettes } }
  }
  p = withLeagueBannerColours(p)

  // Pictures: the league's, or lettered banners where it has none.
  for (const [s, n] of pairs) {
    const name = leagueTeamName(league.teams[n])
    const kinds = pictureKinds(p)
    const files = league.pictures.get(n) ?? []
    const have = new Set<string>()
    for (const { kind, file } of files) {
      if (!kinds.includes(kind)) continue
      try {
        const image = await decode(file)
        if (kind === 'menuBanner' || kind === 'visitorBanner') {
          // The banner's own stripe colours (just inside its frame, left of the lettering) go in as
          // colours 1 and 2 for the import, so its stripes become those two colours, which then take
          // the team's banner colours, even if the picture was saved before they were changed.
          const px = (x: number, y: number) => { const o = (y * image.width + x) * 4; return `#${[0, 1, 2].map((k) => image.rgba[o + k].toString(16).padStart(2, '0')).join('')}` }
          const own = [nearestColorWord(px(3, 4)), nearestColorWord(px(3, image.height - 5))]
          p = { ...p, graphics: { ...p.graphics, menuPalettes: { ...p.graphics.menuPalettes, [s]: withBannerColors(menuPalette(p, s), own) } } }
        }
        p = { ...p, graphics: withPictureFromImage(p, s, kind, image).graphics }
        have.add(kind)
      } catch (e) {
        notes.push(`${file.name}: ${e instanceof Error ? e.message : String(e)}`)
      }
    }
    const missing = kinds.filter((k) => !have.has(k))
    if (missing.length) {
      // Banners can be lettered with the team's name in the game's style; logos can't be made up.
      for (const kind of missing) {
        const bannerKind = ({ menuBanner: 'menu', visitorBanner: 'visitor', gameBanner: 'game', pauseBanner: 'pause' } as const)[kind as 'menuBanner']
        if (bannerKind && bannerKindsSupported(p).includes(bannerKind)) {
          try {
            p = { ...p, graphics: withBanner(p, bannerKind, s, letterBanner(p, bannerKind, s, bannerTextOf(league, n))) }
            continue
          } catch { /* fall through to the note */ }
        }
      }
      // Logos can't be made up, so a plain crest in the team's colours stands in.
      const logos = missing.filter((k) => k === 'rinkLogo' || k === 'menuLogo')
      for (const kind of logos) {
        const { picture } = currentPicture(p, s, kind)
        const style = league.crests?.[n] ?? defaultCrest(p.teams[s].palette, league.teams[n].names[0] ?? '')
        try { p = { ...p, graphics: withPictureFromImage(p, s, kind, placeholderLogo(picture.width, picture.height, p.teams[s].palette, style, kind === 'menuLogo')).graphics } } catch { /* keep the ROM's */ }
      }
      if (logos.length && !league.crests?.[n]) notes.push(`${name} has no ${logos.map((k) => (k === 'rinkLogo' ? 'rink logo' : 'menu logo')).join(' or ')} in the pictures, so a plain crest in its colours stands in.`)
    }
  }

  // ...and again after the pictures: a banner's import put its own colours there for a moment, and
  // a menu logo's import sets the team's menu colours afresh.
  p = withLeagueBannerColours(p)
  return p
}

// The base ROM made ready for previews of one team's pictures (the Team editor).
export function previewBase(baseRom: Uint8Array): RomProject {
  let p = openBaseRom(baseRom)
  if (p.graphicsSupported) { try { p = expandPictureSpace(p) } catch { /* already has room */ } }
  return p
}

// League team n in slot 0 of the preview base, with its colours, names, logos and banners.
export async function teamPreview(base: RomProject, league: League, n: number, decode: Decode, notes: string[] = []): Promise<RomProject> {
  const t = league.teams[n]
  const teams = base.teams.map((x, i) => (i === 0 ? { ...x, palette: t.palette.slice(), names: t.names.slice() } : x))
  return dressTeams({ ...base, teams }, base, league, [[0, n]], decode, notes)
}

function rating(p: RomProject, team: Team, i: number): number {
  try {
    return overallRating(team.players[i].attributes, i < goalieCount(team), p.game)
  } catch { return 0 }
}

// The default logo (a crest), drawn when a team has no logo of its own or picks it in the Team
// editor: a ring, its inside, the first letter of the team's location, and a stripe across the
// circle under the letter. Colours are home uniform slots: ring 4 (pants), inside 11 (jersey),
// letter 10 (shoulders) or the ring's where 10 is the same as the inside, stripe the letter's.
// The SNES strip's slots (games.ts): inside the jersey (12); ring, letter and stripe the first of
// the trim colours that stand out from it (and the letter from the ring, the stripe from the
// letter), so a team whose pants match its jersey still gets a ring that shows.
export function defaultSnesCrest(palette: number[], location: string): CrestStyle {
  const rgb = (i: number) => colorRgb(palette[i] ?? 0, SNES_COLORS)
  const dist = (a: number, b: number) => { const x = rgb(a), y = rgb(b); return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]) }
  const fill = 12
  const trim = [4, 6, 13, 8, 9, 10, 5, 3]  // not skin, shadow, stick or skates
  // The first in order that passes the strictest test, then the looser ones; else the most unlike the inside.
  const first = (order: number[], ...tests: ((i: number) => boolean)[]) => {
    for (const ok of tests) { const i = [...order, ...trim].find(ok); if (i !== undefined) return i }
    return trim.reduce((a, b) => (dist(b, fill) > dist(a, fill) ? b : a))
  }
  const shows = (i: number) => dist(i, fill) > 80
  const ring = first([4, 6, 13, 8, 9, 10, 5], shows)
  const letter = first([13, 8, 9, 10, 6, 4], (i) => shows(i) && dist(i, ring) > 40, shows)
  const stripe = first([6, 9, 10, 8, 4, 13], (i) => shows(i) && dist(i, letter) > 40, shows)
  return { ring, fill, letter, stripe, text: (location.trim().charAt(0) || '?').toUpperCase() }
}

export function defaultCrest(palette: number[], location: string): CrestStyle {
  const letter = palette[10] === palette[11] ? 4 : 10
  return { ring: 4, fill: 11, letter, stripe: letter, text: (location.trim().charAt(0) || '?').toUpperCase() }
}

// The crest at a logo's size. On the menus it sits on white; on the ice, on nothing.
// format: the console's colours (the SNES palette words are its own).
export function placeholderLogo(width: number, height: number, palette: number[], style: CrestStyle, onWhite: boolean, format: ColorFormat = GENESIS_COLORS): ImageData {
  const rgb = (i: number) => colorRgb(palette[i] ?? 0, format)
  const ring = rgb(style.ring), fill = rgb(style.fill), ink = rgb(style.letter)
  const band = style.stripe === null ? null : rgb(style.stripe)
  const rgba = new Uint8Array(width * height * 4)
  const cx = (width - 1) / 2, cy = (height - 1) / 2, rx = width / 2 - 1, ry = height / 2 - 1
  // The letter as big as fits inside the ring in whole pixels, with the stripe (as thick as one of
  // the letter's pixels, half that below it) under it; the two centred together.
  // One letter or two, side by side a pixel apart.
  const chars = [...style.text.toUpperCase()].slice(0, 2)
  const glyphs = (chars.length ? chars : ['?']).map((c) => LETTERS[c] ?? LETTERS['?'])
  const glyph = glyphs[0].map((_, row) => glyphs.map((g) => g[row]).join('.'))
  const gw = glyph[0].length, gh = glyph.length
  const tall = (s: number) => gh * s + (band ? Math.ceil(s / 2) + s : 0)
  let scale = Math.max(1, Math.floor(Math.min((width * (glyphs.length > 1 ? 0.62 : 0.5)) / gw, (height * 0.5) / gh)))
  // Small enough to stand clear of the ring: the letters' and the stripe's corners inside it.
  const clear = (s: number) => {
    const hw = (gw * s) / 2, top = -tall(s) / 2
    return [[-hw, top], [hw, top], [-hw, top + tall(s)], [hw, top + tall(s)]].every(([x, y]) => Math.hypot(x / rx, y / ry) <= 0.8)
  }
  while (scale > 1 && (tall(scale) > height * 0.62 || !clear(scale))) scale--
  const lx = Math.round(cx - (gw * scale) / 2 + 0.5), ly = Math.round(cy - tall(scale) / 2 + 0.5)
  const sy = ly + gh * scale + Math.ceil(scale / 2)
  const inLetter = (x: number, y: number) => {
    const gx = Math.floor((x - lx) / scale), gy = Math.floor((y - ly) / scale)
    return gx >= 0 && gy >= 0 && gx < gw && gy < gh && glyph[gy][gx] === '#'
  }
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const d = Math.hypot((x - cx) / rx, (y - cy) / ry)
    const o = (y * width + x) * 4
    const c = d > 1 ? (onWhite ? [255, 255, 255] : null) : d > 0.8 ? ring
      : inLetter(x, y) ? ink : band && y >= sy && y < sy + scale ? band : fill
    if (!c) continue
    rgba[o] = c[0]; rgba[o + 1] = c[1]; rgba[o + 2] = c[2]; rgba[o + 3] = 255
  }
  return { rgba, width, height }
}

// Block capitals, 5 wide and 7 high, for the stand-in logos.
const LETTERS: Record<string, string[]> = {
  A: ['.###.', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  B: ['####.', '#...#', '#...#', '####.', '#...#', '#...#', '####.'],
  C: ['.####', '#....', '#....', '#....', '#....', '#....', '.####'],
  D: ['####.', '#...#', '#...#', '#...#', '#...#', '#...#', '####.'],
  E: ['#####', '#....', '#....', '####.', '#....', '#....', '#####'],
  F: ['#####', '#....', '#....', '####.', '#....', '#....', '#....'],
  G: ['.####', '#....', '#....', '#.###', '#...#', '#...#', '.###.'],
  H: ['#...#', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  I: ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '#####'],
  J: ['..###', '...#.', '...#.', '...#.', '...#.', '#..#.', '.##..'],
  K: ['#...#', '#..#.', '#.#..', '##...', '#.#..', '#..#.', '#...#'],
  L: ['#....', '#....', '#....', '#....', '#....', '#....', '#####'],
  M: ['#...#', '##.##', '#.#.#', '#.#.#', '#...#', '#...#', '#...#'],
  N: ['#...#', '##..#', '#.#.#', '#..##', '#...#', '#...#', '#...#'],
  O: ['.###.', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  P: ['####.', '#...#', '#...#', '####.', '#....', '#....', '#....'],
  Q: ['.###.', '#...#', '#...#', '#...#', '#.#.#', '#..#.', '.##.#'],
  R: ['####.', '#...#', '#...#', '####.', '#.#..', '#..#.', '#...#'],
  S: ['.####', '#....', '#....', '.###.', '....#', '....#', '####.'],
  T: ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '..#..'],
  U: ['#...#', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  V: ['#...#', '#...#', '#...#', '#...#', '#...#', '.#.#.', '..#..'],
  W: ['#...#', '#...#', '#...#', '#.#.#', '#.#.#', '##.##', '#...#'],
  X: ['#...#', '#...#', '.#.#.', '..#..', '.#.#.', '#...#', '#...#'],
  Y: ['#...#', '#...#', '.#.#.', '..#..', '..#..', '..#..', '..#..'],
  Z: ['#####', '....#', '...#.', '..#..', '.#...', '#....', '#####'],
  '?': ['.###.', '#...#', '....#', '...#.', '..#..', '.....', '..#..'],
}

// Speed, agility, offensive and defensive awareness, shot power, checking, stick handling,
// shot accuracy, pass accuracy: the game's skater attribute order (NOSE4Web's labels).
export const DIFFICULTY_ATTRIBUTES = [2, 1, 3, 4, 5, 6, 8, 9, 12]

// A team with its skaters' ratings moved by `change` (or set to the top of the scale),
// kept on the scale (0-6, or 0-15 with wide ratings). Goalies are left alone.
export function withDifficulty(team: Team, change: number | 'max', wide: boolean): Team {
  if (change === 0) return team
  const top = wide ? 15 : 6
  const goalies = goalieCount(team)
  return {
    ...team,
    players: team.players.map((pl, i) => {
      if (i < goalies) return pl
      const attributes = [...pl.attributes]
      for (const a of DIFFICULTY_ATTRIBUTES) {
        attributes[a] = change === 'max' ? top : Math.max(0, Math.min(top, (attributes[a] ?? 0) + change))
      }
      return { ...pl, attributes }
    }),
  }
}

// NOSE4Web's "tied regular-season games: shootout after period 3" decides on a tied score; for an
// aggregate series' second game it has to decide on the two games together. Its two tests of the
// score get the first game's lead added (addi.w #lead,d0 after move.w (HmGoals).w,d0):
//   the tie test PeriodOver calls (tst.w OptPlayMode / bne.s dropped to make room: a season game
//     is always play mode 0);
//   the shootout's start code (btst #0,(gmode2).w / bne.w dropped: it runs once, at the end of
//     period 3, never in a shootout already; the bne.w after the compare moves 4 bytes on).
// Level after regulation: a shootout, its winner's score one more. Not level: game over, no overtime.
export function withAggregateLead(rom: Uint8Array, lead: number): Uint8Array {
  const hex = (h: string) => Uint8Array.from(h.replace(/\s+/g, '').match(/../g)!.map((b) => parseInt(b, 16)))
  const find = (pat: Uint8Array, from = 0) => {
    outer: for (let i = from; i + pat.length <= rom.length; i += 2) {
      for (let j = 0; j < pat.length; j++) if (rom[i + j] !== pat[j]) continue outer
      return i
    }
    return -1
  }
  const L = ((lead % 0x10000) + 0x10000) % 0x10000
  const word = [L >> 8, L & 0xff]
  const out = rom.slice()
  // The tie test: 4A78 D048 660E 0C78 0003 C466 6606 4EB9 aaaa aaaa 3038 C6DA 9078 CA3E 4E75 (30 bytes).
  const test = find(hex('4A78 D048 660E 0C78 0003 C466 6606 4EB9'))
  if (test < 0 || find(hex('3038 C6DA 9078 CA3E 4E75'), test + 16) !== test + 20) throw new Error("This ROM's shootout code isn't where it should be.")
  const jsr = out.slice(test + 16, test + 20)
  out.set([...hex('0C78 0003 C466 6606 4EB9'), ...jsr, ...hex('3038 C6DA 0640'), ...word, ...hex('9078 CA3E 4E75 4E71')], test)
  // The start code: 3038 C6DA B078 CA3E 6600 008C 0838 0000 C2FA 6600 0082 (22 bytes) becomes
  // 3038 C6DA 0640 llll B078 CA3E 6600 0088 4E71 4E71 4E71.
  const start = find(hex('3038 C6DA B078 CA3E 6600 008C 0838 0000 C2FA 6600 0082 08F8 0000 C2FA 50F8 F082'))
  if (start < 0) throw new Error("This ROM's shootout start code isn't where it should be.")
  out.set([...hex('3038 C6DA 0640'), ...word, ...hex('B078 CA3E 6600 0088 4E71 4E71 4E71')], start)
  return out
}

// Opens the base ROM. A mod NOSE4Web doesn't know by name but that is built on the 30-team NHL 94
// (32 teams, as "NHL 2026 - 94 Edition" marks itself GM T-50656 -32) is opened as the 30-team game:
// the first 30 teams are read the same way, and a game only ever uses the first two.
export function openBaseRom(rom: Uint8Array): RomProject {
  try { return openRom(rom) } catch (e) {
    const code = String.fromCharCode(...rom.slice(0x180, 0x180 + 14))
    if (!/^GM T-50656 -3\d$/.test(code)) throw e
    const copy = rom.slice()
    for (const [i, ch] of [...'GM T-50656 -30'].entries()) copy[0x180 + i] = ch.charCodeAt(0)
    return openRom(copy)
  }
}
