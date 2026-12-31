// The World Juniors in the hub (Sean 2026-11-30): "View WJC" beside the date during the tournament.
// On December 25, the set-up: the groups (any of the 18 countries, so Russia can be in or out), the
// country the user manages (or none), its roster (the default picked; change it), then start, or
// skip this year's. During it: today's games, the groups, the knockout, the schedule and the rosters.
import type { GameConfig } from '../../../NOSE4Web Source/src/core/games'
import type { Franchise } from './franchise'
import type { ScheduledGame } from '../franchise/schedule'
import type { SimSettings } from '../franchise/season'
import { rolesOf } from '../franchise/expansion'
import { ROSTER_MOST, GOALIES_MOST, SKATER_GROUP_MOST } from '../franchise/team-edits'
import {
  WJC_COUNTRIES, WJC_GROUPS_2027, countryOf, isEligible, makeWjc, groupTable, overallOfPlayer, advanceWjc, wjcSetupDay, isOut,
  type WjcPlayer, type WjcRound,
} from '../franchise/wjc'
import { ask } from './ask'
import { realWjc, wjcEligible, wjcPoolFor, wjcRoster, type RealWjc } from './wjc-pool'
import { esc, dateLong, dateShort, table, sourceLabel, boxScoreHtml } from './views'
import { renderLines, countrySeason, type LinesSource } from './lines-editor'
import { intlLeadersHtml, intlRecapHtml, drawIntlPhotos, type IntlStatsCtx } from './intl-stats'
import type { Team } from '../../../NOSE4Web Source/src/core/team'

export interface WjcActions {
  play(g: ScheduledGame): void
  watch(g: ScheduledGame): void
  simSettings(): SimSettings
  save(): Promise<void>
  refresh(): void          // the hub again (header, day bar)
  clubView(): void         // back to the league
}

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
export const flagImg = (code: string) => `<img class="flag" src="flags/${countryOf(code).flag}.png" alt="">`
export const countryTag = (code: string) => `<span class="country">${flagImg(code)}${esc(countryOf(code).name)}</span>`
const POS_ORDER = ['G', 'LD', 'RD', 'C', 'LW', 'RW']

export class WjcPage {
  tab: 'today' | 'groups' | 'bracket' | 'schedule' | 'stats' | 'rosters' | 'lines' = 'today'
  private draft: { groups: { A: string[]; B: string[] }; mcintyre?: boolean; user: string; roster: Set<number> | null; sort: string; role: 'F' | 'D' | 'G' } | null = null
  private eligibleCache: { code: string; list: WjcPlayer[] } | null = null
  private real: RealWjc | null = null      // the season's real rosters, if it has them
  private rosterView = ''
  private linesView = ''
  constructor(private el: HTMLElement, private f: () => Franchise, private game: GameConfig, private act: WjcActions) {}

  async render() {
    const f = this.f(), w = f.save.wjc
    if (!w) return this.setup()
    if (w.status === 'skipped') { this.el.innerHTML = `<div class="box"><h2>World Juniors</h2><p>You skipped this year's World Juniors.</p></div>`; return }
    this.tournament()
  }

  // ------------------------------------------------------------------ December 25: the set-up
  // Every eligible player for a country: the league's (with his club) and the pool's (who aren't in the league).
  private async eligible(code: string): Promise<WjcPlayer[]> {
    if (this.eligibleCache?.code === code) return this.eligibleCache.list
    const f = this.f(), c = countryOf(code)
    const league: WjcPlayer[] = []
    // Not a player on an NHL roster (Sean 2026-11-30): an NHL season's own players can't go.
    if (f.isCollege) for (const r of f.refs) {
      const t = f.team(r.key), roles = rolesOf(t)
      t.players.forEach((p, i) => league.push({ ...(p as WjcPlayer), role: roles[i], club: r.key }))
    }
    const ids = new Set(league.map((p) => p.bio?.fhmId).filter((x) => x !== undefined))
    const pool = (await wjcPoolFor(f)).filter((p) => !ids.has(p.bio?.fhmId as number))
    this.real = await realWjc(f.structure.season)
    const list = wjcEligible([...league, ...pool], code, this.real, (p) => isEligible(p, c, f.wjcEnds))
    this.eligibleCache = { code, list }
    return list
  }

