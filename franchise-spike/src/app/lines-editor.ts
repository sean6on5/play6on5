// The Lines page. Two tabs:
//   Even strength: three forward lines (LW C RW) and three defence pairs (LD RD), the players not
//     dressed for them, and the goalies in order (starter, backup, third string).
//   Special teams: the power play and penalty kill units, and who comes on as the extra attacker
//     when the goalie is pulled.
// Players are cards dragged from place to place (or clicked, then clicked again where they go).
// At even strength a player has one place only, so nobody is double shifted; special teams draw
// on the dressed players. The game's no-line-changes line is kept as a copy of Scoring 1, since a
// season is played with line changes on or auto.
import type { GameConfig } from '../../../NOSE4Web Source/src/core/games'
import type { Team } from '../../../NOSE4Web Source/src/core/team'
import { goalieCount } from '../../../NOSE4Web Source/src/core/team'
import { playerRole, emptyLineSlots } from '../../../NOSE4Web Source/src/core/lines'
import { buildPositionLines, prefFor } from '../franchise/position-lines'
import { overallRating } from '../../../NOSE4Web Source/src/core/rating'
import type { Franchise } from './franchise'
import { playerStats, type Season } from '../franchise/season'
import { esc } from './views'
import { playerAttr } from './player-hover'

// Lines and places as the game numbers them.
const NLC = 0, SC1 = 1, SC2 = 2, CHK = 3, PP1 = 4, PP2 = 5, PK1 = 6, PK2 = 7
const G = 0, LD = 1, RD = 2, LW = 3, C = 4, RW = 5, EA = 6
const ES_LINES = [SC1, SC2, CHK]
const ST_LINES = [PP1, PP2, PK1, PK2]
const SKATER_SLOTS = [LD, RD, LW, C, RW]
const LINE_NAME: Record<number, string> = { [SC1]: 'Scoring 1', [SC2]: 'Scoring 2', [CHK]: 'Checking', [PP1]: 'Power play 1', [PP2]: 'Power play 2', [PK1]: 'Penalty kill 1', [PK2]: 'Penalty kill 2' }
const SLOT_NAME: Record<number, string> = { [LD]: 'LD', [RD]: 'RD', [LW]: 'LW', [C]: 'C', [RW]: 'RW', [EA]: 'EA' }
const GOALIE_RANKS = ['Starter', 'Backup', 'Third string']

type Role = 'goalie' | 'forward' | 'defence'
const slotRole = (slot: number): Role => (slot === G ? 'goalie' : slot === LD || slot === RD ? 'defence' : 'forward')

// Where a card is: a place on a line, a goalie rank, or a list of players (not dressed / dressed).
type Spot = { kind: 'slot'; line: number; slot: number } | { kind: 'goalie'; rank: number } | { kind: 'pool'; p: number }

let tab: 'even' | 'special' = 'even'
let message = ''

// Where the lines come from and go to, when it isn't a club in the league: a country at a
// tournament (Sean 2026-12-15).
export interface LinesSource {
  team: Team
  name: string                                  // "Canada"
  readOnly: boolean
  changed: boolean                              // lines set by the user (else built from ratings)
  goalieOrder?: number[]
  season(p: number): string                     // his line under the card
  setLines(lines: number[][] | null): void      // null: back to the built lines
  setGoalieOrder(order: number[] | null): void
}

