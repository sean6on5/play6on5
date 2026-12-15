// The NCAA off-season on Today (Sean 2026-12-02): who left, five weeks of recruiting, then the
// next season. Recruits show their motivation and the interest they have in your school, never
// what the motivation cares about: you feel that out from the scores.
import type { GameConfig } from '../../../NOSE4Web Source/src/core/games'
import type { Franchise } from './franchise'
import { startOffseason, beginRecruiting, finishOffseason, checkIn, checkInsDone, confirmDevelopment, type Offseason } from './offseason'
import { plansFor, suggestPlan, stageOf, type PlanKey, type Role as DevRole } from '../franchise/progression'
import { overallRating } from '../../../NOSE4Web Source/src/core/rating'
import { collegePotential } from './bio'
import { recapHtml, drawRecapPhotos } from './season-recap'
import type { Playoffs } from '../franchise/playoffs'
import { MOTIVATIONS, MAX_HOURS_PER_RECRUIT, WEEKS, autoPlan, clampPlan, endWeek, interestOf, scout, admits, type Recruit, type Recruiting, type Role } from '../franchise/recruiting'
import { spiderFor } from './player-card'
import { primeDefaults } from '../franchise/progression'
import { ask } from './ask'
import { flagHtml } from './flags'
import { photoDrawer } from './player-hover'
import { photoName } from '../snes-photos'
import { esc } from './views'

export interface OffseasonCtx {
  f: Franchise
  game: GameConfig
  teamTag: (key: string) => string
  save: () => Promise<void>
  refresh: () => void          // redraws the hub (after the new season starts)
  bracketHtml: (po: Playoffs) => string
  regulationSeconds: () => number
}
interface View { kind: 'freshmen' | 'transfers'; role: 'all' | Role; show: 'open' | 'all' | 'mine'; stars: 'all' | '5' | '4' | '3' | '2' | '1'; admissible: boolean }
// Filters (Sean 2026-12-02): by stars, and only the recruits your school can admit (on by default).
const view: View = { kind: 'freshmen', role: 'all', show: 'open', stars: 'all', admissible: true }

const posOf = (x: Recruit) => (x.player.role === 'G' ? 'G' : (x.player.bio?.position as string | undefined) ?? x.player.pref ?? x.player.role)
const nextSeason = (s: string) => `${Number(s.slice(0, 4)) + 1}-${String(Number(s.slice(0, 4)) + 2).slice(2)}`

const starsHtml = (n: number) => `<span class="os-stars" title="${n} star${n > 1 ? 's' : ''}">${'★'.repeat(n)}<span class="off">${'★'.repeat(5 - n)}</span></span>`
// His interest in your school: the bar is full when he'd commit.
const interestBar = (i: number, full: number) => `<span class="os-bar"><span style="width:${Math.max(0, Math.min(100, (i / Math.max(1, full)) * 100)).toFixed(1)}%"></span></span>`

