// The NHL's international tournaments in the hub (Sean 2026-12-15, intl.ts): "View Olympics" (or
// Canada Cup, World Cup, ...) beside the date from the set-up day to the tournament's last.
// The set-up, the day before the first game: the countries and format (an added or future
// tournament's can be changed; a real one's are as they were), the country the user manages (or
// none) and its roster; then start, or skip it. During it: today's games, the standings, the
// knockout, the schedule and the rosters; at the end, the medals.
import type { GameConfig } from '../../../NOSE4Web Source/src/core/games'
import type { Franchise } from './franchise'
import type { ScheduledGame } from '../franchise/schedule'
import type { SimSettings } from '../franchise/season'
import { rolesOf, madeUp, CALL_UP_LEVEL } from '../franchise/expansion'
import { ROSTER_MOST, GOALIES_MOST, SKATER_GROUP_MOST } from '../franchise/team-edits'
import { countryOf, defaultRoster, overallOfPlayer, type WjcPlayer } from '../franchise/wjc'
import {
  FORMATS, formatOf, makeIntl, table as groupTable, groupMembers, advanceIntl, nationsIn, nationName, isEligibleFor, setupDay, lastDay, seedGroups,
  defaultCountries, describeTied, eventDays, isMcIntyre, isOutOf, koRounds, type Intl, type IntlEvent, type FormatKey, type Slot,
} from '../franchise/intl'
import { ask } from './ask'
import { intlLeadersHtml, intlRecapHtml, drawIntlPhotos, type IntlStatsCtx } from './intl-stats'
import { renderLines, countrySeason, type LinesSource } from './lines-editor'
import type { Team } from '../../../NOSE4Web Source/src/core/team'
import { intlPoolFor } from './intl-pool'
import { realRoster, matchNames } from '../franchise/intl-rosters'
import { esc, dateLong, dateShort, table, sourceLabel, boxScoreHtml } from './views'

export interface IntlActions {
  play(t: Intl, g: ScheduledGame): void
  watch(t: Intl, g: ScheduledGame): void
  simSettings(): SimSettings
  save(): Promise<void>
  refresh(): void
  clubView(): void
}

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const flag = (code: string) => `<img class="flag" src="flags/${countryOf(code).flag}.png" alt="">`
const POS_ORDER = ['G', 'LD', 'RD', 'C', 'LW', 'RW']
const ordinal = (n: number) => n + (['th', 'st', 'nd', 'rd'][(n % 100 - 20) % 10] || ['th', 'st', 'nd', 'rd'][n % 100] || 'th')

const MCINTYRE_WORDS = 'McIntyre final eight: 1 v 8, 2 v 7, 3 v 6 and 4 v 5; the two best-ranked winners go straight to the semi-finals and the two lowest-ranked losers are out; the other four play an elimination round for the last two places in the semi-finals.'
// The format in words.
export function formatWords(e: IntlEvent): string {
  const n = e.groups.flat().length
  const ko: Record<FormatKey, string> = {
    series: `${nationName(e.groups[0][0], e.year)} and ${nationName(e.groups[0][1], e.year)} play eight games, four in each country; the most points wins (2 for a win, 1 for a tie).`,
    final3: `The ${n} countries play each other once; first and second play a best-of-three final.`,
    final1: `The ${n} countries play each other once; first and second play the final.`,
    'sf-final1': `The ${n} countries play each other once; the top four play semi-finals (1st v 4th, 2nd v 3rd) and the winners the final.`,
    'sf-final3': `The ${n} countries play each other once; the top four play semi-finals (1st v 4th, 2nd v 3rd), then a best-of-three final.`,
    wch1996: 'Two groups of four play round robins. The group winners go straight to the semi-finals; second and third play quarter-finals against the other group (2nd v 3rd). The final is best of three.',
    wch2004: 'Two groups of four play round robins; everyone goes on to quarter-finals within their group (1st v 4th, 2nd v 3rd), then semi-finals across the groups and the final.',
    'groups5-qf': 'Two groups of five play round robins; the top four of each go to the quarter-finals (A1 v B4, A2 v B3, ...), then the semi-finals and the final.',
    'groups2-mcintyre': `Two groups of four play round robins, then everyone is ranked 1 to 8 for a ${MCINTYRE_WORDS}`,
    'groups5-mcintyre': `Two groups of five play round robins, then the top four of each are ranked 1 to 8 for a ${MCINTYRE_WORDS}`,
    'groups2-sf': 'Two groups play round robins; the top two of each go to the semi-finals (1st v the other group\'s 2nd), then the final.',
    oly1998: 'Eight countries play a preliminary round in groups A and B; the two winners join the six best in the final round (groups C and D), where everyone goes on to the quarter-finals (C1 v D4, C2 v D3, ...), then the semi-finals and the bronze and gold medal games.',
    oly2006: 'Two groups of six play round robins; the top four of each go to the quarter-finals (A1 v B4, A2 v B3, ...), then the semi-finals and the bronze and gold medal games.',
    oly2010: 'Three groups of four play round robins, then everyone is ranked 1 to 12. The top four go straight to the quarter-finals; 5 to 12 play qualification games (5 v 12, 6 v 11, ...). Then the quarter-finals, semi-finals and the bronze and gold medal games.',
  }
  return `${ko[e.format]} A group game tied after regulation: ${describeTied(e.tied)}. Every knockout game goes to overtime until somebody scores.`
}

type RosterMode = 'original' | 'best' | 'custom'

export class IntlPage {
  tab: 'today' | 'groups' | 'bracket' | 'schedule' | 'stats' | 'rosters' | 'lines' = 'today'
  // The roster (Sean 2026-12-21): the real one (a historic tournament's), the best available, or the
  // user's own pick; the other countries' real ones or the best available.
  private draft: { id: string; event: IntlEvent; user: string; roster: Set<number> | null; sort: string; role: 'F' | 'D' | 'G'; mode: RosterMode; others: 'original' | 'best' } | null = null
  private eligibleCache: { key: string; list: WjcPlayer[] } | null = null
  private everyoneCache: { key: string; list: WjcPlayer[] } | null = null
  private originalCache = new Map<string, { players: WjcPlayer[]; missing: string[] }>()
  private rosterView = ''
  private linesView = ''
  constructor(private el: HTMLElement, private f: () => Franchise, private game: GameConfig, private act: IntlActions) {}

