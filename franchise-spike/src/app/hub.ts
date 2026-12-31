// The season hub: Today (your next game, today's games, advance day), Schedule, Stats, Lines and
// Settings. Every action saves the season.
import type { GameConfig } from '../../../NOSE4Web Source/src/core/games'
import type { ScheduledGame } from '../franchise/schedule'
import type { SimSettings } from '../franchise/season'
import type { Franchise } from './franchise'
import { renderLines } from './lines-editor'
import { TeamEditor } from './team-editor'
import { decodePng } from './player'
import { BannerMaker, SnesBannerMaker } from './banners'
import { ask, tell } from './ask'
import { poll } from '../franchise/rankings'
import { teamAxes } from './team-spider'
import { startPlayoffs, roundName, totalRounds, isEliminated, LEAGUE, roundFormat, seriesFormat, seriesState, playoffLabel, NEUTRAL_SITE, SERIES_FORMATS, type Playoffs, type Series } from '../franchise/playoffs'
import { renderHacksPage } from './hacks-page'
import { renderTeamsPage, renderDraftPage } from './teams-page'
import { renderPoolsPage } from './pools-page'
import { renderDevelopmentPage } from './development-page'
import { renderTradesPage } from './trades-page'
import { rollCpuTrades } from './trades'
import { expectedDepartures, type DeparturePlayer } from './departures'
import { renderSchedulePage, renderAlignmentPage, type ScheduleChoice } from './setup-pages'
import { playerAttr } from './player-hover'
import { teamGrades } from './team-spider'
import { gradeText, gradeStep } from '../franchise/grades'
import { GRADE_COLOURS } from './player-card'
import { WjcPage, type WjcActions } from './wjc-page'
import { IntlPage, type IntlActions } from './intl-page'
import { setupDay as intlSetupDay, nationName, type Intl } from '../franchise/intl'
import { renderOffseason } from './offseason-page'
import { renderNhlOffseason } from './nhl-offseason-page'
import { wjcSetupDay, countryOf } from '../franchise/wjc'
import { esc, dateLong, dateShort, resultFor, table, boxScoreHtml, mmss, sourceLabel } from './views'

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T

// College game notes: "Beanpot - Semi-Final" (a tournament's games are named "<name> semifinal",
// "<name> final", "<name> third place"); a round name as the note has it.
const collegeRound = (r: string) => ({ Semifinals: 'Semi-Final', Quarterfinals: 'Quarterfinal', 'First round': 'First Round', 'Second round': 'Second Round' } as Record<string, string>)[r] ?? r
export const eventLabel = (e: string) => e.replace(/ (semifinal|final|third place)$/, (_, r: string) => ` - ${({ semifinal: 'Semi-Final', final: 'Final', 'third place': 'Third Place' } as Record<string, string>)[r]}`)

const MCINTYRE_NOTE = 'McIntyre final eight: the two best-ranked first-round winners skip the second round, and the two best-ranked losers get another chance in it. First-round winners have home ice until the final.'
export type Tab = 'today' | 'schedule' | 'stats' | 'playoffs' | 'rankings' | 'team' | 'settings'
// The Settings tab's pages: League (League Settings, Controls, Season) and Team (the Team editor);
// Hacks (hacks-page.ts); while a season is being set up, Schedule and Alignment too (setup-pages.ts).
export type SettingsPage = 'league' | 'team' | 'hacks' | 'schedule' | 'alignment' | 'teams'

export interface HubActions {
  play(game: ScheduledGame): void          // the user's game, in the emulator
  playWjc(game: ScheduledGame): void       // a World Juniors game (the user's country's)
  watchWjc(game: ScheduledGame): void
  playIntl(t: Intl, game: ScheduledGame): void   // an international tournament's game (the user's country's)
  watchIntl(t: Intl, game: ScheduledGame): void
  watch(game: ScheduledGame): void         // anyone's game, CPU v CPU in the emulator
  simSettings(): SimSettings
  regulationSeconds(): number
  romBytes(): Uint8Array | null             // the base ROM, for drawing banners
  scheduleChoice(): ScheduleChoice           // set-up: the loaded schedule file, and whether to use it
  setScheduleChoice(useFile: boolean): void
  begin(userTeam: string): void             // set-up: Begin season (or Start the expansion draft)
  backToSetup(): void                        // the expansion draft: back to set-up (the draft undone)
  settingsChanged(): void                    // set-up: the alignment changed (the playoff rounds' names)
  realLeague(): Promise<void>                // between seasons: the real league's changes (real-league.ts)
  followRealLeague(on: boolean): Promise<void> // the switch: on makes them, off undoes them
}

export class Hub {
  tab: Tab = 'today'
  scheduleView: 'team' | 'league' = 'team'
  statsView: 'team' | 'league' = 'team'
  // Team Management (Sean 2026-11-25): Lines or Players, for the team picked (any team; the
  // user's by default). Stats > Team shows the same team.
  teamSub: 'lines' | 'players' | 'development' | 'departures' | 'school' | 'trades' = 'lines'
  viewTeam = ''
  private get shownTeam() { return this.f.byKey.has(this.viewTeam) ? this.viewTeam : this.f.user.key }
  private teamPicker(id: string) {
    const f = this.f, key = this.shownTeam
    return `<label class="team-pick">Team <select id="${id}">${[...f.refs].sort((a, b) => a.name.localeCompare(b.name)).map((r) =>
      `<option value="${esc(r.key)}"${r.key === key ? ' selected' : ''}>${esc(r.name)}${r.key === f.user.key ? ' (your team)' : ''}</option>`).join('')}</select></label>`
  }
  private teamManagement() {
    const f = this.f, el = $('page-manage'), key = this.shownTeam
    el.innerHTML = `<h2>Team Management</h2><div class="te-head">${this.teamPicker('tm-team')}</div><div class="toggle tm-tabs"><button data-tm="lines" class="${this.teamSub === 'lines' ? 'on' : ''}">Lines</button><button data-tm="players" class="${this.teamSub === 'players' ? 'on' : ''}">Players</button><button data-tm="development" class="${this.teamSub === 'development' ? 'on' : ''}">Player Development</button>${!f.isCollege ? `<button data-tm="trades" class="${this.teamSub === 'trades' ? 'on' : ''}">Trades</button>` : ''}${f.isCollege ? `<button data-tm="departures" class="${this.teamSub === 'departures' ? 'on' : ''}">Expected Departures</button><button data-tm="school" class="${this.teamSub === 'school' ? 'on' : ''}">School</button>` : ''}</div><div id="tm-body"></div>`
    el.querySelector<HTMLSelectElement>('#tm-team')!.addEventListener('change', (e) => { this.viewTeam = (e.target as HTMLSelectElement).value; this.teamManagement() })
    el.querySelectorAll<HTMLButtonElement>('[data-tm]').forEach((b) => b.addEventListener('click', () => { this.teamSub = b.dataset.tm as 'lines'; this.teamManagement() }))
    const body = $('tm-body')
    if ((this.teamSub === 'school' || this.teamSub === 'departures') && !f.isCollege) this.teamSub = 'lines'
    if (this.teamSub === 'trades' && f.isCollege) this.teamSub = 'lines'
    if (this.teamSub === 'trades') { renderTradesPage(body, f, this.game, (k) => this.teamTag(k), () => this.teamManagement(), () => this.save()); return }
    if (this.teamSub === 'departures') { body.innerHTML = this.departuresHtml(key); return }
    if (this.teamSub === 'school') { body.innerHTML = this.schoolHtml(key); return }
    if (this.teamSub === 'development') { renderDevelopmentPage(body, f, this.game, key, () => { void this.save(); this.teamManagement() }); return }
    if (this.teamSub === 'lines') renderLines(body, f, this.game, () => { void this.save(); this.teamManagement() }, key)
    else renderPoolsPage(body, f, this.game, (k) => this.teamTag(k), f.extra, key, () => this.teamManagement())
  }
  // Team Management > Expected Departures (college, Sean 2026-11-25; departures.ts).
  private departuresHtml(key: string): string {
    const d = expectedDepartures(this.f, this.game).get(key)!
    const cls = (x: DeparturePlayer) => ['Fr', 'So', 'Jr', 'Sr'][x.seasons] ?? 'Gr'
    const who = (x: DeparturePlayer) => `<td><b>${esc(x.name)}</b></td><td>${esc(x.pos)}</td><td>${cls(x)}</td><td>${x.age ?? '-'}</td><td>${x.ovr}</td>`
    const head = (extra: string) => `<thead><tr><th>Player</th><th>Pos</th><th>Class</th><th>Age</th><th>Ovr</th>${extra}</tr></thead>`
    const none = (text: string) => `<p class="note">${text}</p>`
    const grad = d.graduating.length ? `<table class="rank-table">${head('')}<tbody>${d.graduating.map((x) => `<tr>${who(x)}</tr>`).join('')}</tbody></table>` : none('Nobody is in his final season.')
    const pro = d.pro.length ? `<table class="rank-table">${head('<th class="num">Chance</th>')}<tbody>${d.pro.map((x) => `<tr>${who(x.player)}<td class="num">${x.chance}%</td></tr>`).join('')}</tbody></table>` : none('Nobody is likely to sign.')
    const tr = d.transfer.length ? `<table class="rank-table">${head('<th class="num">Chance</th><th>Reason</th>')}<tbody>${d.transfer.map((x) => `<tr>${who(x.player)}<td class="num">${x.chance}%</td><td>${esc(x.reason.why[0].toUpperCase() + x.reason.why.slice(1))} <span class="note">(${esc(x.reason.detail)}${x.others.length ? `; also ${x.others.map((o) => `${o.why} ${o.chance}%`).join(', ')}` : ''})</span></td></tr>`).join('')}</tbody></table>` : none('Nobody is likely to transfer.')
    return `<div class="box"><h3>Graduation</h3>${none('Players in their final season of eligibility, who may be going pro in something else.')}${grad}</div>
      <div class="box"><h3>Pro Signing</h3>${none('Players who are most likely to sign a pro contract once the season ends. Higher rated players are more likely to leave early, and older players are more likely to be offered contracts. Some players can be convinced to stay.')}${pro}</div>
      <div class="box"><h3>Transfer Risk</h3>${none('Players who may be looking to play for another school next season. Players may transfer for a variety of reasons, including playing time, pro opportunities or championship aspirations. You will have a chance to interact with them in the off-season.')}${tr}</div>`
  }

