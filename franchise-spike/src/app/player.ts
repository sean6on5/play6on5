import type { NeutralLogo } from '../neutral-ice-logos'
// The game screen: builds a matchup's ROM, boots it to Ron Barr's screen, runs it with sound and
// the players' controls, and hands back the final box score (or null if the game was left).
import { Genesis } from '../gx.js'
import { readBoxScore, isFinal, type BoxScore } from '../boxscore'
import { startAudio, type AudioOut } from '../audio'
import { readPads } from '../input'
import { bootToMatchup } from '../boot'
import type { LeagueSettings } from '../league'
import type { League, LeagueFile } from '../league-data'
import { buildMatchupRom, HOME_SLOT, AWAY_SLOT } from '../matchup-rom'
import { Snes, SNES_PAD } from '../snes.js'
import { buildSnesMatchupRom, type SnesLeagueTeam } from '../snes-matchup'
import { withSnesWidescreen, widescreenOn, SNES_WIDESCREEN_COLUMNS, SNES_WIDESCREEN_HUD_LINE } from '../snes-widescreen'
import { bootSnesMatchup } from '../snes-boot'
import { readSnesBoxScore, isSnesFinal, SnesIceTime } from '../snes-boxscore'

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T

export interface Matchup {
  league: League            // teams as they play now (the season's lines)
  home: number              // league team numbers
  away: number
  homeKey: string
  awayKey: string
  players: number           // Game Setup's Players: 0 CPU v CPU, 1 home, 2 visitors, 4 head to head
  title: string             // "Montreal at Boston" (the page's header when there's no titleHtml)
  titleHtml?: string        // the header: the two teams' banners
  date?: string             // under it
  playoff?: boolean         // overtimes until somebody scores (unless endAtRegulation says not)
  // Asked when regulation ends tied, before the game's overtime: true ends the game there
  // (an aggregate series' first game, or its second when the two games aren't level).
  endAtRegulation?: (box: BoxScore) => boolean
  aggregateLead?: number    // an aggregate series' second game: shootout if level (see matchup-rom)
  shootout?: boolean        // SNES: just a shootout (the game's Shootout play mode); its score is the box's goals
  threeOnThree?: boolean    // SNES: 3 on 3 overtime
  fourOnFour?: boolean      // SNES: 4 on 4 overtime
  neutral?: boolean         // SNES: a neutral site's centre ice
  neutralLogo?: NeutralLogo // which neutral logo (missing: the generic one)
  lightAtHome?: boolean     // SNES: home team in its light uniform, visitors in their dark (1970-71 to 2002-03)
  jerseys?: [number, number] // SNES: the jerseys picked before the game (snes-matchup.ts)
}

export async function decodePng(file: LeagueFile) {
  const bmp = await createImageBitmap(new Blob([file.bytes as Uint8Array<ArrayBuffer>], { type: 'image/png' }))
  const c = new OffscreenCanvas(bmp.width, bmp.height)
  const g = c.getContext('2d')!
  g.drawImage(bmp, 0, 0)
  const d = g.getImageData(0, 0, bmp.width, bmp.height)
  return { rgba: d.data, width: d.width, height: d.height }
}

// The console the game runs on: the Genesis (gx.js) or the SNES (snes.js), with its own box score
// reader, final check and overtime check.
interface Console {
  emu: { fps: number; sampleRate: number; setPad(p: number, m: number): void; frame(): void; video(out?: ImageData): { width: number; height: number; data: Uint8ClampedArray }; audio(): Int16Array; load(rom: Uint8Array): void }
  box(): BoxScore
  final(): boolean
  overtimeRunning(): boolean        // overtime has started, its clock running
  everyFrame(players: number): number   // per-frame work; returns buttons to press for the CPU (Start at intermissions)
}
let gen: Genesis | null = null
let snes: Snes | null = null
let con: Console | null = null
let emu: Console['emu'] | null = null
// Read-only peek for automated tests: which screen the game is on (0 = play).
;(globalThis as { __nhl94?: unknown }).__nhl94 = { screen: () => (con ? con.box().screen : -1) }