  async render() {
    const f = this.f(), cur = f.intlCurrent()
    if (!cur) { this.el.innerHTML = '<div class="box"><p class="note">No international tournament now.</p></div>'; return }
    if (!cur.t) return this.setup(cur.event)
    this.tournament(cur.t)
  }

  // ------------------------------------------------------------------ players
  // Every eligible player for a country: the league's (with his club) and the season's international pool's.
  private async eligible(e: IntlEvent, code: string): Promise<WjcPlayer[]> {
    const key = `${e.id}:${code}`
    if (this.eligibleCache?.key === key) return this.eligibleCache.list
    // (The same player objects as everyone()'s, so a real roster's players are found in the list.)
    const list = (await this.everyone(e)).filter((p) => (!e.nhlOnly?.includes(code) || p.club) && isEligibleFor(p, code))
    // The real roster's players too, whatever FHM's nationality says (Italy's Canadians, say).
    const orig = (await this.original(e, code))?.players ?? []
    for (const p of orig) if (!list.includes(p)) list.push(p)
    this.eligibleCache = { key, list }
    return list
  }

  // Everyone in the season: the league's players (with their clubs) and the whole international pool.
  private async everyone(e: IntlEvent): Promise<WjcPlayer[]> {
    const f = this.f(), key = `${e.id}:${f.structure.season}`
    if (this.everyoneCache?.key === key) return this.everyoneCache.list
    const league: WjcPlayer[] = []
    for (const r of f.refs) {
      const t = f.team(r.key), roles = rolesOf(t)
      t.players.forEach((p, i) => league.push({ ...(p as WjcPlayer), role: roles[i], club: r.key }))
    }
    const ids = new Set(league.map((p) => p.bio?.fhmId).filter((x) => x !== undefined)), names = new Set(league.map((p) => p.name))
    const pool = (await intlPoolFor(f.structure.season)).filter((p) => !ids.has(p.bio?.fhmId as number) && !names.has(p.name))
    const list = [...league, ...pool]
    this.everyoneCache = { key, list }
    return list
  }

  // A country's real roster for a historic tournament (intl-rosters.ts), as this season's players:
  // those found, and the names that aren't in the season (null: it has no real roster).
  private async original(e: IntlEvent, code: string): Promise<{ players: WjcPlayer[]; missing: string[] } | null> {
    const r = realRoster(e.id, code)
    if (!r) return null
    const key = `${e.id}:${code}`, known = this.originalCache.get(key)
    if (known) return known
    const names = [...r.G, ...r.D, ...r.F]
    const people = e.nhlOnly?.includes(code) ? (await this.everyone(e)).filter((p) => p.club) : await this.everyone(e)
    const found = matchNames(names, people, (p) => isEligibleFor(p, code))
    const got = { players: found.filter((p): p is WjcPlayer => !!p), missing: names.filter((_, i) => !found[i]) }
    this.originalCache.set(key, got)
    return got
  }

  // The real roster made playable: its players (at most 4 goalies, 15 forwards and 15 defencemen, 26
  // in all: the best by overall kept), then the best available for any place it's short of (12
  // forwards, 7 defencemen, 3 goalies).
  private async originalRoster(e: IntlEvent, code: string): Promise<WjcPlayer[] | null> {
    const got = await this.original(e, code)
    if (!got) return null
    const ovr = (p: WjcPlayer) => overallOfPlayer(p, this.game)
    const most = { G: GOALIES_MOST, F: SKATER_GROUP_MOST, D: SKATER_GROUP_MOST }, least = { F: 12, D: 7, G: 3 }
    let out: WjcPlayer[] = []
    for (const role of ['G', 'D', 'F'] as const) out.push(...got.players.filter((p) => p.role === role).sort((a, b) => ovr(b) - ovr(a)).slice(0, most[role]))
    while (out.length > ROSTER_MOST) {
      // Over the limit: the lowest rated from the biggest group beyond its least.
      const role = (['F', 'D', 'G'] as const).filter((r) => out.filter((p) => p.role === r).length > least[r]).sort((a, b) => out.filter((p) => p.role === b).length - out.filter((p) => p.role === a).length)[0]
      if (!role) break
      const worst = out.filter((p) => p.role === role).sort((a, b) => ovr(a) - ovr(b))[0]
      out = out.filter((p) => p !== worst)
    }
    const pool = (await this.eligible(e, code)).filter((p) => !out.includes(p)).sort((a, b) => ovr(b) - ovr(a))
    for (const role of ['G', 'D', 'F'] as const) {
      let n = out.filter((p) => p.role === role).length
      for (const p of pool) { if (n >= least[role] || out.length >= ROSTER_MOST) break; if (p.role === role) { out.push(p); n++ } }
    }
    return out
  }

