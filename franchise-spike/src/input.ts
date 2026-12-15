// Controls: keyboard keys and gamepad buttons / stick directions for each SNES pad, rebindable
// and saved in this browser. Output is the libretro joypad mask snes.js expects.
import { SNES_PAD } from './snes.js'

export const ACTIONS = ['UP', 'DOWN', 'LEFT', 'RIGHT', 'B', 'Y', 'A', 'X', 'L', 'R', 'SELECT', 'START'] as const
export type Action = (typeof ACTIONS)[number]
export const ACTION_LABELS: Record<Action, string> = {
  UP: 'Up', DOWN: 'Down', LEFT: 'Left', RIGHT: 'Right',
  B: 'B', Y: 'Y', A: 'A', X: 'X', L: 'L', R: 'R', SELECT: 'Select', START: 'Start',
}
const MASK: Record<Action, number> = {
  UP: SNES_PAD.UP, DOWN: SNES_PAD.DOWN, LEFT: SNES_PAD.LEFT, RIGHT: SNES_PAD.RIGHT,
  B: SNES_PAD.B, Y: SNES_PAD.Y, A: SNES_PAD.A, X: SNES_PAD.X, L: SNES_PAD.L, R: SNES_PAD.R,
  SELECT: SNES_PAD.SELECT, START: SNES_PAD.START,
}

// A gamepad input: a button by its index, or a stick axis pushed one way.
export type PadInput = { button: number } | { axis: number; dir: 1 | -1 }

export interface PlayerControls {
  keys: Record<Action, string[]>        // KeyboardEvent.code values
  pad: Record<Action, PadInput[]>
  // Which connected gamepad this player uses, by its id; null = automatic (player N gets the Nth pad).
  padId: string | null
}

export interface Controls {
  players: [PlayerControls, PlayerControls]
  // How far a stick must be pushed (0-1) before it counts as a direction (Settings › Controls ›
  // Calibrate, Sean 2026-12-15); missing: AXIS_THRESHOLD. Higher keeps a drifting stick still.
  deadzone?: number
}

// Browsers' "standard" gamepad layout: 0 bottom, 1 right, 2 left, 3 top face button, 8 Back/Select,
// 9 Start, 12-15 d-pad up/down/left/right; axes 0/1 the left stick.
// Default, as RetroArch lays out the SNES pad, by position: bottom B, right A, left Y, top X
// (Xbox A/B/X/Y, PlayStation Cross/Circle/Square/Triangle), shoulders L and R.
const DEFAULT_PAD = (): Record<Action, PadInput[]> => ({
  UP: [{ button: 12 }, { axis: 1, dir: -1 }], DOWN: [{ button: 13 }, { axis: 1, dir: 1 }],
  LEFT: [{ button: 14 }, { axis: 0, dir: -1 }], RIGHT: [{ button: 15 }, { axis: 0, dir: 1 }],
  B: [{ button: 0 }], A: [{ button: 1 }], Y: [{ button: 2 }], X: [{ button: 3 }],
  L: [{ button: 4 }], R: [{ button: 5 }], SELECT: [{ button: 8 }], START: [{ button: 9 }],
})

export const DEFAULT_CONTROLS = (): Controls => ({
  players: [
    {
      keys: { UP: ['ArrowUp'], DOWN: ['ArrowDown'], LEFT: ['ArrowLeft'], RIGHT: ['ArrowRight'], B: ['KeyZ'], A: ['KeyX'], Y: ['KeyA'], X: ['KeyS'], L: ['KeyQ'], R: ['KeyW'], SELECT: ['ShiftRight'], START: ['Enter'] },
      pad: DEFAULT_PAD(), padId: null,
    },
    {
      keys: { UP: ['KeyI'], DOWN: ['KeyK'], LEFT: ['KeyJ'], RIGHT: ['KeyL'], B: ['KeyG'], A: ['KeyH'], Y: ['KeyF'], X: ['KeyT'], L: ['KeyR'], R: ['KeyY'], SELECT: ['KeyB'], START: ['Space'] },
      pad: DEFAULT_PAD(), padId: null,
    },
  ],
})

const KEY = 'nhl94-franchise.controls.snes'
export const AXIS_THRESHOLD = 0.5

export let controls: Controls = load()

function load(): Controls {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) {
      const saved = JSON.parse(raw) as Controls
      const d = DEFAULT_CONTROLS()
      // Anything missing from an older save comes from the defaults.
      return {
        players: d.players.map((dp, i) => {
          const p = saved.players?.[i]
          return { keys: { ...dp.keys, ...p?.keys }, pad: { ...dp.pad, ...p?.pad }, padId: p?.padId ?? null }
        }) as Controls['players'],
        ...(typeof saved.deadzone === 'number' ? { deadzone: saved.deadzone } : {}),
      }
    }
  } catch { /* storage unavailable or bad data: defaults */ }
  return DEFAULT_CONTROLS()
}

