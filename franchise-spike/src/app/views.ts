// Small pieces the hub's pages share: dates, records, tables and box scores.
import type { GameResult } from '../franchise/season'
import type { ScheduledGame } from '../franchise/schedule'
import type { Franchise } from './franchise'

export const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!))

export function dateLong(iso: string): string {
  return new Date(iso + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
}
export function dateShort(iso: string): string {
  return new Date(iso + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' })
}
export const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`

// "W 4-2", "L 1-3 OT", "T 2-2 OT" from a team's point of view.
export function resultFor(r: GameResult, key: string): { text: string; kind: 'W' | 'L' | 'T' } {
  const mine = r.home.key === key ? r.home.goals : r.away.goals
  const theirs = r.home.key === key ? r.away.goals : r.home.goals
  const kind = mine > theirs ? 'W' : mine < theirs ? 'L' : 'T'
  return { text: `${kind} ${mine}-${theirs}${r.shootout ? ' SO' : r.overtime ? ' OT' : ''}`, kind }
}

export const sourceLabel = (r: GameResult) => (r.source === 'played' ? 'played' : r.source === 'watched' ? 'watched' : 'sim')

export function table(head: string[], rows: (string | number)[][], opts: { cls?: string; highlight?: (i: number) => boolean } = {}): string {
  return `<table class="${opts.cls ?? ''}"><thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${
    rows.map((r, i) => `<tr${opts.highlight?.(i) ? ' class="mine"' : ''}>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')
  }</tbody></table>`
}

// A finished game's box score, from what was kept with the result.
// ctx: another schedule's game (the World Juniors') and its names.
export function boxScoreHtml(f: Franchise, r: GameResult, ctx?: { game: ScheduledGame; name: (k: string) => string }): string {
  const g = ctx?.game ?? f.game(r.id)!
  const nm: (k: string) => string = ctx?.name ?? ((k: string) => f.name(k))
  return boxScoreOf(r, { away: nm(g.away), home: nm(g.home), when: dateLong(g.date) })
}

// The box score itself, for any game, kept or not (Play Now's too: Sean 2026-12-21, every game
// gets it). names: the two sides' names; when: the line under the score (a date, or "Play Now").
export function boxScoreOf(r: GameResult, names: { away: string; home: string; when: string }): string {
  const nm = (s: 'home' | 'away') => names[s]
  const side = (s: 'home' | 'away') => {
    const line = r.box[s], players0 = r.rosters[s], goalies = s === 'home' ? r.rosters.homeGoalies : r.rosters.awayGoalies
    const players = line.players.slice(0, players0.length).map((p, i) => ({ ...p, name: players0[i], goalie: i < goalies })).filter((p) => p.toiSecs > 0)
    const sk = players.filter((p) => !p.goalie), gs = players.filter((p) => p.goalie)
    return `<h3>${esc(nm(s))} - ${line.goals}</h3>
      <p class="note">Shots ${line.shots} - PP ${line.ppGoals}/${line.powerPlays} - PIM ${line.pim} - Faceoffs ${line.faceoffsWon} - Checks ${line.checks} - Passes ${line.passesMade}/${line.passesTried}</p>
      ${table(['Skater', 'G', 'A', 'P', 'S', 'PIM', 'TOI'], sk.map((p) => [esc(p.name), p.goals, p.assists, p.goals + p.assists, p.shots, p.pim, mmss(p.toiSecs)]), { cls: 'stats' })}
      ${table(['Goalie', 'SA', 'GA', 'SV%', 'TOI'], gs.map((p) => [esc(p.name), p.shots, p.goals, p.shots ? ((p.shots - p.goals) / p.shots).toFixed(3) : '-', mmss(p.toiSecs)]), { cls: 'stats' })}`
  }
  const scoring = r.box.goals.map((x) => {
    const roster = r.rosters[x.side]
    const per = ['1st', '2nd', '3rd', 'OT'][x.period] ?? ''
    const a = x.assists.map((i) => esc(roster[i] ?? '?')).join(', ')
    return `<li><b>${per} ${mmss(x.secs)}</b> ${esc(nm(x.side))}: ${esc(roster[x.scorer] ?? '?')}${x.strength !== 'EV' ? ` (${x.strength})` : ''}${a ? ` - ${a}` : ' - unassisted'}</li>`
  }).join('')
  return `<p class="teams-line">${esc(names.away)} ${r.away.goals}, ${esc(names.home)} ${r.home.goals}${r.shootout ? ' (SO)' : r.overtime ? ' (OT)' : ''}</p>
    <p class="note">${esc(names.when)} - ${sourceLabel(r) === 'sim' ? 'Simulated' : sourceLabel(r) === 'played' ? 'Played' : 'Watched (CPU v CPU)'}</p>
    ${scoring ? `<h3>Scoring</h3><ol class="scoring">${scoring}</ol>` : '<p class="note">No goals.</p>'}
    ${side('away')}${side('home')}`
}