  // ------------------------------------------------------------------ the set-up
  private async setup(planned: IntlEvent) {
    const f = this.f()
    if (this.draft?.id !== planned.id) this.draft = { id: planned.id, event: structuredClone(planned), user: '', roster: null, sort: 'ovr', role: 'F', mode: 'original', others: 'original' }
    // A past tournament starts as it was, and can be changed too (Sean 2026-12-15).
    const d = this.draft, e = d.event, custom = true
    const asItWas = e.real && JSON.stringify([e.format, e.groups]) === JSON.stringify([planned.format, planned.groups])
    const picked = e.groups.flat()
    const dupes = picked.filter((k, i) => picked.indexOf(k) !== i)
    const sizes = formatOf(e.format).groups
    const sizesOk = e.groups.length === sizes.length && e.groups.every((g, i) => g.length === sizes[i])
    const chip = (k: string) => `<div class="wjc-chip"${custom ? ' draggable="true"' : ''} data-code="${k}"><span class="country">${flag(k)}${esc(nationName(k, e.year))}</span></div>`
    const out = nationsIn(e.year).filter((n) => !picked.includes(n.code))
    const groupCol = (gi: number) => `<div class="wjc-group"><h3>${esc(e.groupNames[gi])} <span class="note">${e.groups[gi].length}${custom ? ` of ${sizes[gi]}` : ''}</span></h3><div class="wjc-list" data-list="${gi}">${e.groups[gi].map(chip).join('')}</div></div>`
    const when = eventDays(e)
    const anyReal = picked.some((k) => !!realRoster(e.id, k))
    let html = `<div class="box"><h2>${esc(e.name)}</h2>
      <p class="note">${dateLong(when[0])} to ${dateLong(when.at(-1)!)}.${e.slot === 'mid' ? ` The NHL stops from ${dateLong(e.breakFrom)}.` : ' Before the NHL season starts.'} ${e.real ? (asItWas ? 'As it was played: its countries and format. You can change them.' : 'Changed from how it was played.') : 'You can change its countries and format.'}</p>
      <label>Format <select id="intl-format">${FORMATS.filter((x) => x.customizable || x.key === e.format || x.key === planned.format).map((x) => `<option value="${x.key}"${x.key === e.format ? ' selected' : ''}>${esc(x.key === planned.format && e.real ? `${x.label} (as it was)` : x.label)}</option>`).join('')}</select></label>
      ${e.real && !asItWas ? '<button id="intl-as-it-was">Back to as it was</button>' : ''}
      <p class="note">${esc(formatWords(e))}</p>
      ${custom ? '<p class="note">Drag a country onto another to swap them, or into a list to move it there.</p>' : ''}
      <div class="wjc-groups">${e.groups.map((_, gi) => groupCol(gi)).join('')}${custom ? `<div class="wjc-group"><h3>Not playing</h3><div class="wjc-list" data-list="out">${out.map((n) => chip(n.code)).join('')}</div></div>` : ''}</div>
      ${dupes.length ? `<p class="warn">${esc(nationName(dupes[0], e.year))} is in twice.</p>` : ''}
      ${!sizesOk ? `<p class="warn">This format needs groups of ${sizes.join(', ')}.</p>` : ''}
      <label class="wjc-manage">Manage <select id="intl-user"><option value="">No country (the computer picks every roster)</option>${[...new Set(picked)].map((k) => `<option value="${k}"${k === d.user ? ' selected' : ''}>${esc(nationName(k, e.year))}</option>`).join('')}</select></label>
      ${anyReal ? `<label class="wjc-manage">${d.user ? 'Other countries\' rosters' : 'Rosters'} <select id="intl-others"><option value="original"${d.others === 'original' ? ' selected' : ''}>As they were (the real ones)</option><option value="best"${d.others === 'best' ? ' selected' : ''}>The best available</option></select></label>` : ''}
    </div>`
    if (d.user && picked.includes(d.user)) html += await this.rosterBuilder(e, d.user)
    const ok = !dupes.length && sizesOk && this.rosterProblem() === ''
    html += `<div class="box wjc-go"><button class="primary" id="intl-start"${ok ? '' : ' disabled'}>Start the ${esc(e.short)}</button>${f.tournament ? '' : '<button id="intl-skip">Skip it</button>'}</div>`
    this.el.innerHTML = html
    if (custom) this.dragAndDrop(e)
    $<HTMLSelectElement>('intl-format')?.addEventListener('change', (ev) => {
      const k = (ev.target as HTMLSelectElement).value as FormatKey, fs = formatOf(k).groups, n = fs.reduce((a, b) => a + b, 0)
      // Back to the real one's own format: its own countries and groups.
      if (e.real && k === planned.format) { d.event = structuredClone(planned); if (d.user && !d.event.groups.flat().includes(d.user)) { d.user = ''; d.roster = null } void this.setup(planned); return }
      // The countries picked so far first, then the best of the rest.
      const keep = [...new Set(e.groups.flat())], more = defaultCountries(e.year, 30).filter((c) => !keep.includes(c))
      e.format = k; e.groups = seedGroups([...keep, ...more].slice(0, n), fs); e.groupNames = fs.map((_, i) => (fs.length === 1 ? 'Round robin' : `Group ${'ABCD'[i]}`))
      if (d.user && !e.groups.flat().includes(d.user)) { d.user = ''; d.roster = null }
      void this.setup(planned)
    })
    this.el.querySelector('#intl-as-it-was')?.addEventListener('click', () => { d.event = structuredClone(planned); if (d.user && !d.event.groups.flat().includes(d.user)) { d.user = ''; d.roster = null } void this.setup(planned) })
    $<HTMLSelectElement>('intl-user').addEventListener('change', (ev) => { d.user = (ev.target as HTMLSelectElement).value; d.roster = null; void this.setup(planned) })
    this.el.querySelectorAll<HTMLInputElement>('input[data-pick]').forEach((c) => c.addEventListener('change', () => {
      const k = Number(c.dataset.pick); if (c.checked) d.roster!.add(k); else d.roster!.delete(k); d.mode = 'custom'; void this.setup(planned)
    }))
    this.el.querySelectorAll<HTMLElement>('[data-sort]').forEach((h) => h.addEventListener('click', () => { d.sort = h.dataset.sort!; void this.setup(planned) }))
    this.el.querySelector('#intl-default')?.addEventListener('click', () => { d.roster = null; d.mode = 'best'; void this.setup(planned) })
    this.el.querySelectorAll<HTMLButtonElement>('[data-role]').forEach((x) => x.addEventListener('click', () => { d.role = x.dataset.role as 'F'; void this.setup(planned) }))
    $('intl-start').addEventListener('click', () => void this.start())
    this.el.querySelector<HTMLSelectElement>('#intl-others')?.addEventListener('change', (ev) => { d.others = (ev.target as HTMLSelectElement).value as 'original'; void this.setup(planned) })
    this.el.querySelector<HTMLSelectElement>('#intl-mode')?.addEventListener('change', (ev) => { d.mode = (ev.target as HTMLSelectElement).value as RosterMode; d.roster = null; void this.setup(planned) })
    this.el.querySelector('#intl-skip')?.addEventListener('click', async () => {
      if (!await ask(`Skip the ${e.name}? Nobody leaves for it and there are no games.`, 'Skip it')) return
      const t = makeIntl(e, null, {}, 0)
      t.status = 'skipped'; t.schedule.games = []
      this.store(t); this.draft = null
      await this.act.save(); this.act.clubView()
    })
  }

