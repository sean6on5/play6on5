// International tournaments' stats and awards (Sean 2026-12-15), for the tournaments and the World
// Juniors alike: the leaders (as the Stats page has them for a season), and once it's over a recap
// (as the season's): the medals, the MVP and the All-Tournament Team, the top scorers and goalies.
// Awards by point shares (sim-point-shares.ts) over every game of the tournament:
//   MVP: the player with the most, goalies included.
//   All-Tournament Team: the 3 forwards, 2 defencemen and the goalie with the most.
import type { GameConfig } from '../../../NOSE4Web Source/src/core/games'
import type { Team } from '../../../NOSE4Web Source/src/core/team'
import { playerStats, type Season, type GoalieTotals, type SkaterTotals } from '../franchise/season'
import { seasonPointShares, type PsRow } from '../franchise/sim-point-shares'
import { rolesOf } from '../franchise/expansion'
import { prefFor } from '../franchise/position-lines'
import { spiderFor } from './player-card'
import { playerAttr, countryPlayerPhoto } from './player-hover'
import type { Franchise } from './franchise'
import { esc, table } from './views'

// What the stats and the recap need of a tournament.
export interface IntlStatsCtx {
  name: string                                   // "2026 Olympics"
  season: Season
  teams: Map<string, { players: { name: string; attributes: number[]; club?: string; bio?: { nationality?: string; age?: number; team?: string; league?: string } }[] }>
  user: string | null
  year: number                                   // the year its season starts (for the country looks)
  medals: string[]                               // gold, silver, bronze (or winner, runner-up)
  medalNames: string[]                           // 'Gold', 'Silver', 'Bronze' ...
  tag: (code: string) => string                  // a country's flag and name
  clubOf: (p: { club?: string; bio?: { team?: string; league?: string } }) => string
  regulationSeconds: number
}