  private async setup() {
    const f = this.f()
    if (!f.wjcDue()) { this.el.innerHTML = `<div class="box"><h2>World Juniors</h2><p class="note">The World Juniors are set up on ${dateLong(wjcSetupDay(f.wjcEnds))}.</p></div>`; return }
    const d = this.draft ??= { groups: structuredClone(WJC_GROUPS_2027), user: '', roster: null, sort: 'ovr', role: 'F' }
    const picked = [...d.groups.A, ...d.groups.B]
    const dupes = picked.filter((k, i) => picked.indexOf(k) !== i)
    // Drag and drop (Sean 2026-11-30): a country onto another swaps them; onto a list's space, it moves there.
    const chip = (k: string) => `<div class="wjc-chip" draggable="true" data-code="${k}">${countryTag(k)}</div>`
    const out = WJC_COUNTRIES.filter((c) => !picked.includes(c.code))
    const groupCol = (g: 'A' | 'B') => `<div class="wjc-group"><h3>Group ${g} <span class="note">${d.groups[g].length} of 5</span></h3><div class="wjc-list" data-list="${g}">${d.groups[g].map(chip).join('')}</div></div>`
    let html = `<div class="box"><h2>World Juniors ${f.wjcEnds}</h2>
      <p class="note">Ten countries in two groups of five play a round robin from December 26; the top four in each group go on to ${d.mcintyre ? 'a McIntyre final eight, ranked 1 to 8 (1 v 8, 2 v 7, 3 v 6, 4 v 5; the two best-ranked winners go straight to the semi-finals, the two lowest-ranked losers are out, and the other four play for the last two places)' : 'the quarter-finals (reseeded after them)'}, and the groups' last two play a relegation game.</p>
      <label class="wjc-manage">Knockout <select id="wjc-knockout"><option value="">Quarter-finals (as it is)</option><option value="mcintyre"${d.mcintyre ? ' selected' : ''}>McIntyre final eight</option></select></label>
      <p class="note">Drag a country onto another to swap them, or into a list to move it there.</p>
      <div class="wjc-groups">${groupCol('A')}${groupCol('B')}<div class="wjc-group"><h3>Not playing</h3><div class="wjc-list" data-list="out">${out.map((c) => chip(c.code)).join('')}</div></div></div>
      ${dupes.length ? `<p class="warn">${esc(countryOf(dupes[0]).name)} is in the groups twice.</p>` : ''}
      ${d.groups.A.length !== 5 || d.groups.B.length !== 5 ? '<p class="warn">Each group needs five countries.</p>' : ''}
      <label class="wjc-manage">Manage <select id="wjc-user"><option value="">No country (the computer picks every roster)</option>${picked.filter((k, i) => picked.indexOf(k) === i).map((k) => `<option value="${k}"${k === d.user ? ' selected' : ''}>${esc(countryOf(k).name)}</option>`).join('')}</select></label>
    </div>`
    if (d.user && picked.includes(d.user)) html += await this.rosterBuilder(d.user)
    const ok = !dupes.length && d.groups.A.length === 5 && d.groups.B.length === 5 && this.rosterProblem() === ''
    html += `<div class="box wjc-go"><button class="primary" id="wjc-start"${ok ? '' : ' disabled'}>Start the World Juniors</button>${this.f().tournament ? '' : '<button id="wjc-skip">Skip this year\'s World Juniors</button>'}</div>`
    this.el.innerHTML = html
    const where = (k: string) => (d.groups.A.includes(k) ? 'A' : d.groups.B.includes(k) ? 'B' : 'out') as 'A' | 'B' | 'out'
    const listOf = (l: 'A' | 'B' | 'out') => (l === 'out' ? null : d.groups[l])
    let dragged = ''
    this.el.querySelectorAll<HTMLElement>('.wjc-chip').forEach((c) => {
      c.addEventListener('dragstart', (e) => { dragged = c.dataset.code!; e.dataTransfer?.setData('text/plain', dragged); c.classList.add('dragging') })
      c.addEventListener('dragend', () => c.classList.remove('dragging'))
    })
    this.el.querySelectorAll<HTMLElement>('.wjc-list').forEach((list) => {
      list.addEventListener('dragover', (e) => { e.preventDefault(); list.classList.add('over') })
      list.addEventListener('dragleave', () => list.classList.remove('over'))
      list.addEventListener('drop', (e) => {
        e.preventDefault(); list.classList.remove('over')
        const k = dragged || e.dataTransfer?.getData('text/plain') || ''
        if (!k) return
        const onto = (e.target as HTMLElement).closest<HTMLElement>('.wjc-chip')?.dataset.code
        const from = where(k), to = list.dataset.list as 'A' | 'B' | 'out'
        const fl = listOf(from)
        if (onto && onto !== k) {
          // Swap the two (across lists too).
          const ol = listOf(where(onto))
          if (fl && ol) { const i = fl.indexOf(k), j = ol.indexOf(onto); fl[i] = onto; ol[j] = k }
          else if (fl) fl[fl.indexOf(k)] = onto        // the dragged leaves for "not playing"; onto takes its place
          else if (ol) ol[ol.indexOf(onto)] = k
        } else if (!onto) {
          if (fl) fl.splice(fl.indexOf(k), 1)
          const tl = listOf(to)
          if (tl) tl.push(k)
        }
        if (d.user && ![...d.groups.A, ...d.groups.B].includes(d.user)) { d.user = ''; d.roster = null }
        void this.setup()
      })
    })
    $<HTMLSelectElement>('wjc-knockout').addEventListener('change', (e) => { d.mcintyre = !!(e.target as HTMLSelectElement).value; void this.setup() })
    $<HTMLSelectElement>('wjc-user').addEventListener('change', (e) => { d.user = (e.target as HTMLSelectElement).value; d.roster = null; void this.setup() })
    this.el.querySelectorAll<HTMLInputElement>('input[data-pick]').forEach((c) => c.addEventListener('change', () => {
      const k = Number(c.dataset.pick); if (c.checked) d.roster!.add(k); else d.roster!.delete(k); void this.setup()
    }))
    this.el.querySelectorAll<HTMLElement>('[data-sort]').forEach((h) => h.addEventListener('click', () => { d.sort = h.dataset.sort!; void this.setup() }))
    this.el.querySelector('#wjc-default')?.addEventListener('click', () => { d.roster = null; void this.setup() })
    this.el.querySelectorAll<HTMLButtonElement>('[data-role]').forEach((x) => x.addEventListener('click', () => { d.role = x.dataset.role as 'F'; void this.setup() }))
    $('wjc-start').addEventListener('click', () => void this.start())
    this.el.querySelector('#wjc-skip')?.addEventListener('click', async () => {
      if (!await ask('Skip this year\'s World Juniors? Nobody leaves for it and there are no games.', 'Skip it')) return
      f.save.wjc = { ends: f.wjcEnds, status: 'skipped', groups: d.groups, user: null, rosters: {}, schedule: { games: [], teams: {} } as never, season: { results: {} } as never, rounds: {} }
      this.draft = null; await this.act.save(); this.act.clubView()
    })
  }

