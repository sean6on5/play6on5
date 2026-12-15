// NCAA Expected Departures (Sean 2026-11-25): who is expected to leave each college team this
// off-season, and the chances the off-season's rolls will use.
//
// Graduation: players in their final season of eligibility (bio.ts, ncaaEligibility).
//
// Pro signing: over 95 overall 95%, over 90 75%, over 80 50%, over 70 25% (otherwise none), plus 5%
// for each season of NCAA experience, this one included.
//
// Transfer risk, the highest of these (Sean: the highest counts), at most 90%:
// - Playing time (shown ahead of time): a player on Scoring 2 or Checking (or the backup goalie)
//   who would hold his place on the line above on 25% or more of the other teams in his conference
//   (Sean 2026-11-25: the conference, not the nation; Independents against the nation). Teammates ahead
//   of him who graduate or have a 50%+ pro-signing chance count as gone, so he moves up into their
//   places first; the line above is the one above where he'd then be. Chance: 1% for each % of the
//   teams, plus 2% for each overall point above his conference's average for that place.
// - Pro opportunities (shown ahead of time): 80+ overall at a team where the average of its
//   conference prestige and its NHL Potential is below a B. Rising seniors 50%, juniors 35%,
//   sophomores 25%; plus 1% per overall point over 80; 5% more for each letter the conference
//   prestige is below B (5% less for each above), the same for NHL Potential.
// - Title aspirations (only once the season is over): over 75 overall at a team outside KRACH's top
//   25%. Rising seniors 30%, juniors 25%, sophomores 15%; plus 2% for each game the team finished
//   below .500 (losses, overtime ones included, less wins); plus 1% per overall point over 75.
import type { GameConfig } from '../../../NOSE4Web Source/src/core/games'
import type { Team } from '../../../NOSE4Web Source/src/core/team'
import { goalieCount } from '../../../NOSE4Web Source/src/core/team'
import { playerRole } from '../../../NOSE4Web Source/src/core/lines'
import { overallRating } from '../../../NOSE4Web Source/src/core/rating'
import type { Franchise } from './franchise'
import { ncaaEligibility, type PlayerBio } from './bio'
import { gradeStep } from '../franchise/grades'
import type { TeamLeagueEntry } from '../franchise/structure'

const SC1 = 1, SC2 = 2, CHK = 3
const G = 0, LD = 1, RD = 2, LW = 3, C = 4, RW = 5
const LINES = [SC1, SC2, CHK]
const SKATER_SLOTS = [LW, C, RW, LD, RD]
export const SLOT_NAME: Record<number, string> = { [G]: 'G', [LD]: 'LD', [RD]: 'RD', [LW]: 'LW', [C]: 'C', [RW]: 'RW' }
const B = 4   // the letter B's step (grades.ts: F E D C B A S)

export interface DeparturePlayer {
  team: string; p: number; name: string; pos: string; age?: number; ovr: number; bio: PlayerBio
  seasons: number        // NCAA seasons before this one (0: a freshman now)
  eligibility?: number   // seasons left, this one included
  line?: number          // 1-3 (goalies: 1 starter, 2 backup), on even strength
  slot?: number
}
export interface TransferReason { why: 'playing time' | 'pro opportunities' | 'title aspirations'; chance: number; detail: string }
export interface TeamDepartures {
  graduating: DeparturePlayer[]
  pro: { player: DeparturePlayer; chance: number }[]
  transfer: { player: DeparturePlayer; chance: number; reason: TransferReason; others: TransferReason[] }[]
}

const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n)))
export function proChance(ovr: number, seasons: number): number {
  const base = ovr > 95 ? 95 : ovr > 90 ? 75 : ovr > 80 ? 50 : ovr > 70 ? 25 : 0
  return base ? clamp(base + 5 * (seasons + 1)) : 0
}

