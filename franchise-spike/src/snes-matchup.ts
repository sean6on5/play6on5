// Builds the ROM for one SNES game: the base ROM (McMarkis's SA-1 build with the franchise's hacks)
// with the two league teams written into their look places (team.league.look, the ROM place whose
// logos, centre ice and banners they have), Game Setup preset to them and to League Settings, and
// any hacks this game needs (overtime until a goal in the playoffs). Uses the new NOSE4Web
// (github.com/nhl94dotcom/NOSE4Web).
import { openRom, buildRom, type RomProject } from '../../NOSE4Web Source/src/core/rom'
import { goalieCount, type Team } from '../../NOSE4Web Source/src/core/team'
import { applySnesHacks, detectSnesHacks } from '../../NOSE4Web Source/src/core/sneshacks'
import { DIFFICULTIES, FIGHTING_VALUE, type LeagueSettings } from './league'
import { withDifficulty } from './matchup-rom'
import { withRomBot } from './snes-rom-bot'
import { withSnesBlockColours } from '../../NOSE4Web Source/src/core/snesblockcolours'
import { NEUTRAL_ICE, NEUTRAL_ICE_IMAGES, NEUTRAL_ICE_RGB, type NeutralLogo } from './neutral-ice-logos'
import { NO_SNES_PICTURE_EDITS, snesCentreIce, snesCentreIceFromImage, withSnesCentreIceColours } from '../../NOSE4Web Source/src/core/snespictures'
import { colorRgb, SNES_COLORS } from '../../NOSE4Web Source/src/core/color'
import { snesScoreLogosSupported, withSnesScoreLogo, withoutSnesScoreLogo } from '../../NOSE4Web Source/src/core/snesscorelogos'
import type { Picture } from '../../NOSE4Web Source/src/core/graphics'
import { snesPhotoIndex, snesPhotoPalette, withPlayerPhotos, withSkillPhotos } from './snes-photos'

// The Team editor's SNES changes, by league team (League.bannerColours and League.snesPictures).
export interface SnesTeamLooks {
  bannerColours?: Record<number, number[]>
  snesPictures?: { logos: Record<number, { picture: Picture; palette: number[] }>; centreIce: Record<number, Picture> }
  snesHacks?: SeasonHacks   // the season's changes to the base ROM's hacks
  snesScoreLogos?: Record<number, { picture: Picture; palette: number[] } | 'letters'>   // score box logos, or the letters
  snesCentreIceColours?: Record<number, number[]>   // a team's own centre ice colours (a team look's)
  snesAlternates?: Record<number, AlternateJersey[]>   // each team's alternate jerseys
  snesHomeHalf?: Record<number, 0 | 1>                // a team's home uniform's half, where set
}
import { withSeasonHacks, type SeasonHacks } from './snes-hacks'
import type { TeamLeagueEntry } from './franchise/structure'
import type { AlternateJersey } from './franchise/team-edits'

export type SnesLeagueTeam = Team & { league?: TeamLeagueEntry }

export interface SnesMatchupOptions {
  home: number              // league team numbers
  away: number
  players: number           // 0 CPU v CPU, 1 a person at home, 2 a person away (difficulty)
  settings: LeagueSettings
  playoff?: boolean         // overtime until a goal
  shootout?: boolean        // the game's Shootout play mode: penalty shots until one team leads
  threeOnThree?: boolean    // overtime 3 on 3 (League > Tied games; regular-season games)
  fourOnFour?: boolean      // overtime 4 on 4 (the same; 3 on 3 wins)
  neutral?: boolean         // a neutral site: no team's logo at centre ice, the neutral logo instead
  neutralLogo?: NeutralLogo // which (missing: the generic 6on5 logo); see neutral-ice-logos.ts
  lightAtHome?: boolean     // the home team in its light uniform, the visitors in their dark (seasons 1970-71 to 2002-03)
  // The jerseys picked before the game (Sean 2026-11-27): [home team's, visitors'], each 0 its home
  // uniform, 1 its away uniform, 2+ an alternate (2 the first). Missing: home and away as usual.
  jerseys?: [number, number]
}

