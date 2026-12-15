// A team's ratings on the F-S scale, from its lines as it plays now (the season's lines):
//   Star power   the first forward line and defence pair together (Scoring 1)
//   Depth        the second and third forward lines and defence pairs (Scoring 2 and Checking)
//   Goaltending  the starter (Scoring 1's goalie) three times, the backup once
//   Forwards     the forward lines, the first 3 times, the second twice, the third once
//   Defense      the defence pairs, weighted the same way
// A player's rating is his overall (NOSE4Web's), placed on the letter bands: 25-29 F, 29-38 E,
// 38-47 D, 47-63 C, 63-81 B, 81-99 A, 99-100 S.
import { overallRating } from '../../../NOSE4Web Source/src/core/rating'
import type { GameConfig } from '../../../NOSE4Web Source/src/core/games'
import { spider, RATING_LETTERS, GRADE_COLOURS } from './player-card'
import { esc } from './views'

const BANDS = [25, 29, 38, 47, 63, 81, 99, 100]
// An overall as a step 0-6 (rounding to the letter whose band it is in).
export function overallStep(ovr: number): number {
  if (ovr >= 99) return 6
  for (let i = 0; i < 6; i++) if (ovr < BANDS[i + 1]) return Math.max(0, i + (Math.max(ovr, BANDS[i]) - BANDS[i]) / (BANDS[i + 1] - BANDS[i]) - 0.5)
  return 6
}
// The overall at a step (overallStep backwards).
export function stepOverall(step: number): number {
  const x = Math.max(0, Math.min(6, step)), i = Math.min(5, Math.floor(x + 0.5)), frac = x + 0.5 - i
  return Math.round(BANDS[i] + Math.max(0, Math.min(1, frac)) * (BANDS[i + 1] - BANDS[i]))
}
export const overallLetter = (ovr: number) => RATING_LETTERS[Math.round(overallStep(ovr))]

const SC1 = 1, SC2 = 2, CHK = 3
const G = 0, LD = 1, RD = 2, LW = 3, C = 4, RW = 5
type T = { players: { attributes: number[] }[]; lines: number[][]; goalieNibbles: number[]; goalieOrder?: number[] }

export function teamAxes(team: T, game: GameConfig): { label: string; value: number }[] {
  const goalies = (() => { for (let i = 3; i >= 0; i--) if (team.goalieNibbles[i]) return i + 1; return 0 })()
  const ovr = (p: number) => (p > 0 && team.players[p - 1] ? overallStep(overallRating(team.players[p - 1].attributes, p <= goalies, game)) : 0)
  const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0)
  const fwd = (l: number) => avg([LW, C, RW].map((s) => team.lines[l]?.[s] ?? 0).filter((p) => p > 0).map(ovr))
  const def = (l: number) => avg([LD, RD].map((s) => team.lines[l]?.[s] ?? 0).filter((p) => p > 0).map(ovr))
  const unit = (l: number) => avg([LW, C, RW, LD, RD].map((s) => team.lines[l]?.[s] ?? 0).filter((p) => p > 0).map(ovr))
  const starter = team.lines[SC1]?.[G] || 1
  const others = Array.from({ length: goalies }, (_, i) => i + 1).filter((g) => g !== starter)
  const named = team.goalieOrder?.[1]
  const backup = named && named !== starter && named <= goalies ? named : others.sort((a, b) => ovr(b) - ovr(a))[0]
  const goaltending = backup ? (3 * ovr(starter) + ovr(backup)) / 4 : ovr(starter)
  const w = (f: (l: number) => number) => (3 * f(SC1) + 2 * f(SC2) + f(CHK)) / 6
  return [
    { label: 'Star power', value: unit(SC1) / 6 },
    { label: 'Depth', value: avg([unit(SC2), unit(CHK)]) / 6 },
    { label: 'Goaltending', value: goaltending / 6 },
    { label: 'Forwards', value: w(fwd) / 6 },
    { label: 'Defense', value: w(def) / 6 },
  ]
}

export const teamSpider = (team: T, game: GameConfig, compact = false) => spider(teamAxes(team, game), compact)

// The same five as small cards, styled as the Lines page's player cards: the letter on its colour,
// the name under it (the header, Today's next game).
export function teamGrades(team: T, game: GameConfig): string {
  const axes = teamAxes(team, game)
  const grade = (v: number) => Math.max(0, Math.min(6, Math.round(v * 6)))
  return `<div class="team-grades">${axes.map((a) => `<div class="tg-card"><div class="tg-grade" style="background:${GRADE_COLOURS[grade(a.value)]}">${RATING_LETTERS[grade(a.value)]}</div><div class="tg-name">${esc(a.label)}</div></div>`).join('')}</div>`
}

