// The NHL off-season on Today (Sean 2026-12-04): end of season (the recap) → retirements → draft →
// re-sign → free agency → player development → next season's set-up → the new season.
// So far: the recap, the retirements, the lottery, the draft, re-signing, free agency and player development.
import type { GameConfig } from '../../../NOSE4Web Source/src/core/games'
import type { Franchise } from './franchise'
import type { Playoffs } from '../franchise/playoffs'
import { nhlRecapHtml, drawRecapPhotos } from './season-recap'
import { startNhlOffseason, type Retired } from './nhl-offseason'
import { startDraft, draftable, onClock, makePick, simPicks, type DraftState } from './nhl-draft'
import { overallRating } from '../../../NOSE4Web Source/src/core/rating'
import { potentialTag, money, parseMoney, draftText, type PoolPlayer } from './bio'
import { tradeContext } from './trades'
import { startResign, expiringFor, canOffer, makeOffer, offerBudget, offersLeft, contractsNext, payrollWith, keyOf, CONTRACT_LIMIT, PATIENCE, REPLY_TEXT, type ResignState, type Expiring, type Traits } from './nhl-resign'
import { nextLimit } from './trades'
import { startFa, endRound, answerMatch, finishFa, canSignRfa, signRfa, makeFaOffer, pullFaOffer, canMake, standing, askFrom, money as faMoney, compensation, leagueAverageSalary, FA_ROUNDS, USER_OFFERS, type FaState, type FaPlayer } from './nhl-fa'
import { cpuResign } from './nhl-resign'
import { roundPay } from '../franchise/trade-value'
import { unsignedProspects, canSignProspect, elcTerms, signProspect } from './nhl-prospect-sign'
import { flagHtml } from './flags'
import { esc } from './views'
import { rolloverNhl } from './nhl-rollover'
import { devPlayers, developNhl, planOf, nhlPrime, type NhlDevResult } from './nhl-dev'
import { plansFor, stageOf, suggestPlan, type PlanKey, type Role as DevRole } from '../franchise/progression'
import { ask, tell } from './ask'

export interface NhlOffseasonCtx {
  f: Franchise
  game: GameConfig
  teamTag: (key: string) => string
  bracketHtml: (po: Playoffs) => string
  regulationSeconds: () => number
  save: () => Promise<void>
  refresh: () => void
  realLeague?: () => Promise<void>   // the real league's changes for the season set up (real-league.ts)
}

export function renderNhlOffseason(el: HTMLElement, c: NhlOffseasonCtx) {
  const f = c.f, o = f.save.nhlOffseason
  if (!o) {
    const action = `<div class="buttons"><button class="primary nos-start">Start the off-season</button></div>`
    el.innerHTML = nhlRecapHtml({ f, teamTag: c.teamTag, bracketHtml: c.bracketHtml, regulationSeconds: c.regulationSeconds(), action })
    drawRecapPhotos(el, f, c.game)
    el.querySelectorAll<HTMLButtonElement>('.nos-start').forEach((b) => { b.onclick = async () => {
      el.querySelectorAll<HTMLButtonElement>('.nos-start').forEach((x) => { x.disabled = true })
      startNhlOffseason(f, c.game)
      await c.save()
      renderNhlOffseason(el, c)
    } })
    return
  }
  if (o.phase === 'retirements' || !o.draft) { retirementsPage(el, c, o.retired); return }
  if (o.phase === 'lottery') { lotteryPage(el, c, o.draft); return }
  if (o.phase === 'resign' && o.resign) { resignPage(el, c, o.resign); return }
  if (o.phase === 'fa' && o.resign && o.fa) { faPage(el, c, o.resign, o.fa); return }
  if (o.phase === 'development' && o.fa) { devPage(el, c); return }
  draftPage(el, c, o.draft)
}
const redraw = (el: HTMLElement, c: NhlOffseasonCtx) => async () => { await c.save(); renderNhlOffseason(el, c) }

// Everyone who retired, best first; your team's first of all.
function retirementsPage(el: HTMLElement, c: NhlOffseasonCtx, retired: Retired[]) {
  const f = c.f, me = f.user.key
  const where = (r: Retired) => r.where === 'NHL' ? c.teamTag(r.team) : r.where === 'prospect' ? `${c.teamTag(r.team)} <span class="note">(prospect)</span>` : '<span class="note">Free agent</span>'
  const row = (r: Retired) => `<tr${r.team === me ? ' class="hl"' : ''}><td><b>${esc(r.name)}</b></td><td>${where(r)}</td><td>${esc(r.pos)}</td><td>${r.age}</td><td>${r.ovr}</td></tr>`
  const sorted = retired.slice().sort((a, b) => (a.team === me ? 0 : 1) - (b.team === me ? 0 : 1) || b.ovr - a.ovr)
  const mine = retired.filter((r) => r.team === me)
  const action = `<div class="buttons"><button class="primary nos-lottery">On to the draft lottery</button></div>`
  el.innerHTML = `<div class="card recap-intro"><div>
      <div class="big">Retirements</div>
      <p>${retired.length} player${retired.length === 1 ? ' has' : 's have'} retired${mine.length ? `, ${mine.length} of them from your organization` : ''}.</p></div>${action}</div>
    <div class="box recap-box"><table class="recap-table"><thead><tr><th>Player</th><th>Team</th><th>Pos</th><th>Age</th><th>Ovr</th></tr></thead><tbody>${sorted.map(row).join('')}</tbody></table></div>`
  el.querySelector<HTMLButtonElement>('.nos-lottery')!.onclick = async () => {
    const o = f.save.nhlOffseason!
    o.draft = startDraft(f); o.phase = 'lottery'
    await redraw(el, c)()
  }
}

