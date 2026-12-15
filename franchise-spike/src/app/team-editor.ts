// The Team editor: what NOSE4Web's team page has that doesn't change how a team plays. Its names
// (Team), home and away colours (Colours, previewed on NOSE4Web's strip skater), organ songs
// (Songs), and logos, banners and banner colours (Logos & banners). Changes are kept with the
// season (Franchise.setTeamEdit) and show in the hub and in every game's ROM.
import { bitmapOf, trimmed } from './image-file'
import { homeHalf } from '../snes-matchup'
import type { GameConfig } from '../../../NOSE4Web Source/src/core/games'
import type { RomProject } from '../../../NOSE4Web Source/src/core/rom'
import type { Picture } from '../../../NOSE4Web Source/src/core/graphics'
import { bannerKindsSupported, bannerPalette, menuPalette } from '../../../NOSE4Web Source/src/core/graphics'
import {
  currentPicture, paintableColours, pictureEditable, pictureKinds, pictureTitle, withPictureFromImage, type PictureKind,
} from '../../../NOSE4Web Source/src/core/pictureset'
import { letterBanner, measureLettering } from '../../../NOSE4Web Source/src/core/lettering'
import { colorRgb, nearestColorWord, GENESIS_COLORS, SNES_COLORS, type ColorFormat } from '../../../NOSE4Web Source/src/core/color'
import { openRom } from '../../../NOSE4Web Source/src/core/rom'
import { snesPreviewSprites } from '../../../NOSE4Web Source/src/core/snes'
import { SNES_RANDOM_SONG, SNES_SONG_SLOTS, snesSongChoices } from '../../../NOSE4Web Source/src/core/snessongs'
import { snesMusicSound, playSnesSound } from '../../../NOSE4Web Source/src/snesplayer'
import { snesBlockColours, SNES_BLOCK_KEPT } from '../../../NOSE4Web Source/src/core/snesblockcolours'
import { snesBlockPicture, snesBannerNameProblem } from '../../../NOSE4Web Source/src/core/snesblockpicture'
import { LOGO_SIZE, NO_SNES_PICTURE_EDITS, snesCentreIce, snesCentreIceFromImage, snesCentreIceSharedWith, snesLogo, snesLogoFromImage, snesLogoTiles, type SnesPictureEdits } from '../../../NOSE4Web Source/src/core/snespictures'
import { logoSource, menuLogoFrom, readLogoSource, shrinkLogo, type LogoSource } from './logo-scale'
import { mountPixelEditor } from './pixel-editor'
import { squaresInBestRow } from '../../../NOSE4Web Source/src/core/paint'
import { snesCentreIceMostSquares, snesCentreIceSquares } from '../../../NOSE4Web Source/src/core/snespictures'
import { SCORE_BLACK, SCORE_FIRST_OWN, SCORE_LOGO, SCORE_LOGO_ROWS, SCORE_RING, scoreLogoFromImage, snesScoreLogo, snesScoreLogosSupported } from '../../../NOSE4Web Source/src/core/snesscorelogos'
import { scoreLogoFromTeamLogo } from '../../../NOSE4Web Source/src/core/snesscorecode'
import { genesisSongs, readTeamSongs, RANDOM_SONG, SONG_SLOTS, songName } from '../../../NOSE4Web Source/src/core/teamsongs'
import { playSong, type SongPlayback } from '../../../NOSE4Web Source/src/songpreview'
import { previewBase, teamPreview, bannerTextOf, defaultCrest, defaultSnesCrest, placeholderLogo, type Decode } from '../matchup-rom'
import { MAX_ALTERNATES, jerseyIceColours, type AlternateJersey, type CrestStyle, type TeamEdit } from '../franchise/team-edits'
import type { Franchise } from './franchise'
import { esc } from './views'
import { ask, askText, tell } from './ask'
import { LOOK_FILE, NOT_LOGO_SLOTS, logoMayUse, applyLibrary, centreIceFrom, iceEdit, jerseyIceSlots, currentLook, download as downloadLook, forgetLibrary, loadLibrary, lookFileName, lookFor, looksFileText, parseYears, readLooksFile, saveLibrary, withLook, type LooksFile, type TeamLook } from './team-looks'
let library: LooksFile | null | undefined
import { renderPlayers } from './player-card'


import { colourPicker } from './colour-picker'
import { withBannerInk } from './banners'
import { STATE_NAMES } from '../franchise/college'
import { gradeText, SCHOOL_GRADE_KEYS, SCHOOL_GRADE_LABELS, type SchoolGradeKey } from '../franchise/grades'
import type { TeamLeagueEntry } from '../franchise/structure'

type Part = 'team' | 'players' | 'colours' | 'songs' | 'logos'
const PARTS: [Part, string][] = [['team', 'Names'], ['players', 'Players'], ['colours', 'Colours'], ['songs', 'Songs'], ['logos', 'Logos/Banners']]
const BANNER_KINDS: Partial<Record<PictureKind, 'menu' | 'visitor' | 'game' | 'pause'>> = { menuBanner: 'menu', visitorBanner: 'visitor', gameBanner: 'game', pauseBanner: 'pause' }

// The strip colour slots, as NOSE4Web names them for NHL 94's own sprites (games.ts), listed down
// the player: jersey and helmet, trim, pants, gear, face, then ice and shadow.
const STRIP_LABELS = [
  'Ice', 'Blade', 'Boot/Gloves', 'Pants (dark)', 'Pants (medium)', 'Pants (light)',
  'Face (light)', 'Face (dark)', 'Body/Leg trim (dark)', 'Body/Leg trim (light)', 'Shoulder/Trim fill',
  'Helmet/Body/Leg (medium)', 'Helmet/Body/Leg (light)', 'Helmet/Body/Leg (dark)', 'Stick', 'Shadow',
]
const STRIP_ORDER = [12, 11, 13, 10, 9, 8, 5, 4, 3, 2, 1, 14, 6, 7, 0, 15]
// The same slots grouped by the part of the uniform they colour, for the Colours page. Within a group
// each slot has a short name (the full name shows when hovering the skater).
const STRIP_GROUPS: [string, [number, string][]][] = [
  ['Helmet, jersey, socks', [[12, 'Light'], [11, 'Medium'], [13, 'Dark']]],
  ['Trim', [[10, 'Shoulders & trim fill'], [9, 'Stripes (light)'], [8, 'Stripes (dark)']]],
  ['Pants', [[5, 'Light'], [4, 'Medium'], [3, 'Dark']]],
  ['Gear', [[2, 'Boots & gloves'], [1, 'Blade'], [14, 'Stick']]],
  ['Face', [[6, 'Light'], [7, 'Dark']]],
  ['Rink', [[0, 'Ice'], [15, 'Shadow']]],
]

// The console's colours: set by the editor for the league's console.
let FMT: ColorFormat = GENESIS_COLORS
const hex = (word: number) => '#' + colorRgb(word, FMT).map((v) => v.toString(16).padStart(2, '0')).join('')

// SNES colours, grouped by the part of the uniform they colour (games.ts's SNES labels; colour 0
// isn't drawn on players).
// The SNES strip's colours by slot, as they show on the players (Sean, 2026-11-22: slot 13 is the
// shoulder stripe and 6 the shoulders; slot 10 is the second stripe down and 9 the third; slot 3,
// called gloves, colours the sleeves).
const SNES_LABELS = ['Not drawn on players', 'Skate blades', 'Skates & tape', 'Sleeves', 'Pants', 'Socks', 'Shoulders',
  'Skin', 'Stripe 1', 'Stripe 3', 'Stripe 2', 'Jersey shading', 'Jersey & Helmet', 'Shoulder stripe', 'Stick', 'Shadow']
const SNES_GROUPS: [string, [number, string][]][] = [
  ['Jersey', [[12, 'Jersey & Helmet'], [11, 'Jersey shading'], [3, 'Sleeves'], [6, 'Shoulders'], [13, 'Shoulder stripe']]],
  ['Stripes', [[8, 'Stripe 1'], [10, 'Stripe 2'], [9, 'Stripe 3']]],
  ['Pants & socks', [[4, 'Pants'], [5, 'Socks']]],
  ['Gear', [[2, 'Skates & tape'], [1, 'Skate blades'], [14, 'Stick']]],
  ['Skin & shadow', [[7, 'Skin'], [15, 'Shadow']]],
]
const clean = (text: string) => text.replace(/[^\x20-\x7d]/g, '')

// ------------------------------------------------------------------ pictures on canvases
export interface Indexed { width: number; height: number; pixels: Uint8Array }

export function paint(canvas: HTMLCanvasElement, pic: Indexed, palette: number[], scale: number, seeThrough = true, format: ColorFormat = FMT) {
  canvas.width = pic.width; canvas.height = pic.height
  canvas.style.width = `${pic.width * scale}px`; canvas.style.height = `${pic.height * scale}px`
  const g = canvas.getContext('2d')!
  const img = g.createImageData(pic.width, pic.height)
  const rgb = palette.map((w) => colorRgb(w, format))
  pic.pixels.forEach((c, i) => { const v = rgb[c] ?? [0, 0, 0]; img.data.set([v[0], v[1], v[2], seeThrough && c === 0 ? 0 : 255], i * 4) })
  g.putImageData(img, 0, 0)
}

async function pictureToPng(pic: Indexed, palette: number[]): Promise<Uint8Array> {
  const c = document.createElement('canvas')
  paint(c, pic, palette, 1)
  const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/png'))
  if (!blob) throw new Error('The browser could not make a PNG.')
  return new Uint8Array(await blob.arrayBuffer())
}

// An image file at the picture's size: as it is if it already is that size, otherwise scaled to fit
// (its shape kept, centred, see-through around it; sharp pixels where it is scaled up by whole steps).
async function readImage(file: Blob, width: number, height: number) {
  const raw = await bitmapOf(file)
  // A picture of another size loses its see-through margins first, so it fills the space.
  const bmp = raw.width === width && raw.height === height ? raw : trimmed(raw)
  const c = document.createElement('canvas'); c.width = width; c.height = height
  const g = c.getContext('2d')!
  const fit = Math.min(width / bmp.width, height / bmp.height)
  const scale = fit >= 1 ? Math.floor(fit) : fit
  g.imageSmoothingEnabled = scale < 1
  g.imageSmoothingQuality = 'high'
  const w = Math.round(bmp.width * scale), h = Math.round(bmp.height * scale)
  g.drawImage(bmp, Math.floor((width - w) / 2), Math.floor((height - h) / 2), w, h)
  return { image: { rgba: g.getImageData(0, 0, width, height).data, width, height }, resized: raw.width !== width || raw.height !== height, from: `${raw.width}x${raw.height}` }
}

// A score logo from an image as big as its 13 rows (or an exported 24x16): NOSE4Web's import, then
// the box's black where the image is see-through, and the white ring next to the logo, as the
// game's own score logos are (an exported one already has both).
function scoreFromImage(rgba: Uint8Array | Uint8ClampedArray, width: number, height: number, was: { palette: number[] } | 'letters' | null) {
  const base = was && was !== 'letters' ? was.palette : (() => { const b = new Array(16).fill(0); b[SCORE_RING] = 0x7fff; return b })()
  const made = scoreLogoFromImage(rgba, width, height, base)
  const W = SCORE_LOGO.width, px = made.picture.pixels
  const own = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < SCORE_LOGO_ROWS && px[y * W + x] >= SCORE_FIRST_OWN
  const ring = new Set<number>()
  for (let y = 0; y < SCORE_LOGO.height; y++) for (let x = 0; x < W; x++) {
    if (px[y * W + x] !== 0) continue
    if (y < SCORE_LOGO_ROWS && (own(x - 1, y) || own(x + 1, y) || own(x, y - 1) || own(x, y + 1))) ring.add(y * W + x)
  }
  for (let i = 0; i < px.length; i++) if (px[i] === 0) px[i] = ring.has(i) ? SCORE_RING : SCORE_BLACK
  return made
}

// The SNES banner's shading, as the game's own banners have it (measured on nhl94_2026): the top
// layer's fills 1-6 darkest to lightest, as parts of fill 6; the bottom's fills 7-13 lightest to
// darkest, as parts of fill 7.
const TOP_SHADES = [0.45, 0.55, 0.65, 0.78, 0.9, 1]
const BOTTOM_SHADES = [1, 0.95, 0.87, 0.79, 0.68, 0.59, 0.47]
const shadeWord = (word: number, k: number) => {
  const [r, g, b] = colorRgb(word, SNES_COLORS).map((v) => Math.max(0, Math.min(255, Math.round(v * k))))
  return nearestColorWord('#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join(''), SNES_COLORS)
}
// A banner's 16 block colours with the top layer shaded from `top` (fill 6), the bottom from
// `bottom` (fill 7), and the frame.
export function shadedBanner(block: number[], top: number, bottom: number, frame: number): number[] {
  const next = block.slice()
  TOP_SHADES.forEach((k, i) => (next[SNES_BLOCK_KEPT + i] = shadeWord(top, k)))
  BOTTOM_SHADES.forEach((k, i) => (next[SNES_BLOCK_KEPT + TOP_SHADES.length + i] = shadeWord(bottom, k)))
  next[15] = frame
  return next
}

// Banner colours from FHM's team colours (Sean 2026-11-24): the top in the primary, the bottom in
// the secondary (or the text colour when the two are the same), shaded as the quick banner colours
// are; the frame stays the game's own yellow.
export function fhmBanner(project: RomProject, slot: number, colours: string[]): number[] | null {
  const block = snesBlockColours(project, slot)
  if (!block || colours.length < 2) return null
  const w = (hex: string) => nearestColorWord(hex, SNES_COLORS)
  const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
  const near = (a: string, b: string) => Math.hypot(...rgb(a).map((v, i) => v - rgb(b)[i])) < 40
  const bottom = near(colours[0], colours[1]) && colours[2] ? colours[2] : colours[1]
  return shadedBanner(block, w(colours[0]), w(bottom), block[15])
}

// A new team's own look on the SNES (Settings › Teams): the default logo (a crest in its home
// colours, its location's first letter) as its team logo, centre ice logo and score logo, and
// banner colours from the same colours: the jersey's shades, then the ring's; the frame the game's yellow.
export function defaultSnesLook(rom: Uint8Array, project: RomProject, slot: number, palette: number[], location: string): TeamEdit {
  const home = palette.slice(0, 16)
  const crest = defaultSnesCrest(palette, location)
  const edit: TeamEdit = { crest }
  const count = project.teams.length
  try {
    const img = placeholderLogo(LOGO_SIZE, LOGO_SIZE, home, crest, false, SNES_COLORS)
    const made = snesLogoFromImage(img.rgba, img.width, img.height)
    edit.snesLogo = { picture: made.picture, palette: made.palette }
  } catch { /* the borrowed place's */ }
  try {
    const like = snesCentreIce(rom, count, NO_SNES_PICTURE_EDITS, slot)
    const img = placeholderLogo(like.picture.width, like.picture.height, home, crest, false, SNES_COLORS)
    Object.assign(edit, iceEdit(centreIceFrom(rom, project, slot, img.rgba, img.width, img.height, home)))
  } catch { /* the borrowed place's */ }
  // The score box shows the team's letters (no score logo) unless it is given one.
  try {
    const block = snesBlockColours(project, slot)
    if (block) {
      // The frame stays the game's own yellow, as every team in the base game has it.
      edit.bannerColours = shadedBanner(block, home[crest.fill], home[crest.ring], block[15])
    }
  } catch { /* the borrowed place's */ }
  return edit
}

const templates = new Map<string, Promise<Indexed>>()
function template(name: string): Promise<Indexed> {
  let t = templates.get(name)
  if (!t) {
    t = fetch(`./templates/${name}.idx`).then((r) => r.arrayBuffer()).then((b) => {
      const d = new Uint8Array(b)
      return { width: d[0] | (d[1] << 8), height: d[2] | (d[3] << 8), pixels: d.subarray(4) }
    })
    templates.set(name, t)
  }
  return t
}

function download(bytes: Uint8Array, name: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'image/png' }))
  a.download = name; a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 5000)
}

let playing: { slot: number; playback: SongPlayback } | null = null
// The SNES player sprites the Colours page shows, side by side as one picture.
let snesSprites: { rom: Uint8Array; sheet: Indexed } | null = null
export function snesSpriteSheet(rom: Uint8Array): Indexed {
  if (snesSprites?.rom === rom) return snesSprites.sheet
  const images = snesPreviewSprites(rom)
  const gap = 4, width = images.reduce((a, i) => a + i.width + gap, gap), height = Math.max(1, ...images.map((i) => i.height)) + gap * 2
  const pixels = new Uint8Array(width * height)
  let x0 = gap
  for (const im of images) {
    const y0 = gap + (height - gap * 2 - im.height)
    for (let y = 0; y < im.height; y++) for (let x = 0; x < im.width; x++) pixels[(y0 + y) * width + x0 + x] = im.pixels[y * im.width + x]
    x0 += im.width + gap
  }
  snesSprites = { rom, sheet: { width, height, pixels } }
  return snesSprites.sheet
}
function stopSong() { playing?.playback.stop(); playing = null }