  private store(t: Intl) { this.f().storeIntl(t) }

  private dragAndDrop(e: IntlEvent) {
    const d = this.draft!
    const listOf = (l: string) => (l === 'out' ? null : e.groups[Number(l)])
    const where = (k: string) => { const i = e.groups.findIndex((g) => g.includes(k)); return i >= 0 ? String(i) : 'out' }
    let dragged = ''
    this.el.querySelectorAll<HTMLElement>('.wjc-chip').forEach((c) => {
      c.addEventListener('dragstart', (ev) => { dragged = c.dataset.code!; ev.dataTransfer?.setData('text/plain', dragged); c.classList.add('dragging') })
      c.addEventListener('dragend', () => c.classList.remove('dragging'))
    })
    this.el.querySelectorAll<HTMLElement>('.wjc-list').forEach((list) => {
      list.addEventListener('dragover', (ev) => { ev.preventDefault(); list.classList.add('over') })
      list.addEventListener('dragleave', () => list.classList.remove('over'))
      list.addEventListener('drop', (ev) => {
        ev.preventDefault(); list.classList.remove('over')
        const k = dragged || ev.dataTransfer?.getData('text/plain') || ''
        if (!k) return
        const onto = (ev.target as HTMLElement).closest<HTMLElement>('.wjc-chip')?.dataset.code
        const fl = listOf(where(k))
        if (onto && onto !== k) {
          const ol = listOf(where(onto))
          if (fl && ol) { const i = fl.indexOf(k), j = ol.indexOf(onto); fl[i] = onto; ol[j] = k }
          else if (fl) fl[fl.indexOf(k)] = onto
          else if (ol) ol[ol.indexOf(onto)] = k
        } else if (!onto) {
          if (fl) fl.splice(fl.indexOf(k), 1)
          const tl = listOf(list.dataset.list!)
          if (tl) tl.push(k)
        }
        if (d.user && !e.groups.flat().includes(d.user)) { d.user = ''; d.roster = null }
        void this.render()
      })
    })
  }

  private rosterProblem(): string {
    const d = this.draft
    if (!d?.user || !d.roster || !this.eligibleCache || this.eligibleCache.key !== `${d.event.id}:${d.user}`) return ''
    const list = [...d.roster].map((i) => this.eligibleCache!.list[i]), n = { G: 0, F: 0, D: 0 }
    for (const p of list) n[p.role]++
    if (n.G < 2) return 'At least 2 goalies.'
    if (n.F < 9) return 'At least 9 forwards.'
    if (n.D < 6) return 'At least 6 defencemen.'
    if (n.G > GOALIES_MOST) return `At most ${GOALIES_MOST} goalies.`
    if (n.F > SKATER_GROUP_MOST || n.D > SKATER_GROUP_MOST) return `At most ${SKATER_GROUP_MOST} forwards and ${SKATER_GROUP_MOST} defencemen.`
    if (list.length > ROSTER_MOST) return `At most ${ROSTER_MOST} players.`
    return ''
  }

  private clubOf(p: WjcPlayer) { const f = this.f(); return p.club ? f.name(p.club) : `${p.bio?.team ?? ''}${p.bio?.league ? ` (${p.bio.league})` : ''}` || 'Not in the NHL' }

  private async rosterBuilder(e: IntlEvent, code: string): Promise<string> {
    const d = this.draft!, list = await this.eligible(e, code)
    const real = await this.original(e, code)
    if (d.mode === 'original' && !real) d.mode = 'best'
    if (!d.roster) {
      const def = new Set(d.mode === 'original' ? (await this.originalRoster(e, code))! : defaultRoster(list, this.game))
      d.roster = new Set(list.map((p, i) => (def.has(p) ? i : -1)).filter((i) => i >= 0))
    }
    const ovr = (p: WjcPlayer) => overallOfPlayer(p, this.game), pos = (p: WjcPlayer) => (p.role === 'G' ? 'G' : (p.bio?.position as string) ?? p.pref ?? p.role)
    const TOP = { F: 30, D: 20, G: 10 }
    const best = new Set(list.map((_, i) => i).filter((i) => list[i].role === d.role).sort((a, b) => ovr(list[b]) - ovr(list[a])).slice(0, TOP[d.role]))
    for (const i of d.roster) if (list[i].role === d.role) best.add(i)
    const order = [...best].sort((a, b) => {
      const x = list[a], y = list[b]
      if (d.sort === 'pos') return POS_ORDER.indexOf(pos(x)) - POS_ORDER.indexOf(pos(y)) || ovr(y) - ovr(x)
      if (d.sort === 'name') return x.name.localeCompare(y.name)
      if (d.sort === 'born') return String(x.bio?.born ?? '').localeCompare(String(y.bio?.born ?? ''))
      if (d.sort === 'club') return this.clubOf(x).localeCompare(this.clubOf(y)) || ovr(y) - ovr(x)
      return ovr(y) - ovr(x)
    })
    const chosen = [...d.roster].map((i) => list[i]), n = { G: 0, F: 0, D: 0 }
    for (const p of chosen) n[p.role]++
    const problem = this.rosterProblem()
    const head = (label: string, key: string) => `<span data-sort="${key}" class="sortable${d.sort === key ? ' on' : ''}">${label}</span>`
    const modes: [RosterMode, string][] = [...(real ? [['original', `As it was: the real ${e.year} roster`] as [RosterMode, string]] : []), ['best', 'The best available'], ['custom', 'Your own pick (tick the players below)']]
    const missing = d.mode === 'original' && real?.missing.length ? `<p class="note">Not in the ${esc(this.f().structure.season)} players: ${real.missing.map(esc).join(', ')}. Their places went to the best available.</p>` : ''
    return `<div class="box"><h2><span class="country">${flag(code)}${esc(nationName(code, e.year))}</span> roster</h2>
      <label class="wjc-manage">Roster <select id="intl-mode">${modes.map(([k, label]) => `<option value="${k}"${d.mode === k ? ' selected' : ''}>${esc(label)}</option>`).join('')}</select></label>
      ${d.mode === 'original' ? `<p class="note">The players ${esc(nationName(code, e.year))} took to the ${esc(e.name)}, as they were rated that season. Tick or untick players to change it.</p>${missing}` : ''}
      <p class="note">The best available: the best 2 left wings, centres and right wings, the next 6 forwards, the best 2 left and right defencemen, the next 3 and the best 3 goalies, by overall, from the NHL and beyond it${e.nhlOnly?.includes(code) ? ' (NHL players only, as it was)' : ''}. A country without enough players gets made-up depth players. NHL players miss their club's games while ${esc(nationName(code, e.year))} is playing.</p>
      <p><b>${chosen.length}</b> players: ${n.F} forwards, ${n.D} defencemen, ${n.G} goalies. ${problem ? `<span class="warn">${problem}</span>` : ''} <button id="intl-default">Back to the best available</button></p>
      <div class="toggle wjc-roles">${(['F', 'D', 'G'] as const).map((r) => `<button data-role="${r}"${d.role === r ? ' class="on"' : ''}>${{ F: `Forwards (${n.F})`, D: `Defencemen (${n.D})`, G: `Goalies (${n.G})` }[r]}</button>`).join('')}</div>
      ${table(['', head('Pos', 'pos'), head('Player', 'name'), head('Born', 'born'), head('Plays for', 'club'), head('Ovr', 'ovr')],
        order.map((i) => { const p = list[i]; return [`<input type="checkbox" data-pick="${i}"${d.roster!.has(i) ? ' checked' : ''}>`, pos(p), esc(p.name), esc(String(p.bio?.born ?? '').slice(0, 4)), esc(this.clubOf(p)), `<b>${ovr(p)}</b>`] }),
        { cls: 'stats wjc-roster', highlight: (r) => d.roster!.has(order[r]) })}
    </div>`
  }

