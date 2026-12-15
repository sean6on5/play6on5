// The game screen: as big as the window allows with the game's header and buttons still on
// screen, never stretched out of shape; full screen; and optional scanlines.
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const SCANLINES_KEY = 'nhl94-franchise.scanlines'
import { widescreenOn, setWidescreenOn } from '../snes-widescreen'

export function fitScreen() {
  const game = $('game'), canvas = $<HTMLCanvasElement>('screen'), inner = $('screen-inner'), wrap = inner.parentElement!
  if (game.hidden) return
  const cw = canvas.width || 320, ch = canvas.height || 224
  let availW: number, availH: number
  if (document.fullscreenElement === wrap) {
    availW = wrap.clientWidth; availH = wrap.clientHeight
  } else {
    // Room left once the page above the game and its controls below are on screen.
    inner.style.width = inner.style.height = '0px'
    const top = wrap.getBoundingClientRect().top + window.scrollY
    const below = game.getBoundingClientRect().bottom - wrap.getBoundingClientRect().bottom
    availW = wrap.clientWidth
    availH = window.innerHeight - top - below - 20
  }
  const scale = Math.max(0.5, Math.min(availW / cw, availH / ch))
  const w = Math.floor(cw * scale), h = Math.floor(ch * scale)
  inner.style.width = `${w}px`; inner.style.height = `${h}px`
  inner.style.setProperty('--row', `${h / ch}px`)
}

export function setUpScreen() {
  const wrap = $('screen-inner').parentElement!
  window.addEventListener('resize', fitScreen)
  document.addEventListener('fullscreenchange', () => {
    $('fullscreen').textContent = document.fullscreenElement ? 'Exit full screen' : 'Full screen'
    fitScreen()
  })
  $('fullscreen').addEventListener('click', () => {
    if (document.fullscreenElement) void document.exitFullscreen()
    else void wrap.requestFullscreen?.().catch(() => { /* not allowed: stays in the page */ })
  })
  const scan = $<HTMLInputElement>('scanlines')
  let on = false
  try { on = localStorage.getItem(SCANLINES_KEY) === '1' } catch { /* default off */ }
  scan.checked = on
  wrap.classList.toggle('scanlines', on)
  scan.addEventListener('change', () => {
    wrap.classList.toggle('scanlines', scan.checked)
    try { localStorage.setItem(SCANLINES_KEY, scan.checked ? '1' : '0') } catch { /* not kept */ }
  })
  // Widescreen (SNES games): kept on this device, used from the next game on.
  const wide = $<HTMLInputElement>('widescreen')
  wide.checked = widescreenOn()
  wide.addEventListener('change', () => setWidescreenOn(wide.checked))
}