// Any team's lines (Team Management's team); only the user's can be changed (Sean 2026-11-25).
export function renderLines(el: HTMLElement, f: Franchise, game: GameConfig, onChange: () => void, key = f.user.key, src?: LinesSource) {
  const readOnly = src ? src.readOnly : key !== f.user.key
  const team = src ? src.team : f.team(key) as unknown as Team
  const goalies = goalieCount(team)
  const role = (p: number): Role => playerRole(team, p)
  const rating = (p: number) => { try { return overallRating(team.players[p - 1].attributes, p <= goalies, game) } catch { return 0 } }
  const empty = emptyLineSlots(src ? [team] : f.refs.map((r) => f.league.teams[r.index] as unknown as Team))
  const redraw = () => renderLines(el, f, game, onChange, key, src)

  const stats = src ? { skaters: [], goalies: [] } as unknown as ReturnType<Franchise['stats']> : f.stats()
  const season = (p: number) => {
    if (src) return src.season(p)
    const name = team.players[p - 1].name
    const s = stats.skaters.find((x) => x.team === key && x.name === name)
    const g = stats.goalies.find((x) => x.team === key && x.name === name)
    if (role(p) === 'goalie') return g ? `GP ${g.gp} - W ${g.w} - SV ${g.sa ? ((g.sa - g.ga) / g.sa).toFixed(3).replace(/^0/, '') : '-'}` : 'GP 0'
    return s ? `GP ${s.gp} - G ${s.g} - A ${s.a}` : 'GP 0 - G 0 - A 0'
  }

  // Working copies.
  let lines = team.lines.map((l) => l.slice())
  const allGoalies = Array.from({ length: goalies }, (_, i) => i + 1)
  const defaultOrder = (starter: number) => [starter, ...allGoalies.filter((g) => g !== starter).sort((a, b) => rating(b) - rating(a))]
  const sanitise = (o: number[]) => {
    const kept = o.filter((g, i) => g >= 1 && g <= goalies && o.indexOf(g) === i)
    return [...kept, ...allGoalies.filter((g) => !kept.includes(g))]
  }
  let order = sanitise((src ? src.goalieOrder : f.save.goalieOrder?.[key]) ?? defaultOrder(lines[SC1][G]))

  const dressed = () => {
    const set = new Set<number>()
    for (const l of ES_LINES) for (const s of SKATER_SLOTS) if (lines[l][s]) set.add(lines[l][s])
    return set
  }

  // After any change: every line's goalie is the starter, the no-line-changes line copies
  // Scoring 1, and anyone on special teams (or an extra attacker) who isn't dressed is replaced by
  // the best dressed player for that place who isn't on that line already.
  function tidy() {
    const d = dressed()
    for (const l of [...ES_LINES, ...ST_LINES]) {
      const line = lines[l]
      for (const s of ST_LINES.includes(l) ? [...SKATER_SLOTS, EA] : [EA]) {
        if (empty[l]?.[s]) continue
        if (line[s] && d.has(line[s]) && role(line[s]) === slotRole(s)) continue
        const fits = [...d].filter((p) => role(p) === slotRole(s)).sort((a, b) => rating(b) - rating(a))
        const pick = fits.find((p) => !line.slice(1).includes(p)) ?? fits[0]
        if (pick) line[s] = pick
      }
    }
    for (const line of lines) if (line[G]) line[G] = order[0]
    lines[NLC] = lines[SC1].slice()
  }

  function commit() {
    tidy()
    if (src) { src.setLines(lines); src.setGoalieOrder(order) } else { f.setLines(key, lines); f.setGoalieOrder(key, order) }
    onChange()
  }
  const refuse = (why: string) => { message = why; redraw() }

  // ------------------------------------------------------------------ moving a card
  function move(from: Spot, to: Spot) {
    message = ''
    const p = playerAt(from)
    if (!p || JSON.stringify(from) === JSON.stringify(to)) return redraw()
    if (from.kind === 'goalie' || to.kind === 'goalie') {
      if (from.kind !== 'goalie' || to.kind !== 'goalie') return refuse('Goalies only go in goal.')
      const next = order.slice()
      ;[next[from.rank], next[to.rank]] = [next[to.rank], next[from.rank]]
      order = sanitise(next.filter((g) => g))
      return commit()
    }
    if (to.kind === 'pool') {
      // Dropped on a listed player: he takes this place.
      if (from.kind !== 'slot') return redraw()
      if (role(to.p) !== role(p)) return refuse('Forwards play forward and defencemen play defence.')
      return place(to.p, from)
    }
    if (role(p) !== slotRole(to.slot)) return refuse(slotRole(to.slot) === 'defence' ? 'Only defencemen play defence.' : 'Only forwards play there.')
    if (from.kind === 'pool') return place(p, to)
    const sameKind = ES_LINES.includes(from.line) === ES_LINES.includes(to.line) && (from.slot === EA) === (to.slot === EA)
    // Between even strength and special teams (or to an extra attacker's place) a player is copied.
    if (!sameKind) return place(p, to)
    // Place to place of the same kind: the two swap.
    const a = lines[from.line][from.slot], b = lines[to.line][to.slot]
    lines[from.line][from.slot] = b
    lines[to.line][to.slot] = a
    unrepeat(to.line, to.slot, b); unrepeat(from.line, from.slot, a)
    commit()
  }

  // Puts player `p` at `to`. At even strength, if he already has an even-strength place, he and
  // the player he replaces swap; otherwise the one replaced is no longer dressed.
  function place(p: number, to: Spot) {
    if (to.kind !== 'slot') return
    const line = lines[to.line], old = line[to.slot]
    if (ES_LINES.includes(to.line) && to.slot !== EA) {
      for (const l of ES_LINES) for (const s of SKATER_SLOTS) if (lines[l][s] === p && !(l === to.line && s === to.slot)) lines[l][s] = old
    } else {
      // On a special teams unit a player is on the line once: if he's on it already, the two swap.
      for (const s of to.slot === EA && ES_LINES.includes(to.line) ? [] : [...SKATER_SLOTS, EA]) if (s !== to.slot && line[s] === p) line[s] = old
    }
    line[to.slot] = p
    commit()
  }

  // A swap that left one player twice on a special teams unit puts the other player back.
  function unrepeat(l: number, slot: number, other: number) {
    if (ES_LINES.includes(l)) return
    const line = lines[l]
    for (const s of [...SKATER_SLOTS, EA]) if (s !== slot && line[s] === line[slot] && other) line[s] = other
  }

  const playerAt = (s: Spot) => (s.kind === 'slot' ? lines[s.line][s.slot] : s.kind === 'goalie' ? order[s.rank] ?? 0 : s.p)

  // ------------------------------------------------------------------ drawing
  const spotAttr = (s: Spot) => `data-spot='${JSON.stringify(s)}'`
  const card = (p: number, s: Spot) => {
    if (!p) return `<div class="pcard empty" ${spotAttr(s)}>-</div>`
    const r = role(p), pl = team.players[p - 1], ovr = rating(p)
    // His preferred position, and whether this spot is out of it (C, LW, RW, LD, RD spots only).
    const pref = r === 'goalie' ? undefined : prefFor(pl as never, r === 'forward' ? 'F' : 'D')
    const off = !!pref && s.kind === 'slot' && [LD, RD, LW, C, RW].includes(s.slot) && SLOT_NAME[s.slot] !== pref
      && !((s.line === PK1 || s.line === PK2) && (s.slot === RW || (s.slot === LW && pref === 'RW')))
    return `<div class="pcard ${r}" draggable="${readOnly ? 'false' : 'true'}" ${spotAttr(s)} data-role="${r}" ${playerAttr(key, pl.name)}>
      <div class="pc-ovr" style="background:${ratingColour(ovr)}">${ovr}</div>
      <div class="pc-name">${esc(pl.name)}</div>
      <div class="pc-meta"><span>${r === 'goalie' ? 'G' : r === 'forward' ? 'F' : 'D'}${pref ? ` <span class="${off ? 'pc-offpos' : ''}" title="${off ? `Prefers ${pref}: playing out of position` : 'Preferred position'}">${pref}</span>` : ''}</span><span>#${pl.jersey.toString(16)}</span></div>
      <div class="pc-season">${season(p)}</div>
    </div>`
  }
  const slotCell = (l: number, s: number) =>
    empty[l]?.[s] ? '<td class="slot-off">-</td>' : `<td class="slot" data-accepts="${slotRole(s)}">${card(lines[l][s], { kind: 'slot', line: l, slot: s })}</td>`
  const grid = (ls: number[], slots: number[]) => `
    <table class="line-cards"><thead><tr><th></th>${slots.map((s) => `<th>${SLOT_NAME[s]}</th>`).join('')}</tr></thead>
      <tbody>${ls.map((l) => `<tr><th>${LINE_NAME[l]}</th>${slots.map((s) => slotCell(l, s)).join('')}</tr>`).join('')}</tbody></table>`
  const pool = (title: string, players: number[], accepts: Role) => `
    <div class="pool" data-accepts="${accepts}"><h4>${title}</h4><div class="pool-cards">${
      players.length ? players.map((p) => card(p, { kind: 'pool', p })).join('') : '<span class="note">Nobody.</span>'}</div></div>`

  const d = dressed()
  const skaters = team.players.map((_, i) => i + 1).filter((p) => p > goalies)
  const notDressed = (r: Role) => skaters.filter((p) => role(p) === r && !d.has(p)).sort((a, b) => rating(b) - rating(a))
  const dressedOf = (r: Role) => [...d].filter((p) => role(p) === r).sort((a, b) => rating(b) - rating(a))
  const changed = src ? src.changed : !!f.save.lines[key]

  const even = `
    <div class="box"><h3>Forwards</h3>${grid(ES_LINES, [LW, C, RW])}${pool('Not dressed', notDressed('forward'), 'forward')}</div>
    <div class="two">
      <div class="box"><h3>Defence</h3>${grid(ES_LINES, [LD, RD])}${pool('Not dressed', notDressed('defence'), 'defence')}</div>
      <div class="box"><h3>Goalies</h3><table class="line-cards"><tbody>${GOALIE_RANKS.map((name, i) =>
        `<tr><th>${name}</th><td class="slot" data-accepts="goalie">${card(order[i] ?? 0, { kind: 'goalie', rank: i })}</td></tr>`).join('')}</tbody></table>
        <p class="note">The starter plays most nights; the backup gets some starts, more of them on back-to-back nights.</p></div>
    </div>`
  // A special teams unit: its forwards on top, its defence under them.
  const unit = (l: number, forwards: number[]) => `
    <div class="unit"><h4>${LINE_NAME[l]}</h4>
      <table class="line-cards"><thead><tr>${forwards.map((s) => `<th>${SLOT_NAME[s]}</th>`).join('')}</tr></thead>
        <tbody><tr>${forwards.map((s) => slotCell(l, s)).join('')}</tr></tbody></table>
      <table class="line-cards"><thead><tr>${[LD, RD].map((s) => `<th>${SLOT_NAME[s]}</th>`).join('')}</tr></thead>
        <tbody><tr>${[LD, RD].map((s) => slotCell(l, s)).join('')}</tr></tbody></table>
    </div>`
  const special = `
    <div class="box"><h3>Power play</h3><div class="units">${unit(PP1, [LW, C, RW])}${unit(PP2, [LW, C, RW])}</div></div>
    <div class="box"><h3>Penalty kill</h3><div class="units">${unit(PK1, [LW, C])}${unit(PK2, [LW, C])}</div></div>
    <div class="box"><h3>Goalie pulled</h3><p class="note">Who comes on as the extra attacker when the goalie is pulled, for each line.</p>
      <div class="units">${grid(ES_LINES, [EA])}${grid(ST_LINES, [EA])}</div></div>
    <div class="box"><h3>Dressed players</h3><p class="note">Special teams use the players dressed at even strength.${readOnly ? '' : ' Drag one onto a place to put him there.'}</p>
      ${pool('Forwards', dressedOf('forward'), 'forward')}${pool('Defence', dressedOf('defence'), 'defence')}</div>`

  el.innerHTML = `
    <div class="lines-head">
      <div class="toggle"><button data-ltab="even" class="${tab === 'even' ? 'on' : ''}">Even strength</button><button data-ltab="special" class="${tab === 'special' ? 'on' : ''}">Special teams</button></div>
      ${readOnly ? '' : `<div class="buttons">
        <button id="lines-build">Build all lines from ratings</button>
        <button id="lines-reset" ${changed ? '' : 'disabled'}>${src ? 'Back to the lines by ratings' : 'Back to the league file\'s lines'}</button>
      </div>`}
    </div>
    <p class="note">${readOnly ? `The lines of ${src ? esc(src.name) : `the ${esc(f.name(key))}`}. Only your own team's lines can be changed.` : `Drag a player onto another to swap them, or click one and then click where he goes. ${changed ? 'These are your lines.' : src ? 'These lines are built from the ratings.' : 'These are the league file\'s lines.'}`}</p>
    ${message ? `<p class="lines-message">${esc(message)}</p>` : ''}
    <div class="lines-${tab}">${tab === 'even' ? even : special}</div>`
  message = ''

  // ------------------------------------------------------------------ wiring
  el.querySelectorAll<HTMLButtonElement>('[data-ltab]').forEach((b) => b.addEventListener('click', () => { tab = b.dataset.ltab as typeof tab; redraw() }))
  if (readOnly) return
  el.querySelector('#lines-build')!.addEventListener('click', () => {
    // The top-rated goalie starts (Sean 2026-12-10); on a tie, the current starter stays.
    const cur = team.lines[SC1]?.[G] ?? 0
    const best = allGoalies.reduce((b, g) => (rating(g) > rating(b) ? g : b), allGoalies.includes(cur) ? cur : allGoalies[0] ?? 0)
    const start = { ...team, lines: team.lines.map((l) => { const x = l.slice(); if (best) x[G] = best; return x }) } as Team
    lines = buildPositionLines(start, game, team.lines.map((_, l) => l), empty).lines.map((l) => l.slice())
    order = defaultOrder(lines[SC1][G])
    commit()
  })
  el.querySelector('#lines-reset')!.addEventListener('click', () => { if (src) { src.setLines(null); src.setGoalieOrder(null) } else { f.setLines(key, null); f.setGoalieOrder(key, null) } onChange() })

  const spotOf = (c: Element) => JSON.parse(c.getAttribute('data-spot')!) as Spot
  const roleOf = (c: Element) => c.getAttribute('data-role') as Role | null
  const highlight = (r: Role | null) => el.querySelectorAll('[data-accepts]').forEach((h) => h.classList.toggle('can-drop', !!r && h.getAttribute('data-accepts') === r))
  const clearMarks = () => el.querySelectorAll('.can-drop, .over, .picked, .dragging').forEach((h) => h.classList.remove('can-drop', 'over', 'picked', 'dragging'))

  let dragging: { spot: Spot; role: Role | null } | null = null
  let picked: HTMLElement | null = null
  el.querySelectorAll<HTMLElement>('.pcard').forEach((c) => {
    const draggable = c.getAttribute('draggable') === 'true'
    if (draggable) {
      c.addEventListener('dragstart', (e) => {
        dragging = { spot: spotOf(c), role: roleOf(c) }
        e.dataTransfer?.setData('text/plain', 'player')
        if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move'
        c.classList.add('dragging'); highlight(dragging.role)
      })
      c.addEventListener('dragend', () => { dragging = null; clearMarks() })
    }
    c.addEventListener('dragover', (e) => {
      if (!dragging) return
      const holder = c.closest('[data-accepts]')
      if (holder?.getAttribute('data-accepts') !== dragging.role) return
      e.preventDefault(); c.classList.add('over')
    })
    c.addEventListener('dragleave', () => c.classList.remove('over'))
    c.addEventListener('drop', (e) => {
      e.preventDefault()
      const from = dragging?.spot
      dragging = null
      if (from) move(from, spotOf(c))
    })
    // Click to pick a player up; click another place or player to put him there.
    c.addEventListener('click', () => {
      if (picked && picked !== c) { const from = spotOf(picked); picked = null; return move(from, spotOf(c)) }
      if (picked === c) { picked = null; return clearMarks() }
      if (!draggable) return
      clearMarks(); picked = c; c.classList.add('picked'); highlight(roleOf(c))
    })
  })
}

