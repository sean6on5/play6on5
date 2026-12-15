// Before a game you play or watch (SNES; Sean 2026-11-27): both teams' jerseys, the visitors on the
// left and the home team on the right, each with < and > through its home, away and alternate
// jerseys. It starts on the home team's home uniform and the visitors' away one; clashes are
// allowed. Resolves with [home team's pick, visitors' pick] (snes-matchup.ts jerseys), or null if
// the game is called off.
import { homeHalf } from '../snes-matchup'
import { paint } from './team-editor'
import { matchupSprite } from './matchup-sprite'
import type { AlternateJersey } from '../franchise/team-edits'
import { esc } from './views'
import { gameOptionsHtml, readGameOptions, type GameOptions, type GameOptionsPick } from './game-options'
import { SNES_COLORS } from '../../../NOSE4Web Source/src/core/color'

// top: the team's best five (team-spider.ts topPlayersHtml), under its jersey buttons.
export interface JerseyTeam { tag: string; palette: number[]; alternates?: AlternateJersey[]; top: string; homeHalf?: 0 | 1 }
// spider: both teams on one chart (team-spider.ts matchupSpider), under the VS.
export interface JerseyGame { away: JerseyTeam; home: JerseyTeam; date: string; place: string; note: string; lightAtHome: boolean; action: string; spider: string
  options: GameOptions; overtimeLocked: string | null   // the game's options (game-options.ts)
  // A game watched CPU v CPU (Sean 2026-12-15): Play as away and Play as home beside Watch, so a
  // person can take either team instead.
  pickSide?: boolean }

// players (with pickSide): 0 watched CPU v CPU, 1 a person at home, 2 a person away.
export function pickJerseys(rom: Uint8Array, g: JerseyGame): Promise<{ jerseys: [number, number]; game: GameOptionsPick; players?: number } | null> {
  const options = (t: JerseyTeam) => {
    const h = homeHalf(t.palette, g.lightAtHome, t.homeHalf), half = (k: number) => t.palette.slice(k * 16, k * 16 + 16)
    return [{ name: 'Home', colours: half(h) }, { name: 'Away', colours: half(1 - h) }, ...(t.alternates ?? []).map((a) => ({ name: a.name, colours: a.palette }))]
  }
  const sides = { away: { opts: options(g.away), at: 1 }, home: { opts: options(g.home), at: 0 } }
  const dlg = document.createElement('dialog')
  dlg.className = 'jersey-dialog'
  const side = (k: 'away' | 'home') => `<div class="jd-side" data-side="${k}">
      <div class="jd-banner">${g[k].tag}</div>
      <canvas class="px jd-preview"></canvas>
      <div class="jd-pick"><button data-step="-1" title="Previous jersey">&lt;</button><span class="jd-name"></span><button data-step="1" title="Next jersey">&gt;</button></div>
      <div class="jd-top-wrap">${g[k].top}</div></div>`
  dlg.innerHTML = `<div class="jd-grid">${side('away')}
      <div class="jd-mid"><div class="jd-vs">VS</div><div class="jd-date">${esc(g.date)}</div><div class="note">${esc(g.place)}</div>${g.note ? `<div class="jd-note">${g.note}</div>` : ''}<div class="jd-spider">${g.spider}</div></div>
      ${side('home')}</div>
    ${gameOptionsHtml(g.options, g.overtimeLocked)}
    <p class="jd-buttons">${g.pickSide
      ? '<button data-go="2" title="You control the visitors; the CPU has the home team">Play as away</button> <button data-go="1" title="You control the home team; the CPU has the visitors">Play as home</button> <button class="primary" data-go="0" title="CPU v CPU">Watch</button>'
      : `<button class="primary" data-go>${esc(g.action)}</button>`} <button data-cancel>Cancel</button></p>`
  document.body.appendChild(dlg)
  const draw = (k: 'away' | 'home') => {
    const s = sides[k], box = dlg.querySelector<HTMLElement>(`[data-side="${k}"]`)!
    const o = s.opts[s.at]
    paint(box.querySelector<HTMLCanvasElement>('canvas')!, matchupSprite(k === 'home'), o.colours, 6, true, SNES_COLORS)
    box.querySelector<HTMLElement>('.jd-name')!.textContent = o.name
    box.querySelectorAll<HTMLButtonElement>('[data-step]').forEach((b) => { b.disabled = s.opts.length < 2 })
  }
  for (const k of ['away', 'home'] as const) {
    draw(k)
    dlg.querySelectorAll<HTMLButtonElement>(`[data-side="${k}"] [data-step]`).forEach((b) => b.addEventListener('click', () => {
      const s = sides[k]; s.at = (s.at + Number(b.dataset.step) + s.opts.length) % s.opts.length; draw(k)
    }))
  }
  return new Promise((resolve) => {
    let answer: { jerseys: [number, number]; game: GameOptionsPick; players?: number } | null = null
    dlg.querySelectorAll<HTMLButtonElement>('[data-go]').forEach((b) => b.addEventListener('click', () => {
      answer = { jerseys: [sides.home.at, sides.away.at], game: readGameOptions(dlg, g.options), ...(b.dataset.go ? { players: Number(b.dataset.go) } : {}) }
      dlg.close()
    }))
    dlg.querySelector('[data-cancel]')!.addEventListener('click', () => dlg.close())
    dlg.addEventListener('close', () => { dlg.remove(); resolve(answer) })
    dlg.showModal()
  })
}

// The same panel (banner, jersey with < and >, spider) drawn into a page instead of a dialog: Play
// Now shows it under each team as it's picked (Sean 2026-11-27). Returns the shown jersey's number.
export function jerseyPanel(rom: Uint8Array, host: HTMLElement, t: JerseyTeam, lightAtHome: boolean, start: number, mirror = false): () => number {
  const h = homeHalf(t.palette, lightAtHome, t.homeHalf), half = (k: number) => t.palette.slice(k * 16, k * 16 + 16)
  const opts = [{ name: 'Home', colours: half(h) }, { name: 'Away', colours: half(1 - h) }, ...(t.alternates ?? []).map((a) => ({ name: a.name, colours: a.palette }))]
  let at = Math.min(start, opts.length - 1)
  host.innerHTML = `<div class="jd-side"><div class="jd-banner">${t.tag}</div><canvas class="px jd-preview"></canvas>
    <div class="jd-pick"><button data-step="-1" title="Previous jersey">&lt;</button><span class="jd-name"></span><button data-step="1" title="Next jersey">&gt;</button></div>
    <div class="jd-top-wrap">${t.top}</div></div>`
  const draw = () => {
    paint(host.querySelector<HTMLCanvasElement>('canvas')!, matchupSprite(mirror), opts[at].colours, 6, true, SNES_COLORS)
    host.querySelector<HTMLElement>('.jd-name')!.textContent = opts[at].name
    host.querySelectorAll<HTMLButtonElement>('[data-step]').forEach((b) => { b.disabled = opts.length < 2 })
  }
  host.querySelectorAll<HTMLButtonElement>('[data-step]').forEach((b) => b.addEventListener('click', () => { at = (at + Number(b.dataset.step) + opts.length) % opts.length; draw() }))
  draw()
  return () => at
}