export function expectedDepartures(f: Franchise, game: GameConfig): Map<string, TeamDepartures> {
  const year = Number(f.structure.season?.slice(0, 4)) || new Date().getFullYear()
  // Everyone, with his place on the lines.
  const players = new Map<string, DeparturePlayer[]>()
  for (const r of f.refs) {
    const team = f.team(r.key) as unknown as Team, goalies = goalieCount(team)
    const list: DeparturePlayer[] = team.players.map((pl, i) => {
      const p = i + 1, bio = ((pl as unknown as { bio?: PlayerBio }).bio ?? {}) as PlayerBio, role = playerRole(team, p)
      return { team: r.key, p, name: pl.name, pos: role === 'goalie' ? 'G' : bio.position ?? (role === 'defence' ? 'D' : 'F'), age: bio.age,
        ovr: overallRating(pl.attributes, p <= goalies, game), bio, seasons: bio.leagueSeasons ?? 0, eligibility: ncaaEligibility(bio, year) }
    })
    for (const l of LINES) for (const s of SKATER_SLOTS) { const p = team.lines[l]?.[s]; const x = p ? list[p - 1] : undefined; if (x && x.line === undefined) { x.line = l; x.slot = s } }
    const order = f.save.goalieOrder?.[r.key] ?? [team.lines[SC1]?.[G], ...Array.from({ length: goalies }, (_, i) => i + 1).filter((g) => g !== team.lines[SC1]?.[G]).sort((a, b) => list[b - 1].ovr - list[a - 1].ovr)]
    order.slice(0, 2).forEach((g, i) => { const x = g ? list[g - 1] : undefined; if (x) { x.line = i + 1; x.slot = G } })
    players.set(r.key, list)
  }
  // Each place's holder on every team, and each conference's average for it.
  const holder = (key: string, line: number, slot: number) => players.get(key)!.find((x) => x.line === line && x.slot === slot)
  const average = new Map<string, number>()
  // Independents aren't a conference: they're measured against the whole nation (Sean 2026-11-26).
  const group = (conf: string) => (conf === 'Independents' ? f.refs : f.refs.filter((r) => r.conference === conf))
  for (const conf of new Set(f.refs.map((r) => r.conference))) for (const l of LINES) for (const s of [G, ...SKATER_SLOTS]) {
    const o = group(conf).map((r) => holder(r.key, l, s)?.ovr).filter((v): v is number => v !== undefined)
    if (o.length) average.set(`${conf}|${l}|${s}`, o.reduce((a, b) => a + b, 0) / o.length)
  }
  // KRACH's top 25% and records, for title aspirations once the season is over.
  const over = !!f.save.playoffs?.champion
  const k = over ? f.krach().slice().sort((a, b) => b.krach - a.krach) : []
  const top = new Set(k.slice(0, Math.ceil(k.length / 4)).map((x) => x.key))
  const records = new Map(f.standings().map((s) => [s.key, s]))

  const out = new Map<string, TeamDepartures>()
  for (const r of f.refs) {
    const list = players.get(r.key)!
    const graduating = list.filter((x) => x.eligibility !== undefined && x.eligibility <= 1)
    const leaving = new Set(graduating.map((x) => x.p))
    const pro = list.filter((x) => !leaving.has(x.p)).map((player) => ({ player, chance: proChance(player.ovr, player.seasons) })).filter((x) => x.chance > 0).sort((a, b) => b.chance - a.chance)
    const gone = new Set([...leaving, ...pro.filter((x) => x.chance >= 50).map((x) => x.player.p)])
    const e = (f.league.teams[r.index] as unknown as { league?: TeamLeagueEntry }).league
    const prestige = f.conferencePrestige(r.conference), nhl = e?.school?.nhlPotential
    const rec = records.get(r.key)
    const below500 = rec ? Math.max(0, rec.l + rec.otl - rec.w) : 0
    const transfer: TeamDepartures['transfer'] = []
    for (const x of list) {
      if (gone.has(x.p)) continue
      const rising = x.seasons   // 0 rising sophomore, 1 junior, 2 senior
      const reasons: TransferReason[] = []
      // Playing time.
      if (x.line && x.line >= 2 && x.slot !== undefined) {
        const ahead = LINES.filter((l) => l < x.line!).map((l) => holder(r.key, l, x.slot!)).filter((h) => h && !gone.has(h.p)).length
        const target = ahead   // the line above where he'd be (0: he'd be on the top line)
        if (target >= 1) {
          const others = group(r.conference).filter((o) => o.key !== r.key).map((o) => holder(o.key, target, x.slot!)).filter((h): h is DeparturePlayer => !!h)
          const share = others.length ? others.filter((h) => x.ovr > h.ovr).length / others.length : 0
          if (share >= 0.25) {
            const avg = average.get(`${r.conference}|${target}|${x.slot}`) ?? x.ovr
            const place = x.slot === G ? 'the starting goalie' : `${target === 1 ? 'Scoring 1' : 'Scoring 2'} ${SLOT_NAME[x.slot]}`
            reasons.push({ why: 'playing time', chance: clamp(share * 100 + 2 * Math.max(0, x.ovr - avg)), detail: `would be ${place} on ${Math.round(share * 100)}% of ${r.conference === 'Independents' ? 'NCAA' : r.conference} teams` })
          }
        }
      }
      // Pro opportunities.
      if (x.ovr >= 80 && prestige !== undefined && nhl !== undefined && (prestige + nhl) / 2 < 64 && rising <= 2) {
        const base = [25, 35, 50][rising]
        reasons.push({ why: 'pro opportunities', chance: clamp(base + (x.ovr - 80) + 5 * (B - gradeStep(prestige)) + 5 * (B - gradeStep(nhl))), detail: 'conference and NHL Potential below a B on average' })
      }
      // Title aspirations, once the season is over.
      if (over && x.ovr > 75 && !top.has(r.key) && rising <= 2) {
        const base = [15, 25, 30][rising]
        reasons.push({ why: 'title aspirations', chance: clamp(base + 2 * below500 + (x.ovr - 75)), detail: 'team outside KRACH\'s top 25%' })
      }
      if (!reasons.length) continue
      reasons.sort((a, b) => b.chance - a.chance)
      // At most 90%: there's always a chance he stays (Sean 2026-11-25).
      if (reasons[0].chance > 0) transfer.push({ player: x, chance: Math.min(90, reasons[0].chance), reason: reasons[0], others: reasons.slice(1) })
    }
    transfer.sort((a, b) => b.chance - a.chance)
    out.set(r.key, { graduating, pro, transfer })
  }
  return out
}