// Seasons when home teams wear their light uniform and visitors their dark: the NHL from 1970-71 to
// 2002-03, and college (NCAA) hockey always (Sean 2026-11-24). Otherwise home teams wear dark, as
// the ROM has it.
// A name as the game's font can write it: accents dropped (Slafkovský → Slafkovsky), a few letters
// spelled out (ø o, æ ae, ß ss, ł l…), anything else outside plain ASCII left out.
const SPELLED: Record<string, string> = { ø: 'o', Ø: 'O', æ: 'ae', Æ: 'AE', œ: 'oe', Œ: 'OE', ß: 'ss', ł: 'l', Ł: 'L', đ: 'd', Đ: 'D', ð: 'd', Ð: 'D', þ: 'th', Þ: 'Th', ı: 'i', '’': "'", '‘': "'", '–': '-', '—': '-' }
export const plainText = (s: string) => (s ?? '').replace(/[^\x00-\x7f]/g, (c) => SPELLED[c] ?? c).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\x20-\x7e]/g, '')

export const lightAtHome = (season: string | undefined, college = false) => { if (college) return true; const y = Number(season?.slice(0, 4)); return y >= 1970 && y <= 2002 }

// How light a uniform's jersey (its slot 12) is: the sum of its SNES levels.
const jerseyLight = (palette: number[], half: 0 | 1) => { const w = palette[half * 16 + 12] ?? 0; return (w & 31) + ((w >> 5) & 31) + ((w >> 10) & 31) }
// Which of a team's two uniforms (0: its first 16 colours, 1: its last 16) it wears at home.
export const homeHalf = (palette: number[], light: boolean, pinned?: 0 | 1): 0 | 1 => pinned ?? (light && palette.length >= 32 && jerseyLight(palette, 0) < jerseyLight(palette, 1) ? 1 : 0)

export interface SnesMatchup {
  rom: Uint8Array
  project: RomProject
  slots: [number, number]   // the ROM places the home and visiting teams are in
  goalies: [number, number] // who starts in goal for each, from 0 (for bootSnesMatchup)
  notes: string[]
}

// A team's starting goalie, from 0: Scoring 1's, as in simmed games.
const startsInGoal = (t: Team) => { const g = t.lines[1]?.[0] || t.lines[0]?.[0] || 1; return g <= goalieCount(t) ? g - 1 : 0 }

// SNES Game Setup's values for League Settings (the Genesis's run in other orders).
const LINE_CHANGES = [1, 0, 2]      // ours: On, Off, Auto -> SNES: Off 0, On 1, Automatic 2
const GOALIES = [1, 0]              // ours: Manual, Auto  -> SNES: Automatic 0, Manual 1
const penalties = (s: LeagueSettings) => (!s.penalties ? 0 : s.offsides ? 1 : 2)

