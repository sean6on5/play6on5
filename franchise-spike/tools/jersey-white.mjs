// Standardize the whites on jerseys in every team look (Sean, 2026-12-12).
//
//   node tools/jersey-white.mjs [--dry-run] <folder or file> ...   (Standardize Jersey White.bat)
//
// SNES colours, as red-green-blue levels 0-31:  31-31-31 -> 31-31-30  and  29-29-29 -> 24-24-23.
// Only the uniform colours change: each look's "palette" (home and away strips, 32 colours) and each
// alternate jersey's "palette". Logos, centre ice, banners and score logos keep their colours.
// A prepared season's league.json (public/presets/<season>/league.json) gets the same change to each
// team's built-in "palette", for teams no team look covers (2026-12-12). A season's default set-up
// (setup.nhl94setup, gzipped: NCAA 2026-27) gets it in each of its team edits' palettes.
// A changed file's original is copied to _backup-jersey-white-<date>\ first (same folders inside).
import { readFileSync, writeFileSync, readdirSync, statSync, mkdirSync, copyFileSync } from 'node:fs'
import { join, relative, dirname, resolve, basename } from 'node:path'
import { gunzipSync, gzipSync } from 'node:zlib'

const args = process.argv.slice(2), dry = args.includes('--dry-run')
const roots = args.filter((a) => a !== '--dry-run')
const word = (r, g, b) => (b << 10) | (g << 5) | r   // SNES 0bbbbbgggggrrrrr
const SWAP = new Map([[word(31, 31, 31), word(31, 31, 30)], [word(29, 29, 29), word(24, 24, 23)]])
const stamp = new Date().toISOString().slice(0, 10)
const backup = resolve(`_backup-jersey-white-${stamp}`)

const files = []
const walk = (p) => {
  if (statSync(p).isDirectory()) { for (const f of readdirSync(p).sort()) walk(join(p, f)) }
  else if (p.toLowerCase().endsWith('.json') && !/[\\/]presets[\\/]/i.test(p) || basename(p) === 'league.json' || p.toLowerCase().endsWith('.nhl94setup')) files.push(p)
}
for (const r of roots) walk(r)

const recolor = (pal) => {
  let n = 0
  if (!Array.isArray(pal)) return 0
  pal.forEach((v, i) => { const to = SWAP.get(v & 0x7fff); if (to !== undefined) { pal[i] = to; n++ } })
  return n
}
let changedFiles = 0, changedColours = 0
for (const f of files) {
  let data, bytes = readFileSync(f)
  const zipped = bytes[0] === 0x1f && bytes[1] === 0x8b
  try { data = JSON.parse((zipped ? gunzipSync(bytes) : bytes).toString('utf8')) } catch { console.log(`  skipped (not JSON): ${f}`); continue }
  let n = 0
  if (basename(f) === 'league.json' && Array.isArray(data?.teams)) for (const t of data.teams) n += recolor(t.palette)
  else if (data?.setup?.teamEdits) for (const e of Object.values(data.setup.teamEdits)) { n += recolor(e?.palette); for (const alt of e?.alternates ?? []) n += recolor(alt.palette) }
  else if (data?.file !== 'NHL94 Franchise team looks' || !Array.isArray(data.looks)) continue
  for (const look of data.looks ?? []) {
    if (look.platform && look.platform !== 'snes') { console.log(`  skipped (not a SNES look): ${f}`); continue }
    n += recolor(look.palette)
    for (const alt of look.alternates ?? []) n += recolor(alt.palette)
  }
  if (!n) continue
  changedFiles++; changedColours += n
  const root = roots.find((r) => resolve(f).startsWith(resolve(r))) ?? dirname(f)
  console.log(`  ${n} colour${n === 1 ? '' : 's'}: ${relative(dirname(resolve(root)), resolve(f)) || basename(f)}`)
  if (dry) continue
  const keep = join(backup, relative(dirname(resolve(root)), resolve(f)))
  mkdirSync(dirname(keep), { recursive: true }); copyFileSync(f, keep)
  writeFileSync(f, zipped ? gzipSync(JSON.stringify(data)) : JSON.stringify(data))
}
console.log(`\n${dry ? 'Would change' : 'Changed'} ${changedColours} colours in ${changedFiles} of ${files.length} files.`)
if (changedFiles && !dry) console.log(`Originals copied to ${backup}`)