// The pre-game screen (Sean 2026-11-28): both teams' webs on the one chart, to compare; each
// corner's grades as away then home, each in its team's colour.
export const MATCHUP_COLOURS = { away: '#5ec8e5', home: '#f2a33a' }
export function matchupSpider(away: T, home: T, game: GameConfig, awayName: string, homeName: string): string {
  const a = teamAxes(away, game), h = teamAxes(home, game)
  const W = 480, H = 340, cx = W / 2, cy = H / 2 + 12, R = 100, n = a.length
  const SHORT: Record<string, string> = { 'Star power': 'Stars', Goaltending: 'Goalies' }
  const pt = (i: number, r: number) => { const t = -Math.PI / 2 + (i * 2 * Math.PI) / n; return [cx + r * Math.cos(t), cy + r * Math.sin(t)] }
  const ring = (f: number) => a.map((_, i) => pt(i, R * f).join(',')).join(' ')
  const shape = (xs: typeof a, c: string) => `<polygon points="${xs.map((x, i) => pt(i, R * Math.max(0.04, x.value)).join(',')).join(' ')}" class="shape" style="fill:${c}33;stroke:${c}"/>` +
    xs.map((x, i) => { const [px, py] = pt(i, R * Math.max(0.04, x.value)); return `<circle cx="${px}" cy="${py}" r="4" fill="${c}"/>` }).join('')
  const grade = (v: number) => Math.max(0, Math.min(6, Math.round(v * 6)))
  return `<svg class="pc-spider jd-matchup-spider" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(awayName)} and ${esc(homeName)} by category">
    ${[1 / 3, 2 / 3, 1].map((f) => `<polygon points="${ring(f)}" class="ring"/>`).join('')}
    ${a.map((_, i) => { const [x, y] = pt(i, R); return `<line x1="${cx}" y1="${cy}" x2="${x}" y2="${y}" class="axis"/>` }).join('')}
    ${shape(a, MATCHUP_COLOURS.away)}${shape(h, MATCHUP_COLOURS.home)}
    ${a.map((x, i) => {
      const t = -Math.PI / 2 + (i * 2 * Math.PI) / n, c = Math.cos(t), sn = Math.sin(t), [vx, vy] = pt(i, R)
      const line = 24, gap = 16, anchor = Math.abs(c) < 0.3 ? 'middle' : c > 0 ? 'start' : 'end', lx = vx + c * gap
      const ly = sn < -0.6 ? vy - gap - line - 4 : sn > 0.6 ? vy + gap + 4 : vy - line / 2 + sn * gap
      return `<text x="${lx}" y="${ly}" text-anchor="${anchor}" dominant-baseline="middle" style="font-size:22px"><tspan class="lbl">${esc(SHORT[x.label] ?? x.label)}</tspan><tspan x="${lx}" dy="24" class="grade" style="font-size:24px;fill:${MATCHUP_COLOURS.away}">${RATING_LETTERS[grade(x.value)]}</tspan><tspan class="grade" style="font-size:24px;fill:${MATCHUP_COLOURS.home}"> ${RATING_LETTERS[grade(h[i].value)]}</tspan></text>`
    }).join('')}
  </svg>`
}

// A team's best five by overall (NOSE4Web's), for the pre-game screen.
type Named = Omit<T, 'players'> & { players: { name: string; jersey?: number; attributes: number[]; pref?: string; bio?: { position?: string } }[]; forwards?: number }
export function topPlayers(team: Named, game: GameConfig, n = 5): { name: string; jersey?: number; pos: string; overall: number }[] {
  const goalies = (() => { for (let i = 3; i >= 0; i--) if (team.goalieNibbles[i]) return i + 1; return 0 })()
  const pos = (p: Named['players'][number], i: number) => (i < goalies ? 'G' : p.bio?.position ?? p.pref ?? (i < goalies + (team.forwards ?? 0) ? 'F' : 'D'))
  return team.players.map((p: Named['players'][number], i: number) => ({ name: p.name, jersey: p.jersey, pos: pos(p, i), overall: overallRating(p.attributes, i < goalies, game) }))
    .sort((x, y) => y.overall - x.overall).slice(0, n)
}
export function topPlayersHtml(team: Parameters<typeof topPlayers>[0], game: GameConfig): string {
  return `<table class="jd-top"><tbody>${topPlayers(team, game).map((p) => `<tr><td class="num">${p.jersey === undefined ? '' : `#${p.jersey.toString(16)}`}</td><td>${esc(p.name)}</td><td>${esc(p.pos)}</td><td class="num">${p.overall}</td></tr>`).join('')}</tbody></table>`
}