  // Team Management > School (college, Sean 2026-11-25): the school's grades, as recruits see them.
  private schoolHtml(key: string): string {
    const f = this.f, ref = f.byKey.get(key)!, e = (f.league.teams[ref.index] as { league?: import('../franchise/structure').TeamLeagueEntry }).league
    const s = e?.school, prestige = f.conferencePrestige(ref.conference)
    const axes = teamAxes(f.team(key), this.game), contender = axes.reduce((a, x) => a + x.value, 0) / axes.length
    const card = (label: string, value: number | undefined, note: string) => value === undefined
      ? `<div class="tg-card"><div class="tg-grade">-</div><div class="tg-name">${label}</div></div>`
      : `<div class="tg-card" title="${esc(note)}"><div class="tg-grade" style="background:${GRADE_COLOURS[gradeStep(value)]}">${gradeText(value)}</div><div class="tg-name">${label}</div></div>`
    const rivals = (ref.rivals ?? []).filter((k) => f.byKey.has(k))
    return `<div class="box"><h3>School</h3>
      <div class="team-grades school-grades">
        ${card('NHL Potential', s?.nhlPotential, 'How well it develops players for the NHL. Moves with the last 3 seasons once a save begins.')}
        ${card('Tradition', s?.tradition, 'Its history. Moves with the last 3 seasons once a save begins.')}
        ${card('Facilities', s?.facilities, 'Its rink and training facilities.')}
        ${card('Academics', s?.academics, 'The school itself.')}
        ${card('Conference', prestige, `${ref.conference}'s prestige, shared by its teams.`)}
        ${card('Contender', 8 + 84 * contender, 'The team as it plays now: its five team ratings together.')}
      </div>
      <p class="note">${e?.state ? `Home state: ${esc(e.state)}. ` : ''}Conference: ${esc(ref.conference)}.</p>
      ${rivals.length ? `<p>Rivals: ${rivals.map((k) => this.teamTag(k)).join(' ')}</p>` : ''}
      ${s ? '' : '<p class="note">This school has no grades yet.</p>'}</div>`
  }
  statsLeague: 'standings' | 'players' | 'rankings' = 'standings'   // Stats > League: standings, or player and goalie stats (Sean 2026-11-24)
  statsPhase: 'regular' | 'playoffs' | null = null
  leagueDate = ''
  private teamEditor: TeamEditor
  settingsPage: SettingsPage = 'league'

  // The World Juniors (Sean 2026-11-30): its own view, "View WJC" over the date.
  // The NHL's international tournaments (Sean 2026-12-15): the same, "View Olympics" (or Canada Cup ...).
  mode: 'club' | 'wjc' | 'intl' = 'club'
  wjc: WjcPage
  intl: IntlPage
  constructor(public f: Franchise, private game: GameConfig, private act: HubActions) {
    const wa: WjcActions = {
      play: (g) => act.playWjc(g), watch: (g) => act.watchWjc(g), simSettings: () => act.simSettings(),
      save: () => this.save(), refresh: () => this.show(), clubView: () => { this.mode = 'club'; this.show('today') },
    }
    this.wjc = new WjcPage($('page-wjc'), () => this.f, game, wa)
    const ia: IntlActions = {
      play: (t, g) => act.playIntl(t, g), watch: (t, g) => act.watchIntl(t, g), simSettings: () => act.simSettings(),
      save: () => this.save(), refresh: () => this.show(), clubView: () => { this.mode = 'club'; this.show('today') },
    }
    this.intl = new IntlPage($('page-intl'), () => this.f, game, ia)
    $('view-wjc').addEventListener('click', () => {
      this.mode = this.mode !== 'club' ? 'club' : this.intlShown() ? 'intl' : 'wjc'
      this.show(this.mode === 'club' ? 'today' : this.tab)
    })
    // (f can be swapped for another season later: openHub sets it.)
    document.querySelectorAll<HTMLButtonElement>('#hub-tabs button').forEach((b) => b.addEventListener('click', () => this.show(b.dataset.tab as Tab)))
    $('advance').addEventListener('click', () => this.advance())
    $('begin-season').addEventListener('click', () => act.begin(this.f.draft?.started ? this.f.save.userTeam : $<HTMLSelectElement>('setup-team').value))
    $('draft-back').addEventListener('click', () => act.backToSetup())
    $('setup-team').addEventListener('change', () => {
      this.f.save.userTeam = $<HTMLSelectElement>('setup-team').value
      void this.save(); this.header()
    })
    document.querySelectorAll<HTMLButtonElement>('#settings-tabs button').forEach((b) => b.addEventListener('click', () => {
      this.settingsPage = b.dataset.sub as SettingsPage; this.show('settings')
    }))
    this.teamEditor = new TeamEditor($('page-team'), () => this.f, game, () => act.romBytes(), decodePng, () => { void this.save(); this.header() })
    $('box-close').addEventListener('click', () => $<HTMLDialogElement>('box-dialog').close())
  }

  // Saving also rolls the computer teams' trades for the days gone by (trades.ts, Sean 2026-12-03).
  async save() { if (!this.f.isCollege && !this.f.tournament) rollCpuTrades(this.f, this.game); await this.f.persist() }

  // ------------------------------------------------------------------ team banners
  // Each team's menu banner from the league's pictures (the game's own look), or a lettered stand-in.
  private banners: { url(index: number): string } | null = null
  private bannerLeague: unknown = null
  private recs: Map<string, string> | null = null

  private bannerUrl(key: string): string {
    const f = this.f
    if (this.bannerLeague !== f.league) {
      const rom = this.act.romBytes()
      this.banners = null
      try { if (rom) this.banners = this.game.platform === 'snes' ? new SnesBannerMaker(rom, f.league) : new BannerMaker(rom, f.league) } catch { /* no banners */ }
      this.bannerLeague = f.league
    }
    const ref = f.byKey.get(key)
    return ref && this.banners ? this.banners.url(ref.index) : ''
  }

  // A W-L-T (or W-L-OTL) split such as home, away or the last 10, without the third number where
  // the season has neither ties nor overtime-loss points.
  private split(x: [number, number, number]): string {
    const t = this.f.tiedGames
    return (t.style === 'tie' || t.style === 'noOT' || t.loserPoint ? x : x.slice(0, 2)).join('-')
  }

  // A player's name, with his photo and ratings on hover (player-hover.ts).
  private who(team: string, name: string): string { return `<span class="who" ${playerAttr(team, name)}>${esc(name)}</span>` }

  private record(key: string): string {
    this.recs ??= new Map(this.f.standings().map((r) => [r.key, this.f.recordText(r)]))
    return this.recs.get(key) ?? ''
  }

  // A team as its banner, with its record in brackets if asked.
  teamTag(key: string, opts: { record?: boolean } = {}): string {
    const name = esc(this.f.name(key)), url = this.bannerUrl(key)
    const b = url ? `<img class="banner" src="${url}" alt="${name}" title="${name}">` : `<span class="banner banner-text" title="${name}">${name}</span>`
    return `<span class="team-tag" data-team="${esc(key)}">${b}${opts.record ? `<span class="rec">(${this.record(key)})</span>` : ''}</span>`
  }

  show(tab: Tab = this.tab) {
    const setup = this.f.settingUp
    const drafting = setup && !!this.f.draft?.started
    document.body.classList.toggle('setting-up', setup)
    document.body.classList.toggle('drafting', drafting)
    if (setup) tab = 'settings'
    else if (this.settingsPage === 'schedule' || this.settingsPage === 'alignment' || this.settingsPage === 'teams') this.settingsPage = 'league'
    // College: the Playoffs tab is Tournaments, and there's a Rankings tab (Sean 2026-11-24).
    const college = this.f.isCollege
    // Rankings live in Stats > League now (Sean 2026-11-25).
    if ((tab as string) === 'lines' || (tab as string) === 'players') { this.teamSub = tab as 'lines'; tab = 'team' }
    if (tab !== this.tab) this.viewTeam = ''   // the team pickers start on the user's team
    if (tab === 'rankings') { tab = 'stats'; if (college) { this.statsView = 'league'; this.statsLeague = 'rankings' } }
    if (!college && this.statsLeague === 'rankings') this.statsLeague = 'standings'
    document.querySelector<HTMLButtonElement>('#hub-tabs [data-tab="playoffs"]')!.textContent = college ? 'Tournaments' : 'Playoffs'
    // College: Settings > Expansion is Create-A-School (Sean 2026-12-10).
    document.querySelector<HTMLButtonElement>('#settings-tabs [data-sub="teams"]')!.textContent = college ? 'Create-A-School' : 'Expansion'
    document.querySelector<HTMLButtonElement>('#hub-tabs [data-tab="rankings"]')!.style.display = 'none'
    this.tab = tab
    this.recs = null
    // December 25 with the World Juniors waiting: its set-up first.
    if (!setup && this.f.wjcDue()) this.mode = 'wjc'
    if (!setup && this.f.intlDue()) this.mode = 'intl'
    // A tournament just over: its recap first, once (Sean 2026-12-15).
    const ended = this.f.intlCurrent()?.t
    if (!setup && ended?.status === 'done' && !ended.recapSeen) { this.mode = 'intl'; this.intl.tab = 'today' }
    const wj = this.f.save.wjc
    if (!setup && wj?.status === 'done' && wj.final && !wj.recapSeen && this.wjcShown()) { this.mode = 'wjc'; this.wjc.tab = 'today' }
    if (setup || (this.mode === 'wjc' && !this.wjcShown()) || (this.mode === 'intl' && !this.intlShown())) this.mode = 'club'
    // Tournaments mode (Sean 2026-12-21): the tournament is all there is.
    const tm = this.f.tournament
    if (tm && !setup) this.mode = tm.kind
    document.body.classList.toggle('tournament-mode', !!tm)
    const intlNow = !setup && this.intlShown()
    $('view-wjc').hidden = setup || !!tm || (!this.wjcShown() && !intlNow)
    $('view-wjc').textContent = this.mode !== 'club' ? `View ${this.f.isCollege ? 'NCAA' : this.f.fileLeague.extra?.league ?? 'NHL'}` : intlNow ? `View ${this.f.intlCurrent()!.event.short}` : 'View WJC'
    // Tournaments mode keeps the tab strip for its Start menu button alone (the CSS hides the rest).
    $('hub-tabs').hidden = this.mode !== 'club' && !tm
    if (this.mode !== 'club') {
      const page = this.mode === 'wjc' ? 'page-wjc' : 'page-intl'
      document.querySelectorAll<HTMLElement>('.hub-page').forEach((p) => { p.hidden = p.id !== page })
      this.header(); void (this.mode === 'wjc' ? this.wjc.render() : this.intl.render()); this.dayBar()
      return
    }
    document.querySelectorAll<HTMLButtonElement>('#hub-tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab))
    document.querySelectorAll<HTMLElement>('.hub-page').forEach((p) => { p.hidden = p.id !== `page-${tab === 'team' ? 'manage' : tab}` })
    this.header()
    if (tab === 'today') this.today()
    if (tab === 'schedule') this.schedule()
    if (tab === 'stats') this.stats()
    if (tab === 'playoffs') this.playoffsPage()
    if (tab === 'settings' && drafting) {
      const y = window.scrollY
      renderDraftPage($('page-draft'), {
        f: this.f, game: this.game, romBytes: () => this.act.romBytes(), teamTag: (k) => this.teamTag(k),
        changed: () => { this.recs = null; void this.save(); this.show('settings'); window.scrollTo(0, y) },
        editTeam: () => {},
      })
    } else if (tab === 'settings') {
      document.querySelectorAll<HTMLButtonElement>('#settings-tabs button').forEach((b) => b.classList.toggle('on', b.dataset.sub === this.settingsPage))
      $('settings-league').hidden = this.settingsPage !== 'league'
      $('page-team').hidden = this.settingsPage !== 'team'
      $('page-schedule-rules').hidden = this.settingsPage !== 'schedule'
      $('page-alignment').hidden = this.settingsPage !== 'alignment'
      $('page-hacks').hidden = this.settingsPage !== 'hacks'
      $('page-teams').hidden = this.settingsPage !== 'teams'
      if (this.settingsPage === 'teams') {
        const y = window.scrollY
        renderTeamsPage($('page-teams'), {
          f: this.f, game: this.game, romBytes: () => this.act.romBytes(), teamTag: (k) => this.teamTag(k),
          changed: () => { this.recs = null; void this.save(); this.act.settingsChanged(); this.show('settings'); window.scrollTo(0, y) },
          editTeam: (k) => { this.teamEditor.key = k; this.settingsPage = 'team'; this.show('settings'); window.scrollTo(0, 0) },
        })
      }
      if (this.settingsPage === 'hacks') {
        const y = window.scrollY
        renderHacksPage($('page-hacks'), {
          romBytes: () => this.act.romBytes(), hacks: () => this.f.save.hacks ?? { choices: {}, amounts: {} },
          setHacks: (h) => { this.f.save.hacks = h; void this.save(); this.act.settingsChanged(); this.show('settings'); window.scrollTo(0, y) },
          started: !this.f.settingUp, platform: this.game.platform === 'snes' ? 'snes' : 'genesis',
        })
      }
      if (this.settingsPage === 'team') this.teamEditor.render()
      if (this.settingsPage === 'schedule') renderSchedulePage($('page-schedule-rules'), this.f, this.act.scheduleChoice(), (useFile) => {
        if (useFile !== undefined) this.act.setScheduleChoice(useFile)
        void this.save(); this.show('settings')
      })
      if (this.settingsPage === 'alignment') renderAlignmentPage($('page-alignment'), this.f, (k) => this.teamTag(k), () => {
        this.recs = null; void this.save(); this.act.settingsChanged(); this.show('settings')
      })
    }
    if (tab === 'team') this.teamManagement()
    this.dayBar()
  }

  // "View Olympics" (...): from the tournament's set-up day to its last, unless skipped.
  private intlShown(): boolean { return this.f.intlCurrent() !== null }

  // "View WJC": from December 25 (its set-up) to the end of the tournament, unless skipped.
  private wjcShown(): boolean {
    const f = this.f, w = f.save.wjc
    if (f.wjcDue()) return true
    return !!w && w.status !== 'skipped' && f.today >= `${w.ends - 1}-12-25` && f.today <= `${w.ends}-01-05`
  }

  // ------------------------------------------------------------------ header and day bar
  private header() {
    const f = this.f, me = f.user
    if (f.tournament) {
      const t = f.tournament.kind === 'wjc' ? null : f.intlEvents()[0]
      const user = f.tournament.kind === 'wjc' ? f.save.wjc?.user : t?.user
      const country = user ? (f.tournament.kind === 'wjc' ? countryOf(user).name : nationName(user, t!.year)) : ''
      $('hub-team').innerHTML = `<div class="team-name">${esc(f.tournament.name)}</div>`
      $('hub-record').textContent = user ? `You manage ${country}` : ''
      $('hub-spider').innerHTML = ''
      $('hub-date').innerHTML = `<div>${esc(dateLong(f.today))}</div>`
      return
    }
    if (f.settingUp) {
      $('hub-team').innerHTML = this.teamTag(me.key)
      $('hub-record').textContent = `${f.name(me.key)} - ${me.division}`
      $('hub-spider').innerHTML = teamGrades(f.team(me.key), this.game)
      $('hub-date').textContent = f.draft?.started ? `The ${f.structure.season} ${f.isCollege ? 'portal' : 'expansion'} draft` : `Setting up the ${f.structure.season} season`
      return
    }
    const row = f.standings().find((r) => r.key === me.key)!
    const div = f.standings().filter((r) => r.division === me.division)
    const place = div.findIndex((r) => r.key === me.key) + 1
    const ord = (n: number) => n + (['th', 'st', 'nd', 'rd'][(n % 100 - 20) % 10] || ['th', 'st', 'nd', 'rd'][n % 100] || 'th')
    $('hub-team').innerHTML = this.teamTag(me.key)
    $('hub-spider').innerHTML = teamGrades(f.team(me.key), this.game)
    // Stacked (Sean 2026-12-03): the record over the standings place; the phase, round and date one per line.
    $('hub-record').innerHTML = `<div>${esc(f.recordText(row))}, ${row.pts} pts</div><div>${ord(place)} in the ${esc(me.division)}</div>${f.isCollege ? this.rankLines() : ''}`
    const po = f.playoffs
    const lines = po?.champion ? [`${f.name(po.champion)} win the championship`]
      : po && !po.error ? [f.isCollege ? 'National tournament' : 'Playoffs', roundName(po, po.rounds.length), dateLong(f.today)]
      : f.save.confTournaments ? ['Conference tournaments', dateLong(f.today)]
      : f.seasonOver() ? ['Season over'] : [dateLong(f.today)]
    $('hub-date').innerHTML = lines.map((l) => `<div>${esc(l)}</div>`).join('')
  }

  private dayBar() {
    const f = this.f
    if (f.settingUp) {
      const sel = $<HTMLSelectElement>('setup-team')
      sel.innerHTML = f.refs.slice().sort((a, b) => a.name.localeCompare(b.name)).map((r) => `<option value="${r.key}">${esc(r.name)}</option>`).join('')
      sel.value = f.user.key
      // Between seasons (Sean 2026-12-02): your team stays yours; the set-up can't be thrown away.
      const between = !!f.save.nextSeason
      sel.disabled = between
      $('discard-setup').hidden = between
      $('setup-intro').innerHTML = between
        ? `<h2>Set up the ${esc(f.structure.season)} season</h2><p class="note">Before the new season begins, you can change the league's rules, tied games and tournaments, add teams (${f.isCollege ? 'a portal draft' : 'an expansion draft'} or built rosters), change how the schedule is made and the league's alignment. Then click <b>Begin season</b>. Once it begins, the schedule and alignment are set.</p>`
        : `<h2>Set up your season</h2><p class="note">Check the league's rules, the teams, how the schedule is made and the league's alignment, then pick your team and click <b>Begin season</b>. Once the season begins, the schedule and alignment are set; rules and teams can still be changed.</p>`
      // The real league's changes between seasons (Sean 2026-12-15, real-league.ts).
      const real = between ? f.save.real : undefined
      if (real) {
        const list = real.follow && real.season === f.structure.season ? real.changes ?? [] : []
        $('setup-intro').insertAdjacentHTML('beforeend', `<div class="real-league"><label><input type="checkbox" id="real-follow"${real.follow ? ' checked' : ''}${f.draft?.started ? ' disabled' : ''}> Follow the real NHL's changes between seasons</label>
          <p class="note">${!real.follow ? 'Your league stays as it is: no new teams, moves, renames or realignment from the real NHL.'
            : real.season !== f.structure.season ? 'Looking up the real NHL\'s changes for this season...'
            : list.length ? `The real NHL's changes for ${esc(f.structure.season)}, made below (turn this off to undo them):` : `The real NHL didn't change its teams or alignment for ${esc(f.structure.season)}.`}</p>
          ${list.length ? `<ul>${list.map((c) => `<li>${esc(c)}</li>`).join('')}</ul>` : ''}</div>`)
        $<HTMLInputElement>('real-follow').addEventListener('change', (e) => { const box = e.target as HTMLInputElement; box.disabled = true; void this.act.followRealLeague(box.checked) })
      }
      const begin = $<HTMLButtonElement>('begin-season')
      if (f.draft?.started) {
        const clock = f.onTheClock()
        $('setup-note').textContent = !clock ? 'The draft is done.' : clock === f.draft.you ? `Your pick for the ${f.name(clock)}.` : `The ${f.name(clock)} are picking.`
        begin.textContent = 'Begin season'; begin.disabled = !!clock
      } else {
        $('setup-note').textContent = 'Every other team is run by the computer.'
        begin.textContent = f.draft ? `Start the ${f.isCollege ? 'portal' : 'expansion'} draft` : 'Begin season'; begin.disabled = false
      }
      return
    }
    const left = [...f.gamesOn(f.today).filter((g) => !f.result(g.id)), ...f.wjcGamesOn(f.today).filter((g) => !f.save.wjc!.season.results[g.id]), ...f.intlGamesOn(f.today).filter(({ t, g }) => !t.season.results[g.id])]
    const next = f.nextDate(f.today)
    const over = f.tournament && (f.tournament.kind === 'wjc' ? f.save.wjc?.status === 'done' : f.intlEvents()[0]?.status === 'done')
    $('day-left').textContent = over ? 'The tournament is over: see the Recap. Start menu takes you back.' : f.seasonOver() ? (f.isCollege ? 'The off-season: see Today.' : 'Every game has been played.')
      : left.length ? `${left.length} game${left.length > 1 ? 's' : ''} left today.` : 'All of today\'s games are done.'
    $<HTMLButtonElement>('advance').disabled = f.seasonOver() || (!next && !left.length)
    $('advance').textContent = next ? `Advance to ${dateShort(next)}` : f.regularSeasonOver() ? 'Advance' : 'Finish the day'
    if (f.wjcDue()) $('advance').textContent = 'Set up the World Juniors'
    const due = f.intlDue()
    if (due) $('advance').textContent = `Set up the ${due.name}`
  }

  private async advance() {
    const f = this.f
    // December 25: the World Juniors' set-up (start or skip it) before going on.
    if (f.wjcDue()) { this.mode = 'wjc'; this.show(); return }
    if (f.intlDue()) { this.mode = 'intl'; this.show(); return }
    const mine = f.gamesOn(f.today).find((g) => f.isUserGame(g) && !f.result(g.id))
    const wMine = f.wjcGamesOn(f.today).find((g) => f.isWjcUserGame(g) && !f.save.wjc!.season.results[g.id])
    let includeUser = false
    if (mine) {
      if (!await ask(`Your game (${f.name(mine.away)} at ${f.name(mine.home)}) hasn't been played. Sim it and advance?`, 'Sim it and advance')) return
      includeUser = true
    }
    if (wMine) {
      if (!await ask(`Your World Juniors game hasn't been played. Sim it and advance?`, 'Sim it and advance')) return
      includeUser = true
    }
    const iMine = f.intlGamesOn(f.today).find(({ t, g }) => f.isIntlUserGame(t, g) && !t.season.results[g.id])
    if (iMine) {
      if (!await ask(`Your ${iMine.t.short} game hasn't been played. Sim it and advance?`, 'Sim it and advance')) return
      includeUser = true
    }
    f.advanceDay(this.act.simSettings(), includeUser)
    await this.save()
    this.show(this.mode !== 'club' ? this.tab : 'today')
  }

  // Sims day by day until the user's next game is on the schedule (or the user is out, or the season's
  // over, or the World Juniors' set-up comes up). Today's games first.
  private async simWaiting() {
    const f = this.f, settings = this.act.simSettings()
    for (let n = 0; n < 120 && !f.nextUserGame() && !f.wjcDue() && !f.intlDue(); n++) {
      const day = f.today
      f.advanceDay(settings, false)
      if (f.today === day) break
    }
    // Then on to its day.
    if (f.nextUserGame() && !f.wjcDue() && !f.intlDue()) f.goToNextUserGame(settings)
    await this.save()
    this.show('today')
  }

  // ------------------------------------------------------------------ Today
  private today() {
    const f = this.f, el = $('page-today')
    // The NCAA off-season, once the national championship is decided (Sean 2026-12-02).
    if (f.isCollege && f.seasonOver()) {
      renderOffseason(el, { f, game: this.game, teamTag: (k) => this.teamTag(k), save: () => this.save(),
        refresh: () => { this.leagueDate = ''; if (this.f.settingUp) { this.settingsPage = 'league'; this.act.settingsChanged() } this.show('today') }, bracketHtml: (po) => this.bracketHtml(po, false, true), regulationSeconds: () => this.act.regulationSeconds() })
      return
    }
    // The NHL off-season, once the Stanley Cup is won (Sean 2026-12-04).
    if (!f.isCollege && f.seasonOver()) {
      renderNhlOffseason(el, { f, game: this.game, teamTag: (k) => this.teamTag(k), bracketHtml: (po) => this.bracketHtml(po, false, true), regulationSeconds: () => this.act.regulationSeconds(), save: () => this.save(), realLeague: () => this.act.realLeague(),
        refresh: () => { this.leagueDate = ''; if (this.f.settingUp) { this.settingsPage = 'league'; this.act.settingsChanged() } this.show('today') } })
      return
    }
    const next = f.nextUserGame()
    let html = ''
    if (next) {
      const home = next.home === f.user.key
      const opp = home ? next.away : next.home
      const later = next.date !== f.today
      html += `<div class="card next">
        <div><div class="note">Your next game${later ? '' : ' - today'}</div>
          <div class="big">${home ? 'vs' : 'at'} ${this.teamTag(opp, { record: true })}</div>
          <div class="note">${this.seriesNote(next) ? `${this.seriesNote(next)} - ` : ''}${dateLong(next.date)}</div></div>
        <div class="next-grades">${teamGrades(f.team(opp), this.game)}</div>
        <div class="buttons"><button class="primary" data-act="play" data-id="${next.id}">Play</button><button data-act="watch" data-id="${next.id}">Watch</button><button data-act="sim" data-id="${next.id}">Sim</button></div>
      </div>`
    } else {
      const po = f.playoffs
      // Out only once a series has gone against you (Sean 2026-12-03): a team that won its last one and
      // waits for its next opponent is still in.
      const out = po && !po.champion && isEliminated(po, f.user.key)
      const msg = po?.champion === f.user.key ? 'Champions! Your team won it all.'
        : po?.champion ? `The season is over: ${esc(f.name(po.champion))} won the championship.`
        : po && !po.rounds.flat().some((x) => x.teams.includes(f.user.key)) ? `Your team missed the ${f.isCollege ? 'national tournament' : 'playoffs'}.`
        : out ? `Your team is out of the ${f.isCollege ? 'national tournament' : 'playoffs'}.`
        : !po && f.save.confTournaments ? this.confTournamentNote()
        : po ? 'Your team is awaiting the results of other games.'
        : f.regularSeasonOver() ? 'Waiting for the next round.' : 'Your regular season is over.'
      // Waiting on other games (Sean 2026-12-03): sim ahead until your next game is set.
      const waiting = msg === 'Your team is awaiting the results of other games.'
      html += `<div class="card${waiting ? ' wait-card' : ''}"><div class="big">${msg}</div>${waiting ? '<button class="primary" data-act="sim-wait">Sim to your next game</button>' : ''}</div>`
    }

    // Trade offers to the user's team waiting on the Trades page (Sean 2026-12-10).
    const offers = (f.save.offers ?? []).filter((o) => o.expires >= f.today)
    if (offers.length) html += `<div class="card"><h3>Trade offers</h3><p>${offers.map((o) => this.teamTag(o.team)).join(' ')} ${offers.length > 1 ? 'have each' : 'has'} made you an offer.</p><div class="buttons"><button class="primary" data-act="offers">See offers</button></div></div>`

    // Trades around the league in the last week (Sean 2026-12-03).
    const weekAgo = (() => { const d = new Date(`${f.today}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - 7); return d.toISOString().slice(0, 10) })()
    const recent = (f.save.trades ?? []).filter((t) => t.date >= weekAgo).slice().reverse()
    if (recent.length) html += `<div class="card"><h3>Trades</h3><table class="rank-table"><tbody>${recent.map((t) => `<tr><td>${esc(dateShort(t.date))}</td><td>${this.teamTag(t.teams[0])} get ${esc(t.gave[1].join(', ') || 'nothing')}</td><td>${this.teamTag(t.teams[1])} get ${esc(t.gave[0].join(', ') || 'nothing')}</td></tr>`).join('')}</tbody></table></div>`

    // Today's games beside the last game day's.
    const games = f.gamesOn(f.today)
    const prev = f.dates().filter((d) => d < f.today).at(-1)
    html += `<div class="two days">
      <div class="box"><h2>Today - ${dateLong(f.today)}</h2>${games.length ? `<div class="game-list">${games.map((g) => this.gameCard(g)).join('')}</div>` : '<p class="note">No games today.</p>'}</div>
      <div class="box">${prev ? `<h2>${dateLong(prev)}</h2><div class="game-list">${f.gamesOn(prev).map((g) => this.gameCard(g)).join('')}</div>` : '<h2>Yesterday</h2><p class="note">The season starts today.</p>'}</div>
    </div>`

    // League leaders: the playoffs' once they've started.
    const po = f.playoffs && !f.playoffs.error ? f.playoffs : undefined
    const { skaters, goalies } = po ? f.playoffStats() : f.stats()
    const rows = f.standings()
    const teamGp = po ? this.playoffGamesPlayed() : new Map(rows.map((r) => [r.key, r.gp]))
    const svp = (g: { ga: number; sa: number }) => (g.sa ? ((g.sa - g.ga) / g.sa).toFixed(3) : '-')
    const per = this.act.regulationSeconds()
    const gaa = (g: { ga: number; toiSecs: number }) => (g.toiSecs ? (g.ga * per / g.toiSecs).toFixed(2) : '-')
    const topSk = skaters.slice(0, 10)
    const topG = goalies.filter((g) => g.sa > 0 && g.gp * 2 >= (teamGp.get(g.team) ?? 0))
      .sort((a, b) => (b.sa - b.ga) / b.sa - (a.sa - a.ga) / a.sa || b.sa - a.sa).slice(0, 10)
    html += `<div class="two leaders">
      <div class="box"><h2>${po ? 'Playoff scorers' : 'Top scorers'}</h2>${topSk.length ? table(['#', 'Skater', 'Team', 'GP', 'G', 'A', 'P'],
        topSk.map((x, i) => [i + 1, this.who(x.team, x.name), this.teamTag(x.team), x.gp, x.g, x.a, `<b>${x.pts}</b>`]), { cls: 'stats', highlight: (i) => topSk[i].team === f.user.key }) : '<p class="note">No games yet.</p>'}</div>
      <div class="box"><h2>${po ? 'Playoff goalies' : 'Top goalies'} <span class="note">by SV%, at least half their team's games</span></h2>${topG.length ? table(['#', 'Goalie', 'Team', 'GP', f.recordLabel(), 'SV%', 'GAA'],
        topG.map((x, i) => [i + 1, this.who(x.team, x.name), this.teamTag(x.team), x.gp, f.recordText(x), `<b>${svp(x)}</b>`, gaa(x)]), { cls: 'stats', highlight: (i) => topG[i].team === f.user.key }) : '<p class="note">No games yet.</p>'}</div>
    </div>`

    if (po) html += `<div class="box standings-card"><h2>Playoffs</h2>${this.bracketHtml(po)}</div>`
    else {
    // Standings: each conference's top 8.
      html += `<div class="box standings-card"><div><h2>Standings <span class="note">top 8 in each conference</span></h2><div class="two">${f.structure.conferences.map((c) => {
      const top = rows.filter((r) => r.conference === c.name).slice(0, 8)
      return `<div><h3>${esc(c.name)}</h3>${table(['#', 'Team', 'GP', f.recordLabel(), 'Pts', 'GF', 'GA', 'L10'],
        top.map((r, i) => [i + 1, this.teamTag(r.key), r.gp, f.recordText(r), `<b>${r.pts}</b>`, r.gf, r.ga, this.split(r.last10)]),
        { cls: 'stats', highlight: (i) => top[i].key === f.user.key })}</div>`
    }).join('')}</div></div></div>`
    }
    el.innerHTML = html
    this.wire(el)
  }

  // A game on Today: the matchup on one line, its status and buttons centred under it.
  private gameCard(g: ScheduledGame): string {
    const f = this.f, r = f.result(g.id), mine = f.isUserGame(g)
    const status = r ? `<span class="tag">${r.shootout ? 'Final/SO' : r.overtime ? 'Final/OT' : 'Final'} - ${sourceLabel(r)}</span>` : ''
    let buttons = ''
    if (r) buttons = `<button data-act="box" data-id="${g.id}">Box score</button>`
    else if (g.date > f.today) buttons = `<button data-skip="${g.date}">Skip ahead</button>`
    else if (g.date === f.today) {
      buttons = mine
        ? `<button class="primary" data-act="play" data-id="${g.id}">Play</button><button data-act="watch" data-id="${g.id}">Watch</button><button data-act="sim" data-id="${g.id}">Sim</button>`
        : `<button data-act="watch" data-id="${g.id}">Watch</button><button data-act="sim" data-id="${g.id}">Sim</button>`
    }
    return `<div class="game${mine ? ' mine' : ''}">
      <div class="matchup"><span class="score">${r ? r.away.goals : ''}</span>${this.teamTag(g.away, { record: true })}<span class="at">at</span>${this.teamTag(g.home, { record: true })}<span class="score">${r ? r.home.goals : ''}</span></div>
      <div class="game-foot">${this.seriesNote(g) ? `<span class="tag">${this.seriesNote(g)}</span>` : ''}${status}${buttons}</div>
    </div>`
  }

  private gameRow(g: ScheduledGame, opts: { date?: boolean } = {}): string {
    const f = this.f, r = f.result(g.id), mine = f.isUserGame(g)
    const away = this.teamTag(g.away, { record: true }), home = this.teamTag(g.home, { record: true })
    const score = r ? `<td class="score">${r.away.goals}</td><td>${away}</td><td class="at">at</td><td class="score">${r.home.goals}</td><td>${home}</td>`
      : `<td></td><td>${away}</td><td class="at">at</td><td></td><td>${home}</td>`
    const status = r ? `<span class="tag">${r.shootout ? 'Final/SO' : r.overtime ? 'Final/OT' : 'Final'} - ${sourceLabel(r)}</span>` : ''
    let buttons = ''
    if (r) buttons = `<button data-act="box" data-id="${g.id}">Box score</button>`
    else if (g.date > f.today) buttons = `<button data-skip="${g.date}">Skip ahead</button>`
    else if (g.date === f.today) {
      buttons = mine
        ? `<button class="primary" data-act="play" data-id="${g.id}">Play</button><button data-act="watch" data-id="${g.id}">Watch</button><button data-act="sim" data-id="${g.id}">Sim</button>`
        : `<button data-act="watch" data-id="${g.id}">Watch</button><button data-act="sim" data-id="${g.id}">Sim</button>`
    }
    // The result's status goes on a line of its own under the game, to keep the row narrow.
    const cls = [mine ? 'mine' : '', r ? 'has-sub' : ''].join(' ').trim()
    return `<tr class="${cls}">${opts.date ? `<td class="note">${dateShort(g.date)}</td>` : ''}${score}<td class="buttons">${buttons}</td></tr>`
      + (r ? `<tr class="sub${mine ? ' mine' : ''}">${opts.date ? '<td></td>' : ''}<td></td><td colspan="4">${status}</td><td></td></tr>` : '')
  }

  private wire(el: HTMLElement) {
    el.querySelectorAll<HTMLButtonElement>('button[data-act]').forEach((b) => b.addEventListener('click', () => this.action(b.dataset.act!, Number(b.dataset.id))))
    el.querySelectorAll<HTMLButtonElement>('button[data-skip]').forEach((b) => b.addEventListener('click', () => this.skipAhead(b.dataset.skip!)))
  }

  private async action(act: string, id: number) {
    if (act === 'sim-wait') return this.simWaiting()
    if (act === 'offers') { this.teamSub = 'trades'; return this.show('team') }
    const f = this.f, g = f.game(id)!
    if (act === 'box') return this.box(id)
    if (act === 'play' || ((act === 'sim' || act === 'watch') && f.isUserGame(g))) {
      // The user's next game: first everything before its day.
      if (g.date !== f.today) {
        // Stopped short on December 25 for the World Juniors' set-up: that first.
        if (!f.goToNextUserGame(this.act.simSettings())) { await this.save(); this.show(); return }
      } else f.simBefore(g.date, this.act.simSettings())
      await this.save()
      if (act === 'play') return this.act.play(g)
    }
    if (act === 'watch') return this.act.watch(g)
    if (act === 'sim') {
      f.simulate([id], this.act.simSettings())
      await this.save()
      this.show()
      this.box(id)
    }
  }

  box(id: number) {
    const r = this.f.result(id)
    if (!r) return
    $('box-body').innerHTML = boxScoreHtml(this.f, r)
    $<HTMLDialogElement>('box-dialog').showModal()
  }

  // ------------------------------------------------------------------ Schedule
  scheduleMonth = ''

  private schedule() {
    const f = this.f, el = $('page-schedule')
    const toggle = `<div class="toggle"><button data-view="team" class="${this.scheduleView === 'team' ? 'on' : ''}">${esc(f.user.name)}</button><button data-view="league" class="${this.scheduleView === 'league' ? 'on' : ''}">League</button></div>`
    const dates = f.dates()
    const months = [...new Set(dates.map((d) => d.slice(0, 7)))]
    const monthOf = (d: string) => d.slice(0, 7)
    if (this.scheduleView === 'league') {
      if (!this.leagueDate || !dates.includes(this.leagueDate)) this.leagueDate = f.seasonOver() ? dates.at(-1)! : f.today
      this.scheduleMonth = monthOf(this.leagueDate)
    } else if (!months.includes(this.scheduleMonth)) {
      this.scheduleMonth = monthOf(f.seasonOver() ? dates.at(-1)! : f.today)
    }
    const mi = months.indexOf(this.scheduleMonth)
    const monthName = (m: string) => new Date(m + '-15T12:00:00Z').toLocaleDateString('en-US', { month: 'long', timeZone: 'UTC' })
    const monthBar = `<div class="monthbar"><button data-month="${months[mi - 1] ?? ''}" ${mi <= 0 ? 'disabled' : ''}>&lt;</button>${
      months.map((m) => `<button data-month="${m}" class="${m === this.scheduleMonth ? 'on' : ''}">${monthName(m)}</button>`).join('')
    }<button data-month="${months[mi + 1] ?? ''}" ${mi >= months.length - 1 ? 'disabled' : ''}>&gt;</button></div>`

    let body = ''
    if (this.scheduleView === 'team') {
      const key = f.user.key
      const all = f.teamGames(key)
      const next = f.nextUserGame()
      const rows = all.map((g, i) => ({ g, n: i + 1 })).filter(({ g }) => monthOf(g.date) === this.scheduleMonth)
      body = `<table class="games schedule">
        <thead><tr><th>#</th><th>Date</th><th>Opponent</th><th>Result</th><th></th></tr></thead><tbody>${rows.map(({ g, n }) => {
        const r = f.result(g.id), home = g.home === key, opp = home ? g.away : g.home
        const res = r ? resultFor(r, key) : null
        return `<tr class="${next?.id === g.id ? 'mine' : ''}"><td>${n}</td><td>${dateShort(g.date)}</td><td>${g.site ? 'vs' : home ? 'vs' : 'at'} ${this.teamTag(opp, { record: true })}${this.seriesNote(g) ? ` <span class="note">${this.seriesNote(g)}</span>` : ''}</td>
          <td>${res ? `<span class="res ${res.kind}">${res.text}</span> <span class="note">${sourceLabel(r!)}</span>` : next?.id === g.id ? '<b>Next</b>' : ''}</td>
          <td class="buttons">${this.rowButtons(g)}</td></tr>`
      }).join('')}</tbody></table>`
    } else {
      const inMonth = dates.filter((d) => monthOf(d) === this.scheduleMonth)
      const i = dates.indexOf(this.leagueDate)
      body = `<div class="datebar"><button data-day="${dates[i - 1] ?? ''}" ${i <= 0 ? 'disabled' : ''}>&lt;</button>
        <select id="sched-date">${inMonth.map((d) => `<option value="${d}" ${d === this.leagueDate ? 'selected' : ''}>${dateShort(d)}${d === f.today ? ' (today)' : ''}</option>`).join('')}</select>
        <button data-day="${dates[i + 1] ?? ''}" ${i >= dates.length - 1 ? 'disabled' : ''}>&gt;</button>
        <button data-day="${f.today}">Today</button>
        ${this.leagueDate > f.today && !f.seasonOver() ? `<button data-skip="${this.leagueDate}">Skip ahead to ${dateShort(this.leagueDate)}</button>` : ''}</div>
        <table class="games">${f.gamesOn(this.leagueDate).map((g) => this.gameRow(g)).join('')}</table>`
    }
    el.innerHTML = `<h2>Schedule</h2>${toggle}${monthBar}<div class="box">${body}</div>`
    el.querySelectorAll<HTMLButtonElement>('.toggle button').forEach((b) => b.addEventListener('click', () => { this.scheduleView = b.dataset.view as 'team'; this.schedule() }))
    el.querySelectorAll<HTMLButtonElement>('[data-month]').forEach((b) => b.addEventListener('click', () => {
      const m = b.dataset.month!
      if (!m) return
      this.scheduleMonth = m
      // In the league view a month opens on its first game day (or today, in this month).
      if (this.scheduleView === 'league') this.leagueDate = monthOf(f.today) === m ? f.today : dates.find((d) => monthOf(d) === m)!
      this.schedule()
    }))
    el.querySelectorAll<HTMLButtonElement>('[data-day]').forEach((b) => b.addEventListener('click', () => {
      if (b.dataset.day) { this.leagueDate = b.dataset.day; this.schedule() }
    }))
    el.querySelector<HTMLSelectElement>('#sched-date')?.addEventListener('change', (e) => { this.leagueDate = (e.target as HTMLSelectElement).value; this.schedule() })
    this.wire(el)
  }

  // Box score for a result; Skip ahead for a game on a later day.
  private rowButtons(g: ScheduledGame): string {
    const f = this.f
    if (f.result(g.id)) return `<button data-act="box" data-id="${g.id}">Box score</button>`
    if (g.date > f.today) return `<button data-skip="${g.date}">Skip ahead</button>`
    return ''
  }

  // Each conference's standings, for the skip-ahead window; `moved` teams are lit up.
  private skipStandings(moved: Set<string>): string {
    const f = this.f, rows = f.standings()
    return f.structure.conferences.map((c) => {
      const conf = rows.filter((r) => r.conference === c.name)
      return `<div><h3>${esc(c.name)}</h3><table class="stats skip-table"><thead><tr><th>#</th><th>Team</th><th>GP</th><th>${f.recordLabel()}</th><th>Pts</th></tr></thead><tbody>${
        conf.map((r, i) => `<tr class="${[r.key === f.user.key ? 'mine' : '', moved.has(r.key) ? 'moved' : ''].join(' ').trim()}"><td>${i + 1}</td><td>${this.teamTag(r.key)}</td><td>${r.gp}</td><td>${f.recordText(r)}</td><td><b>${r.pts}</b></td></tr>`).join('')
      }</tbody></table></div>`
    }).join('')
  }

  // ------------------------------------------------------------------ Skip ahead
  // Sims every game before `date`, a day at a time, showing each result as it comes; the season
  // then stands on `date`. Stop ends it after the day being shown.
  private async skipAhead(date: string) {
    try { await this.skipAheadTo(date) } catch (e) {
      console.error(e)
      $<HTMLDialogElement>('skip-dialog').close()
      await tell(`Skip ahead stopped: ${(e as Error).message}`)
      await this.save(); this.show()
    }
  }

  private async skipAheadTo(date: string) {
    const f = this.f, settings = this.act.simSettings()
    // The World Juniors' set-up on December 25 stops the skip (Sean 2026-12-02): it opens there.
    const setup = wjcSetupDay(f.wjcEnds)
    if (f.wjcWaiting() && f.today < setup && date > setup) date = setup
    // So does an international tournament's (Sean 2026-12-15).
    for (const slot of ['pre', 'mid'] as const) { const e = f.intlWaiting(slot), d = e && intlSetupDay(e); if (d && f.today < d && date > d) date = d }
    const todo = f.schedule.games.filter((g) => g.date < date && !f.result(g.id))
    const mine = todo.filter((g) => f.isUserGame(g)).length
    // Asked every time: the games before the day are simmed (the user's too, if any).
    if (todo.length && !await ask(`Skip ahead to ${dateLong(date)}? The ${todo.length} game${todo.length > 1 ? 's' : ''} before it will be simmed${mine ? `, ${mine === 1 ? 'one' : mine} of them yours` : ''}.`, 'Skip ahead')) return
    const dlg = $<HTMLDialogElement>('skip-dialog'), log = $('skip-log'), status = $('skip-status')
    const stopBtn = $<HTMLButtonElement>('skip-stop'), fastBtn = $<HTMLButtonElement>('skip-fast'), doneBtn = $<HTMLButtonElement>('skip-done')
    let stop = false, fast = false
    stopBtn.onclick = () => { stop = true; stopBtn.disabled = true }
    fastBtn.onclick = () => { fast = true; fastBtn.disabled = true }
    $('skip-title').textContent = `Skipping ahead to ${dateLong(date)}`
    log.innerHTML = ''
    const table = $('skip-standings')
    table.innerHTML = this.skipStandings(new Set())
    stopBtn.disabled = fastBtn.disabled = false; stopBtn.hidden = fastBtn.hidden = false; doneBtn.hidden = true
    dlg.showModal()
    const pause = (ms: number) => new Promise((r) => setTimeout(r, fast ? 0 : ms))
    // A day at a time, found as we go: in the playoffs each series' next game appears as the last ends.
    let shown = 0
    const nextDay = () => f.schedule.games.filter((g) => g.date < date && !f.result(g.id)).map((g) => g.date).sort()[0]
    for (let day = nextDay(); day; day = nextDay()) {
      if (stop) break
      const games = f.gamesOn(day).filter((g) => !f.result(g.id))
      f.intlSimBefore(day, settings, true)
      f.simulate(games.map((g) => g.id), settings)
      const section = document.createElement('div')
      section.innerHTML = `<h3>${dateLong(day)}</h3><table class="games"></table>`
      log.appendChild(section)
      const tbl = section.querySelector('table')!
      // The user's game first, then the rest.
      for (const g of [...games].sort((a, b) => Number(f.isUserGame(b)) - Number(f.isUserGame(a)))) {
        const r = f.result(g.id)!
        const tr = document.createElement('tr')
        if (f.isUserGame(g)) tr.className = 'mine'
        tr.innerHTML = `<td class="score">${r.away.goals}</td><td>${this.teamTag(g.away)}</td><td class="at">at</td><td class="score">${r.home.goals}</td><td>${this.teamTag(g.home)}</td><td><span class="tag">${r.shootout ? 'Final/SO' : r.overtime ? 'Final/OT' : 'Final'}</span></td>`
        tbl.appendChild(tr)
        shown++
        if (!fast) { log.scrollTop = log.scrollHeight; table.innerHTML = this.skipStandings(new Set([g.home, g.away])) }
        status.textContent = shown <= todo.length ? `${shown} of ${todo.length} games` : `${shown} games`
        await pause(f.isUserGame(g) ? 450 : 90)
      }
      f.save.currentDate = f.nextDate(day) ?? day
      await pause(150)
    }
    if (!stop) { f.intlSimBefore(date, settings); f.save.currentDate = date }
    table.innerHTML = this.skipStandings(new Set())
    await this.save()
    log.scrollTop = log.scrollHeight
    status.textContent = stop ? `Stopped: ${shown} games simmed. Today is ${dateLong(f.today)}.` : `Done: ${shown} games simmed. Today is ${dateLong(f.today)}.`
    stopBtn.hidden = fastBtn.hidden = true; doneBtn.hidden = false
    doneBtn.onclick = () => { dlg.close(); this.show('today') }
    dlg.onclose = () => this.show()
  }

  // During the conference tournaments: where your team stands in its own.
  private confTournamentNote(): string {
    const f = this.f, me = f.user, po = f.save.confTournaments?.[me.conference]
    const wait = "The national tournament's field is picked when every conference tournament is over."
    if (!po || po.error) return `Your conference has no tournament. ${wait}`
    const mine = po.rounds.flat().filter((s) => s.teams.includes(me.key))
    if (!mine.length) return `Your team didn't make the ${esc(me.conference)} tournament. ${wait}`
    if (po.champion === me.key) return `${esc(me.conference)} champions! ${wait}`
    if (isEliminated(po, me.key)) return `Your team is out of the ${esc(me.conference)} tournament. ${wait}`
    return 'Your team is awaiting the results of other games.'
  }

  // "Game 3 · BOS leads 2–0" for a playoff game (with its conference tournament, in college).
  seriesNote(g: ScheduledGame): string {
    // College: a tournament's round, a neutral site.
    const at = g.site ? ` - at ${esc(g.site)}` : ''
    const found = g.type === 'playoff' ? this.f.seriesOf(g.id) : undefined
    // Two rivals (Team Management > School) without an event of their own: a rivalry game (Sean 2026-11-25).
    const rivals = !g.event && (this.f.byKey.get(g.home)?.rivals?.includes(g.away) || this.f.byKey.get(g.away)?.rivals?.includes(g.home))
    const event = g.event ? eventLabel(g.event) : rivals ? 'Rivalry game' : ''
    if (!found) return event || g.site ? [event, g.site ? `at ${g.site}` : ''].filter((x): x is string => !!x).map(esc).join(' - ') : ''
    if (this.f.isCollege) {
      // "Hockey East Tournament - Quarterfinal", "National Tournament - Semi-Final" (and the series
      // standing when it's more than one game).
      const po = found.conf ? this.f.save.confTournaments?.[found.conf] : this.f.playoffs
      const round = po ? collegeRound(roundName(po, found.series.round)) : ''
      const state = seriesFormat(found.series) === 'single' ? '' : ` - ${this.seriesState(found.series, g)}`
      return `${found.conf ? `${esc(found.conf)} Tournament` : 'National Tournament'}${round ? ` - ${round}` : ''}${state}${at}`
    }
    return this.seriesState(found.series, g) + at
  }
  private seriesState(s: Series, g: ScheduledGame): string {
    const fmt = seriesFormat(s), n = s.games.indexOf(g.id) + 1
    if (fmt === 'single') return 'Single game'
    // The series as it stood before this game.
    const before = seriesState({ ...s, games: s.games.slice(0, n - 1), winner: undefined }, this.f.scoreOf).score
    const [a, b] = before
    if (fmt === 'aggregate') {
      if (n === 1) return 'Game 1 of 2 (aggregate)'
      return `Game 2 of 2 - ${a === b ? `level ${a}-${b}` : a > b ? `${s.teams[0]} up ${a}-${b}` : `${s.teams[1]} up ${b}-${a}`} on aggregate`
    }
    const state = a === b ? (a ? `tied ${a}-${b}` : '') : a > b ? `${s.teams[0]} leads ${a}-${b}` : `${s.teams[1]} leads ${b}-${a}`
    return `Game ${n}${state ? ` - ${state}` : ''}`
  }

  // Playoff games played by each team so far.
  private playoffGamesPlayed(): Map<string, number> {
    const m = new Map<string, number>()
    for (const g of this.f.schedule.games) if (g.type === 'playoff' && this.f.result(g.id)) for (const k of [g.home, g.away]) m.set(k, (m.get(k) ?? 0) + 1)
    return m
  }

  // ------------------------------------------------------------------ Playoffs
  private tourSub: 'inseason' | 'conference' | 'national' = 'national'
  private playoffsPage() {
    const el = $('page-playoffs'), f = this.f
    if (!(f.isCollege && f.collegeRules)) { el.innerHTML = this.postseasonHtml(); return }
    // College (Sean 2026-11-24): Tournaments, in three: in-season, conference, national.
    const tabs: [typeof this.tourSub, string][] = [['inseason', 'In-Season Tournaments'], ['conference', 'Conference Playoffs'], ['national', 'National Tournament']]
    const body = this.tourSub === 'inseason' ? this.inSeasonHtml() : this.tourSub === 'conference' ? this.conferenceHtml() : this.nationalHtml()
    el.innerHTML = `<h2>Tournaments</h2><div class="toggle tour-tabs">${tabs.map(([k, t]) => `<button data-tour="${k}" class="${this.tourSub === k ? 'on' : ''}">${t}</button>`).join('')}</div>${body}`
    el.querySelectorAll<HTMLButtonElement>('[data-tour]').forEach((b) => b.addEventListener('click', () => { this.tourSub = b.dataset.tour as typeof this.tourSub; this.playoffsPage() }))
  }

  // In-season tournaments: each one's games (from the schedule, by event name), results and champion.
  private inSeasonHtml(): string {
    const f = this.f
    const byName = new Map<string, ScheduledGame[]>()
    for (const g of f.schedule.games) {
      const m = g.event?.match(/^(.*) (semifinal|final|third place)$/)
      if (m) byName.set(m[1], [...(byName.get(m[1]) ?? []), g])
    }
    const pending = (f.schedule.pending ?? []) as { date: string; event: string; pick: string; site?: string; hostRink?: string }[]
    for (const p of pending) { const m = p.event.match(/^(.*) (final|third place)$/); if (m && !byName.has(m[1])) byName.set(m[1], []) }
    if (!byName.size) return `<div class="box"><p class="note">No in-season tournaments this season.${f.save.useScheduleFile ? " (FHM's schedule file has none marked.)" : ' They are set under Settings > Schedule while setting up a season.'}</p></div>`
    // Drawn as a bracket like the conference tournaments' (Sean 2026-11-25): the semifinals, then
    // the final with the third-place game under it.
    const empty = '<div class="series tbd"><div class="sr"><span class="seed"></span>-</div><div class="sr"><span class="seed"></span>-</div></div>'
    const box = (g?: ScheduledGame) => {
      if (!g) return empty
      const r = f.result(g.id)
      const won = r ? (r.home.goals > r.away.goals ? r.home.key : r.away.key) : ''
      const row = (k: string, goals?: number) => `<div class="sr${r ? (won === k ? ' won' : ' lost') : ''}${k === f.user.key ? ' mine' : ''}"><span class="seed"></span>${this.teamTag(k)}<b class="wins">${goals ?? ''}</b></div>`
      const how = r?.shootout ? 'SO' : r?.overtime ? 'OT' : ''
      return `<div class="series">${row(g.away, r?.away.goals)}${row(g.home, r?.home.goals)}${how ? `<div class="sr note">${how}</div>` : ''}</div>`
    }
    const head = (title: string, date?: string, site?: string) => `<h4>${title}<span class="rf">${date ? dateShort(date) : ''}${site ? ` - ${esc(site)}` : ''}</span></h4>`
    return [...byName].map(([name, games]) => {
      const of = (what: string) => games.filter((g) => g.event === `${name} ${what}`).sort((a, b) => a.date.localeCompare(b.date))
      const later = (what: string) => pending.find((p) => p.event === `${name} ${what}`)
      const semis = of('semifinal'), final = of('final')[0], third = of('third place')[0]
      const pf = later('final'), pt = later('third place')
      const where = (g?: ScheduledGame, p?: (typeof pending)[number]) => g?.site ?? p?.site ?? p?.hostRink
      const fr = final && f.result(final.id)
      const champ = fr ? (fr.home.goals > fr.away.goals ? fr.home.key : fr.away.key) : ''
      const semiCol = `<div class="round">${head('Semifinals', semis[0]?.date, where(semis[0]))}${box(semis[0])}${box(semis[1])}</div>`
      // Left to right: the semifinals, the third-place game, the final, the champion (Sean 2026-11-25).
      const thirdCol = third || pt ? `<div class="round final">${head('Third place', third?.date ?? pt?.date, where(third, pt))}${box(third)}</div>` : ''
      const finalCol = `<div class="round final">${head('Final', final?.date ?? pf?.date, where(final, pf))}${box(final)}</div>`
      const champCol = champ ? `<div class="round final"><h4>Champion<span class="rf">&nbsp;</span></h4><div class="series champ"><div class="sr won">${this.teamTag(champ)}</div></div></div>` : ''
      return `<div class="box"><h3>${esc(name)}</h3><div class="bracket">${semiCol}${thirdCol}${finalCol}${champCol}</div></div>`
    }).join('')
  }
  // The playoffs (or, in college, the conference tournaments and the national tournament), as
  // they stand or as they would if they started today.
  private postseasonHtml(): string {
    const f = this.f
    if (f.isCollege && f.collegeRules) return this.collegePostseasonHtml()
    let po: Playoffs | undefined = f.playoffs, preview = false
    if (!po) { po = { ...startPlayoffs(f.standings(), f.structure, f.playoffRules.format, f.playoffRules.reseed, f.playoffRules.rounds, f.playoffRules.teams, f.playoffRules.mcintyre), sites: f.playoffRules.sites }; preview = true }
    const head = `<h2>Playoffs</h2><p class="note">${esc(playoffLabel(po.format, po.teams))}${po.reseed ? ', re-seeded each round' : ''}. ${po.mcintyre ? MCINTYRE_NOTE : 'Home ice to the better regular season.'}${
      preview ? ' The format and number of teams can be changed in Settings > League until the playoffs start.' : ''}</p>`
    if (po.error) return `${head}<div class="box"><p>These playoffs can't be held with this league: ${esc(po.error)} Pick another format in Settings.</p></div>`
    return `${head}<div class="box">${preview ? '<h3>If the playoffs started today</h3>' : ''}${this.bracketHtml(po, preview)}</div>`
  }
  private collegePostseasonHtml(): string {
    return `${this.conferenceHtml()}${this.nationalHtml()}`
  }
  private conferenceHtml(): string {
    const f = this.f
    const rounds = (r: string[]) => r.map((k) => SERIES_FORMATS.find((x) => x.key === k)?.label.toLowerCase() ?? k)
    const confs = f.conferenceTournaments()
    const boxes = confs.map(({ name, size, t }) => {
      const bid = t.autoBid ? (t.on ? 'Its champion gets an auto-bid.' : 'No tournament: its regular-season champion gets an auto-bid.') : 'No auto-bid.'
      if (!t.on) return `<div class="box"><h3>${esc(name)}</h3><p class="note">${bid}</p></div>`
      let po = f.save.confTournaments?.[name], preview = false
      if (!po) { po = { ...startPlayoffs(f.conferenceStandings(name), f.structure, 'league16', t.reseed, t.rounds, t.teams, t.mcintyre), sites: t.sites }; preview = true }
      const n = Math.max(1, totalRounds(po))
      const what = `${t.teams === size ? `All ${size} teams` : `Top ${t.teams} of ${size}`} by conference record${t.mcintyre ? ', a McIntyre final eight' : t.reseed ? ', re-seeded each round' : ''}; ${rounds(t.rounds.slice(0, n)).map((r, i) => `${r}${typeof t.sites?.[i] === 'string' ? ` at ${esc(t.sites[i] || NEUTRAL_SITE)}` : ''}`).join(', then ')}. ${bid}`
      return `<div class="box"><h3>${esc(name)} tournament</h3><p class="note">${what}</p>
        ${po.error ? `<p class="error">${esc(po.error)}</p>` : `${preview ? '<h4>If it started today</h4>' : ''}${this.bracketHtml(po, preview)}`}</div>`
    }).join('')
    return `<p class="note">Each conference's tournament after the regular season; a champion with an auto-bid goes to the National Tournament. Set under Settings > Schedule while setting up a season.</p>${boxes}`
  }
  // The national tournament (Sean 2026-11-24): the auto-bids, then the best by KRACH to fill it,
  // seeded 1-N by KRACH; and the first four out.
  private nationalHtml(): string {
    const f = this.f
    let po = f.playoffs, preview = false
    const field = f.nationalField()
    if (!po) {
      po = startPlayoffs(field.rows, f.structure, 'league16', f.playoffRules.reseed, f.playoffRules.rounds, field.rows.length, f.playoffRules.mcintyre)
      po.bids = field.bids.map((b) => b.key); po.sites = f.playoffRules.sites; preview = true
      if (f.playoffRules.clarkson) po.clarkson = field.byes
    }
    const nBids = po.bids?.length ?? 0
    const national = `<div class="box"><h3>National tournament</h3>
      <p class="note">${po.rounds[0] ? `${po.teams ?? field.rows.length} teams` : ''}: ${nBids} auto-bid${nBids === 1 ? '' : 's'} (marked *), the rest the best by KRACH (Stats > League > Rankings), and the field ranked 1-${po.teams ?? field.rows.length} by KRACH, kept apart by conference${po.mcintyre ? `. ${MCINTYRE_NOTE}` : ": in each quarter of the bracket, its region, the field's top four are the 1 seeds, the next four the 2 seeds, and so on."}${po.clarkson ? ` Clarkson rule: ${po.clarkson.length ? `${po.clarkson.map((k) => esc(f.name(k))).join(', ')} won both ${po.clarkson.length > 1 ? 'their conferences\'' : 'its conference\'s'} regular season and tournament and ${po.clarkson.length > 1 ? 'have' : 'has'} a first-round bye.` : 'a team that wins both its conference\'s regular season and its tournament gets a first-round bye.'}` : ''} Its size and each round's games are under Settings > League.${field.cut.length && preview ? ` More auto-bids than places: ${field.cut.map((k) => esc(f.name(k))).join(', ')} would miss out.` : ''}</p>
      ${po.error ? `<p class="error">${esc(po.error)}</p>` : `${preview ? `<h4>${f.save.confTournaments ? 'Once the conference tournaments are over' : 'If it started today'}</h4>` : ''}${this.bracketHtml(po, preview, true)}`}</div>`
    // The first four out: as the field stands now, or as it was picked.
    const k = f.krach(), place = new Map(k.map((x, i) => [x.key, i + 1]))
    const inField = new Set(po.rounds[0]?.flatMap((s) => s.teams) ?? field.rows.map((r) => r.key))
    const out = preview ? field.out : k.filter((x) => !inField.has(x.key)).slice(0, 4).map((x) => x.key)
    // Left to right, each with its KRACH and poll rankings (Sean 2026-11-25).
    const pollPlace = new Map(this.pollRows(k).map((x, i) => [x.key, i + 1]))
    const outBox = out.length ? `<div class="box"><h3>First four out</h3><div class="four-out">${out.map((key) => {
      const x = k.find((r) => r.key === key)!
      return `<div class="out-card${key === f.user.key ? ' mine' : ''}"><div class="out-team">${this.teamTag(key)}</div><div class="note">${x.w}-${x.l}-${x.t}</div><div>KRACH: <b>#${place.get(key)}</b></div><div>Poll: <b>#${pollPlace.get(key)}</b></div></div>`
    }).join('')}</div></div>` : ''
    return `${national}${outBox}`
  }

  // Rankings (college, Sean 2026-11-24): the poll (the field's size + 4) and KRACH (every team),
  // side by side.
  private krachAll = false   // KRACH table opened past the poll's length
  // The poll, best first.
  private pollRows(k = this.f.krach()) {
    const f = this.f, rows = f.standings()
    const rating = new Map(f.refs.map((r) => { const a = teamAxes(f.team(r.key), this.game); return [r.key, a.reduce((s, x) => s + x.value, 0) / a.length] as [string, number] }))
    const gd = new Map(rows.map((r) => [r.key, { gp: r.gp, diff: r.gf - r.ga }]))
    return poll(rating, gd, k)
  }

  // The poll's length: the national tournament's field + 4.
  private pollSize() { return Math.min(this.f.refs.length, (this.f.playoffRules.teams ?? 16) + 4) }
  // Your team's KRACH and poll places, under its record in the header (college). Neither before
  // the season's first game.
  private rankLines(): string {
    const key = this.f.user.key, k = this.f.krach(), at = k.findIndex((x) => x.key === key), mine = k[at]
    const place = this.pollRows(k).findIndex((x) => x.key === key) + 1
    const pollText = !k.some((x) => x.gp) ? 'not released yet' : place <= this.pollSize() ? `#${place}` : 'Unranked'
    return `<div>KRACH: ${mine?.gp ? `#${at + 1} (${mine.krach.toFixed(1)})` : '—'}</div><div>Poll: ${pollText}</div>`
  }

  private rankingsHtml(): string {
    const f = this.f
    const k = f.krach(), rows = f.standings()
    const p = this.pollRows(k)
    const size = this.pollSize()
    const rec = new Map(rows.map((r) => [r.key, r]))
    const record = (key: string) => { const r = rec.get(key); return r ? `${r.w}-${r.l}-${r.t + r.otl}` : '' }   // W-L and ties or OT losses
    const kRank = new Map(k.map((x, i) => [x.key, i + 1]))
    const pollBox = `<div class="box"><h3>Poll</h3><p class="note">Every coach receives a vote, ranking the top ${size} teams based on recent performance and championship potential for the season.</p>
      <table class="rank-table"><thead><tr><th>#</th><th>Team</th><th>Record</th></tr></thead><tbody>
      ${p.slice(0, size).map((x, i) => `<tr class="${x.key === f.user.key ? 'mine' : ''}"><td>${i + 1}</td><td>${this.teamTag(x.key)}</td><td>${record(x.key)}</td></tr>`).join('')}
      </tbody></table></div>`
    const any = k.some((x) => x.gp)
    const krachBox = `<div class="box"><h3>KRACH</h3><p class="note">Picks and seeds the National Tournament after the auto-bids. More information can be found <a href="https://www.collegehockeynews.com/info/?d=krach" target="_blank" rel="noopener">here</a>.</p>
      ${any ? `<table class="rank-table"><thead><tr><th>#</th><th>Team</th><th>W-L-T</th><th class="num">KRACH</th><th class="num">SOS</th><th class="num">RRWP</th></tr></thead><tbody>
      ${k.slice(0, this.krachAll ? k.length : size).map((x) => `<tr class="${x.key === f.user.key ? 'mine' : ''}"><td>${kRank.get(x.key)}</td><td>${this.teamTag(x.key)}</td><td>${x.w}-${x.l}-${x.t}</td><td class="num">${x.gp ? x.krach.toFixed(1) : '-'}</td><td class="num">${x.gp ? x.sos.toFixed(1) : '-'}</td><td class="num">${x.gp ? x.rrwp.toFixed(3).replace(/^0/, '') : '-'}</td></tr>`).join('')}
      </tbody></table>${k.length > size ? `<button id="krach-more" class="rank-more">${this.krachAll ? `Show top ${size}` : `Show all ${k.length} teams`}</button>` : ''}` : '<p class="note">No games played yet.</p>'}</div>`
    return `<div class="rankings">${pollBox}${krachBox}</div>`
  }

  // The bracket from both ends: the first half of every round on the left (the first conference),
  // the second half on the right, mirrored, and the final in the middle. Rounds not reached yet
  // are empty boxes. Under each round's name, how its series are decided.
  bracketHtml(po: Playoffs, preview = false, regional = false): string {
    const f = this.f
    // The national tournament (Sean 2026-11-25): seeds shown 1-4 within each quarter of the bracket
    // (its region), as the NCAA shows them: the field's 1-4 are 1 seeds, 5-8 2 seeds, and so on.
    const size = po.teams ?? po.rounds[0]?.reduce((n, s) => n + (s.bye ? 1 : 2), 0) ?? 0
    const inRegion = (regional || (f.isCollege && po === f.save.playoffs)) && size >= 8 && !po.mcintyre
    const seedText = (seed: string) => { const n = Number(seed); return inRegion && n > 0 ? String(Math.ceil(n / 4)) : seed }
    const seriesBox = (s: Series) => {
      if (s.bye) return `<div class="series bye"><div class="sr won${s.teams[0] === f.user.key ? ' mine' : ''}"><span class="seed">${esc(seedText(s.seeds[0]))}${po.bids?.includes(s.teams[0]) ? '*' : ''}</span>${this.teamTag(s.teams[0])}<b class="wins"></b></div><div class="sr"><span class="seed"></span><span class="note">Bye</span></div></div>`
      const agg = seriesFormat(s) === 'aggregate', single = seriesFormat(s) === 'single'
      // A single game shows its score (Sean 2026-12-02), not 1-0 in games; an aggregate, the goals.
      const res = single && s.games[0] !== undefined ? f.result(s.games[0]) : undefined
      const shown = (k: string, i: 0 | 1) => (single ? (res ? (res.home.key === k ? res.home.goals : res.away.goals) : '') : s.wins[i])
      const row = (i: 0 | 1) => {
        const k = s.teams[i], won = s.winner === k, lost = !!s.winner && !won
        return `<div class="sr${won ? ' won' : ''}${lost ? ' lost' : ''}${k === f.user.key ? ' mine' : ''}"><span class="seed">${esc(seedText(s.seeds[i]))}${po.bids?.includes(k) ? '*' : ''}</span>${this.teamTag(k)}<b class="wins${agg || single ? ' agg' : ''}">${preview ? '' : shown(k, i)}</b></div>`
      }
      return `<div class="series">${row(0)}${row(1)}</div>`
    }
    const total = totalRounds(po)
    const empty = '<div class="series tbd"><div class="sr"><span class="seed"></span>-</div><div class="sr"><span class="seed"></span>-</div></div>'
    const roundSeries = (r: number) => {
      const got = po.rounds[r - 1]?.map(seriesBox) ?? []
      const want = po.rounds[0].length / 2 ** (r - 1)
      return [...got, ...Array(Math.max(0, want - got.length)).fill(empty)]
    }
    const short: Record<string, string> = { single: '1 game', aggregate: '2 games, aggregate', bo3: 'Best of 3', bo5: 'Best of 5', bo7: 'Best of 7' }
    const siteOf = (r: number) => { const s = po.sites?.[r - 1]; return typeof s === 'string' ? ` - ${esc(s || 'neutral site')}` : '' }
    const title = (r: number) => `<h4>${roundName(po, r)}<span class="rf">${short[roundFormat(po, r)]}${siteOf(r)}</span></h4>`
    const col = (r: number, list: string[], cls = 'round') => `<div class="${cls}">${title(r)}${list.join('')}</div>`
    if (po.mcintyre) {
      // Teams cross over, so not drawn from both ends: each group's four rounds left to right, then
      // (conferences, divisions) the rounds between the groups' winners.
      const groups = [...new Set(po.rounds[0].map((s) => s.group))], WANT = [4, 4, 2, 1]
      const champ = po.champion ? `<h4>Champion</h4><div class="series champ"><div class="sr won">${this.teamTag(po.champion)}</div></div>` : ''
      const rows = groups.map((g, gi) => {
        const cols = WANT.map((want, i) => {
          const got = (po.rounds[i] ?? []).filter((s) => s.group === g).map(seriesBox)
          const list = [...got, ...Array(Math.max(0, want - got.length)).fill(empty)]
          const last = i === 3 && groups.length === 1
          return `<div class="round${i === 3 ? ' final' : ''}">${title(i + 1)}${list.join('')}${last ? champ : ''}</div>`
        })
        return `${g === LEAGUE ? '' : `<h4${gi ? ' class="mc-group"' : ''}>${esc(g)}</h4>`}<div class="bracket mcintyre">${cols.join('')}</div>`
      })
      if (groups.length > 1) {
        const cols: string[] = []
        for (let r = 5; r <= total; r++) {
          const got = (po.rounds[r - 1] ?? []).map(seriesBox), want = groups.length / 2 ** (r - 4)
          cols.push(`<div class="round final">${title(r)}${[...got, ...Array(Math.max(0, want - got.length)).fill(empty)].join('')}${r === total ? champ : ''}</div>`)
        }
        rows.push(`<div class="bracket mcintyre mc-group">${cols.join('')}</div>`)
      }
      return rows.join('')
    }
    const left: string[] = [], right: string[] = []
    for (let r = 1; r < total; r++) {
      const all = roundSeries(r), half = all.length / 2
      left.push(col(r, all.slice(0, half)))
      right.unshift(col(r, all.slice(half)))
    }
    const final = po.champion
      ? `<div class="round final">${title(total)}${roundSeries(total).join('')}<h4>Champion</h4><div class="series champ"><div class="sr won">${this.teamTag(po.champion)}</div></div></div>`
      : col(total, roundSeries(total), 'round final')
    return `<div class="bracket">${left.join('')}${final}${right.join('')}</div>`
  }

  // ------------------------------------------------------------------ Stats
  private stats() {
    const f = this.f, el = $('page-stats')
    // Regular season or playoffs: the playoffs once they've started, unless the other is picked.
    const hasPo = (!!f.playoffs && !f.playoffs.error) || !!f.save.confTournaments
    const phase = hasPo ? (this.statsPhase ?? 'playoffs') : 'regular'
    const phaseToggle = hasPo ? `<div class="toggle"><button data-phase="regular" class="${phase === 'regular' ? 'on' : ''}">Regular season</button><button data-phase="playoffs" class="${phase === 'playoffs' ? 'on' : ''}">Playoffs</button></div>` : ''
    const leagueToggle = this.statsView === 'league' ? `<div class="toggle"><button data-league="standings" class="${this.statsLeague === 'standings' ? 'on' : ''}">${phase === 'playoffs' ? (f.isCollege ? 'Brackets' : 'Bracket') : 'Standings'}</button><button data-league="players" class="${this.statsLeague === 'players' ? 'on' : ''}">Player stats</button>${f.isCollege ? `<button data-league="rankings" class="${this.statsLeague === 'rankings' ? 'on' : ''}">Rankings</button>` : ''}</div>` : ''
    const toggle = `${phaseToggle}<div class="toggle"><button data-view="team" class="${this.statsView === 'team' ? 'on' : ''}">Team</button><button data-view="league" class="${this.statsView === 'league' ? 'on' : ''}">League</button></div>${leagueToggle}`
    const { skaters, goalies } = phase === 'playoffs' ? f.playoffStats() : f.stats()
    const per = this.act.regulationSeconds()
    const gaa = (g: { ga: number; toiSecs: number }) => (g.toiSecs ? (g.ga * per / g.toiSecs).toFixed(2) : '-')
    const svp = (g: { ga: number; sa: number }) => (g.sa ? ((g.sa - g.ga) / g.sa).toFixed(3) : '-')
    const skRow = (s: (typeof skaters)[number], withTeam: boolean) => [this.who(s.team, s.name), ...(withTeam ? [this.teamTag(s.team)] : []), s.gp, s.g, s.a, `<b>${s.pts}</b>`, s.ppg, s.gwg, s.shots, s.shots ? (100 * s.g / s.shots).toFixed(1) : '-', s.pim, mmss(s.gp ? s.toiSecs / s.gp : 0)]
    const skHead = (withTeam: boolean) => ['Skater', ...(withTeam ? ['Team'] : []), 'GP', 'G', 'A', 'P', 'PPG', 'GWG', 'S', 'S%', 'PIM', 'TOI/G']
    const gRow = (g: (typeof goalies)[number], withTeam: boolean) => [this.who(g.team, g.name), ...(withTeam ? [this.teamTag(g.team)] : []), g.gp, this.f.recordText(g), gaa(g), svp(g), g.so, g.sa, g.ga]
    const gHead = (withTeam: boolean) => ['Goalie', ...(withTeam ? ['Team'] : []), 'GP', this.f.recordLabel(), 'GAA', 'SV%', 'SO', 'SA', 'GA']
    let body = ''
    if (this.statsView === 'team') {
      const key = this.shownTeam, conference = f.byKey.get(key)!.conference
      const row = f.standings().find((r) => r.key === key)!
      let line = `${f.recordText(row)}, ${row.pts} points - GF ${row.gf}, GA ${row.ga} - Home ${this.split(row.home)} - Away ${this.split(row.away)} - Last 10 ${this.split(row.last10)}${row.streak ? ` - Streak ${row.streak}` : ''}`
      if (phase === 'playoffs') {
        // The playoffs: games won and lost, and how far the team went.
        let w = 0, l = 0, gf = 0, ga = 0
        for (const g of f.schedule.games) {
          const r = g.type === 'playoff' ? f.result(g.id) : undefined
          if (!r || (g.home !== key && g.away !== key)) continue
          const mine = g.home === key ? r.home.goals : r.away.goals, theirs = g.home === key ? r.away.goals : r.home.goals
          gf += mine; ga += theirs; if (mine > theirs) w++; else if (mine < theirs) l++
        }
        // How far the team went: in the national tournament (or the playoffs), else its conference's.
        const conf = f.save.confTournaments?.[conference]
        const inNational = !!f.playoffs?.rounds.flat().some((x) => x.teams.includes(key))
        const po = inNational || !conf ? f.playoffs : conf
        const what = po === conf ? `the ${conference} tournament` : f.isCollege ? 'the national tournament' : 'the playoffs'
        const lastS = po?.rounds.flat().filter((x) => x.teams.includes(key)).at(-1)
        const where = !po || !lastS ? `Missed ${what}` : po.champion === key ? (po === conf ? `${conference} champions` : 'Champions')
          : isEliminated(po, key) ? `Out in ${what}'s ${roundName(po, lastS.round).toLowerCase()}` : `In ${what}'s ${roundName(po, lastS.round).toLowerCase()}`
        line = `${where} - ${w}-${l} - GF ${gf}, GA ${ga}`
      }
      body = `<p class="big">${line}</p>
        <div class="box"><h3>Skaters</h3>${table(skHead(false), skaters.filter((s) => s.team === key).map((s) => skRow(s, false)), { cls: 'stats' })}</div>
        <div class="box"><h3>Goalies</h3>${table(gHead(false), goalies.filter((g) => g.team === key).map((g) => gRow(g, false)), { cls: 'stats' })}</div>`
    } else {
      const rows = f.standings()
      // Conferences two across, in alphabetical order (divisions too, stacked in each); a conference
      // that is its only division (college) isn't named twice (Sean 2026-11-24).
      const abc = (a: string, b: string) => a.localeCompare(b)
      const confs = f.structure.conferences.slice().sort((a, b) => abc(a.name, b.name))
      if (this.statsLeague === 'standings') body = phase === 'playoffs' ? this.postseasonHtml().replace(/^<h2>[^<]*<\/h2>/, '') : `<div class="standings-grid">${confs.map((c) => `<div class="box"><h3>${esc(c.name)}${/conference$/i.test(c.name) || f.isCollege ? '' : ' Conference'}</h3><div class="standings">${c.divisions.slice().sort(abc).map((d) => `
        <div>${c.divisions.length === 1 && d === c.name ? '' : `<h4>${esc(d)}</h4>`}${table(['Team', 'GP', ...f.recordLabel().split('-'), 'Pts', 'GF', 'GA', 'L10', 'Strk'],
          rows.filter((r) => r.division === d).map((r) => [this.teamTag(r.key), r.gp, ...f.recordText(r).split('-').map(Number), `<b>${r.pts}</b>`, r.gf, r.ga, this.split(r.last10), r.streak]),
          { cls: 'stats', highlight: (i) => rows.filter((r) => r.division === d)[i].key === f.user.key })}</div>`).join('')}</div></div>`).join('')}</div>`
      const teamGp = phase === 'playoffs' ? this.playoffGamesPlayed() : new Map(rows.map((r) => [r.key, r.gp]))
      if (this.statsLeague === 'rankings') body = this.rankingsHtml()
      if (this.statsLeague === 'players') body = `<div class="box"><h3>Scoring leaders</h3>${table(skHead(true), skaters.slice(0, 25).map((s) => skRow(s, true)), { cls: 'stats', highlight: (i) => skaters[i].team === f.user.key })}</div>
        <div class="two"><div class="box"><h3>Goals</h3>${table(['Skater', 'Team', 'G'], [...skaters].sort((a, b) => b.g - a.g).slice(0, 10).map((s) => [this.who(s.team, s.name), this.teamTag(s.team), s.g]), { cls: 'stats' })}</div>
        <div class="box"><h3>Assists</h3>${table(['Skater', 'Team', 'A'], [...skaters].sort((a, b) => b.a - a.a).slice(0, 10).map((s) => [this.who(s.team, s.name), this.teamTag(s.team), s.a]), { cls: 'stats' })}</div></div>
        <div class="box"><h3>Goalies <span class="note">by SV%, at least half their team's games</span></h3>${table(gHead(true), goalies.filter((g) => g.sa > 0 && g.gp * 2 >= (teamGp.get(g.team) ?? 0)).sort((a, b) => (b.sa - b.ga) / b.sa - (a.sa - a.ga) / a.sa || b.sa - a.sa).slice(0, 15).map((g) => gRow(g, true)), { cls: 'stats' })}</div>`
    }
    el.innerHTML = `<h2>Stats</h2>${toggle}${this.statsView === 'team' ? `<div class="te-head">${this.teamPicker('st-team')}</div>` : ''}${body}`
    el.querySelector<HTMLSelectElement>('#st-team')?.addEventListener('change', (e) => { this.viewTeam = (e.target as HTMLSelectElement).value; this.stats() })
    el.querySelectorAll<HTMLButtonElement>('.toggle button[data-view]').forEach((b) => b.addEventListener('click', () => { this.statsView = b.dataset.view as 'team'; this.stats() }))
    el.querySelectorAll<HTMLButtonElement>('.toggle button[data-league]').forEach((b) => b.addEventListener('click', () => { this.statsLeague = b.dataset.league as 'standings'; this.stats() }))
    el.querySelector('#krach-more')?.addEventListener('click', () => { this.krachAll = !this.krachAll; this.stats() })
    el.querySelectorAll<HTMLButtonElement>('.toggle button[data-phase]').forEach((b) => b.addEventListener('click', () => { this.statsPhase = b.dataset.phase as 'regular'; this.stats() }))
  }
}