// The rating's colour: red near the bottom of the scale, grey in the middle, green at the top.
function ratingColour(ovr: number): string {
  const RED = [219, 73, 73], GREY = [170, 170, 170], GREEN = [96, 200, 110]
  const mix = (a: number[], b: number[], t: number) => `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * t)).join(',')})`
  const LOW = 30, MID = 62, HIGH = 94
  if (ovr <= MID) return mix(RED, GREY, Math.max(0, (ovr - LOW) / (MID - LOW)))
  return mix(GREY, GREEN, Math.min(1, (ovr - MID) / (HIGH - MID)))
}

// A country's player's line in a tournament (under his card on the Lines page).
export function countrySeason(season: Season, code: string, team: Team): (p: number) => string {
  const stats = playerStats(season)
  const goalies = goalieCount(team)
  return (p) => {
    const name = team.players[p - 1].name
    if (p <= goalies) {
      const g = stats.goalies.find((x) => x.team === code && x.name === name)
      return g ? `GP ${g.gp} - W ${g.w} - SV ${g.sa ? ((g.sa - g.ga) / g.sa).toFixed(3).replace(/^0/, '') : '-'}` : 'GP 0'
    }
    const s = stats.skaters.find((x) => x.team === code && x.name === name)
    return s ? `GP ${s.gp} - G ${s.g} - A ${s.a}` : 'GP 0 - G 0 - A 0'
  }
}
