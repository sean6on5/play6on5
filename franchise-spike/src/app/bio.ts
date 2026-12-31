// Players' biographies (from a Franchise Hockey Manager season, tools/fhm-season.ts): age, birth,
// nationality, size, draft, experience, career, ability and potential, contract. And the league's
// pools from the same season: each team's prospects, the free agents and the draft.
import { esc } from './views'
import { flagHtml } from './flags'

export interface PlayerBio {
  fhmId?: number
  first?: string; last?: string; nickname?: string
  born?: string; age?: number; height?: number; weight?: number
  birthplace?: string; birthState?: string; nationality?: string; nationality2?: string
  shoots?: 'L' | 'R'; position?: string
  draft?: { year: number; round: number; overall: number; team: string | null } | null
  career?: Career; nhlCareer?: Career; leagueCareer?: Career; leagueSeasons?: number
  ability?: number; potential?: number; potentialGrade?: string; role?: string | null
  contract?: { team: string | null; salary: number; years: { season: string; major: number; minor: number }[]; elc: boolean; ufa: boolean; ntc: boolean; nmc: boolean } | null
  team?: string | null; league?: string | null
}
type Career = { gp: number; g?: number; a?: number; w?: number; l?: number; so?: number; ga?: number; min?: number }

export interface PoolPlayer { name: string; role: 'F' | 'D' | 'G'; attributes: number[]; bio: PlayerBio; number?: number }   // number: his real jersey number, where known
export interface LeagueExtra {
  source: string; season: string; league: string; leagueName: string
  prospects: Record<string, PoolPlayer[]>
  freeAgentPool: PoolPlayer[]
  draftPool: PoolPlayer[]
  // Who owns each pick of the next drafts (the export has no trades: each team its own).
  draftPicks?: { year: number; round: number; team: string; owner: string }[]
  conferencePrestige?: Record<string, number>   // college: each conference's grade (0-100; grades.ts)
}

export const bioOf = (p: unknown): PlayerBio | null => (p && typeof p === 'object' && 'bio' in p ? (p as { bio: PlayerBio }).bio ?? null : null)

