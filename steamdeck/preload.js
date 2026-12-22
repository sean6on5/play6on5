// Controller navigation for the menus, so the app needs no mouse on a Steam Deck or a couch PC.
//
//   D-pad / left stick   move between buttons, lists and fields
//   A                    press the highlighted thing (on a list or slider: change it with up/down, A again when done)
//   B                    back: Cancel/Close in a pop-up, otherwise the page's "Back to ..." button
//   LB / RB              previous / next tab on the hub
//   Right stick          scroll
//   View + Menu (hold)   during a game: bring up the game's buttons (Leave the game, Speed ...); B returns to the game
//
// While a game is being played the controller belongs to the game and none of this runs.
const { ipcRenderer } = require('electron')

const DEADZONE = 0.5
const FIRST_REPEAT = 380, REPEAT = 110
const FOCUSABLE = 'button, a[href], input:not([type=hidden]), select, textarea, summary, [tabindex]:not([tabindex="-1"]), [role=button], label.check'

let focused = null          // the highlighted element
let editing = null          // a <select>/range/number being changed with up/down
let gameMenu = false        // the game's buttons, called up in a game with View + Menu
let gameWasShown = false
const held = new Map()      // control -> { since, last }

function css() {
  const s = document.createElement('style')
  s.textContent = `
    .pad-focus { outline: 4px solid #ffd23f !important; outline-offset: 3px !important; box-shadow: 0 0 0 7px rgba(0,0,0,.65) !important; position: relative; z-index: 2; }
    .pad-editing { outline-color: #3fd2ff !important; }
    .pad-hint { position: fixed; left: 50%; bottom: 14px; transform: translateX(-50%); z-index: 2147483647; background: rgba(0,0,0,.85); color: #fff;
      font: 15px system-ui, sans-serif; padding: 6px 14px; border-radius: 8px; pointer-events: none; transition: opacity .3s; }
    html.pad-hide-cursor, html.pad-hide-cursor * { cursor: none !important; }`
  document.head.appendChild(s)
}

let hintEl = null, hintTimer = 0
function hint(text, ms = 2600) {
  if (!hintEl) { hintEl = document.createElement('div'); hintEl.className = 'pad-hint'; document.body.appendChild(hintEl) }
  hintEl.textContent = text; hintEl.style.opacity = '1'
  clearTimeout(hintTimer); hintTimer = setTimeout(() => { hintEl.style.opacity = '0' }, ms)
}

// ------------------------------------------------------------------ what can be reached
const gameEl = () => document.getElementById('game')
const gameShown = () => { const g = gameEl(); return !!g && !g.hidden && g.offsetParent !== null }

function visible(el) {
  if (el.closest('[hidden]') || el.closest('[inert]')) return false
  const r = el.getBoundingClientRect()
  if (r.width < 2 || r.height < 2) return false
  const cs = getComputedStyle(el)
  return cs.visibility !== 'hidden' && cs.display !== 'none' && cs.opacity !== '0'
}

function scope() {
  if (gameMenu) return gameEl()?.querySelector('.bar') ?? document
  const modals = [...document.querySelectorAll('dialog[open]')].filter((d) => { try { return d.matches(':modal') } catch { return true } })
  return modals.length ? modals[modals.length - 1] : document
}

function candidates() {
  const root = scope()
  const set = new Set(root.querySelectorAll(FOCUSABLE))
  // Things the app made clickable without a button (rows, cards): they show a hand cursor.
  for (const el of root.querySelectorAll('tr, li, td, div, span, img')) {
    if (set.has(el)) continue
    if (getComputedStyle(el).cursor === 'pointer' && !(el.parentElement && getComputedStyle(el.parentElement).cursor === 'pointer')) set.add(el)
  }
  return [...set].filter((el) => {
    if (el.disabled) return false
    if (el.matches('label.check') && el.querySelector('input')) return false   // the checkbox itself is reached
    if (el.closest('label.check') && el.matches('input[type=checkbox]')) return visible(el.closest('label.check'))
    return visible(el)
  })
}

