// Boots an SNES game ROM (snes-matchup.ts) from power-on to the opening faceoff, unseen. The base
// ROM skips the EA and flying-pucks intros, so it starts on Game Setup, already set for this game.
// Then: Start; Player Select (controller 1 starts under the home team, controller 2 Not Playing),
// where the controllers are moved for who plays; Start; Ron Barr's matchup; Start; the pregame
// menu (Start Game); Start.
import { SNES_PAD } from './snes.js'
import { SNES_RAM } from './snes-boxscore'

interface Emu { setPad(port: number, mask: number): void; frame(): void; sramWord(offset: number): number; setSramWord(offset: number, v: number): void }

// players: 0 CPU v CPU, 1 a person plays the home team (controller 1), 2 the visitors.
// toMatchup: stop at Ron Barr's screen instead of going on to the opening faceoff.
// shootout: the game's Shootout play mode, which skips Ron Barr and opens on a pause menu
// (Resume Shootout): Start only while that menu is up, until the first shooter's clock runs.
// goalies: who starts in goal, home then visitors, from 0. The game never picks one itself: its word
// for each team's goalie starts at 0, the first on the roster, whatever the lines say, and is only
// changed from the pause menu (which still works). StartGame clears it on the way to the pregame
// menu, so it's written every frame of the boot. (Sean 2026-12-31: the team's own starter.)
export async function bootSnesMatchup(emu: Emu, players: 0 | 1 | 2, tick: () => Promise<void> = async () => {}, shootout = false, toMatchup = false, goalies: [number, number] = [0, 0]): Promise<{ ok: boolean; note?: string }> {
  let n = 0
  const run = async (frames: number, pad = 0, port = 0) => {
    for (let i = 0; i < frames; i++) {
      emu.setPad(port, pad); emu.frame()
      goalies.forEach((g, side) => emu.setSramWord(SNES_RAM.GOALIE + 0x6000 + side * 2, g))
      if (++n % 600 === 0) await tick()
    }
    emu.setPad(port, 0)
  }
  const press = async (pad: number, wait: number) => { await run(4, pad); await run(wait) }
  await run(400)                                    // Game Setup
  await press(SNES_PAD.START, 200)                  // Player Select
  if (players === 0) await press(SNES_PAD.LEFT, 30) // controller 1 to Not Playing
  if (players === 2) { await press(SNES_PAD.LEFT, 30); await press(SNES_PAD.LEFT, 30) }
  if (shootout) {
    await press(SNES_PAD.START, 150)
    const w = (a: number) => emu.sramWord(a < 0x2000 ? a + 0x6000 : a & 0xffff)
    for (let tries = 0; tries < 40; tries++) {
      if (w(SNES_RAM.PAUSE_MENU)) await press(SNES_PAD.START, 60)
      else await run(60)
      if (w(SNES_RAM.SHOOTOUT_ROUND) >= 1 && !w(SNES_RAM.PAUSE_MENU)) return { ok: true }
    }
    return { ok: false, note: 'the shootout did not start' }
  }
  // toMatchup: Start through Ron Barr's matchup screen too (Sean 2026-11-27: the app's own game
  // preview stands in for it), stopping on the pregame menu for the person to Start the game.
  if (toMatchup) { await press(SNES_PAD.START, 200); await press(SNES_PAD.START, 150); return { ok: true } }
  // Ron Barr's matchup, then the pregame menu, then the game: Start every two seconds until the
  // game clock runs (a press too many pauses the game, and the next one resumes it).
  const clockAt = 0x1632 + 0x6000, periodAt = 0x1630 + 0x6000
  for (let tries = 0; tries < 12; tries++) {
    await press(SNES_PAD.START, 120)
    const before = emu.sramWord(clockAt)
    await run(90)
    const after = emu.sramWord(clockAt)
    if (emu.sramWord(periodAt) === 0 && after < before && after > 0) return { ok: true }
  }
  return { ok: false, note: `the game did not start (period ${emu.sramWord(periodAt)}, clock ${emu.sramWord(clockAt)})` }
}
void SNES_RAM
