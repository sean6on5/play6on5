// Boots a matchup ROM straight to Ron Barr's matchup screen, the way King of 94 does:
// the emulator runs unseen at full speed, presses Start through the intro, title and
// Game Setup, sets the league's options in Game Setup's memory, and stops as the screen
// fades to black on the way to the matchup preview. Timings follow the NHL94 Match
// Viewer project's tests (power-on to Game Setup: 900, Start, 120, Start, 320 frames).
import { PAD } from './gx.js'
import { MENU_RAM, penaltiesValue, type LeagueSettings } from './league'

export interface BootEmu {
  frame(): void
  setPad(port: number, mask: number): void
  ramWord(addr: number): number
  writeRamByte(addr: number, v: number): void
  video(): { width: number; height: number; data: Uint8ClampedArray }
}

export interface Matchup { home: number; away: number; players: number }

export interface BootResult {
  ok: boolean
  // What Game Setup held when Start was pressed, read back from memory.
  setup: Record<keyof typeof MENU_RAM, number>
  note?: string
}

const writeWord = (emu: BootEmu, addr: number, v: number) => {
  emu.writeRamByte(addr, (v >> 8) & 0xff)
  emu.writeRamByte(addr + 1, v & 0xff)
}

// Average brightness of a sample of the screen's pixels, 0-255.
function brightness(emu: BootEmu): number {
  const d = emu.video().data
  let s = 0, n = 0
  for (let i = 0; i < d.length; i += 64) { s += d[i] + d[i + 1] + d[i + 2]; n += 3 }
  return s / n
}

export async function bootToMatchup(
  emu: BootEmu, league: LeagueSettings, matchup: Matchup,
  pause: () => Promise<void> = () => new Promise((r) => setTimeout(r, 0)),
): Promise<BootResult> {
  let sinceYield = 0
  const run = async (n: number, mask = 0) => {
    for (let i = 0; i < n; i++) {
      emu.setPad(0, mask); emu.setPad(1, 0); emu.frame()
      if (++sinceYield >= 240) { sinceYield = 0; await pause() }
    }
    emu.setPad(0, 0)
  }

  // Power-on to Game Setup.
  await run(900)
  await run(4, PAD.START); await run(120)
  await run(4, PAD.START); await run(320)

  // The league's options, written as Game Setup keeps them. (The ROM was built with the
  // same values as Game Setup's defaults; this makes sure.) The teams and the players
  // line are left to the ROM's defaults: writing them here does not change the teams
  // the game loads, which happens as the menu's team lines are changed.
  const want: Partial<Record<keyof typeof MENU_RAM, number>> = {
    periodLength: league.periodLength, goalies: league.goalies,
    penalties: penaltiesValue(league), lineChanges: league.lineChanges,
  }
  for (const [k, v] of Object.entries(want)) writeWord(emu, MENU_RAM[k as keyof typeof MENU_RAM], v!)
  await run(10)
  const setup = Object.fromEntries(Object.entries(MENU_RAM).map(([k, a]) => [k, emu.ramWord(a)])) as BootResult['setup']
  if (setup.team1 !== matchup.home || setup.team2 !== matchup.away || setup.players !== matchup.players) {
    return { ok: false, setup, note: 'Game Setup does not show the matchup the ROM was built with.' }
  }

  // Start the game, and stop once the screen has faded out: the matchup preview fades in next.
  for (let attempt = 0; attempt < 3; attempt++) {
    await run(4, PAD.START)
    for (let f = 0; f < 150; f++) {
      await run(1)
      if (brightness(emu) < 2) return { ok: true, setup }
    }
  }
  return { ok: false, setup, note: 'Did not see the screen fade out after Game Setup.' }
}