function genesisConsole(g: Genesis): Console {
  return {
    emu: g as unknown as Console['emu'],
    box: () => readBoxScore(g),
    final: () => isFinal(g),
    overtimeRunning: () => g.ramWord(0xFF0000 | RAM_PERIOD) === 3 && g.ramWord(0xFF0000 | RAM_CLOCK) > 0,
    everyFrame: () => 0,
  }
}
function snesConsole(s: Snes, shootout = false): Console {
  const ice = new SnesIceTime()
  let n = 0, shooting = false
  return {
    emu: s as unknown as Console['emu'],
    box: () => readSnesBoxScore(s, ice),
    // A shootout is over when the game leaves shootout mode, its winner one goal up.
    final: () => {
      if (!shootout) return isSnesFinal(s)
      const on = s.sramWord(0x1D81 + 0x6000) !== 0 && s.sramWord(0x1D85 + 0x6000) >= 1
      if (on) shooting = true
      return shooting && !on
    },
    overtimeRunning: () => s.sramWord(0x7630) === 3 && s.sramWord(0x7632) > 0 && s.sramWord(0x7632) < (s.sramWord(0x1C82 + 0x6000) || 9999),
    everyFrame: (players) => {
      ice.update(s)
      // Intermissions wait for Start: pressed for the CPU in a game nobody plays.
      n++
      return players === 0 && s.sramWord(0x1A10 + 0x6000) === 1 && n % 60 < 3 ? SNES_PAD.START : 0
    },
  }
}
let audio: AudioOut | null = null
let running = false
let finish: ((box: BoxScore | null) => void) | null = null
let current: Matchup | null = null

import { fitScreen } from './screen-fit'
const canvas = () => $<HTMLCanvasElement>('screen')
let image: ImageData | null = null

function draw() {
  const v = emu!.video(image ?? undefined)
  const c = canvas()
  if (!image || image.width !== v.width || image.height !== v.height) {
    c.width = v.width; c.height = v.height
    fitScreen()
    image = new ImageData(v.data as Uint8ClampedArray<ArrayBuffer>, v.width, v.height)
  }
  c.getContext('2d')!.putImageData(image, 0, 0)
}

function showLive() {
  const b = con!.box()
  const per = ['1st', '2nd', '3rd', 'OT', 'Final'][b.period] ?? '-'
  const clock = `${Math.floor(b.clock / 60)}:${String(b.clock % 60).padStart(2, '0')}`
  $('live').textContent = current?.shootout ? `Shootout, round ${snes?.sramWord(0x1D85 + 0x6000) ?? 1}: ${current.awayKey} ${b.away.goals} - ${current.homeKey} ${b.home.goals}`
    : b.screen === 15 ? 'Menus'
    : `${current!.awayKey} ${b.away.goals} - ${current!.homeKey} ${b.home.goals}   ${per} ${clock}   Shots ${b.away.shots}-${b.home.shots}`
}

let acc = 0, last = 0
let otChecked = false
const RAM_PERIOD = 0xC466, RAM_CLOCK = 0xC468
function loop(now = performance.now()) {
  if (!running || !emu) return
  const frameMs = 1000 / emu.fps
  acc += Math.min(now - (last || now), 100)
  last = now
  const speed = Number($<HTMLSelectElement>('speed').value)
  let n = 0
  while (acc >= frameMs && n < 4) {
    for (let s = 0; s < speed; s++) {
      const pads = readPads()
      const cpu = con!.everyFrame(current?.players ?? 0)
      emu.setPad(0, pads[0] | cpu); emu.setPad(1, pads[1])
      emu.frame()
      if (speed === 1) audio?.push(emu.audio())
      // Overtime has started (its clock running, so the stats are the game's, not the intermission
      // ticker's): a game that ends at regulation ends here, with the score as regulation left it.
      if (current?.endAtRegulation && !otChecked && con!.overtimeRunning()) {
        otChecked = true
        const box = con!.box()
        if (current.endAtRegulation(box)) {
          draw(); running = false
          const f = finish; finish = null
          f?.({ ...box, period: 4, clock: 0 })
          return
        }
      }
      if (con!.final()) {
        const box = con!.box()
        draw(); showLive()
        running = false
        const f = finish; finish = null
        f?.(box)
        return
      }
    }
    acc -= frameMs; n++
  }
  if (n) { draw(); showLive() }
  requestAnimationFrame(loop)
}

