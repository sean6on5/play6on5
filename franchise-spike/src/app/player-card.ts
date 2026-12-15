// Team editor › Players: a player card (photo, number, name, position, hand, weight, ratings by
// category, a spider chart of the categories, copying to and from other players) and a table of
// the whole roster. Ratings show as letters, for players rather than ROM hackers:
//   rating steps 0-6 (the game's 25-29 ... 99-100): F E D C B A S
//   fighting (the high bits of the hand/fighting value, 0-7: 0 14 28 ... 100): No F E D C B A S,
//   No being a player who never fights (McMarkis's fights need a fighting rating to start one).
import { DEFENCE_PREFS, FORWARD_PREFS, prefFor, prefOf } from '../franchise/position-lines'
import { withCollegePotential, bioHtml, bioOf } from './bio'
import type { GameConfig } from '../../../NOSE4Web Source/src/core/games'
import type { RomProject } from '../../../NOSE4Web Source/src/core/rom'
import type { Picture } from '../../../NOSE4Web Source/src/core/graphics'
import { attributeText } from '../../../NOSE4Web Source/src/core/attributes'
import { overallRating } from '../../../NOSE4Web Source/src/core/rating'
import { colourPhotoFromImage, PHOTO_SIZE } from '../../../NOSE4Web Source/src/core/photos'
import { snesPhotoPalette, snesPhotoRgbs } from '../../../NOSE4Web Source/src/core/snesphotos'
import { photoUniform, skillPhotoOf, skillPhotoPicture } from '../skill-photos'
import type { LeagueTeam } from '../league-data'
import { roleOf, countRole, ROSTER_MOST, GOALIES_MOST, SKATER_GROUP_MOST, type AddedPlayer, type PlayerEdit, type TeamEdit } from '../franchise/team-edits'
import type { Franchise } from './franchise'
import { esc } from './views'

export const RATING_LETTERS = ['F', 'E', 'D', 'C', 'B', 'A', 'S']
export const FIGHT_LETTERS = ['No', 'F', 'E', 'D', 'C', 'B', 'A', 'S']
const letter = (v: number) => RATING_LETTERS[v] ?? String(v)
// Each letter's colour, F to S (as the rating dropdowns are coloured).
export const GRADE_COLOURS = ['#ff6b6b', '#f08a6a', '#f0b36a', '#e8e8e8', '#7fd6e0', '#7fe08a', '#ffd24a']

// Skater attributes: 0 Wgt 1 Agl 2 Spd 3 OfA 4 DfA 5 ShP 6 Chk 7 H/F 8 StH 9 ShA 10 End 11 Rgh 12 Pas 13 Agr.
// Goalie attributes: 0 Wgt 1 Agl 2 Spd 3 OfA 4 DfA 5 PkC 6 - 7 GlH 8 - 9 - 10 StR 11 StL 12 GvR 13 GvL.
const HF = 7
type Rating = [number | 'fight', string]
const SKATER_GROUPS: [string, Rating[], boolean][] = [
  ['Skating', [[2, 'Speed'], [1, 'Agility']], true],
  ['Awareness', [[3, 'Off. aware'], [4, 'Def. aware']], true],
  ['Shooting', [[9, 'Shot acc.'], [5, 'Shot pow.']], true],
  ['Finesse', [[8, 'Stick hand'], [12, 'Passing']], true],
  ['Physical', [[6, 'Checking'], ['fight', 'Fighting'], [10, 'Endurance']], true],
  // Not on the chart. Shooting bias (the game's Rgh column): higher shoots more, neither good nor bad,
  // so it has no colour; Aggression: higher takes more penalties, so its colours run the other way.
  ['Behavior', [[11, 'Shooting bias'], [13, 'Aggression']], false],
]
// Two columns: mobility and awareness, glove side and stick side. (Goalies' speed and agility are
// "Mobility", Sean 2026-11-23.)
const GOALIE_GROUPS: [string, Rating[], boolean][] = [
  ['Mobility', [[2, 'Speed'], [1, 'Agility']], true],
  ['Glove side', [[12, 'Glove R'], [13, 'Glove L']], true],
  ['Awareness', [[3, 'Off. aware'], [4, 'Def. aware'], [5, 'Puck con.']], true],
  ['Stick side', [[10, 'Stick R'], [11, 'Stick L']], true],
]
const GLOVE = 7
// Short headings for the All players table (the full names show on hover).
const SHORT: Record<string, string> = {
  Speed: 'Spd', Agility: 'Agl', 'Off. aware': 'OfA', 'Def. aware': 'DfA', 'Shot acc.': 'ShA', 'Shot pow.': 'ShP', 'Stick hand': 'StH',
  Passing: 'Pas', Checking: 'Chk', Fighting: 'Fgt', Endurance: 'End', 'Shooting bias': 'SBi', Aggression: 'Agr', 'Puck con.': 'PkC',
  'Glove R': 'GvR', 'Glove L': 'GvL', 'Stick R': 'StR', 'Stick L': 'StL',
}
const fightOf = (hf: number) => hf >> 1
const rightOf = (hf: number) => (hf & 1) === 1