const rectOf = (el) => (el.matches('input[type=checkbox], input[type=radio]') && el.closest('label') ? el.closest('label') : el).getBoundingClientRect()

// ------------------------------------------------------------------ highlight
function setFocus(el) {
  if (focused && focused !== el) focused.classList.remove('pad-focus', 'pad-editing')
  focused = el
  if (!el) return
  el.classList.add('pad-focus')
  try { el.focus({ preventScroll: true }) } catch { /* not focusable */ }
  el.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' })
  document.documentElement.classList.add('pad-hide-cursor')
}

function current() {
  if (focused && focused.isConnected && visible(focused) && scope().contains(focused)) return focused
  if (focused) focused.classList.remove('pad-focus', 'pad-editing')
  focused = null
  return null
}

function first() {
  const list = candidates()
  const vh = innerHeight
  const onScreen = list.filter((el) => { const r = rectOf(el); return r.bottom > 0 && r.top < vh })
  const pick = (onScreen.length ? onScreen : list).sort((a, b) => {
    const pa = a.classList.contains('primary') ? 0 : 1, pb = b.classList.contains('primary') ? 0 : 1
    if (scope() !== document && pa !== pb) return pa - pb
    const ra = rectOf(a), rb = rectOf(b)
    return (ra.top - rb.top) || (ra.left - rb.left)
  })[0]
  setFocus(pick ?? null)
}

// Spatial move: the nearest thing that way, favouring ones in line with this one.
function move(dx, dy) {
  const cur = current()
  if (!cur) return first()
  const a = rectOf(cur)
  const ax = (a.left + a.right) / 2, ay = (a.top + a.bottom) / 2
  let best = null, bestScore = Infinity
  for (const el of candidates()) {
    if (el === cur) continue
    const b = rectOf(el)
    let primary, ortho
    if (dx) {
      primary = dx > 0 ? b.left - a.right : a.left - b.right
      if ((dx > 0 ? (b.left + b.right) / 2 <= ax : (b.left + b.right) / 2 >= ax)) continue
      ortho = Math.max(0, Math.max(a.top, b.top) - Math.min(a.bottom, b.bottom))
      if (ortho > 0) ortho += Math.abs((b.top + b.bottom) / 2 - ay) * 0.5
    } else {
      primary = dy > 0 ? b.top - a.bottom : a.top - b.bottom
      if ((dy > 0 ? (b.top + b.bottom) / 2 <= ay : (b.top + b.bottom) / 2 >= ay)) continue
      ortho = Math.max(0, Math.max(a.left, b.left) - Math.min(a.right, b.right))
      ortho += Math.abs((b.left + b.right) / 2 - ax) * 0.15
    }
    const score = Math.max(primary, -8) + ortho * 3
    if (score < bestScore) { bestScore = score; best = el }
  }
  if (best) setFocus(best)
  else if (dy) scrollBy(dy * innerHeight * 0.4)
}

function scrollBy(px) {
  let el = focused?.parentElement
  while (el && el !== document.body) {
    const cs = getComputedStyle(el)
    if (/(auto|scroll)/.test(cs.overflowY) && el.scrollHeight > el.clientHeight + 2) { el.scrollBy({ top: px }); return }
    el = el.parentElement
  }
  const d = scope()
  if (d !== document && d.scrollHeight > d.clientHeight) d.scrollBy({ top: px })
  else window.scrollBy({ top: px })
}

// ------------------------------------------------------------------ actions
// Clicks go through the main process so they count as real presses (file pickers, full screen).
function press(el) {
  el.setAttribute('data-pad-target', '')
  ipcRenderer.send('pad-click')
}

function activate() {
  const el = current()
  if (!el) return first()
  if (el.matches('select, input[type=range], input[type=number]')) {
    editing = el; el.classList.add('pad-editing')
    hint('Up/down to change, A when done')
    return
  }
  if (el.matches('input[type=text], input[type=search], input:not([type]), textarea, input[type=email], input[type=url]')) {
    el.focus()
    hint('Type with the on-screen keyboard (Steam + X on a Steam Deck)')
    return
  }
  press(el)
}

