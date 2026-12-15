// Team Management > Trades (NHL; Sean 2026-12-03; trades.ts). Drag players, prospects and picks into
// the deal: yours into the left box, the other team's into the right (or double-click one). Each team's
// box under its banner (yours) or dropdown (theirs) shows the deal for it: value in and out as your team
// sees it (yours only), cap or budget and roster after, and the other team's reaction (never its
// numbers). Hovering a player shows his card.
// Offers from computer teams (Sean 2026-12-10, trades.ts cpuOffer) sit above the deal: accept, decline,
// or open one in the deal boxes to change it and propose it yourself.
import type { GameConfig } from '../../../NOSE4Web Source/src/core/games'
import type { Franchise } from './franchise'
import { ufaAtEnd } from './bio'
import { esc } from './views'
import { money } from './bio'
import { ask } from './ask'
import { flagHtml } from './flags'
import { playerAttr } from './player-hover'
import {
  assetId, assetsOf, evaluate, makeTrade, offerDeal, offerFrom, offerStands, reaction, suggestion, tradeContext, tradingOpen, ACCEPT_AT,
  type Asset, type AssetRow, type Deal, type Side, type TradeOffer,
} from './trades'

type Tab = 'roster' | 'prospects' | 'picks'
const state: { partner: string | null; mine: Map<string, Asset>; theirs: Map<string, Asset>; tabMine: Tab; tabTheirs: Tab; note: string } = { partner: null, mine: new Map(), theirs: new Map(), tabMine: 'roster', tabTheirs: 'roster', note: '' }