// The card while the mouse is over a recruit's name: his ratings as the scouts see them (off by the
// same margin as his stars) and the other schools spending hours on him.
let tip: HTMLDivElement | null = null
function hoverCards(el: HTMLElement, c: OffseasonCtx, r: Recruiting) {
  if (!tip) { tip = document.createElement('div'); tip.className = 'player-tip os-tip'; tip.hidden = true; document.body.appendChild(tip) }
  const t = tip, me = c.f.user.key
  el.querySelectorAll<HTMLElement>('[data-recruit]').forEach((n) => {
    n.onmouseenter = () => {
      const x = r.recruits.find((y) => y.id === Number(n.dataset.recruit))
      if (!x) return
      const scale = (x.seen ?? x.ovr) / Math.max(1, x.ovr)
      const attrs = x.player.attributes.map((v, i) => (i === 0 ? v : Math.max(0, Math.min(6, v * scale))))
      const others = Object.entries(r.hours[x.id] ?? {}).filter(([k, h]) => k !== me && h > 0)
        .sort((a, b) => interestOf(r, x.id, b[0]) - interestOf(r, x.id, a[0])).map(([k]) => k)
      const b = x.player.bio ?? {}
      t.innerHTML = `<div class="tip-name">${esc(x.player.name)}</div>
        <div class="note">${esc(posOf(x))} - age ${b.age ?? '?'} ${b.nationality ? flagHtml(String(b.nationality)) : ''}${x.sat ? ` - SAT ${x.sat}` : ''}</div>
        <div class="note">${esc(MOTIVATIONS[x.motivation].label)}${x.from ? ` - transfer from ${esc(c.f.name(x.from))}` : ''}</div>
        <div class="tip-ovr">${starsHtml(x.stars ?? 1)}</div>
        ${spiderFor(attrs, x.player.role === 'G')}
        <div class="os-targets"><div class="note">${others.length ? 'Other schools recruiting him:' : 'No other school is recruiting him yet.'}</div>
          ${others.map((k) => `<div>${esc(c.f.name(k))}</div>`).join('')}</div>`
      t.hidden = false
      const rc = n.getBoundingClientRect(), w = t.offsetWidth, h = t.offsetHeight
      let xx = rc.right + 12; if (xx + w > window.innerWidth - 8) xx = Math.max(8, rc.left - w - 12)
      const yy = Math.max(8, Math.min(window.innerHeight - h - 8, rc.top + rc.height / 2 - h / 2))
      t.style.left = `${xx + window.scrollX}px`; t.style.top = `${yy + window.scrollY}px`
    }
    n.onmouseleave = () => { t.hidden = true }
  })
}