export interface CardHost {
  game: GameConfig
  f: Franchise
  key: string
  original: LeagueTeam                  // the team as the league file has it
  edit: TeamEdit
  base: RomProject | null               // the base ROM (SNES photos)
  look: number                          // the team's place in the ROM (its photo colours)
  uniforms: [number[], number[]]        // the home and away uniforms' 16 colours (skill photos are drawn in one)
  notice: string
  change(next: TeamEdit, notice?: string, renumber?: (k: number) => number | null): void
  changeOther(key: string, next: TeamEdit, notice?: string): void
  paint(canvas: HTMLCanvasElement, pic: Picture, palette: number[], scale: number): void
  pictureToPng(pic: Picture, palette: number[]): Promise<Uint8Array>
  readImage(file: Blob, w: number, h: number): Promise<{ image: { rgba: Uint8Array | Uint8ClampedArray; width: number; height: number }; resized: boolean; from: string }>
  download(bytes: Uint8Array, name: string): void
}

let view: 'card' | 'table' = 'card'
const picked = new Map<string, number>()            // the player on the card, by team
let copying: { mode: 'toAll' | 'toRatings' | 'fromAll' | 'fromRatings'; team: string } | null = null

// ------------------------------------------------------------------ the roster as edited

const goalieCount = (t: { goalieNibbles: number[] }) => { for (let i = 3; i >= 0; i--) if (t.goalieNibbles[i]) return i + 1; return 0 }
type RT = LeagueTeam & { forwards: number }
// Roles and players by roster index: the league file's, then the ones created here.
function roles(t: LeagueTeam, e: TeamEdit): ('G' | 'F' | 'D')[] {
  return Array.from({ length: t.players.length + (e.added?.length ?? 0) }, (_, k) => roleOf(t as RT, e, k))
}
function playersOf(t: LeagueTeam, e: TeamEdit): PlayerEdit[] {
  return [
    ...t.players.map((p, k) => {
      const x = e.players?.[k]
      const pref = x?.pref ?? prefOf(p as never)
      return x ? { ...x, attributes: [...x.attributes], ...(pref ? { pref } : {}) } : { name: p.name, jersey: p.jersey, attributes: [...p.attributes], ...(pref ? { pref } : {}) }
    }),
    ...(e.added ?? []).map(({ role: _r, ...p }) => ({ ...p, attributes: [...p.attributes] })),
  ]
}
// The edit with `players`: the league file's (dropped where every one is as the file has him), and
// the created ones (keeping their roles).
function withPlayers(t: LeagueTeam, e: TeamEdit, players: PlayerEdit[]): TeamEdit {
  const n = t.players.length, own = players.slice(0, n)
  const same = own.every((p, k) => !p.photo && !p.photoOf && p.name === t.players[k].name && p.jersey === t.players[k].jersey && (p.pref ?? undefined) === prefOf(t.players[k] as never)
    && p.attributes.every((v, a) => v === t.players[k].attributes[a]))
  const next = { ...e }
  if (same) delete next.players; else next.players = own
  if (e.added?.length) next.added = e.added.map((a, j) => ({ ...players[n + j], role: a.role }))
  return next
}
// A new player: every rating C, a number nobody on the team wears, and the game's default picture.
function newPlayer(t: LeagueTeam, players: PlayerEdit[], goalie: boolean, role: 'G' | 'F' | 'D'): AddedPlayer {
  const taken = new Set(players.map((p) => p.jersey))
  const start = goalie ? 30 : 10
  let n = start; while (n < 100 && taken.has(parseInt(String(n), 16))) n++
  if (n >= 100) n = 0
  const attributes = goalie
    ? [7, 3, 3, 3, 3, 3, 0, 0, 0, 0, 3, 3, 3, 3]                 // 196 lb, catches left
    : [7, 3, 3, 3, 3, 3, 3, (2 << 1) | 0, 3, 3, 3, 3, 3, 3]     // 196 lb, shoots left, fighting E
  const name = goalie ? 'New Goalie' : 'New Player'
  const same = players.filter((p) => p.name.startsWith(name)).length
  void t
  return { role, name: same ? `${name} ${same + 1}` : name, jersey: parseInt(String(n), 16), attributes }
}
const jerseyText = (j: number) => j.toString(16).padStart(2, '0')

