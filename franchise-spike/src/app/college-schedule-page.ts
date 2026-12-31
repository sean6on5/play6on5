// Settings › Schedule for a college league (the NCAA): the season's weekends, each conference's
// games and series, in-season tournaments, rivalry games, your own non-conference games, and a
// test schedule to look at. The schedule is made from these at Begin season
// (src/franchise/college.ts).
import type { Franchise } from './franchise'
import type { ScheduleChoice } from './setup-pages'
import { listedRivalries, RIVALRY_MONTHS, confTournament, tournamentIsNeutral, rivalryWeek, SERIES_STYLES, STATE_NAMES, addDays, checkCollegeSchedule, collegeProblems, weekendsOf, type CollegeRules, type CollegeRivalry, type CollegeTournament, type CollegeUserGame } from '../franchise/college'
import { esc, dateLong, dateShort } from './views'
import { SERIES_FORMATS, MCINTYRE_TEAMS, byesFor, mcintyreRounds, type SeriesFormat } from '../franchise/playoffs'

let test: { text: string; error: boolean; table: string; mine: string } | null = null
// A one-game rivalry with a site (from before 'neutral') is a neutral-site one.
const rvStyle = (r: CollegeRivalry) => (r.style === 'single' && r.site ? 'neutral' : r.style)

let open: Record<string, boolean> = { season: true, conferences: true, tournaments: false, rivalries: false, yours: true, conftourn: false }
void STATE_NAMES

