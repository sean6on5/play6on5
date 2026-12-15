// Makes the SNES league for a real NHL season on a NOSE4Web-compatible SNES ROM: every team of the
// season with its roster and lines (NOSE4Web's Real NHL season), a league structure and a schedule.
// Teams the ROM has no place for borrow the look of its All-Star teams. Uses the new NOSE4Web
// (github.com/nhl94dotcom/NOSE4Web) from ~/src/nose-new.
// Usage: tsx tools/snes-season.ts <rom.sfc> <outDir>
import fs from 'node:fs'
import { openRom } from '../../../src/nose-new/src/core/rom'
import { saveProjectFile } from '../../../src/nose-new/src/core/projectfile'
import { parseSeason, applySeason, defaultPlacement, seasonFile } from '../../../src/nose-new/src/core/seasonbuilder'
import { leagueTeams, type LeagueStructure } from '../src/franchise/structure'
import { makeSchedule, checkSchedule } from '../src/franchise/schedule'

const [romPath, out] = process.argv.slice(2)
const SEASONS = '/root/src/nose-new/public/seasons'
const p = openRom(new Uint8Array(fs.readFileSync(romPath)))
const season = parseSeason(JSON.parse(fs.readFileSync(`${SEASONS}/${seasonFile(2025)}`, 'utf8')))
const franchises = JSON.parse(fs.readFileSync(`${SEASONS}/franchises.json`, 'utf8'))

// 1. The season's teams in the ROM's places.
const placement = defaultPlacement(p, season, franchises)
const placed = new Set(placement.filter((x): x is number => x !== null))
const left = season.teams.map((_, i) => i).filter((i) => !placed.has(i))
const allStars = p.teams.map((t, i) => i).filter((i) => placement[i] === null)
console.log('ROM places:', placement.filter((x) => x !== null).length, '| left out:', left.map((i) => season.teams[i].code).join(' '), '| free places:', allStars.join(' '))
const first = applySeason(p, season, placement)
const teams = first.project.teams.filter((_, i) => placement[i] !== null)
const seasonOf: number[] = placement.filter((x): x is number => x !== null)
const lookOf: number[] = placement.flatMap((x, i) => (x === null ? [] : [i]))
const notes = [...first.notes]
// 2. The rest, each in turn in a free (All-Star) place, for its roster and lines; it keeps that place's look.
left.forEach((s, k) => {
  const slot = allStars[k % allStars.length]
  const pl = p.teams.map((_, i) => (i === slot ? s : null))
  const r = applySeason(p, season, pl)
  teams.push(r.project.teams[slot]); seasonOf.push(s); lookOf.push(slot)
  notes.push(...r.notes)
})

