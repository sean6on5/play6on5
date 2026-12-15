// Settings › Hacks: NOSE4Web's SNES hacks, grouped as NOSE4Web groups them, on or off for every game
// of the season (and its amounts, where a hack has one). The base ROM's hacks are the starting point;
// what's changed here is saved with the season and laid onto each game's ROM (snes-hacks.ts).
// Available while a season is set up and all through it: a change counts from the next game.
import { openRom, type RomProject } from '../../../NOSE4Web Source/src/core/rom'
import { SNES_HACK_GROUPS } from '../../../NOSE4Web Source/src/core/hackgroups'
import {
  SNES_HACK_TITLES, SNES_AMOUNT_OFF, SNES_AMOUNT_RANGES, SNES_INJURY_TEXTS, SNES_REFEREE_TEXTS, SNES_SHOOTOUT_TEXTS,
  SNES_THREE_ON_THREE_TEXTS, SNES_STAR_TEXTS, snesAmountText, detectSnesHacks, type SnesAmount, type SnesHack,
} from '../../../NOSE4Web Source/src/core/sneshacks'
import {
  RECOMMENDED_SNES_HACKS, APP_SNES_HACKS, BLOCKED_SNES_HACKS, NO_SEASON_HACKS, isSnesAmount,
  seasonHackState, withSeasonHack, withSeasonHacks, recommendedSeasonHacks, type SeasonHacks,
} from '../snes-hacks'
import { SNES_HACK_ABOUT } from './snes-hack-about'
import { esc } from './views'

// Amounts chosen from a list (the list's place is the amount).
const LISTS: Partial<Record<SnesAmount, readonly string[]>> = {
  injuries: SNES_INJURY_TEXTS, referees: SNES_REFEREE_TEXTS, seasonShootout: SNES_SHOOTOUT_TEXTS,
  threeOnThree: SNES_THREE_ON_THREE_TEXTS, threeStars: SNES_STAR_TEXTS,
}
// Amounts that are a setting of the game's (the original's number is "off"): a number, no checkbox.
const SETTINGS: SnesAmount[] = ['penaltyTime', 'goalieHold', 'diveHold', 'goalieWidth', 'goalieOut', 'goalieLine', 'speedBurst', 'turnRate', 'puckFriction']

let opened: { rom: Uint8Array; p: RomProject } | null = null
let notice = ''

export interface HacksHost {
  romBytes(): Uint8Array | null
  hacks(): SeasonHacks
  setHacks(h: SeasonHacks): void
  started: boolean          // the season has begun
  platform: 'snes' | 'genesis'
  intro?: string            // what the hacks are for, in place of the season's words (Play Now's, Sean 2026-12-15)
}