export function buildSnesMatchupRom(base: Uint8Array, teams: SnesLeagueTeam[], opt: SnesMatchupOptions, looks: SnesTeamLooks = {}): SnesMatchup {
  const notes: string[] = []
  let p = openRom(base)
  const photos = snesPhotoIndex(p)   // the base ROM's player photos, by name
  // The boot expects Game Setup straight after power-on: both intros skipped, whatever ROM was loaded.
  try {
    const intros = detectSnesHacks(p.bytes).choices
    if (intros.skipEaIntro !== true || intros.skipPucksIntro !== true) p = applySnesHacks(p, { skipEaIntro: true, skipPucksIntro: true })
  } catch { /* a ROM NOSE4Web can't patch: its intros play, and Start gets through them */ }
  const count = p.teams.length
  const lookOf = (n: number, fallback: number) => {
    const l = teams[n].league?.look
    return l !== undefined && l >= 0 && l < count ? l : fallback
  }
  let hs = lookOf(opt.home, 0)
  let as = lookOf(opt.away, 1)
  // Two teams that borrow the same look: one takes another place (an All-Star one where there is
  // one, so it still looks unlike the other's real place). An added team (Settings › Teams) is the
  // one that moves, so the team whose place it is keeps its own look; else the visitors.
  if (as === hs) {
    const allStar = p.teams.map((_, i) => i).filter((i) => i !== hs && /all.?star/i.test(p.teams[i].names.join(' ')))
    const other = allStar[0] ?? (hs === 0 ? 1 : 0)
    if (teams[opt.home].league?.borrowed && !teams[opt.away].league?.borrowed) hs = other; else as = other
  }

  // The season's hacks (Settings › Hacks), then the ones this game needs: overtime until a goal in
  // the playoffs only.
  try { p = withSeasonHacks(p, looks.snesHacks) } catch (e) { notes.push(`Hacks: ${(e as Error).message}`) }
  {
    const now = detectSnesHacks(p.bytes)
    if (!now.unknown.includes('seasonOvertime') && !!now.choices.seasonOvertime !== !!opt.playoff) {
      p = applySnesHacks(p, opt.playoff ? { seasonOvertime: true, seasonShootout: false } : { seasonOvertime: false })
    }
    // 3 on 3 or 4 on 4 overtime as League › Tied games has it (NOSE4Web's 3 on 3 hack: 1 the regular
    // season's 3 on 3, 3 its 4 on 4).
    const three = opt.threeOnThree ? 1 : opt.fourOnFour ? 3 : 0
    const was = detectSnesHacks(p.bytes)
    if (!was.unknown.includes('threeOnThree') && (was.amounts?.threeOnThree ?? 0) !== three) {
      try { p = applySnesHacks(p, {}, false, { threeOnThree: three }) } catch (e) { notes.push(`Overtime skaters: ${(e as Error).message}`) }
    }
  }

  // The two teams, their ratings moved by the handicap where a person plays the CPU.
  const d = DIFFICULTIES.find((x) => x.key === opt.settings.difficulty) ?? DIFFICULTIES[1]
  const user = opt.players === 1 ? opt.home : opt.players === 2 ? opt.away : -1
  const dress = (n: number, slot: number): Team => {
    const { league: _l, ...team } = teams[n]
    let t: Team = { ...(team as Team), freeBytes: p.teams[slot].freeBytes }
    // Plain letters only in the ROM (Sean 2026-11-24: accented names crashed the game).
    t = { ...t, names: t.names.map(plainText) as Team['names'], players: t.players.map((pl) => ({ ...pl, name: plainText(pl.name) })) }
    // The game dresses the home team in its first 16 colours and the visitors in its last 16 (the
    // ROM's home uniforms are the dark ones). Light at home: a team whose first uniform is the
    // darker has its two swapped, so at home it wears the light one and away the dark one.
    if (t.palette && homeHalf(t.palette, !!opt.lightAtHome, looks.snesHomeHalf?.[n]) === 1) {
      t = { ...t, palette: [...t.palette.slice(16, 32), ...t.palette.slice(0, 16), ...t.palette.slice(32)] }
    }
    // A jersey picked for the game: its 16 colours in the half this team wears (home the first,
    // visitors the last). t.palette is now home uniform first, away second.
    const pick = opt.jerseys?.[n === opt.home ? 0 : 1]
    if (pick !== undefined && t.palette?.length >= 32 && pick !== (n === opt.home ? 0 : 1)) {
      const colours = pick === 0 ? t.palette.slice(0, 16) : pick === 1 ? t.palette.slice(16, 32) : looks.snesAlternates?.[n]?.[pick - 2]?.palette
      if (colours?.length === 16) {
        const next = t.palette.slice(); next.splice(n === opt.home ? 0 : 16, 16, ...colours); t = { ...t, palette: next }
      }
    }
    if (user >= 0) {
      const change = n === user ? d.user : d.cpu
      if (change !== 0) t = withDifficulty(t, change, false)
    }
    return t
  }
  const placed = p.teams.slice()
  placed[hs] = dress(opt.home, hs)
  placed[as] = dress(opt.away, as)
  p = { ...p, teams: placed }

  // Every player's photo is the picture for his hand and best skill (Sean 2026-12-10), in the uniform
  // his team wears in this game: the home team's first 16 colours, the visitors' last 16.
  if (photos) {
    const written = new Map<string, Uint8Array>()
    const madeIn = new Map([[hs, snesPhotoPalette(p, lookOf(opt.home, hs))], [as, snesPhotoPalette(p, lookOf(opt.away, as))]])
    for (const [n, slot, half] of [[opt.home, hs, 0], [opt.away, as, 1]] as const) {
      const uniform = placed[slot].palette?.slice(half * 16, half * 16 + 16)
      try {
        p = uniform?.length === 16
          ? withSkillPhotos(p, slot, placed[slot].players, goalieCount(placed[slot]), uniform, madeIn.get(slot)!, written)
          : withPlayerPhotos(p, photos, slot, lookOf(n, slot), placed[slot].players, goalieCount(placed[slot])).project
      } catch (e) { notes.push(`Photos: ${(e as Error).message}`) }
    }
  }

  // The Team editor's logos, centre ice logos and banner colours, in the teams' places.
  const pics = { logos: { ...(p.snesPictures ?? NO_SNES_PICTURE_EDITS).logos }, centreIce: { ...(p.snesPictures ?? NO_SNES_PICTURE_EDITS).centreIce } }
  for (const [n, slot] of [[opt.home, hs], [opt.away, as]] as const) {
    // An alternate jersey's own logos, for this game.
    const pick = opt.jerseys?.[n === opt.home ? 0 : 1], alt = pick !== undefined && pick >= 2 ? looks.snesAlternates?.[n]?.[pick - 2] : undefined
    const logo = alt?.logo ?? looks.snesPictures?.logos[n], ice = alt?.centreIce ?? looks.snesPictures?.centreIce[n]
    if (logo) pics.logos[slot] = logo
    if (ice) pics.centreIce[slot] = ice
    const block = alt?.bannerColours ?? looks.bannerColours?.[n]
    if (block && block.length === 16) {
      try { p = withSnesBlockColours(p, slot, block) } catch (e) { notes.push(`Banner colours: ${(e as Error).message}`) }
    }
  }
  // A team look's centre ice colours, where its place has colours of its own.
  for (const [n, slot] of [[opt.home, hs], [opt.away, as]] as const) {
    const pick = opt.jerseys?.[n === opt.home ? 0 : 1], alt = pick !== undefined && pick >= 2 ? looks.snesAlternates?.[n]?.[pick - 2] : undefined
    const colours = alt?.centreIce ? (alt.centreIceJersey ? [0, ...alt.palette.slice(1, 16)] : alt.centreIceColours) : looks.snesCentreIceColours?.[n]
    if (colours?.length !== 16) continue
    try { const bytes = p.bytes.slice(); if (withSnesCentreIceColours(bytes, p.teams.length, slot, colours)) p = { ...p, bytes } } catch (e) { notes.push(`Centre ice colours: ${(e as Error).message}`) }
  }
  // A neutral site (college tournaments, games at an NHL arena): no team's logo at centre ice, but
  // Sean's neutral logo for it (the NCAA's for the national tournament, the IIHF's, the Olympic
  // rings, or Sean's 6on5 logo, 2026-12-09, in place of the plain dot), in one blue (Sean 2026-11-25).
  if (opt.neutral) {
    const draw = (name: NeutralLogo) => {
      const like = snesCentreIce(p.bytes, p.teams.length, { ...NO_SNES_PICTURE_EDITS, ...pics }, hs)
      const images = NEUTRAL_ICE_IMAGES[name]
      if (images) {
        // One that fits inside the map's own shape (a 40 by 40 on a 64 by 32 map came out as garbage,
        // Sean 2026-12-02), drawn centred on a picture the map's size.
        const W = like.picture.width, H = like.picture.height
        const image = images.find((m) => m.width <= W && m.height <= H)
        if (!image) throw new Error(`no room for the ${name} logo (the map is ${W} by ${H})`)
        const ox = Math.floor((W - image.width) / 2), oy = Math.floor((H - image.height) / 2)
        // The home uniform's skate blades, skates and stick, as the centre ice colours of those places.
        const uni = p.teams[hs].palette.slice(0, 16)
        const row = like.rows[0], used = new Set(Object.values(image.colours))
        const pixels = new Uint8Array(W * H)
        if (like.ownColours) {
          const colours = Array.from({ length: 16 }, (_, i) => (used.has(i) ? uni[i] : like.palette[row * 16 + i]))
          const bytes = p.bytes.slice()
          withSnesCentreIceColours(bytes, p.teams.length, hs, colours)
          p = { ...p, bytes }
          image.rows.forEach((r, y) => [...r].forEach((ch, x) => { const c = image.colours[ch]; if (c !== undefined) pixels[(y + oy) * W + x + ox] = row * 16 + c }))
          pics.centreIce[hs] = { width: W, height: H, pixels }
        } else {
          // The rink's colours only: the nearest to those.
          const rgba = new Uint8ClampedArray(W * H * 4)
          image.rows.forEach((r, y) => [...r].forEach((ch, x) => { const c = image.colours[ch]; if (c !== undefined) rgba.set([...colorRgb(uni[c], SNES_COLORS), 255], ((y + oy) * W + x + ox) * 4) }))
          pics.centreIce[hs] = snesCentreIceFromImage(rgba, W, H, { ...like, rows: undefined })
        }
        return
      }
      // The largest that fits inside the map's own shape (the generic one has smaller copies).
      let logo = NEUTRAL_ICE[name as Exclude<NeutralLogo, "beanpot">]
      while (logo.smaller && (logo.width > like.picture.width || logo.height > like.picture.height)) logo = logo.smaller
      const W = logo.width, H = logo.height
      const on = (x: number, y: number) => (parseInt(logo.rows[y][x >> 2], 16) >> (3 - (x & 3))) & 1
      if (like.ownColours) {
        // The team's own centre ice colours: colour 1 becomes the logo's blue.
        const row = like.rows[0], bytes = p.bytes.slice()
        const colours = Array.from({ length: 16 }, (_, i) => like.palette[row * 16 + i])
        const [r, g, b] = NEUTRAL_ICE_RGB
        colours[1] = (r >> 3) | ((g >> 3) << 5) | ((b >> 3) << 10)
        const pixels = new Uint8Array(W * H)
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (on(x, y)) pixels[y * W + x] = row * 16 + 1
        if ((W / 8) * (H / 8) > (like.picture.width / 8) * (like.picture.height / 8)) throw new Error(`no room for the ${name} logo`)
        withSnesCentreIceColours(bytes, p.teams.length, hs, colours)
        p = { ...p, bytes }
        pics.centreIce[hs] = { width: W, height: H, pixels }
      } else {
        // The rink's colours only: the nearest to the blue.
        const rgba = new Uint8ClampedArray(W * H * 4)
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (on(x, y)) rgba.set([...NEUTRAL_ICE_RGB, 255], (y * W + x) * 4)
        pics.centreIce[hs] = snesCentreIceFromImage(rgba, W, H, { ...like, rows: undefined })
      }
    }
    const name = opt.neutralLogo ?? 'generic'
    try { draw(name) } catch (e) {
      notes.push(`Neutral site: ${(e as Error).message}`)
      if (name !== 'generic') try { draw('generic') } catch { /* the home team's logo stays */ }
    }
  }
  p = { ...p, snesPictures: pics }
  // The Team editor's score box logos (or the team's letters instead), in the teams' places.
  // (The league's switch for them, off: 'letters' for every team not turned on; withTeamEdits.)
  if (looks.snesScoreLogos && snesScoreLogosSupported(p)) {
    for (const [n, slot] of [[opt.home, hs], [opt.away, as]] as const) {
      const score = looks.snesScoreLogos[n]
      if (!score) continue
      try { p = score === 'letters' ? withoutSnesScoreLogo(p, slot) : withSnesScoreLogo(p, slot, score.picture, score.palette) } catch (e) { notes.push(`Score logo: ${(e as Error).message}`) }
    }
  }

  // Game Setup.
  const settings = { ...p.settings, menu: p.settings.menu.map((m) => ({ ...m })) }
  const set = (caption: string, value: number) => { const m = settings.menu.find((x) => x.caption === caption); if (m) m.value = value }
  set('Play Mode', opt.shootout ? 4 : 0)
  set('Home', hs)
  set('Visitor', as)
  set('Period', opt.settings.periodLength)
  set('Penalties', penalties(opt.settings))
  set('Line Changes', LINE_CHANGES[opt.settings.lineChanges])
  set('Goalie', GOALIES[opt.settings.goalies])
  set('Fighting', FIGHTING_VALUE[opt.settings.fighting ?? 'on'])   // League Settings (Sean 2026-11-24)
  p = { ...p, settings }

  // Difficulty: the bot plays the CPU's team, where a person plays the CPU.
  let rom = buildRom(p)
  if (user >= 0) try { rom = withRomBot(rom, opt.settings.cpuLevel ?? 'original') } catch (e) { notes.push(`Difficulty: ${(e as Error).message}`) }

  return { rom, project: p, slots: [hs, as], goalies: [startsInGoal(teams[opt.home]), startsInGoal(teams[opt.away])], notes }
}
