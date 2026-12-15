// The NHL off-season's state (Sean 2026-12-04): end of season → retirements → draft → re-sign →
// free agency → player development → next season's set-up → the new season. Kept in the save.
import type { GameConfig } from '../../../NOSE4Web Source/src/core/games'
import { overallRating } from '../../../NOSE4Web Source/src/core/rating'
import type { Franchise } from './franchise'
import type { PlayerBio } from './bio'
import { rolesOf } from '../franchise/expansion'
import { rollRetirements, ageOnJuly1, type RetireCandidate } from '../franchise/retirement'

export interface Retired { name: string; team: string; pos: string; where: RetireCandidate['where']; age: number; ovr: number; goalie: boolean; why: 'age' | 'unsigned' }
export interface NhlOffseason { phase: 'retirements' | 'lottery' | 'draft' | 'resign' | 'fa' | 'development'; retired: Retired[]; draft?: import('./nhl-draft').DraftState; resign?: import('./nhl-resign').ResignState; fa?: import('./nhl-fa').FaState; dev?: import('./nhl-dev').NhlDev }

const hasContract = (b: PlayerBio | undefined) => !!b?.contract?.years?.some((y) => y.major > 0)

// Rolls the retirements and starts the off-season.
export function startNhlOffseason(f: Franchise, game: GameConfig, rnd: () => number = Math.random): NhlOffseason {
  const year = Number(f.structure.season.slice(0, 4)) + 1
  const posOf = new Map<string, string>()
  const cands: RetireCandidate[] = [], nhl = { skaters: [] as number[], goalies: [] as number[] }
  for (const r of f.refs) {
    const t = f.team(r.key), roles = rolesOf(t)
    t.players.forEach((p, i) => {
      const goalie = roles[i] === 'G', b = (p as { bio?: PlayerBio }).bio, ovr = overallRating(p.attributes, goalie, game)
      ;(goalie ? nhl.goalies : nhl.skaters).push(ovr)
      posOf.set(`${r.key}|${p.name}`, String(b?.position ?? (roles[i] === 'D' ? 'D' : 'F')))
      cands.push({ name: p.name, team: r.key, where: 'NHL', age: ageOnJuly1(b?.born as string | undefined, b?.age ?? 0, year), ovr, goalie, unsigned: !hasContract(b) })
    })
  }
  const x = f.extra
  for (const [team, list] of Object.entries(x?.prospects ?? {})) for (const p of list) {
    posOf.set(`${team}|${p.name}`, String(p.bio?.position ?? p.role))
    const goalie = p.role === 'G'
    cands.push({ name: p.name, team, where: 'prospect', age: ageOnJuly1(p.bio?.born as string | undefined, p.bio?.age ?? 0, year), ovr: overallRating(p.attributes, goalie, game), goalie, unsigned: !hasContract(p.bio) })
  }
  for (const p of x?.freeAgentPool ?? []) {
    posOf.set(`|${p.name}`, String(p.bio?.position ?? p.role))
    const goalie = p.role === 'G'
    cands.push({ name: p.name, team: '', where: 'free agent', age: ageOnJuly1(p.bio?.born as string | undefined, p.bio?.age ?? 0, year), ovr: overallRating(p.attributes, goalie, game), goalie, unsigned: true })
  }
  const retired = rollRetirements(cands, nhl, rnd).map(({ unsigned: _u, ...r }) => ({ ...r, pos: r.goalie ? 'G' : posOf.get(`${r.team}|${r.name}`) ?? '' }))
  return (f.save.nhlOffseason = { phase: 'retirements', retired })
}
