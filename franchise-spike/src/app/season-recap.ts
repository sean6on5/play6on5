// The season's recap on the screen that starts the NCAA off-season (Sean 2026-12-02): the national
// tournament, the conference champions, the leaders and the awards.
//
// Awards (Sean 2026-12-10): all by point shares (sim-point-shares.ts), over every game of the season,
// conference tournaments and the national tournament included:
//   Hobey Baker: the skater with the most; Mike Richter: the goalie with the most.
//   Each conference's player and goalie of the year: the same, among its players.
import type { Franchise } from './franchise'
import { playerStats, type GoalieTotals, type SkaterTotals } from '../franchise/season'
import { rolesOf } from '../franchise/expansion'
import { esc } from './views'
import { draftText, type PlayerBio } from './bio'
import { spiderFor } from './player-card'
import { photoDrawer } from './player-hover'
import { flagHtml } from './flags'
import { prefFor } from '../franchise/position-lines'
import type { GameConfig } from '../../../NOSE4Web Source/src/core/games'
import { seasonPointShares, type PsRow } from '../franchise/sim-point-shares'

export interface RecapCtx { action?: string; regulationSeconds: number; f: Franchise; teamTag: (key: string) => string; bracketHtml: (po: NonNullable<Franchise['playoffs']>) => string }
interface Scored<T> { s: T; score: number; pos: string; conf: string }

// Each team's games, goals and standings points over the games picked (2 a win; 1 a tie or an
// overtime or shootout loss), for point shares.
function teamRows(f: Franchise, include?: (id: number) => boolean) {
  const rows = new Map<string, { key: string; gp: number; gf: number; ga: number; pts: number }>()
  for (const r of Object.values(f.season.results)) {
    if (include && !include(r.id)) continue
    for (const [me, op] of [['home', 'away'], ['away', 'home']] as const) {
      const t = rows.get(r[me].key) ?? { key: r[me].key, gp: 0, gf: 0, ga: 0, pts: 0 }
      t.gp++; t.gf += r[me].goals; t.ga += r[op].goals
      if (r[me].goals > r[op].goals) t.pts += 2
      else if (r[me].goals === r[op].goals || r.overtime || r.shootout) t.pts += 1
      rows.set(r[me].key, t)
    }
  }
  return [...rows.values()]
}

// Awards by point shares (Sean 2026-12-10): skaters and goalies each ranked by their point shares
// (sim-point-shares.ts) over the games picked; no team-strength factor, no minimum games.
function scores(f: Franchise, regularOnly = false) {
  const regular = new Set(f.schedule.games.filter((g) => g.type !== 'playoff').map((g) => g.id))
  const include = regularOnly ? (id: number) => regular.has(id) : undefined
  const st = playerStats(f.season, include)
  const conf = new Map(f.refs.map((r) => [r.key, r.conference]))
  // Each player's position, from his team's roster: forwards, defencemen.
  const pos = new Map<string, string>(), bios = new Map<string, PlayerBio | undefined>()
  for (const r of f.refs) {
    const t = f.team(r.key), roles = rolesOf(t)
    t.players.forEach((p, i) => { pos.set(`${r.key}|${p.name}`, roles[i]); bios.set(`${r.key}|${p.name}`, (p as { bio?: PlayerBio }).bio) })
  }
  const ps = seasonPointShares(st.skaters, st.goalies, (t, n) => pos.get(`${t}|${n}`) === 'D', teamRows(f, include))
  const psOf = new Map(ps.map((x) => [`${x.goalie ? 'G' : 'S'}|${x.team}|${x.name}`, x.ps]))
  const skaters: Scored<SkaterTotals>[] = st.skaters.map((s) => {
    const p = pos.get(`${s.team}|${s.name}`) ?? 'F'
    return { s, pos: p, conf: conf.get(s.team) ?? '', score: psOf.get(`S|${s.team}|${s.name}`) ?? 0 }
  }).filter((x) => x.pos !== 'G').sort((a, b) => b.score - a.score)
  const goalies: Scored<GoalieTotals>[] = st.goalies.map((g) => ({ s: g, pos: 'G', conf: conf.get(g.team) ?? '', score: psOf.get(`G|${g.team}|${g.name}`) ?? 0 }))
    .sort((a, b) => b.score - a.score)
  return { skaters, goalies, all: st, bios, pos }
}