  private async start() {
    const f = this.f(), d = this.draft!, e = d.event
    const rosters: Record<string, WjcPlayer[]> = {}
    for (const code of e.groups.flat()) {
      const list = await this.eligible(e, code)
      const real = code !== d.user && d.others === 'original' ? await this.originalRoster(e, code) : null
      rosters[code] = code === d.user && d.roster ? [...d.roster].map((i) => list[i]) : real ?? defaultRoster(list, this.game)
      rosters[code] = rosters[code].map((p) => ({ ...p, bio: p.bio ? { fhmId: p.bio.fhmId, born: p.bio.born, nationality: p.bio.nationality, position: p.bio.position, team: p.bio.team, league: p.bio.league, first: p.bio.first, last: p.bio.last, shoots: p.bio.shoots, height: p.bio.height, weight: p.bio.weight } : undefined }))
    }
    // A country short of players (a small one in an early season): made-up depth players, a minor
    // leaguer's level, up to 12 forwards, 7 defencemen and 3 goalies.
    const taken = new Set(Object.values(rosters).flat().map((p) => p.name))
    for (const r of Object.values(rosters)) for (const [role, n] of [['F', 12], ['D', 7], ['G', 3]] as const) {
      const have = r.filter((p) => p.role === role).length
      if (have < n) for (const p of madeUp(role, n - have, CALL_UP_LEVEL, taken)) { taken.add(p.name); r.push({ ...p, role } as WjcPlayer) }
    }
    const t = makeIntl(e, d.user || null, rosters, (f.season.seed ^ 0x1c5e) >>> 0)
    this.store(t)
    f.layIntlTeams(this.game)
    this.draft = null; this.eligibleCache = null; this.everyoneCache = null; this.originalCache.clear()
    await this.act.save()
    this.tab = 'today'
    this.act.refresh()
  }

  // ------------------------------------------------------------------ the tournament
  private tournament(t: Intl) {
    // Lines: any country's; the user's own can be changed (Sean 2026-12-15).
    const tabs = (['today', 'groups', 'bracket', 'schedule', 'stats', 'rosters', 'lines'] as const).map((x) => `<button data-itab="${x}"${this.tab === x ? ' class="on"' : ''}>${{ today: t.status === 'done' ? 'Recap' : 'Today', groups: t.format === 'series' ? 'Series' : 'Standings', bracket: 'Knockout', schedule: 'Schedule', stats: 'Stats', rosters: 'Rosters', lines: 'Lines' }[x]}</button>`).join('')
    let html = `<div class="toggle wjc-tabs">${tabs}</div>`
    if (t.status === 'skipped') html = `<div class="box"><h2>${esc(t.name)}</h2><p>You skipped it.</p></div>`
    else {
      // Once it's over, Today is the recap (Sean 2026-12-15).
      if (this.tab === 'today') html += t.status === 'done' && t.medals ? intlRecapHtml(this.statsCtx(t)) : this.todayHtml(t) + this.medalsHtml(t)
      if (this.tab === 'stats') html += intlLeadersHtml(this.statsCtx(t))
      if (this.tab === 'groups') html += `<div class="two">${t.groups.map((_, gi) => this.groupHtml(t, gi)).join('')}</div>`
      if (this.tab === 'bracket') html += this.bracketHtml(t)
      if (this.tab === 'schedule') html += this.scheduleHtml(t)
      if (this.tab === 'rosters') html += this.rostersHtml(t)
      if (this.tab === 'lines') {
        const codes = Object.keys(t.schedule.teams), show = this.linesCode(t)
        html += `<h2><select id="intl-lines-pick">${codes.map((k) => `<option value="${k}"${k === show ? ' selected' : ''}>${esc(nationName(k, t.year))}${k === t.user ? ' (yours)' : ''}</option>`).join('')}</select></h2><div id="intl-lines" class="lines-page"></div>`
      }
    }
    this.el.innerHTML = html
    if (this.tab === 'today' && t.status === 'done' && t.medals) {
      drawIntlPhotos(this.el, this.f(), this.game, this.statsCtx(t))
      if (!t.recapSeen) { t.recapSeen = true; this.store(t); void this.act.save() }
    }
    const linesEl = this.el.querySelector<HTMLElement>('#intl-lines')
    if (linesEl) this.linesInto(t, linesEl)
    this.el.querySelectorAll<HTMLButtonElement>('[data-itab]').forEach((b) => b.addEventListener('click', () => { this.tab = b.dataset.itab as IntlPage['tab']; this.tournament(t) }))
    this.el.querySelectorAll<HTMLButtonElement>('button[data-iact]').forEach((b) => b.addEventListener('click', () => void this.action(t, b.dataset.iact!, Number(b.dataset.id))))
    this.el.querySelector<HTMLSelectElement>('#intl-lines-pick')?.addEventListener('change', (ev) => { this.linesView = (ev.target as HTMLSelectElement).value; this.tournament(t) })
    this.el.querySelector<HTMLSelectElement>('#intl-roster-pick')?.addEventListener('change', (ev) => { this.rosterView = (ev.target as HTMLSelectElement).value; this.tournament(t) })
  }