// ------------------------------------------------------------------ the editor
export class TeamEditor {
  key = ''
  part: Part = 'team'
  private pickingStrip = 0                      // Colours: the uniform whose colour the picker is changing
  private selected = [12, 12]              // the strip colour picked on the home and away skaters
  private base: RomProject | null = null
  private baseFor: Uint8Array | null = null
  private preview: RomProject | null = null
  private previewOf = ''                    // which team and edits the preview is of
  private notice = ''
  private drawing: { kind: PictureKind; pic: Picture; palette: number[]; colour: number; undo: Uint8Array[] } | null = null
  private lettering: string | null = null
  private stripe = 0                            // the banner stripe being picked
  private bannerQuick: 'top' | 'bottom' | 'frame' | null = 'top'   // SNES: the quick banner colour being picked (null: a shade)
  private crest: CrestStyle | null = null       // the default logo as being set up, not yet used
  // A PNG being made into the logos (Logos/Banners › Import a PNG): the picture, the most colours
  // allowed, and which logos to use it for.
  private png: { name: string; raw: { rgba: Uint8ClampedArray; width: number; height: number }; most: number; found: number; use: { logo: boolean; ice: boolean; score: boolean }; map: Record<string, number | null> } | null = null
  private snesDraw: 'logo' | 'ice' | 'score' | null = null   // the SNES logo being drawn
  private altDraw: { k: number; kind: 'logo' | 'ice' } | null = null   // an alternate jersey's logo being drawn
  private altBanner: 'top' | 'bottom' | 'frame' = 'top'          // its banner colour being picked
  private altBannerK = -1                                          // in which alternate (-1: none)

  constructor(private el: HTMLElement, private f: () => Franchise, private game: GameConfig,
    private romBytes: () => Uint8Array | null, private decode: Decode, private changed: () => void,
    // Settings › Team Looks (Sean 2026-12-15): a season's teams to make looks with, no save behind
    // them: no Players, no "your team", and the looks library isn't loaded or forgotten from here.
    private workshop = false) {}

  private get index() { return this.f().byKey.get(this.key)!.index }
  private get original() { return this.f().baseLeague.teams[this.index] }
  private get team() { return this.f().league.teams[this.index] }
  private get edit(): TeamEdit { return this.f().teamEdit(this.key) }
  // Which uniform (0: the first 16 colours, 1: the last 16) the team wears at home this season: the
  // light one where home teams wear light (NHL 1970-71 to 2002-03, college), else the first.
  private get homeHalf(): 0 | 1 { return this.game.platform === 'snes' ? homeHalf(this.team.palette, this.f().lightAtHome, this.edit.homeHalf) : 0 }
  // The half the logos and a centre ice logo in uniform colours are drawn in: the home uniform's once
  // the editor has set it, else the first.
  private get logoHalf(): 0 | 1 { return this.edit.homeHalf ?? 0 }
  private halfName(s: number) { return s === this.homeHalf ? 'Home' : 'Away' }
  // The uniform the logos and centre ice are drawn in (the first 16 colours), as the editor names it.
  private get logoUniform() { return this.logoHalf === this.homeHalf ? 'home uniform' : 'away uniform' }

  private change(next: TeamEdit, notice = '') {
    this.f().setTeamEdit(this.key, next)
    this.notice = notice
    this.changed()
    this.render()
  }

  render() {
    const f = this.f()
    if (!this.key || !f.byKey.has(this.key)) this.key = f.user.key
    const teams = [...f.refs].sort((a, b) => a.name.localeCompare(b.name))
    const picker = `<label class="team-pick">Team <select id="te-team">${teams.map((r) =>
      `<option value="${esc(r.key)}"${r.key === this.key ? ' selected' : ''}>${esc(r.name)}${r.key === f.user.key && !this.workshop ? ' (your team)' : ''}</option>`).join('')}</select></label>`
    const snes = this.game.platform === 'snes'
    FMT = snes ? SNES_COLORS : GENESIS_COLORS
    const parts = this.workshop ? PARTS.filter(([p]) => p !== 'players') : PARTS
    if (this.workshop && this.part === 'players') this.part = 'team'
    const tabs = `<div class="toggle">${parts.map(([p, label]) => `<button data-part="${p}" class="${p === this.part ? 'on' : ''}">${label}</button>`).join('')}</div>`
    this.el.innerHTML = `<h2>Team Editor</h2>
      <p class="note">${this.workshop
        ? `${f.structure.name === 'International' ? 'Each country' : `Any ${esc(f.structure.season)} team`}'s names, uniforms, organ songs, logos and banners, starting from ${f.structure.name === 'International' ? 'its look file (or its flag look)' : 'the look it has in a new season'}. Nothing here is kept: <b>Export this team's look</b> to save it to a file (for your Team Looks folder), and <b>Import a look</b> to bring one in to edit.`
        : "Your team's names, players, uniforms, organ songs, logos and banners. Only the players' ratings change how a team plays. Changes show in the season and in every game from now on."}</p>
      <div class="te-head">${picker}${tabs}</div>${snes ? this.looksBar() : ''}<div id="te-body"></div>`
    this.el.querySelector<HTMLSelectElement>('#te-team')!.addEventListener('change', (e) => {
      this.key = (e.target as HTMLSelectElement).value; this.drawing = null; this.snesDraw = null; this.png = null; this.lettering = null; this.crest = null; this.notice = ''; stopSong(); this.render()
    })
    this.el.querySelectorAll<HTMLButtonElement>('[data-part]').forEach((b) => b.addEventListener('click', () => {
      this.part = b.dataset.part as Part; this.drawing = null; this.snesDraw = null; this.notice = ''; stopSong(); this.render()
    }))
    if (snes) this.wireLooks()
    const body = this.el.querySelector<HTMLElement>('#te-body')!
    if (this.part === 'team') this.namesPage(body)
    if (this.part === 'players') this.playersPage(body)
    if (this.part === 'colours') void this.coloursPage(body)
    if (this.part === 'songs') (snes ? this.snesSongsPage(body) : this.songsPage(body))
    if (this.part === 'logos') void (snes ? this.snesLogosPage(body) : this.logosPage(body))
  }