// The lottery: the odds, the draws and the first round's order (the era's own rules; draft-lottery.ts).
function lotteryPage(el: HTMLElement, c: NhlOffseasonCtx, d: DraftState) {
  const f = c.f, me = f.user.key, L = d.lottery
  const via = (p: DraftState['picks'][number]) => p.owner !== p.team ? ` <span class="note">(from ${esc(p.team)})</span>` : ''
  const first = d.picks.filter((p) => p.round === 1)
  const lot = L ? `<div class="box recap-box"><h3>The lottery</h3><p class="note">${esc(L.label)}</p>
      <div class="recap-grid"><div><table class="recap-table"><thead><tr><th>Seed</th><th>Team</th><th>Odds</th></tr></thead><tbody>${L.teams.map((k, i) =>
        `<tr${k === me ? ' class="hl"' : ''}><td>${i + 1}</td><td>${c.teamTag(k)}</td><td>${L.odds[i].toFixed(1)}%</td></tr>`).join('')}</tbody></table></div>
      <div><h4>The draws</h4>${L.draws.map((x) => `<p><b>Pick ${x.pick}:</b> ${c.teamTag(x.team)} <span class="note">(seed ${x.from}${x.from === x.pick ? ', stays' : `, up ${x.from - x.pick}`})</span></p>`).join('')}</div></div></div>`
    : `<div class="box recap-box"><h3>No lottery</h3><p class="note">Before 1995 the draft went in reverse order of the standings.</p></div>`
  el.innerHTML = `<div class="card recap-intro"><div><div class="big">The ${d.year} draft${L ? ' lottery' : ''}</div>
      <p>${DRAFT_NOTE}</p></div><div class="buttons"><button class="primary nos-draft">Start the draft</button></div></div>
    ${lot}
    <div class="box recap-box"><h3>First round</h3><table class="recap-table"><thead><tr><th>Pick</th><th>Team</th></tr></thead><tbody>${first.map((p) =>
      `<tr${p.owner === me ? ' class="hl"' : ''}><td>${p.overall}</td><td>${c.teamTag(p.owner)}${via(p)}</td></tr>`).join('')}</tbody></table></div>`
  el.querySelector<HTMLButtonElement>('.nos-draft')!.onclick = async () => { f.save.nhlOffseason!.phase = 'draft'; await redraw(el, c)() }
}
const DRAFT_NOTE = 'Three rounds. You pick from the board; the other teams take the best player available, leaning to the position they need when it\'s close.'

// The board: the picks down the side, the players still available, filters and sorting.
const board = { pos: 'all', sort: 'rank' as 'rank' | 'pot' | 'ovr' | 'age' }
function draftPage(el: HTMLElement, c: NhlOffseasonCtx, d: DraftState) {
  const f = c.f, me = f.user.key, game = c.game
  const pick = onClock(d), mine = pick?.owner === me
  const pool = draftable(f, d), rank = new Map(pool.map((p, i) => [p.name, i + 1]))
  const ovr = (p: PoolPlayer) => overallRating(p.attributes, p.role === 'G', game)
  const posOf = (p: PoolPlayer) => String(p.bio?.position ?? p.role)
  const shown = pool.filter((p) => board.pos === 'all' || (board.pos === 'F' ? p.role === 'F' : board.pos === 'D' ? p.role === 'D' : posOf(p) === board.pos || (board.pos === 'G' && p.role === 'G')))
  const key = { rank: (p: PoolPlayer) => rank.get(p.name)!, pot: (p: PoolPlayer) => -(Number(p.bio?.potential ?? 0) * 100 + Number(p.bio?.ability ?? 0)), ovr: (p: PoolPlayer) => -ovr(p), age: (p: PoolPlayer) => Number(p.bio?.age ?? 99) }[board.sort]
  shown.sort((a, b) => key(a) - key(b) || rank.get(a.name)! - rank.get(b.name)!)
  const opt = (v: string, l: string, cur: string) => `<option value="${v}"${v === cur ? ' selected' : ''}>${l}</option>`
  const status = d.done ? 'The draft is over.' : mine ? `<b>You're on the clock</b> with pick ${pick!.overall} (round ${pick!.round}).` : `Pick ${pick!.overall} (round ${pick!.round}): ${c.teamTag(pick!.owner)} on the clock.`
  const buttons = d.done ? `<button class="primary nos-resign">On to re-signing</button>`
    : `${mine ? '' : '<button class="primary nos-sim">Sim to my next pick</button>'}<button class="nos-auto">Auto-draft the rest</button>`
  const pickRows = d.picks.map((p) => `<tr class="${p === pick ? 'mine' : p.owner === me ? 'hl' : ''}"><td>${p.overall}</td><td>${c.teamTag(p.owner)}${p.owner !== p.team ? ` <span class="note">via ${esc(p.team)}</span>` : ''}</td><td>${p.player ? esc(p.player) : p === pick ? '<b>On the clock</b>' : ''}</td></tr>`).join('')
  const rows = shown.map((p) => `<tr><td>${rank.get(p.name)}</td><td><b>${esc(p.name)}</b></td><td>${esc(posOf(p))}</td><td>${p.bio?.age ?? ''}</td><td>${p.bio?.nationality ? flagHtml(String(p.bio.nationality)) : ''}</td><td>${esc(String(p.bio?.league ?? ''))}</td><td>${ovr(p)}</td><td>${potentialTag(p.bio)}</td><td>${mine ? `<button class="nos-take" data-name="${esc(p.name)}">Draft</button>` : ''}</td></tr>`).join('')
  el.innerHTML = `<div class="card recap-intro"><div><div class="big">The ${d.year} draft</div><p>${status}</p></div><div class="buttons">${buttons}</div></div>
    <div class="nos-draft-grid">
      <div class="box recap-box"><h3>Picks</h3><div class="nos-scroll"><table class="recap-table"><thead><tr><th>#</th><th>Team</th><th>Player</th></tr></thead><tbody>${pickRows}</tbody></table></div></div>
      <div class="box recap-box"><h3>Available (${pool.length})</h3>
        <div class="nos-filters"><label>Position <select class="nos-pos">${[['all', 'All'], ['F', 'Forwards'], ['C', 'C'], ['LW', 'LW'], ['RW', 'RW'], ['D', 'Defencemen'], ['LD', 'LD'], ['RD', 'RD'], ['G', 'Goalies']].map(([v, l]) => opt(v, l, board.pos)).join('')}</select></label>
        <label>Sort by <select class="nos-sort">${[['rank', 'Ranking'], ['pot', 'Potential'], ['ovr', 'Current rating'], ['age', 'Age']].map(([v, l]) => opt(v, l, board.sort)).join('')}</select></label></div>
        <div class="nos-scroll"><table class="recap-table"><thead><tr><th>Rank</th><th>Player</th><th>Pos</th><th>Age</th><th></th><th>League</th><th>Ovr</th><th>Pot</th><th></th></tr></thead><tbody>${rows}</tbody></table></div></div>
    </div>`
  el.querySelector<HTMLSelectElement>('.nos-pos')!.onchange = (e) => { board.pos = (e.target as HTMLSelectElement).value; draftPage(el, c, d) }
  el.querySelector<HTMLSelectElement>('.nos-sort')!.onchange = (e) => { board.sort = (e.target as HTMLSelectElement).value as typeof board.sort; draftPage(el, c, d) }
  el.querySelector<HTMLButtonElement>('.nos-resign')?.addEventListener('click', async () => { const o = f.save.nhlOffseason!; o.resign = startResign(f); o.phase = 'resign'; await redraw(el, c)() })
  el.querySelector<HTMLButtonElement>('.nos-sim')?.addEventListener('click', async () => { simPicks(f, d); await redraw(el, c)() })
  el.querySelector<HTMLButtonElement>('.nos-auto')?.addEventListener('click', async () => { simPicks(f, d, true); await redraw(el, c)() })
  el.querySelectorAll<HTMLButtonElement>('.nos-take').forEach((b) => b.onclick = async () => {
    const p = pool.find((x) => x.name === b.dataset.name)
    if (!p) return
    makePick(f, d, p)
    await redraw(el, c)()
  })
  // The pick on the clock in the middle of the picks list (the list scrolls, not the page).
  const tr = el.querySelector<HTMLElement>('.nos-scroll tr.mine'), box = tr?.closest<HTMLElement>('.nos-scroll')
  if (tr && box) box.scrollTop = Math.max(0, tr.offsetTop - box.clientHeight / 2)
}

