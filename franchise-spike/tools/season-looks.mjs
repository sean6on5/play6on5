// Sean's default team looks built into each prepared NHL season (2026-11-29).
//
//   node tools/season-looks.mjs "<Team Looks/NHL folder>" public/presets         (Update Season Looks.bat)
//   node tools/season-looks.mjs "<Team Looks/NCAA folder>" public/presets ncaa-   (the same, for NCAA)
//
// The third argument picks the seasons (the start of the preset folder's name; nhl- if left out).
// A team folder holding one look file whose name isn't a year range (Team Looks/NCAA/<team>/<x>.json)
// uses it for every season, and a team found by no folder name uses such a folder whose look has the
// same short name (Team Looks/NCAA/RPI Engineers for the season's Rensselaer Engineers, 2026-12-12).
//
// Team Looks/NHL/<team name>/<years>.json, where years is 1974-1994, 1951 or 2025- (by the year each
// season starts). For each public/presets/nhl-YYYY-YY season, a team whose name (location + name, as
// the season has it) is a folder gets that folder's look for the season, written to the season's
// looks.json (a team looks file: the app applies it as a new season sets up, and in Play Now). The
// look is tied to the season's team (its short name and FHM id), whatever the file says.
import { readFileSync, writeFileSync, readdirSync, existsSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'

const [root, presets, prefix = 'nhl-'] = process.argv.slice(2)
const RANGE = /^(\d{4})(?:-(\d{4})?)?\.json$/
const folders = new Map()
for (const team of readdirSync(root).sort()) {
  const d = join(root, team)
  if (!statSync(d).isDirectory()) continue
  const files = [], all = readdirSync(d).filter((f) => f.toLowerCase().endsWith('.json'))
  if (all.length === 1 && !RANGE.exec(all[0])) { folders.set(team, [[0, 9999, join(d, all[0])]]); continue }
  for (const f of readdirSync(d)) {
    const m = RANGE.exec(f)
    if (!m) { console.log(`  skipped (not a year range): ${team}/${f}`); continue }
    const a = Number(m[1]), b = m[2] ? Number(m[2]) : f.endsWith('-.json') ? 9999 : a
    files.push([a, b, join(d, f)])
  }
  folders.set(team, files.sort((x, y) => x[0] - y[0]))
}
const byKey = new Map()   // a one-look folder's short name -> the folder
for (const [team, files] of folders) for (const [a, b, p] of files) {
  if (a !== 0 || b !== 9999) continue
  try { const k = JSON.parse(readFileSync(p, 'utf8')).looks?.[0]?.team; if (k && !byKey.has(k)) byKey.set(k, team) } catch {}
}
const usedFolders = new Set(), usedFiles = new Set()
for (const sid of readdirSync(presets).filter((p) => p.startsWith(prefix) && existsSync(join(presets, p, 'league.json'))).sort()) {
  const year = Number(sid.slice(prefix.length, prefix.length + 4))
  const league = JSON.parse(readFileSync(join(presets, sid, 'league.json'), 'utf8'))
  const looks = []
  for (const t of league.teams) {
    let full = `${t.names[0]} ${t.names[2]}`.trim()
    if (!folders.has(full) && byKey.has(t.league?.key)) full = byKey.get(t.league.key)
    const files = folders.get(full)
    if (!files?.length) continue
    usedFolders.add(full)
    const pick = files.find(([a, b]) => a <= year && year <= b)?.[2]
    if (!pick) continue
    usedFiles.add(pick)
    const look = { ...JSON.parse(readFileSync(pick, 'utf8')).looks[0] }
    look.team = t.league.key
    if (t.fhm?.teamId !== undefined) look.fhmTeamId = t.fhm.teamId; else delete look.fhmTeamId
    look.from = year; look.to = year
    looks.push(look)
  }
  const out = join(presets, sid, 'looks.json')
  if (looks.length || existsSync(out)) writeFileSync(out, JSON.stringify({ file: 'NHL94 Franchise team looks', version: 1, name: `Default looks ${sid.slice(prefix.length)}`, looks }))
  console.log(`${sid}: ${looks.length} teams`)
}
for (const [team, files] of folders) {
  if (!files.length) continue
  if (!usedFolders.has(team)) console.log(`  NO SEASON HAS A TEAM NAMED: ${team}`)
  for (const [, , p] of files) if (usedFolders.has(team) && !usedFiles.has(p)) console.log(`  never used (no season has the team in those years): ${relative(root, p)}`)
}