const sv = (g: GoalieTotals) => (g.sa ? (1 - g.ga / g.sa).toFixed(3).replace(/^0/, '') : '-')
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`
const who = (team: string, name: string) => `<span class="who" ${playerAttr(team, name)}>${esc(name)}</span>`

// Each country's games, goals and points (2 a win; 1 a tie or an overtime or shootout loss).
function countryRows(season: Season) {
  const rows = new Map<string, { key: string; gp: number; gf: number; ga: number; pts: number }>()
  for (const r of Object.values(season.results)) {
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

// Each player's role on his country's roster (G, F, D).
function rolesByName(c: IntlStatsCtx) {
  const pos = new Map<string, string>()
  for (const [code, team] of c.teams) { const roles = rolesOf(team as unknown as Team); team.players.forEach((p, i) => pos.set(`${code}|${p.name}`, roles[i])) }
  return pos
}

export function intlAwards(c: IntlStatsCtx) {
  const st = playerStats(c.season), pos = rolesByName(c)
  const ps = seasonPointShares(st.skaters, st.goalies, (t, n) => pos.get(`${t}|${n}`) === 'D', countryRows(c.season)).sort((a, b) => b.ps - a.ps)
  const isD = (x: PsRow) => !x.goalie && pos.get(`${x.team}|${x.name}`) === 'D'
  return {
    st, ps, pos,
    mvp: ps[0] as PsRow | undefined,
    forwards: ps.filter((x) => !x.goalie && !isD(x)).slice(0, 3),
    defence: ps.filter(isD).slice(0, 2),
    goalie: ps.find((x) => x.goalie),
  }
}

// The leaders: scoring, goals, assists and goalies, as the Stats page has a season's.
export function intlLeadersHtml(c: IntlStatsCtx): string {
  const { skaters, goalies } = playerStats(c.season)
  if (!skaters.length) return '<div class="box"><p class="note">No games played yet.</p></div>'
  const per = c.regulationSeconds
  const gaa = (g: GoalieTotals) => (g.toiSecs ? (g.ga * per / g.toiSecs).toFixed(2) : '-')
  const svp = (g: GoalieTotals) => (g.sa ? ((g.sa - g.ga) / g.sa).toFixed(3) : '-')
  const byPts = skaters.slice().sort((a, b) => b.pts - a.pts || b.g - a.g || a.gp - b.gp)
  const skRow = (s: SkaterTotals) => [who(s.team, s.name), c.tag(s.team), s.gp, s.g, s.a, `<b>${s.pts}</b>`, s.ppg, s.gwg, s.shots, s.shots ? (100 * s.g / s.shots).toFixed(1) : '-', s.pim, mmss(s.gp ? s.toiSecs / s.gp : 0)]
  const teamGp = new Map(countryRows(c.season).map((r) => [r.key, r.gp]))
  const gl = goalies.filter((g) => g.sa > 0 && g.gp * 2 >= (teamGp.get(g.team) ?? 0)).sort((a, b) => (b.sa - b.ga) / b.sa - (a.sa - a.ga) / a.sa || b.sa - a.sa)
  const rec = (g: GoalieTotals) => `${g.w}-${g.l}${g.t ? `-${g.t}` : ''}${g.otl ? `-${g.otl}` : ''}`
  return `<div class="box"><h3>Scoring leaders</h3>${table(['Skater', 'Country', 'GP', 'G', 'A', 'P', 'PPG', 'GWG', 'S', 'S%', 'PIM', 'TOI/G'], byPts.slice(0, 25).map(skRow), { cls: 'stats', highlight: (i) => byPts[i].team === c.user })}</div>
    <div class="two"><div class="box"><h3>Goals</h3>${table(['Skater', 'Country', 'G'], skaters.slice().sort((a, b) => b.g - a.g).slice(0, 10).map((s) => [who(s.team, s.name), c.tag(s.team), s.g]), { cls: 'stats' })}</div>
    <div class="box"><h3>Assists</h3>${table(['Skater', 'Country', 'A'], skaters.slice().sort((a, b) => b.a - a.a).slice(0, 10).map((s) => [who(s.team, s.name), c.tag(s.team), s.a]), { cls: 'stats' })}</div></div>
    <div class="box"><h3>Goalies <span class="note">by SV%, at least half their country's games</span></h3>${table(['Goalie', 'Country', 'GP', 'W-L', 'GAA', 'SV%', 'SO', 'SA', 'GA'], gl.slice(0, 15).map((g) => [who(g.team, g.name), c.tag(g.team), g.gp, rec(g), gaa(g), svp(g), g.so, g.sa, g.ga]), { cls: 'stats' })}</div>`
}