// The NHL's recap (Sean 2026-12-04): the playoff bracket; the awards across the page (Hart and Vezina:
// the skater and the goalie with the most regular-season point shares (Sean 2026-12-10); Norris: the defenceman with
// the most point shares; Calder: the rookie, goalies included, with the most point shares); each
// division's final standings; the top scorers and goalies.
// A rookie (as the NHL has it): under 26 by the season's start, with 25 NHL games or fewer before it.
export function nhlRecapHtml(c: RecapCtx): string {
  const f = c.f, { skaters, goalies, all, bios, pos } = scores(f, true)
  const gaa = (g: GoalieTotals) => (g.toiSecs ? (g.ga * c.regulationSeconds) / g.toiSecs : 0)
  const champ = f.playoffs?.champion
  const box = (title: string, body: string, cls = '') => `<div class="box recap-box ${cls}"><h3>${title}</h3>${body}</div>`
  const name = (team: string, n: string) => `<div class="recap-player"><b>${esc(n)}</b><span>${c.teamTag(team)}</span></div>`
  const rows = f.standings()
  const ps = seasonPointShares(all.skaters, all.goalies, (t, n) => pos.get(`${t}|${n}`) === 'D', rows.map((r) => ({ key: r.key, gp: r.gp, gf: r.gf, ga: r.ga, pts: r.pts })))
  // Point shares pick the Norris, Calder and Conn Smythe winners; the cards show the counting stats (Sean 2026-12-04).
  const statsOf = (x: PsRow, st: { skaters: SkaterTotals[]; goalies: GoalieTotals[] }) => {
    if (x.goalie) { const g = st.goalies.find((y) => y.team === x.team && y.name === x.name); return g ? `${sv(g)} SV%, ${gaa(g).toFixed(2)} GAA` : '' }
    const k = st.skaters.find((y) => y.team === x.team && y.name === x.name); return k ? `${k.g} G, ${k.a} A, ${k.pts} P` : ''
  }
  const psOf = (x: PsRow) => statsOf(x, all)
  const rookie = (x: PsRow) => { const b = bios.get(`${x.team}|${x.name}`) as (PlayerBio & { nhlCareer?: { gp?: number } }) | undefined; return !!b && (b.age ?? 99) < 26 && (b.nhlCareer?.gp ?? 0) <= 25 }
  const byPs = ps.slice().sort((a, b) => b.ps - a.ps)
  const norris = byPs.find((x) => !x.goalie && pos.get(`${x.team}|${x.name}`) === 'D'), calder = byPs.find(rookie)
  const facts = (team: string, n: string, position: string) => {
    const b = bios.get(`${team}|${n}`)
    const t = f.team(team), k = t.players.findIndex((p) => p.name === n), role = k >= 0 ? rolesOf(t)[k] : undefined
    const pref = role === 'G' ? 'G' : k >= 0 && role ? prefFor(t.players[k] as never, role) : undefined
    return `<div class="note recap-facts">${b?.nationality ? flagHtml(b.nationality) : ''}<span>${esc(pref ?? position)}${b?.age ? ` - age ${b.age}` : ''}</span></div><div class="note">${draftText(b ?? null)}</div>`
  }
  const visuals = (team: string, n: string) => {
    const t = f.team(team), k = t.players.findIndex((p) => p.name === n), roles = rolesOf(t)
    if (k < 0) return ''
    return `<canvas class="recap-photo" data-photo="${esc(team)}|${k}"></canvas><div class="recap-spider">${spiderFor(t.players[k].attributes, roles[k] === 'G')}</div>`
  }
  const award = (title: string, team: string, n: string, position: string, what: string) => `<div class="recap-award">
    <div class="recap-award-title">${title}</div><div class="recap-award-info">${name(team, n)}${facts(team, n, position)}<div class="recap-award-line">${what}</div></div>
    ${visuals(team, n)}</div>`
  const line = (x: Scored<SkaterTotals>) => `${x.s.g} G, ${x.s.a} A, ${x.s.pts} P, ${x.score.toFixed(1)} PS`
  const gline = (x: Scored<GoalieTotals>) => `${sv(x.s)} SV%, ${gaa(x.s).toFixed(2)} GAA, ${x.score.toFixed(1)} PS`
  // The Conn Smythe (Sean 2026-12-04): the most point shares over the playoffs, goalies included, on
  // the Cup winner; or on the team that lost the final, if its best is 20% better than the winner's.
  const playoffIds = new Set(f.schedule.games.filter((g) => g.type === 'playoff').map((g) => g.id))
  const po = playerStats(f.season, (id) => playoffIds.has(id))
  const poTeams = new Map<string, { key: string; gp: number; gf: number; ga: number; pts: number }>()
  for (const r of Object.values(f.season.results)) {
    if (!playoffIds.has(r.id)) continue
    for (const [me, op] of [['home', 'away'], ['away', 'home']] as const) {
      const t = poTeams.get(r[me].key) ?? { key: r[me].key, gp: 0, gf: 0, ga: 0, pts: 0 }
      t.gp++; t.gf += r[me].goals; t.ga += r[op].goals; if (r[me].goals > r[op].goals) t.pts += 2
      poTeams.set(r[me].key, t)
    }
  }
  const poPs = seasonPointShares(po.skaters, po.goalies, (t, n) => pos.get(`${t}|${n}`) === 'D', [...poTeams.values()]).sort((a, b) => b.ps - a.ps)
  const final = f.playoffs?.rounds?.[f.playoffs.rounds.length - 1]?.[0]
  const loser = final?.teams.find((k) => k !== champ)
  const bestW = champ ? poPs.find((x) => x.team === champ) : undefined, bestL = loser ? poPs.find((x) => x.team === loser) : undefined
  const smythe = bestL && (!bestW || bestL.ps > 1.2 * bestW.ps) ? bestL : bestW
  const smytheLine = (x: PsRow) => statsOf(x, po)
  const smytheBox = smythe ? box('Playoff MVP', `<div class="recap-awards">${award('Conn Smythe Trophy', smythe.team, smythe.name, smythe.goalie ? 'Goalie' : pos.get(`${smythe.team}|${smythe.name}`) === 'D' ? 'Defenceman' : 'Forward', smytheLine(smythe))}</div>`) : ''
  const hart = skaters[0], vezina = goalies[0]
  const awards = box('Awards', `<div class="recap-awards recap-awards-wide">
    ${hart ? award('Hart Trophy', hart.s.team, hart.s.name, hart.pos === 'D' ? 'Defenceman' : 'Forward', line(hart)) : ''}
    ${vezina ? award('Vezina Trophy', vezina.s.team, vezina.s.name, 'Goalie', gline(vezina)) : ''}
    ${norris ? award('Norris Trophy', norris.team, norris.name, 'Defenceman', psOf(norris)) : ''}
    ${calder ? award('Calder Trophy', calder.team, calder.name, calder.goalie ? 'Goalie' : pos.get(`${calder.team}|${calder.name}`) === 'D' ? 'Defenceman' : 'Forward', psOf(calder)) : ''}</div>`)
  // Each division's final standings, conferences in order, divisions alphabetical in each.
  const divs = [...new Set(rows.map((r) => `${r.conference}|${r.division}`))].sort()
  const recCols = f.recordLabel().split('-')
  const divBoxes = divs.map((cd) => {
    const d = cd.split('|')[1], dr = rows.filter((r) => `${r.conference}|${r.division}` === cd)
    return box(esc(d || cd.split('|')[0]), `<table class="recap-table"><thead><tr><th>Team</th><th>GP</th>${recCols.map((x) => `<th>${esc(x)}</th>`).join('')}<th>Pts</th></tr></thead><tbody>${dr.map((r) =>
      `<tr${r.key === f.user.key ? ' class="hl"' : ''}><td>${c.teamTag(r.key)}</td><td>${r.gp}</td>${f.recordText(r).split('-').map((x) => `<td>${x}</td>`).join('')}<td><b>${r.pts}</b></td></tr>`).join('')}</tbody></table>`)
  }).join('')
  const scorers = all.skaters.slice().sort((a, b) => b.pts - a.pts || b.g - a.g).slice(0, 5)
  const leaders = box('Top scorers', `<table class="recap-table"><thead><tr><th>Player</th><th>GP</th><th>G</th><th>A</th><th>P</th></tr></thead><tbody>${scorers.map((s) =>
    `<tr><td>${name(s.team, s.name)}</td><td>${s.gp}</td><td>${s.g}</td><td>${s.a}</td><td><b>${s.pts}</b></td></tr>`).join('')}</tbody></table>`)
  const topG = box('Top goalies', `<table class="recap-table"><thead><tr><th>Goalie</th><th>GP</th><th>SV%</th><th>GAA</th></tr></thead><tbody>${goalies.slice(0, 5).map(({ s }) =>
    `<tr><td>${name(s.team, s.name)}</td><td>${s.gp}</td><td>${sv(s)}</td><td>${gaa(s).toFixed(2)}</td></tr>`).join('')}</tbody></table>`)
  return `<div class="card recap-intro"><div>
      <div class="big">The season is over${champ ? `, and ${esc(f.name(champ))} ${champ === f.user.key ? 'are' : 'have been crowned'} Stanley Cup champions` : ''}.</div>
      <p>Next up: the draft, re-signing your players, and free agency. Here is a recap of last season:</p></div>${c.action ?? ''}</div>
    ${f.playoffs ? box('Playoffs', c.bracketHtml(f.playoffs)) : ''}
    ${smytheBox}
    ${awards}
    <div class="recap-grid recap-divs">${divBoxes}</div>
    <div class="recap-grid">${leaders}${topG}</div>
    ${c.action ? `<div class="card recap-intro recap-end">${c.action}</div>` : ''}`
}