export function renderOffseason(el: HTMLElement, c: OffseasonCtx) {
  if (tip) tip.hidden = true
  const f = c.f, o = f.save.offseason, me = f.user.key
  if (!o) {
    el.innerHTML = recapHtml({ f, teamTag: c.teamTag, bracketHtml: c.bracketHtml, regulationSeconds: c.regulationSeconds(), action: '<div class="buttons"><button class="primary os-start">Start the off-season</button></div>' })
    drawRecapPhotos(el, f, c.game)
    el.querySelectorAll<HTMLButtonElement>('.os-start').forEach((b) => { b.onclick = async () => {
      el.querySelectorAll<HTMLButtonElement>('.os-start').forEach((x) => { x.disabled = true })
      const s = f.save.leagueSettings, d = primeDefaults(true)
      await startOffseason(f, c.game, { primeStart: s?.primeStart ?? d.primeStart, primeEnd: s?.primeEnd ?? d.primeEnd })
      renderOffseason(el, c)
    } })
    return
  }
  if (o.phase === 'departures') {
    el.innerHTML = `<div class="card"><div><div class="big">Departures</div>
      <p class="note">Your graduates are moving on. Check in with each player weighing a pro contract or a transfer to hear his decision; recruiting starts once you've spoken with all of them.</p></div>
      <div class="buttons"><button class="primary" id="os-dep">Open departures</button></div></div>`
    el.querySelector<HTMLButtonElement>('#os-dep')!.onclick = () => departuresDialog(el, c)
    departuresDialog(el, c)
    return
  }
  if (o.phase === 'development') { renderDevelopment(el, c); return }
  if (o.recruiting.recruits.some((x) => x.stars === undefined)) scout(o.recruiting.recruits)
  const transfers = view.kind === 'transfers'
  const r = o.recruiting, adm = o.recruiting.admissions?.[me], need = r.needs[me] ?? { F: 0, D: 0, G: 0 }, budget = r.budget[me] ?? 0
  const done = r.week > WEEKS || !Object.values(r.needs).some((n) => n.F + n.D + n.G > 0)
  const rr = r as typeof r & { planWeek?: number }
  // The first week starts from the computer's choices (the positions you lost first); after that,
  // your hours carry over from week to week.
  if (!done && rr.planWeek === undefined) { r.plan = autoPlan(r, me); rr.planWeek = r.week }
  const used = Object.values(clampPlan(r, me, r.plan)).reduce((a, b) => a + b, 0)

  const signed = r.recruits.filter((x) => x.committed === me)
  // How many forwards, defencemen and goalies the team lost (Sean 2026-12-02).
  const roleOfPos = (pos: string): Role => (pos === 'G' ? 'G' : /D$/.test(pos) ? 'D' : 'F')
  const lostBy: Record<Role, number> = { F: 0, D: 0, G: 0 }
  for (const d of o.departed[me] ?? []) lostBy[roleOfPos(d.pos)]++
  const lostTable = `<table class="os-lost"><thead><tr><th></th><th>F</th><th>D</th><th>G</th></tr></thead><tbody><tr><th>Lost</th><td>${lostBy.F}</td><td>${lostBy.D}</td><td>${lostBy.G}</td></tr></tbody></table>`
  const head = `<div class="card os-head"><div>
      <div class="big">${done ? 'Recruiting is over' : `Recruiting - week ${r.week} of ${WEEKS}`}</div>
      <div class="note">${done ? `${signed.length} signed with you.` : `Hours this week: <b id="os-used">${used}</b> of ${budget} (at most ${MAX_HOURS_PER_RECRUIT} on one recruit). Places to fill: ${need.F} F, ${need.D} D, ${need.G} G.`}</div>
      ${adm?.satMin || adm?.usOnly ? `<div class="note">Admissions: ${[adm.satMin ? `freshmen need an SAT of ${adm.satMin} or more` : '', adm.usOnly ? 'US players only' : ''].filter(Boolean).join('; ')}.</div>` : ''}
      <div class="note">A recruit commits to a school once his interest bar for it fills. ${done ? '' : `In week ${WEEKS}, anyone left goes to the school he's most interested in.`}</div></div>
    ${lostTable}
    <div class="buttons">${done
      ? `<button id="os-dep">Departures</button><button class="primary" id="os-develop">Continue to player development</button>`
      : `<button id="os-dep">Departures</button><button id="os-auto">Auto-assign</button><button id="os-clear">Clear</button><button class="primary" id="os-end">End week ${r.week}</button>`}</div></div>`

  const list = r.recruits.filter((x) => (view.kind === 'transfers' ? !!x.from : !x.from) && (view.role === 'all' || x.player.role === view.role)
    && (view.show === 'all' || (view.show === 'mine' ? x.committed === me || (r.plan[x.id] ?? 0) > 0 : !x.committed))
    && (view.stars === 'all' || (x.stars ?? 1) === Number(view.stars))
    && (!view.admissible || x.committed === me || admits(adm, x)))
    .sort((a, b) => (b.seen ?? b.ovr) - (a.seen ?? a.ovr))
  const rows = list.map((x) => {
    const mine = interestOf(r, x.id, me), own = x.from === me
    const ok = admits(adm, x)
    const can = !done && !x.committed && !own && ok && need[x.player.role] > 0
    const status = x.committed ? `${x.committed === me ? '<b>Signed with you</b>' : `Committed to ${c.teamTag(x.committed)}`} <span class="note">(week ${x.week})</span>`
      : own ? '<span class="note">Left your team</span>' : !ok ? `<span class="note">${adm?.usOnly && x.player.bio?.nationality !== 'United States' ? 'US players only' : 'SAT too low'}</span>` : done ? '<span class="note">Unsigned</span>' : need[x.player.role] <= 0 ? '<span class="note">No place for him</span>' : 'Open'
    const b = x.player.bio ?? {}
    const from = x.from ? `<div class="note">Transfer from ${esc(f.name(x.from))}</div>` : ''
    return `<tr${x.committed === me ? ' class="mine"' : ''}>
      <td>${can ? `<input class="os-hours" type="number" min="0" max="${MAX_HOURS_PER_RECRUIT}" step="1" data-id="${x.id}" value="${r.plan[x.id] ?? 0}">` : ''}</td>
      <td><span class="os-name" data-recruit="${x.id}">${esc(x.player.name)}</span>${from}</td><td>${esc(posOf(x))}</td><td>${b.age ?? ''}</td><td>${b.nationality ? flagHtml(String(b.nationality)) : ''}</td>${transfers ? '' : `<td>${x.sat ?? ''}</td>`}<td>${starsHtml(x.stars ?? 1)}</td>
      <td class="os-mot">${esc(MOTIVATIONS[x.motivation].label)}</td>
      <td class="os-int">${own || !ok ? '' : interestBar(mine, x.ovr)}</td>
      <td>${status}</td></tr>`
  }).join('')
  const tab = (k: string, label: string, cur: string, attr: string) => `<button class="${k === cur ? 'on' : ''}" data-${attr}="${k}">${label}</button>`
  const recruits = `<div class="box os-box">
    <div class="os-filters"><span class="os-group">${tab('freshmen', 'Freshmen', view.kind, 'kind')}${tab('transfers', 'Transfers', view.kind, 'kind')}</span><span class="os-group">${(['all', 'F', 'D', 'G'] as const).map((k) => tab(k, k === 'all' ? 'All' : k, view.role, 'role')).join('')}</span>
      <span class="os-group">${tab('open', 'Unsigned', view.show, 'show')}${tab('mine', 'Yours', view.show, 'show')}${tab('all', 'Everyone', view.show, 'show')}</span>
      <span class="os-group">${(['all', '5', '4', '3', '2', '1'] as const).map((k) => tab(k, k === 'all' ? 'All stars' : '★'.repeat(Number(k)), view.stars, 'stars')).join('')}</span>
      <label class="os-check"><input type="checkbox" id="os-admissible"${view.admissible ? ' checked' : ''}> Only recruits you can admit</label>
      <span class="note">${list.length} recruits</span></div>
    <div class="os-scroll"><table class="os-table"><thead><tr><th>Hours</th><th>Recruit</th><th>Pos</th><th>Age</th><th>Nation</th>${transfers ? '' : '<th>SAT</th>'}<th>Rating</th><th>Motivation</th><th>Interest</th><th></th></tr></thead>
    <tbody>${rows || `<tr><td colspan="${transfers ? 9 : 10}" class="note">None.</td></tr>`}</tbody></table></div></div>`

  el.innerHTML = head + recruits
  hoverCards(el, c, r)

  const q = <T extends HTMLElement>(s: string) => el.querySelector<T>(s)
  el.querySelectorAll<HTMLButtonElement>('[data-kind]').forEach((b) => { b.onclick = () => { view.kind = b.dataset.kind as View['kind']; renderOffseason(el, c) } })
  el.querySelectorAll<HTMLButtonElement>('[data-role]').forEach((b) => { b.onclick = () => { view.role = b.dataset.role as View['role']; renderOffseason(el, c) } })
  el.querySelectorAll<HTMLButtonElement>('[data-show]').forEach((b) => { b.onclick = () => { view.show = b.dataset.show as View['show']; renderOffseason(el, c) } })
  el.querySelectorAll<HTMLButtonElement>('[data-stars]').forEach((b) => { b.onclick = () => { view.stars = b.dataset.stars as View['stars']; renderOffseason(el, c) } })
  const adOnly = el.querySelector<HTMLInputElement>('#os-admissible'); if (adOnly) adOnly.onchange = () => { view.admissible = adOnly.checked; renderOffseason(el, c) }
  el.querySelectorAll<HTMLInputElement>('.os-hours').forEach((inp) => {
    inp.onchange = () => {
      const id = Number(inp.dataset.id), others = Object.entries(r.plan).filter(([k]) => +k !== id).reduce((a, [, v]) => a + v, 0)
      const h = Math.max(0, Math.min(MAX_HOURS_PER_RECRUIT, budget - others, Math.floor(Number(inp.value) || 0)))
      if (h) r.plan[id] = h; else delete r.plan[id]
      inp.value = String(h)
      q('#os-used')!.textContent = String(others + h)
      void c.save()
    }
  })
  const dep = q<HTMLButtonElement>('#os-dep'); if (dep) dep.onclick = () => departuresDialog(el, c)
  const auto = q<HTMLButtonElement>('#os-auto'); if (auto) auto.onclick = () => { r.plan = autoPlan(r, me); void c.save(); renderOffseason(el, c) }
  const clear = q<HTMLButtonElement>('#os-clear'); if (clear) clear.onclick = () => { r.plan = {}; void c.save(); renderOffseason(el, c) }
  const end = q<HTMLButtonElement>('#os-end')
  if (end) end.onclick = async () => {
    const left = budget - used
    if (left > 0 && !await ask(`You have ${left} hour${left > 1 ? 's' : ''} left this week. End the week anyway?`, `End week ${r.week}`)) return
    // The recruits you were after (hours this week or before) who sign this week (Sean 2026-12-02).
    const targeted = r.recruits.filter((x) => !x.committed && ((r.hours[x.id]?.[me] ?? 0) > 0 || (r.plan[x.id] ?? 0) > 0)).map((x) => x.id)
    const week = r.week
    endWeek(r, me)
    await c.save()
    renderOffseason(el, c)
    const signed = r.recruits.filter((x) => targeted.includes(x.id) && x.committed)
    if (signed.length) commitsDialog(signed, week, c)
  }
  const develop = q<HTMLButtonElement>('#os-develop')
  if (develop) develop.onclick = async () => { o.phase = 'development'; await c.save(); renderOffseason(el, c) }
}

// The recruits you were targeting who committed this week: to you, or elsewhere.
function commitsDialog(list: Recruit[], week: number, c: OffseasonCtx) {
  const me = c.f.user.key
  let d = document.getElementById('os-commits') as HTMLDialogElement | null
  if (!d) { d = document.createElement('dialog'); d.id = 'os-commits'; document.body.appendChild(d) }
  const dlg = d
  const mine = list.filter((x) => x.committed === me), lost = list.filter((x) => x.committed !== me)
  const row = (x: Recruit) => `<div class="commit-row${x.committed === me ? ' mine' : ''}"><div><b>${esc(x.player.name)}</b><span class="note">${esc(posOf(x))} - ${starsHtml(x.stars ?? 1)}</span></div>
    <div>${x.committed === me ? '<b>Signed with you!</b>' : `Committed to ${c.teamTag(x.committed!)}`}</div></div>`
  dlg.innerHTML = `<h2>Week ${week} commitments</h2>
    ${mine.length ? `<h3>Signed with you</h3>${mine.map(row).join('')}` : ''}
    ${lost.length ? `<h3>Went elsewhere</h3>${lost.map(row).join('')}` : ''}
    <div class="buttons dep-buttons"><button class="primary" id="commits-ok">OK</button></div>`
  dlg.querySelector<HTMLButtonElement>('#commits-ok')!.onclick = () => dlg.close()
  dlg.showModal()
}

// ------------------------------------------------------------------ player development
// (Sean 2026-12-02) After recruiting: a plan for each returning player, confirmed; then everyone
// develops and the results show who improved.
// The player card on the development screen (Sean 2026-12-02): photo, ratings and spider chart
// for a returning player, so you can pick his plan. After confirming it shows his new ratings.
function devHover(el: HTMLElement, c: OffseasonCtx) {
  if (!tip) { tip = document.createElement('div'); tip.className = 'player-tip os-tip'; tip.hidden = true; document.body.appendChild(tip) }
  const t = tip, f = c.f, me = f.user.key, o = f.save.offseason as Offseason
  el.querySelectorAll<HTMLElement>('[data-dev]').forEach((n) => {
    n.onmouseenter = () => {
      const p = (o.staying[me] ?? []).find((y) => y.name === n.dataset.dev)
      if (!p) return
      const goalie = p.role === 'G', ovr = overallRating(p.attributes, goalie, c.game)
      const age = (p.bio?.age as number | undefined) ?? 20
      const k = f.team(me).players.findIndex((y) => photoName(y.name) === photoName(p.name))
      const photo = k >= 0 ? photoDrawer(f, c.game, me, k) : null
      const pos = goalie ? 'G' : (p.bio?.position as string | undefined) ?? p.pref ?? p.role
      t.innerHTML = `<div class="tip-head">${photo ? '<canvas class="tip-photo"></canvas>' : ''}<div><div class="tip-name">${esc(p.name)}</div>
        <div class="note">${esc(pos)} - age ${age}${p.bio?.nationality ? ` ${flagHtml(String(p.bio.nationality))}` : ''}</div>
        <div class="tip-ovr">${ovr}</div></div></div>
        ${spiderFor(p.attributes, goalie)}`
      if (photo) photo(t.querySelector<HTMLCanvasElement>('.tip-photo')!)
      t.hidden = false
      const rc = n.getBoundingClientRect(), w = t.offsetWidth, h = t.offsetHeight
      let xx = rc.right + 12; if (xx + w > window.innerWidth - 8) xx = Math.max(8, rc.left - w - 12)
      const yy = Math.max(8, Math.min(window.innerHeight - h - 8, rc.top + rc.height / 2 - h / 2))
      t.style.left = `${xx + window.scrollX}px`; t.style.top = `${yy + window.scrollY}px`
    }
    n.onmouseleave = () => { t.hidden = true }
  })
}

// Column sorting on the development tables (Sean 2026-12-02): click a heading to sort, again to
// reverse, a third time for the original order. Numbers sort highest first.
const devSort: { by: string | null; down: boolean } = { by: null, down: false }
const sortHead = (k: string, label: string) => `<th class="sortable${devSort.by === k ? ' sorted' : ''}" data-sort="${k}">${label}${devSort.by === k ? (devSort.down ? ' -' : ' +') : ''}</th>`
function sortRows<T>(rows: T[], value: (r: T, k: string) => string | number): T[] {
  const k = devSort.by
  if (!k) return rows
  const out = rows.map((r, i) => ({ r, i }))
  out.sort((a, b) => {
    const x = value(a.r, k), y = value(b.r, k), dir = (typeof x === 'number' ? -1 : 1) * (devSort.down ? -1 : 1)
    return (x < y ? -1 : x > y ? 1 : 0) * dir || a.i - b.i
  })
  return out.map((o) => o.r)
}
function wireSort(el: HTMLElement, redraw: () => void) {
  el.querySelectorAll<HTMLElement>('th[data-sort]').forEach((h) => { h.onclick = () => {
    const k = h.dataset.sort!
    if (devSort.by !== k) { devSort.by = k; devSort.down = false } else if (!devSort.down) devSort.down = true; else devSort.by = null
    redraw()
  } })
}

function renderDevelopment(el: HTMLElement, c: OffseasonCtx) {
  const f = c.f, o = f.save.offseason as Offseason, me = f.user.key
  const begin = `<button class="primary" id="os-begin">Set up the ${esc(nextSeason(f.structure.season))} season</button>`
  if (o.developed) {
    const res = o.developed.slice().sort((a, b) => (b.after - b.before) - (a.after - a.before) || b.after - a.after)
    const up = res.filter((x) => x.changes.some((ch) => ch.by > 0)).length, down = res.filter((x) => x.changes.some((ch) => ch.by < 0)).length
    const label = (k: PlanKey, role: DevRole) => plansFor(role).find((p) => p.key === k)?.label ?? k
    const what = (x: (typeof res)[number]) => x.changes.length ? x.changes.map((ch) => `${ch.by > 0 ? '+' : ''}${ch.by} ${esc(ch.rating)}`).join(', ') : 'No change'
    const tag = (x: (typeof res)[number]) => x.changes.some((ch) => ch.by > 0) ? '<span class="dev-tag up">Improved</span>' : x.changes.some((ch) => ch.by < 0) ? '<span class="dev-tag down">Declined</span>' : '<span class="dev-tag same">No change</span>'
    const result = (x: (typeof res)[number]) => x.changes.some((ch) => ch.by > 0) ? 'Improved' : x.changes.some((ch) => ch.by < 0) ? 'Declined' : 'No change'
    const shown = sortRows(res, (x, k) => k === 'name' ? x.name : k === 'pos' ? x.pos : k === 'age' ? x.age : k === 'plan' ? label(x.plan, x.role)
      : k === 'ovr' ? x.after : k === 'gain' ? x.after - x.before : result(x))
    el.innerHTML = `<div class="card os-head"><div><div class="big">Player development</div>
        <div class="note">${up} improved, ${down} declined, ${res.length - up - down} unchanged.</div></div>
        <div class="buttons">${begin}</div></div>
      <div class="box os-box"><table class="os-table"><thead><tr>${sortHead('name', 'Player')}${sortHead('pos', 'Pos')}${sortHead('age', 'Age')}${sortHead('plan', 'Plan')}${sortHead('ovr', 'Overall')}${sortHead('gain', 'Ratings')}${sortHead('result', '')}</tr></thead><tbody>
      ${shown.map((x) => `<tr><td><span class="os-name" data-dev="${esc(x.name)}">${esc(x.name)}</span></td><td>${esc(x.pos)}</td><td>${x.age}</td><td>${esc(label(x.plan, x.role))}</td><td>${x.before}${x.after !== x.before ? ` &rarr; <b>${x.after}</b>` : ''}</td><td>${what(x)}</td><td>${tag(x)}</td></tr>`).join('')}
      </tbody></table></div>`
    devHover(el, c)
    wireSort(el, () => renderDevelopment(el, c))
  } else {
    const players = o.staying[me] ?? [], prime = o.prime
    const plans = f.save.devPlans?.[me] ?? {}
    const stageText = { developing: 'Developing', prime: 'In his prime', declining: 'Declining' } as const
    const info = players.map((p) => {
      const ovr = overallRating(p.attributes, p.role === 'G', c.game), age = (p.bio?.age as number | undefined) ?? 20
      const now = (plans[p.name] as PlanKey | undefined) ?? suggestPlan(p.attributes, p.role, f.save.rises?.[p.name])
      const stage = stageOf(age, prime?.primeStart, prime?.primeEnd)
      const pos = p.role === 'G' ? 'G' : (p.bio?.position as string | undefined) ?? p.pref ?? p.role
      return { p, ovr, age, now, stage, pos, pot: collegePotential(ovr, age).grade, plan: plansFor(p.role).find((o2) => o2.key === now)?.label ?? now }
    })
    const stageRank = { developing: 0, prime: 1, declining: 2 } as const
    const rows = sortRows(info, (x, k) => k === 'name' ? x.p.name : k === 'pos' ? x.pos : k === 'age' ? x.age : k === 'ovr' ? x.ovr
      : k === 'pot' ? x.pot : k === 'stage' ? `${stageRank[x.stage]}` : x.plan).map(({ p, ovr, age, now, stage }) => {
      return `<tr><td><span class="os-name" data-dev="${esc(p.name)}">${esc(p.name)}</span></td><td>${esc(p.role === 'G' ? 'G' : (p.bio?.position as string | undefined) ?? p.pref ?? p.role)}</td><td>${age}</td><td>${ovr}</td><td>${esc(collegePotential(ovr, age).grade)}</td><td>${stageText[stage]}</td>
        <td><select class="dev-plan" data-plan="${esc(p.name)}">${plansFor(p.role).map((o2) => `<option value="${o2.key}"${o2.key === now ? ' selected' : ''}>${esc(o2.label)}</option>`).join('')}</select></td></tr>`
    }).join('')
    el.innerHTML = `<div class="card os-head"><div><div class="big">Player development</div>
        <div class="note">Choose a development plan for each returning player, then confirm. Players still developing can improve in their plan's ratings; players past their prime may decline.</div></div>
        <div class="buttons"><button class="primary" id="os-confirm">Confirm development</button></div></div>
      <div class="box os-box"><table class="os-table"><thead><tr>${sortHead('name', 'Player')}${sortHead('pos', 'Pos')}${sortHead('age', 'Age')}${sortHead('ovr', 'Ovr')}${sortHead('pot', 'Potential')}${sortHead('stage', 'Stage')}${sortHead('plan', 'Plan')}</tr></thead><tbody>${rows}</tbody></table></div>`
    devHover(el, c)
    wireSort(el, () => renderDevelopment(el, c))
    el.querySelectorAll<HTMLSelectElement>('.dev-plan').forEach((sel) => { sel.onchange = async () => {
      const all = { ...(f.save.devPlans ?? {}) }, team = { ...(all[me] ?? {}) }
      team[sel.dataset.plan!] = sel.value as PlanKey; all[me] = team; f.save.devPlans = all
      await c.save()
    } })
    el.querySelector<HTMLButtonElement>('#os-confirm')!.onclick = async (e) => {
      if (!await ask('Confirm these development plans? Every returning player develops now.', 'Confirm development')) return
      ;(e.target as HTMLButtonElement).disabled = true
      await confirmDevelopment(f, c.game)
      await c.save()
      renderDevelopment(el, c)
    }
    return
  }
  const b = el.querySelector<HTMLButtonElement>('#os-begin')!
  b.onclick = async () => {
    b.disabled = true
    await finishOffseason(f, c.game)
    await c.save()
    c.refresh()
  }
}

// ------------------------------------------------------------------ departures (a pop-up)
// The graduates, and a check-in with each player who might leave: he tells you then (Sean 2026-12-02).
function departuresDialog(el: HTMLElement, c: OffseasonCtx) {
  const f = c.f, o = f.save.offseason as Offseason, me = f.user.key
  let dlg = document.getElementById('os-departures') as HTMLDialogElement | null
  if (!dlg) { dlg = document.createElement('dialog'); dlg.id = 'os-departures'; document.body.appendChild(dlg) }
  const d = dlg
  const draw = () => {
    const recruiting = o.phase !== 'departures'
    const grads = (o.departed[me] ?? []).filter((x) => x.why === 'graduated')
    const others = recruiting ? (o.departed[me] ?? []).filter((x) => x.why !== 'graduated' && !o.checkIns.some((k) => k.name === x.name)) : []
    const done = checkInsDone(o)
    const situation = (k: Offseason['checkIns'][number]) => (k.kind === 'pro' ? (k.drafted ? 'Weighing a contract with the NHL team that drafted him' : 'Has received pro offers') : 'Considering a transfer')
    const checks = o.checkIns.map((k, i) => `<div class="dep-row${k.result ? ` ${k.result}` : ''}">
      <div class="dep-who"><b>${esc(k.name)}</b><span class="note">${esc(k.pos)} - ${k.ovr} overall</span><span class="note">${situation(k)}</span></div>
      ${k.result ? `<div class="dep-quote">"${esc(k.quote ?? '')}"</div><div class="dep-tag ${k.result}">${k.result === 'leaving' ? (k.kind === 'pro' ? 'Turning pro' : 'Transferring') : 'Staying'}</div>`
        : `<div class="dep-quote"></div><div><button data-check="${i}">Check in</button></div>`}</div>`).join('')
    d.innerHTML = `<h2>Departures</h2>
      <h3>Graduating</h3>
      ${grads.length ? `<div class="dep-list">${grads.map((x) => `<div><b>${esc(x.name)}</b> <span class="note">${esc(x.pos)} - ${x.ovr} overall</span></div>`).join('')}</div>` : '<p class="note">Nobody graduates.</p>'}
      <h3>Check-ins</h3>
      ${o.checkIns.length ? checks : '<p class="note">Nobody is thinking of leaving.</p>'}
      ${others.length ? `<h3>Also gone</h3><div class="dep-list">${others.map((x) => `<div><b>${esc(x.name)}</b> <span class="note">${esc(x.pos)}</span></div>`).join('')}</div>` : ''}
      <div class="buttons dep-buttons">${recruiting ? '<button class="primary" id="dep-close">Close</button>'
        : `<button id="dep-close">Close</button><button class="primary" id="dep-go"${done ? '' : ' disabled'}>Continue to recruiting</button>`}</div>
      ${recruiting || done ? '' : '<p class="note dep-hint">Check in with everyone to continue.</p>'}`
    d.querySelectorAll<HTMLButtonElement>('[data-check]').forEach((b) => { b.onclick = async () => { checkIn(o, o.checkIns[Number(b.dataset.check)]); await c.save(); draw() } })
    d.querySelector<HTMLButtonElement>('#dep-close')!.onclick = () => d.close()
    const go = d.querySelector<HTMLButtonElement>('#dep-go')
    if (go) go.onclick = async () => { go.disabled = true; await beginRecruiting(f, c.game); await c.save(); d.close(); renderOffseason(el, c) }
  }
  draw()
  if (!d.open) d.showModal()
}