function change(dir) {   // dir: +1 down/right (next), -1 up/left
  const el = editing
  if (el.matches('select')) {
    const opts = [...el.options]
    let i = el.selectedIndex
    do { i += dir } while (opts[i] && opts[i].disabled)
    if (!opts[i]) return
    el.selectedIndex = i
  } else {
    const step = Number(el.step) || 1
    const min = el.min !== '' ? Number(el.min) : -Infinity, max = el.max !== '' ? Number(el.max) : Infinity
    el.value = String(Math.max(min, Math.min(max, (Number(el.value) || 0) - dir * step)))
  }
  el.dispatchEvent(new Event('input', { bubbles: true }))
  el.dispatchEvent(new Event('change', { bubbles: true }))
}

const BACK_TEXT = /^(cancel|close|done|no\b|back to (the )?(start|hub|settings|set-up|setup)|back$)/i
function back() {
  if (editing) { editing.classList.remove('pad-editing'); editing = null; return }
  if (gameMenu) { closeGameMenu(); return }
  const root = scope()
  const buttons = [...root.querySelectorAll('button, a[href], [data-cancel]')].filter((b) => !b.disabled && visible(b))
  const b = buttons.find((x) => x.hasAttribute('data-cancel')) ?? buttons.find((x) => BACK_TEXT.test(x.textContent.trim()))
  if (b) { press(b); return }
  if (root !== document && root.close) root.close()
}

function tab(dir) {
  const navs = [...document.querySelectorAll('.tabs')].filter(visible)
  const nav = navs[0]
  if (!nav) return
  const tabs = [...nav.querySelectorAll('button')].filter((b) => visible(b) && !b.disabled)
  if (!tabs.length) return
  const on = tabs.findIndex((b) => b.classList.contains('on'))
  const next = tabs[(Math.max(on, 0) + dir + tabs.length) % tabs.length]
  press(next)
  setFocus(next)
}

// ------------------------------------------------------------------ the game screen
function openGameMenu() {
  gameMenu = true
  ipcRenderer.send('game-fullscreen', false)
  setTimeout(() => { setFocus(document.getElementById('quit') ?? null); hint('B goes back to the game') }, 150)
}
function closeGameMenu() {
  gameMenu = false
  if (focused) focused.classList.remove('pad-focus', 'pad-editing')
  focused = null; editing = null
  document.activeElement?.blur?.()
  if (gameShown() && autoFullscreen()) ipcRenderer.send('game-fullscreen', true)
}
const autoFullscreen = () => { try { return localStorage.getItem('play6on5.desktop.gameFullscreen') !== '0' } catch { return true } }

// ------------------------------------------------------------------ the loop
function readPads() {
  const s = { up: false, down: false, left: false, right: false, a: false, b: false, lb: false, rb: false, view: false, menu: false, rsy: 0 }
  for (const gp of navigator.getGamepads?.() ?? []) {
    if (!gp || !gp.connected) continue
    const btn = (i) => !!gp.buttons[i]?.pressed
    const ax = (i) => gp.axes[i] ?? 0
    s.up ||= btn(12) || ax(1) < -DEADZONE
    s.down ||= btn(13) || ax(1) > DEADZONE
    s.left ||= btn(14) || ax(0) < -DEADZONE
    s.right ||= btn(15) || ax(0) > DEADZONE
    s.a ||= btn(0); s.b ||= btn(1); s.lb ||= btn(4); s.rb ||= btn(5); s.view ||= btn(8); s.menu ||= btn(9)
    if (Math.abs(ax(3)) > 0.25) s.rsy = ax(3)
  }
  return s
}

// True on the frame a control goes down, and again while held (for repeats when asked).
function edge(name, down, now, repeat) {
  const h = held.get(name)
  if (!down) { held.delete(name); return false }
  if (!h) { held.set(name, { since: now, last: now }); return true }
  if (repeat && now - h.since > FIRST_REPEAT && now - h.last > REPEAT) { h.last = now; return true }
  return false
}