export function renderCollegeSchedulePage(el: HTMLElement, f: Franchise, choice: ScheduleChoice, onChange: (useFile?: boolean) => void) {
  const rules = f.collegeRules!
  const s = f.structure.schedule
  const fileOk = !!choice.file && choice.file.games.every((g) => f.byKey.has(g.home) && f.byKey.has(g.away))
  const usingFile = choice.useFile && fileOk
  const problems = collegeProblems(rules, f.refs, s)
  const teams = f.refs.slice().sort((a, b) => a.name.localeCompare(b.name))
  const teamOpts = (sel: string, only?: (k: string) => boolean, blank = '') =>
    `${blank}${teams.filter((t) => !only || only(t.key) || t.key === sel).map((t) => `<option value="${t.key}"${t.key === sel ? ' selected' : ''}>${esc(t.name)}</option>`).join('')}`
  const you = f.save.userTeam, youRef = f.byKey.get(you)
  const weekends = weekendsOf(s.firstDay, s.lastDay, rules.dark)
  const memberCount = (c: string) => f.refs.filter((r) => r.conference === c).length
  const section = (key: string, title: string, body: string, note = '') =>
    `<details class="cs-section" data-sec="${key}"${open[key] ? ' open' : ''}><summary><b>${title}</b>${note ? ` <span class="note">${note}</span>` : ''}</summary>${body}</details>`

  // ---- the season
  const season = `<div class="grid cs-grid">
      <label>First day <input type="date" data-s="firstDay" value="${s.firstDay}"></label>
      <label>Last day <input type="date" data-s="lastDay" value="${s.lastDay}"></label>
      <label>Games per team <input type="number" min="4" max="60" data-r="maxGames" value="${rules.maxGames}"></label>
      <label>Conference play from <input type="date" data-r="conferenceStart" value="${rules.conferenceStart}"></label>
    </div>
    <label class="check"><input type="checkbox" data-r="alaskaExempt"${rules.alaskaExempt ? ' checked' : ''}> A trip to Alaska doesn't count against the visitors' games (as the NCAA's rule has it)</label>
    <p class="note">Games are on Fridays and Saturdays (and tournaments' own days). ${weekends.length} weekends to play on.</p>
    <table class="cs-table"><thead><tr><th colspan="3">No games</th></tr></thead><tbody>
      ${rules.dark.map(([a, b], i) => `<tr><td><input type="date" data-dark="${i}" data-end="0" value="${a}"></td><td>to <input type="date" data-dark="${i}" data-end="1" value="${b}"></td><td><button class="small" data-del-dark="${i}">Remove</button></td></tr>`).join('')}
    </tbody></table>
    <p><button class="small" id="cs-add-dark">Add days without games</button></p>`

  // ---- conferences
  const conferences = `<table class="cs-table"><thead><tr><th>Conference</th><th>Teams</th><th>Conference games</th><th>Against each opponent</th><th>Series</th></tr></thead><tbody>
    ${rules.conferences.map((c, i) => {
      const n = memberCount(c.name)
      return `<tr><td>${esc(c.name)}</td><td>${n}</td>
        <td><input type="number" min="0" max="60" data-c="${i}" data-f="games" value="${c.games}"></td>
        <td><input type="number" min="0" max="10" data-c="${i}" data-f="fewest" value="${c.fewest}"> to <input type="number" min="0" max="10" data-c="${i}" data-f="most" value="${c.most}"></td>
        <td><select data-c="${i}" data-f="style">${SERIES_STYLES.map((x) => `<option value="${x.key}"${x.key === c.style ? ' selected' : ''}>${x.label}</option>`).join('')}</select></td></tr>`
    }).join('')}</tbody></table>
    <p class="note">Each team plays its conference games against every other team in the conference, between the fewest and most times each. Where the numbers don't divide evenly, who plays whom the extra time changes each season. Teams in "Independents" have no conference games.</p>`

  // ---- tournaments
  const tourney = (t: CollegeTournament, i: number) => `<div class="cs-card">
      <div class="cs-row">
        <label class="check"><input type="checkbox" data-t="${i}" data-f="on"${t.on ? ' checked' : ''}> Held</label>
        <label>Name <input data-t="${i}" data-f="name" value="${esc(t.name)}"></label>
        <label class="check"><input type="checkbox" data-t="${i}" data-f="neutral"${tournamentIsNeutral(t) ? ' checked' : ''}> Neutral site</label>
        ${tournamentIsNeutral(t)
          ? `<label>Arena <input type="text" data-t="${i}" data-f="site" value="${esc(t.site)}" placeholder="a neutral site"></label>`
          : `<label>Host <select data-t="${i}" data-f="host">${teamOpts(t.host, (k) => t.pool.includes(k), '<option value="">-</option>')}</select></label>`}
      </div>
      <div class="cs-row">
        <label>Semifinals <input type="date" data-t="${i}" data-f="d0" value="${t.dates[0]}"></label>
        <label>Final and third place <input type="date" data-t="${i}" data-f="d1" value="${t.dates[1]}"></label>
        <label class="check"><input type="checkbox" data-t="${i}" data-f="counts"${t.exempt ? '' : ' checked'}> Counts toward the ${rules.maxGames} games</label>
        <button class="small" data-del-t="${i}">Remove</button>
      </div>
      <div class="cs-row cs-teams">Teams: ${t.pool.map((k) => `<span class="cs-chip">${esc(f.name(k))} <button class="small" data-t-drop="${i}" data-k="${k}" title="Take out">x</button></span>`).join('')}
        <select data-t-add="${i}">${teamOpts('', (k) => !t.pool.includes(k), '<option value="">Add a team...</option>')}</select></div>
      <p class="note">${t.pool.length > 4 ? `With ${t.pool.length} teams, four play each season, in turn.` : t.pool.length < 4 ? 'Needs four teams.' : 'Four teams: two semifinals, then the final and the third-place game.'}</p>
    </div>`
  const tournaments = `${rules.tournaments.map(tourney).join('')}<p><button class="small" id="cs-add-t">Add a tournament</button></p>`

  // ---- conference tournaments (after the season) and their auto-bids
  const roundCount = (n: number) => { let r = 0; while (2 ** r < n) r++; return r }
  const roundTitle = (i: number, total: number, mc = false) => mc ? ['Qualifying round', 'Elimination round', 'Semifinals', 'Final'][i] : ['Final', 'Semifinals', 'Quarterfinals', i === 0 ? 'First round' : 'Second round'][total - 1 - i] ?? `Round ${i + 1}`
  const confT = rules.conferences.filter((c) => memberCount(c.name) > 0).map((c) => {
    const i = rules.conferences.indexOf(c), size = memberCount(c.name), t = confTournament(c, size)
    const total = t.mcintyre ? 4 : roundCount(t.teams), byes = byesFor(t.teams)
    return `<div class="cs-card">
      <div class="cs-row"><b>${esc(c.name)}</b> <span class="note">${size} team${size === 1 ? '' : 's'}</span></div>
      <div class="cs-row">
        <label class="check"><input type="checkbox" data-ct="${i}" data-f="on"${t.on ? ' checked' : ''}${size < 2 ? ' disabled' : ''}> Tournament</label>
        ${t.on ? `<label>Teams <input type="number" min="2" max="${size}" data-ct="${i}" data-f="teams" value="${t.teams}"></label>
        <label class="check"><input type="checkbox" data-ct="${i}" data-f="reseed"${t.reseed && !t.mcintyre ? ' checked' : ''}${t.mcintyre ? ' disabled' : ''}> Re-seed each round</label>
        <label class="check"><input type="checkbox" data-ct="${i}" data-f="mcintyre"${t.mcintyre ? ' checked' : ''}${size < MCINTYRE_TEAMS ? ' disabled' : ''}> McIntyre final eight (8 teams)</label>` : ''}
        <label class="check"><input type="checkbox" data-ct="${i}" data-f="autoBid"${t.autoBid ? ' checked' : ''}> Auto-bid to the national tournament</label>
      </div>
      ${t.on ? `<div class="cs-row cs-rounds">${Array.from({ length: total }, (_, r) => {
        const site = t.sites?.[r]
        return `<div class="cs-round"><label>${roundTitle(r, total, t.mcintyre)} <select data-ct="${i}" data-round="${r}">${SERIES_FORMATS.map((x) => `<option value="${x.key}"${(t.rounds[r] ?? 'single') === x.key ? ' selected' : ''}>${x.label}</option>`).join('')}</select></label>
          <div class="cs-site"><label class="check"><input type="checkbox" data-ct="${i}" data-neutral="${r}"${typeof site === 'string' ? ' checked' : ''}> Neutral site</label>
          ${typeof site === 'string' ? `<input type="text" data-ct="${i}" data-arena="${r}" value="${esc(site)}" placeholder="Arena">` : ''}</div></div>`
      }).join('')}</div>` : ''}
      <p class="note">${t.on ? `${t.teams === size ? 'Every team' : `The top ${t.teams}`} by conference record${byes ? `; the top ${byes} get${byes === 1 ? 's' : ''} a first-round bye` : ''}. Home ice to the better conference record, except at a neutral site.${t.mcintyre ? ' McIntyre final eight: the two best-ranked first-round winners skip the second round, where the two best-ranked losers get another chance; first-round winners have home ice until the final.' : ''}` : 'No tournament.'} ${t.autoBid ? (t.on ? 'Its champion goes to the national tournament.' : 'Its regular-season champion goes to the national tournament.') : 'No auto-bid: its teams need the records to get in.'}</p>
    </div>`
  }).join('')
  const bids = rules.conferences.filter((c) => memberCount(c.name) > 0 && confTournament(c, memberCount(c.name)).autoBid).length
  const nationalTeams = f.playoffRules.teams ?? 16
  const conftourn = `${confT}<p class="note">After the season, each conference's tournament, then the national tournament: ${bids} auto-bid${bids === 1 ? '' : 's'}, then the best records by points percentage, ${nationalTeams} teams in all, seeded by points percentage. The national tournament's size and its rounds are under Settings > League (Playoffs).${bids > nationalTeams ? ` <b>More auto-bids than places: the lowest-ranked champions would miss out.</b>` : ''}</p>`

  // ---- rivalries
  const listed = listedRivalries(f.refs, rules)
  const rivalries = `<div class="cs-rivalries">
    ${rules.rivalries.map((r, i) => `<div class="cs-rv">
      <label><span>Name</span><input type="text" data-rv="${i}" data-f="name" value="${esc(r.name ?? '')}" placeholder="Rivalry game"></label>
      <label><span>Team</span><select data-rv="${i}" data-f="a">${teamOpts(r.a)}</select></label>
      <label><span>Team</span><select data-rv="${i}" data-f="b">${teamOpts(r.b)}</select></label>
      <label><span>Games</span><select data-rv="${i}" data-f="style">${[['single', 'One (home rink)'], ['neutral', 'One (neutral site)'], ['oneSite', 'Two games, same rink'], ['homeAndHome', 'Home-and-home']].map(([v, t]) => `<option value="${v}"${v === rvStyle(r) ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
      ${rvStyle(r) === 'neutral' ? `<label><span>Arena</span><input data-rv="${i}" data-f="site" value="${esc(r.site)}" placeholder="The arena"></label>` : ''}
      <label><span>When</span><span class="cs-when"><select data-rv="${i}" data-f="week">${[[0, 'Any weekend'], [1, '1st weekend of'], [2, '2nd weekend of'], [3, '3rd weekend of'], [4, '4th weekend of']].map(([v, t]) => `<option value="${v}"${v === (rivalryWeek(r)?.week ?? 0) ? ' selected' : ''}>${t}</option>`).join('')}</select>${rivalryWeek(r) ? `<select data-rv="${i}" data-f="month">${RIVALRY_MONTHS.map(([m, t]) => `<option value="${m}"${m === rivalryWeek(r)!.month ? ' selected' : ''}>${t}</option>`).join('')}</select>` : ''}</span></label>
      <button class="small" data-del-rv="${i}">Remove</button>
    </div>`).join('')}
    </div>
    <p class="note">Non-conference games the CPU always schedules. At a home rink, the home team switches each season. A weekend is a Friday and the Saturday after it, counted by Saturdays; a single game is on the Saturday. "Any weekend": one both teams are free.</p>
    <p><button class="small" id="cs-add-rv">Add a rivalry</button></p>
    ${listed.length ? `<p class="note">Also every season, from the teams' rivals in other conferences (Team editor > Names > School): ${listed.map((r) => `${esc(f.name(r.a))}-${esc(f.name(r.b))} (${{ single: 'one game', oneSite: 'two games, same rink', homeAndHome: 'home-and-home', neutral: 'neutral site' }[r.style]})`).join(', ')}. Add one above to set its games or weekend yourself.</p>` : ''}`

  // ---- your games
  const mine = rules.userGames.map((g, i) => ({ g, i })).filter(({ g }) => g.team === you)
  const yours = youRef ? `<p class="note">Non-conference games for ${esc(youRef.name)}, played on the days you pick. The CPU fills the rest of your schedule. (Change your team in the bar at the bottom.)</p>
    <table class="cs-table"><thead><tr><th>Opponent</th><th>Day</th><th>Games</th><th>Where</th><th></th></tr></thead><tbody>
    ${mine.map(({ g, i }) => `<tr>
      <td><select data-u="${i}" data-f="opponent">${teamOpts(g.opponent, (k) => k !== you && (f.byKey.get(k)!.conference !== youRef.conference || youRef.conference === 'Independents'))}</select></td>
      <td><input type="date" data-u="${i}" data-f="date" value="${g.date}"></td>
      <td><select data-u="${i}" data-f="games"><option value="1"${g.games === 1 ? ' selected' : ''}>One game</option><option value="2"${g.games === 2 ? ' selected' : ''}>Two (that day and the next)</option></select></td>
      <td><select data-u="${i}" data-f="where">${[['home', 'Home'], ['away', 'Away'], ['neutral', 'Neutral site']].map(([v, t]) => `<option value="${v}"${v === g.where ? ' selected' : ''}>${t}</option>`).join('')}</select>
        ${g.where === 'neutral' ? `<input data-u="${i}" data-f="site" value="${esc(g.site)}" placeholder="Rink">` : ''}</td>
      <td><button class="small" data-del-u="${i}">Remove</button></td></tr>`).join('')}
    </tbody></table>
    <p><button class="small" id="cs-add-u">Add a game</button></p>` : '<p class="note">Pick your team first.</p>'

  el.innerHTML = `<div class="box college-schedule">
    <h2>Schedule</h2>
    <p class="note">A college season: the schedule is made weekend by weekend when you click <b>Begin season</b>. First the tournaments, then your own games, then rivalry games, then each conference's games, then non-conference games against nearby teams until every team has its ${rules.maxGames}.</p>
    ${choice.file ? `<div class="checks">
      <label class="check"><input type="radio" name="sched-src" value="make" ${usingFile ? '' : 'checked'}> Make the schedule from these settings</label>
      <label class="check"><input type="radio" name="sched-src" value="file" ${usingFile ? 'checked' : ''} ${fileOk ? '' : 'disabled'}> Use the schedule file you loaded (${choice.file.games.length.toLocaleString()} games)${fileOk ? '' : ": it doesn't have every team (an added school, say)"}</label>
    </div>` : ''}
    <fieldset ${usingFile ? 'disabled' : ''} class="sched-rules">
      ${problems.length ? `<p class="error">${problems.map(esc).join(' ')}</p>` : ''}
      ${section('season', 'The season', season, `${dateShort(s.firstDay)} to ${dateShort(s.lastDay)} - ${rules.maxGames} games`)}
      ${section('conferences', 'Conferences', conferences, `${rules.conferences.length} conferences`)}
      ${section('tournaments', 'In-season tournaments', tournaments, rules.tournaments.filter((t) => t.on).map((t) => esc(t.name)).join(', ') || 'none')}
      ${section('rivalries', 'Annual non-conference games', rivalries, `${rules.rivalries.length + listed.length}`)}
      ${section('yours', 'Your non-conference games', yours, `${mine.length}`)}
      <p><button id="cs-test">Make a test schedule</button></p>
      ${test ? `<div class="cs-test"><p class="${test.error ? 'error' : 'note'}">${test.text}</p>${test.table}${test.mine}</div>` : ''}
    </fieldset>
    <h3 class="cs-post">After the season</h3>
    ${section('conftourn', 'Conference tournaments', conftourn, `${rules.conferences.filter((c) => confTournament(c, memberCount(c.name)).on).length} held - ${bids} auto-bids`)}
  </div>`

  // ---- changes
  const y0 = () => window.scrollY
  const commit = (next: CollegeRules) => { const y = y0(); f.setCollegeRules(next); test = null; onChange(); window.scrollTo(0, y) }
  const r: CollegeRules = JSON.parse(JSON.stringify(rules))
  el.querySelectorAll<HTMLDetailsElement>('details[data-sec]').forEach((d) => d.addEventListener('toggle', () => { open[d.dataset.sec!] = d.open }))
  el.querySelectorAll<HTMLInputElement>('input[name="sched-src"]').forEach((x) => x.addEventListener('change', () => { test = null; onChange(x.value === 'file') }))
  const on = (sel: string, fn: (x: HTMLInputElement) => void) => el.querySelectorAll<HTMLInputElement>(sel).forEach((x) => x.addEventListener('change', () => fn(x)))
  const num = (x: HTMLInputElement, lo: number, hi: number) => Math.max(lo, Math.min(hi, Math.round(Number(x.value) || 0)))

  on('[data-s]', (x) => {
    const y = y0()
    const next = { ...s, [x.dataset.s!]: x.value || s[x.dataset.s as 'firstDay'] }
    if (next.lastDay < next.firstDay) next.lastDay = next.firstDay
    f.setScheduleRules({ ...next, college: rules }); test = null; onChange(); window.scrollTo(0, y)
  })
  on('[data-r]', (x) => {
    const k = x.dataset.r!
    if (k === 'maxGames') r.maxGames = num(x, 4, 60)
    else if (k === 'alaskaExempt') r.alaskaExempt = x.checked
    else if (k === 'conferenceStart') r.conferenceStart = x.value || r.conferenceStart
    commit(r)
  })
  on('[data-dark]', (x) => { const i = Number(x.dataset.dark), e = Number(x.dataset.end); if (x.value) r.dark[i][e] = x.value; if (r.dark[i][1] < r.dark[i][0]) r.dark[i][1] = r.dark[i][0]; commit(r) })
  el.querySelectorAll<HTMLButtonElement>('[data-del-dark]').forEach((b) => b.addEventListener('click', () => { r.dark.splice(Number(b.dataset.delDark), 1); commit(r) }))
  el.querySelector('#cs-add-dark')?.addEventListener('click', () => { const d = addDays(s.firstDay, 50); r.dark.push([d, d]); commit(r) })

  on('[data-c]', (x) => {
    const c = r.conferences[Number(x.dataset.c)], k = x.dataset.f!
    if (k === 'style') c.style = x.value as typeof c.style
    else (c as unknown as Record<string, number>)[k] = num(x, 0, k === 'games' ? 60 : 10)
    commit(r)
  })

  // Conference tournaments: changes go into the conference's own rules.
  el.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-ct]').forEach((x) => x.addEventListener('change', () => {
    const c = r.conferences[Number(x.dataset.ct)], size = memberCount(c.name)
    const t = confTournament(c, size)
    const was = !!t.mcintyre, total0 = roundCount(t.teams)
    const setSite = (r: number, v: string | null) => { t.sites ??= []; while (t.sites.length <= r) t.sites.push(null); t.sites[r] = v }
    if (x.dataset.round !== undefined) t.rounds[Number(x.dataset.round)] = x.value as SeriesFormat
    else if (x.dataset.neutral !== undefined) setSite(Number(x.dataset.neutral), (x as HTMLInputElement).checked ? '' : null)
    else if (x.dataset.arena !== undefined) setSite(Number(x.dataset.arena), x.value.trim())
    else if (x.dataset.f === 'teams') t.teams = Math.max(2, Math.min(size, Math.round(Number(x.value) || t.teams)))
    else (t as unknown as Record<string, boolean>)[x.dataset.f!] = (x as HTMLInputElement).checked
    // McIntyre: 8 teams, any other number unticks it; its extra round comes and goes with it.
    if (x.dataset.f === 'mcintyre' && t.mcintyre) t.teams = MCINTYRE_TEAMS
    if (t.teams !== MCINTYRE_TEAMS) t.mcintyre = false
    if (!!t.mcintyre !== was) {
      const n = was ? 4 : 3
      while (t.rounds.length < n) t.rounds.push('single')
      // On from a bigger or smaller bracket: its last three rounds.
      const last = (xs: (string | null)[]) => (was ? xs : Array.from({ length: 3 }, (_, k) => xs[Math.max(0, total0 - 3) + k] ?? null))
      t.rounds = mcintyreRounds(last(t.rounds) as SeriesFormat[], !was).map((k) => k ?? 'single')
      t.sites = mcintyreRounds(last(t.sites ?? []), !was)
    }
    c.tournament = t
    open.conftourn = true
    commit(r)
  }))

  on('[data-t]', (x) => {
    const t = r.tournaments[Number(x.dataset.t)], k = x.dataset.f!
    if (k === 'on') t.on = x.checked
    else if (k === 'neutral') t.neutral = x.checked
    else if (k === 'counts') t.exempt = !x.checked
    else if (k === 'd0') t.dates[0] = x.value || t.dates[0]
    else if (k === 'd1') t.dates[1] = x.value || t.dates[1]
    else if (k === 'name') t.name = x.value.trim() || t.name
    else if (k === 'site') t.site = x.value.trim()
    else if (k === 'host') t.host = x.value
    commit(r)
  })
  el.querySelectorAll<HTMLButtonElement>('[data-t-drop]').forEach((b) => b.addEventListener('click', () => { const t = r.tournaments[Number(b.dataset.tDrop)]; t.pool = t.pool.filter((k) => k !== b.dataset.k); commit(r) }))
  el.querySelectorAll<HTMLSelectElement>('[data-t-add]').forEach((sel) => sel.addEventListener('change', () => { if (sel.value) { r.tournaments[Number(sel.dataset.tAdd)].pool.push(sel.value); commit(r) } }))
  el.querySelectorAll<HTMLButtonElement>('[data-del-t]').forEach((b) => b.addEventListener('click', () => { r.tournaments.splice(Number(b.dataset.delT), 1); commit(r) }))
  el.querySelector('#cs-add-t')?.addEventListener('click', () => {
    const fri = weekends[Math.floor(weekends.length / 3)]?.fri ?? s.firstDay
    r.tournaments.push({ name: 'New tournament', on: true, neutral: true, site: '', host: '', dates: [fri, addDays(fri, 1)], pool: [], exempt: false })
    open.tournaments = true; commit(r)
  })

  on('[data-rv]', (x) => {
    const v = r.rivalries[Number(x.dataset.rv)], k = x.dataset.f as keyof CollegeRivalry
    if (k === 'week' || k === 'month') {
      const was = rivalryWeek(v)
      delete v.date
      const week = k === 'week' ? Number(x.value) : was?.week ?? 1, month = k === 'month' ? Number(x.value) : was?.month ?? 11
      if (week) { v.week = week; v.month = month } else { delete v.week; delete v.month }
    } else (v as unknown as Record<string, string>)[k] = k === 'site' ? x.value.trim() : x.value
    if (v.style !== 'neutral') v.site = ''
    commit(r)
  })
  el.querySelectorAll<HTMLButtonElement>('[data-del-rv]').forEach((b) => b.addEventListener('click', () => { r.rivalries.splice(Number(b.dataset.delRv), 1); commit(r) }))
  el.querySelector('#cs-add-rv')?.addEventListener('click', () => { r.rivalries.push({ a: teams[0].key, b: teams[1].key, style: 'single', site: '' }); open.rivalries = true; commit(r) })

  on('[data-u]', (x) => {
    const g = r.userGames[Number(x.dataset.u)], k = x.dataset.f as keyof CollegeUserGame
    if (k === 'games') g.games = x.value === '2' ? 2 : 1
    else if (k === 'date') g.date = x.value || g.date
    else (g as unknown as Record<string, string>)[k] = k === 'site' ? x.value.trim() : x.value
    commit(r)
  })
  el.querySelectorAll<HTMLButtonElement>('[data-del-u]').forEach((b) => b.addEventListener('click', () => { r.userGames.splice(Number(b.dataset.delU), 1); commit(r) }))
  el.querySelector('#cs-add-u')?.addEventListener('click', () => {
    if (!youRef) return
    const opp = teams.find((t) => t.key !== you && (t.conference !== youRef.conference || youRef.conference === 'Independents'))
    if (!opp) return
    r.userGames.push({ team: you, opponent: opp.key, date: weekends[0]?.fri ?? s.firstDay, where: 'home', site: '', games: 2 })
    commit(r)
  })

  // ---- a test schedule
  el.querySelector('#cs-test')?.addEventListener('click', () => {
    try {
      const sch = f.makeCollegeSchedule((Math.random() * 2 ** 31) >>> 0)
      const c = checkCollegeSchedule(sch, f.refs, rules, f.teamStates())
      const span = (xs: number[]) => (Math.min(...xs) === Math.max(...xs) ? `${xs[0]}` : `${Math.min(...xs)}-${Math.max(...xs)}`)
      const rows = rules.conferences.filter((x) => memberCount(x.name)).map((conf) => {
        const p = c.perTeam.filter((x) => x.conference === conf.name)
        return `<tr><td>${esc(conf.name)}</td><td>${span(p.map((x) => x.counted))}</td><td>${span(p.map((x) => x.conf))}</td><td>${span(p.map((x) => x.nonConf))}</td><td>${span(p.map((x) => x.home))} / ${span(p.map((x) => x.away))} / ${span(p.map((x) => x.neutral))}</td></tr>`
      }).join('')
      const table = `<table class="cs-table"><thead><tr><th>Conference</th><th>Games</th><th>Conference</th><th>Non-conference</th><th>Home / away / neutral</th></tr></thead><tbody>${rows}</tbody></table>`
      const myGames = sch.games.filter((g) => g.home === you || g.away === you)
      const myPending = (sch.pending ?? []).filter((p) => p.pick === 'winners' && sch.games.some((g) => p.from.includes(g.id) && (g.home === you || g.away === you)))
      const list = [...myGames.map((g) => ({ date: g.date, text: `${g.site ? 'vs' : g.home === you ? 'vs' : 'at'} ${esc(f.name(g.home === you ? g.away : g.home))}${g.event || g.site ? ` <span class="note">${esc([g.event, g.site ? `at ${g.site}` : ''].filter(Boolean).join(' - '))}</span>` : ''}` })),
        ...myPending.map((p) => ({ date: p.date, text: `<span class="note">${esc(p.event.replace(/ final$/, ''))}: final or third place, once the semifinals are played</span>` }))].sort((a, b) => a.date.localeCompare(b.date))
      const mineHtml = youRef ? `<h3>${esc(youRef.name)}</h3><table class="cs-table cs-mine"><tbody>${list.map((x, i) => `<tr><td>${i + 1}</td><td>${dateShort(x.date)}</td><td>${x.text}</td></tr>`).join('')}</tbody></table>` : ''
      test = {
        text: `${(sch.games.length + (sch.pending?.length ?? 0)).toLocaleString()} games, ${dateLong(sch.games[0].date)} to ${dateLong(sch.games.at(-1)!.date)}.${sch.notes.length ? ' ' + sch.notes.map(esc).join(' ') : ' Every team has its games.'} The season's own schedule is made afresh at Begin season.`,
        error: sch.notes.length > 0, table, mine: mineHtml,
      }
    } catch (e) { test = { text: esc((e as Error).message), error: true, table: '', mine: '' } }
    const y = y0(); onChange(); window.scrollTo(0, y)
  })
}
