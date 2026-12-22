// The Controls panel: rebind each SNES button for both players, on keyboard and gamepad,
// pick which gamepad each player uses, and see presses live.
import {
  ACTIONS, ACTION_LABELS, AXIS_THRESHOLD, DEFAULT_CONTROLS, controls, saveControls, setCapturing, connectedPads, padsForPlayers,
  actionsHeld, describeKey, describePadInput, padInputActive, isHatAxis, dpadHeld, DPAD_BUTTONS, type Action, type DpadWay, type PadInput, type Controls,
} from './input'

const DIRECTIONS: Action[] = ['UP', 'DOWN', 'LEFT', 'RIGHT']
const clone = (c: Controls): Controls => JSON.parse(JSON.stringify(c))
const esc = (s: string) => s.replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]!))

let root: HTMLElement
let message: HTMLElement
let capture: { player: 0 | 1; action: Action; kind: 'key' | 'pad'; cancel: () => void } | null = null

export function mountControls(el: HTMLElement) {
  root = el
  render()
  addEventListener('gamepadconnected', render)
  addEventListener('gamepaddisconnected', render)
  requestAnimationFrame(liveLoop)
}

// The panel somewhere else (the start page's Settings, Sean 2026-12-15): one panel at a time, so the
// hub's Settings calls this with its own place again when it's shown.
export function showControlsIn(el: HTMLElement) {
  if (root === el) return
  capture?.cancel()
  if (root) root.innerHTML = ''
  root = el
  render()
}

function render() {
  if (capture) return
  const pads = connectedPads()
  const using = padsForPlayers()
  root.innerHTML = `
    <div class="controls-grid">
      ${[0, 1].map((i) => playerHtml(i as 0 | 1, pads, using[i])).join('')}
    </div>
    ${calibrateHtml(pads.length > 0)}
    <div class="controls-foot">
      <p class="note" id="controls-msg">Click a binding, then press the key or button you want. Esc cancels, Delete clears it.
      Gamepads show up after you press one of their buttons.</p>
      <button id="controls-reset" class="link">Reset controls to defaults</button>
    </div>`
  message = root.querySelector('#controls-msg')!
  root.querySelector('#controls-reset')!.addEventListener('click', () => { saveControls(DEFAULT_CONTROLS()); render() })
  root.querySelectorAll<HTMLButtonElement>('button.bind').forEach((b) => b.addEventListener('click', () =>
    startCapture(Number(b.dataset.player) as 0 | 1, b.dataset.action as Action, b.dataset.kind as 'key' | 'pad', b)))
  // The gamepad column alone, back to the defaults or emptied to start over; the keyboard keeps its keys.
  const padButtons = (kind: 'reset' | 'clear', note: string) =>
    root.querySelectorAll<HTMLButtonElement>(`[data-pad-${kind}]`).forEach((b) => b.addEventListener('click', () => {
      const i = Number(b.getAttribute(`data-pad-${kind}`)) as 0 | 1
      capture?.cancel()
      saveControls(withPadBindings(controls, i, kind)); render()
      message.textContent = `Player ${i + 1}: ${note}`
    }))
  padButtons('reset', 'gamepad bindings are back to the defaults.')
  padButtons('clear', 'gamepad bindings are cleared. Click each one to set it.')
  const dz = root.querySelector<HTMLInputElement>('#controls-deadzone')!
  dz.addEventListener('input', () => { root.querySelector('#controls-deadzone-text')!.textContent = `${dz.value}%` })
  dz.addEventListener('change', () => { saveControls({ ...clone(controls), deadzone: Number(dz.value) / 100 }); render() })
  root.querySelector('#controls-calibrate')!.addEventListener('click', calibrate)
  root.querySelectorAll<HTMLSelectElement>('select.pad-pick').forEach((s) => s.addEventListener('change', () => {
    const c = clone(controls)
    const i = Number(s.dataset.player) as 0 | 1
    c.players[i].padId = s.value || null
    // One pad can't be both players'.
    if (s.value && c.players[1 - i].padId === s.value) c.players[1 - i].padId = null
    saveControls(c); render()
  }))
}

export function withPadBindings(from: Controls, player: 0 | 1, kind: 'reset' | 'clear'): Controls {
  const c = clone(from)
  c.players[player].pad = DEFAULT_CONTROLS().players[player].pad
  if (kind === 'clear') for (const a of ACTIONS) c.players[player].pad[a] = []
  return c
}

// What a gamepad is sending right now, as the browser gives it: for telling a controller fault from ours.
export function padSends(gp: Gamepad): string {
  const buttons = gp.buttons.flatMap((b, n) => (b.pressed ? [n] : []))
  const axes = gp.axes.flatMap((v, n) => (Math.abs(v) > 0.1 ? [`${n}: ${v.toFixed(2)}`] : []))
  return `Sending buttons ${buttons.join(', ') || 'none'}; axes ${axes.join(', ') || 'none'} (${gp.mapping || 'no standard'} layout)`
}