export function saveControls(c: Controls): void {
  controls = c
  try { localStorage.setItem(KEY, JSON.stringify(c)) } catch { /* ignore */ }
}

// -------------------------------------------------------------------- keyboard
const down = new Set<string>()
let capturing = false   // while the Controls panel waits for a press, the game gets nothing

addEventListener('keydown', (e) => {
  if (capturing) return
  const t = e.target as HTMLElement | null
  if (t && (t.tagName === 'SELECT' || t.tagName === 'INPUT')) return
  if (isBound(e.code)) { down.add(e.code); e.preventDefault() }
})
addEventListener('keyup', (e) => { down.delete(e.code) })
addEventListener('blur', () => down.clear())

const isBound = (code: string) => controls.players.some((p) => ACTIONS.some((a) => p.keys[a].includes(code)))

export function setCapturing(on: boolean) { capturing = on; if (on) down.clear() }

// -------------------------------------------------------------------- gamepads
export function connectedPads(): Gamepad[] {
  return (navigator.getGamepads?.() ?? []).filter((g): g is Gamepad => !!g && g.connected)
}

// The gamepad each player uses: the one picked by id, if connected; otherwise (automatic) player N
// gets the next connected pad that nobody has picked.
export function padsForPlayers(): [Gamepad | null, Gamepad | null] {
  const pads = connectedPads()
  const out: [Gamepad | null, Gamepad | null] = [null, null]
  const taken = new Set<Gamepad>()
  controls.players.forEach((p, i) => {
    const g = p.padId ? pads.find((x) => x.id === p.padId && !taken.has(x)) : undefined
    if (g) { out[i] = g; taken.add(g) }
  })
  controls.players.forEach((p, i) => {
    if (out[i] || p.padId) return
    const g = pads.find((x) => !taken.has(x) && !controls.players.some((q) => q.padId === x.id)) ?? null
    if (g) { out[i] = g; taken.add(g) }
  })
  return out
}

export const padInputActive = (gp: Gamepad, inp: PadInput): boolean =>
  'button' in inp ? !!gp.buttons[inp.button]?.pressed : (gp.axes[inp.axis] ?? 0) * inp.dir > (controls.deadzone ?? AXIS_THRESHOLD)

export function describePadInput(inp: PadInput): string {
  if ('axis' in inp) {
    const stick = inp.axis < 2 ? 'Left stick' : inp.axis < 4 ? 'Right stick' : `Axis ${inp.axis}`
    const way = inp.axis % 2 === 0 ? (inp.dir < 0 ? 'left' : 'right') : (inp.dir < 0 ? 'up' : 'down')
    return `${stick} ${way}`
  }
  const names: Record<number, string> = {
    0: 'Xbox A / Cross', 1: 'Xbox B / Circle', 2: 'Xbox X / Square', 3: 'Xbox Y / Triangle',
    4: 'LB / L1', 5: 'RB / R1', 6: 'LT / L2', 7: 'RT / R2', 8: 'View / Select', 9: 'Menu / Start',
    10: 'Left stick press', 11: 'Right stick press', 12: 'D-pad up', 13: 'D-pad down', 14: 'D-pad left', 15: 'D-pad right',
  }
  return names[inp.button] ?? `Button ${inp.button}`
}

export function describeKey(code: string): string {
  const special: Record<string, string> = { Space: 'Space', Enter: 'Enter', ShiftLeft: 'Left Shift', ShiftRight: 'Right Shift', ControlLeft: 'Left Ctrl', ControlRight: 'Right Ctrl' }
  return special[code] ?? code.replace(/^Key/, '').replace(/^Digit/, '').replace(/^Arrow(.*)/, '$1 arrow').replace('Numpad', 'Num ')
}

// -------------------------------------------------------------------- per frame
export function actionsHeld(player: 0 | 1, pad: Gamepad | null = padsForPlayers()[player]): Set<Action> {
  const p = controls.players[player]
  const held = new Set<Action>()
  for (const a of ACTIONS) {
    if (p.keys[a].some((k) => down.has(k))) held.add(a)
    else if (pad && p.pad[a].some((inp) => padInputActive(pad, inp))) held.add(a)
  }
  return held
}

export function readPads(): [number, number] {
  if (capturing) return [0, 0]
  const pads = padsForPlayers()
  const mask = (i: 0 | 1) => { let m = 0; for (const a of actionsHeld(i, pads[i])) m |= MASK[a]; return m }
  return [mask(0), mask(1)]
}