// ------------------------------------------------------------------ controls

// How a rating's letter is coloured: better is gold (most), more aggression is red (Aggression), or no colour (Shooting bias).
const COLOUR_WAY: Record<string, 'none' | 'reversed'> = { 'Shooting bias': 'none', Aggression: 'reversed' }
function ratingSelect(attr: string, v: number, label: string): string {
  const opts = Array.from({ length: 7 }, (_, x) => x)
  if (!opts.includes(v)) opts.push(v)
  const way = COLOUR_WAY[label], shade = way === 'none' ? 'plain' : `r${way === 'reversed' ? 6 - Math.min(v, 6) : Math.min(v, 6)}`
  return `<select class="pc-rate ${shade}" data-set="${attr}" aria-label="${esc(label)}">${opts.map((x) => `<option value="${x}"${x === v ? ' selected' : ''}>${esc(letter(x))}</option>`).join('')}</select>`
}
function fightSelect(attr: string, hf: number): string {
  const f = fightOf(hf)
  return `<select class="pc-rate f${f}" data-set="${attr}" aria-label="Fighting">${FIGHT_LETTERS.map((t, x) => `<option value="${x}"${x === f ? ' selected' : ''}>${t}</option>`).join('')}</select>`
}
function handSelect(attr: string, goalie: boolean, value: number): string {
  const right = goalie ? value === 1 : rightOf(value)
  return `<select data-set="${attr}" aria-label="${goalie ? 'Catches' : 'Shoots'}"><option value="0"${right ? '' : ' selected'}>${goalie ? 'Catches' : 'Shoots'} L</option><option value="1"${right ? ' selected' : ''}>${goalie ? 'Catches' : 'Shoots'} R</option></select>`
}
function weightSelect(attr: string, game: GameConfig, goalie: boolean, v: number): string {
  const kind = (goalie ? game.goalieAttributeKinds : game.playerAttributeKinds)[0]
  return `<select data-set="${attr}" aria-label="Weight">${Array.from({ length: 16 }, (_, x) => x).map((x) => `<option value="${x}"${x === v ? ' selected' : ''}>${esc(attributeText(kind, x) ?? String(x))} lb</option>`).join('')}</select>`
}

// A change from a control: "k:what" with what = a, fight, hand, glove, name, jersey, pos.
// The preferred position within his group (C, LW, RW for a forward; LD, RD for a defenceman), or
// "Any" (he fits anywhere in it). Only the app's lines use it: NHL 94 knows just F, D and G.
function prefSelect(k: number, p: PlayerEdit, role: 'G' | 'F' | 'D'): string {
  const list = role === 'F' ? FORWARD_PREFS : DEFENCE_PREFS
  const cur = prefFor(p as never, role) ?? ''
  return `<select data-set="${k}:pref" aria-label="Preferred position" title="Preferred position, for building lines">${['', ...list].map((x) => `<option value="${x}"${x === cur ? ' selected' : ''}>${x || 'Any'}</option>`).join('')}</select>`
}
function applySet(p: PlayerEdit, what: string, value: string): PlayerEdit {
  const out = { ...p, attributes: [...p.attributes] }
  if (what === 'pref') { if (value) out.pref = value; else delete out.pref; return out }
  if (what === 'fight') out.attributes[HF] = (Number(value) << 1) | (out.attributes[HF] & 1)
  else if (what === 'hand') out.attributes[HF] = (out.attributes[HF] & ~1) | Number(value)
  else if (what === 'glove') out.attributes[GLOVE] = Number(value)
  else if (/^\d+$/.test(what)) out.attributes[Number(what)] = Number(value)
  return out
}

// ------------------------------------------------------------------ the spider chart

