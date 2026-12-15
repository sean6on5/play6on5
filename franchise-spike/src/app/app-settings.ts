// Settings on the start page (Sean 2026-12-15): what belongs to this browser rather than to a season.
// Controls (the same panel as the hub's, with the sticks' calibration), Display (widescreen and
// scanlines, the game screen's own boxes), Play Now's hacks (kept in this browser; a season has its
// own, Settings › Hacks), and Team Looks: a prepared season's teams in the Team editor, to make
// and edit look files without starting a season.
import { showControlsIn } from '../controls'
import { renderHacksPage } from './hacks-page'
import { recommendedSeasonHacks, type SeasonHacks } from '../snes-hacks'
import { readLooksFile, type LooksFile } from './team-looks'
import { presetSeasonLabel, type Preset } from './presets'
import { tell } from './ask'
import { esc } from './views'

type Tab = 'controls' | 'display' | 'hacks' | 'looks'
const TABS: [Tab, string][] = [['controls', 'Controls'], ['display', 'Display'], ['hacks', 'Play Now hacks'], ['looks', 'Team Looks']]

// ---- Play Now's hacks: the recommended ones until changed here.
const HACKS_KEY = 'nhl94-franchise.playnow-hacks'
function keptHacks(): SeasonHacks | null {
  try { const k = localStorage.getItem(HACKS_KEY); return k ? JSON.parse(k) as SeasonHacks : null } catch { return null }
}
export function playNowHacks(rom: Uint8Array): SeasonHacks { return keptHacks() ?? recommendedSeasonHacks(rom) }
function setPlayNowHacks(h: SeasonHacks) { try { localStorage.setItem(HACKS_KEY, JSON.stringify(h)) } catch { /* not kept */ } }

export interface AppSettingsHost {
  rom(): { bytes: Uint8Array; platform: 'snes' | 'genesis' } | null
  leagues(): Record<string, Preset[]>                       // Play Now's leagues and their seasons
  openLooks(presetId: string, files: LooksFile[]): Promise<void>   // presetId 'international': countries
}

let tab: Tab = 'controls'
let looksLeague = 'NHL', looksSeason = ''
const INTL = 'International'

export function renderAppSettings(el: HTMLElement, host: AppSettingsHost) {
  el.innerHTML = `<div class="toggle" id="as-tabs">${TABS.map(([t, label]) => `<button data-as-tab="${t}" class="${t === tab ? 'on' : ''}">${label}</button>`).join('')}</div>
    <div id="as-body"></div>`
  el.querySelectorAll<HTMLButtonElement>('[data-as-tab]').forEach((b) => b.addEventListener('click', () => { tab = b.dataset.asTab as Tab; renderAppSettings(el, host) }))
  const body = el.querySelector<HTMLElement>('#as-body')!
  if (tab === 'controls') controlsTab(body)
  if (tab === 'display') displayTab(body)
  if (tab === 'hacks') hacksTab(body, host)
  if (tab === 'looks') looksTab(body, host)
}

function controlsTab(body: HTMLElement) {
  body.innerHTML = `<div class="box"><h2>Controls</h2><div id="as-controls"></div></div>`
  showControlsIn(body.querySelector<HTMLElement>('#as-controls')!)
}

// The game screen's boxes (widescreen, scanlines) are the settings: changed here, they change there.
function displayTab(body: HTMLElement) {
  const wide = document.getElementById('widescreen') as HTMLInputElement, scan = document.getElementById('scanlines') as HTMLInputElement
  body.innerHTML = `<div class="box"><h2>Display</h2>
    <div class="checks as-display">
      <label class="check"><input type="checkbox" id="as-widescreen" ${wide.checked ? 'checked' : ''}> Widescreen (16:9)</label>
      <p class="note">SNES games show the whole rink across, with the clock, score and line change boxes out in the corners; menus and intermissions have black bars at the sides. It doesn't change how a game plays. From the next game on, in Play Now and in seasons.</p>
      <label class="check"><input type="checkbox" id="as-scanlines" ${scan.checked ? 'checked' : ''}> Scanlines</label>
      <p class="note">Dark lines across the picture, as on an old TV.</p>
    </div>
    <p class="note">Both are kept in this browser, and can be changed under the game screen too.</p></div>`
  const mirror = (mine: string, theirs: HTMLInputElement) => body.querySelector<HTMLInputElement>(mine)!.addEventListener('change', (e) => {
    theirs.checked = (e.target as HTMLInputElement).checked
    theirs.dispatchEvent(new Event('change'))
  })
  mirror('#as-widescreen', wide); mirror('#as-scanlines', scan)
}

function hacksTab(body: HTMLElement, host: AppSettingsHost) {
  const rom = host.rom()
  const page = document.createElement('div')
  body.replaceChildren(page)
  if (!rom) { page.innerHTML = '<div class="box"><h2>Play Now hacks</h2><p class="note">Choose your NHL 94 ROM on the start page first.</p></div>'; return }
  const draw = () => renderHacksPage(page, {
    romBytes: () => rom.bytes, platform: rom.platform, started: false,
    hacks: () => playNowHacks(rom.bytes),
    setHacks: (h) => { setPlayNowHacks(h); draw() },
    intro: "NOSE4Web's hacks for the SNES game in Play Now games, kept in this browser. They start as the recommended ones; a change counts from the next Play Now game. A season has its own hacks (its Settings › Hacks), so these don't change it.",
  })
  draw()
}