// Re-signing (nhl-resign.ts): a negotiation with each of your players whose deal ends. You see his
// ask, the term he wants, his traits and his patience; what he'll really take is hidden.
const traitText = (t: Traits, birth?: string) => [t.win ? 'Wants to win' : '', t.market ? `Prefers a ${t.market.toLowerCase()} market` : '', t.home ? `Wants to play near home${birth ? ` (${esc(birth)})` : ''}` : '', t.fans === 'relaxed' ? 'Prefers a relaxed crowd' : t.fans === 'loud' ? 'Prefers a loud crowd' : ''].filter(Boolean).join(', ')
function resignPage(el: HTMLElement, c: NhlOffseasonCtx, r: ResignState) {
  const f = c.f, me = f.user.key, ctx = tradeContext(f, c.game)
  const list = expiringFor(ctx, me), budget = offerBudget(list), left = budget - (r.used[me] ?? 0)
  const lim = nextLimit(ctx, me), pay = payrollWith(ctx, me, r), n = contractsNext(f, me, r)
  const next = `${r.year}-${String(r.year + 1).slice(2)}`
  const birth = (e: Expiring) => String((f.team(me).players.find((p) => p.name === e.name) as { bio?: { birthState?: string } } | undefined)?.bio?.birthState ?? '')
  const row = (e: Expiring) => {
    const k = keyOf(me, e.name), signed = r.signed[k], gone = r.released[k], offers = r.offers[k] ?? [], more = offersLeft(r, e)
    const history = offers.map((o) => `<span class="note">${money(o.salary)} x ${o.years}: <b>${REPLY_TEXT[o.reply]}</b></span>`).join('')
    let act: string
    if (signed) act = `<span class="res W">Re-signed: ${money(signed.salary)} x ${signed.years}</span>`
    else if (gone) act = `<span class="note">Let go</span> <button class="nos-undo" data-k="${esc(k)}">Undo</button>`
    else if (more <= 0) act = `<span class="note">Done talking: he's heading to free agency.</span>`
    else {
      const can = canOffer(ctx, r, e, e.ask, budget)
      const yrs = Array.from({ length: 8 }, (_, i) => i + 1).map((y) => `<option value="${y}"${y === e.years ? ' selected' : ''}>${y} yr${y > 1 ? 's' : ''}</option>`).join('')
      act = `<div class="nos-offer"><label>Salary <input class="nos-amt" type="text" value="${money(offers.at(-1)?.salary ?? e.ask)}" data-k="${esc(k)}" title="As 8.15M or 850K (a plain 8.15 is millions)"></label>
        <select class="nos-yrs" data-k="${esc(k)}">${yrs}</select>
        <button class="primary nos-make" data-k="${esc(k)}"${left > 0 ? '' : ` disabled title="${esc(can.why ?? '')}"`}>Offer</button> <button class="nos-release" data-k="${esc(k)}">Let go</button></div>`
    }
    const traits = traitText(e.traits, birth(e))
    return `<tr class="nos-p${signed ? ' hl' : ''}"><td><b>${esc(e.name)}</b>${e.where === 'prospect' ? ' <span class="note">(prospect)</span>' : ''}${traits ? `<div class="note">${traits}</div>` : ''}</td>
      <td>${esc(e.pos)}</td><td>${e.age}</td><td>${e.ovr}</td><td>${money(e.salary)}</td><td>${e.ufa ? 'UFA' : 'RFA'}</td>
      <td><b>${money(e.ask)} x ${e.years}</b></td><td>${PATIENCE[e.patience]}${!signed && !gone ? ` <span class="note">(${more} left)</span>` : ''}</td></tr>
      <tr class="nos-sub${signed ? ' hl' : ''}"><td colspan="8"><div class="nos-line">${act}<div class="nos-hist">${history}</div></div></td></tr>`
  }
  // Unsigned prospects (nhl-prospect-sign.ts): an entry-level deal from next season, no negotiation.
  // Those signed here stay listed, signed.
  const pc = f.save.prospectContracts ?? {}
  const unsigned = new Set(unsignedProspects(f, me).map((p) => p.name))
  const pros = ((f.extra?.prospects[me] ?? []) as PoolPlayer[]).filter((p) => unsigned.has(p.name) || (pc[p.name]?.team === me && pc[p.name].contract.years[0]?.season === next))
    .sort((a, b) => Number(b.bio?.potential ?? 0) - Number(a.bio?.potential ?? 0) || ctx.ovr(b as never) - ctx.ovr(a as never))
  const proRow = (p: PoolPlayer) => {
    const s = pc[p.name], b = p.bio
    let act: string
    if (s?.team === me) act = `<span class="res W">Signed: ${money(s.contract.salary)} x ${s.contract.years.length}</span>`
    else {
      const t = elcTerms(ctx, p, true), can = canSignProspect(ctx, me, p, r)
      act = `<button class="primary nos-sign-pro" data-name="${esc(p.name)}"${can.ok ? '' : ` disabled title="${esc(can.why ?? '')}"`}>Sign: ${money(t.salary)} x ${t.years}</button>${can.over ? ' <span class="note">over budget</span>' : ''}${can.ok ? '' : ` <span class="note">${esc(can.why ?? '')}</span>`}`
    }
    return `<tr class="${s?.team === me ? 'hl' : ''}"><td><b>${esc(p.name)}</b></td><td>${esc(p.role === 'G' ? 'G' : String(b?.position ?? p.role))}</td><td>${b?.age ?? '-'}</td><td>${ctx.ovr(p as never)}</td><td>${potentialTag(b)}</td>
      <td>${b?.team ? `${esc(b.team)}${b.league ? ` <span class="note">${esc(b.league)}</span>` : ''}` : '-'}</td><td class="note">${draftText(b)}</td><td>${act}</td></tr>`
  }
  const prospectsBox = pros.length ? `<div class="box recap-box"><h3>Your unsigned prospects</h3>
      <p class="note">Players whose rights you hold, with no contract. Sign one to an entry-level deal (from ${next}; he's a restricted free agent at its end) and he joins your AHL club, counting toward your ${CONTRACT_LIMIT} contracts and, if he makes your top 12 F / 6 D / 2 G, your cap. Signing isn't an offer: it doesn't use your offers.</p>
      <table class="recap-table"><thead><tr><th>Player</th><th>Pos</th><th>Age</th><th>Ovr</th><th>Pot</th><th>Plays for</th><th>Drafted</th><th></th></tr></thead><tbody>${pros.map(proRow).join('')}</tbody></table></div>` : ''
  el.innerHTML = `<div class="card recap-intro"><div><div class="big">Re-signing</div>
      <p>These players' deals end this season. Each asks for his going rate or more, wants a term, and will only hear so many offers; what he'd really take is up to you to find. Offer at or above it and he signs; anyone you don't sign becomes a free agent. Your prospects with no contract (your draft picks among them) can be signed to an entry-level deal below; those you don't sign stay on your reserve list.</p>
      <p>${next} ${lim.kind === 'cap' ? 'salary cap' : 'budget'}: <b>${money(lim.limit)}</b> - counted payroll so far: <b>${money(pay)}</b> - room: <b>${money(lim.limit - pay)}</b> - contracts: <b>${n}/${CONTRACT_LIMIT}</b> - offers left: <b>${left}/${budget}</b></p></div>
      <div class="buttons"><button class="primary nos-tofa">On to free agency</button></div></div>
    <div class="box recap-box">${list.length ? `<table class="recap-table nos-resign"><thead><tr><th>Player</th><th>Pos</th><th>Age</th><th>Ovr</th><th>Now</th><th>Status</th><th>Asks</th><th>Patience</th></tr></thead><tbody>${list.map(row).join('')}</tbody></table>` : '<p class="note">No one\'s deal ends this season.</p>'}</div>
    ${prospectsBox}`
  const find = (k: string) => list.find((e) => keyOf(me, e.name) === k)
  el.querySelectorAll<HTMLButtonElement>('.nos-make').forEach((b) => b.onclick = async () => {
    const k = b.dataset.k!, e = find(k)
    if (!e) return
    const salary = parseMoney(el.querySelector<HTMLInputElement>(`.nos-amt[data-k="${CSS.escape(k)}"]`)!.value)
    const years = Number(el.querySelector<HTMLSelectElement>(`.nos-yrs[data-k="${CSS.escape(k)}"]`)!.value)
    if (!(salary > 0)) { await tell('Enter a salary like 8.15M or 850K.'); return }
    const can = canOffer(ctx, r, e, salary, budget)
    if (!can.ok) { await tell(can.why ?? 'You can\'t make that offer.'); return }
    if (!await ask(`Offer ${e.name} ${money(salary)} a year for ${years} year${years > 1 ? 's' : ''}? If he accepts, it's final.`, 'Make the offer')) return
    makeOffer(f, r, e, salary, years)
    await redraw(el, c)()
  })
  el.querySelector<HTMLButtonElement>('.nos-tofa')!.onclick = async () => {
    if (!await ask('On to free agency? Anyone you haven\'t re-signed becomes a free agent, and the other teams finish their own re-signing.', 'On to free agency')) return
    const o = f.save.nhlOffseason!
    cpuResign(f, c.game, r)
    o.fa = startFa(f, c.game, r); o.phase = 'fa'
    await redraw(el, c)()
  }
  el.querySelectorAll<HTMLButtonElement>('.nos-sign-pro').forEach((b) => b.onclick = async () => {
    const p = pros.find((x) => x.name === b.dataset.name)
    if (!p) return
    const can = canSignProspect(ctx, me, p, r)
    if (!can.ok) { await tell(can.why ?? 'You can\'t sign him.'); return }
    const t = elcTerms(ctx, p, true)
    if (!await ask(`Sign ${p.name} to an entry-level deal: ${money(t.salary)} a year for ${t.years} year${t.years > 1 ? 's' : ''}, from ${next}?${can.over ? ' That puts you over next season\'s budget.' : ''} It's final.`, 'Sign him')) return
    signProspect(ctx, me, p, true)
    await redraw(el, c)()
  })
  el.querySelectorAll<HTMLButtonElement>('.nos-release').forEach((b) => b.onclick = async () => { r.released[b.dataset.k!] = true; await redraw(el, c)() })
  // Letting a player go can be taken back until free agency; re-signing is final (Sean 2026-12-04).
  el.querySelectorAll<HTMLButtonElement>('.nos-undo').forEach((b) => b.onclick = async () => { delete r.released[b.dataset.k!]; await redraw(el, c)() })
}