const ordinal = (n: number) => { const s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]) }
export const heightText = (inches?: number) => (inches ? `${Math.floor(inches / 12)}-${inches % 12}` : '-')
// (No dollar sign: the game's font has none.)
// Reads money typed as it's shown: "8.15M", "850K", or plain dollars (Sean 2026-12-04).
export function parseMoney(text: string): number {
  const m = String(text).trim().replace(/[$,\s]/g, '').match(/^(\d*\.?\d+)([mk])?$/i)
  if (!m) return NaN
  const n = Number(m[1]), u = (m[2] ?? '').toLowerCase()
  // A bare number under 1,000 is millions (Sean 2026-12-15: "20" was read as $20): 20 = 20M, 0.85 = 850K.
  return Math.round(u === 'm' || (!u && n < 1000) ? n * 1e6 : u === 'k' ? n * 1e3 : n)
}
export const money = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(2).replace(/\.?0+$/, '')}M` : n >= 1e5 ? `${Math.round(n / 1e3)}K` : n >= 1e3 ? `${Number((n / 1e3).toFixed(n >= 1e4 ? 1 : 2))}K` : `${n}`)
const stars = (n?: number) => (n === undefined || isNaN(n) ? '-' : `${n} stars`)
export const POTENTIAL_COLOURS: Record<string, string> = { 'S+': '#ffd24a', S: '#ffd24a', A: '#7fe08a', B: '#7fd6e0', C: '#e8e8e8', D: '#f0b36a', E: '#f08a6a', F: '#ff6b6b', 'F-': '#ff6b6b' }
// College potential (Sean 2026-11-25; FHM's is on the NHL's scale, too low for college players):
// the overall, plus 24 at 17, 20 at 18, 16 at 19, 12 at 20, 8 at 21, 4 at 22, nothing from 23, as a
// grade on the overall's letter bands (25-29 F, 29-38 E, 38-47 D, 47-63 C, 63-81 B, 81-99 A, 99+ S);
// over 100, S+; under 25, F-.
const BANDS: [string, number, number][] = [['F', 25, 29], ['E', 29, 38], ['D', 38, 47], ['C', 47, 63], ['B', 63, 81], ['A', 81, 99], ['S', 99, 100]]
export function collegePotential(ovr: number, age: number | undefined): { value: number; grade: string } {
  const a = age ?? 23
  const value = ovr + (a >= 23 ? 0 : Math.min(24, (23 - a) * 4))
  if (value > 100) return { value, grade: 'S+' }
  if (value < 25) return { value, grade: 'F-' }
  // Plain letters: only S+ (over 100) and F- (under 25) carry a sign (Sean 2026-11-25).
  const [letter] = BANDS.find(([, , h]) => value < h) ?? BANDS[BANDS.length - 1]
  return { value, grade: letter }
}
export const withCollegePotential = (b: PlayerBio | null, ovr: number): PlayerBio | null => {
  if (!b) return b
  const p = collegePotential(ovr, b.age)
  return { ...b, potential: p.value, potentialGrade: p.grade }
}

export const potentialTag = (b: PlayerBio | null) => (b?.potentialGrade ? `<b class="pot" style="color:${POTENTIAL_COLOURS[b.potentialGrade] ?? POTENTIAL_COLOURS[b.potentialGrade[0]] ?? '#e8e8e8'}">${esc(b.potentialGrade)}</b>` : '-')

function careerText(c: Career | undefined, goalie: boolean): string {
  if (!c || !c.gp) return 'none'
  if (goalie) {
    const gaa = c.min ? ` - ${((c.ga ?? 0) * 3600 / c.min).toFixed(2)} GAA` : ''
    return `${c.gp} GP - ${c.w ?? 0}-${c.l ?? 0} - ${c.so ?? 0} SO${gaa}`
  }
  return `${c.gp} GP - ${c.g ?? 0} G - ${c.a ?? 0} A - ${(c.g ?? 0) + (c.a ?? 0)} P`
}
export function draftText(b: PlayerBio | null): string {
  const d = b?.draft
  if (!d) return 'Undrafted'
  return `${d.year} - ${ordinal(d.round)} round, ${ordinal(d.overall)} overall${d.team ? ` - ${esc(d.team)}` : ''}`
}
export function contractText(b: PlayerBio | null): string {
  const c = b?.contract
  if (!c || !c.years.length) return 'None'
  const last = c.years[c.years.length - 1].season
  const flags = [c.elc ? 'entry-level' : '', c.ntc ? 'no-trade' : '', c.nmc ? 'no-move' : ''].filter(Boolean).join(', ')
  return `${money(c.salary)} a year - ${c.years.length} year${c.years.length > 1 ? 's' : ''}, to ${esc(last)}${flags ? ` - ${flags}` : ''} - then ${ufaAtEnd(b) ? 'UFA' : 'RFA'}`
}

// NCAA eligibility (Sean 2026-11-25): four seasons of college hockey, and no more than the
// age-based model allows (approved June 2026): five seasons in a window from his first full-time
// college enrolment or the fall after his 19th birthday, whichever comes first, a season in the
// window counting whether he plays college hockey or not. So an 18-year-old freshman has four, and
// a 22-year-old rookie two. Players in college before it (enrolled by fall 2025) keep their four. Returns his seasons left counting `seasonYear` (the year the season
// starts), or undefined without a birth date. (The fall after his 19th birthday: that year's if he
// turns 19 by September 1, else the next.)
export function ncaaEligibility(b: PlayerBio | null, seasonYear: number): number | undefined {
  if (!b?.born) return undefined
  const [y, m, d] = b.born.split('-').map(Number)
  const turns19 = y + 19, fall19 = m < 9 || (m === 9 && d === 1) ? turns19 : turns19 + 1
  const played = b.leagueSeasons ?? 0
  const enrolled = played > 0 ? seasonYear - played : undefined   // his first college season's fall
  const start = Math.min(fall19, enrolled ?? Infinity)
  const ageBased = 5 - Math.max(0, seasonYear - start)
  // Players already in college before the model (enrolled by fall 2025) keep the four seasons.
  if (enrolled !== undefined && enrolled <= 2025) return Math.max(0, 4 - played)
  return Math.max(0, Math.min(4 - played, ageBased))
}
export const eligibilityText = (n: number | undefined) => (n === undefined ? '-' : n <= 0 ? 'None left' : n === 1 ? 'Final season' : `${n} seasons left`)

// The card's biography: two columns of label and value. `seasonYear`: NCAA, his eligibility then.
export function bioHtml(b: PlayerBio | null, goalie: boolean, league = 'NHL', seasonYear?: number): string {
  if (!b) return ''
  const born = b.born ? `${esc(b.born)}${b.birthplace ? ` - ${esc(b.birthplace)}${b.birthState ? `, ${esc(b.birthState)}` : ''}` : ''}` : '-'
  const nat = [b.nationality, b.nationality2].filter(Boolean).map((x) => flagHtml(x!)).join(' ') || '-'
  // Left: the man; right: his hockey. (Ability is left out: the app's overall stands for it; the
  // career in all leagues is kept in the data but not shown. Sean 2026-11-23.)
  const left: [string, string][] = [
    ['Age', b.age !== undefined ? `${b.age}` : '-'], ['Born', born], ['Nationality', nat],
    ['Height', heightText(b.height)], ['Position', `${esc(b.position ?? '-')}${b.shoots ? goalie ? ` - catches ${b.shoots === 'L' ? 'left' : 'right'}` : ` - shoots ${b.shoots === 'L' ? 'left' : 'right'}` : ''}`],
  ]
  const right: [string, string][] = [
    ['Draft', draftText(b)], ['Experience', `${b.leagueSeasons ?? 0} ${esc(league)} season${b.leagueSeasons === 1 ? '' : 's'}`],
    ...(league === 'NCAA' && seasonYear ? [['Eligibility', eligibilityText(ncaaEligibility(b, seasonYear))] as [string, string]] : []),
    [`${esc(league)} career`, careerText(b.leagueCareer, goalie)],
    ['Potential', potentialTag(b)],
    ['Contract', contractText(b)], ['Role', b.role ? esc(b.role) : '<span class="note">not in the data yet</span>'],
  ]
  const dl = (rows: [string, string][]) => `<dl class="pc-bio">${rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>`
  return `<div class="pc-bio-cols">${dl(left)}${dl(right)}</div>`
}

// Whether a player is an unrestricted free agent when his deal ends (Sean 2026-12-04: the export's own
// flag isn't reliable, e.g. an entry-level deal marked UFA): the NHL's rule, 27 or older on July 1
// after its last season, or 7 NHL seasons by then; otherwise restricted.
export function ufaAtEnd(b: PlayerBio | null | undefined): boolean {
  const c = b?.contract
  if (!c?.years?.length) return true
  const last = c.years.filter((y) => y.major > 0).at(-1) ?? c.years.at(-1)!
  const end = Number(String(last.season).slice(0, 4)) + 1, start = Number(String(c.years[0].season).slice(0, 4))
  let age = (b?.age ?? 0) + (end - start)
  if (b?.born) { const [y, m, d] = String(b.born).split('-').map(Number); age = end - y - (m > 7 || (m === 7 && d > 1) ? 1 : 0) }
  const seasons = Number((b as { leagueSeasons?: number } | undefined)?.leagueSeasons ?? 0) + (end - start)
  return age >= 27 || seasons >= 7
}