export function spider(axes: { label: string; value: number }[], compact = false): string {
  // compact: drawn small (beside a team in the header), so bigger lettering and a smaller web.
  const W = compact ? 480 : 420, H = compact ? 330 : 290, cx = W / 2, cy = H / 2 + (compact ? 10 : 8), R = compact ? 92 : 88, n = axes.length
  const big = compact ? ' style="font-size:24px"' : '', bigGrade = compact ? 'font-size:26px;' : ''
  const SHORT_AXIS: Record<string, string> = { 'Star power': 'Stars', Goaltending: 'Goalies' }
  const name = (l: string) => (compact ? SHORT_AXIS[l] ?? l : l)
  const pt = (i: number, r: number) => { const a = -Math.PI / 2 + (i * 2 * Math.PI) / n; return [cx + r * Math.cos(a), cy + r * Math.sin(a)] }
  const ring = (f: number) => axes.map((_, i) => pt(i, R * f).join(',')).join(' ')
  const shape = axes.map((x, i) => pt(i, R * Math.max(0.04, x.value)).join(',')).join(' ')
  const grade = (v: number) => Math.round(v * 6)
  const overall = grade(axes.reduce((s, x) => s + x.value, 0) / axes.length)
  return `<svg class="pc-spider" viewBox="0 0 ${W} ${H}" role="img" aria-label="Ratings by category">
    ${[1 / 3, 2 / 3, 1].map((f) => `<polygon points="${ring(f)}" class="ring"/>`).join('')}
    ${axes.map((_, i) => { const [x, y] = pt(i, R); return `<line x1="${cx}" y1="${cy}" x2="${x}" y2="${y}" class="axis"/>` }).join('')}
    <polygon points="${shape}" class="shape" style="fill:${GRADE_COLOURS[overall]}40;stroke:${GRADE_COLOURS[overall]}"/>
    ${axes.map((x, i) => { const [px, py] = pt(i, R * Math.max(0.04, x.value)); return `<circle cx="${px}" cy="${py}" r="4" fill="${GRADE_COLOURS[grade(x.value)]}"/>` }).join('')}
    ${axes.map((x, i) => {
      // Each label beside its corner, never over the web: side labels run away from it (ending at a
      // left corner, starting at a right one), the top one sits above (its grade under it, still
      // clear of the web), bottom ones below.
      const a = -Math.PI / 2 + (i * 2 * Math.PI) / n, c = Math.cos(a), sn = Math.sin(a)
      const [vx, vy] = pt(i, R)
      const line = compact ? 26 : 13, gap = compact ? 18 : 12
      const anchor = Math.abs(c) < 0.3 ? 'middle' : c > 0 ? 'start' : 'end'
      const lx = vx + c * gap
      const ly = sn < -0.6 ? vy - gap - line - 4 : sn > 0.6 ? vy + gap + 4 : vy - line / 2 + sn * gap
      return `<text x="${lx}" y="${ly}" text-anchor="${anchor}" dominant-baseline="middle"${big}><tspan class="lbl">${esc(name(x.label))}</tspan><tspan x="${lx}" dy="${compact ? 26 : 13}" class="grade" style="${bigGrade}fill:${GRADE_COLOURS[grade(x.value)]}">${letter(grade(x.value))}</tspan></text>`
    }).join('')}
  </svg>`
}

// The chart for a player's ratings.
export const spiderFor = (attrs: number[], goalie: boolean) => spider(categoryAxes(goalie ? GOALIE_GROUPS : SKATER_GROUPS, attrs))

function categoryAxes(groups: typeof SKATER_GROUPS, attrs: number[]) {
  return groups.filter(([, , chart]) => chart).map(([label, list]) => ({
    label,
    value: list.reduce((s, [a]) => s + (a === 'fight' ? fightOf(attrs[HF]) / 7 : Math.min(6, attrs[a]) / 6), 0) / list.length,
  }))
}

// ------------------------------------------------------------------ the page