function playerHtml(i: 0 | 1, pads: Gamepad[], using: Gamepad | null): string {
  const p = controls.players[i]
  const options = [`<option value="">Automatic${using && !p.padId ? ` (${esc(shortId(using.id))})` : ''}</option>`]
    .concat(pads.map((g) => `<option value="${esc(g.id)}" ${p.padId === g.id ? 'selected' : ''}>${esc(shortId(g.id))}</option>`))
  if (p.padId && !pads.some((g) => g.id === p.padId)) options.push(`<option value="${esc(p.padId)}" selected>${esc(shortId(p.padId))} (not connected)</option>`)
  return `
    <div class="controls-player">
      <h3>Player ${i + 1} <span class="note">${i === 0 ? 'controller 1' : 'controller 2'}</span></h3>
      <label>Gamepad <select class="pad-pick" data-player="${i}">${options.join('')}</select></label>
      <table class="bindings">
        <tr><th></th><th>Keyboard</th><th>Gamepad</th></tr>
        ${ACTIONS.map((a) => `
          <tr data-row="${i}-${a}">
            <td>${ACTION_LABELS[a]}</td>
            <td><button class="bind" data-player="${i}" data-action="${a}" data-kind="key">${p.keys[a].map(describeKey).join(', ') || '-'}</button></td>
            <td><button class="bind" data-player="${i}" data-action="${a}" data-kind="pad">${p.pad[a].map(describePadInput).join(', ') || '-'}</button></td>
          </tr>`).join('')}
      </table>
      <p class="pad-clear"><button class="link" data-pad-reset="${i}">Reset gamepad to defaults</button>
        <button class="link" data-pad-clear="${i}">Clear gamepad bindings</button></p>
      <p class="note" data-pad-sends="${i}"></p>
    </div>`
}

// -------------------------------------------------------------------- calibrate
// Each player's left stick where it is now, in a circle with the dead zone (pushes inside it don't
// count), and the dead zone itself: set by hand, or from the sticks at rest.
const deadzone = () => controls.deadzone ?? AXIS_THRESHOLD
function calibrateHtml(anyPad: boolean): string {
  const pct = Math.round(deadzone() * 100)
  return `<div class="controls-calibrate">
      <h3>Calibrate</h3>
      <p class="note">The dot is each player's left stick; the ring is the dead zone, where a push doesn't count yet. If a stick drifts (its dot sits outside the ring with the stick let go), the game will move the player by itself: widen the dead zone. If the players feel slow to answer, narrow it.</p>
      <div class="stick-tests">
        ${[0, 1].map((i) => `<div class="stick-test"><div class="stick-ring" data-stick="${i}" style="--dz:${pct}%"><span class="stick-dot"></span></div>
          <div class="note">Player ${i + 1}<br><span data-stick-text="${i}">${anyPad ? '' : 'no gamepad'}</span></div></div>`).join('')}
      </div>
      <label class="deadzone">Stick dead zone <input type="range" id="controls-deadzone" min="10" max="90" step="5" value="${pct}"> <span id="controls-deadzone-text">${pct}%</span></label>
      <p><button id="controls-calibrate" ${anyPad ? '' : 'disabled'}>Set it from the sticks at rest...</button> <span class="note">Let go of the sticks, click, and wait a second.</span></p>
    </div>`
}
function calibrate() {
  const button = root.querySelector<HTMLButtonElement>('#controls-calibrate')!
  button.disabled = true; button.textContent = 'Hands off the sticks...'
  let most = 0
  const until = performance.now() + 1200
  const sample = () => {
    for (const gp of connectedPads()) gp.axes.slice(0, 4).forEach((v, n) => { if (!isHatAxis(gp, n)) most = Math.max(most, Math.abs(v)) })
    if (performance.now() < until) { requestAnimationFrame(sample); return }
    // The furthest any stick sat at rest, plus room to spare; never so small a breath moves a player.
    const dz = Math.min(0.9, Math.max(0.2, Math.ceil((most + 0.15) * 20) / 20))
    saveControls({ ...clone(controls), deadzone: dz })
    render()
    message.textContent = `At rest the sticks read up to ${Math.round(most * 100)}%: the dead zone is now ${Math.round(dz * 100)}%.`
  }
  requestAnimationFrame(sample)
}

const shortId = (id: string) => id.replace(/\s*\((STANDARD GAMEPAD\s*)?Vendor: \w+ Product: \w+\)/i, '').trim().slice(0, 40)