  // ------------------------------------------------------------------ a PNG made into the logos
  // The menu logo from a picture: the largest it can be (the slot is 56x56) with no more different
  // 8x8 squares than the ROM allows a logo.
  private pngBox(): string {
    const g = this.png
    if (!g) return `<div class="box te-png"><h3>Import a PNG</h3>
      <p class="note">One picture made into the team logo, the centre ice logo and the score box logo, in the picture's own colours (shrunk so each pixel is one of them: no blended in-between colours). You see all three first and pick which to use.</p>
      <p><label class="button">Choose a picture...<input type="file" accept="image/*,.svg" hidden id="te-png-file"></label></p></div>`
    const card = (k: 'logo' | 'ice' | 'score', title: string) => `<div class="te-png-card"><label class="check"><input type="checkbox" data-png-use="${k}"${g.use[k] ? ' checked' : ''}> <b>${title}</b></label>
      <canvas class="px" data-png-canvas="${k}"></canvas><p class="note" data-png-note="${k}"></p></div>`
    return `<div class="box te-png"><h3>Import a PNG: ${esc(g.name)}</h3>
      <div class="te-png-colours"><label>Most colours <input type="range" min="1" max="15" step="1" id="te-png-most" value="${g.most}"></label>
        <b id="te-png-most-value">${g.most}</b> <span class="note">The picture's main colours: ${g.found}${g.found > 15 ? ' (a logo has at most 15)' : ''}. Fewer colours: simpler, bolder logos; the score box logo has at most 10 of its own.</span></div>
      <div class="te-png-map"><b>Its colours</b> <span class="note">Each of the picture's colours can be one of your ${this.logoUniform}'s, so the logos match the jerseys. Click a uniform colour to use it, or "Its own" to keep the picture's.</span><div id="te-png-map"></div></div>
      <div class="te-png-cards">${card('logo', 'Team logo')}${card('ice', 'Centre ice logo')}${card('score', 'Score box logo')}</div>
      <p><button id="te-png-use" class="primary">Use the ticked ones</button> <label class="button">Choose another...<input type="file" accept="image/*,.svg" hidden id="te-png-file"></label> <button id="te-png-cancel">Cancel</button></p>
      <p class="error" id="te-png-error"></p></div>`
  }
  private wirePng(body: HTMLElement, p: RomProject, slot: number, scoreNow: ReturnType<TeamEditor['snesScoreNow']>) {
    const rom = this.romBytes()!
    body.querySelectorAll<HTMLInputElement>('#te-png-file').forEach((input) => input.addEventListener('change', async () => {
      const file = input.files?.[0]; input.value = ''
      if (!file) return
      try {
        const raw = await readLogoSource(file)
        const found = logoSource(raw.rgba, raw.width, raw.height, 64).found
        this.png = { name: file.name, raw, found, most: Math.max(1, Math.min(15, found)), use: { logo: true, ice: true, score: false }, map: {} }
      } catch (e) { this.notice = `${file.name}: ${(e as Error).message}` }
      this.render()
    }))
    const g = this.png
    if (!g) return
    const errorEl = body.querySelector<HTMLElement>('#te-png-error')!
    let made: { logo?: { picture: Picture; palette: number[]; size: number }; ice?: { picture: Picture; colours?: number[]; palette: number[]; jersey?: boolean }; score?: { picture: Picture; palette: number[] } } = {}
    const make = () => {
      made = {}; errorEl.textContent = ''
      const src = logoSource(g.raw.rgba, g.raw.width, g.raw.height, g.most)
      // Its colours as mapped to the home uniform's (unless kept): close ones mapped to start with.
      const home = this.homeColours()
      const near = (c: number[]) => {
        let best: number | null = null, bd = 48 * 48 * 3
        for (const h of home) { if (!h.slots.some((k) => logoMayUse(k, c))) continue; const r = colorRgb(h.word, SNES_COLORS); const d = (r[0] - c[0]) ** 2 + (r[1] - c[1]) ** 2 + (r[2] - c[2]) ** 2; if (d < bd) { bd = d; best = h.word } }
        return best
      }
      const own = src.colours.map((c) => [...c] as [number, number, number])
      const chosen = own.map((c) => { const key = c.join(','); return key in g.map ? g.map[key] : near(c) })
      chosen.forEach((w, k) => { if (w !== null) src.colours[k] = colorRgb(w, SNES_COLORS) as [number, number, number] })
      const mapEl = body.querySelector<HTMLElement>('#te-png-map')!
      const css = (c: number[]) => `rgb(${c.join(',')})`
      mapEl.innerHTML = own.map((c, k) => `<div class="te-png-map-row"><span class="te-swatch" style="background:${css(c)}" title="The picture's colour"></span> -> <span class="te-swatch" style="background:${css(src.colours[k])}" title="In the logos"></span>
        <span class="te-png-home">${home.map((h) => `<button class="pe-swatch${chosen[k] === h.word ? ' on' : ''}" data-map="${k}" data-word="${h.word}" title="${esc(h.label)}" style="background:${hex(h.word)}"></button>`).join('')}
        <button class="small${chosen[k] === null ? ' on' : ''}" data-map="${k}" data-word="own">Its own</button></span></div>`).join('')
      mapEl.querySelectorAll<HTMLButtonElement>('[data-map]').forEach((b) => b.addEventListener('click', () => {
        g.map[own[Number(b.dataset.map)].join(',')] = b.dataset.word === 'own' ? null : Number(b.dataset.word)
        make()
      }))
      const note = (k: string, t: string) => { body.querySelector<HTMLElement>(`[data-png-note="${k}"]`)!.textContent = t }
      try {
        made.logo = menuLogoFrom(src)
        paint(body.querySelector('[data-png-canvas="logo"]')!, made.logo.picture, made.logo.palette, 3)
        note('logo', `${made.logo.size}x${made.logo.size} in the 56x56 slot${made.logo.size < LOGO_SIZE ? ': as big as fits the most different 8x8 squares a menu logo can have' : ''}.`)
      } catch (e) { note('logo', (e as Error).message) }
      try {
        const like = snesCentreIce(rom, p.teams.length, NO_SNES_PICTURE_EDITS, slot)
        const { width, height } = like.picture
        made.ice = centreIceFrom(rom, p, slot, shrinkLogo(src, width, height), width, height, this.jersey())
        paint(body.querySelector('[data-png-canvas="ice"]')!, made.ice.picture, made.ice.palette, 3)
        note('ice', `${width}x${height}, in ${made.ice.jersey ? `the ${this.logoUniform}'s colours only ("Its own" colours become the nearest of them)` : "the rink's nearest colours"}.`)
      } catch (e) { note('ice', (e as Error).message) }
      if (scoreNow) {
        try {
          const s = scoreFromImage(shrinkLogo(src, SCORE_LOGO.width, SCORE_LOGO_ROWS), SCORE_LOGO.width, SCORE_LOGO_ROWS, scoreNow)
          made.score = { picture: s.picture, palette: s.palette }
          paint(body.querySelector('[data-png-canvas="score"]')!, s.picture, s.palette, 5, false)
          note('score', `${SCORE_LOGO.width}x${SCORE_LOGO.height}: the logo in its top ${SCORE_LOGO_ROWS} rows.${s.colorsFound > 10 ? ' Its colours beyond 10 are matched to the nearest.' : ''}`)
        } catch (e) { note('score', (e as Error).message) }
      } else note('score', "This ROM's score box has no logos.")
    }
    make()
    const slider = body.querySelector<HTMLInputElement>('#te-png-most')!
    let timer = 0
    slider.addEventListener('input', () => {
      g.most = Number(slider.value)
      body.querySelector('#te-png-most-value')!.textContent = String(g.most)
      clearTimeout(timer); timer = window.setTimeout(make, 60)
    })
    body.querySelectorAll<HTMLInputElement>('[data-png-use]').forEach((c) => c.addEventListener('change', () => { g.use[c.dataset.pngUse as 'logo'] = c.checked }))
    body.querySelector('#te-png-cancel')!.addEventListener('click', () => { this.png = null; this.render() })
    body.querySelector('#te-png-use')!.addEventListener('click', () => {
      const next: TeamEdit = { ...this.edit }, done: string[] = []
      if (g.use.logo && made.logo) { next.snesLogo = { picture: made.logo.picture, palette: made.logo.palette }; done.push('team logo') }
      if (g.use.ice && made.ice) {
        Object.assign(next, iceEdit(made.ice))
        done.push('centre ice logo')
      }
      if (g.use.score && made.score) { Object.assign(next, this.scoreOn(made.score, next)); done.push('score box logo (shown)') }
      if (!done.length) { errorEl.textContent = 'Tick at least one.'; return }
      this.png = null
      this.change(next, `${g.name}: ${done.join(', ')} made from it, in ${g.most} colour${g.most === 1 ? '' : 's'} at most.`)
    })
  }

  // The home uniform (16 words) as edited.
  private jersey(): number[] { const h = this.logoHalf; return (this.edit.palette ?? this.team.palette).slice(h * 16, h * 16 + 16) }

  // The home uniform's colours (each once), named as the Colours page names them.
  private homeColours(): { word: number; label: string; slots: number[] }[] {
    const out: { word: number; label: string; slots: number[] }[] = []
    this.team.palette.slice(0, 16).forEach((word, slot) => {
      if (slot === 0 || NOT_LOGO_SLOTS.includes(slot)) return   // not skin (the stick: warm colours only, logoMayUse)
      const had = out.find((x) => x.word === word)
      if (had) { had.label += `, ${SNES_LABELS[slot]}`; had.slots.push(slot) } else out.push({ word, label: `${SNES_LABELS[slot]}`, slots: [slot] })
    })
    return out
  }

  // ------------------------------------------------------------------ drawing a logo (NOSE4Web's tools)
  private wireSnesDraw(body: HTMLElement, p: RomProject, _slot: number, logo: { picture: Picture; palette: number[] } | null,
    ice: ReturnType<typeof snesCentreIce> | null, score: { picture: Picture; palette: number[] } | 'letters' | null) {
    body.querySelectorAll<HTMLButtonElement>('[data-draw-snes]').forEach((b) => b.addEventListener('click', () => {
      const k = b.dataset.drawSnes as 'logo' | 'ice' | 'score'
      this.snesDraw = this.snesDraw === k ? null : k; this.notice = ''; this.render()
    }))
    const rom = this.romBytes()!, count = p.teams.length
    const host = body.querySelector<HTMLElement>(this.snesDraw === 'score' ? '#te-score-draw' : '#te-snes-draw')
    if (!host || !this.snesDraw) return
    const close = () => { this.snesDraw = null; this.render() }
    const FIFTEEN = Array.from({ length: 15 }, (_, i) => i + 1)
    const what = "(A square is one of the 8 by 8 boxes the grid's darker lines mark; empty squares and exact copies, even flipped, don't count.)"
    if (this.snesDraw === 'logo' && logo) {
      mountPixelEditor(host, {
        title: 'Team logo', picture: logo.picture, palette: logo.palette, colours: FIFTEEN, editable: FIFTEEN,
        note: 'In 15 colours of its own; pick one to paint with, or to change it.',
        limit: (pic) => {
          const t = snesLogoTiles(pic)
          if (!t) return { text: 'The logo is empty; it needs at least one pixel.', over: true }
          return t.tiles <= t.most ? { text: `Uses ${t.tiles} of the ${t.most} squares a logo may have. ${what}`, over: false }
            : { text: `That was taken back: it would use ${t.tiles} squares of the ${t.most} a logo may have. ${what} Erase a square or two near the edge.`, over: true }
        },
        onKeep: (picture, palette) => { this.snesDraw = null; this.change({ ...this.edit, snesLogo: { picture, palette } }, 'Logo drawn.') },
        onCancel: close,
      })
    }
    if (this.snesDraw === 'ice' && ice) {
      const most = snesCentreIceMostSquares(rom, count)
      // Where the place has centre ice colours of its own: only the home uniform's, so the logo
      // always matches the jerseys. A logo in other colours is first matched to the nearest of them.
      const jersey = ice.ownColours ? this.jersey() : null
      let picture = ice.picture, palette = ice.palette, colours = ice.rows.flatMap((row) => FIFTEEN.map((c) => row * 16 + c))
      if (jersey) {
        const row = ice.rows[0], { width, height, pixels } = ice.picture, rgba = new Uint8Array(width * height * 4)
        pixels.forEach((px, i) => { if (px) rgba.set([...colorRgb(ice.palette[px], SNES_COLORS), 255], i * 4) })
        const made = this.edit.snesCentreIceJersey ? { picture: ice.picture, palette: ice.palette } : centreIceFrom(rom, p, _slot, rgba, width, height, jersey)
        picture = made.picture; palette = made.palette
        colours = jerseyIceSlots(jersey).map((k) => row * 16 + k)
      }
      const rgb = () => palette.map((w) => colorRgb(w, SNES_COLORS))
      mountPixelEditor(host, {
        title: 'Centre ice logo', picture, palette, colours, editable: [],
        note: jersey ? `In the ${this.logoUniform}'s colours only, so it matches the jerseys. Change them on the Colours page.` : "In the rink's centre ice colours. Each 8x8 square uses one row of colours.",
        afterStroke: ice.rows.length > 1 ? (pic, pts, c) => squaresInBestRow(pic, rgb(), ice.rows, pts, c === 0 ? undefined : c >> 4) : undefined,
        tidy: ice.rows.length > 1 ? (pic) => squaresInBestRow(pic, rgb(), ice.rows) : undefined,
        limit: (pic) => {
          const { squares } = snesCentreIceSquares(pic, most)
          return squares <= most ? { text: `Uses ${squares} of the ${most} squares it may have. ${what}`, over: false }
            : { text: `That was taken back: it would use ${squares} squares of the ${most} it may have. ${what}`, over: true }
        },
        onKeep: (picture) => {
          const next: TeamEdit = { ...this.edit, snesCentreIce: picture }
          delete next.snesCentreIceColours; delete next.snesCentreIceJersey
          if (jersey) next.snesCentreIceJersey = true
          this.snesDraw = null; this.change(next, 'Centre ice logo drawn.')
        },
        onCancel: close,
      })
    }
    if (this.snesDraw === 'score' && score && score !== 'letters') {
      const OWN = Array.from({ length: 16 - SCORE_FIRST_OWN }, (_, k) => SCORE_FIRST_OWN + k)
      mountPixelEditor(host, {
        title: 'Score logo', picture: score.picture, palette: score.palette, colours: [SCORE_BLACK, SCORE_RING, ...OWN], editable: OWN,
        note: `The logo in the top ${SCORE_LOGO_ROWS} rows: the box's black, the white ring, then ${OWN.length} colours of its own.`,
        onKeep: (picture, palette) => { this.snesDraw = null; this.change(this.scoreOn({ picture, palette }), 'Score logo drawn.') },
        onCancel: close,
      })
    }
  }

  // ------------------------------------------------------------------ team looks (files)
  private looksBar(): string {
    if (library === undefined) void loadLibrary().then((l) => { library = l ?? null; this.render() })
    const lib = library
    return `<div class="te-looks">
      <span class="te-looks-group"><b>Team look</b>
        <button class="small" id="te-look-export" title="Save this team's names, colours, logos, banner and songs to a file to share">Export this team's look...</button>
        <button class="small" id="te-look-import" title="Give this team a look from a file">Import a look...</button>
        ${this.game.platform === 'snes' && (this.edit.palette ?? this.team.palette).length >= 32 ? '<button class="small" id="te-swap" title="The home and away uniforms trade places; a centre ice logo in the uniform\'s colours is redrawn in the new home colours">Swap home/away</button>' : ''}</span>
      <span class="te-looks-group"><b>Looks library</b>
        ${this.workshop ? '' : `<button class="small" id="te-lib-load" title="A file of looks by team and season: every team it has a look for this season gets it, and so does every new season you set up">Load a library...</button>
`}<button class="small" id="te-lib-export" title="Every team's look as it is now, in one file">Export every team's look...</button>
        ${lib && !this.workshop ? `<span class="note">${esc(lib.name)}: ${lib.looks.length} look${lib.looks.length === 1 ? '' : 's'}, used for new seasons</span> <button class="small" id="te-lib-forget">Forget it</button>` : ''}</span>
      <input type="file" id="te-look-file" accept=".json,application/json" hidden>
    </div>`
  }
  private pickLooksFile(): Promise<LooksFile | null> {
    const input = this.el.querySelector<HTMLInputElement>('#te-look-file')!
    return new Promise((resolve) => {
      input.value = ''
      input.onchange = async () => {
        const file = input.files?.[0]
        if (!file) return resolve(null)
        try { resolve(readLooksFile(await file.text())) } catch (e) { await tell((e as Error).message); resolve(null) }
      }
      input.click()
    })
  }
  private lookOf(key: string, name: string): TeamLook | null {
    const f = this.f(), rom = this.romBytes(), p = this.snesBase()
    const ref = f.byKey.get(key)
    if (!rom || !p || !ref) return null
    const team = f.league.teams[ref.index] as never as { league?: { look?: number } }
    return currentLook(rom, p, team.league?.look ?? ref.index, team as never, f.teamEdit(key), name)
  }
  private wireLooks() {
    const f = this.f(), year = Number(f.structure.season.slice(0, 4)) || undefined
    const seasonText = year ? `${year}` : ''
    const yearsAsked = async (what: string, value: string) => {
      for (;;) {
        const t = await askText(`${what} Seasons it's for, by the year each starts: "1993-2006", "1993" for one, "1993-" for 1993 on, or blank for any season.`, value)
        if (t === null) return null
        const y = parseYears(t)
        if (y) return y
        value = t
      }
    }
    const $ = (id: string) => this.el.querySelector<HTMLButtonElement>(id)
    // Swap home/away (Sean 2026-11-27): the two uniforms trade places in the palette (the first 16
    // colours and the second 16), and a centre ice logo drawn in the uniform's colours has each
    // pixel moved to the nearest colour of the new first uniform, so it keeps its look.
    $('#te-swap')?.addEventListener('click', () => {
      // The other uniform becomes home (Sean 2026-11-27), in every season; a centre ice logo in the
      // uniform's colours follows into the new home uniform's colours, slot for slot.
      this.change({ ...this.edit, homeHalf: this.homeHalf === 0 ? 1 : 0 }, 'Home and away uniforms swapped.')
    })
    $('#te-look-export')?.addEventListener('click', async () => {
      const t = this.team, name = await askText("Name this team's look:", `${t.names[0]} ${t.names[2]}`.trim())
      if (name === null) return
      const years = await yearsAsked('', seasonText)
      if (years === null) return
      const look = this.lookOf(this.key, name.trim() || `${t.names[0]} ${t.names[2]}`)
      if (!look) { await tell('Exporting a look needs the ROM.'); return }
      Object.assign(look, years)
      downloadLook(lookFileName(look.name), looksFileText({ file: LOOK_FILE, version: 1, name: look.name, looks: [look] }))
    })
    $('#te-look-import')?.addEventListener('click', async () => {
      const file = await this.pickLooksFile()
      if (!file) return
      const rom = this.romBytes(), p = this.snesBase()
      if (!rom || !p) { await tell('Importing a look needs the ROM.'); return }
      const team = this.team as never as { league?: { look?: number } }
      const look = file.looks.length === 1 ? file.looks[0] : lookFor(file.looks, this.team as never, year ?? 0)
      if (!look) { await tell(`${file.name} has ${file.looks.length} looks, none of them for ${this.team.names[0]} ${this.team.names[2]} in this season. Import a file with one look to give it to any team.`); return }
      const names = look.names?.length === 4 && look.names.join('|') !== this.team.names.join('|')
        ? await ask(`${look.name}: use its names too (${look.names.filter(Boolean).join(', ')})?`, 'Use its names', 'Keep our names') : false
      const made = withLook(rom, p, team.league?.look ?? this.index, this.edit, look, names, this.team.palette)
      this.change(made.edit, `${look.name} imported${made.notes.length ? `: ${made.notes.join(' ')}` : '.'}`)
    })
    $('#te-lib-load')?.addEventListener('click', async () => {
      const file = await this.pickLooksFile()
      if (!file) return
      const rom = this.romBytes(), p = this.snesBase()
      if (!rom || !p) { await tell('A looks library needs the ROM.'); return }
      await saveLibrary(file); library = file
      const { applied, notes } = applyLibrary(f, rom, p, file)
      this.notice = `${file.name}: ${applied.length ? `${applied.length} team${applied.length === 1 ? '' : 's'} given ${applied.length === 1 ? 'its' : 'their'} ${f.structure.season} look (${applied.join(', ')})` : `no looks for this league's teams in ${f.structure.season}`}. Every new season you set up gets the library's looks too.${notes.length ? ' ' + notes.join(' ') : ''}`
      this.changed(); this.render()
    })
    $('#te-lib-export')?.addEventListener('click', async () => {
      const name = await askText('Name this library:', `${f.structure.name} looks`)
      if (name === null) return
      const years = await yearsAsked('The seasons these looks are for (each look can be changed in the file later).', seasonText)
      if (years === null) return
      const looks = f.refs.map((r) => this.lookOf(r.key, r.name)).filter((l): l is TeamLook => !!l).map((l) => ({ ...l, ...years }))
      if (!looks.length) { await tell('Exporting looks needs the ROM.'); return }
      downloadLook(lookFileName(name), looksFileText({ file: LOOK_FILE, version: 1, name: name.trim() || 'Team looks', looks }))
    })
    $('#te-lib-forget')?.addEventListener('click', async () => {
      if (!await ask('Forget the looks library? Teams keep the looks it gave them; new seasons won\'t get them.', 'Forget it')) return
      await forgetLibrary(); library = null; this.render()
    })
  }

  private resetButton(what: string, changed: boolean, reset: () => void): string {
    const id = `te-reset-${Math.random().toString(36).slice(2)}`
    queueMicrotask(() => document.getElementById(id)?.addEventListener('click', reset))
    return `<button id="${id}" class="small"${changed ? '' : ' disabled'} title="Put the ${what} back as the league file has them">Reset ${what}</button>`
  }

  private without(part: keyof TeamEdit): TeamEdit { const e = { ...this.edit }; delete e[part]; return e }

  // ------------------------------------------------------------------ Players
  // Each player's number, name and ratings, as NOSE4Web edits them: the ratings in the game's own
  // terms (attributeText), goalies with the goalie ratings. The roster itself (who's on it, the
  // goalies, forwards and defencemen) is the league file's.
  private playersPage(body: HTMLElement) {
    const f = this.f()
    renderPlayers(body, {
      game: this.game, f, key: this.key, original: this.original, edit: this.edit,
      base: this.game.platform === 'snes' ? this.snesBase() : null, look: this.snesSlot, uniforms: [this.team.palette.slice(this.homeHalf * 16, this.homeHalf * 16 + 16), this.team.palette.slice((1 - this.homeHalf) * 16, (1 - this.homeHalf) * 16 + 16)],
      notice: this.notice,
      change: (next, notice, renumber) => {
        if (renumber) { f.setTeamEdit(this.key, next, renumber); this.notice = notice ?? ''; this.changed(); this.render() } else this.change(next, notice)
      },
      changeOther: (key, next, notice) => { f.setTeamEdit(key, next); this.notice = notice ?? ''; this.changed(); this.render() },
      paint: (c, pic, palette, scale) => paint(c, pic, palette, scale),
      pictureToPng, readImage, download,
    })
  }

  // ------------------------------------------------------------------ Team
  private namesPage(body: HTMLElement) {
    const labels = this.game.teamNameLabels
    const names = this.team.names
    body.innerHTML = `<div class="box"><h3>Names</h3>
      <div class="grid te-names">${labels.map((l, i) => `<label>${esc(l)} <input data-name="${i}" value="${esc(names[i] ?? '')}"${i === 1 ? ' maxlength="3"' : ''}></label>`).join('')}</div>
      <p class="note">The location and name show together across the season (${esc(`${names[0]} ${names[2]}`.trim())}). The initials show on the scoreboard and stats screens in a game.${this.game.platform === 'snes' ? '' : ' Banners are lettered on the Logos &amp; banners tab.'}${this.game.platform === 'snes' ? ' The banner name is on the Logos/Banners tab.' : ''}</p>
      <p>${this.resetButton('names', !!this.edit.names, () => this.change(this.without('names'), 'Names put back.'))}</p>
      ${this.notice ? `<p class="note">${esc(this.notice)}</p>` : ''}</div>${this.f().isCollege ? this.schoolBox() : ''}`
    if (this.f().isCollege) this.wireSchool(body)
    body.querySelectorAll<HTMLInputElement>('[data-name]').forEach((input) => input.addEventListener('change', () => {
      const next = names.slice(); next[Number(input.dataset.name)] = clean(input.value)
      const same = next.every((n, i) => n === this.original.names[i])
      this.change(same ? this.without('names') : { ...this.edit, names: next })
    }))
  }

  // ------------------------------------------------------------------ School (college)
  // The school's home state, rivals and grades (Sean 2026-11-25), and its conference's prestige
  // (shared by the conference's teams).
  private schoolEntry(t: unknown) { return (t as { league?: TeamLeagueEntry }).league }
  private schoolBox(): string {
    const f = this.f(), now = this.schoolEntry(this.team), ref = f.byKey.get(this.key)!
    const grades = now?.school
    const values = Array.from({ length: 7 }, (_, i) => [8 + 14 * i - 5, 8 + 14 * i, 8 + 14 * i + 5]).flat()
    const gradeSelect = (attr: string, value: number | undefined) => `<select ${attr}><option value=""${value === undefined ? ' selected' : ''}>-</option>${values.map((v) =>
      `<option value="${v}"${value !== undefined && gradeText(v) === gradeText(value) ? ' selected' : ''}>${gradeText(v)}</option>`).join('')}</select>`
    const others = [...f.refs].filter((r) => r.key !== this.key).sort((a, b) => a.name.localeCompare(b.name))
    const rivals = now?.rivals ?? []
    const rivalSelect = (i: number) => `<label>Rival ${i + 1} <select data-rival="${i}"><option value="">None</option>${others.map((r) =>
      `<option value="${esc(r.key)}"${rivals[i] === r.key ? ' selected' : ''}>${esc(r.name)}</option>`).join('')}</select></label>`
    const g = (k: SchoolGradeKey, label: string) => `<label>${label} ${gradeSelect(`data-grade="${k}"`, grades?.[k] ?? (k === 'campusLifestyle' || k === 'arenaAtmosphere' || k === 'nilOpportunities' ? 50 : undefined))}</label>`
    return `<div class="box"><h3>School</h3>
      <div class="grid te-school">
        <label>Home state <select data-state><option value="">-</option>${Object.entries(STATE_NAMES).map(([k, v]) => `<option value="${k}"${now?.state === k ? ' selected' : ''}>${esc(v)}</option>`).join('')}</select></label>
        ${rivalSelect(0)}${rivalSelect(1)}${rivalSelect(2)}
        ${SCHOOL_GRADE_KEYS.map((k) => g(k, SCHOOL_GRADE_LABELS[k])).join('')}
      </div>
      <p class="note">Recruits weigh these. Rivals' games say "Rivalry game" on the schedule. The home state decides which recruits are local. Conference prestige is on the Alignment tab. NHL Potential and Tradition are where they start: they will move with results.</p>
      <p>${this.resetButton('school', !!this.edit.school, () => this.change(this.without('school'), 'School put back.'))}</p></div>`
  }
  private wireSchool(body: HTMLElement) {
    const f = this.f(), base = this.schoolEntry(this.original)
    const set = (school: NonNullable<TeamEdit['school']>) => {
      const s = { ...this.edit.school, ...school }
      const same = (s.state ?? base?.state) === base?.state && JSON.stringify(s.rivals ?? base?.rivals ?? []) === JSON.stringify(base?.rivals ?? [])
        && SCHOOL_GRADE_KEYS.every((k) => (s.grades?.[k] ?? base?.school?.[k]) === base?.school?.[k])
      this.change(same ? this.without('school') : { ...this.edit, school: s })
    }
    body.querySelector<HTMLSelectElement>('[data-state]')?.addEventListener('change', (e) => set({ state: (e.target as HTMLSelectElement).value || undefined }))
    body.querySelectorAll<HTMLSelectElement>('[data-rival]').forEach((sel) => sel.addEventListener('change', () => {
      const picked = [...body.querySelectorAll<HTMLSelectElement>('[data-rival]')].map((x) => x.value).filter(Boolean)
      set({ rivals: [...new Set(picked)] })
    }))
    body.querySelectorAll<HTMLSelectElement>('[data-grade]').forEach((sel) => sel.addEventListener('change', () => {
      const k = sel.dataset.grade as 'tradition'
      const v = sel.value === '' ? base?.school?.[k] : Number(sel.value)
      set({ grades: { ...this.edit.school?.grades, [k]: v } })
    }))
  }

  // ------------------------------------------------------------------ Colours
  // Uniforms: 0 and 1 the palette's two halves (home first on the page), 2+ the alternate jerseys
  // (SNES, Sean 2026-11-27: up to 3 more, each in a row of its own with its own logos beside it;
  // the colour picker runs down the right of every row).
  private alternates(): AlternateJersey[] { return this.edit.alternates ?? [] }
  private uniformColours(s: number): number[] { return s < 2 ? this.team.palette.slice(s * 16, s * 16 + 16) : this.alternates()[s - 2]?.palette.slice() ?? [] }
  private uniformName(s: number): string { return s < 2 ? `${this.halfName(s)} uniform` : this.alternates()[s - 2]?.name || `Alternate ${s - 1}` }
  private setUniform(s: number, colours: number[]) {
    if (s < 2) return this.setStrip(s, colours)
    const alts = this.alternates().slice(); alts[s - 2] = { ...alts[s - 2], palette: colours }
    this.change({ ...this.edit, alternates: alts })
  }
  private setAlternates(alts: AlternateJersey[], notice?: string) {
    const next: TeamEdit = { ...this.edit, alternates: alts }
    if (!alts.length) delete next.alternates
    this.change(next, notice)
  }

  // A jersey from a team look file (Sean 2026-11-27: import a classic uniform once): pick the look
  // (if the file has several), then one of its jerseys (its two uniforms and any alternates). An
  // alternate can bring that jersey's logos along too.
  private async jerseyFromLook(s: number, sheet: Indexed) {
    const file = await this.pickLooksFile()
    if (!file?.looks.length) return
    const looks = file.looks.filter((l) => l.palette?.length >= 32)
    if (!looks.length) { await tell('That file has no uniforms in it.'); return }
    const dlg = document.createElement('dialog'); dlg.className = 'look-jersey-dialog'
    const target = s < 2 ? `the ${this.halfName(s).toLowerCase()} uniform` : this.uniformName(s)
    let at = 0
    const jerseys = (l: TeamLook) => [
      { name: 'First uniform', colours: l.palette.slice(0, 16), logo: l.logo, ice: l.centreIce ? { rgba: l.centreIce } : undefined },
      { name: 'Second uniform', colours: l.palette.slice(16, 32), logo: l.logo, ice: l.centreIce ? { rgba: l.centreIce } : undefined },
      ...(l.alternates ?? []).map((a) => ({ name: a.name, colours: a.palette, logo: a.logo ?? l.logo, ice: a.centreIce ? { alt: a } : l.centreIce ? { rgba: l.centreIce } : undefined })),
    ]
    const render = () => {
      const l = looks[at]
      dlg.innerHTML = `<h3>A jersey from ${esc(file.name)}, for ${esc(target)}</h3>
        ${looks.length > 1 ? `<p><label>Look <select data-look>${looks.map((x, i) => `<option value="${i}"${i === at ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label></p>` : `<p class="note">${esc(l.name)}</p>`}
        <div class="lj-grid">${jerseys(l).map((j, i) => `<button class="lj-pick" data-j="${i}"><canvas class="px"></canvas><span>${esc(j.name)}</span></button>`).join('')}</div>
        ${s >= 2 ? '<p><label><input type="checkbox" data-logos checked> Use its logos for this jersey too</label></p>' : ''}
        <p><button data-cancel>Cancel</button></p>`
      dlg.querySelectorAll<HTMLElement>('[data-j]').forEach((b) => paint(b.querySelector('canvas')!, sheet, jerseys(l)[Number(b.dataset.j)].colours, 2, true))
      dlg.querySelector<HTMLSelectElement>('[data-look]')?.addEventListener('change', (e) => { at = Number((e.target as HTMLSelectElement).value); render() })
      dlg.querySelector('[data-cancel]')!.addEventListener('click', () => dlg.close())
      dlg.querySelectorAll<HTMLElement>('[data-j]').forEach((b) => b.addEventListener('click', () => {
        const j = jerseys(l)[Number(b.dataset.j)], withLogos = !!dlg.querySelector<HTMLInputElement>('[data-logos]')?.checked
        dlg.close()
        if (s < 2) { this.setUniform(s, j.colours.slice()); return }
        const alts = this.alternates().slice(), x: AlternateJersey = { ...alts[s - 2], palette: j.colours.slice() }
        if (withLogos) {
          if (j.logo) x.logo = j.logo
          const rom = this.romBytes(), p = this.snesBase()
          if (j.ice && 'alt' in j.ice && j.ice.alt) { x.centreIce = j.ice.alt.centreIce; x.centreIceColours = j.ice.alt.centreIceColours }
          else if (j.ice && 'rgba' in j.ice && j.ice.rgba && rom && p) {
            try {
              const c = j.ice.rgba, made = centreIceFrom(rom, p, this.snesSlot, c.rgba, c.width, c.height)
              x.centreIce = made.picture
              if (made.colours) x.centreIceColours = made.colours; else delete x.centreIceColours
            } catch { /* its centre ice won't fit this place: the team's own stays */ }
          }
        }
        alts[s - 2] = x
        this.setAlternates(alts, `${x.name}: ${j.name.toLowerCase()} from ${l.name}${withLogos ? ', with its logos' : ''}.`)
      }))
    }
    render()
    document.body.appendChild(dlg)
    dlg.addEventListener('close', () => dlg.remove())
    dlg.showModal()
  }

  private async coloursPage(body: HTMLElement) {
    const snes = this.game.platform === 'snes'
    const labels = snes ? SNES_LABELS : STRIP_LABELS
    const groups = snes ? SNES_GROUPS : STRIP_GROUPS
    const alts = snes ? this.alternates() : []
    const colour = (s: number, i: number, short: string) => `<div class="te-colour${i === this.selected[s] ? ' on' : ''}" data-slot="${i}">
      <span class="te-swatch" style="background:${hex(this.uniformColours(s)[i])}" title="${esc(labels[i])}"></span><span>${esc(short)}</span></div>`
    const order = this.homeHalf === 0 ? [0, 1] : [1, 0]   // the home uniform first
    const uniformBox = (s: number, row: number, col: number) => `<div class="box te-strip" data-strip="${s}" style="grid-row:${row};grid-column:${col}">
      ${s < 2 ? `<h3>${esc(this.uniformName(s))}</h3>` : `<h3><input class="te-alt-name" data-alt-name="${s - 2}" value="${esc(this.uniformName(s))}" maxlength="24" title="This jersey's name"></h3>`}
      <div class="te-strip-row">
        <div class="te-skater"><canvas class="px" data-skater></canvas><div class="note" data-hover>Click ${snes ? 'a player' : 'the skater'} to pick a colour.</div></div>
        <div class="te-groups">${groups.map(([name, slots]) => `<div class="te-group"><div class="te-group-name">${esc(name)}</div>${slots.map(([i, short]) => colour(s, i, short)).join('')}</div>`).join('')}</div>
      </div>
      ${s < 2 ? `<p><button data-copy="${1 - s}">Copy from ${this.halfName(1 - s).toLowerCase()}</button><button data-from-look>From a look...</button>
      ${this.resetButton(`${this.halfName(s).toLowerCase()} colours`, !!this.edit.palette && this.edit.palette.slice(s * 16, s * 16 + 16).some((w, i) => w !== this.original.palette[s * 16 + i]),
        () => this.setStrip(s, this.original.palette.slice(s * 16, s * 16 + 16)))}</p>`
        : `<p><button data-copy="${order[0]}">Copy from home</button><button data-copy="${order[1]}">Copy from away</button><button data-from-look>From a look...</button><button data-remove-alt="${s - 2}">Remove this jersey</button></p>`}
      </div>`
    // An alternate's own logos: a menu logo and a centre ice logo, used when it's worn.
    const altLogos = (k: number, row: number) => {
      const a = alts[k]
      return `<div class="box te-alt-logos" data-alt-logos="${k}" style="grid-row:${row};grid-column:2">
        <h3>${esc(a.name || `Alternate ${k + 1}`)}: logos</h3>
        <p class="note">Menu logos can display any colors. Center ice logos rely on the team's uniform colors because of game engine limitations.</p>
        <div class="te-pictures">
          <div class="te-picture" data-alt-pic="logo"><strong>Menu logo</strong>
            <div class="te-pic">${a.logo ? '<canvas class="px"></canvas>' : '<span class="note">The team\'s own</span>'}</div>
            <p><label class="button small">Import...<input type="file" accept="image/*,.svg" hidden data-alt-import="logo"></label> <button class="small${this.altDraw?.k === k && this.altDraw.kind === 'logo' ? ' on' : ''}" data-alt-draw="logo">Draw...</button>${a.logo ? ' <button class="small" data-alt-clear="logo">Use the team\'s</button>' : ''}</p></div>
          <div class="te-picture" data-alt-pic="ice"><strong>Centre ice logo</strong>
            <div class="te-pic">${a.centreIce ? '<canvas class="px"></canvas>' : '<span class="note">The team\'s own</span>'}</div>
            <p><label class="button small">Import...<input type="file" accept="image/*,.svg" hidden data-alt-import="ice"></label> <button class="small${this.altDraw?.k === k && this.altDraw.kind === 'ice' ? ' on' : ''}" data-alt-draw="ice">Draw...</button> <button class="small" data-alt-match="ice" title="The team's centre ice logo, matched to this jersey's colours">Match colours</button></p></div>
          <div class="te-picture te-alt-banner"><strong>Banner colours</strong>
            <div class="te-pic"><canvas class="px" data-alt-banner-pic></canvas></div>
            <div class="te-colours te-quick">${(['top', 'bottom', 'frame'] as const).map((q) => `<div class="te-colour${this.altBanner === q && this.altBannerK === k ? ' on' : ''}" data-alt-quick="${q}"><span class="te-swatch"></span><span>${q[0].toUpperCase() + q.slice(1)}</span></div>`).join('')}</div>
            <p>${a.bannerColours ? '<button class="small" data-alt-clear="banner">Use the team\'s</button>' : '<span class="note">The team\'s own</span>'}</p></div>
        </div>${this.altDraw?.k === k ? '<div data-alt-draw-host></div>' : ''}</div>`
    }
    const rows = 1 + alts.length + (snes && alts.length < MAX_ALTERNATES ? 1 : 0)
    body.innerHTML = `<div class="te-strips">${uniformBox(order[0], 1, 1)}${uniformBox(order[1], 1, 2)}
      ${alts.map((_, k) => uniformBox(k + 2, k + 2, 1) + altLogos(k, k + 2)).join('')}
      ${snes && alts.length < MAX_ALTERNATES ? `<div class="te-add-alt" style="grid-row:${alts.length + 2};grid-column:1 / span 2"><button id="te-add-alt">Add a jersey</button> <span class="note">Up to ${MAX_ALTERNATES} alternates (5 jerseys). Pick who wears what before each game you play or watch.</span></div>` : ''}
      <div class="box te-colour-picker" style="grid-row:1 / span ${rows};grid-column:3"><div data-picker></div></div></div>`
    const rom = this.romBytes()
    const strip = snes ? (rom ? snesSpriteSheet(rom) : { width: 1, height: 1, pixels: new Uint8Array(1) }) : await template('strip')
    body.querySelectorAll<HTMLElement>('[data-strip]').forEach((box) => {
      const s = Number(box.dataset.strip)
      let colours = this.uniformColours(s)
      const skater = box.querySelector<HTMLCanvasElement>('[data-skater]')!
      const draw = () => paint(skater, strip, colours, 3, snes)
      draw()
      const slotAt = (e: MouseEvent) => {
        const r = skater.getBoundingClientRect()
        const x = Math.floor(((e.clientX - r.left) / r.width) * strip.width), y = Math.floor(((e.clientY - r.top) / r.height) * strip.height)
        return strip.pixels[y * strip.width + x]
      }
      const hover = box.querySelector<HTMLElement>('[data-hover]')!
      skater.addEventListener('mousemove', (e) => { const i = slotAt(e); hover.textContent = i === undefined || (snes && i === 0) ? '' : labels[i] })
      skater.addEventListener('mouseleave', () => { hover.textContent = 'Click the skater to pick a colour.' })
      // The one picker beside every uniform, for the colour picked on a player or in a list.
      const pick = (i: number) => {
        this.selected[s] = i
        this.pickingStrip = s
        // One thing at a time in the picker: a jersey colour, not an alternate's banner too.
        this.altBannerK = -1
        body.querySelectorAll<HTMLElement>('[data-alt-quick]').forEach((x) => x.classList.remove('on'))
        body.querySelectorAll<HTMLElement>('[data-strip] .te-colour').forEach((c) => c.classList.toggle('on', Number(c.closest<HTMLElement>('[data-strip]')!.dataset.strip) === s && Number(c.dataset.slot) === i))
        const swatch = box.querySelector<HTMLElement>(`.te-colour[data-slot="${i}"] .te-swatch`)!
        colourPicker(body.querySelector<HTMLElement>('[data-picker]')!, {
          title: `${s < 2 ? this.halfName(s) : this.uniformName(s)}: ${labels[i]}`, word: colours[i], format: FMT, used: this.usedColours(),
          onInput: (w) => { colours = colours.slice(); colours[i] = w; swatch.style.background = hex(w); draw() },
          onPick: (w) => { const next = colours.slice(); next[i] = w; this.setUniform(s, next) },
        })
      }
      if (s === this.pickingStrip) pick(this.selected[s] ?? 12)
      skater.addEventListener('click', (e) => { const i = slotAt(e); if (i !== undefined && !(snes && i === 0)) pick(i) })
      box.querySelectorAll<HTMLElement>('.te-colour').forEach((row) => row.addEventListener('click', () => pick(Number(row.dataset.slot))))
      box.querySelectorAll<HTMLButtonElement>('[data-copy]').forEach((b) => b.addEventListener('click', () => this.setUniform(s, this.uniformColours(Number(b.dataset.copy)))))
      box.querySelector('[data-from-look]')?.addEventListener('click', () => void this.jerseyFromLook(s, strip))
    })
    if (this.altBannerK < 0 && !body.querySelector(`[data-strip="${this.pickingStrip}"]`)) { this.pickingStrip = order[0]; body.querySelector<HTMLElement>(`[data-strip="${order[0]}"] .te-colour[data-slot="${this.selected[order[0]]}"]`)?.click() }
    if (!snes) return
    // Alternates: add, name, remove, and their logos.
    body.querySelector('#te-add-alt')?.addEventListener('click', () => {
      const next = [...alts, { name: `Alternate ${alts.length + 1}`, palette: this.uniformColours(order[0]) }]
      this.pickingStrip = next.length + 1
      this.setAlternates(next, 'Jersey added: a copy of the home uniform to change.')
    })
    body.querySelectorAll<HTMLInputElement>('[data-alt-name]').forEach((inp) => inp.addEventListener('change', () => {
      const k = Number(inp.dataset.altName), next = alts.slice(); next[k] = { ...next[k], name: inp.value.trim() || `Alternate ${k + 1}` }; this.setAlternates(next)
    }))
    body.querySelectorAll<HTMLButtonElement>('[data-remove-alt]').forEach((b) => b.addEventListener('click', () => {
      const k = Number(b.dataset.removeAlt)
      this.pickingStrip = order[0]; this.altBannerK = -1
      this.setAlternates(alts.filter((_, i) => i !== k), `${alts[k].name} removed.`)
    }))
    const p = this.snesBase()
    body.querySelectorAll<HTMLElement>('[data-alt-logos]').forEach((box) => {
      const k = Number(box.dataset.altLogos), a = alts[k]
      const logoCanvas = box.querySelector<HTMLCanvasElement>('[data-alt-pic="logo"] canvas')
      if (logoCanvas && a.logo) paint(logoCanvas, a.logo.picture, a.logo.palette, 2)
      const iceCanvas = box.querySelector<HTMLCanvasElement>('[data-alt-pic="ice"] canvas')
      if (iceCanvas && a.centreIce && rom && p) {
        try {
          const like = snesCentreIce(rom, p.teams.length, NO_SNES_PICTURE_EDITS, this.snesSlot)
          const pal = like.palette.slice()
          const own = a.centreIceJersey ? jerseyIceColours(a.palette) : a.centreIceColours
          if (like.ownColours && own?.length === 16) { const row = like.rows[0]; for (let i = 1; i < 16; i++) pal[row * 16 + i] = own[i] }
          paint(iceCanvas, a.centreIce, pal, 2)
        } catch { /* not readable */ }
      }
      box.querySelectorAll<HTMLButtonElement>('[data-alt-clear]').forEach((b) => b.addEventListener('click', () => {
        const next = alts.slice(), x = { ...next[k] }
        if (b.dataset.altClear === 'logo') delete x.logo; else if (b.dataset.altClear === 'banner') delete x.bannerColours; else { delete x.centreIce; delete x.centreIceColours; delete x.centreIceJersey }
        next[k] = x; this.setAlternates(next)
      }))
      // Banner colours for this jersey's games (Sean 2026-11-27): top, bottom and frame, the shades made from them.
      const block0 = (() => { try { return a.bannerColours ?? this.edit.bannerColours ?? (p ? snesBlockColours(p, this.snesSlot) : null) } catch { return null } })()
      const bannerCanvas = box.querySelector<HTMLCanvasElement>('[data-alt-banner-pic]')
      if (block0 && rom && bannerCanvas) {
        let colours = block0.slice()
        const at = { top: SNES_BLOCK_KEPT + 5, bottom: SNES_BLOCK_KEPT + 6, frame: 15 }
        const drawBanner = () => { const made = snesBlockPicture(rom, colours, this.edit.bannerText ?? this.team.placeName ?? ''); if (made) paint(bannerCanvas, made.picture, made.palette, 2) }
        const swatches = () => box.querySelectorAll<HTMLElement>('[data-alt-quick]').forEach((r) => { r.querySelector<HTMLElement>('.te-swatch')!.style.background = hex(colours[at[r.dataset.altQuick as 'top']]) })
        drawBanner(); swatches()
        box.querySelectorAll<HTMLElement>('[data-alt-quick]').forEach((r) => r.addEventListener('click', () => {
          const q = r.dataset.altQuick as 'top' | 'bottom' | 'frame'
          this.altBanner = q; this.altBannerK = k; this.pickingStrip = -1
          body.querySelectorAll<HTMLElement>('[data-alt-quick]').forEach((x) => x.classList.toggle('on', x === r))
          body.querySelectorAll<HTMLElement>('[data-strip] .te-colour').forEach((c) => c.classList.remove('on'))
          const shaded = (w: number) => q === 'frame' ? Object.assign(colours.slice(), { 15: w }) : shadedBanner(colours, q === 'top' ? w : colours[at.top], q === 'bottom' ? w : colours[at.bottom], colours[15])
          colourPicker(body.querySelector<HTMLElement>('[data-picker]')!, {
            title: `${a.name}: banner ${q}`, word: colours[at[q]], format: FMT, used: this.usedColours(),
            onInput: (w) => { colours = shaded(w); drawBanner(); swatches() },
            onPick: (w) => { const next = alts.slice(); next[k] = { ...next[k], bannerColours: shaded(w) }; this.setAlternates(next) },
          })
        }))
        if (this.altBannerK === k) box.querySelector<HTMLElement>(`[data-alt-quick="${this.altBanner}"]`)?.click()
      }
      // Match colours (Sean 2026-11-27): the team's centre ice logo, put through the import's colour
      // matching into this jersey's colours, to see what they do to it (and to start again).
      box.querySelector('[data-alt-match]')?.addEventListener('click', () => {
        if (!rom || !p) return
        try {
          const slot = this.snesSlot
          const edits: SnesPictureEdits = { logos: {}, centreIce: this.edit.snesCentreIce ? { [slot]: this.edit.snesCentreIce } : {} }
          const like = snesCentreIce(rom, p.teams.length, edits, slot), pal = like.palette.slice(), row = like.rows[0]
          const own = like.ownColours ? (this.edit.snesCentreIceJersey ? jerseyIceColours(this.team.palette, this.logoHalf) : this.edit.snesCentreIceColours) : undefined
          if (own?.length === 16) for (let i = 1; i < 16; i++) pal[row * 16 + i] = own[i]
          const { width, height, pixels } = like.picture, rgba = new Uint8Array(width * height * 4)
          pixels.forEach((px, i) => { if (px) rgba.set([...colorRgb(pal[px], SNES_COLORS), 255], i * 4) })
          const made = centreIceFrom(rom, p, slot, rgba, width, height, like.ownColours ? a.palette : undefined)
          const next = alts.slice(), x: AlternateJersey = { ...next[k], centreIce: made.picture }
          if (like.ownColours) { x.centreIceJersey = true; x.centreIceColours = jerseyIceColours(a.palette) } else { delete x.centreIceJersey; delete x.centreIceColours }
          next[k] = x
          this.setAlternates(next, `${a.name}: the team's centre ice logo in ${like.ownColours ? 'its' : "the rink's"} colours.`)
        } catch (err) { this.notice = err instanceof Error ? err.message : String(err); this.render() }
      })
      // Drawing this jersey's logos.
      box.querySelectorAll<HTMLButtonElement>('[data-alt-draw]').forEach((b) => b.addEventListener('click', () => {
        const kind = b.dataset.altDraw as 'logo' | 'ice'
        this.altDraw = this.altDraw?.k === k && this.altDraw.kind === kind ? null : { k, kind }; this.render()
      }))
      const host = box.querySelector<HTMLElement>('[data-alt-draw-host]')
      if (host && this.altDraw && rom && p) {
        const FIFTEEN = Array.from({ length: 15 }, (_, i) => i + 1), count = p.teams.length, slot = this.snesSlot
        const close = () => { this.altDraw = null; this.render() }
        const edits: SnesPictureEdits = { logos: this.edit.snesLogo ? { [slot]: this.edit.snesLogo } : {}, centreIce: this.edit.snesCentreIce ? { [slot]: this.edit.snesCentreIce } : {} }
        try {
          if (this.altDraw.kind === 'logo') {
            const start = a.logo ?? snesLogo(rom, count, edits, slot)
            mountPixelEditor(host, {
              title: `${a.name}: menu logo`, picture: start.picture, palette: start.palette, colours: FIFTEEN, editable: FIFTEEN,
              note: 'In 15 colours of its own; pick one to paint with, or to change it.',
              limit: (pic) => { const t = snesLogoTiles(pic); return !t ? { text: 'The logo is empty; it needs at least one pixel.', over: true } : t.tiles <= t.most ? { text: `Uses ${t.tiles} of the ${t.most} squares a logo may have.`, over: false } : { text: `That was taken back: it would use ${t.tiles} squares of the ${t.most} a logo may have.`, over: true } },
              onKeep: (picture, palette) => { const next = alts.slice(); next[k] = { ...next[k], logo: { picture, palette } }; this.altDraw = null; this.setAlternates(next, `${a.name}: menu logo drawn.`) },
              onCancel: close,
            })
          } else {
            const like = snesCentreIce(rom, count, edits, slot), most = snesCentreIceMostSquares(rom, count)
            const palette = like.palette.slice(), row = like.rows[0]
            // What it starts from: this jersey's centre ice, else the team's, in its colours now.
            const own = like.ownColours ? (a.centreIce ? (a.centreIceJersey ? jerseyIceColours(a.palette) : a.centreIceColours) : (this.edit.snesCentreIceJersey ? jerseyIceColours(this.team.palette) : this.edit.snesCentreIceColours)) : undefined
            if (own?.length === 16) for (let i = 1; i < 16; i++) palette[row * 16 + i] = own[i]
            let picture = a.centreIce ?? like.picture, pal = palette, colours = like.rows.flatMap((r) => FIFTEEN.map((c) => r * 16 + c))
            // Where the place has centre ice colours of its own: only this jersey's colours (Sean
            // 2026-11-27), each pixel first matched to the nearest of them.
            if (like.ownColours) {
              const { width, height, pixels } = picture, rgba = new Uint8Array(width * height * 4)
              pixels.forEach((px, i) => { if (px) rgba.set([...colorRgb(palette[px], SNES_COLORS), 255], i * 4) })
              const made = centreIceFrom(rom, p, slot, rgba, width, height, a.palette)
              picture = made.picture; pal = made.palette
              colours = jerseyIceSlots(a.palette).map((c) => row * 16 + c)
            }
            const rgb = () => pal.map((w) => colorRgb(w, SNES_COLORS))
            mountPixelEditor(host, {
              title: `${a.name}: centre ice logo`, picture, palette: pal, colours, editable: [],
              note: like.ownColours ? `In ${a.name}'s colours only, so it matches the jersey. Change them in its colour list.` : "In the rink's centre ice colours. Each 8x8 square uses one row of colours.",
              afterStroke: like.rows.length > 1 && !like.ownColours ? (pic, pts, c) => squaresInBestRow(pic, rgb(), like.rows, pts, c === 0 ? undefined : c >> 4) : undefined,
              tidy: like.rows.length > 1 && !like.ownColours ? (pic) => squaresInBestRow(pic, rgb(), like.rows) : undefined,
              limit: (pic) => { const { squares } = snesCentreIceSquares(pic, most); return squares <= most ? { text: `Uses ${squares} of the ${most} squares it may have.`, over: false } : { text: `That was taken back: it would use ${squares} squares of the ${most} it may have.`, over: true } },
              onKeep: (drawn) => {
                const next = alts.slice(), x: AlternateJersey = { ...next[k], centreIce: drawn }
                if (like.ownColours) { x.centreIceJersey = true; x.centreIceColours = jerseyIceColours(a.palette) } else { delete x.centreIceJersey; delete x.centreIceColours }
                next[k] = x; this.altDraw = null; this.setAlternates(next, `${a.name}: centre ice logo drawn.`)
              },
              onCancel: close,
            })
          }
        } catch (err) { host.innerHTML = `<p class="note">${esc(err instanceof Error ? err.message : String(err))}</p>` }
      }
      box.querySelectorAll<HTMLInputElement>('[data-alt-import]').forEach((input) => input.addEventListener('change', async () => {
        const file = input.files?.[0]; input.value = ''
        if (!file || !rom || !p) return
        const kind = input.dataset.altImport
        try {
          const raw = await readLogoSource(file)
          const src = logoSource(raw.rgba, raw.width, raw.height, 15)
          const next = alts.slice(), x = { ...next[k] }
          if (kind === 'logo') {
            const exact = raw.width === LOGO_SIZE && raw.height === LOGO_SIZE
            const made = exact ? { ...snesLogoFromImage(raw.rgba, raw.width, raw.height), size: LOGO_SIZE } : menuLogoFrom(src)
            x.logo = { picture: made.picture, palette: made.palette }
          } else {
            const like = snesCentreIce(rom, p.teams.length, NO_SNES_PICTURE_EDITS, this.snesSlot), w = like.picture.width, h = like.picture.height
            const rgba = raw.width === w && raw.height === h ? raw.rgba : shrinkLogo(src, w, h)
            // In its own colours where the place has them (not tied to any uniform), else the rink's.
            const made = centreIceFrom(rom, p, this.snesSlot, rgba, w, h)
            x.centreIce = made.picture; delete x.centreIceJersey
            if (made.colours) x.centreIceColours = made.colours; else delete x.centreIceColours
          }
          next[k] = x
          this.setAlternates(next, `${x.name}: ${kind === 'logo' ? 'menu' : 'centre ice'} logo imported.`)
        } catch (err) { this.notice = `${file.name}: ${err instanceof Error ? err.message : String(err)}`; this.render() }
      }))
    })
  }

  // The uniforms' colours (home, then away), to pick again in any picker.
  private usedColours(): { label: string; word: number }[] {
    const snes = this.game.platform === 'snes'
    const groups = snes ? SNES_GROUPS : STRIP_GROUPS
    const which = [...(this.homeHalf === 0 ? [0, 1] : [1, 0]), ...(snes ? this.alternates().map((_, k) => k + 2) : [])]
    return which.flatMap((s) => groups.flatMap(([, slots]) => slots.map(([i, name]) => ({ label: `${s < 2 ? this.halfName(s) : this.uniformName(s)}: ${name}`, word: this.uniformColours(s)[i] }))))
  }

  private setStrip(s: number, colours: number[]) {
    const next = this.team.palette.slice()
    next.splice(s * 16, 16, ...colours)
    const same = next.every((w, i) => w === this.original.palette[i])
    // The home uniform stays where it is, whatever the new colours' brightness (Sean 2026-11-27).
    const pinned = { homeHalf: this.homeHalf }
    this.change(same ? { ...this.without('palette'), ...pinned } : { ...this.edit, palette: next, ...pinned })
  }

  // ------------------------------------------------------------------ Songs
  private songsPage(body: HTMLElement) {
    const rom = this.romBytes()
    const list = genesisSongs(this.game)
    if (!rom || !list) { body.innerHTML = '<div class="box"><p class="note">The organ songs need the ROM.</p></div>'; return }
    const own = (n: number) => readTeamSongs(rom, this.f().baseLeague.teams.length)?.[n] ?? readTeamSongs(rom, 28)?.[n]
    const leagueSongs = (Array.isArray(this.original.songs) && this.original.songs.length === 6 ? this.original.songs : null) ?? own(this.index) ?? Array(6).fill(RANDOM_SONG)
    const songs = this.edit.songs ?? leagueSongs
    body.innerHTML = `<div class="box"><h3>Organ songs</h3>
      <p class="note">The organ plays these in the team's home games. <b>Random</b> plays one of the game's random songs. <b>Play</b> gives a rough idea of a song: the console's organ sounds different.</p>
      <table class="te-songs"><tbody>${SONG_SLOTS.map((label, slot) => `<tr><td>${esc(label)}</td><td>
        <select data-song="${slot}"><option value="${RANDOM_SONG}"${songs[slot] === RANDOM_SONG ? ' selected' : ''}>Random</option>
        ${list.numbers.map((n) => `<option value="${n}"${songs[slot] === n ? ' selected' : ''}>${esc(songName(n, rom, list))}</option>`).join('')}</select>
        <button class="small" data-play="${slot}"${songs[slot] === RANDOM_SONG ? ' disabled' : ''}>${playing?.slot === slot ? 'Stop' : 'Play'}</button></td></tr>`).join('')}</tbody></table>
      <p>${this.resetButton('songs', !!this.edit.songs, () => { stopSong(); this.change(this.without('songs'), 'Songs put back.') })}</p></div>`
    body.querySelectorAll<HTMLSelectElement>('[data-song]').forEach((sel) => sel.addEventListener('change', () => {
      stopSong()
      const next = songs.slice(); next[Number(sel.dataset.song)] = Number(sel.value)
      this.change(next.every((v, i) => v === leagueSongs[i]) ? this.without('songs') : { ...this.edit, songs: next })
    }))
    body.querySelectorAll<HTMLButtonElement>('[data-play]').forEach((b) => b.addEventListener('click', () => {
      const slot = Number(b.dataset.play)
      if (playing?.slot === slot) { stopSong(); this.render(); return }
      stopSong()
      const events = list.read(rom, songs[slot])?.events
      if (!events) return
      playing = { slot, playback: playSong(events, () => { if (playing?.slot === slot) { playing = null; if (this.part === 'songs') this.render() } }) }
      this.render()
    }))
  }

  // ------------------------------------------------------------------ SNES
  private snesBaseProject: { rom: Uint8Array; p: RomProject } | null = null
  // The base ROM, opened: where each team's look (logos, centre ice, banner colours) is kept, in the
  // place its league entry names (league.look).
  private snesBase(): RomProject | null {
    const rom = this.romBytes()
    if (!rom) return null
    if (this.snesBaseProject?.rom !== rom) this.snesBaseProject = { rom, p: openRom(rom) }
    return this.snesBaseProject.p
  }
  private get snesSlot(): number {
    const look = (this.original as { league?: { look?: number } }).league?.look
    return look ?? this.index
  }

  private snesSongsPage(body: HTMLElement) {
    const rom = this.romBytes()
    if (!rom) { body.innerHTML = '<div class="box"><p class="note">The organ songs need the ROM.</p></div>'; return }
    const choices = snesSongChoices(rom)
    const leagueSongs = (this.original.snesSongs?.length === 6 ? this.original.snesSongs : null) ?? Array(6).fill(SNES_RANDOM_SONG)
    const songs = this.edit.songs ?? leagueSongs
    body.innerHTML = `<div class="box"><h3>Organ songs</h3>
      <p class="note">The organ plays these in the team's home games. <b>Random</b> plays one of the game's random songs. <b>Play</b> plays a song as the SNES does.</p>
      <table class="te-songs"><tbody>${SNES_SONG_SLOTS.map((label, slot) => `<tr><td>${esc(label)}</td><td>
        <select data-song="${slot}"><option value="${SNES_RANDOM_SONG}"${songs[slot] === SNES_RANDOM_SONG ? ' selected' : ''}>Random</option>
        ${choices.map((c) => `<option value="${c.pointer}"${songs[slot] === c.pointer ? ' selected' : ''}>${esc(c.name)}</option>`).join('')}</select>
        <button class="small" data-play="${slot}"${songs[slot] === SNES_RANDOM_SONG ? ' disabled' : ''}>${playing?.slot === slot ? 'Stop' : 'Play'}</button></td></tr>`).join('')}</tbody></table>
      <p>${this.resetButton('songs', !!this.edit.songs, () => { stopSong(); this.change(this.without('songs'), 'Songs put back.') })}</p></div>`
    body.querySelectorAll<HTMLSelectElement>('[data-song]').forEach((sel) => sel.addEventListener('change', () => {
      stopSong()
      const next = songs.slice(); next[Number(sel.dataset.song)] = Number(sel.value)
      this.change(next.every((v, i) => v === leagueSongs[i]) ? this.without('songs') : { ...this.edit, songs: next })
    }))
    body.querySelectorAll<HTMLButtonElement>('[data-play]').forEach((b) => b.addEventListener('click', () => {
      const slot = Number(b.dataset.play)
      if (playing?.slot === slot) { stopSong(); this.render(); return }
      stopSong()
      const sound = snesMusicSound(rom, songs[slot], 'game')
      if (!sound) { this.notice = 'That song could not be played here.'; return }
      playing = { slot, playback: playSnesSound(sound, () => { if (playing?.slot === slot) { playing = null; if (this.part === 'songs') this.render() } }) }
      this.render()
    }))
  }

  private async snesLogosPage(body: HTMLElement) {
    const p = this.snesBase(), rom = this.romBytes()
    if (!p || !rom) { body.innerHTML = '<div class="box"><p class="note">The logos and banners need the ROM.</p></div>'; return }
    const slot = this.snesSlot, count = p.teams.length
    const edits: SnesPictureEdits = {
      logos: this.edit.snesLogo ? { [slot]: this.edit.snesLogo } : {},
      centreIce: this.edit.snesCentreIce ? { [slot]: this.edit.snesCentreIce } : {},
    }
    let logo: { picture: Picture; palette: number[] } | null = null, ice: ReturnType<typeof snesCentreIce> | null = null
    try { logo = snesLogo(rom, count, edits, slot) } catch { /* not readable in this ROM */ }
    try { ice = snesCentreIce(rom, count, edits, slot) } catch { /* not readable in this ROM */ }
    // A team look's own centre ice colours.
    const iceOwn = this.edit.snesCentreIceJersey ? [0, ...this.jersey().slice(1, 16)] : this.edit.snesCentreIceColours
    if (ice?.ownColours && iceOwn?.length === 16) { const row = ice.rows[0]; for (let i = 1; i < 16; i++) ice.palette[row * 16 + i] = iceOwn[i] }
    const block = this.edit.bannerColours?.length === 16 ? this.edit.bannerColours : snesBlockColours(p, slot)
    const name = this.lettering ?? this.team.placeName ?? ''
    const shared = ice ? snesCentreIceSharedWith(rom, count, slot) : []
    const score = this.snesScoreNow(p, slot)
    const fileName = (kind: string) => `${this.team.names[0]}_${this.team.names[2]}_${kind}.png`.replace(/[^A-Za-z0-9_.]+/g, '_')
    body.innerHTML = `${this.pngBox()}<div class="box"><h3>Logos</h3>
      <p class="note">Export a logo, change it in an image editor and import it again, or import any picture: it is fitted to the logo's size and its colours matched to what the game allows. See-through areas stay see-through.</p>
      ${this.notice ? `<p class="note">${esc(this.notice)}</p>` : ''}
      <div class="te-pictures">
        ${logo ? `<div class="te-picture" data-snes="logo"><strong>Team logo</strong> <span class="note">${LOGO_SIZE}x${LOGO_SIZE}${this.edit.snesLogo ? ' - edited' : ''}</span>
          <div class="te-pic"><canvas class="px"></canvas></div>
          <p><button class="small" data-export>Export PNG</button> <label class="button small">Import...<input type="file" accept="image/*,.svg" hidden data-import></label> <button class="small${this.snesDraw === 'logo' ? ' on' : ''}" data-draw-snes="logo">Draw...</button>
          ${this.resetButton('logo', !!this.edit.snesLogo, () => this.change(this.without('snesLogo'), 'Logo put back.'))}</p>
          <p class="note">Up to 15 colours of its own: an image with more is matched to its 15 most used.</p></div>` : ''}
        ${ice ? `<div class="te-picture" data-snes="ice"><strong>Centre ice logo</strong> <span class="note">${ice.picture.width}x${ice.picture.height}${this.edit.snesCentreIce ? ' - edited' : ''}</span>
          <div class="te-pic"><canvas class="px"></canvas></div>
          <p><button class="small" data-export>Export PNG</button> <label class="button small">Import...<input type="file" accept="image/*,.svg" hidden data-import></label> <button class="small${this.snesDraw === 'ice' ? ' on' : ''}" data-draw-snes="ice">Draw...</button>
          ${this.resetButton('centre ice logo', !!this.edit.snesCentreIce, () => { const e = this.without('snesCentreIce'); delete e.snesCentreIceColours; delete e.snesCentreIceJersey; this.change(e, 'Centre ice logo put back.') })}</p>
          <p class="note">${ice.ownColours ? `Drawn on the home team's ice in the ${this.logoUniform}'s colours (it changes with them)` : "Drawn on the home team's ice in the rink's colours"}, faded as if seen through the ice.${shared.length ? ' The ROM shares this logo with another team; your change is this team\'s alone.' : ''}</p></div>` : ''}
      </div>${this.snesDraw === 'logo' || this.snesDraw === 'ice' ? '<div id="te-snes-draw"></div>' : ''}</div>
      ${score ? this.snesScoreBox(score) : ''}
      ${logo || ice || score ? this.snesCrestBox(!!logo, !!ice, !!score) : ''}
      ${block ? `<div class="box"><h3>Banner</h3>
        <p class="note">The team's name banner on the game's menus: its name, in the game's block letters, on a block of its own colours.</p>
        <p><label>Banner name <input id="te-snes-name" class="wide-input" value="${esc(name)}"></label> <button id="te-snes-name-use">Use this name</button></p>
        <p class="note" id="te-snes-name-note"></p>
        <div class="te-pic"><canvas class="px" id="te-snes-banner"></canvas></div>
        <h3>Banner colours</h3>
        <p class="note">Pick the lightest colour of each layer: the top's (fill 6) and the bottom's (fill 7). Their shades are made from them, as the game's banners have them.</p>
        <div class="te-colours te-quick">${[['top', 'Top', block[SNES_BLOCK_KEPT + 5]], ['bottom', 'Bottom', block[SNES_BLOCK_KEPT + 6]], ['frame', 'Frame', block[15]]].map(([k, label, w]) =>
          `<div class="te-colour${this.bannerQuick === k ? ' on' : ''}" data-quick="${k}"><span class="te-swatch" style="background:${hex(w as number)}"></span><span>${label}</span></div>`).join('')}</div>
        <details class="te-shades"${this.bannerQuick ? '' : ' open'}><summary>Change each shade</summary>
        <div class="te-colours te-block">${block.slice(SNES_BLOCK_KEPT).map((w, k) => { const i = k + SNES_BLOCK_KEPT; return `<div class="te-colour${i === this.stripe + SNES_BLOCK_KEPT ? ' on' : ''}" data-block="${i}"><span class="te-swatch" style="background:${hex(w)}"></span><span>${i === 15 ? 'Frame' : `Fill ${i - 1}`}</span></div>` }).join('')}</div>
        </details>
        <div id="te-block-picker"></div>
        <p>${this.resetButton('banner', !!this.edit.bannerColours || this.edit.bannerText !== undefined, () => { const e = this.without('bannerColours'); delete e.bannerText; this.lettering = null; this.change(e, 'Banner put back.') })}</p></div>` : ''}`

    // Logos.
    const wire = (kind: 'logo' | 'ice', pic: Picture, palette: number[], scale: number) => {
      const box = body.querySelector<HTMLElement>(`[data-snes="${kind}"]`)
      if (!box) return
      paint(box.querySelector('canvas')!, pic, palette, scale)
      box.querySelector('[data-export]')!.addEventListener('click', async () => download(await pictureToPng(pic, palette), fileName(kind === 'logo' ? 'logo' : 'centre_ice')))
      box.querySelector<HTMLInputElement>('[data-import]')!.addEventListener('change', async (e) => {
        const input = e.target as HTMLInputElement, file = input.files?.[0]; input.value = ''
        if (!file) return
        try {
          // Shrunk keeping the picture's own colours (logo-scale.ts); an exported logo, already the
          // right size, comes back as it is.
          const raw = await readLogoSource(file)
          const exact = raw.width === pic.width && raw.height === pic.height
          const src = logoSource(raw.rgba, raw.width, raw.height, 15)
          if (kind === 'logo') {
            const made = exact ? { ...snesLogoFromImage(raw.rgba, raw.width, raw.height), size: pic.width } : menuLogoFrom(src)
            this.change({ ...this.edit, snesLogo: { picture: made.picture, palette: made.palette } }, `Logo imported${exact ? '' : `, shrunk to ${made.size}x${made.size} in its own ${src.colours.length} colours`}.`)
          } else {
            const rgba = exact ? raw.rgba : shrinkLogo(src, pic.width, pic.height)
            const made = centreIceFrom(rom, p, slot, rgba, pic.width, pic.height, this.jersey())
            this.change({ ...this.edit, ...iceEdit(made) }, `Centre ice logo imported${exact ? '' : ', shrunk'}${made.jersey ? `, in the ${this.logoUniform}'s colours` : ''}.`)
          }
        } catch (err) { this.notice = `${file.name}: ${err instanceof Error ? err.message : String(err)}`; this.render() }
      })
    }
    if (logo) wire('logo', logo.picture, logo.palette, 3)
    if (ice) wire('ice', ice.picture, ice.palette, 3)
    this.wirePng(body, p, slot, score)
    this.wireSnesDraw(body, p, slot, logo, ice, score)
    if (score) this.wireSnesScore(body, p, slot, score)
    if (logo || ice || score) this.wireSnesCrest(body, ice, p, slot)

    // Banner: the name, lettered as the game letters it, and the block's colours.
    if (!block) return
    let colours = block.slice()
    const nameInput = body.querySelector<HTMLInputElement>('#te-snes-name')!
    const drawBanner = () => {
      const words = nameInput.value
      const problem = snesBannerNameProblem(words)
      const note = body.querySelector<HTMLElement>('#te-snes-name-note')!
      note.className = problem?.level === 'problem' ? 'error' : 'note'
      note.textContent = problem ? `The banner name ${problem.message}` : ''
      body.querySelector<HTMLButtonElement>('#te-snes-name-use')!.disabled = problem?.level === 'problem' || words === (this.team.placeName ?? '')
      const made = snesBlockPicture(rom, colours, words)
      if (made) paint(body.querySelector<HTMLCanvasElement>('#te-snes-banner')!, made.picture, made.palette, 3)
    }
    drawBanner()
    nameInput.addEventListener('input', () => { this.lettering = nameInput.value; drawBanner() })
    body.querySelector('#te-snes-name-use')!.addEventListener('click', () => {
      const words = nameInput.value
      this.lettering = null
      this.change(words === (this.original.placeName ?? '') ? (() => { const e = { ...this.edit }; delete e.bannerText; return e })() : { ...this.edit, bannerText: words }, `The banner now reads ${words}.`)
    })
    const rows = body.querySelectorAll<HTMLElement>('[data-block]')
    const quick = body.querySelectorAll<HTMLElement>('[data-quick]')
    // Quick colours: the top's and bottom's lightest and the frame; the shades follow.
    const pickQuick = (k: 'top' | 'bottom' | 'frame') => {
      this.bannerQuick = k
      quick.forEach((r) => r.classList.toggle('on', r.dataset.quick === k))
      rows.forEach((r) => r.classList.remove('on'))
      const at = { top: SNES_BLOCK_KEPT + 5, bottom: SNES_BLOCK_KEPT + 6, frame: 15 }
      const swatch = body.querySelector<HTMLElement>(`[data-quick="${k}"] .te-swatch`)!
      const shaded = (w: number) => {
        const top = k === 'top' ? w : colours[at.top], bottom = k === 'bottom' ? w : colours[at.bottom], frame = k === 'frame' ? w : colours[15]
        return k === 'frame' ? Object.assign(colours.slice(), { 15: w }) : shadedBanner(colours, top, bottom, frame)
      }
      colourPicker(body.querySelector<HTMLElement>('#te-block-picker')!, {
        title: { top: 'Top (fill 6, the lightest)', bottom: 'Bottom (fill 7, the lightest)', frame: 'Frame' }[k], word: colours[at[k]], format: FMT, used: this.usedColours(),
        onInput: (w) => {
          colours = shaded(w); swatch.style.background = hex(w)
          rows.forEach((r) => { r.querySelector<HTMLElement>('.te-swatch')!.style.background = hex(colours[Number(r.dataset.block)]) })
          drawBanner()
        },
        onPick: (w) => this.change({ ...this.edit, bannerColours: shaded(w) }),
      })
    }
    quick.forEach((r) => r.addEventListener('click', () => pickQuick(r.dataset.quick as 'top' | 'bottom' | 'frame')))
    const pickBlock = (i: number) => {
      this.stripe = i - SNES_BLOCK_KEPT
      this.bannerQuick = null
      quick.forEach((r) => r.classList.remove('on'))
      rows.forEach((r) => r.classList.toggle('on', Number(r.dataset.block) === i))
      const row = body.querySelector<HTMLElement>(`[data-block="${i}"] .te-swatch`)!
      colourPicker(body.querySelector<HTMLElement>('#te-block-picker')!, {
        title: i === 15 ? 'Frame' : `Fill ${i - 1}`, word: colours[i], format: FMT, used: this.usedColours(),
        onInput: (w) => { colours = colours.slice(); colours[i] = w; row.style.background = hex(w); drawBanner() },
        onPick: (w) => { const next = colours.slice(); next[i] = w; this.change({ ...this.edit, bannerColours: next }) },
      })
    }
    rows.forEach((r) => r.addEventListener('click', () => pickBlock(Number(r.dataset.block))))
    if (this.bannerQuick) pickQuick(this.bannerQuick)
    else pickBlock(Math.min(15, Math.max(SNES_BLOCK_KEPT, this.stripe + SNES_BLOCK_KEPT)))
  }

  // ------------------------------------------------------------------ Logos & banners
  private async previewProject(): Promise<RomProject | null> {
    const rom = this.romBytes()
    if (!rom) return null
    if (this.baseFor !== rom) { this.base = previewBase(rom); this.baseFor = rom; this.previewOf = '' }
    const league = this.f().league
    const of = `${this.key}|${JSON.stringify(this.edit, (_, v) => (v instanceof Uint8Array ? v.length + ':' + v.slice(0, 64).join() + v.slice(-64).join() : v))}`
    if (this.previewOf !== of || !this.preview) {
      this.preview = await teamPreview(this.base!, league, this.index, this.decode)
      this.previewOf = of
    }
    return this.preview
  }

  private async logosPage(body: HTMLElement) {
    body.innerHTML = '<div class="box"><p class="note">Drawing the pictures...</p></div>'
    let p: RomProject | null
    try { p = await this.previewProject() } catch (e) { body.innerHTML = `<div class="box"><p class="error">${esc((e as Error).message)}</p></div>`; return }
    if (!p) { body.innerHTML = '<div class="box"><p class="note">The logos and banners need the ROM.</p></div>'; return }
    if (this.part !== 'logos' || !body.isConnected) return
    const kinds = pictureKinds(p).filter((k) => pictureEditable(p!, k))
    const edits = this.edit.pictures ?? {}
    const note = (k: PictureKind) => ({
      rinkLogo: 'Drawn in the home uniform colours, so it can only use those 16.',
      menuLogo: 'White, black and nine colours of its own, taken from the image you import.',
      menuBanner: 'Its stripes take the menu banner colours below.',
      visitorBanner: 'Its stripes take the menu banner colours below.',
      gameBanner: 'Shown during play, in colours every team shares.',
      pauseBanner: 'Shown when the game is paused, in colours every team shares.',
    } as Record<PictureKind, string>)[k] ?? ''
    const crestKinds = kinds.filter((k) => k === 'rinkLogo' || k === 'menuLogo')
    const letterable = kinds.filter((k) => { const b = BANNER_KINDS[k]; return b && bannerKindsSupported(p!).includes(b) })
    const text = this.lettering ?? bannerTextOf(this.f().league, this.index)
    const stripes = this.edit.bannerColours ?? [menuPalette(p, 0)[1], menuPalette(p, 0)[2]]
    body.innerHTML = `<div class="box"><h3>Logos and banners</h3>
      <p class="note">Import an image: it is fitted to the picture's size, its colours are matched to the nearest the game allows, and see-through areas stay see-through. For the sharpest result, export a picture, change it in an image editor at the same size, and import it again.</p>
      ${this.notice ? `<p class="note">${esc(this.notice)}</p>` : ''}
      <div class="te-pictures">${kinds.map((k) => { const { picture } = currentPicture(p!, 0, k); return `<div class="te-picture" data-kind="${k}">
        <strong>${esc(pictureTitle(p!, k))}</strong> <span class="note">${picture.width}x${picture.height}${edits[k] === 'letter' ? ' - lettered' : edits[k] === 'crest' ? ' - default logo' : edits[k] ? ' - edited' : ''}</span>
        <div class="te-pic"><canvas class="px"></canvas></div>
        <p><button class="small" data-export>Export PNG</button> <label class="button small">Import...<input type="file" accept="image/*,.svg" hidden data-import></label>
        <button class="small${this.drawing?.kind === k ? ' on' : ''}" data-draw>Draw...</button>
        ${this.resetButton('picture', k in edits, () => { const e = { ...this.edit, pictures: { ...edits } }; delete e.pictures![k]; this.drawing = null; this.change(e, `${pictureTitle(p!, k)} put back.`) })}</p>
        <p class="note">${note(k)}</p></div>` }).join('')}</div>
      <div id="te-draw"></div></div>
      ${crestKinds.length ? this.crestBox(p, crestKinds) : ''}
      ${letterable.length ? `<div class="box"><h3>Banner lettering</h3>
        <p class="note">Letters the banners with whatever you type, in NHL 94's own banner lettering, over the menu banner colours. The season's standings and schedules show this too.</p>
        <p><input id="te-letters" class="wide-input" value="${esc(text)}"> <button id="te-letter">Use for ${letterable.length > 1 ? `all ${letterable.length} banners` : 'the banner'}</button></p>
        <div class="te-pic"><canvas class="px" id="te-letter-preview"></canvas></div><p class="note" id="te-letter-note"></p></div>` : ''}
      <div class="box"><h3>Menu banner colours</h3>
        <div class="te-colours te-stripes">${['Top stripe', 'Bottom stripe'].map((l, i) => `<div class="te-colour${i === this.stripe ? ' on' : ''}" data-stripe="${i}"><span class="te-swatch" style="background:${hex(stripes[i])}"></span><span>${l}</span></div>`).join('')}</div>
        <div id="te-stripe-picker"></div>
        <p>${this.resetButton('banner colours', !!this.edit.bannerColours, () => this.change(this.without('bannerColours'), 'Banner colours put back.'))}</p></div>`

    // Each picture: shown, exported, imported, drawn.
    body.querySelectorAll<HTMLElement>('.te-picture').forEach((box) => {
      const kind = box.dataset.kind as PictureKind
      const { picture, palette: own } = currentPicture(p!, 0, kind)
      const palette = kind === 'menuBanner' || kind === 'visitorBanner' ? withBannerInk(own) : own
      paint(box.querySelector('canvas')!, picture, palette, kind === 'rinkLogo' ? 4 : 3)
      const file = `${this.team.names[0]}_${this.team.names[2]}_${kind}.png`.replace(/[^A-Za-z0-9_.]+/g, '_')
      box.querySelector('[data-export]')!.addEventListener('click', async () => download(await pictureToPng(picture, palette), file))
      box.querySelector<HTMLInputElement>('[data-import]')!.addEventListener('change', async (e) => {
        const input = e.target as HTMLInputElement, f = input.files?.[0]; input.value = ''
        if (f) await this.importPicture(p!, kind, f)
      })
      box.querySelector('[data-draw]')!.addEventListener('click', () => {
        this.drawing = this.drawing?.kind === kind ? null
          : { kind, pic: { ...picture, pixels: picture.pixels.slice() }, palette, colour: paintableColours(kind, p!)[0], undo: [] }
        this.render()
      })
    })
    if (this.drawing && kinds.includes(this.drawing.kind)) this.drawEditor(body.querySelector('#te-draw')!, p)

    if (crestKinds.length) this.wireCrest(body, p, crestKinds)

    // Lettering.
    const letters = body.querySelector<HTMLInputElement>('#te-letters')
    if (letters) {
      const show = () => {
        const words = clean(letters.value).toUpperCase()
        const m = measureLettering(words)
        const out = body.querySelector<HTMLElement>('#te-letter-note')!
        out.className = m.tooWide > 0 ? 'error' : 'note'
        out.textContent = m.tooWide > 0 ? `That is ${m.tooWide} pixels too wide for a banner. Try a shorter form of the name.`
          : m.text === '' ? 'Type the words to put on the banner.' : `${m.width} of 82 pixels wide.${m.dropped ? ` There is no lettering for ${[...m.dropped].join(' ')}, so it is left out.` : ''}`
        const ok = m.text !== '' && m.tooWide <= 0
        body.querySelector<HTMLButtonElement>('#te-letter')!.disabled = !ok
        const c = body.querySelector<HTMLCanvasElement>('#te-letter-preview')!
        if (ok) { try { paint(c, letterBanner(p!, 'menu', 0, words), withBannerInk(bannerPalette(p!, 'menu', 0)), 3) } catch { /* none */ } }
      }
      letters.addEventListener('input', () => { this.lettering = letters.value; show() })
      show()
      body.querySelector('#te-letter')!.addEventListener('click', () => {
        const words = clean(letters.value).toUpperCase()
        const pictures = { ...(this.edit.pictures ?? {}) }
        for (const k of letterable) pictures[k] = 'letter'
        this.lettering = null; this.drawing = null
        this.change({ ...this.edit, bannerText: words, pictures }, `The banners now read ${words}.`)
      })
    }

    // Stripe colours.
    const stripeRows = body.querySelectorAll<HTMLElement>('[data-stripe]')
    const pickStripe = (i: number) => {
      this.stripe = i
      stripeRows.forEach((r) => r.classList.toggle('on', Number(r.dataset.stripe) === i))
      colourPicker(body.querySelector<HTMLElement>('#te-stripe-picker')!, {
        title: ['Top stripe', 'Bottom stripe'][i], word: stripes[i],
        onInput: (w) => { stripeRows[i].querySelector<HTMLElement>('.te-swatch')!.style.background = hex(w) },
        onPick: (w) => { const next = stripes.slice(); next[i] = w; this.change({ ...this.edit, bannerColours: next }) },
      })
    }
    stripeRows.forEach((r) => r.addEventListener('click', () => pickStripe(Number(r.dataset.stripe))))
    pickStripe(this.stripe)
  }

  // ------------------------------------------------------------------ default logo
  // ------------------------------------------------------------------ SNES score logo
  // The small logo in the score box during play (24 by 16, the logo in the top 13 rows, on the box's
  // black with a white ring, 10 colours of its own), as NOSE4Web edits it; or the team's three
  // letters instead, as the original game prints them.
  private snesScoreNow(p: RomProject, slot: number): { picture: Picture; palette: number[] } | 'letters' | null {
    if (!snesScoreLogosSupported(p)) return null
    return this.scoreShown() ? this.scoreLogoOf(p, slot) ?? 'letters' : 'letters'
  }
  // Whether the team's score logo is shown: the league's switch, or the team turned on; 'letters' off.
  private scoreShown(): boolean {
    if (this.edit.snesScoreLogo === 'letters') return false
    return this.f().scoreLogos || !!this.edit.snesScoreLogoOn
  }
  // The team's score logo, shown or not: its own, else its place's in the ROM (not an added team's:
  // that place's logo is another team's).
  private scoreLogoOf(p: RomProject, slot: number): { picture: Picture; palette: number[] } | null {
    if (this.edit.snesScoreLogo && this.edit.snesScoreLogo !== 'letters') return this.edit.snesScoreLogo
    if ((this.team as { league?: { borrowed?: boolean } }).league?.borrowed) return null
    try { return snesScoreLogo(p, slot) } catch { return null }
  }
  // An edit with the team's score logo on (and, given, the logo).
  private scoreOn(made?: { picture: Picture; palette: number[] }, base: TeamEdit = this.edit): TeamEdit {
    const next: TeamEdit = { ...base }
    if (made) next.snesScoreLogo = made; else if (next.snesScoreLogo === 'letters') delete next.snesScoreLogo
    if (this.f().scoreLogos) delete next.snesScoreLogoOn; else next.snesScoreLogoOn = true
    return next
  }
  private scoreOff(): TeamEdit {
    const next: TeamEdit = { ...this.edit }
    delete next.snesScoreLogoOn
    if (this.f().scoreLogos) next.snesScoreLogo = 'letters'; else if (next.snesScoreLogo === 'letters') delete next.snesScoreLogo
    return next
  }
  private snesScoreBox(score: { picture: Picture; palette: number[] } | 'letters'): string {
    const edited = !!this.edit.snesScoreLogo && this.edit.snesScoreLogo !== 'letters'
    const letters = esc(this.team.names[1] ?? '')
    const all = this.f().scoreLogos
    const head = `<strong>Score logo</strong> <span class="note">${SCORE_LOGO.width}x${SCORE_LOGO.height}${edited ? ' - edited' : ''}</span>`
    const master = `<div class="te-score-switch"><label class="check"><input type="checkbox" data-score-all${all ? ' checked' : ''}> <b>Score box logos for every team</b></label>
      <span class="note">${all ? "On: every team shows its logo in the score box, unless it's set to show its letters." : "Off: every team shows its letters in the score box. Turn a team's logo back on below."}</span></div>`
    const note = `<p class="note">The small logo in the score box during play: ${SCORE_LOGO.width} by ${SCORE_LOGO.height} pixels, the logo in the top ${SCORE_LOGO_ROWS} rows, on the box's black with a white ring, in up to 10 colours of its own.</p>`
    if (score === 'letters') {
      return `<div class="box" data-snes-score>${master}${head}${note}
        <p class="note">${this.team.names[0] ?? 'This team'} shows ${letters ? `its letters, <strong>${letters}</strong>` : 'its letters'}.</p>
        <p><button data-score-on>Show its score logo</button> ${edited ? this.resetButton('score logo', edited, () => this.change(this.without('snesScoreLogo'), 'Score logo put back.')) : ''}</p></div>`
    }
    const used = new Set(score.picture.pixels)
    const own = Array.from({ length: 16 - SCORE_FIRST_OWN }, (_, k) => SCORE_FIRST_OWN + k).filter((i) => used.has(i))
    return `<div class="box" data-snes-score>${master}${head}${note}
      <div class="te-score">
        <div class="te-pic te-score-pic"><canvas class="px"></canvas></div>
        <div>
          <p><button class="small" data-score-export>Export PNG</button> <label class="button small">Import...<input type="file" accept="image/*,.svg" hidden data-score-import></label>
          <button class="small" data-score-make>Make from the team logo</button>
          <button class="small${this.snesDraw === 'score' ? ' on' : ''}" data-draw-snes="score">Draw...</button>
          <button class="small" data-score-letters>Show ${letters || 'its letters'} instead</button>
          ${this.resetButton('score logo', edited, () => this.change(this.without('snesScoreLogo'), 'Score logo put back.'))}</p>
          ${own.length ? `<div class="te-colours te-score-colours">${own.map((i, k) => `<div class="te-colour" data-score-colour="${i}"><span class="te-swatch" style="background:${hex(score.palette[i])}"></span><span>Colour ${k + 1}</span></div>`).join('')}</div>` : ''}
          <div id="te-score-picker"></div>
        </div>
      </div>${this.snesDraw === 'score' ? '<div id="te-score-draw"></div>' : ''}</div>`
  }
  private wireSnesScore(body: HTMLElement, p: RomProject, slot: number, score: { picture: Picture; palette: number[] } | 'letters') {
    const box = body.querySelector<HTMLElement>('[data-snes-score]')
    if (!box) return
    const save = (made: { picture: Picture; palette: number[] }, notice: string) => this.change(this.scoreOn(made), notice)
    const fromTeamLogo = () => {
      const pics = { logos: this.edit.snesLogo ? { [slot]: this.edit.snesLogo } : {}, centreIce: {} }
      return scoreLogoFromTeamLogo({ ...p, snesPictures: pics }, slot)
    }
    box.querySelector<HTMLInputElement>('[data-score-all]')!.addEventListener('change', (e) => {
      const on = (e.target as HTMLInputElement).checked
      this.f().setScoreLogos(on)
      this.notice = on ? 'Score box logos are on for every team.' : 'Score box logos are off: every team shows its letters, except teams turned on.'
      this.changed(); this.render()
    })
    box.querySelector('[data-score-on]')?.addEventListener('click', () => {
      try {
        const has = this.scoreLogoOf(p, slot)
        this.change(this.scoreOn(has ? undefined : fromTeamLogo()), has ? 'Its score logo is shown.' : 'Score logo made from the team logo, and shown.')
      } catch (e) { this.notice = `Score logo: ${(e as Error).message}`; this.render() }
    })
    box.querySelector('[data-score-make]')?.addEventListener('click', () => {
      try { save(fromTeamLogo(), 'Score logo made from the team logo.') } catch (e) { this.notice = `Score logo: ${(e as Error).message}`; this.render() }
    })
    if (score === 'letters') return
    paint(box.querySelector('canvas')!, score.picture, score.palette, 5, false)
    box.querySelector('[data-score-letters]')!.addEventListener('click', () => this.change(this.scoreOff(), `The score box now shows ${this.team.names[1] || "the team's letters"}.`))
    box.querySelector('[data-score-export]')!.addEventListener('click', async () =>
      download(await pictureToPng(score.picture, score.palette), `${this.team.names[0]}_${this.team.names[2]}_score_logo.png`.replace(/[^A-Za-z0-9_.]+/g, '_')))
    box.querySelector<HTMLInputElement>('[data-score-import]')!.addEventListener('change', async (e) => {
      const input = e.target as HTMLInputElement, file = input.files?.[0]; input.value = ''
      if (!file) return
      try {
        // An exported score logo (24x16) keeps its 13 rows; anything else is shrunk into them keeping
        // its own colours (logo-scale.ts).
        const read = await readImage(file, SCORE_LOGO.width, SCORE_LOGO.height)
        let image: { rgba: Uint8Array | Uint8ClampedArray; width: number; height: number } = read.image, fitted = ''
        if (read.from !== `${SCORE_LOGO.width}x${SCORE_LOGO.height}`) {
          const raw = await readLogoSource(file)
          image = { rgba: shrinkLogo(logoSource(raw.rgba, raw.width, raw.height, 10), SCORE_LOGO.width, SCORE_LOGO_ROWS), width: SCORE_LOGO.width, height: SCORE_LOGO_ROWS }
          fitted = `, shrunk from ${read.from} in its own colours`
        }
        const made = scoreFromImage(image.rgba, image.width, image.height, score)
        const merged = made.colorsFound > 10 ? ` It had ${made.colorsFound} colours; the rest were matched to the nearest of 10.` : ''
        save({ picture: made.picture, palette: made.palette }, `Score logo imported${fitted}.${merged}`)
      } catch (err) { this.notice = `${file.name}: ${err instanceof Error ? err.message : String(err)}`; this.render() }
    })
    let palette = score.palette.slice()
    const canvas = box.querySelector<HTMLCanvasElement>('canvas')!
    const rows = box.querySelectorAll<HTMLElement>('[data-score-colour]')
    rows.forEach((r) => r.addEventListener('click', () => {
      const i = Number(r.dataset.scoreColour)
      rows.forEach((x) => x.classList.toggle('on', x === r))
      colourPicker(box.querySelector<HTMLElement>('#te-score-picker')!, {
        title: r.textContent ?? 'Colour', word: palette[i], format: FMT,
        onInput: (w) => { palette = palette.slice(); palette[i] = w; r.querySelector<HTMLElement>('.te-swatch')!.style.background = hex(w); paint(canvas, score.picture, palette, 5, false) },
        onPick: (w) => { const next = palette.slice(); next[i] = w; save({ picture: score.picture, palette: next }, '') },
      })
    }))
  }

  // ------------------------------------------------------------------ SNES default logo
  // The Genesis's default logo (a crest: ring, inside, letter and a stripe under it), each part one of
  // the home strip's colours; made into the SNES logo and centre-ice logo by NOSE4Web's imports.
  private snesCrestStyle(): CrestStyle {
    return this.crest ??= { ...(this.edit.crest ?? defaultSnesCrest(this.team.palette, this.team.names[0] ?? '')) }
  }
  private snesCrestBox(logo: boolean, ice: boolean, score: boolean): string {
    const style = this.snesCrestStyle(), home = this.team.palette.slice(0, 16)
    const slots = SNES_GROUPS.flatMap(([, list]) => list)
    const pick = (part: 'ring' | 'fill' | 'letter' | 'stripe', label: string) => {
      const value = style[part]
      const options = slots.map(([i, name]) => `<option value="${i}"${value === i ? ' selected' : ''}>${esc(name)}</option>`).join('')
      return `<label class="te-crest-pick"><span>${label}</span><span class="te-swatch" style="background:${value === null ? 'transparent' : hex(home[value])}"></span>
        <select data-crest="${part}">${part === 'stripe' ? `<option value=""${value === null ? ' selected' : ''}>None</option>` : ''}${options}</select></label>`
    }
    return `<div class="box"><h3>Default logo</h3>
      <p class="note">A crest in the ${this.logoUniform}'s colours: a ring, its inside, one or two letters, and a stripe under them. Pick a colour for each part, then use it for the team's logos.</p>
      <div class="te-crest">
        <div class="te-crest-picks">
          <label class="te-crest-pick"><span>Letters</span><input id="te-crest-text" maxlength="2" value="${esc(style.text)}" title="One letter or two"></label>
          ${pick('ring', 'Ring')}${pick('fill', 'Inside')}${pick('letter', 'Letters')}${pick('stripe', 'Stripe')}
        </div>
        ${logo ? `<div><div class="te-pic"><canvas class="px" data-snes-crest="logo"></canvas></div><div class="note">Team logo</div></div>` : ''}
        ${ice ? `<div><div class="te-pic"><canvas class="px" data-snes-crest="ice"></canvas></div><div class="note">Centre ice logo</div></div>` : ''}
        ${score ? `<div><div class="te-pic te-score-pic"><canvas class="px" data-snes-crest="score"></canvas></div><div class="note">Score logo</div></div>` : ''}
      </div>
      <p>${logo ? '<button data-snes-crest-use="logo">Use for the team logo</button> ' : ''}${ice ? '<button data-snes-crest-use="ice">Use for the centre ice logo</button> ' : ''}${score ? '<button data-snes-crest-use="score">Use for the score logo</button> ' : ''}${[logo, ice, score].filter(Boolean).length > 1 ? '<button data-snes-crest-use="all">Use for all</button> ' : ''}
      <button class="small" data-crest-default>Default colours</button></p></div>`
  }
  private wireSnesCrest(body: HTMLElement, ice: { picture: Picture } | null, p: RomProject, slot: number) {
    const home = this.team.palette.slice(0, 16)
    const size = { logo: { w: LOGO_SIZE, h: LOGO_SIZE }, ice: ice ? { w: ice.picture.width, h: ice.picture.height } : null, score: { w: SCORE_LOGO.width, h: SCORE_LOGO_ROWS } }
    const image = (kind: 'logo' | 'ice' | 'score') => { const z = size[kind]!; return placeholderLogo(z.w, z.h, home, this.snesCrestStyle(), false, SNES_COLORS) }
    // The score logo: the crest drawn at its size, on the box's black with a white ring, as the game's are.
    // One letter: a round crest, as tall as the logo, in the middle; two letters: as wide as the box.
    const scoreOf = () => {
      const W = SCORE_LOGO.width, H = SCORE_LOGO_ROWS
      const w = [...this.snesCrestStyle().text].length > 1 ? W : H + 2
      // No room for the stripe in 13 rows: the letters alone.
      const img = placeholderLogo(w, H, home, { ...this.snesCrestStyle(), stripe: null }, false, SNES_COLORS)
      const rgba = new Uint8Array(W * H * 4), left = Math.floor((W - w) / 2)
      for (let y = 0; y < H; y++) rgba.set(img.rgba.subarray(y * w * 4, (y + 1) * w * 4), (y * W + left) * 4)
      return scoreFromImage(rgba, W, H, this.snesScoreNow(p, slot))
    }
    const draw = () => {
      for (const kind of ['logo', 'ice', 'score'] as const) {
        const c = body.querySelector<HTMLCanvasElement>(`[data-snes-crest="${kind}"]`)
        if (!c) continue
        if (kind === 'score') { const s = scoreOf(); paint(c, s.picture, s.palette, 5, false); continue }
        const img = image(kind)
        c.width = img.width; c.height = img.height; c.style.width = `${img.width * 3}px`; c.style.height = `${img.height * 3}px`
        const g = c.getContext('2d')!; const d = g.createImageData(img.width, img.height); d.data.set(img.rgba); g.putImageData(d, 0, 0)
      }
    }
    draw()
    body.querySelectorAll<HTMLSelectElement>('[data-crest]').forEach((sel) => sel.addEventListener('change', () => {
      const part = sel.dataset.crest as 'ring' | 'fill' | 'letter' | 'stripe'
      ;(this.snesCrestStyle() as unknown as Record<string, number | null>)[part] = sel.value === '' ? null : Number(sel.value)
      sel.parentElement!.querySelector<HTMLElement>('.te-swatch')!.style.background = sel.value === '' ? 'transparent' : hex(home[Number(sel.value)])
      draw()
    }))
    const text = body.querySelector<HTMLInputElement>('#te-crest-text')!
    text.addEventListener('input', () => { const t = text.value.replace(/[^A-Za-z0-9?]/g, '').toUpperCase().slice(0, 2); if (t) { this.snesCrestStyle().text = t; draw() } })
    body.querySelector('[data-crest-default]')!.addEventListener('click', () => {
      this.crest = { ...defaultSnesCrest(this.team.palette, this.team.names[0] ?? ''), text: this.snesCrestStyle().text }
      this.render()
    })
    body.querySelectorAll<HTMLButtonElement>('[data-snes-crest-use]').forEach((b) => b.addEventListener('click', () => {
      const which = b.dataset.snesCrestUse!
      const next: TeamEdit = { ...this.edit, crest: { ...this.snesCrestStyle() } }
      try {
        if (which === 'logo' || which === 'all') {
          const img = image('logo'); const made = snesLogoFromImage(img.rgba, img.width, img.height)
          next.snesLogo = { picture: made.picture, palette: made.palette }
        }
        if (which === 'score' || which === 'all') { const s = scoreOf(); Object.assign(next, this.scoreOn({ picture: s.picture, palette: s.palette }, next)) }
        if ((which === 'ice' || which === 'all') && ice) {
          const img = image('ice'); Object.assign(next, iceEdit(centreIceFrom(this.romBytes()!, p, slot, img.rgba, img.width, img.height, home)))
        }
      } catch (e) { this.notice = (e as Error).message; this.render(); return }
      this.crest = null
      const what = { logo: 'team logo', ice: 'centre ice logo', score: 'score logo', all: 'team logo, centre ice logo and score logo' }[which]
      this.change(next, `The default logo is now the ${what}.`)
    }))
  }

  private crestStyle(): CrestStyle {
    return this.crest ??= { ...(this.edit.crest ?? defaultCrest(this.team.palette, this.team.names[0] ?? '')) }
  }

  private crestBox(p: RomProject, kinds: PictureKind[]): string {
    const style = this.crestStyle()
    const home = this.team.palette.slice(0, 16)
    const pick = (part: 'ring' | 'fill' | 'letter' | 'stripe', label: string) => {
      const value = style[part]
      const options = STRIP_ORDER.map((i) => `<option value="${i}"${value === i ? ' selected' : ''} style="background:${hex(home[i])};color:${colorRgb(home[i]).reduce((a, b) => a + b) > 380 ? '#000' : '#fff'}">${esc(STRIP_LABELS[i])}</option>`).join('')
      return `<label class="te-crest-pick"><span>${label}</span><span class="te-swatch" style="background:${value === null ? 'transparent' : hex(home[value])}"></span>
        <select data-crest="${part}">${part === 'stripe' ? `<option value=""${value === null ? ' selected' : ''}>None</option>` : ''}${options}</select></label>`
    }
    const used = kinds.filter((k) => this.edit.pictures?.[k] === 'crest')
    return `<div class="box"><h3>Default logo</h3>
      <p class="note">A crest in the home uniform colours: a ring, its inside, a letter, and a stripe under the letter. Each part takes one of the home colours, so the centre-ice logo can use it too.${used.length ? ` In use for the ${used.map((k) => pictureTitle(p, k).toLowerCase()).join(' and ')}.` : ''}</p>
      <div class="te-crest">
        <div class="te-crest-picks">
          <label class="te-crest-pick"><span>Letter</span><input id="te-crest-text" maxlength="1" value="${esc(style.text)}"></label>
          ${pick('ring', 'Ring')}${pick('fill', 'Inside')}${pick('letter', 'Letter colour')}${pick('stripe', 'Stripe')}
        </div>
        ${kinds.map((k) => `<div><div class="te-pic"><canvas class="px" data-crest-preview="${k}"></canvas></div><div class="note">${esc(pictureTitle(p, k))}</div></div>`).join('')}
      </div>
      <p>${kinds.map((k) => `<button data-crest-use="${k}">Use for the ${esc(pictureTitle(p, k).toLowerCase())}</button>`).join(' ')}
      ${kinds.length > 1 ? `<button data-crest-use="all">Use for both</button>` : ''}
      <button class="small" data-crest-default>Default colours</button></p></div>`
  }

  private wireCrest(body: HTMLElement, p: RomProject, kinds: PictureKind[]) {
    const home = this.team.palette.slice(0, 16)
    const draw = () => {
      const style = this.crestStyle()
      for (const k of kinds) {
        const { picture } = currentPicture(p, 0, k)
        const img = placeholderLogo(picture.width, picture.height, home, style, k === 'menuLogo')
        const c = body.querySelector<HTMLCanvasElement>(`[data-crest-preview="${k}"]`)!
        c.width = img.width; c.height = img.height; c.style.width = `${img.width * 3}px`; c.style.height = `${img.height * 3}px`
        const g = c.getContext('2d')!; const d = g.createImageData(img.width, img.height); d.data.set(img.rgba); g.putImageData(d, 0, 0)
      }
    }
    draw()
    body.querySelectorAll<HTMLSelectElement>('[data-crest]').forEach((sel) => sel.addEventListener('change', () => {
      const part = sel.dataset.crest as 'ring' | 'fill' | 'letter' | 'stripe'
      const style = this.crestStyle()
      ;(style as any)[part] = sel.value === '' ? null : Number(sel.value)
      const sw = sel.parentElement!.querySelector<HTMLElement>('.te-swatch')!
      sw.style.background = sel.value === '' ? 'transparent' : hex(home[Number(sel.value)])
      draw()
    }))
    const text = body.querySelector<HTMLInputElement>('#te-crest-text')!
    text.addEventListener('input', () => { const t = clean(text.value).toUpperCase(); if (t) { this.crestStyle().text = t; draw() } })
    body.querySelector('[data-crest-default]')!.addEventListener('click', () => {
      const d = defaultCrest(this.team.palette, this.team.names[0] ?? '')
      this.crest = { ...d, text: this.crestStyle().text }
      this.render()
    })
    body.querySelectorAll<HTMLButtonElement>('[data-crest-use]').forEach((b) => b.addEventListener('click', () => {
      const which = b.dataset.crestUse === 'all' ? kinds : [b.dataset.crestUse as PictureKind]
      const pictures = { ...(this.edit.pictures ?? {}) }
      for (const k of which) pictures[k] = 'crest'
      const crest = { ...this.crestStyle() }
      this.crest = null; this.drawing = null
      this.change({ ...this.edit, crest, pictures }, `The default logo is now the ${which.map((k) => pictureTitle(p, k).toLowerCase()).join(' and ')}.`)
    }))
  }

  private async importPicture(p: RomProject, kind: PictureKind, file: File) {
    try {
      const size = currentPicture(p, 0, kind).picture
      const { image, resized, from } = await readImage(file, size.width, size.height)
      let q = p
      if (BANNER_KINDS[kind] === 'menu' || BANNER_KINDS[kind] === 'visitor') {
        // As the game builder does: the image's own stripes (just inside its frame) go in as the
        // banner colours for the import, so they land on the stripes.
        const px = (x: number, y: number) => { const o = (y * image.width + x) * 4; return '#' + [0, 1, 2].map((k) => image.rgba[o + k].toString(16).padStart(2, '0')).join('') }
        if (image.width > 3 && image.height > 9) {
          const pal = menuPalette(q, 0).slice(); pal[1] = nearestColorWord(px(3, 4)); pal[2] = nearestColorWord(px(3, image.height - 5))
          q = { ...q, graphics: { ...q.graphics, menuPalettes: { ...q.graphics.menuPalettes, 0: pal } } }
        }
      }
      const done = withPictureFromImage(q, 0, kind, image)
      const after = { ...q, graphics: done.graphics }
      const { picture, palette } = currentPicture(after, 0, kind)
      const png = await pictureToPng(picture, palette)
      this.drawing = null
      this.change({ ...this.edit, pictures: { ...(this.edit.pictures ?? {}), [kind]: png } }, `${pictureTitle(p, kind)} imported${resized ? `, fitted from ${from} to ${size.width}x${size.height}` : ''}.${done.note ? ' ' + done.note : ''}`)
    } catch (e) {
      this.notice = `${file.name}: ${e instanceof Error ? e.message : String(e)}`
      this.render()
    }
  }

  // A pixel editor: click or drag to paint in one of the colours the picture may use.
  private drawEditor(host: HTMLElement, p: RomProject) {
    const d = this.drawing!
    const allowed = paintableColours(d.kind, p).filter((i) => i < d.palette.length)
    const scale = Math.max(4, Math.min(12, Math.floor(640 / d.pic.width)))
    host.innerHTML = `<h3>Drawing the ${esc(pictureTitle(p, d.kind).toLowerCase())}</h3>
      <div class="te-draw"><canvas class="px te-canvas"></canvas>
      <div><div class="te-brushes">${allowed.map((i) => `<button class="te-brush${i === d.colour ? ' on' : ''}" data-brush="${i}" style="background:${hex(d.palette[i])}" title="Colour ${i}"></button>`).join('')}</div>
      <p><button data-undo${d.undo.length ? '' : ' disabled'}>Undo</button> <button data-done>Keep it</button> <button data-cancel>Cancel</button></p>
      <p class="note">Colour 0 is see-through where the picture has see-through parts.</p></div></div>`
    const canvas = host.querySelector<HTMLCanvasElement>('canvas')!
    const draw = () => paint(canvas, d.pic, d.palette, scale)
    draw()
    let down = false
    let last: [number, number] | null = null
    const dot = (x: number, y: number) => { if (x >= 0 && y >= 0 && x < d.pic.width && y < d.pic.height) d.pic.pixels[y * d.pic.width + x] = d.colour }
    // Paints from the last point to this one, so a quick stroke leaves no gaps.
    const at = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect()
      const x = Math.floor(((e.clientX - r.left) / r.width) * d.pic.width), y = Math.floor(((e.clientY - r.top) / r.height) * d.pic.height)
      const [x0, y0] = last ?? [x, y]
      const steps = Math.max(Math.abs(x - x0), Math.abs(y - y0), 1)
      for (let i = 0; i <= steps; i++) dot(Math.round(x0 + ((x - x0) * i) / steps), Math.round(y0 + ((y - y0) * i) / steps))
      last = [x, y]
      draw()
    }
    canvas.addEventListener('pointerup', () => { last = null })
    canvas.addEventListener('pointerdown', (e) => { last = null; down = true; d.undo.push(d.pic.pixels.slice()); canvas.setPointerCapture(e.pointerId); at(e); host.querySelector<HTMLButtonElement>('[data-undo]')!.disabled = false })
    canvas.addEventListener('pointermove', (e) => { if (down) at(e) })
    canvas.addEventListener('pointerup', () => { down = false })
    host.querySelectorAll<HTMLButtonElement>('[data-brush]').forEach((b) => b.addEventListener('click', () => {
      d.colour = Number(b.dataset.brush); host.querySelectorAll('.te-brush').forEach((x) => x.classList.toggle('on', x === b))
    }))
    host.querySelector('[data-undo]')!.addEventListener('click', () => { const u = d.undo.pop(); if (u) { d.pic.pixels = u; draw() } host.querySelector<HTMLButtonElement>('[data-undo]')!.disabled = !d.undo.length })
    host.querySelector('[data-cancel]')!.addEventListener('click', () => { this.drawing = null; this.render() })
    host.querySelector('[data-done]')!.addEventListener('click', async () => {
      const png = await pictureToPng(d.pic, d.palette)
      this.drawing = null
      this.change({ ...this.edit, pictures: { ...(this.edit.pictures ?? {}), [d.kind]: png } }, `${pictureTitle(p, d.kind)} kept.`)
    })
  }
}
