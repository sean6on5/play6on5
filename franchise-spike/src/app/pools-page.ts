// The Players tab: the league's players outside the teams' rosters, from a Franchise Hockey Manager
// season (tools/fhm-season.ts): each team's prospects, the free agents and the draft pool. A row
// opens the player's biography.
import { canCallUp, type Franchise } from './franchise'
import type { GameConfig } from '../../../NOSE4Web Source/src/core/games'
import { overallRating } from '../../../NOSE4Web Source/src/core/rating'
import { bioHtml, heightText, potentialTag, draftText, money, withCollegePotential, type LeagueExtra, type PoolPlayer } from './bio'
import { esc } from './views'
import { flagHtml } from './flags'
import { fictionalClass, classLabel } from './fictional-class'
import { tradeContext, type TradeContext } from './trades'
import { isUnsigned, canSignProspect, elcTerms, signProspect } from './nhl-prospect-sign'
import { faSigningOpen, faSalary, canSignFa, signFa } from './nhl-fa-sign'
import { behindCurtain, curtainWhy } from '../franchise/iron-curtain'
import { ask } from './ask'
let making = false

type View = 'roster' | 'prospects' | 'free' | 'draft' | 'picks' | 'next'
let view: View = 'roster'
let role: 'all' | 'F' | 'D' | 'G' = 'all'
const open = new Set<string>()
// The column the table is sorted by (Sean 2026-11-25), and which way; none: the list's own order.
type SortKey = 'num' | 'name' | 'pos' | 'age' | 'nat' | 'ht' | 'wt' | 'pot' | 'ovr' | 'team' | 'draft' | 'sal'
let sortBy: SortKey | null = null
let sortDown = false
let note = ''   // what the last call-up or send-down did

