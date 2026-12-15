import { readSetupOnly } from './league-setup-file'
import { readLooksFile, type LooksFile } from './team-looks'
import { NHL_SEASONS } from './preset-seasons'
import type { FranchiseSave } from './franchise'

// Seasons prepared with the app (public/presets/<id>/: league.json, league_structure.json,
// schedule.json): the start page's "2026-27 (all leagues)" and "Classic" choices. Only league data;
// the ROM is always the user's own.
// `setup`: the preset's default set-up (public/presets/<id>/setup.nhl94setup: a league set-up file's
// set-up alone, gzipped; made by tools/preset-setup.ts from an exported .nhl94league). A new season
// from the preset starts from it instead of a fresh set-up.
export interface Preset { id: string; label: string; kind: 'current' | 'classic'; fileName: string; setup?: boolean }

export const LIVE_PRESET = 'nhl-2026-27-live'
export const PRESETS: Preset[] = [
  { id: 'nhl-2026-27', label: 'NHL', kind: 'current', fileName: 'NHL_2026-27_league.json' },
  // Today's NHL rosters on 2026-27 (Sean 2026-12-09): made by Update Live Rosters.bat (tools/live-rosters.ts).
  { id: LIVE_PRESET, label: 'NHL 2026-27 (live)', kind: 'current', fileName: 'NHL_2026-27_live_league.json' },
  { id: 'ncaa-2026-27', label: 'NCAA', kind: 'current', fileName: 'NCAA_2026-27_league.json', setup: true },   // Sean's (2026-11-24)
  // 2025-26 from FHM like every other season (Sean 2026-12-04).
  { id: 'nhl-2025-26', label: 'NHL 2025-26', kind: 'classic', fileName: 'NHL_2025-26_league.json' },
  { id: 'nhl-2005-06', label: 'NHL 2005-06', kind: 'classic', fileName: 'NHL_2005-06_league.json' },
  { id: 'nhl-1993-94', label: 'NHL 1993-94', kind: 'classic', fileName: 'NHL_1993-94_league.json' },
  { id: 'nhl-1985-86', label: 'NHL 1985-86', kind: 'classic', fileName: 'NHL_1985-86_league.json' },
  { id: 'nhl-1971-72', label: 'NHL 1971-72', kind: 'classic', fileName: 'NHL_1971-72_league.json' },
]
// The rest of NHL history (Sean 2026-11-27: every season), newest first, after the ones above.
for (const id of [...NHL_SEASONS].reverse()) if (!PRESETS.some((p) => p.id === id)) PRESETS.push({ id, label: `NHL ${id.slice(4)}`, kind: 'classic', fileName: `NHL_${id.slice(4)}_league.json` })
PRESETS.sort((a, b) => (a.kind === b.kind ? (a.kind === 'classic' ? b.id.localeCompare(a.id) : 0) : a.kind === 'current' ? -1 : 1))

// 2026-27 (live) is offered only once Update Live Rosters.bat has made it.
export const presetsChecked: Promise<void> = (async () => {
  try {
    const res = await fetch(`presets/${LIVE_PRESET}/league_structure.json`, { cache: 'no-cache' })
    if (res.ok) { JSON.parse(await res.text()); return }
  } catch { /* not made yet */ }
  const i = PRESETS.findIndex((p) => p.id === LIVE_PRESET)
  if (i >= 0) PRESETS.splice(i, 1)
})()
// A preset's season as the start page shows it: 2026-27, 2026-27 (live).
export const presetSeasonLabel = (id: string) => id.replace(/^[a-z]+-/, '').replace(/-live$/, ' (live)')

// The preset's three files, named as the user's own would be.
export async function fetchPreset(p: Preset): Promise<{ league: { name: string; bytes: Uint8Array }; structure: { name: string; bytes: Uint8Array }; schedule: { name: string; bytes: Uint8Array } }> {
  const get = async (file: string, name: string) => {
    const res = await fetch(`presets/${p.id}/${file}`, { cache: 'no-cache' })
    if (!res.ok) throw new Error(`Couldn't load the ${p.label} season (${file}: ${res.status}).`)
    return { name, bytes: new Uint8Array(await res.arrayBuffer()) }
  }
  const [league, structure, schedule] = await Promise.all([get('league.json', p.fileName), get('league_structure.json', 'league_structure.json'), get('schedule.json', 'schedule.json')])
  return { league, structure, schedule }
}

const KEY = 'franchise-preset'
export const presetInUse = (): string | null => { try { return localStorage.getItem(KEY) } catch { return null } }
export const setPresetInUse = (id: string | null) => { try { if (id) localStorage.setItem(KEY, id); else localStorage.removeItem(KEY) } catch { /* not kept */ } }

// The preset's default set-up, if it has one.
export async function fetchPresetSetup(p: Preset): Promise<FranchiseSave | null> {
  if (!p.setup) return null
  const res = await fetch(`presets/${p.id}/setup.nhl94setup`)
  if (!res.ok) return null
  return readSetupOnly(new Uint8Array(await res.arrayBuffer()))
}

// A prepared season's default team looks (Sean's Team Looks, tools/season-looks.py), if it has them.
export async function fetchPresetLooks(id: string): Promise<LooksFile | null> {
  try {
    const res = await fetch(`presets/${id}/looks.json`, { cache: 'no-cache' })
    if (!res.ok) return null
    return readLooksFile(await res.text())
  } catch { return null }
}