// -------------------------------------------------------------------- capture
function startCapture(player: 0 | 1, action: Action, kind: 'key' | 'pad', button: HTMLButtonElement) {
  capture?.cancel()
  setCapturing(true)
  button.classList.add('waiting')
  button.textContent = kind === 'key' ? 'Press a key...' : 'Press a button or push a stick...'
  message.textContent = `Player ${player + 1}, ${ACTION_LABELS[action]}: waiting. Esc cancels, Delete clears it.`

  const finish = (apply?: (c: Controls) => string | void) => {
    removeEventListener('keydown', onKey, true)
    cancelAnimationFrame(raf)
    capture = null
    setCapturing(false)
    let note: string | void = undefined
    if (apply) { const c = clone(controls); note = apply(c); saveControls(c) }
    render()
    if (note) message.textContent = note
  }

  const onKey = (e: KeyboardEvent) => {
    e.preventDefault(); e.stopPropagation()
    if (e.code === 'Escape') return finish()
    if (e.code === 'Delete' || e.code === 'Backspace') {
      return finish((c) => { if (kind === 'key') c.players[player].keys[action] = []; else c.players[player].pad[action] = [] })
    }
    if (kind !== 'key') return
    finish((c) => {
      // A key does one thing: take it off anything else it was on.
      let moved = ''
      c.players.forEach((p, pi) => ACTIONS.forEach((a) => {
        if ((pi !== player || a !== action) && p.keys[a].includes(e.code)) {
          p.keys[a] = p.keys[a].filter((k) => k !== e.code); moved = `${describeKey(e.code)} was Player ${pi + 1} ${ACTION_LABELS[a]}; that's now unbound.`
        }
      }))
      c.players[player].keys[action] = [e.code]
      return moved
    })
  }
  addEventListener('keydown', onKey, true)

  // Gamepad: wait for an input that wasn't already held when capture started.
  const pad = () => padsForPlayers()[player] ?? connectedPads()[0] ?? null
  const startHeld = new Set<string>()
  const scan = (gp: Gamepad): PadInput[] => {
    const out: PadInput[] = []
    const ways = Object.keys(DPAD_BUTTONS) as DpadWay[]
    for (const w of ways) if (dpadHeld(gp, w)) out.push({ dpad: w })
    // With no hat, buttons 12-15 are the d-pad and are in already.
    const hat = gp.axes.some((_, n) => isHatAxis(gp, n))
    gp.buttons.forEach((b, n) => { if (b.pressed && (hat || !ways.some((w) => DPAD_BUTTONS[w] === n))) out.push({ button: n }) })
    gp.axes.forEach((v, n) => { if (Math.abs(v) > 0.6 && !isHatAxis(gp, n)) out.push({ axis: n, dir: v < 0 ? -1 : 1 }) })
    return out
  }
  const g0 = pad()
  if (g0) scan(g0).forEach((x) => startHeld.add(JSON.stringify(x)))
  let raf = 0
  const poll = () => {
    const gp = pad()
    if (gp && kind === 'pad') {
      const now = scan(gp)
      for (const k of [...startHeld]) if (!now.some((x) => JSON.stringify(x) === k)) startHeld.delete(k)
      const fresh = now.find((x) => !startHeld.has(JSON.stringify(x)))
      if (fresh) {
        return finish((c) => {
          const cur = c.players[player].pad
          let moved = ''
          ACTIONS.forEach((a) => {
            if (a !== action && cur[a].some((x) => same(x, fresh))) {
              cur[a] = cur[a].filter((x) => !same(x, fresh)); moved = `${describePadInput(fresh)} was ${ACTION_LABELS[a]}; that's now unbound.`
            }
          })
          // Directions keep both kinds: binding a d-pad button leaves the stick alone, and the other way round.
          cur[action] = DIRECTIONS.includes(action)
            ? [...cur[action].filter((x) => ('axis' in x) !== ('axis' in fresh)), fresh]
            : [fresh]
          return moved
        })
      }
    }
    raf = requestAnimationFrame(poll)
  }
  raf = requestAnimationFrame(poll)
  capture = { player, action, kind, cancel: () => finish() }
}

const same = (a: PadInput, b: PadInput) => JSON.stringify(a) === JSON.stringify(b)

// -------------------------------------------------------------------- live test
function liveLoop() {
  if (root && !capture && root.offsetParent !== null) {
    const pads = padsForPlayers()
    for (const i of [0, 1] as const) {
      const held = actionsHeld(i, pads[i])
      for (const a of ACTIONS) root.querySelector(`[data-row="${i}-${a}"]`)?.classList.toggle('held', held.has(a))
      const sends = root.querySelector(`[data-pad-sends="${i}"]`), sent = pads[i] ? padSends(pads[i]!) : ''
      if (sends && sends.textContent !== sent) sends.textContent = sent
      const ring = root.querySelector<HTMLElement>(`[data-stick="${i}"]`), gp = pads[i]
      if (ring) {
        const x = gp?.axes[0] ?? 0, y = gp?.axes[1] ?? 0, out = Math.max(Math.abs(x), Math.abs(y)) > deadzone()
        const dot = ring.firstElementChild as HTMLElement
        dot.style.left = `${50 + x * 50}%`; dot.style.top = `${50 + y * 50}%`
        ring.classList.toggle('out', out)
        const text = root.querySelector(`[data-stick-text="${i}"]`)
        if (text) text.textContent = gp ? `x ${x.toFixed(2)}, y ${y.toFixed(2)}` : 'no gamepad'
      }
    }
  }
  requestAnimationFrame(liveLoop)
}

export { padInputActive }