const sv = (g: GoalieTotals) => (g.sa ? (1 - g.ga / g.sa).toFixed(3).replace(/^0/, '') : '-')

export function recapHtml(c: RecapCtx): string {
  const f = c.f, { skaters, goalies, all, bios } = scores(f)
  // Goals against per game, as the Stats page has it (by the game's regulation length).
  const gaa = (g: GoalieTotals) => (g.toiSecs ? (g.ga * c.regulationSeconds) / g.toiSecs : 0)
  // Independents aren't a conference: no champion or awards.
  const confList = f.conferenceTournaments().filter(({ name }) => !/^independent/i.test(name))
  const champ = f.playoffs?.champion
  const box = (title: string, body: string, cls = '') => `<div class="box recap-box ${cls}"><h3>${title}</h3>${body}</div>`
  const name = (team: string, n: string) => `<div class="recap-player"><b>${esc(n)}</b><span>${c.teamTag(team)}</span></div>`
  const bracket = f.playoffs ? box('National tournament', c.bracketHtml(f.playoffs)) : ''
  // Conference champions: the regular season's and the tournament's.
  const confRows = confList.map(({ name: conf, t }) => {
    const reg = f.conferenceStandings(conf)[0]?.key, tour = t.on ? f.save.confTournaments?.[conf]?.champion : undefined
    return `<tr><td>${esc(conf)}</td><td>${reg ? c.teamTag(reg) : '-'}</td><td>${t.on ? (tour ? c.teamTag(tour) : '-') : '<span class="note">No tournament</span>'}</td></tr>`
  }).join('')
  const confs = box('Conference champions', `<table class="recap-table"><thead><tr><th>Conference</th><th>Regular season</th><th>Tournament</th></tr></thead><tbody>${confRows}</tbody></table>`)
  const scorers = all.skaters.slice().sort((a, b) => b.pts - a.pts || b.g - a.g).slice(0, 5)
  const leaders = box('Top scorers', `<table class="recap-table"><thead><tr><th>Player</th><th>GP</th><th>G</th><th>A</th><th>P</th></tr></thead><tbody>${scorers.map((s) =>
    `<tr><td>${name(s.team, s.name)}</td><td>${s.gp}</td><td>${s.g}</td><td>${s.a}</td><td><b>${s.pts}</b></td></tr>`).join('')}</tbody></table>`)
  const topG = box('Top goalies', `<table class="recap-table"><thead><tr><th>Goalie</th><th>GP</th><th>SV%</th><th>GAA</th></tr></thead><tbody>${goalies.slice(0, 5).map(({ s }) =>
    `<tr><td>${name(s.team, s.name)}</td><td>${s.gp}</td><td>${sv(s)}</td><td>${gaa(s).toFixed(2)}</td></tr>`).join('')}</tbody></table>`)
  const line = (x: Scored<SkaterTotals>) => `${x.s.g} G, ${x.s.a} A, ${x.s.pts} P, ${x.score.toFixed(1)} PS`
  const gline = (x: Scored<GoalieTotals>) => `${sv(x.s)} SV%, ${gaa(x.s).toFixed(2)} GAA, ${x.score.toFixed(1)} PS`
  // A winner: his class (by his NCAA seasons before this one), nationality and draft status.
  const CLASS = ['Freshman', 'Sophomore', 'Junior', 'Senior']
  // His flag, preferred lineup position (C, LW, RW, LD, RD, G) and class; then his draft status.
  const facts = (team: string, n: string, position: string) => {
    const b = bios.get(`${team}|${n}`), yrs = b?.leagueSeasons ?? 0
    const cls = CLASS[yrs] ?? 'Graduate student'
    const t = f.team(team), k = t.players.findIndex((p) => p.name === n), role = k >= 0 ? rolesOf(t)[k] : undefined
    const pref = role === 'G' ? 'G' : k >= 0 && role ? prefFor(t.players[k] as never, role) : undefined
    return `<div class="note recap-facts">${b?.nationality ? flagHtml(b.nationality) : ''}<span>${esc(pref ?? position)} - ${cls}</span></div><div class="note">${draftText(b ?? null)}</div>`
  }
  // His photo and ratings chart beside him.
  const visuals = (team: string, n: string) => {
    const t = f.team(team), k = t.players.findIndex((p) => p.name === n), roles = rolesOf(t)
    if (k < 0) return ''
    return `<canvas class="recap-photo" data-photo="${esc(team)}|${k}"></canvas><div class="recap-spider">${spiderFor(t.players[k].attributes, roles[k] === 'G')}</div>`
  }
  const award = (title: string, team: string, n: string, position: string, what: string) => `<div class="recap-award">
    <div class="recap-award-title">${title}</div><div class="recap-award-info">${name(team, n)}${facts(team, n, position)}<div class="recap-award-line">${what}</div></div>
    ${visuals(team, n)}</div>`
  const hobey = skaters[0], richter = goalies[0]
  const awards = box('Awards', `<div class="recap-awards">
    ${hobey ? award('Hobey Baker Award', hobey.s.team, hobey.s.name, hobey.pos === 'D' ? 'Defenceman' : 'Forward', line(hobey)) : ''}
    ${richter ? award('Mike Richter Award', richter.s.team, richter.s.name, 'Goalie', gline(richter)) : ''}</div>`)
  const confAwards = confList.map(({ name: conf }) => {
    const p = skaters.find((x) => x.conf === conf), g = goalies.find((x) => x.conf === conf)
    return `<tr><td>${esc(conf)}</td><td>${p ? `${name(p.s.team, p.s.name)}<div class="note">${line(p)}</div>` : '-'}</td><td>${g ? `${name(g.s.team, g.s.name)}<div class="note">${gline(g)}</div>` : '-'}</td></tr>`
  }).join('')
  const confBox = box('Conference awards', `<table class="recap-table"><thead><tr><th>Conference</th><th>Player of the year</th><th>Goalie of the year</th></tr></thead><tbody>${confAwards}</tbody></table>`)
  return `<div class="card recap-intro"><div>
      <div class="big">The season is over${champ ? `, and ${esc(f.name(champ))} has been crowned champion` : ''}.</div>
      <p>It is now time to take care of important business on signing day, in the transfer portal, and with your player development staff. Here is a recap of last season:</p></div>${c.action ?? ''}</div>
    ${bracket}
    <div class="recap-grid">${awards}${confs}${leaders}${topG}</div>
    ${confBox}
    ${c.action ? `<div class="card recap-intro recap-end">${c.action}</div>` : ''}`
}

// Draws the award winners' photos (after the recap is on the page).
export function drawRecapPhotos(el: HTMLElement, f: Franchise, game: GameConfig) {
  el.querySelectorAll<HTMLCanvasElement>('canvas[data-photo]').forEach((c) => {
    const [team, k] = (c.dataset.photo ?? '').split('|')
    const draw = photoDrawer(f, game, team, Number(k))
    if (draw) draw(c)
  })
}