// The recap once it's over: the medals, the MVP, the All-Tournament Team, the top scorers and goalies.
export function intlRecapHtml(c: IntlStatsCtx, extra = ''): string {
  const a = intlAwards(c), st = a.st
  const gaa = (g: GoalieTotals) => (g.toiSecs ? (g.ga * c.regulationSeconds) / g.toiSecs : 0)
  const box = (title: string, body: string, cls = '') => `<div class="box recap-box ${cls}"><h3>${title}</h3>${body}</div>`
  const name = (team: string, n: string) => `<div class="recap-player"><b>${who(team, n)}</b><span>${c.tag(team)}</span></div>`
  const player = (x: PsRow) => c.teams.get(x.team)?.players.find((p) => p.name === x.name)
  const position = (x: PsRow) => {
    const team = c.teams.get(x.team), k = team ? team.players.findIndex((p) => p.name === x.name) : -1
    const role = a.pos.get(`${x.team}|${x.name}`)
    if (role === 'G' || x.goalie) return 'G'
    return (k >= 0 && role ? prefFor(team!.players[k] as never, role as 'F' | 'D') : undefined) ?? (role === 'D' ? 'Defenceman' : 'Forward')
  }
  const line = (x: PsRow) => {
    if (x.goalie) { const g = st.goalies.find((y) => y.team === x.team && y.name === x.name); return g ? `${g.gp} GP, ${sv(g)} SV%, ${gaa(g).toFixed(2)} GAA, ${x.ps.toFixed(1)} PS` : '' }
    const s = st.skaters.find((y) => y.team === x.team && y.name === x.name); return s ? `${s.gp} GP, ${s.g} G, ${s.a} A, ${s.pts} P, ${x.ps.toFixed(1)} PS` : ''
  }
  const award = (title: string, x: PsRow) => {
    const p = player(x)
    return `<div class="recap-award">
      <div class="recap-award-title">${title}</div><div class="recap-award-info">${name(x.team, x.name)}
        <div class="note recap-facts"><span>${esc(position(x))}${p?.bio?.age ? ` - age ${p.bio.age}` : ''} - ${esc(p ? c.clubOf(p) : '')}</span></div>
        <div class="recap-award-line">${line(x)}</div></div>
      ${p ? `<canvas class="recap-photo" data-intl-photo="${esc(x.team)}|${esc(x.name)}|${x.goalie ? 1 : 0}"></canvas><div class="recap-spider">${spiderFor(p.attributes, x.goalie)}</div>` : ''}</div>`
  }
  const medals = c.medals.length ? box('Medals', `<table class="recap-table"><tbody>${c.medals.map((k, i) => `<tr${k === c.user ? ' class="hl"' : ''}><td>${esc(c.medalNames[i] ?? '')}</td><td>${c.tag(k)}</td></tr>`).join('')}</tbody></table>`) : ''
  const mvp = a.mvp ? box('Most Valuable Player', `<div class="recap-awards">${award('MVP', a.mvp)}</div>`) : ''
  const team = [...a.forwards.map((x) => ['Forward', x] as const), ...a.defence.map((x) => ['Defence', x] as const), ...(a.goalie ? [['Goalie', a.goalie] as const] : [])]
  const allStars = team.length ? box('All-Tournament Team', `<div class="recap-awards recap-awards-wide">${team.map(([t, x]) => award(t, x)).join('')}</div>`) : ''
  const scorers = st.skaters.slice().sort((x, y) => y.pts - x.pts || y.g - x.g).slice(0, 5)
  const leaders = box('Top scorers', `<table class="recap-table"><thead><tr><th>Player</th><th>GP</th><th>G</th><th>A</th><th>P</th></tr></thead><tbody>${scorers.map((s) =>
    `<tr><td>${name(s.team, s.name)}</td><td>${s.gp}</td><td>${s.g}</td><td>${s.a}</td><td><b>${s.pts}</b></td></tr>`).join('')}</tbody></table>`)
  const gl = a.ps.filter((x) => x.goalie).slice(0, 5).map((x) => st.goalies.find((g) => g.team === x.team && g.name === x.name)!).filter(Boolean)
  const topG = box('Top goalies', `<table class="recap-table"><thead><tr><th>Goalie</th><th>GP</th><th>SV%</th><th>GAA</th></tr></thead><tbody>${gl.map((s) =>
    `<tr><td>${name(s.team, s.name)}</td><td>${s.gp}</td><td>${sv(s)}</td><td>${gaa(s).toFixed(2)}</td></tr>`).join('')}</tbody></table>`)
  const champ = c.medals[0]
  return `<div class="card recap-intro"><div><div class="big">The ${esc(c.name)} ${champ ? `is over, and ${c.tag(champ)} ${c.medalNames[0] === 'Gold' ? 'won gold' : 'won it'}` : 'is over'}.</div>
      <p>Here is a recap of the tournament.</p></div></div>
    <div class="recap-grid">${medals}${mvp}</div>
    ${allStars}
    ${extra}
    <div class="recap-grid">${leaders}${topG}</div>`
}

// Draws the recap's photos (after it's on the page).
export function drawIntlPhotos(el: HTMLElement, f: Franchise, game: GameConfig, c: IntlStatsCtx) {
  el.querySelectorAll<HTMLCanvasElement>('canvas[data-intl-photo]').forEach((cv) => {
    const [code, name, g] = (cv.dataset.intlPhoto ?? '').split('|')
    const p = c.teams.get(code)?.players.find((x) => x.name === name)
    if (!p) return
    void countryPlayerPhoto(f, game, code, c.year, p, g === '1').then((draw) => { if (draw) draw(cv); else cv.remove() })
  })
}