// Free agency (nhl-fa.ts): 5 rounds of offers; you see each player's market value, traits and term,
// how many offers he has, his ask from you this round (Sean 2026-12-13), and whether yours leads, leads
// but falls short of his ask, or is outbid; not the other teams' amounts.
const faBoard = { pos: 'all', sort: 'market' as 'market' | 'ovr' | 'age', signed: false }
function faPage(el: HTMLElement, c: NhlOffseasonCtx, r: ResignState, fa: FaState) {
  const f = c.f, me = f.user.key, ctx = tradeContext(f, c.game)
  const m = faMoney(f, ctx, fa, r, me), lavg = leagueAverageSalary(f)
  const PICK = { 1: 'a 1st', 2: 'a 2nd', 3: 'a 3rd' } as Record<string, string>
  const traits = (p: FaPlayer) => [traitText(p.traits), p.star ? 'Wants a starring role' : '', p.regular ? 'Wants to be a regular lineup player' : ''].filter(Boolean).join(', ')
  const gone = new Set(fa.retired ?? [])
  const list = fa.players.filter((p) => !gone.has(p.id) && (faBoard.signed || !fa.signed[p.id]) && (faBoard.pos === 'all' || (faBoard.pos === 'F' ? p.role === 'F' : faBoard.pos === 'D' ? p.role === 'D' : faBoard.pos === 'G' ? p.role === 'G' : p.pos === faBoard.pos)))
  const key = { market: (p: FaPlayer) => -p.market, ovr: (p: FaPlayer) => -p.ovr, age: (p: FaPlayer) => p.age }[faBoard.sort]
  list.sort((a, b) => key(a) - key(b))
  const row = (p: FaPlayer) => {
    const s = fa.signed[p.id], os = fa.offers[p.id] ?? [], mine = os.find((o) => o.team === me)
    const ask = s || fa.done ? 0 : askFrom(f, ctx, fa, r, p, me)
    const status = p.rfa && p.from ? `RFA <span class="note">(${esc(p.from)})</span>` : 'UFA'
    const comp = p.rfa && p.from && p.from !== me ? compensation(mine?.salary ?? p.market, lavg) : []
    let act: string
    if (s) act = `<span class="${s.team === me ? 'res W' : 'note'}">Signed with ${c.teamTag(s.team)}: ${money(s.salary)} x ${s.years}</span>`
    else if (fa.done) act = '<span class="note">Unsigned</span>'
    else {
      const yrs = Array.from({ length: 8 }, (_, i) => i + 1).map((y) => `<option value="${y}"${y === (mine?.years ?? p.years) ? ' selected' : ''}>${y} yr${y > 1 ? 's' : ''}</option>`).join('')
      const st = mine && standing(f, ctx, fa, r, p.id, me)
      const stand = mine ? `<span class="${st === 'leading' ? 'res W' : 'res L'}">${st === 'leading' ? 'Leading' : st === 'short' ? 'Leading, but he wants more' : 'Outbid'}: ${money(mine.salary)} x ${mine.years}${st === 'short' ? ` (he asks ${money(askFrom(f, ctx, fa, r, p, me, mine.years))} at ${mine.years} yr${mine.years > 1 ? 's' : ''})` : ''}</span>` : ''
      act = `<div class="nos-offer"><label>Salary <input class="nos-amt" type="text" value="${money(mine?.salary ?? ask)}" data-id="${esc(p.id)}" title="As 8.15M or 850K (a plain 8.15 is millions)"></label>
        <select class="nos-yrs" data-id="${esc(p.id)}">${yrs}</select>
        <button class="primary nos-fa-offer" data-id="${esc(p.id)}"${fa.madeThisRound >= USER_OFFERS ? ' disabled title="That\'s your offers for this round."' : ''}>${mine ? 'Raise' : 'Offer'}</button>${mine ? ` <button class="nos-fa-pull" data-id="${esc(p.id)}">Pull</button>` : ''}</div>${stand}${comp.length ? `<span class="note">Would cost ${comp.map((x) => PICK[x]).join(', ')} of your own picks</span>` : ''}`
    }
    return `<tr class="nos-p${s?.team === me ? ' hl' : ''}"><td><b>${esc(p.name)}</b>${traits(p) ? `<div class="note">${traits(p)}</div>` : ''}</td><td>${esc(p.pos)}</td><td>${p.age}</td><td>${p.ovr}</td><td>${status}</td><td>${money(p.market)}</td><td>${ask ? money(ask) : ''}</td><td>${p.years} yr${p.years > 1 ? 's' : ''}</td><td>${os.length}</td></tr>
      <tr class="nos-sub${s?.team === me ? ' hl' : ''}"><td colspan="9"><div class="nos-line">${act}</div></td></tr>`
  }
  const pm = fa.pendingMatch, pmp = pm && fa.players.find((p) => p.id === pm.id)
  const match = pm && pmp ? `<div class="card recap-intro"><div><div class="big">Offer sheet</div><p>${c.teamTag(pm.team)} signed an offer sheet with <b>${esc(pmp.name)}</b>: ${money(pm.salary)} x ${pm.years}. Match it to keep him; let him go and you get ${compensation(pm.salary, lavg).map((x) => PICK[x]).join(', ') || 'nothing'} of their picks.</p></div>
      <div class="buttons"><button class="primary nos-match">Match</button><button class="nos-nomatch">Let him go</button></div></div>` : ''
  const thisRound = fa.players.filter((p) => fa.signed[p.id]?.round === (fa.done ? fa.round : fa.round - 1))
  // After the rounds: your RFAs nobody signed, yours at their market value.
  const myRfas = fa.done ? fa.players.filter((p) => p.rfa && p.from === me && !fa.signed[p.id] && !(fa.retired ?? []).includes(p.id)) : []
  const rfaBox = myRfas.length ? `<div class="box recap-box"><h3>Your restricted free agents</h3><p class="note">Nobody signed them in free agency; you still hold their rights and can sign them at their market value.</p>${myRfas.map((p) => {
    const can = canSignRfa(f, ctx, fa, r, p)
    return `<p><b>${esc(p.name)}</b> <span class="note">(${esc(p.pos)}, ${p.age}, ${p.ovr})</span> <button class="primary nos-rfa" data-id="${esc(p.id)}"${can.ok ? '' : ` disabled title="${esc(can.why ?? '')}"`}>Sign: ${money(roundPay(p.market))} x ${p.years}</button>${can.over ? ' <span class="note">over budget</span>' : ''}</p>`
  }).join('')}</div>` : ''
  const opt = (v: string, l: string, cur: string) => `<option value="${v}"${v === cur ? ' selected' : ''}>${l}</option>`
  el.innerHTML = `<div class="card recap-intro"><div><div class="big">Free agency${fa.done ? ' is over' : ` - round ${fa.round} of ${FA_ROUNDS} (July ${fa.round})`}</div>
      <p>${fa.done ? `The players still unsigned stay free agents through the season${fa.retired?.length ? `; ${fa.retired.length} of them, over 28 and in the bottom quarter of the league, have retired` : ''}.` : `Make up to ${USER_OFFERS} offers or raises a round. At the round's end each player takes the best offer he likes enough (salary, term, and how he feels about the team), or waits for the next round; what he'll settle for drops a little each round. <b>Asks you</b> is the least he'd sign with you for this round; another team paying more can still beat it.`}</p>
      <p>${r.year}-${String(r.year + 1).slice(2)} ${m.limit.kind === 'cap' ? 'salary cap' : 'budget'}: <b>${money(m.limit.limit)}</b> - payroll with your offers: <b>${money(m.pay)}</b> - room: <b>${money(m.limit.limit - m.pay)}</b> - contracts: <b>${m.contracts}/${CONTRACT_LIMIT}</b>${fa.done ? '' : ` - offers this round: <b>${fa.madeThisRound}/${USER_OFFERS}</b>`}</p></div>
      <div class="buttons">${fa.done ? '<button class="primary nos-todev">On to player development</button>' : `<button class="primary nos-endround"${pm ? ' disabled' : ''}>End round ${fa.round}</button>`}</div></div>
    ${match}
    ${rfaBox}
    ${thisRound.length ? `<div class="box recap-box"><h3>Signed last round</h3>${thisRound.map((p) => { const s = fa.signed[p.id]; return `<p>${esc(p.name)} <span class="note">(${esc(p.pos)}, ${p.ovr})</span> to ${c.teamTag(s.team)}: ${money(s.salary)} x ${s.years}${s.picks.length ? ` <span class="note">(${esc(p.from)} gets ${s.picks.map((k) => `${k.year} round ${k.round}`).join(', ')})</span>` : ''}</p>` }).join('')}</div>` : ''}
    <div class="box recap-box"><div class="nos-filters"><label>Position <select class="nos-fpos">${[['all', 'All'], ['F', 'Forwards'], ['C', 'C'], ['LW', 'LW'], ['RW', 'RW'], ['D', 'Defencemen'], ['LD', 'LD'], ['RD', 'RD'], ['G', 'Goalies']].map(([v, l]) => opt(v, l, faBoard.pos)).join('')}</select></label>
      <label>Sort by <select class="nos-fsort">${[['market', 'Market value'], ['ovr', 'Overall'], ['age', 'Age']].map(([v, l]) => opt(v, l, faBoard.sort)).join('')}</select></label>
      <label class="check"><input type="checkbox" class="nos-fsigned"${faBoard.signed ? ' checked' : ''}> Show signed</label></div>
      <table class="recap-table nos-resign"><thead><tr><th>Player</th><th>Pos</th><th>Age</th><th>Ovr</th><th>Status</th><th>Market</th><th title="The least he'd sign with you for this round, at the term he wants (a longer or shorter term asks a little more). He still takes the best offer.">Asks you</th><th>Wants</th><th>Offers</th></tr></thead><tbody>${list.map(row).join('')}</tbody></table></div>`
  el.querySelector<HTMLSelectElement>('.nos-fpos')!.onchange = (e) => { faBoard.pos = (e.target as HTMLSelectElement).value; faPage(el, c, r, fa) }
  el.querySelector<HTMLSelectElement>('.nos-fsort')!.onchange = (e) => { faBoard.sort = (e.target as HTMLSelectElement).value as typeof faBoard.sort; faPage(el, c, r, fa) }
  el.querySelector<HTMLInputElement>('.nos-fsigned')!.onchange = (e) => { faBoard.signed = (e.target as HTMLInputElement).checked; faPage(el, c, r, fa) }
  el.querySelectorAll<HTMLButtonElement>('.nos-fa-offer').forEach((b) => b.onclick = async () => {
    const id = b.dataset.id!
    const salary = parseMoney(el.querySelector<HTMLInputElement>(`.nos-amt[data-id="${CSS.escape(id)}"]`)!.value)
    const years = Number(el.querySelector<HTMLSelectElement>(`.nos-yrs[data-id="${CSS.escape(id)}"]`)!.value)
    if (!(salary > 0)) { await tell('Enter a salary like 8.15M or 850K.'); return }
    const can = canMake(f, ctx, fa, r, me, id, salary, years)
    if (!can.ok) { await tell(can.why ?? 'You can\'t make that offer.'); return }
    if (can.over && !await ask('That would put you over next season\'s budget. Make the offer anyway?', 'Make the offer')) return
    makeFaOffer(fa, me, id, salary, years, true)
    await redraw(el, c)()
  })
  el.querySelectorAll<HTMLButtonElement>('.nos-fa-pull').forEach((b) => b.onclick = async () => { pullFaOffer(fa, me, b.dataset.id!); await redraw(el, c)() })
  el.querySelector<HTMLButtonElement>('.nos-endround')?.addEventListener('click', async () => {
    const before = fa.round
    endRound(f, c.game, fa, r)
    if (fa.done && before === FA_ROUNDS) finishFa(f, c.game, fa, r)
    await redraw(el, c)()
  })
  el.querySelector<HTMLButtonElement>('.nos-todev')?.addEventListener('click', async () => {
    const left = myRfas.filter((p) => !fa.signed[p.id]).length
    if (!await ask(`On to player development? Free agency closes: anyone still unsigned stays a free agent${left ? `, your ${left} unsigned restricted free agent${left > 1 ? 's' : ''} included` : ''}.`, 'On to player development')) return
    f.save.nhlOffseason!.phase = 'development'
    await redraw(el, c)()
  })
  el.querySelectorAll<HTMLButtonElement>('.nos-rfa').forEach((b) => b.onclick = async () => {
    const p = fa.players.find((x) => x.id === b.dataset.id)
    if (!p || !canSignRfa(f, ctx, fa, r, p).ok) return
    if (!await ask(`Sign ${p.name} at his market value for ${p.years} year${p.years > 1 ? 's' : ''}?`, 'Sign him')) return
    signRfa(f, fa, p)
    await redraw(el, c)()
  })
  const resume = async (yes: boolean) => { answerMatch(f, fa, yes); const before = fa.round; endRound(f, c.game, fa, r); if (fa.done && before === FA_ROUNDS) finishFa(f, c.game, fa, r); await redraw(el, c)() }
  el.querySelector<HTMLButtonElement>('.nos-match')?.addEventListener('click', () => resume(true))
  el.querySelector<HTMLButtonElement>('.nos-nomatch')?.addEventListener('click', () => resume(false))
}

// Player development (nhl-dev.ts), after free agency: a plan for each of your players for next season
// (your roster and prospects, and the free agents you signed), then everyone develops and you see how
// yours did. The new ratings go on the rosters at next season's set-up.
const STAGE_TEXT = { developing: 'Developing', prime: 'In his prime', declining: 'Declining' } as const
function devPage(el: HTMLElement, c: NhlOffseasonCtx) {
  const f = c.f, me = f.user.key, o = f.save.nhlOffseason!, prime = nhlPrime(f)
  const next = `${o.resign?.year ?? Number(f.structure.season.slice(0, 4)) + 1}-${String((o.resign?.year ?? Number(f.structure.season.slice(0, 4)) + 1) + 1).slice(2)}`
  const label = (k: PlanKey, role: DevRole) => plansFor(role).find((p) => p.key === k)?.label ?? k
  const order: Record<DevRole, number> = { G: 0, F: 1, D: 2 }
  const where = (x: { joined?: boolean; prospect?: boolean }) => x.joined ? ' <span class="note">(signed in free agency)</span>' : x.prospect ? ' <span class="note">(prospect)</span>' : ''
  if (o.dev) {
    const mine = o.dev.results.filter((x) => x.team === me).sort((a, b) => Number(!!a.prospect) - Number(!!b.prospect) || (b.after - b.before) - (a.after - a.before) || b.after - a.after)
    const up = (x: NhlDevResult) => x.changes.some((ch) => ch.by > 0), down = (x: NhlDevResult) => x.changes.some((ch) => ch.by < 0)
    const what = (x: NhlDevResult) => x.changes.length ? x.changes.map((ch) => `${ch.by > 0 ? '+' : ''}${ch.by} ${esc(ch.rating)}`).join(', ') : 'No change'
    const tag = (x: NhlDevResult) => up(x) ? `<span class="dev-tag up">${x.outcome === 'boom' ? 'Boom' : 'Improved'}</span>` : down(x) ? '<span class="dev-tag down">Declined</span>' : '<span class="dev-tag same">No change</span>'
    const row = (x: NhlDevResult, team = false) => `<tr${x.team === me ? ' class="hl"' : ''}><td><b>${esc(x.name)}</b>${where(x)}</td>${team ? `<td>${x.team ? c.teamTag(x.team) : '<span class="note">Free agent</span>'}</td>` : ''}<td>${esc(x.pos)}</td><td>${x.age}</td><td>${esc(label(x.plan, x.role))}</td>
      <td>${x.before}${x.after !== x.before ? ` &rarr; <b>${x.after}</b>` : ''}</td><td>${what(x)}</td><td>${tag(x)}</td></tr>`
    const all = o.dev.results, nUp = all.filter(up).length, nDown = all.filter(down).length
    const risers = all.filter((x) => x.after > x.before).sort((a, b) => (b.after - b.before) - (a.after - a.before) || b.after - a.after).slice(0, 15)
    const head = (team: boolean) => `<thead><tr><th>Player</th>${team ? '<th>Team</th>' : ''}<th>Pos</th><th>Age</th><th>Plan</th><th>Overall</th><th>Ratings</th><th></th></tr></thead>`
    el.innerHTML = `<div class="card recap-intro"><div><div class="big">Player development</div>
        <p>Your players: ${mine.filter(up).length} improved, ${mine.filter(down).length} declined, ${mine.length - mine.filter(up).length - mine.filter(down).length} unchanged. Around the league: ${nUp} improved, ${nDown} declined.</p>
        <p class="note">The new ratings take effect when the ${esc(next)} season is set up: everyone moves to his team for next season, a year older.</p></div>
        <div class="buttons"><button class="primary nos-setup">Set up the ${esc(next)} season</button></div></div>
      <div class="box recap-box"><h3>Your players</h3><table class="recap-table">${head(false)}<tbody>${mine.map((x) => row(x)).join('')}</tbody></table></div>
      ${risers.length ? `<div class="box recap-box"><h3>Biggest gains around the league</h3><table class="recap-table">${head(true)}<tbody>${risers.map((x) => row(x, true)).join('')}</tbody></table></div>` : ''}`
    el.querySelector<HTMLButtonElement>('.nos-setup')!.onclick = async (e) => {
      if (!await ask(`On to the ${next} set-up? The off-season ends: re-signings, free agency and development go onto the rosters, and you can set up next season's rules and teams before it begins.`, 'Set up next season')) return
      ;(e.target as HTMLButtonElement).disabled = true
      rolloverNhl(f, c.game)
      await c.save()
      await c.realLeague?.()
      c.refresh()
    }
    return
  }
  const plans = f.save.devPlans?.[me] ?? {}
  const players = devPlayers(f, c.game, o).filter((p) => p.team === me)
    .sort((a, b) => Number(a.where === 'prospect') - Number(b.where === 'prospect') || order[a.role] - order[b.role] || b.ovr - a.ovr)
  const rows = players.map((p) => {
    const now = planOf(f, p), suggested = suggestPlan(p.attributes, p.role, f.save.rises?.[p.name]), st = stageOf(p.age, prime.primeStart, prime.primeEnd)
    const opts = plansFor(p.role).map((x) => `<option value="${x.key}"${x.key === now ? ' selected' : ''}>${esc(x.label)}${x.key === suggested ? ' (suggested)' : ''}</option>`).join('')
    return `<tr><td><b>${esc(p.name)}</b>${where({ joined: p.team !== p.from, prospect: p.where === 'prospect' })}</td><td>${esc(p.pos)}</td><td>${p.age}</td><td>${p.ovr}</td><td>${potentialTag(p.bio)}</td>
      <td>${STAGE_TEXT[st]}${st === 'developing' ? ` <span class="note">(${prime.primeStart - p.age} yr${prime.primeStart - p.age === 1 ? '' : 's'} to prime)</span>` : ''}</td>
      <td><select class="nos-plan" data-name="${esc(p.name)}">${opts}</select></td></tr>`
  }).join('')
  el.innerHTML = `<div class="card recap-intro"><div><div class="big">Player development</div>
      <p>Choose a development plan for each of your players for ${esc(next)}: your roster, your prospects and the free agents you signed. Players who haven't reached their prime (${prime.primeStart}) can improve, mostly in their plan's ratings; some off-seasons they boom, some they bust. From ${prime.primeEnd} they decline, though the rating their plan works on that year is kept from falling. The other teams use their staff's suggested plans.</p></div>
      <div class="buttons"><button class="primary nos-dev-go">Confirm development</button></div></div>
    <div class="box recap-box">${players.length ? `<table class="recap-table"><thead><tr><th>Player</th><th>Pos</th><th>Age</th><th>Ovr</th><th>Pot</th><th>Stage</th><th>Plan</th></tr></thead><tbody>${rows}</tbody></table>` : '<p class="note">You have no players signed for next season.</p>'}</div>`
  el.querySelectorAll<HTMLSelectElement>('.nos-plan').forEach((sel) => sel.onchange = async () => {
    const all = { ...(f.save.devPlans ?? {}) }, team = { ...(all[me] ?? {}) }
    team[sel.dataset.name!] = sel.value as PlanKey; all[me] = team; f.save.devPlans = all
    await c.save()
  })
  el.querySelector<HTMLButtonElement>('.nos-dev-go')!.onclick = async (e) => {
    if (!await ask('Confirm these development plans? Every player in the league develops now, and it\'s final.', 'Confirm development')) return
    ;(e.target as HTMLButtonElement).disabled = true
    developNhl(f, c.game, o)
    await redraw(el, c)()
  }
}