export function renderPlayers(el: HTMLElement, h: CardHost) {
  const t = h.original, e = h.edit, game = h.game
  const players = playersOf(t, e), role = roles(t, e)
  const order = [...players.keys()].sort((a, b) => 'GFD'.indexOf(role[a]) - 'GFD'.indexOf(role[b]) || a - b)
  let k = picked.get(h.key) ?? order[0]
  if (k === undefined || k >= players.length) k = order[0]
  picked.set(h.key, k)

  const full = players.length >= ROSTER_MOST, goalies = role.filter((r) => r === 'G').length
  const canSkater = !full && (countRole(t as RT, e, 'F') < SKATER_GROUP_MOST || countRole(t as RT, e, 'D') < SKATER_GROUP_MOST)
  const tabs = `<div class="pc-top-row"><div class="toggle pc-view"><button data-view="card" class="${view === 'card' ? 'on' : ''}">Player card</button><button data-view="table" class="${view === 'table' ? 'on' : ''}">All players</button></div>
    <div class="buttons"><button class="small" id="pc-new-skater"${canSkater ? '' : ' disabled'} title="${full ? `A roster has at most ${ROSTER_MOST} players.` : 'A new forward, every rating C'}">Create player</button>
    <button class="small" id="pc-new-goalie"${!full && goalies < GOALIES_MOST ? '' : ' disabled'} title="${full ? `A roster has at most ${ROSTER_MOST} players.` : goalies >= GOALIES_MOST ? `A team has at most ${GOALIES_MOST} goalies.` : 'A new goalie, every rating C'}">Create goalie</button>
    <span class="note">${players.length} of ${ROSTER_MOST} players</span></div></div>`
  el.innerHTML = `<div class="box"><h3>Players</h3>
    ${tabs}
    ${h.notice ? `<p class="note">${esc(h.notice)}</p>` : ''}
    <div id="pc-body"></div>
    <p><button id="pc-reset" class="small"${e.players || e.positions || e.added?.length ? '' : ' disabled'}>Reset every player</button></p></div>`
  el.querySelectorAll<HTMLButtonElement>('[data-view]').forEach((b) => b.addEventListener('click', () => { view = b.dataset.view as typeof view; copying = null; renderPlayers(el, h) }))
  el.querySelector('#pc-reset')!.addEventListener('click', () => {
    const n = { ...e }; delete n.players; delete n.positions; delete n.added
    h.change(n, 'Every player put back as the league file has him; created players removed.')
  })
  const create = (goalie: boolean) => {
    const r: 'G' | 'F' | 'D' = goalie ? 'G' : countRole(t as RT, e, 'F') < SKATER_GROUP_MOST ? 'F' : 'D'
    const made = newPlayer(t, players, goalie, r)
    const added = [...(e.added ?? []), made]
    picked.set(h.key, t.players.length + added.length - 1); view = 'card'
    h.change({ ...withPlayers(t, e, players), added }, `${made.name} created: name him, set his number and ratings.`)
  }
  el.querySelector('#pc-new-skater')!.addEventListener('click', () => create(false))
  el.querySelector('#pc-new-goalie')!.addEventListener('click', () => create(true))
  const body = el.querySelector<HTMLElement>('#pc-body')!

  const save = (next: PlayerEdit[], notice = '', positions = e.positions) => {
    const n = withPlayers(t, e, next)
    if (positions && Object.keys(positions).length) n.positions = positions; else delete n.positions
    h.change(n, notice)
  }
  // Every control: data-set="k:what".
  const wire = (root: HTMLElement) => {
    root.querySelectorAll<HTMLSelectElement>('select[data-set]').forEach((s) => s.addEventListener('change', () => {
      const [ks, what] = s.dataset.set!.split(':'), i = Number(ks)
      if (what === 'pos') {
        const to = s.value as 'F' | 'D', moved = `${players[i].name} now plays ${to === 'F' ? 'forward' : 'defence'}: he's in the lines' ${to === 'F' ? 'forward' : 'defence'} pool.`
        if (countRole(t as RT, e, to) >= SKATER_GROUP_MOST) { s.value = role[i]; h.notice = `A team has at most ${SKATER_GROUP_MOST} ${to === 'F' ? 'forwards' : 'defencemen'}.`; return renderPlayers(el, h) }
        if (i >= t.players.length) {
          const added = (e.added ?? []).map((a, j) => (j === i - t.players.length ? { ...a, role: to } : a))
          return h.change({ ...withPlayers(t, { ...e, added }, players), added }, moved)
        }
        const pos = { ...(e.positions ?? {}) }, g = goalieCount(t as never)
        const own = i - g < (t as unknown as { forwards: number }).forwards ? 'F' : 'D'
        if (to === own) delete pos[i]; else pos[i] = to
        return save(players, moved, pos)
      }
      const next = players.slice(); next[i] = applySet(players[i], what, s.value); save(next)
    }))
    root.querySelectorAll<HTMLInputElement>('input[data-name]').forEach((inp) => inp.addEventListener('change', () => {
      const i = Number(inp.dataset.name), name = inp.value.replace(/[^\x20-\x7d]/g, '').trim().slice(0, 24)
      if (!name) { inp.value = players[i].name; return }
      const next = players.slice(); next[i] = { ...players[i], name }
      save(next, name !== inp.value.trim() ? `${name}: only the characters the game can show are kept.` : '')
    }))
    root.querySelectorAll<HTMLInputElement>('input[data-jersey]').forEach((inp) => inp.addEventListener('change', () => {
      const i = Number(inp.dataset.jersey), n = inp.value.trim()
      if (!/^\d{1,2}$/.test(n)) { inp.value = jerseyText(players[i].jersey); return }
      const next = players.slice(); next[i] = { ...players[i], jersey: parseInt(n.padStart(2, '0'), 16) }
      const sharing = players.filter((p, x) => x !== i && p.jersey === next[i].jersey).map((p) => p.name)
      save(next, sharing.length ? `${sharing.join(', ')} ${sharing.length === 1 ? 'wears' : 'wear'} number ${n.padStart(2, '0')} too.` : '')
    }))
  }

  if (view === 'table') { body.innerHTML = tableHtml(t, players, role, order, game); wire(body); return }

  // ---------------------------------------------------------------- the card
  const p = players[k], goalie = role[k] === 'G', a = p.attributes
  const groups = goalie ? GOALIE_GROUPS : SKATER_GROUPS
  const snes = game.platform === 'snes' && !!h.base
  // Every player shows the picture for his hand and best skill, in his home or away uniform (Sean
  // 2026-12-10, picked at random but the same each time), unless he has a picture made here, which stays in the team's photo colours.
  const own = p.photo && p.photo !== 'default' ? p.photo : null
  const skill = snes && !own ? skillPhotoOf(a, goalie) : null
  const photo = !snes ? null : own ? { picture: own, own: true } : { picture: skillPhotoPicture(skill!, PHOTO_SIZE), own: false }

  const fileName = `${p.name.replace(/[^A-Za-z0-9]+/g, '_')}_photo.png`
  const copyLabels = { toAll: 'Copy all info to...', toRatings: 'Copy ratings to...', fromAll: 'Copy all info from...', fromRatings: 'Copy ratings from...' }

  body.innerHTML = `<div class="pc">
    <div class="pc-photo">
      ${photo ? `<canvas class="px"></canvas>
        <div class="buttons"><label class="button small">Import...<input type="file" accept="image/*" hidden id="pc-import"></label><button class="small" id="pc-export">Export</button></div>
        ${own ? '<button class="small" id="pc-default">Use the skill photo</button>' : ''}` : '<p class="note">No player photos for this game.</p>'}
    </div>
    <div class="pc-id">
      <select id="pc-pick" aria-label="Player">${order.map((x) => `<option value="${x}"${x === k ? ' selected' : ''}>${role[x]}${role[x] !== 'G' && prefFor(players[x] as never, role[x]) ? ` ${prefFor(players[x] as never, role[x])}` : ''} - #${jerseyText(players[x].jersey)} ${esc(players[x].name)}</option>`).join('')}</select>
      <div class="pc-name"><span>#</span><input class="pc-num" data-jersey="${k}" value="${jerseyText(p.jersey)}" maxlength="2" inputmode="numeric" aria-label="Number"><input class="pc-pname" data-name="${k}" value="${esc(p.name)}" maxlength="24" aria-label="Name"><span class="pc-ovr" title="Overall, as NOSE4Web works it out">${overallRating(a, goalie, game)}</span></div>
      <div class="pc-basics">
        ${goalie ? '<select disabled aria-label="Position"><option>Goalie</option></select>' : `<select data-set="${k}:pos" aria-label="Position"><option value="F"${role[k] === 'F' ? ' selected' : ''}>Forward</option><option value="D"${role[k] === 'D' ? ' selected' : ''}>Defence</option></select>`}
        ${goalie ? '' : prefSelect(k, players[k], role[k])}
        ${handSelect(`${k}:${goalie ? 'glove' : 'hand'}`, goalie, goalie ? a[GLOVE] : a[HF])}
        ${weightSelect(`${k}:0`, game, goalie, a[0])}
      </div>
      ${bioHtml(h.f.isCollege ? withCollegePotential(bioOf(players[k]) ?? bioOf(t.players[k]), overallRating(a, goalie, game)) : bioOf(players[k]) ?? bioOf(t.players[k]), goalie, h.f.league.extra?.league ?? 'NHL', Number(h.f.structure.season?.slice(0, 4)) || undefined)}
      ${k >= t.players.length ? '<p><button class="small" id="pc-remove">Remove this player</button> <span class="note">Created here, so he can be removed.</span></p>' : ''}
      <div class="pc-copy">
      ${(Object.keys(copyLabels) as (keyof typeof copyLabels)[]).map((m) => `<button class="small${copying?.mode === m ? ' on' : ''}" data-copy="${m}">${copyLabels[m]}</button>`).join('')}
      ${copying ? copyPanel(h, k, goalie) : ''}
    </div>
    </div>
    <div class="pc-groups${goalie ? ' goalie' : ''}">${groups.map(([title, list]) => `<div class="pc-group"><h4>${title}</h4>${list.map(([attr, label]) =>
      `<label><span>${label}</span>${attr === 'fight' ? fightSelect(`${k}:fight`, a[HF]) : ratingSelect(`${k}:${attr}`, a[attr], label)}</label>`).join('')}</div>`).join('')}</div>
    <div class="pc-chart">${spider(categoryAxes(groups, a))}</div>
  </div>`
  wire(body)
  body.querySelector('#pc-remove')?.addEventListener('click', () => {
    const n = t.players.length, j = k - n
    const added = (e.added ?? []).filter((_, x) => x !== j)
    const kept = players.filter((_, x) => x !== k)
    const next = withPlayers(t, { ...e, added }, kept)
    if (!added.length) delete next.added; else next.added = added.map((a, x) => ({ ...kept[n + x], role: a.role }))
    picked.delete(h.key)
    h.change(next, `${p.name} removed.`, (x) => (x === k ? null : x > k ? x - 1 : x))
  })
  body.querySelector<HTMLSelectElement>('#pc-pick')!.addEventListener('change', (ev) => { picked.set(h.key, Number((ev.target as HTMLSelectElement).value)); copying = null; h.notice = ''; renderPlayers(el, h) })

  // Photo: drawn in the team's photo colours; imported pictures are matched to them.
  if (photo && h.base) {
    const palette = own ? snesPhotoPalette(h.base, h.look) : h.uniforms[photoUniform(p.name)]
    // The skill photo at the largest whole size that fills the card's box (48 x 3).
    h.paint(body.querySelector('canvas')!, own ? photo.picture : skillPhotoPicture(skill!, PHOTO_SIZE * 3), palette, own ? 3 : 1)
    body.querySelector('#pc-export')!.addEventListener('click', async () => h.download(await h.pictureToPng(photo.picture, palette), fileName))
    body.querySelector('#pc-default')?.addEventListener('click', () => {
      const next = players.slice(); next[k] = { ...p }
      delete next[k].photo; save(next, 'He shows the skill photo again.')
    })
    body.querySelector<HTMLInputElement>('#pc-import')!.addEventListener('change', async (ev) => {
      const input = ev.target as HTMLInputElement, file = input.files?.[0]; input.value = ''
      if (!file) return
      try {
        const { image, resized, from } = await h.readImage(file, PHOTO_SIZE, PHOTO_SIZE)
        const pic = colourPhotoFromImage(image.rgba, image.width, image.height, snesPhotoRgbs(h.base!, h.look))
        const next = players.slice(); next[k] = { ...p, photo: pic }
        save(next, `Photo imported${resized ? `, fitted from ${from} to ${PHOTO_SIZE}x${PHOTO_SIZE}` : ''}, in the team's photo colours.`)
      } catch (err) { h.notice = `${file.name}: ${(err as Error).message}`; renderPlayers(el, h) }
    })
  }

  // Copying to and from other players, on this team or another.
  body.querySelectorAll<HTMLButtonElement>('[data-copy]').forEach((b) => b.addEventListener('click', () => {
    const m = b.dataset.copy as NonNullable<typeof copying>['mode']
    copying = copying?.mode === m ? null : { mode: m, team: copying?.team ?? h.key }
    renderPlayers(el, h)
  }))
  body.querySelector<HTMLSelectElement>('#pc-copy-team')?.addEventListener('change', (ev) => { copying = { ...copying!, team: (ev.target as HTMLSelectElement).value }; renderPlayers(el, h) })
  body.querySelector('#pc-copy-go')?.addEventListener('click', () => {
    const other = Number(body.querySelector<HTMLSelectElement>('#pc-copy-player')!.value)
    doCopy(h, k, copying!.team, other, copying!.mode)
    copying = null
  })
}