  private statsCtx(t: Intl): IntlStatsCtx {
    const label = t.format === 'series' ? ['Winner', 'Runner-up'] : t.kind === 'olympics' ? ['Gold', 'Silver', 'Bronze'] : ['Champion', 'Runner-up', 'Third']
    return {
      name: t.name, season: t.season, teams: (this.f().intlTeams.get(t.id) ?? new Map()) as unknown as IntlStatsCtx['teams'], user: t.user,
      year: t.slot === 'mid' ? t.year - 1 : t.year, medals: t.medals ?? [], medalNames: label, tag: (k) => this.tag(t, k),
      clubOf: (p) => this.clubOf(p as WjcPlayer), regulationSeconds: 3 * this.act.simSettings().periodSeconds,
    }
  }

  // The user's country's lines, kept with the tournament.
  private linesCode(t: Intl) { const codes = Object.keys(t.schedule.teams); return codes.includes(this.linesView) ? this.linesView : t.user ?? codes[0] }
  private linesInto(t: Intl, el: HTMLElement) {
    const f = this.f(), code = this.linesCode(t), team = f.intlTeams.get(t.id)?.get(code)
    if (!team) { el.innerHTML = '<p class="note">No roster yet.</p>'; return }
    const src: LinesSource = {
      team: team as unknown as Team, name: nationName(code, t.year), readOnly: code !== t.user,
      changed: !!t.lines?.[code], goalieOrder: t.goalieOrder?.[code],
      season: countrySeason(t.season, code, team as unknown as Team),
      setLines: (l) => { const m = { ...t.lines }; if (l) m[code] = l.map((x) => x.slice()); else delete m[code]; t.lines = m },
      setGoalieOrder: (o) => { const m = { ...t.goalieOrder }; if (o) m[code] = o.slice(); else delete m[code]; t.goalieOrder = m },
    }
    renderLines(el, f, this.game, () => { this.store(t); f.layIntlTeams(this.game); void this.act.save(); this.tournament(t) }, code, src)
  }

  private tag(t: Intl, k: string) { return `<span class="country">${flag(k)}${esc(nationName(k, t.year))}</span>` }

  private gameHtml(t: Intl, g: ScheduledGame): string {
    const f = this.f(), r = t.season.results[g.id], mine = f.isIntlUserGame(t, g)
    let buttons = ''
    if (r) buttons = `<button data-iact="box" data-id="${g.id}">Box score</button>`
    else if (g.date === f.today && t.status === 'on') buttons = `${mine ? `<button class="primary" data-iact="play" data-id="${g.id}">Play</button>` : ''}<button data-iact="watch" data-id="${g.id}">Watch</button><button data-iact="sim" data-id="${g.id}">Sim</button>`
    const tie = r && r.home.goals === r.away.goals
    const status = r ? `<span class="tag">${r.shootout ? 'Final/SO' : r.overtime ? (tie ? 'Final/OT, tie' : 'Final/OT') : tie ? 'Final, tie' : 'Final'} - ${sourceLabel(r)}</span>` : ''
    return `<div class="game${mine ? ' mine' : ''}"><div class="matchup"><span class="score">${r ? r.away.goals : ''}</span>${this.tag(t, g.away)}<span class="at">at</span>${this.tag(t, g.home)}<span class="score">${r ? r.home.goals : ''}</span></div>
      <div class="game-foot"><span class="tag">${esc(g.event ?? t.rounds[g.id])}</span>${g.site ? `<span class="tag">${esc(g.site)}</span>` : ''}${status}${buttons}</div></div>`
  }

  private todayHtml(t: Intl): string {
    const f = this.f(), next = f.intlNextUserGame(t)
    let html = ''
    if (t.user) {
      const name = nationName(t.user, t.year)
      html += next ? `<div class="card next"><div><div class="note">${esc(name)}'s next game${next.date === f.today ? ' - today' : ''}</div>
        <div class="big">${this.tag(t, next.away)} <span class="at">at</span> ${this.tag(t, next.home)}</div><div class="note">${esc(next.event ?? '')} - ${dateLong(next.date)}</div></div>
        ${next.date === f.today ? `<div class="buttons"><button class="primary" data-iact="play" data-id="${next.id}">Play</button><button data-iact="watch" data-id="${next.id}">Watch</button><button data-iact="sim" data-id="${next.id}">Sim</button></div>` : ''}</div>`
        : `<div class="card"><div class="big">${t.medals?.includes(t.user) ? (t.kind === 'olympics' ? `${esc(name)} won ${['gold', 'silver', 'bronze'][t.medals.indexOf(t.user)]}.` : t.medals[0] === t.user ? `${esc(name)} won the ${esc(t.short)}!` : `${esc(name)} finished second.`) : t.status === 'done' ? `${esc(name)} finished without a medal.` : isOutOf(t, t.user) ? `${esc(name)} is out.` : `${esc(name)} waits for its next opponent.`}</div></div>`
    }
    const games = t.schedule.games.filter((g) => g.date === f.today)
    const prev = t.schedule.games.map((g) => g.date).filter((d) => d < f.today).sort().at(-1)
    html += `<div class="two days"><div class="box"><h2>Today - ${dateLong(f.today)}</h2>${games.length ? `<div class="game-list">${games.map((g) => this.gameHtml(t, g)).join('')}</div>` : `<p class="note">No ${esc(t.short)} games today.</p>`}</div>
      <div class="box">${prev ? `<h2>${dateLong(prev)}</h2><div class="game-list">${t.schedule.games.filter((g) => g.date === prev).map((g) => this.gameHtml(t, g)).join('')}</div>` : `<h2>Before</h2><p class="note">The ${esc(t.short)} starts on ${dateLong(t.start)}.</p>`}</div></div>`
    return html
  }

