// A player's ratings moved one step at a time toward a target NHL 94 overall (tools/apply-point-shares.ts,
// tools/apply-ncaa-point-shares.ts): awareness, finesse, shooting and physical ratings first, a step at
// a time on the lowest (up) or highest (down) of them; skating (speed, agility) only once those are all
// at 6 (up) or 1 (down). Goalies: awareness (defensive, puck control), glove and stick sides before
// agility. Stops at the step that gets closest.
import { NHL94_SNES } from '../../NOSE4Web Source/src/core/games'
import { overallRating } from '../../NOSE4Web Source/src/core/rating'

const SKATER_ORDER = [[3, 4], [8, 12], [9, 5], [6, 10]]   // awareness, finesse, shooting, physical
const SKATER_LAST = [[2, 1]]                              // skating
const GOALIE_ORDER = [[4, 5], [12, 13], [10, 11]]         // awareness, glove side, stick side
const GOALIE_LAST = [[1]]                                 // agility (mobility)

const ovr = (a: number[], g: boolean) => overallRating(a, g, NHL94_SNES)

export function scaleTo(attrs: number[], goalie: boolean, target: number): number[] {
  const a = attrs.slice()
  const first = (goalie ? GOALIE_ORDER : SKATER_ORDER).flat()
  const last = (goalie ? GOALIE_LAST : SKATER_LAST).flat()
  for (let n = 0; n < 80; n++) {
    const now = ovr(a, goalie), up = target > now
    if (now === target) break
    const can = (i: number) => (up ? a[i] < 6 : a[i] > 1)
    let pool = first.filter(can)
    if (!pool.length) pool = last.filter(can)
    if (!pool.length) break
    // The lowest (up) or highest (down); ties in the order above.
    const i = pool.reduce((b, x) => (up ? a[x] < a[b] : a[x] > a[b]) ? x : b, pool[0])
    const next = a.slice(); next[i] += up ? 1 : -1
    // A step can leave the overall where it was (a goalie's total is halved, and below 50 the shown
    // overall is half the sum plus 25): keep going then, as the next step will move it (Sean
    // 2026-12-10: a 99th-percentile NCAA goalie stopped at +2). Stop at a step that overshoots.
    const d = Math.abs(ovr(next, goalie) - target), d0 = Math.abs(now - target)
    if (d > d0 || (d === d0 && ovr(next, goalie) !== now)) break
    a[i] = next[i]
  }
  return a
}

// No player's overall moves more than MAX_MOVE either way (Sean 2026-12-10). A step can jump past the
// cap (a goalie's awareness is worth 4 or 5): aim lower until the result is inside it.
export const MAX_MOVE = 15
export function scaleCapped(attrs: number[], goalie: boolean, target: number): number[] {
  const from = ovr(attrs, goalie)
  let aim = Math.max(from - MAX_MOVE, Math.min(from + MAX_MOVE, target))
  for (;;) {
    const a = scaleTo(attrs, goalie, aim)
    if (Math.abs(ovr(a, goalie) - from) <= MAX_MOVE || aim === from) return a
    aim += aim > from ? -1 : 1
  }
}