// 3. The league structure: today's four divisions, 82 games.
const DIVISIONS: Record<string, string[]> = {
  Atlantic: ['BOS', 'BUF', 'DET', 'FLA', 'MTL', 'OTT', 'TBL', 'TOR'],
  Metropolitan: ['CAR', 'CBJ', 'NJD', 'NYI', 'NYR', 'PHI', 'PIT', 'WSH'],
  Central: ['CHI', 'COL', 'DAL', 'MIN', 'NSH', 'STL', 'UTA', 'WPG'],
  Pacific: ['ANA', 'CGY', 'EDM', 'LAK', 'SEA', 'SJS', 'VAN', 'VGK'],
}
const CONFERENCE: Record<string, string> = { Atlantic: 'Eastern', Metropolitan: 'Eastern', Central: 'Western', Pacific: 'Western' }
const RIVAL: Record<string, string> = {
  BOS: 'MTL', MTL: 'BOS', TOR: 'OTT', OTT: 'TOR', BUF: 'TOR', DET: 'TOR', TBL: 'FLA', FLA: 'TBL',
  NYR: 'NYI', NYI: 'NYR', NJD: 'NYR', PHI: 'PIT', PIT: 'PHI', WSH: 'PIT', CAR: 'WSH', CBJ: 'PIT',
  CHI: 'STL', STL: 'CHI', COL: 'DAL', DAL: 'COL', MIN: 'WPG', WPG: 'MIN', NSH: 'CHI', UTA: 'COL',
  EDM: 'CGY', CGY: 'EDM', VAN: 'SEA', SEA: 'VAN', LAK: 'ANA', ANA: 'LAK', SJS: 'LAK', VGK: 'LAK',
}
// Arenas in 2025-26 (the ROM's teams keep their 1993-94 ones otherwise).
const ARENA: Record<string, string> = {
  ANA: 'Honda Center', BOS: 'TD Garden', BUF: 'KeyBank Center', CGY: 'Scotiabank Saddledome', CAR: 'Lenovo Center',
  CHI: 'United Center', COL: 'Ball Arena', CBJ: 'Nationwide Arena', DAL: 'American Airlines Center', DET: 'Little Caesars Arena',
  EDM: 'Rogers Place', FLA: 'Amerant Bank Arena', LAK: 'Crypto.com Arena', MIN: 'Grand Casino Arena', MTL: 'Bell Centre',
  NSH: 'Bridgestone Arena', NJD: 'Prudential Center', NYI: 'UBS Arena', NYR: 'Madison Square Garden', OTT: 'Canadian Tire Centre',
  PHI: 'Xfinity Mobile Arena', PIT: 'PPG Paints Arena', SJS: 'SAP Center', SEA: 'Climate Pledge Arena', STL: 'Enterprise Center',
  TBL: 'Benchmark International Arena', TOR: 'Scotiabank Arena', UTA: 'Delta Center', VAN: 'Rogers Arena', VGK: 'T-Mobile Arena',
  WSH: 'Capital One Arena', WPG: 'Canada Life Centre',
}
const divisionOf = Object.fromEntries(Object.entries(DIVISIONS).flatMap(([d, ks]) => ks.map((k) => [k, d])))
const withLeague = teams.map((t, i) => {
  const key = season.teams[seasonOf[i]].code
  if (!divisionOf[key]) throw new Error(`No division for ${key}`)
  const names = t.names.slice(); names[3] = ARENA[key] ?? names[3]
  return { ...t, names, freeBytes: undefined, league: { key, conference: CONFERENCE[divisionOf[key]], division: divisionOf[key], rival: RIVAL[key], look: lookOf[i] } }
})
const structure: LeagueStructure = {
  file: 'NHL94 Franchise league structure', format: 1, name: 'NHL 2025-26', season: '2025-26',
  era: { goals: 3.08, shots: 27.6, savePct: 0.896 },   // Hockey-Reference, 2025-26
  conferences: [{ name: 'Eastern', divisions: ['Atlantic', 'Metropolitan'] }, { name: 'Western', divisions: ['Central', 'Pacific'] }],
  schedule: {
    gamesPerTeam: 82, gamesPerOpponent: { division: 4, conference: 3, nonConference: 2 },
    trimOrder: ['division'], addOrder: ['conference', 'division'],
    firstDay: '2025-10-07', lastDay: '2026-04-16',
    noGames: ['2025-12-24', '2025-12-25', '2025-12-26', ...Array.from({ length: 19 }, (_, i) => `2026-02-${String(6 + i).padStart(2, '0')}`)],
  },
} as LeagueStructure

// 4. The league file: NOSE4Web's project file for the ROM, with every team of the season, and each
// team's logos and banners from the place whose look it has.
const file = JSON.parse(saveProjectFile(first.project, p, 'NHL 2025-26 (SNES SA-1)'))
file.teams = withLeague
const remap = (byTeam: Record<string, unknown> | undefined) => byTeam && Object.fromEntries(lookOf.flatMap((slot, i) => (byTeam[slot] === undefined ? [] : [[i, byTeam[slot]]])))
if (file.snesPictures) file.snesPictures = { logos: remap(file.snesPictures.logos), centreIce: remap(file.snesPictures.centreIce) }
file.menuPalettes = remap(file.menuPalettes) ?? {}
file.franchise = { season: season.season, lookFrom: lookOf.map((slot) => p.teams[slot].names.slice(0, 3).join(' ').trim()) }
fs.mkdirSync(out, { recursive: true })
fs.writeFileSync(`${out}/nhl94snes_2025-26_league.json`, JSON.stringify(file))
fs.writeFileSync(`${out}/league_structure.json`, JSON.stringify(structure, null, 2))

const refs = leagueTeams(withLeague as any, structure)
const schedule = makeSchedule(refs, structure, 2026)
const check = checkSchedule(schedule, refs, structure)
fs.writeFileSync(`${out}/schedule.json`, JSON.stringify(schedule))
console.log('teams', refs.length, '| games', schedule.games.length, '| check', JSON.stringify(check).slice(0, 300))
for (let i = 0; i < teams.length; i++) {
  const t = withLeague[i], ps = t.players
  if (i >= placement.filter((x) => x !== null).length || i % 8 === 0) console.log(`${t.league.key.padEnd(4)} ${t.names.slice(0, 3).join(' / ').padEnd(36)} look: ${p.teams[lookOf[i]].names[2].padEnd(12)} roster ${ps.length} G${t.goalieNibbles.filter(Boolean).length} F${t.forwards} D${t.defense} | ${ps.slice(0, 3).map((x: any) => x.name).join(', ')}`)
}
console.log('notes:', notes.slice(0, 12).join(' || '))