function looksTab(body: HTMLElement, host: AppSettingsHost) {
  const rom = host.rom(), leagues = host.leagues()
  const intl = looksLeague === INTL
  if (!intl && !leagues[looksLeague]?.length) looksLeague = Object.keys(leagues).find((k) => leagues[k].length) ?? 'NHL'
  const seasons = intl ? [] : leagues[looksLeague] ?? []
  if (!seasons.some((p) => p.id === looksSeason)) looksSeason = seasons[0]?.id ?? ''
  body.innerHTML = `<div class="box"><h2>Team Looks</h2>
    <p class="note">Make and edit team looks (names, uniforms, logos, banners, organ songs) without starting a season: pick a season, and its teams open in the Team editor with the looks a new season gives them. <b>International</b> is the countries. Export a look to keep it; nothing in here is saved otherwise.</p>
    ${!rom ? '<p class="note">Choose your NHL 94 ROM on the start page first.</p>' : rom.platform !== 'snes' ? '<p class="note">Team looks are for the SNES ROM.</p>' : ''}
    <div class="grid as-looks-pick">
      <label>League <select id="as-looks-league">${[...Object.entries(leagues).filter(([, v]) => v.length).map(([k]) => k), INTL].map((k) => `<option value="${k}"${k === looksLeague ? ' selected' : ''}>${k}</option>`).join('')}</select></label>
      <label${intl ? ' hidden' : ''}>Season <select id="as-looks-season">${seasons.map((p) => `<option value="${p.id}"${p.id === looksSeason ? ' selected' : ''}>${esc(presetSeasonLabel(p.id))}</option>`).join('')}</select></label>
    </div>
    <div class="buttons">
      <button class="primary" id="as-looks-open">Open the Team editor</button>
      <label class="button">Open look files...<input type="file" id="as-looks-file" accept=".json,application/json" multiple hidden></label>
      <label class="button">Open a folder of looks...<input type="file" id="as-looks-folder" webkitdirectory multiple hidden></label>
    </div>
    <p class="note">${intl
      ? 'The Team editor starts with every country (23) in its default look. To edit your own country looks, open your <b>Team Looks\\International</b> folder: every country in it opens, one team each.'
      : "Look files open in the season they're for (where that season is here; else the one picked above), each on its team, ready to change and export again. A folder opens every look in it (and its folders). Country looks open as International."}</p>
    <p id="as-looks-status" class="note"></p></div>`
  const ready = !!rom && rom.platform === 'snes'
  body.querySelectorAll<HTMLButtonElement | HTMLInputElement>('#as-looks-open, #as-looks-file, #as-looks-folder').forEach((b) => { b.disabled = !ready })
  body.querySelector('#as-looks-league')!.addEventListener('change', (e) => { looksLeague = (e.target as HTMLSelectElement).value; looksSeason = ''; looksTab(body, host) })
  body.querySelector('#as-looks-season')!.addEventListener('change', (e) => { looksSeason = (e.target as HTMLSelectElement).value })
  const status = body.querySelector<HTMLElement>('#as-looks-status')!
  const open = async (id: string, files: LooksFile[]) => {
    status.textContent = `Getting the ${id === 'international' ? 'International' : presetSeasonLabel(id)} teams ready...`
    try { await host.openLooks(id, files); status.textContent = '' } catch (e) { console.error(e); status.textContent = (e as Error).message }
  }
  body.querySelector('#as-looks-open')!.addEventListener('click', () => { if (intl) void open('international', []); else if (looksSeason) void open(looksSeason, []) })
  const opened = async (e: Event) => {
    const input = e.target as HTMLInputElement, picked = [...(input.files ?? [])].filter((f) => /\.json$/i.test(f.name))
    input.value = ''
    if (!picked.length) { if (input.id === 'as-looks-folder') await tell('That folder has no look files (.nhl94look.json) in it.'); return }
    const files: LooksFile[] = [], bad: string[] = []
    for (const f of picked) { try { const x = readLooksFile(await f.text()); if (x.looks.length) files.push(x) } catch { bad.push(f.name) } }
    if (!files.length) { await tell(bad.length === 1 ? `${bad[0]} isn't a team look from this app.` : 'None of those files is a team look from this app.'); return }
    if (bad.length) status.textContent = `Left out (not team looks): ${bad.join(', ')}.`
    if (intl) return open('international', files)
    // The season the (first) look starts in, where it's one of this league's; else the one picked.
    const from = files.flatMap((x) => x.looks).find((l) => l.from !== undefined)?.from
    const its = from !== undefined ? seasons.find((p) => p.id.endsWith(`-${from}-${String(from + 1).slice(2)}`)) : undefined
    await open(its?.id ?? looksSeason, files)
  }
  body.querySelector('#as-looks-file')!.addEventListener('change', opened)
  body.querySelector('#as-looks-folder')!.addEventListener('change', opened)
}