export function renderHacksPage(el: HTMLElement, host: HacksHost) {
  if (host.platform !== 'snes') {
    el.innerHTML = '<div class="box"><h2>Hacks</h2><p class="note">The Hacks page is for the SNES for now. Genesis games use the base ROM\'s hacks as they are.</p></div>'
    return
  }
  const base = host.romBytes()
  if (!base) { el.innerHTML = '<div class="box"><h2>Hacks</h2><p class="note">The hacks need the ROM.</p></div>'; return }
  if (opened?.rom !== base) opened = { rom: base, p: openRom(base) }
  const hacks = host.hacks()
  const now = seasonHackState(base, hacks), rom = detectSnesHacks(base)
  const recommended = recommendedSeasonHacks(base)
  const isRecommended = JSON.stringify(recommended) === JSON.stringify(hacks)
  const changed = Object.keys(hacks.choices).length + Object.keys(hacks.amounts).filter((k) => !(k in hacks.choices)).length
  const why = (h: SnesHack) => APP_SNES_HACKS[h] ?? BLOCKED_SNES_HACKS[h] ?? (now.unknown.includes(h) ? 'This ROM has its own version of this, which is kept.' : now.notOffered?.[h])
  const onCount = Object.values(now.choices).filter(Boolean).length

  const control = (h: SnesHack, locked: boolean) => {
    if (!isSnesAmount(h)) return ''
    const v = now.amounts[h], list = LISTS[h]
    if (list) return `<select data-amount="${h}" ${locked ? 'disabled' : ''}>${list.map((t, i) => `<option value="${i}" ${i === v ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>`
    const [lo, hi] = SNES_AMOUNT_RANGES[h]
    const setting = SETTINGS.includes(h)
    if (!setting && !now.choices[h]) return ''
    const words = snesAmountText(h, v)
    const notes = [words !== String(v) ? words : '', setting && v !== SNES_AMOUNT_OFF[h] ? `the original game's is ${SNES_AMOUNT_OFF[h]}` : ''].filter(Boolean)
    return `<input type="number" data-amount="${h}" min="${lo}" max="${hi}" value="${v}" ${locked ? 'disabled' : ''}>${notes.length ? ` <span class="note">${esc(notes.join(' - '))}</span>` : ''}`
  }
  const row = (h: SnesHack) => {
    const reason = why(h), locked = !!reason
    const amount = isSnesAmount(h) && (LISTS[h] || SETTINGS.includes(h as SnesAmount))
    const differs = h in hacks.choices || h in hacks.amounts
    return `<div class="hack${now.choices[h] ? ' on' : ''}${locked ? ' locked' : ''}">
      <div class="hack-line">
        ${amount ? '' : `<input type="checkbox" data-hack="${h}" ${now.choices[h] ? 'checked' : ''} ${locked ? 'disabled' : ''} aria-label="${esc(SNES_HACK_TITLES[h])}">`}
        <span class="hack-title">${esc(SNES_HACK_TITLES[h])}</span>
        ${RECOMMENDED_SNES_HACKS.includes(h) ? '<span class="tag rec">Recommended</span>' : ''}
        ${differs ? `<span class="tag changed" title="The ROM has it ${rom.choices[h] ? 'on' : 'off'}">Changed</span>` : ''}
        ${control(h, locked)}
      </div>
      ${reason ? `<p class="note">${esc(reason)}</p>` : ''}
      ${SNES_HACK_ABOUT[h] ? `<details><summary>About</summary><p class="note">${esc(SNES_HACK_ABOUT[h])}</p></details>` : ''}
    </div>`
  }

  el.innerHTML = `<div class="box">
    <h2>Hacks</h2>
    <p class="note">${host.intro ?? `NOSE4Web's hacks for the SNES game, as your ROM has them to start with. ${host.started ? 'A change counts from the next game you play or watch.' : 'They can be changed during the season too.'} Hacks change games you play and watch; simmed games play by the sim's own rules.`}</p>
    <p class="note"><b>${onCount}</b> on${changed ? `, <b>${changed}</b> changed from the ROM` : ', as the ROM has them'}.${isRecommended ? ' These are the recommended hacks.' : ''}</p>
    <div class="buttons">
      <button id="hacks-recommended" ${isRecommended ? 'disabled' : ''}>Use the recommended hacks</button>
      <button id="hacks-rom" ${changed ? '' : 'disabled'}>Put back the ROM's hacks</button>
    </div>
    ${notice ? `<p class="error">${esc(notice)}</p>` : ''}
    <p class="hack-jump">${SNES_HACK_GROUPS.map((g) => `<a href="#hacks-${g.id}">${esc(g.title)}</a>`).join(' - ')}</p>
  </div>
  ${SNES_HACK_GROUPS.map((g) => `<div class="box hack-group" id="hacks-${g.id}"><h3>${esc(g.title)}</h3>${g.hacks.map(row).join('')}</div>`).join('')}`
  notice = ''

  // A change is tried on the base ROM before it's kept: NOSE4Web says why if it can't go in.
  const keep = (next: SeasonHacks) => {
    try { withSeasonHacks(opened!.p, next); host.setHacks(next) } catch (e) { notice = (e as Error).message; renderHacksPage(el, host) }
  }
  el.querySelectorAll<HTMLInputElement>('[data-hack]').forEach((c) => c.addEventListener('change', () => keep(withSeasonHack(base, hacks, c.dataset.hack as SnesHack, c.checked))))
  el.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-amount]').forEach((c) => c.addEventListener('change', () => {
    const h = c.dataset.amount as SnesAmount
    const [lo, hi] = SNES_AMOUNT_RANGES[h]
    const v = Math.round(Number(c.value))
    if (!Number.isFinite(v) || (v !== SNES_AMOUNT_OFF[h] && (v < lo || v > hi))) { notice = `${SNES_HACK_TITLES[h]}: a whole number from ${lo} to ${hi}.`; return renderHacksPage(el, host) }
    keep(withSeasonHack(base, hacks, h, v !== SNES_AMOUNT_OFF[h], v))
  }))
  el.querySelector('#hacks-recommended')!.addEventListener('click', () => keep(recommended))
  el.querySelector('#hacks-rom')!.addEventListener('click', () => keep(NO_SEASON_HACKS))
  el.querySelectorAll<HTMLAnchorElement>('.hack-jump a').forEach((a) => a.addEventListener('click', (e) => {
    e.preventDefault(); el.querySelector(a.getAttribute('href')!)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }))
}