export function renderTradesPage(el: HTMLElement, f: Franchise, game: GameConfig, teamTag: (k: string) => string, redraw: () => void, saved: () => Promise<void>) {
  const me = f.user.key
  const open = tradingOpen(f)
  if (!open.open) { el.innerHTML = `<div class="box"><p>${esc(open.why)}</p>${tradeLog(f, teamTag)}</div>`; return }
  if (!state.partner || state.partner === me || !f.byKey.has(state.partner)) { state.partner = f.refs.filter((r) => r.key !== me).sort((x, y) => x.name.localeCompare(y.name))[0].key; state.theirs.clear() }
  const them = state.partner
  const ctx = tradeContext(f, game)
  const deal: Deal = { a: me, b: them, fromA: [...state.mine.values()], fromB: [...state.theirs.values()] }
  const e = evaluate(ctx, deal)
  const r = reaction(e.B.net, e.B.need)
  const empty = !deal.fromA.length && !deal.fromB.length
  const rowsMine = assetsOf(ctx, me, me), rowsTheirs = assetsOf(ctx, them, me)
  const rowOf = (a: Asset) => [...rowsMine, ...rowsTheirs].find((x) => assetId(x.asset) === assetId(a))
  const pickName = (a: Asset, owner: string) => (a.kind === 'pick' ? `${a.year} round ${a.round}${a.team !== owner ? ` (${a.team})` : ''}` : '')

  // The deal: two drop boxes.
  const chip = (a: Asset, mine: boolean) => {
    const x = rowOf(a), id = assetId(a), owner = mine ? me : them
    const label = a.kind === 'pick' ? esc(pickName(a, owner)) : `<span ${playerAttr(owner, a.name)}>${esc(a.name)}</span>`
    const keep = mine && a.kind === 'player' && x?.years ? `<select class="tr-retain" data-retain="${esc(id)}">${[0, 0.25, 0.5].map((v) => `<option value="${v}" ${(a.retain ?? 0) === v ? 'selected' : ''}>${v ? `keep ${v * 100}% (${money(x.salary * v)})` : 'keep no salary'}</option>`).join('')}</select>` : ''
    return `<div class="tr-chip"><span class="tr-chip-name">${label}</span><span class="note">${x ? x.value.toFixed(2) : ''}</span>${keep}<button class="tr-x" data-remove="${mine ? 'mine' : 'theirs'}" data-id="${esc(id)}" title="Take out">×</button></div>`
  }
  const dropBox = (mine: boolean) => {
    const xs = mine ? deal.fromA : deal.fromB
    return `<div class="tr-drop" data-drop="${mine ? 'mine' : 'theirs'}"><div class="tr-drop-title">${mine ? 'You send' : `${esc(f.name(them))} send`}</div>
      ${xs.map((a) => chip(a, mine)).join('') || `<div class="note tr-drop-hint">Drag ${mine ? 'your' : 'their'} players, prospects or picks here</div>`}</div>`
  }
  // Each team's box: the deal for it.
  const fitLine = (s: Side) => `${s.kind === 'cap' ? 'Cap' : 'Budget'} after: ${money(s.payrollAfter)} of ${money(s.limit)} ${s.fits ? '✓' : '<b class="tr-bad">over</b>'}<br>Roster after: ${s.roster.total} (${s.roster.F} F, ${s.roster.D} D, ${s.roster.G} G) ${s.rosterOk ? '✓' : '<b class="tr-bad">not allowed</b>'}`
  const infoMine = empty ? '<span class="note">No deal yet.</span>' : `Value in: <b>${e.A.gets.toFixed(2)}</b> · out: <b>${e.A.gives.toFixed(2)}</b> · net: <b class="${e.A.net >= 0 ? 'tr-good' : 'tr-bad'}">${e.A.net >= 0 ? '+' : ''}${e.A.net.toFixed(2)}</b><br>${fitLine(e.A)}`
  const infoTheirs = empty ? '<span class="note">No deal yet.</span>' : `<span class="tr-reaction lvl${r.level}">“${esc(r.text)}”</span><br>${e.B.core.length ? `<span class="note">${andList(e.B.core.map((n) => `<b>${esc(n)}</b>`))} ${e.B.core.length > 1 ? 'are core players' : 'is a core player'}: it would take an offer that blows them away.</span><br>` : ''}${fitLine(e.B)}`

  const column = (team: string, mine: boolean, rows: AssetRow[]) => {
    const tab = mine ? state.tabMine : state.tabTheirs, sel = mine ? state.mine : state.theirs
    const shown = rows.filter((x) => (tab === 'roster' ? x.asset.kind === 'player' : tab === 'prospects' ? x.asset.kind === 'prospect' : x.asset.kind === 'pick'))
    if (tab !== 'picks') shown.sort((a, b) => b.value - a.value)
    const tabs = (['roster', 'prospects', 'picks'] as Tab[]).map((t) => `<button data-tab-${mine ? 'mine' : 'theirs'}="${t}" class="${tab === t ? 'on' : ''}">${{ roster: 'Roster', prospects: 'Prospects', picks: 'Picks' }[t]}</button>`).join('')
    const row = (x: AssetRow) => {
      const id = assetId(x.asset), on = sel.has(id), p = x.player
      const nat = p?.bio?.nationality ? flagHtml(String(p.bio.nationality)) : ''
      const contract = x.asset.kind === 'player' ? (x.years ? `${money(x.salary)} x ${x.years}${p?.bio && !ufaAtEnd(p.bio) ? ' RFA' : ''}` : '-') : x.asset.kind === 'prospect' ? (p?.bio?.team ? esc(String(p.bio.team)) : '') : esc(x.detail)
      const who = x.asset.kind === 'pick' ? esc(x.label) : `${nat} <span class="tr-name" ${playerAttr(team, x.label)}>${esc(x.label)}</span>`
      return `<tr class="tr-row${on ? ' tr-on' : ''}" draggable="${on ? 'false' : 'true'}" data-asset="${esc(id)}" data-side="${mine ? 'mine' : 'theirs'}">
        <td>${who}</td><td>${x.asset.kind === 'pick' ? '' : esc(x.detail)}</td><td class="num">${x.age ?? ''}</td><td class="num">${x.overall ?? ''}</td>
        <td>${contract}</td><td class="num"><b>${x.value.toFixed(2)}</b></td></tr>`
    }
    const head = mine ? teamTag(team) : `<select id="tr-partner">${f.refs.filter((x) => x.key !== me).slice().sort((x, y) => x.name.localeCompare(y.name)).map((x) => `<option value="${x.key}" ${x.key === them ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select>`
    return `<div class="box tr-col">
      <div class="tr-head">${head}<span class="note">${esc(ctx.window(team))} · roster #${ctx.rosterRank(team)}, young talent #${ctx.poolRank(team)}</span></div>
      <div class="tr-info">${mine ? infoMine : infoTheirs}</div>
      <p class="toggle">${tabs}</p>
      <div class="tr-scroll"><table class="rank-table tr-table"><thead><tr><th>${tab === 'picks' ? 'Pick' : 'Player'}</th><th>${tab === 'picks' ? '' : 'Pos'}</th><th class="num">${tab === 'picks' ? '' : 'Age'}</th><th class="num">${tab === 'picks' ? '' : 'Ovr'}</th><th>${tab === 'picks' ? 'From' : tab === 'prospects' ? 'Club' : 'Contract'}</th><th class="num" title="Trade value to your team (point shares)">Value</th></tr></thead>
      <tbody>${shown.map(row).join('') || `<tr><td colspan="6" class="note">None.</td></tr>`}</tbody></table></div></div>`
  }
  // Offers from computer teams: the ones that still stand (the rest are dropped).
  const offers = (f.save.offers ?? []).filter((o) => offerStands(ctx, o))
  if (f.save.offers && offers.length !== f.save.offers.length) f.save.offers = offers
  const offerBox = (o: TradeOffer) => {
    const d = offerDeal(f, o), oe = evaluate(ctx, d), rows = [...assetsOf(ctx, me, me), ...assetsOf(ctx, o.team, me)]
    const item = (a: Asset, owner: string) => { const x = rows.find((r) => assetId(r.asset) === assetId(a)); return `${a.kind === 'pick' ? esc(pickName(a, owner)) : `<span class="who" ${playerAttr(owner, a.name)}>${esc(a.name)}</span>${x?.detail ? ` <span class="note">${esc(x.detail)}${x.age ? `, ${x.age}` : ''}</span>` : ''}`}${x ? ` <span class="note">(${x.value.toFixed(2)})</span>` : ''}` }
    const star = o.kind === 'buy' ? o.fromUser[0] : o.toUser[0]
    const pitch = o.kind === 'buy' ? `${esc(f.name(o.team))} are buying and have asked about ${esc(star.kind === 'pick' ? 'a pick' : star.name)}.` : `${esc(f.name(o.team))} are shopping ${esc(star.kind === 'pick' ? 'a pick' : star.name)} and think he'd fit your team.`
    return `<div class="tr-offer">
      <div class="tr-offer-head">${teamTag(o.team)}<span class="note">${pitch} Offer stands until ${esc(o.expires)}.</span></div>
      <div class="tr-offer-sides"><div><b>You get</b><br>${o.toUser.map((a) => item(a, o.team)).join('<br>')}</div><div><b>You send</b><br>${o.fromUser.map((a) => item(a, me)).join('<br>')}</div></div>
      <div class="tr-info">Value in: <b>${oe.A.gets.toFixed(2)}</b> · out: <b>${oe.A.gives.toFixed(2)}</b> · net: <b class="${oe.A.net >= 0 ? 'tr-good' : 'tr-bad'}">${oe.A.net >= 0 ? '+' : ''}${oe.A.net.toFixed(2)}</b><br>${fitLine(oe.A)}</div>
      <div class="buttons"><button class="primary" data-offer-accept="${esc(o.id)}">Accept</button><button data-offer-decline="${esc(o.id)}">Decline</button><button data-offer-open="${esc(o.id)}" title="Put it in the deal boxes to change it">Counter</button></div>
    </div>`
  }
  const offersHtml = offers.length ? `<div class="box tr-offers"><h3>Trade offers</h3>${offers.map(offerBox).join('')}</div>` : ''
  const ok = !empty && e.A.fits && e.B.fits && e.A.rosterOk && e.B.rosterOk
  el.innerHTML = `${offersHtml}<div class="box tr-deal">
      <div class="tr-drops">${dropBox(true)}${dropBox(false)}</div>
      ${state.note ? `<p class="tr-note">${state.note}</p>` : ''}
      <div class="buttons"><button id="tr-clear">Clear</button><button id="tr-ask" ${empty ? 'disabled' : ''}>Ask what they'd want</button><button id="tr-offer" ${empty ? 'disabled' : ''}>Ask what they'd add</button><button id="tr-propose" class="primary" ${ok ? '' : 'disabled'}>Propose trade</button></div>
      <p class="note">${esc(open.why)}</p>
    </div>
    <div class="tr-cols">${column(me, true, rowsMine)}${column(them, false, rowsTheirs)}</div>
    ${tradeLog(f, teamTag)}`

  // Adding: drag a row into its team's box, or double-click it.
  const add = (side: string, id: string) => {
    const mine = side === 'mine', sel = mine ? state.mine : state.theirs
    const a = (mine ? rowsMine : rowsTheirs).find((x) => assetId(x.asset) === id)?.asset
    if (a && !sel.has(id)) { sel.set(id, { ...a }); state.note = ''; redraw() }
  }
  el.querySelectorAll<HTMLElement>('tr[data-asset]').forEach((row) => {
    row.addEventListener('dragstart', (ev) => { ev.dataTransfer?.setData('text/plain', `${row.dataset.side}|${row.dataset.asset}`); el.querySelector(`[data-drop="${row.dataset.side}"]`)?.classList.add('tr-target') })
    row.addEventListener('dragend', () => el.querySelectorAll('.tr-target, .tr-over').forEach((x) => x.classList.remove('tr-target', 'tr-over')))
    row.addEventListener('dblclick', () => add(row.dataset.side!, row.dataset.asset!))
  })
  el.querySelectorAll<HTMLElement>('[data-drop]').forEach((box) => {
    box.addEventListener('dragover', (ev) => { ev.preventDefault(); box.classList.add('tr-over') })
    box.addEventListener('dragleave', () => box.classList.remove('tr-over'))
    box.addEventListener('drop', (ev) => {
      ev.preventDefault()
      const [side, id] = (ev.dataTransfer?.getData('text/plain') ?? '').split('|')
      if (side !== box.dataset.drop) { state.note = side === 'mine' ? 'Your players go in the left box.' : 'Their players go in the right box.'; redraw(); return }
      add(side, id)
    })
  })
  el.querySelectorAll<HTMLButtonElement>('[data-remove]').forEach((b) => b.addEventListener('click', () => { (b.dataset.remove === 'mine' ? state.mine : state.theirs).delete(b.dataset.id!); state.note = ''; redraw() }))
  el.querySelectorAll<HTMLSelectElement>('[data-retain]').forEach((s) => s.addEventListener('change', () => {
    const a = state.mine.get(s.dataset.retain!) as { retain?: number } | undefined
    if (a) a.retain = Number(s.value)
    redraw()
  }))
  el.querySelectorAll<HTMLButtonElement>('[data-tab-mine]').forEach((b) => b.addEventListener('click', () => { state.tabMine = b.dataset.tabMine as Tab; redraw() }))
  el.querySelectorAll<HTMLButtonElement>('[data-tab-theirs]').forEach((b) => b.addEventListener('click', () => { state.tabTheirs = b.dataset.tabTheirs as Tab; redraw() }))
  el.querySelector<HTMLSelectElement>('#tr-partner')?.addEventListener('change', (ev) => { state.partner = (ev.target as HTMLSelectElement).value; state.theirs.clear(); state.note = ''; redraw() })
  el.querySelector('#tr-clear')!.addEventListener('click', () => { state.mine.clear(); state.theirs.clear(); state.note = ''; redraw() })
  const name = (a: Asset, owner: string) => (a.kind === 'pick' ? `the ${pickName(a, owner)} pick` : a.name)
  el.querySelector('#tr-ask')?.addEventListener('click', () => {
    const s = suggestion(ctx, deal, 'A')
    state.note = e.B.net >= e.B.need ? `${esc(f.name(them))} don't need anything more.` : s.length ? `${esc(f.name(them))} would want ${andList(s.map((a) => `<b>${esc(name(a, me))}</b>`))} added.` : `${esc(f.name(them))} don't see anything of yours that would do it.`
    redraw()
  })
  el.querySelector('#tr-offer')?.addEventListener('click', () => {
    const s = e.B.net > e.B.need ? offerFrom(ctx, deal) : []
    state.note = s.length ? `${esc(f.name(them))} could add ${andList(s.map((a) => `<b>${esc(name(a, them))}</b>`))}.` : `${esc(f.name(them))} won't add anything to this.`
    redraw()
  })
  const offerById = (id: string) => offers.find((o) => o.id === id)
  const dropOffer = (id: string) => { f.save.offers = (f.save.offers ?? []).filter((o) => o.id !== id) }
  el.querySelectorAll<HTMLButtonElement>('[data-offer-accept]').forEach((b) => b.addEventListener('click', async () => {
    const o = offerById(b.dataset.offerAccept!)
    if (!o) return
    if (!await ask(`Accept the offer from ${f.name(o.team)}?`, 'Make the trade')) return
    makeTrade(ctx, offerDeal(f, o))
    dropOffer(o.id)
    state.note = 'Trade made. Check your lines on the Lines tab.'
    await saved()
    redraw()
  }))
  el.querySelectorAll<HTMLButtonElement>('[data-offer-decline]').forEach((b) => b.addEventListener('click', async () => {
    const o = offerById(b.dataset.offerDecline!)
    if (!o) return
    dropOffer(o.id)
    state.note = `You turned down the offer from ${esc(f.name(o.team))}.`
    await saved()
    redraw()
  }))
  el.querySelectorAll<HTMLButtonElement>('[data-offer-open]').forEach((b) => b.addEventListener('click', () => {
    const o = offerById(b.dataset.offerOpen!)
    if (!o) return
    state.partner = o.team
    state.mine = new Map(o.fromUser.map((a) => [assetId(a), { ...a }]))
    state.theirs = new Map(o.toUser.map((a) => [assetId(a), { ...a }]))
    state.note = `The offer from ${esc(f.name(o.team))} is in the deal boxes: change it and propose it.`
    redraw()
  }))
  el.querySelector('#tr-propose')?.addEventListener('click', async () => {
    if (e.B.net < e.B.need) { state.note = `${esc(f.name(them))} turn it down.`; redraw(); return }
    if (!await ask(`Make this trade with ${f.name(them)}?`, 'Make the trade')) return
    makeTrade(ctx, deal)
    state.mine.clear(); state.theirs.clear(); state.note = 'Trade made. Check your lines on the Lines tab.'
    await saved()
    redraw()
  })
}

const andList = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`)

function tradeLog(f: Franchise, teamTag: (k: string) => string): string {
  const t = (f.save.trades ?? []).slice().reverse()
  if (!t.length) return ''
  return `<div class="box"><h3>Trades this save</h3><table class="rank-table"><tbody>${t.map((x) => `<tr><td>${esc(x.date)}</td><td>${teamTag(x.teams[0])} get ${esc(x.gave[1].join(', ') || 'nothing')}</td><td>${teamTag(x.teams[1])} get ${esc(x.gave[0].join(', ') || 'nothing')}</td></tr>`).join('')}</tbody></table></div>`
}
