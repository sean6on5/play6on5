// The international pool for a season (Sean 2026-12-15, tools/intl-pools.ts): each country's best
// players outside the NHL, from FHM's export of that season (presets/intl/<season>.json). A season with
// none of its own (one after 2026-27) takes the latest, less anyone who'd be over 40 by then.
import type { WjcPlayer } from '../franchise/wjc'
import { startYearOf } from '../franchise/intl'

let index: Promise<string[]> | null = null
const pools = new Map<string, Promise<WjcPlayer[]>>()
const load = (season: string) => {
  let p = pools.get(season)
  if (!p) { p = fetch(`presets/intl/${season}.json`).then((r) => r.json()).then((d) => d.players as WjcPlayer[]).catch(() => []); pools.set(season, p) }
  return p
}
export async function intlPoolFor(season: string): Promise<WjcPlayer[]> {
  index ??= fetch('presets/intl/index.json').then((r) => r.json()).then((d) => d.seasons as string[]).catch(() => [])
  const seasons = await index
  if (seasons.includes(season)) return load(season)
  const before = seasons.filter((s) => s < season).sort().at(-1)
  if (!before) return []
  const y = startYearOf(season)
  return (await load(before)).filter((p) => { const b = Number(String(p.bio?.born ?? '').slice(0, 4)); return !b || y - b <= 40 })
}