  private rosterLimits(list: WjcPlayer[]) {
    const n = { G: 0, F: 0, D: 0 }
    for (const p of list) n[p.role]++
    return n
  }
  // What's wrong with the user's roster ('' if nothing).
  private rosterProblem(): string {
    const d = this.draft
    if (!d?.user || !d.roster || !this.eligibleCache || this.eligibleCache.code !== d.user) return ''
    const list = [...d.roster].map((i) => this.eligibleCache!.list[i]), n = this.rosterLimits(list)
    if (n.G < 2) return 'At least 2 goalies.'
    if (n.F < 9) return 'At least 9 forwards.'
    if (n.D < 6) return 'At least 6 defencemen.'
    if (n.G > GOALIES_MOST) return `At most ${GOALIES_MOST} goalies.`
    if (n.F > SKATER_GROUP_MOST || n.D > SKATER_GROUP_MOST) return `At most ${SKATER_GROUP_MOST} forwards and ${SKATER_GROUP_MOST} defencemen.`
    if (list.length > ROSTER_MOST) return `At most ${ROSTER_MOST} players.`
    return ''
  }

  private async rosterBuilder(code: string): Promise<string> {
    const d = this.draft!, list = await this.eligible(code), f = this.f()
    if (!d.roster) { const def = new Set(wjcRoster(list, code, this.real, this.game)); d.roster = new Set(list.map((p, i) => (def.has(p) ? i : -1)).filter((i) => i >= 0)) }
    const ovr = (p: WjcPlayer) => overallOfPlayer(p, this.game), pos = (p: WjcPlayer) => (p.role === 'G' ? 'G' : (p.bio?.position as string) ?? p.pref ?? p.role)
    // One position at a time (Sean 2026-11-30): the top 30 forwards, 20 defencemen or 10 goalies by
    // overall (and anyone picked below them).
    const TOP = { F: 30, D: 20, G: 10 }
    const best = new Set(list.map((p, i) => i).filter((i) => list[i].role === d.role).sort((a, b) => ovr(list[b]) - ovr(list[a])).slice(0, TOP[d.role]))
    for (const i of d.roster) if (list[i].role === d.role) best.add(i)
    // The real roster's stay in the list when they're not picked.
    const real = this.real?.teams[code], realIds = new Set(real?.map((e) => e.id))
    list.forEach((p, i) => { if (p.role === d.role && p.bio?.fhmId !== undefined && realIds.has(p.bio.fhmId)) best.add(i) })
    const order = [...best].sort((a, b) => {
      const x = list[a], y = list[b]
      if (d.sort === 'pos') return POS_ORDER.indexOf(pos(x)) - POS_ORDER.indexOf(pos(y)) || ovr(y) - ovr(x)
      if (d.sort === 'name') return x.name.localeCompare(y.name)
      if (d.sort === 'born') return String(x.bio?.born ?? '').localeCompare(String(y.bio?.born ?? ''))
      if (d.sort === 'club') return clubOf(x).localeCompare(clubOf(y)) || ovr(y) - ovr(x)
      return ovr(y) - ovr(x)
    })
    const clubOf = (p: WjcPlayer) => (p.club ? f.name(p.club) : `${p.bio?.team ?? ''}${p.bio?.league ? ` (${p.bio.league})` : ''}`)
    const chosen = [...d.roster].map((i) => list[i]), n = this.rosterLimits(chosen), problem = this.rosterProblem()
    const head = (label: string, key: string) => `<span data-sort="${key}" class="sortable${d.sort === key ? ' on' : ''}">${label}</span>`
    return `<div class="box"><h2>${countryTag(code)} roster</h2>
      <p class="note">The default: ${real ? `${esc(countryOf(code).name)}'s real roster (Wikipedia, ${dateLong(this.real!.fetched.slice(0, 10))})` : 'the top 2 left wings, centres and right wings, the top 6 other forwards, the top 2 left and right defencemen, the top 3 other defencemen and the top 3 goalies, by overall'}. Players from your league miss their club's games while ${esc(countryOf(code).name)} is playing.</p>
      <p><b>${chosen.length}</b> players: ${n.F} forwards, ${n.D} defencemen, ${n.G} goalies. ${problem ? `<span class="warn">${problem}</span>` : ''} <button id="wjc-default">Back to the default</button></p>
      <div class="toggle wjc-roles">${(['F', 'D', 'G'] as const).map((r) => `<button data-role="${r}"${d.role === r ? ' class="on"' : ''}>${{ F: `Forwards (${n.F})`, D: `Defencemen (${n.D})`, G: `Goalies (${n.G})` }[r]}</button>`).join('')}</div>
      ${table(['', head('Pos', 'pos'), head('Player', 'name'), head('Born', 'born'), head('Plays for', 'club'), head('Ovr', 'ovr')],
        order.map((i) => { const p = list[i]; return [`<input type="checkbox" data-pick="${i}"${d.roster!.has(i) ? ' checked' : ''}>`, pos(p), esc(p.name), esc(String(p.bio?.born ?? '').slice(0, 4)), esc(clubOf(p)), `<b>${ovr(p)}</b>`] }),
        { cls: 'stats wjc-roster', highlight: (r) => d.roster!.has(order[r]) })}
    </div>`
  }

  private async start() {
    const f = this.f(), d = this.draft!
    const codes = [...d.groups.A, ...d.groups.B], rosters: Record<string, WjcPlayer[]> = {}
    for (const code of codes) {
      const list = await this.eligible(code)
      rosters[code] = code === d.user && d.roster ? [...d.roster].map((i) => list[i]) : wjcRoster(list, code, this.real, this.game)
      // Only what the tournament needs of each player.
      rosters[code] = rosters[code].map((p) => ({ ...p, bio: p.bio ? { fhmId: p.bio.fhmId, born: p.bio.born, nationality: p.bio.nationality, position: p.bio.position, team: p.bio.team, league: p.bio.league, first: p.bio.first, last: p.bio.last, shoots: p.bio.shoots, height: p.bio.height, weight: p.bio.weight } : undefined }))
    }
    f.save.wjc = makeWjc(f.wjcEnds, structuredClone(d.groups), d.user || null, rosters, (f.season.seed ^ 0x77c1) >>> 0, !!d.mcintyre)
    f.layWjcTeams(this.game)
    this.draft = null; this.eligibleCache = null
    await this.act.save()
    this.tab = 'today'
    this.act.refresh()
  }

  // ------------------------------------------------------------------ the tournament
  private tournament() {
    const f = this.f(), w = f.save.wjc!
    // Lines: any country's; the user's own can be changed (Sean 2026-12-15).
    const over = w.status === 'done' && !!w.final
    const tabs = (['today', 'groups', 'bracket', 'schedule', 'stats', 'rosters', 'lines'] as const).map((t) => `<button data-wtab="${t}"${this.tab === t ? ' class="on"' : ''}>${{ today: over ? 'Recap' : 'Today', groups: 'Groups', bracket: 'Knockout', schedule: 'Schedule', stats: 'Stats', rosters: 'Rosters', lines: 'Lines' }[t]}</button>`).join('')
    let html = `<div class="toggle wjc-tabs">${tabs}</div>`
    // Once it's over, Today is the recap (Sean 2026-12-15).
    if (this.tab === 'today') html += over ? intlRecapHtml(this.statsCtx(), this.finalHtml()) : this.todayHtml()
    if (this.tab === 'stats') html += intlLeadersHtml(this.statsCtx())
    if (this.tab === 'groups') html += `<div class="two">${(['A', 'B'] as const).map((g) => this.groupHtml(g)).join('')}</div>`
    if (this.tab === 'bracket') html += this.bracketHtml()
    if (this.tab === 'schedule') html += this.scheduleHtml()
    if (this.tab === 'rosters') html += this.rostersHtml()
    if (this.tab === 'lines') {
      const codes = Object.keys(w.schedule.teams), show = this.linesCode()
      html += `<h2><select id="wjc-lines-pick">${codes.map((k) => `<option value="${k}"${k === show ? ' selected' : ''}>${esc(countryOf(k).name)}${k === w.user ? ' (yours)' : ''}</option>`).join('')}</select></h2><div id="wjc-lines" class="lines-page"></div>`
    }
    this.el.innerHTML = html
    if (over && this.tab === 'today') {
      drawIntlPhotos(this.el, f, this.game, this.statsCtx())
      if (!w.recapSeen) { w.recapSeen = true; void this.act.save() }
    }
    const linesEl = this.el.querySelector<HTMLElement>('#wjc-lines')
    if (linesEl) this.linesInto(linesEl)
    this.el.querySelectorAll<HTMLButtonElement>('[data-wtab]').forEach((b) => b.addEventListener('click', () => { this.tab = b.dataset.wtab as WjcPage['tab']; this.tournament() }))
    this.el.querySelectorAll<HTMLButtonElement>('button[data-wact]').forEach((b) => b.addEventListener('click', () => void this.action(b.dataset.wact!, Number(b.dataset.id))))
    this.el.querySelector<HTMLSelectElement>('#wjc-lines-pick')?.addEventListener('change', (e) => { this.linesView = (e.target as HTMLSelectElement).value; this.tournament() })
    this.el.querySelector<HTMLSelectElement>('#wjc-roster-pick')?.addEventListener('change', (e) => { this.rosterView = (e.target as HTMLSelectElement).value; this.tournament() })
  }

  private statsCtx(): IntlStatsCtx {
    const f = this.f(), w = f.save.wjc!
    return {
      name: `${w.ends} World Junior Championship`, season: w.season, teams: f.wjcTeams as unknown as IntlStatsCtx['teams'], user: w.user,
      year: w.ends - 1, medals: (w.final ?? []).slice(0, 3), medalNames: ['Gold', 'Silver', 'Bronze'], tag: countryTag,
      clubOf: (p) => (p.club ? f.name(p.club) : `${p.bio?.team ?? ''}${p.bio?.league ? ` (${p.bio.league})` : ''}`),
      regulationSeconds: 3 * this.act.simSettings().periodSeconds,
    }
  }

  // The user's country's lines, kept with the tournament.
  private linesCode() { const w = this.f().save.wjc!, codes = Object.keys(w.schedule.teams); return codes.includes(this.linesView) ? this.linesView : w.user ?? codes[0] }
  private linesInto(el: HTMLElement) {
    const f = this.f(), w = f.save.wjc!, code = this.linesCode(), team = f.wjcTeams.get(code)
    if (!team) { el.innerHTML = '<p class="note">No roster yet.</p>'; return }
    const src: LinesSource = {
      team: team as unknown as Team, name: countryOf(code).name, readOnly: code !== w.user,
      changed: !!w.lines?.[code], goalieOrder: w.goalieOrder?.[code],
      season: countrySeason(w.season, code, team as unknown as Team),
      setLines: (l) => { const m = { ...w.lines }; if (l) m[code] = l.map((x) => x.slice()); else delete m[code]; w.lines = m },
      setGoalieOrder: (o) => { const m = { ...w.goalieOrder }; if (o) m[code] = o.slice(); else delete m[code]; w.goalieOrder = m },
    }
    renderLines(el, f, this.game, () => { f.layWjcTeams(this.game); void this.act.save(); this.tournament() }, code, src)
  }

  private gameHtml(g: ScheduledGame): string {
    const f = this.f(), w = f.save.wjc!, r = w.season.results[g.id], mine = f.isWjcUserGame(g)
    let buttons = ''
    if (r) buttons = `<button data-wact="box" data-id="${g.id}">Box score</button>`
    else if (g.date === f.today && w.status === 'on') buttons = `${mine ? `<button class="primary" data-wact="play" data-id="${g.id}">Play</button>` : ''}<button data-wact="watch" data-id="${g.id}">Watch</button><button data-wact="sim" data-id="${g.id}">Sim</button>`
    const status = r ? `<span class="tag">${r.shootout ? 'Final/SO' : r.overtime ? 'Final/OT' : 'Final'} - ${sourceLabel(r)}</span>` : ''
    return `<div class="game${mine ? ' mine' : ''}"><div class="matchup"><span class="score">${r ? r.home.goals : ''}</span>${countryTag(g.home)}<span class="at">v</span>${countryTag(g.away)}<span class="score">${r ? r.away.goals : ''}</span></div>
      <div class="game-foot"><span class="tag">${esc(w.rounds[g.id])}</span>${status}${buttons}</div></div>`
  }

  private todayHtml(): string {
    const f = this.f(), w = f.save.wjc!
    const next = f.wjcNextUserGame()
    let html = ''
    if (w.user) {
      html += next ? `<div class="card next"><div><div class="note">${esc(countryOf(w.user).name)}'s next game${next.date === f.today ? ' - today' : ''}</div>
        <div class="big">${countryTag(next.home)} <span class="at">v</span> ${countryTag(next.away)}</div><div class="note">${esc(w.rounds[next.id])} - ${dateLong(next.date)}</div></div>
        ${next.date === f.today ? `<div class="buttons"><button class="primary" data-wact="play" data-id="${next.id}">Play</button><button data-wact="watch" data-id="${next.id}">Watch</button><button data-wact="sim" data-id="${next.id}">Sim</button></div>` : ''}</div>`
        : `<div class="card"><div class="big">${w.final ? `${esc(countryOf(w.user).name)} finished ${ordinal(w.final.indexOf(w.user) + 1)}.` : isOut(w, w.user) ? `${esc(countryOf(w.user).name)} is out.` : `${esc(countryOf(w.user).name)} waits for its next opponent.`}</div></div>`
    }
    const games = f.wjcGamesOn(f.today)
    const prev = w.schedule.games.map((g) => g.date).filter((d) => d < f.today).sort().at(-1)
    html += `<div class="two days"><div class="box"><h2>Today - ${dateLong(f.today)}</h2>${games.length ? `<div class="game-list">${games.map((g) => this.gameHtml(g)).join('')}</div>` : '<p class="note">No World Juniors games today.</p>'}</div>
      <div class="box">${prev ? `<h2>${dateLong(prev)}</h2><div class="game-list">${f.wjcGamesOn(prev).map((g) => this.gameHtml(g)).join('')}</div>` : '<h2>Before</h2><p class="note">The tournament starts on December 26.</p>'}</div></div>`
    return html
  }

  private groupHtml(g: 'A' | 'B'): string {
    const f = this.f(), w = f.save.wjc!, rows = groupTable(w, g)
    return `<div class="box"><h2>Group ${g}</h2>${table(['#', 'Country', 'GP', 'W', 'OTW', 'OTL', 'L', 'GF', 'GA', 'Pts'],
      rows.map((r, i) => [i + 1, countryTag(r.key), r.gp, r.w, r.otw, r.otl, r.l, r.gf, r.ga, `<b>${r.pts}</b>`]), { cls: 'stats', highlight: (i) => rows[i].key === w.user })}
      <p class="note">3 points for a win in regulation, 2 for a win in overtime or a shootout, 1 for a loss in overtime or a shootout. The top four go to the ${w.mcintyre ? 'McIntyre final eight' : 'quarter-finals'}; fifth plays the relegation game.</p></div>`
  }

  // The knockout as the other tournaments' brackets (Sean 2026-12-02): seeds, banner-sized tags
  // (each country's flag and name), the game's score. Quarter-finals left and right, the
  // semi-finals inside them, the gold and bronze games in the middle; the relegation game below.
  private bracketHtml(): string {
    const f = this.f(), w = f.save.wjc!
    const round = (r: WjcRound) => w.schedule.games.filter((g) => w.rounds[g.id] === r).sort((a, b) => a.id - b.id)
    const seed = new Map<string, string>()
    for (const grp of ['A', 'B'] as const) groupTable(w, grp).forEach((row, i) => seed.set(row.key, `${i + 1}${grp}`))
    const tag = (k: string) => `<span class="team-tag"><span class="banner banner-text wjc-banner" title="${esc(countryOf(k).name)}">${flagImg(k)}${esc(countryOf(k).name)}</span></span>`
    const box = (g?: ScheduledGame) => {
      if (!g) return '<div class="series tbd"><div class="sr"><span class="seed"></span>-</div><div class="sr"><span class="seed"></span>-</div></div>'
      const r = w.season.results[g.id]
      const winner = r ? (r.home.goals > r.away.goals ? g.home : g.away) : undefined
      const row = (k: string, goals?: number) => `<div class="sr${winner === k ? ' won' : winner ? ' lost' : ''}${k === w.user ? ' mine' : ''}"><span class="seed">${esc(seed.get(k) ?? '')}</span>${tag(k)}<b class="wins agg">${goals ?? ''}${r && winner === k && (r.overtime || r.shootout) ? `<span class="note"> ${r.shootout ? 'SO' : 'OT'}</span>` : ''}</b></div>`
      return `<div class="series">${row(g.home, r?.home.goals)}${row(g.away, r?.away.goals)}</div>`
    }
    const qf = round('Quarter-final'), sf = round('Semi-final')
    const col = (title: string, games: (ScheduledGame | undefined)[], cls = 'round') => `<div class="${cls}"><h4>${title}</h4>${games.map(box).join('')}</div>`
    const gold = round('Gold medal game')[0], bronze = round('Bronze medal game')[0], rel = round('Relegation game')[0]
    const goldWinner = gold && w.season.results[gold.id] ? (w.season.results[gold.id].home.goals > w.season.results[gold.id].away.goals ? gold.home : gold.away) : undefined
    const middle = `<div class="round final"><h4>Gold medal game</h4>${box(gold)}${goldWinner ? `<h4>Champion</h4><div class="series champ"><div class="sr won">${tag(goldWinner)}</div></div>` : ''}<h4>Bronze medal game</h4>${box(bronze)}</div>`
    if (w.mcintyre) {
      // Left to right, since teams cross over. The second round's games beside the semi-final each leads to.
      const pad = (r: WjcRound, n: number) => Array.from({ length: n }, (_, i) => round(r)[i])
      return `<div class="box"><h2>Knockout</h2><p class="note">A McIntyre final eight: 1 v 8, 2 v 7, 3 v 6 and 4 v 5, by the groups' final ranking. The two best-ranked winners go straight to the semi-finals and the two lowest-ranked losers are out; the other four play for the last two places.</p>
        <div class="bracket mcintyre">${col('Qualifying round', pad('Qualifying round', 4))}${col('Elimination round', pad('Elimination round', 2))}${col('Semi-finals', pad('Semi-final', 2))}${middle}</div>
        <h3 class="wjc-rel-title">Relegation game</h3><div class="bracket wjc-rel">${col('Fifth in each group', [rel])}</div></div>`
    }
    return `<div class="box"><h2>Knockout</h2><p class="note">Quarter-finals: 1A v 4B, 2A v 3B, 1B v 4A, 2B v 3A. The winners are reseeded: the best remaining seed plays the worst in the semi-finals.</p>
      <div class="bracket">${col('Quarter-finals', [qf[0], qf[1]])}${col('Semi-final', [sf[0]])}${middle}${col('Semi-final', [sf[1]])}${col('Quarter-finals', [qf[2], qf[3]])}</div>
      <h3 class="wjc-rel-title">Relegation game</h3><div class="bracket wjc-rel">${col('Fifth in each group', [rel])}</div></div>`
  }

  private scheduleHtml(): string {
    const f = this.f(), w = f.save.wjc!
    const days = [...new Set(w.schedule.games.map((g) => g.date))].sort()
    return days.map((d) => `<div class="box"><h2>${dateLong(d)}</h2><div class="game-list">${w.schedule.games.filter((g) => g.date === d).map((g) => this.gameHtml(g)).join('')}</div></div>`).join('')
  }

  private rostersHtml(): string {
    const f = this.f(), w = f.save.wjc!
    const codes = Object.keys(w.schedule.teams)
    const show = codes.includes(this.rosterView) ? this.rosterView : w.user ?? codes[0]
    const t = f.wjcTeams.get(show), roles = t ? rolesOf(t) : []
    const players = (t?.players ?? []) as WjcPlayer[]
    const clubOf = (p: WjcPlayer) => (p.club ? f.name(p.club) : `${p.bio?.team ?? ''}${p.bio?.league ? ` (${p.bio.league})` : ''}`)
    return `<div class="box"><h2><select id="wjc-roster-pick">${codes.map((k) => `<option value="${k}"${k === show ? ' selected' : ''}>${esc(countryOf(k).name)}</option>`).join('')}</select></h2>
      ${table(['#', 'Pos', 'Player', 'Born', 'Plays for', 'Ovr'], players.map((p, i) => [`#${p.jersey.toString(16)}`, roles[i] === 'G' ? 'G' : esc(String(p.bio?.position ?? p.pref ?? roles[i])), esc(p.name), esc(String(p.bio?.born ?? '').slice(0, 4)), esc(clubOf(p)), `<b>${overallOfPlayer({ ...p, role: roles[i] }, this.game)}</b>`]), { cls: 'stats' })}</div>`
  }

  private finalHtml(): string {
    const w = this.f().save.wjc!
    if (!w.final) return ''
    const medal = ['Gold', 'Silver', 'Bronze']
    return `<div class="box"><h2>Final standings</h2>${table(['#', 'Country', ''], w.final.map((k, i) => [i + 1, countryTag(k), i < 3 ? medal[i] : k === w.relegated ? 'Relegated' : '']), { cls: 'stats', highlight: (i) => w.final![i] === w.user })}
      ${w.promoted ? `<p>Promoted for next year: ${countryTag(w.promoted)}.</p>` : ''}</div>`
  }

  private async action(act: string, id: number) {
    const f = this.f(), w = f.save.wjc!, g = f.wjcGame(id)!
    if (act === 'box') { const r = w.season.results[id]; if (r) { $('box-body').innerHTML = boxScoreHtml(f, r, { game: g, name: (k) => countryOf(k).name }); $<HTMLDialogElement>('box-dialog').showModal() } return }
    if (act === 'play') return this.act.play(g)
    if (act === 'watch') return this.act.watch(g)
    if (act === 'sim') {
      f.wjcSimulate([id], this.act.simSettings())
      while (advanceWjc(w)) { /* the next round */ }
      await this.act.save()
      this.act.refresh()
    }
  }
}

const ordinal = (n: number) => n + (['th', 'st', 'nd', 'rd'][(n % 100 - 20) % 10] || ['th', 'st', 'nd', 'rd'][n % 100] || 'th')