  private groupHtml(t: Intl, gi: number): string {
    const members = groupMembers(t, gi)
    if (members.length < t.groups[gi].length) return ''
    const rows = groupTable(t, gi), iihf = t.tied.loserPoint
    const head = iihf ? ['#', 'Country', 'GP', 'W', 'OTW', 'OTL', 'L', 'GF', 'GA', 'Pts'] : ['#', 'Country', 'GP', 'W', 'L', 'T', 'GF', 'GA', 'Pts']
    return `<div class="box"><h2>${esc(t.groupNames[gi])}</h2>${table(head, rows.map((r, i) => iihf ? [i + 1, this.tag(t, r.key), r.gp, r.w, r.otw, r.otl, r.l, r.gf, r.ga, `<b>${r.pts}</b>`] : [i + 1, this.tag(t, r.key), r.gp, r.w, r.l, r.t, r.gf, r.ga, `<b>${r.pts}</b>`]), { cls: 'stats', highlight: (i) => rows[i].key === t.user })}
      <p class="note">${iihf ? '3 points for a win in regulation, 2 for a win in overtime or a shootout, 1 for a loss in overtime or a shootout.' : '2 points for a win, 1 for a tie.'}</p></div>`
  }

  // The knockout: its rounds side by side, each game's score.
  private bracketHtml(t: Intl): string {
    const ko = t.schedule.games.filter((g) => g.type === 'playoff')
    if (!ko.length) return `<div class="box"><h2>Knockout</h2><p class="note">${t.format === 'series' ? 'The Summit Series is all one series.' : 'Drawn once the groups are over.'}</p><p class="note">${esc(formatWords(t))}</p></div>`
    // Drawn as a bracket (Sean 2026-12-15): each round a column, every matchup level with the two it
    // comes from; a bye leaves a gap. Rounds not drawn yet are empty boxes. The bronze medal game
    // sits before the gold medal game, and the winner after it, as the NHL's in-season tournaments.
    type M = { round: string; a: string; b: string; ids: number[] }
    const base = (id: number) => t.rounds[id].replace(/, game \d+$/, '')
    const res = t.season.results
    const matchupsOf = (round: string): M[] => {
      const out: M[] = []
      for (const g of ko.filter((x) => base(x.id) === round).sort((x, y) => x.id - y.id)) {
        const m = out.find((x) => (x.a === g.home && x.b === g.away) || (x.a === g.away && x.b === g.home))
        if (m) m.ids.push(g.id); else out.push({ round, a: g.away, b: g.home, ids: [g.id] })
      }
      return out
    }
    const winsOf = (m: M, k: string) => m.ids.filter((id) => res[id] && (res[id].home.goals > res[id].away.goals ? res[id].home.key : res[id].away.key) === k).length
    const bestOf = (m: M) => (m.ids.some((id) => /, game \d+$/.test(t.rounds[id])) ? 3 : 1)
    const winner = (m: M) => [m.a, m.b].find((k) => winsOf(m, k) > bestOf(m) / 2)
    // Seeds: the group and place, once the groups are over (A1, B2 ...; one group: 1, 2 ...).
    const seed = new Map<string, string>()
    const named = t.groups.map((_, i) => i).filter((i) => idsOfGroup(t, i).length)
    for (const gi of named) {
      const done = idsOfGroup(t, gi).every((id) => res[id])
      if (!done) continue
      const letter = named.length > 1 ? (t.groupNames[gi].match(/(\S+)$/)?.[1] ?? '') : ''
      groupTable(t, gi).forEach((r, i) => seed.set(r.key, `${letter.length <= 2 ? letter : ''}${i + 1}`))
    }

    const rounds = koRounds(t.format), main = rounds.filter((r) => r.round !== 'Bronze medal game')
    const cols: (M | null | 'tbd')[][] = main.map((r) => matchupsOf(r.round))
    const last = cols.map((c) => c.length > 0).lastIndexOf(true)
    // (McIntyre's first round leads to more than one place: its games stay in ranking order.)
    for (let i = last - 1; i >= (isMcIntyre(t.format) ? 1 : 0); i--) {
      const pool = cols[i] as M[], next: (M | null)[] = []
      for (const m of cols[i + 1] as (M | null)[]) {
        for (const k of m ? [m.a, m.b] : [null, null]) {
          const from = k ? pool.find((x) => x.a === k || x.b === k) : undefined
          next.push(from ?? null)
        }
      }
      for (const m of pool) if (!next.includes(m)) next.push(m)
      // Nothing but gaps at the end (no bye in this round): drop them.
      cols[i] = next.some((x) => x === null) ? next : next.filter(Boolean)
    }
    for (let i = last + 1; i < main.length; i++) cols[i] = Array(main[i].matchups).fill('tbd')

    const f = this.f()
    const tbd = '<div class="series tbd"><div class="sr"><span class="seed"></span>-</div><div class="sr"><span class="seed"></span>-</div></div>'
    const gap = `<div class="series tbd" style="visibility:hidden"><div class="sr"><span class="seed"></span>-</div><div class="sr"><span class="seed"></span>-</div></div>`
    const box = (m: M | null | 'tbd') => {
      if (m === 'tbd') return tbd
      if (!m) return gap
      const w = winner(m), series = bestOf(m) > 1, one = res[m.ids[0]]
      const score = (k: string) => (series ? (m.ids.some((id) => res[id]) ? String(winsOf(m, k)) : '') : one ? String(k === one.home.key ? one.home.goals : one.away.goals) : '')
      const row = (k: string) => `<div class="sr${w ? (w === k ? ' won' : ' lost') : ''}${k === t.user ? ' mine' : ''}"><span class="seed">${esc(seed.get(k) ?? '')}</span>${this.tag(t, k)}<b class="wins">${score(k)}</b></div>`
      const played = m.ids.filter((id) => res[id])
      const links = series
        ? played.map((id, i) => `<button class="link" data-iact="box" data-id="${id}">G${i + 1}${res[id].overtime ? ' OT' : ''}</button>`).join(' ')
        : played.length ? `${one.shootout ? 'SO ' : one.overtime ? 'OT ' : ''}<button class="link" data-iact="box" data-id="${m.ids[0]}">Box score</button>`
        : (() => { const g = ko.find((x) => x.id === m.ids[0])!; return g.date === f.today && t.status === 'on' ? `<button class="link" data-iact="sim" data-id="${g.id}">Sim</button>` : dateShort(g.date) })()
      return `<div class="series">${row(m.a)}${row(m.b)}<div class="sr note">${links}</div></div>`
    }
    const head = (round: string) => {
      const g = ko.filter((x) => base(x.id) === round).sort((a, b) => a.date.localeCompare(b.date))[0]
      return `<h4>${esc(round)}<span class="rf">${g ? dateShort(g.date) : '&nbsp;'}</span></h4>`
    }
    const col = (i: number) => `<div class="round${cols[i].length === 1 ? ' final' : ''}">${head(main[i].round)}${cols[i].map(box).join('')}</div>`
    const bronze = rounds.some((r) => r.round === 'Bronze medal game')
      ? `<div class="round final">${head('Bronze medal game')}${box(matchupsOf('Bronze medal game')[0] ?? 'tbd')}</div>` : ''
    const champ = t.medals?.[0]
      ? `<div class="round final"><h4>${t.kind === 'olympics' ? 'Gold' : 'Champion'}<span class="rf">&nbsp;</span></h4><div class="series champ"><div class="sr won">${this.tag(t, t.medals[0])}</div></div></div>` : ''
    const cells = main.map((_, i) => col(i))
    if (bronze) cells.splice(cells.length - 1, 0, bronze)
    return `<div class="box"><h2>Knockout</h2><div class="bracket">${cells.join('')}${champ}</div><p class="note">${esc(formatWords(t))}</p></div>`
  }