// Team Management > Players, for Team Management's team. The team roster for every league;
// prospects, free agents, the draft pool and draft picks only where the league gets players the
// NHL's way (a Franchise Hockey Manager season's pools, not college) (Sean 2026-11-25).
export function renderPoolsPage(el: HTMLElement, f: Franchise, game: GameConfig, teamTag: (k: string) => string, leagueExtra: LeagueExtra | undefined, team: string, redraw: () => void) {
  const extra = nhlStyle(f, leagueExtra) ? leagueExtra : undefined
  // Next year's fictional class (Sean 2026-12-01): the NHL's next draft class, or college recruits.
  const hasNext = !!extra || f.isCollege
  if (!extra && !(view === 'next' && hasNext)) view = 'roster'
  if (view === 'picks' && extra) return renderPicks(el, f, teamTag, extra, redraw)
  if (view === 'next' && !f.save.fictional) {
    el.innerHTML = `<div class="box">${viewButtons(f, !!extra)}<p class="note">Making the class...</p></div>`
    if (!making) { making = true; void fictionalClass(f, game).finally(() => { making = false; redraw() }) }
    return
  }
  const said = note; note = ''
  // Signing your prospects with no contract (nhl-prospect-sign.ts): during the season (Sean 2026-12-13).
  const signOpen = !!extra && !f.settingUp && !f.seasonOver() && team === f.user.key && view === 'prospects'
  // Signing free agents for your team, during the season (nhl-fa-sign.ts, Sean 2026-12-31).
  const faOpen = !!extra && view === 'free' && faSigningOpen(f)
  let ctx: TradeContext | undefined
  const tctx = () => (ctx ??= tradeContext(f, game))
  const list: PoolPlayer[] = view === 'next' ? (f.save.fictional?.players ?? []) as unknown as PoolPlayer[] : view === 'roster' || !extra ? rosterOf(f, team, game) : view === 'prospects' ? extra.prospects[team] ?? [] : view === 'free' ? extra.freeAgentPool : extra.draftPool
  const rank = new Map(list.map((p, i) => [p, i + 1]))
  const shown = list.filter((p) => role === 'all' || p.role === role)
  const intro = {
    roster: `The team's game roster as it stands (${list.length} of 26), goalies, forwards and defence, each by overall.${team === f.user.key && extra ? ' Prospects you called up can be sent down here or on Prospects.' : ''}`,
    prospects: `Each team's best 6 forwards, 4 defencemen and 2 goalies by potential who aren't on its game roster: drafted players whose rights it holds, players signed to it in the minors, and its NHL roster's extras.${team === f.user.key ? ` <b>Call up</b> puts an AHL prospect (or an NHL roster extra) on your roster (26 players at most: 4 goalies, 15 forwards, 15 defencemen); put him in your lines on the Lines tab. Prospects in junior, college or Europe join in the offseason. <b>Sign</b> gives a prospect with no contract an entry-level deal ${signOpen ? 'from this season' : 'during the season, or in the off-season\'s re-sign phase'}: he joins your AHL club and can be called up.` : ''}`,
    free: 'The best 100 players who could sign with any NHL team: 20 or older, on no NHL team, signed to none, their rights held by none.' + (faOpen ? ` <b>Sign</b> brings one to ${esc(f.name(f.user.key))} for the rest of the season at his market value: he joins your roster if there's room, otherwise your AHL club, and is up for a new deal after the season. Open until the regular season ends.` : ''),
    draft: `The best 120 players by potential who can be drafted this season: never drafted, 18 by September 15 and under 20 now. Their ratings are placed on the NHL's curve.`,
    next: f.isCollege
      ? `Next season's recruits: fictional players, one for each expected departure (graduates and pro signings at 50% or more) plus 20%, modelled on the 2025-26 and 2026-27 freshmen: nationalities, positions, names and hometowns in the freshmen's proportions, ratings from a freshman at the same position, moved a little.`
      : `The draft after this season's: fictional players, one for each pick plus a round more, modelled on the last five seasons' rookies. Each is rated as such a rookie was at draft age; his potential is what that rookie became.`,
  }[view as Exclude<View, 'picks'>] + (view === 'next' && f.save.fictional?.strength && f.save.fictional.strength !== 'normal' ? ` <b>${f.save.fictional.strength === 'boom' ? 'Scouts call it a deep class.' : 'Scouts call it a thin class.'}</b>` : '')
  const ovr = (p: PoolPlayer) => overallRating(p.attributes, p.role === 'G', game)
  const mine = (view === 'prospects' || view === 'roster') && team === f.user.key, up = team === f.user.key ? f.calledUp(team) : new Set<string>()
  const numbered = view === 'roster' || (!extra && view !== 'next')
  // Plays for: where a prospect, free agent or draft pick is now; not on a team's own roster (Sean 2026-11-25).
  const where = !numbered && view !== 'next'
  // Salaries: NHL-style leagues, where the season file has them (not college) (Sean 2026-11-25).
  const paid = !!extra && view !== 'draft' && view !== 'next'
  const salary = (p: PoolPlayer) => { const b = p.bio; return b?.contract?.years.length && (view !== 'prospects' || canCallUp(b)) ? b.contract.salary : 0 }
  const POS = ['G', 'C', 'LW', 'RW', 'F', 'LD', 'RD', 'D']
  const value = (p: PoolPlayer, k: SortKey): number | string => {
    const b = p.bio ?? ({} as PoolPlayer['bio'])
    switch (k) {
      case 'num': return numbered ? (p as PoolPlayer & { jersey?: number }).jersey ?? 999 : rank.get(p)!
      case 'name': return (b.last ?? p.name.split(' ').slice(-1)[0]).toLowerCase() + ' ' + p.name.toLowerCase()
      case 'pos': { const i = POS.indexOf(p.role === 'G' ? 'G' : b.position ?? p.role); return i < 0 ? 99 : i }
      case 'age': return b.age ?? 999
      case 'nat': return (b.nationality ?? '~').toLowerCase()
      case 'ht': return b.height ?? 0
      case 'wt': return b.weight ?? 0
      case 'pot': return b.potential ?? 0
      case 'ovr': return ovr(p)
      case 'team': return `${b.league ?? '~'} ${b.team ?? '~'}`.toLowerCase()
      case 'draft': return b.draft ? b.draft.year * 1000 + b.draft.overall : 9999999
      case 'sal': return salary(p)
    }
  }
  // Numbers and grades read best highest first; names, ages and picks lowest first.
  const highFirst = new Set<SortKey>(['ht', 'wt', 'pot', 'ovr', 'sal'])
  if (sortBy) {
    const k = sortBy, dir = (highFirst.has(k) ? -1 : 1) * (sortDown ? -1 : 1)
    shown.sort((a, b) => { const x = value(a, k), y = value(b, k); return (x < y ? -1 : x > y ? 1 : 0) * dir || rank.get(a)! - rank.get(b)! })
  }
  const head = (k: SortKey, label: string, title = '') => `<th class="sortable${sortBy === k ? ' sorted' : ''}" data-sort="${k}"${title ? ` title="${title}"` : ''}>${label}${sortBy === k ? (sortDown ? ' -' : ' +') : ''}</th>`
  const signButton = (p: PoolPlayer) => {
    if (behindCurtain(p, season)) return held(p)
    const t = elcTerms(tctx(), p, false), can = canSignProspect(tctx(), team, p)
    return `<button class="small" data-sign="${esc(p.name)}"${can.ok ? '' : ` disabled title="${esc(can.why ?? '')}"`}>Sign: ${money(t.salary)} x ${t.years}</button>`
  }
  const season = Number(f.structure.season?.slice(0, 4))
  const held = (p: PoolPlayer) => `<span class="note" title="${esc(curtainWhy(p.name))}">Behind the Iron Curtain</span>`
  const faButton = (p: PoolPlayer) => {
    if (behindCurtain(p, season)) return held(p)
    const can = canSignFa(tctx(), p)
    return `<button class="small" data-sign-fa="${esc(p.name)}"${can.ok ? '' : ` disabled title="${esc(can.why ?? '')}"`}>Sign: ${money(faSalary(tctx(), p))}</button>`
  }
  const acts = mine || faOpen   // the column of buttons
  const row = (p: PoolPlayer, _i: number) => {
    const b = p.bio ?? ({} as PoolPlayer['bio']), id = `${view}:${team}:${p.name}`
    const act = faOpen ? faButton(p) : !mine ? '' : view === 'roster' && !up.has(p.name) ? '' : up.has(p.name) ? `<button class="small" data-down="${esc(p.name)}">Send down</button>` : canCallUp(b) ? `<button class="small" data-up="${esc(p.name)}">Call up</button>` : signOpen && isUnsigned(f, p, team) ? signButton(p) : ''
    const now = b.team ? `${esc(b.team)}${b.league ? ` <span class="note">${esc(b.league)}</span>` : ''}` : '<span class="note">unsigned</span>'
    return `<tr class="pool-row${open.has(id) ? ' open' : ''}" data-open="${esc(id)}">
      <td class="note">${numbered ? jerseyOf(p) : rank.get(p)}</td><td><b>${esc(p.name)}</b>${up.has(p.name) ? ` <span class="pool-up">${view === 'roster' ? 'called up' : 'on the roster'}</span>` : ''}</td>${acts ? `<td class="pool-act">${act}</td>` : ''}<td>${p.role === 'G' ? 'G' : esc(b.position ?? p.role)}</td><td>${b.age ?? '-'}</td>
      <td>${flagHtml(b.nationality)}</td><td>${heightText(b.height)}</td><td>${b.weight ? `${b.weight}` : '-'}</td>
      <td>${potentialTag(view === 'next' && f.isCollege ? withCollegePotential(b, ovr(p)) : b)}</td><td>${ovr(p)}</td>${where ? `<td>${now}</td>` : ''}
      <td class="note">${view === 'draft' || (view === 'next' && !f.isCollege) ? '' : draftText(b)}</td>${paid ? `<td class="note">${salary(p) ? money(salary(p)) : ''}</td>` : ''}</tr>
      ${open.has(id) ? `<tr class="pool-bio"><td></td><td colspan="${(acts ? 11 : 10) + (paid ? 1 : 0) + (where ? 1 : 0)}">${bioHtml(b, p.role === 'G', extra ? 'NHL' : (f.league.name ?? '').replace(/\s*\d{4}-\d{2,4}\s*/g, ' ').trim() || 'league', Number(f.structure.season?.slice(0, 4)) || undefined)}</td></tr>` : ''}`
  }
  el.innerHTML = `<div class="box">
    ${extra ? `<p class="note">${esc(extra.leagueName)} ${esc(extra.season)}, from ${esc(extra.source)}</p>` : ''}${hasNext ? viewButtons(f, !!extra) : ''}
    <p class="note">${intro}</p>
    <div class="pool-filters">
      ${view === 'prospects' || view === 'roster' ? teamTag(team) : ''}
      <span class="toggle">${(['all', 'F', 'D', 'G'] as const).map((r) => `<button data-role="${r}" class="small ${role === r ? 'on' : ''}">${r === 'all' ? 'All' : { F: 'Forwards', D: 'Defence', G: 'Goalies' }[r]}</button>`).join('')}</span>
      <span class="note">${shown.length} players - click one for his biography</span>
    </div>
    <p id="pool-msg" class="pool-msg">${said}</p>
    <div class="pool-table"><table><thead><tr>${head('num', '#')}${head('name', 'Player')}${acts ? '<th></th>' : ''}${head('pos', 'Pos')}${head('age', 'Age')}${head('nat', 'Nat')}${head('ht', 'Ht')}${head('wt', 'Wt')}${head('pot', 'Pot')}${head('ovr', 'Ovr', 'NHL 94 overall')}${where ? head('team', 'Plays for') : ''}${view === 'draft' || (view === 'next' && !f.isCollege) ? '<th></th>' : head('draft', 'Drafted')}${paid ? head('sal', 'Salary') : ''}</tr></thead>
      <tbody>${shown.map(row).join('')}</tbody></table></div></div>`
  el.querySelectorAll<HTMLButtonElement>('[data-view]').forEach((b) => b.addEventListener('click', () => { view = b.dataset.view as View; redraw() }))
  // A heading sorts by its column; again, the other way; a third time, back to the list's order.
  el.querySelectorAll<HTMLElement>('th[data-sort]').forEach((h) => h.addEventListener('click', () => {
    const k = h.dataset.sort as SortKey
    if (sortBy !== k) { sortBy = k; sortDown = false } else if (!sortDown) sortDown = true; else sortBy = null
    redraw()
  }))
  el.querySelectorAll<HTMLButtonElement>('[data-role]').forEach((b) => b.addEventListener('click', () => { role = b.dataset.role as typeof role; redraw() }))
  el.querySelectorAll<HTMLButtonElement>('[data-up]').forEach((b) => b.addEventListener('click', (ev) => {
    ev.stopPropagation()
    const p = list.find((x) => x.name === b.dataset.up)
    if (!p) return
    const why = f.callUp(team, p)
    if (why) { el.querySelector('#pool-msg')!.textContent = why; return }
    void f.persist(); note = `${p.name} called up: put him in your lines under Lines.`; redraw()
  }))
  el.querySelectorAll<HTMLButtonElement>('[data-sign]').forEach((b) => b.addEventListener('click', async (ev) => {
    ev.stopPropagation()
    const p = list.find((x) => x.name === b.dataset.sign)
    if (!p) return
    const c = tctx(), can = canSignProspect(c, team, p)
    if (!can.ok) { el.querySelector('#pool-msg')!.textContent = can.why ?? 'You can\'t sign him.'; return }
    const t = elcTerms(c, p, false)
    if (!await ask(`Sign ${p.name} to an entry-level deal: ${money(t.salary)} a year for ${t.years} year${t.years > 1 ? 's' : ''}, from this season?${can.over ? ' That puts you over this season\'s budget.' : ''} He joins your AHL club. It's final.`, 'Sign him')) return
    signProspect(c, team, p, false)
    void f.persist(); note = `${p.name} signed: ${money(t.salary)} x ${t.years}. Call him up when you want him on the roster.`; redraw()
  }))
  el.querySelectorAll<HTMLButtonElement>('[data-sign-fa]').forEach((b) => b.addEventListener('click', async (ev) => {
    ev.stopPropagation()
    const p = list.find((x) => x.name === b.dataset.signFa)
    if (!p) return
    const c = tctx(), can = canSignFa(c, p)
    if (!can.ok) { el.querySelector('#pool-msg')!.textContent = can.why ?? 'You can\'t sign him.'; return }
    const salary = money(faSalary(c, p))
    if (!await ask(`Sign ${p.name} for the rest of the season at ${salary}?${can.over ? ' That puts you over this season\'s budget.' : ''} It's final.`, 'Sign him')) return
    const why = signFa(c, p)
    void f.persist(); note = `${esc(p.name)} signed for ${salary}. ${why ? `He's with your AHL club: ${esc(why)}` : 'He\'s on your roster: put him in your lines under Lines.'}`; redraw()
  }))
  el.querySelectorAll<HTMLButtonElement>('[data-down]').forEach((b) => b.addEventListener('click', (ev) => {
    ev.stopPropagation()
    f.sendDown(team, b.dataset.down!)
    void f.persist(); note = `${b.dataset.down} sent down.`; redraw()
  }))
  el.querySelectorAll<HTMLElement>('[data-open]').forEach((r) => r.addEventListener('click', () => {
    const id = r.dataset.open!
    if (open.has(id)) open.delete(id); else open.add(id)
    redraw()
  }))
}

// Prospects, free agents, the draft pool and picks: a league made from an FHM season, not college.
const nhlStyle = (f: Franchise, extra: LeagueExtra | undefined) => !!extra && !f.isCollege

const viewButtons = (f: Franchise, nhl: boolean) => `<p class="toggle">${(nhl ? ['roster', 'prospects', 'free', 'draft', 'next', 'picks'] as const : ['roster', 'next'] as const).map((v) => `<button data-view="${v}" class="${view === v ? 'on' : ''}">${{ roster: 'Team roster', prospects: 'Prospects', free: 'Free agents', draft: 'Draft pool', next: classLabel(f), picks: 'Draft picks' }[v]}</button>`).join('')}</p>`

// Who owns which picks: a row for each team, a column for each round of each draft.
function renderPicks(el: HTMLElement, f: Franchise, teamTag: (k: string) => string, extra: LeagueExtra, redraw: () => void) {
  const picks = extra.draftPicks ?? []
  const years = [...new Set(picks.map((p) => p.year))].sort()
  const keys = [...new Set(picks.map((p) => p.team))].sort((a, b) => f.name(a).localeCompare(f.name(b)))
  const rounds = Math.max(0, ...picks.map((p) => p.round))
  const owns = (owner: string, year: number) => picks.filter((p) => p.owner === owner && p.year === year)
  el.innerHTML = `<div class="box">
    <p class="note">${esc(extra.leagueName)} ${esc(extra.season)}, from ${esc(extra.source)}</p>
    ${viewButtons(f, true)}
    <p class="note">The picks each team owns in the next ${years.length} drafts (${rounds} rounds each). The season file has no traded picks, so every team starts with its own.</p>
    ${picks.length ? `<div class="pool-table"><table><thead><tr><th>Team</th>${years.map((y) => `<th>${y} draft</th>`).join('')}</tr></thead><tbody>
      ${keys.map((k) => `<tr><td>${teamTag(k)}</td>${years.map((y) => { const mine = owns(k, y); const others = mine.filter((p) => p.team !== k)
        return `<td>${mine.length} pick${mine.length === 1 ? '' : 's'}${others.length ? ` <span class="note">(incl. ${others.map((p) => `${esc(p.team)} R${p.round}`).join(', ')})</span>` : ''}${mine.length < rounds ? ` <span class="note">(no ${Array.from({ length: rounds }, (_, r) => r + 1).filter((r) => !mine.some((p) => p.team === k && p.round === r)).map((r) => `R${r}`).join(', ')})</span>` : ''}</td>` }).join('')}</tr>`).join('')}
    </tbody></table></div>` : '<p class="note">This league has no draft.</p>'}</div>`
  el.querySelectorAll<HTMLButtonElement>('[data-view]').forEach((b) => b.addEventListener('click', () => { view = b.dataset.view as View; redraw() }))
}

// The roster's # column: the jersey number (stored as BCD, so #27 is 0x27).
const jerseyOf = (p: PoolPlayer) => { const j = (p as PoolPlayer & { jersey?: number }).jersey; return j === undefined ? '' : `#${j.toString(16)}` }

// The team's game roster (with the Team editor's edits and call-ups) as rows like the prospects':
// goalies, forwards, defence, each by overall.
function rosterOf(f: Franchise, key: string, game: GameConfig): PoolPlayer[] {
  const ref = f.byKey.get(key)
  if (!ref) return []
  const t = f.league.teams[ref.index] as unknown as { players: { name: string; jersey: number; attributes: number[]; bio?: PoolPlayer['bio']; pref?: string }[]; goalieNibbles: number[]; forwards: number }
  const g = t.goalieNibbles.filter(Boolean).length
  const out = t.players.map((p, i) => {
    const role = (i < g ? 'G' : i < g + t.forwards ? 'F' : 'D') as PoolPlayer['role']
    const bio = p.bio ?? ({ position: p.pref } as PoolPlayer['bio'])
    // College: potential from his overall and age, not FHM's NHL-scale one (Sean 2026-11-25).
    return { name: p.name, jersey: p.jersey, role, attributes: p.attributes, bio: f.isCollege ? withCollegePotential(bio, overallRating(p.attributes, role === 'G', game))! : bio }
  })
  const order = { G: 0, F: 1, D: 2 }
  return out.sort((a, b) => order[a.role] - order[b.role] || overallRating(b.attributes, b.role === 'G', game) - overallRating(a.attributes, a.role === 'G', game))
}