function copyPanel(h: CardHost, k: number, goalie: boolean): string {
  const f = h.f, c = copying!
  const teams = [...f.refs].sort((a, b) => a.name.localeCompare(b.name))
  const ref = f.byKey.get(c.team)!, ot = f.baseLeague.teams[ref.index], oe = f.teamEdit(c.team)
  const op = playersOf(ot, oe), orole = roles(ot, oe)
  const choices = op.map((p, x) => ({ p, x })).filter(({ x }) => (orole[x] === 'G') === goalie && !(c.team === h.key && x === k))
  const to = c.mode.startsWith('to')
  return `<div class="pc-copy-panel">
    <label>${to ? 'To' : 'From'} <select id="pc-copy-team">${teams.map((r) => `<option value="${r.key}"${r.key === c.team ? ' selected' : ''}>${esc(r.name)}</option>`).join('')}</select></label>
    <select id="pc-copy-player" aria-label="Player">${choices.map(({ p, x }) => `<option value="${x}">#${jerseyText(p.jersey)} ${esc(p.name)}</option>`).join('')}</select>
    <button class="small primary" id="pc-copy-go"${choices.length ? '' : ' disabled'}>Copy</button>
    <p class="note">${c.mode.endsWith('All') ? 'All info: number, name, hand, weight, ratings and photo.' : 'Ratings: every rating and fighting; his number, name, hand, weight and photo stay.'} ${goalie ? 'Goalies with goalies.' : 'Skaters with skaters.'}</p>
  </div>`
}

function doCopy(h: CardHost, k: number, otherKey: string, other: number, mode: NonNullable<typeof copying>['mode']) {
  const f = h.f
  const teamOf = (key: string) => { const ref = f.byKey.get(key)!; const t = key === h.key ? h.original : f.baseLeague.teams[ref.index]; const e = key === h.key ? h.edit : f.teamEdit(key); return { t, e, players: playersOf(t, e) } }
  const here = teamOf(h.key), there = otherKey === h.key ? here : teamOf(otherKey)
  const [src, dst, srcK, dstK] = mode.startsWith('to') ? [here, there, k, other] : [there, here, other, k]
  const from = src.players[srcK], was = dst.players[dstK]
  const goalie = roles(src.t, src.e)[srcK] === 'G'
  let next: PlayerEdit
  if (mode.endsWith('All')) {
    next = { name: from.name, jersey: from.jersey, attributes: [...from.attributes] }
    if (from.photo) next.photo = from.photo
    else next.photoOf = from.photoOf ?? src.t.players[srcK]?.name ?? from.name
  } else {
    // Ratings only: weight and the hand (skaters: the low bit of hand/fighting) stay his own.
    const attrs = from.attributes.map((v, a) => (a === 0 ? was.attributes[0] : goalie && a === GLOVE ? was.attributes[GLOVE] : !goalie && a === HF ? (v & ~1) | (was.attributes[HF] & 1) : v))
    next = { ...was, attributes: attrs }
  }
  const list = dst.players.slice(); list[dstK] = next
  const edit = { ...withPlayers(dst.t, dst.e, list) }
  if (dst.e.positions) edit.positions = dst.e.positions
  const what = mode.endsWith('All') ? 'All info' : 'Ratings'
  const notice = `${what} copied from ${from.name} to ${was.name}${otherKey !== h.key ? ` (${f.name(otherKey)})` : ''}.`
  if (dst === here) h.change(edit, notice); else h.changeOther(otherKey, edit, notice)
}

// ------------------------------------------------------------------ All players

function tableHtml(t: LeagueTeam, players: PlayerEdit[], role: ('G' | 'F' | 'D')[], order: number[], game: GameConfig): string {
  const changed = (k: number) => k >= t.players.length || JSON.stringify([players[k].name, players[k].jersey, players[k].attributes]) !== JSON.stringify([t.players[k].name, t.players[k].jersey, t.players[k].attributes]) || !!players[k].photo || !!players[k].photoOf
  const section = (title: string, r: 'G' | 'F' | 'D') => {
    const ks = order.filter((k) => role[k] === r)
    if (!ks.length) return ''
    const goalie = r === 'G', groups = goalie ? GOALIE_GROUPS : SKATER_GROUPS
    const cols = groups.flatMap(([, list]) => list)
    return `<h3>${title}</h3><div class="te-players-wrap"><table class="te-players"><thead><tr><th>#</th><th>Name</th><th title="Overall">Ovr</th>${goalie ? '' : '<th title="Preferred position">Plays</th>'}<th>Wgt</th><th>${goalie ? 'Catches' : 'Shoots'}</th>${cols.map(([, label]) => `<th title="${esc(label)}">${esc(SHORT[label] ?? label)}</th>`).join('')}</tr></thead><tbody>
      ${ks.map((k) => { const a = players[k].attributes; return `<tr class="${changed(k) ? 'changed' : ''}">
        <td><input class="te-num" data-jersey="${k}" value="${jerseyText(players[k].jersey)}" maxlength="2" inputmode="numeric" aria-label="Number"></td>
        <td><input class="te-pname" data-name="${k}" value="${esc(players[k].name)}" maxlength="24" aria-label="Name"></td>
        <td class="te-ovr">${overallRating(a, goalie, game)}</td>
        ${goalie ? '' : `<td>${prefSelect(k, players[k], r)}</td>`}
        <td>${weightSelect(`${k}:0`, game, goalie, a[0]).replace(/ lb</g, '<')}</td>
        <td>${handSelect(`${k}:${goalie ? 'glove' : 'hand'}`, goalie, goalie ? a[GLOVE] : a[HF]).replace(/(Catches|Shoots) /g, '')}</td>
        ${cols.map(([attr, label]) => `<td>${attr === 'fight' ? fightSelect(`${k}:fight`, a[HF]) : ratingSelect(`${k}:${attr}`, a[attr], label)}</td>`).join('')}</tr>` }).join('')}
    </tbody></table></div>`
  }
  return section('Goalies', 'G') + section('Forwards', 'F') + section('Defence', 'D')
}