  private scheduleHtml(t: Intl): string {
    const days = [...new Set(t.schedule.games.map((g) => g.date))].sort()
    return days.map((d) => `<div class="box"><h2>${dateLong(d)}</h2><div class="game-list">${t.schedule.games.filter((g) => g.date === d).map((g) => this.gameHtml(t, g)).join('')}</div></div>`).join('')
  }

  private rostersHtml(t: Intl): string {
    const f = this.f(), codes = Object.keys(t.schedule.teams)
    const show = codes.includes(this.rosterView) ? this.rosterView : t.user ?? codes[0]
    const team = f.intlTeams.get(t.id)?.get(show), roles = team ? rolesOf(team) : []
    const players = (team?.players ?? []) as WjcPlayer[]
    return `<div class="box"><h2><select id="intl-roster-pick">${codes.map((k) => `<option value="${k}"${k === show ? ' selected' : ''}>${esc(nationName(k, t.year))}</option>`).join('')}</select></h2>
      ${table(['#', 'Pos', 'Player', 'Born', 'Plays for', 'Ovr'], players.map((p, i) => [`#${p.jersey.toString(16)}`, roles[i] === 'G' ? 'G' : esc(String(p.bio?.position ?? p.pref ?? roles[i])), esc(p.name), esc(String(p.bio?.born ?? '').slice(0, 4)), esc(this.clubOf(p)), `<b>${overallOfPlayer({ ...p, role: roles[i] }, this.game)}</b>`]), { cls: 'stats' })}</div>`
  }

  private medalsHtml(t: Intl): string {
    if (t.status !== 'done' || !t.medals) return ''
    if (!t.medals.length) return `<div class="box"><h2>Final</h2><p>The series ended level.</p></div>`
    const label = t.format === 'series' ? ['Winner', 'Runner-up'] : t.kind === 'olympics' ? ['Gold', 'Silver', 'Bronze'] : ['Champion', 'Runner-up']
    return `<div class="box"><h2>Final</h2>${table(['', 'Country'], t.medals.map((k, i) => [label[i] ?? ordinal(i + 1), this.tag(t, k)]), { cls: 'stats', highlight: (i) => t.medals![i] === t.user })}</div>`
  }

  private async action(t: Intl, act: string, id: number) {
    const f = this.f(), g = t.schedule.games.find((x) => x.id === id)!
    if (act === 'box') { const r = t.season.results[id]; if (r) { $('box-body').innerHTML = boxScoreHtml(f, r, { game: g, name: (k) => nationName(k, t.year) }); $<HTMLDialogElement>('box-dialog').showModal() } return }
    if (act === 'play') return this.act.play(t, g)
    if (act === 'watch') return this.act.watch(t, g)
    if (act === 'sim') {
      f.intlSimulate(t, [id], this.act.simSettings())
      while (advanceIntl(t)) { /* the next round */ }
      await this.act.save()
      this.act.refresh()
    }
  }
}

// The hub's "View ..." label for a tournament.
export const viewLabel = (e: IntlEvent) => `View ${e.short}`
export type { Slot }
export { setupDay, lastDay }

// A group's games by id (its round is the group's name).
const idsOfGroup = (t: Intl, gi: number) => Object.entries(t.rounds).filter(([, r]) => r === t.groupNames[gi]).map(([id]) => Number(id))