let chordSince = 0
function frame(now) {
  requestAnimationFrame(frame)
  const s = readPads()
  const inGame = gameShown()

  // A game just started: give it the whole screen and the controller.
  if (inGame && !gameWasShown) { gameMenu = false; setFocus(null); editing = null; document.activeElement?.blur?.(); if (autoFullscreen()) setTimeout(() => ipcRenderer.send('game-fullscreen', true), 300) }
  if (!inGame && gameWasShown) gameMenu = false
  gameWasShown = inGame

  if (inGame && !gameMenu) {
    // View + Menu held for half a second: the game's buttons.
    if (s.view && s.menu) { chordSince ||= now; if (now - chordSince > 500) { chordSince = 0; held.clear(); held.set('a', {}); held.set('b', {}); openGameMenu() } }
    else chordSince = 0
    for (const k of Object.keys(s)) if (!s[k]) held.delete(k)
    return
  }
  // Waiting for a button to be bound in Settings > Controls: leave the controller to it.
  if (document.querySelector('.waiting')) { held.clear(); for (const k of Object.keys(s)) if (s[k]) held.set(k, { since: now, last: now }); return }

  if (editing && !(editing.isConnected && visible(editing))) editing = null
  if (edge('up', s.up, now, true)) editing ? change(-1) : move(0, -1)
  if (edge('down', s.down, now, true)) editing ? change(1) : move(0, 1)
  if (edge('left', s.left, now, true)) editing ? change(-1) : move(-1, 0)
  if (edge('right', s.right, now, true)) editing ? change(1) : move(1, 0)
  if (edge('a', s.a, now, false)) { if (editing) { editing.classList.remove('pad-editing'); editing = null } else activate() }
  if (edge('b', s.b, now, false)) back()
  if (edge('lb', s.lb, now, false)) tab(-1)
  if (edge('rb', s.rb, now, false)) tab(1)
  if (s.rsy) scrollBy(s.rsy * 22)
}

window.addEventListener('DOMContentLoaded', () => {
  css()
  // The mouse or touch screen takes over from the highlight.
  addEventListener('mousemove', () => document.documentElement.classList.remove('pad-hide-cursor'), { passive: true })
  addEventListener('pointerdown', () => { if (focused) focused.classList.remove('pad-focus', 'pad-editing'); focused = null; editing = null }, true)
  addEventListener('gamepadconnected', () => hint('Controller ready: D-pad to move, A to press, B to go back'))
  requestAnimationFrame(frame)
})
ipcRenderer.on('update-status', (_e, text) => hint(text, 8000))

// PLAY6ON5_PADTEST: a pretend controller presses a list of buttons and logs what's highlighted (for testing the build).
if (process.env.PLAY6ON5_PADTEST) {
  const steps = process.env.PLAY6ON5_PADTEST.split(',')   // e.g. down,down,a,b
  const btnIdx = { a: 0, b: 1, lb: 4, rb: 5, view: 8, menu: 9, up: 12, down: 13, left: 14, right: 15 }
  let pressed = -1
  const fake = { connected: true, id: 'test pad', axes: [0, 0, 0, 0], get buttons() { return Array.from({ length: 17 }, (_, i) => ({ pressed: i === pressed, value: i === pressed ? 1 : 0 })) } }
  navigator.getGamepads = () => [fake]
  window.addEventListener('load', () => {
    let i = 0
    const next = () => {
      if (i >= steps.length) return
      const s = steps[i++]
      pressed = btnIdx[s]
      setTimeout(() => {
        pressed = -1
        setTimeout(() => {
          const f = document.querySelector('.pad-focus')
          const vis = ['start', 'hub', 'playnow', 'app-settings', 'looks', 'final', 'game'].filter((id) => { const e = document.getElementById(id); return e && !e.hidden })
          console.log(`PADTEST ${s} -> ${f ? f.tagName + (f.id ? '#' + f.id : '') + ' "' + (f.textContent || f.value || '').trim().slice(0, 30) + '"' : 'none'} screen=${vis} dialog=${!!document.querySelector('dialog[open]')}`)
          next()
        }, 250)
      }, 80)
    }
    setTimeout(next, 2500)
  })
}