// Plays (or shows) one game. Resolves with the final box score, or null if the player leaves.
export async function playMatchup(rom: Uint8Array, m: Matchup, settings: LeagueSettings, onStatus: (s: string) => void): Promise<BoxScore | null> {
  let noDifficulty = false   // the difficulty level couldn't go in this ROM
  let goalies: [number, number] = [0, 0]   // SNES: who starts in goal
  current = m
  otChecked = false
  running = false
  if (m.titleHtml) $('game-title').innerHTML = m.titleHtml; else $('game-title').textContent = m.title
  $('game-date').textContent = m.date ?? ''
  $('game-help').textContent = ''
  $('booting').hidden = false
  $('booting').textContent = 'Building tonight\'s ROM...'
  $<HTMLSelectElement>('speed').value = '1'
  if (m.league.platform === 'snes') {
    const built = buildSnesMatchupRom(rom, m.league.teams as SnesLeagueTeam[], { home: m.home, away: m.away, players: m.players === 2 ? 2 : m.players === 1 ? 1 : 0, settings, playoff: m.playoff, shootout: m.shootout, threeOnThree: m.threeOnThree, fourOnFour: m.fourOnFour, neutral: m.neutral, neutralLogo: m.neutralLogo, lightAtHome: m.lightAtHome, jerseys: m.jerseys }, m.league)
    if (built.notes.length) console.info('Matchup notes:', built.notes)
    goalies = built.goalies
    noDifficulty = built.notes.some((n) => n.startsWith('Difficulty:'))
    // Widescreen (Sean 2026-12-14, on unless turned off): the ROM edits and the 384-wide picture.
    let gameRom = built.rom, wide = 0
    if (widescreenOn()) {
      const w = withSnesWidescreen(built.rom)
      if (w) { gameRom = w; wide = SNES_WIDESCREEN_COLUMNS }
      else console.info('Widescreen: this ROM does not have the code the widescreen edits expect, so this game is 4:3.')
    }
    snes ??= await Snes.create('./snes9x.wasm')
    snes.setWidescreen(wide)
    snes.setWidescreenHud(wide ? SNES_WIDESCREEN_HUD_LINE : 0)
    snes.load(gameRom)
    con = snesConsole(snes, !!m.shootout); emu = con.emu
  } else {
    const built = await buildMatchupRom(rom, m.league, { home: m.home, away: m.away, players: m.players, settings, playoff: m.playoff, aggregateLead: m.aggregateLead }, decodePng)
    if (built.notes.length) console.info('Matchup notes:', built.notes)
    gen ??= await Genesis.create('./gpgx.wasm')
    gen.load(built.rom)
    con = genesisConsole(gen); emu = con.emu
  }
  audio ??= await startAudio(emu.sampleRate)
  audio.resume()
  $('booting').textContent = 'Getting the game ready...'
  const boot = m.league.platform === 'snes'
    ? await bootSnesMatchup(snes!, m.players === 2 ? 2 : m.players === 1 ? 1 : 0, () => new Promise((r) => setTimeout(r, 0)), !!m.shootout, !m.shootout, goalies)
    : await bootToMatchup(gen!, settings, { home: HOME_SLOT, away: AWAY_SLOT, players: m.players })
  $('booting').hidden = true
  // What to press goes with the buttons, below the game; a problem goes in the header.
  if (!boot.ok) onStatus(`Couldn't skip the menus (${boot.note}) Carry on from the game's menu.`)
  else if (noDifficulty) onStatus("This season's hacks leave no room for the difficulty level, so the CPU plays at Original in this game.")
  else if (m.shootout) onStatus('Shootout! Five shooters each, then sudden death.')
  $('game-help').textContent = m.shootout ? 'Start pauses the shootout.'
    : m.league.platform === 'snes' ? 'Press Start to begin the game; in the game, Start pauses.' : 'Press Start to go through the matchup screens.'
  ;(document.activeElement as HTMLElement | null)?.blur?.()
  return new Promise((resolve) => {
    finish = resolve
    running = true
    last = 0; acc = 0
    loop()
  })
}

export function leaveGame() {
  running = false
  const f = finish; finish = null
  f?.(null)
}

export function toggleMute(): boolean {
  if (!audio) return false
  audio.muted = !audio.muted
  return audio.muted
}
