// The real 2026-27 World Juniors rosters (Sean 2026-12-30): the rosters the World Juniors start with in a
// 2026-27 season, Tournaments mode and Play Now. Who's on each country's team, and his number, come
// from Wikipedia's page of them (from the IIHF's team rosters; CC BY-SA 4.0), through its API. (Not from
// Elite Prospects: its policy allows no automated reading or use in apps without a licence.)
// Every player is found in FHM's 2026-27 export, by name, country and age, and rated as the World
// Juniors pool is (tools/fhm-season.ts, the NCAA curve).
// Writes public/presets/wjc-2026-27/rosters.json: each country's players (FHM ids, numbers), and in full
// those the pool (pool.json) doesn't have. The rosters as read are kept in tools/data/wjc-rosters-2026-27.json;
// if Wikipedia can't be read, those are used.
// Usage: tsx tools/wjc-rosters.ts [--saved | --page <the API's answer, saved>]   (Update Live Rosters.bat runs it with neither)
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { WJC_COUNTRIES, WJC_GROUPS_2027 } from '../src/franchise/wjc'

const SEASON = '2026-27'
const LG = '../FHM Season Exports/2026-2027.lg'
const KEPT = `tools/data/wjc-rosters-${SEASON}.json`, DIR = `public/presets/wjc-${SEASON}`
const PAGE = '2027_World_Junior_Ice_Hockey_Championships_rosters'
const API = `https://en.wikipedia.org/w/api.php?action=parse&page=${PAGE}&prop=wikitext%7Crevid&format=json&formatversion=2&redirects=1`
type Role = 'F' | 'D' | 'G'
interface Listed { name: string; no: number | null; pos: Role }
interface Kept { fetched: string; source: string; page: string; revision: number; teams: Record<string, Listed[]> }
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type P = { name: string; role: Role; attributes: number[]; pref: string; bio: any }

// ------------------------------------------------------------------ the rosters
// A cell's text: no style, links, templates, references or accents of markup.
const cell = (s: string) => s.replace(/^\|\s*(?:(?:style|align|data-sort-value|class)\s*=[^|]*\|)?/, '').replace(/<ref[^>]*\/>|<ref[\s\S]*?<\/ref>/g, '')
  .replace(/\{\{sort(?:name)?\|([^|}]*)\|([^|}]*)[^}]*\}\}/gi, '$1 $2').replace(/\{\{[^}]*\}\}/g, '').replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1')
  .replace(/\s+\((?:ice )?hockey[^)]*\)/g, '').replace(/'{2,}/g, '').replace(/\((?:[AC]|captain|alternate)\)/gi, '').replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim()
// The page's code for a country where it isn't the app's.
const ISO: Record<string, string> = { CHE: 'SUI', DEU: 'GER', LVA: 'LAT' }
function parse(wikitext: string): Record<string, Listed[]> {
  const teams: Record<string, Listed[]> = {}
  for (const part of wikitext.split(/^===(?!=)/m).slice(1)) {
    const at = /^[^\n]*\{\{ihj\|([A-Z]{3})/.exec(part)?.[1], code = at && (ISO[at] ?? at)
    if (!code) continue
    teams[code] = []
    for (const row of part.split(/^\|-.*$/m).slice(1)) {
      const cells = row.split('\n').filter((l) => /^\|(?!\})/.test(l)).flatMap((l) => l.split(/(?=\|\|)/).map((x) => x.replace(/^\|\|/, '|'))).map(cell)
      if (cells.length < 3 || !/^[GDF]$/.test(cells[0]) || !cells[2]) continue
      teams[code].push({ name: cells[2], no: Number(cells[1]) || null, pos: cells[0] as Role })
    }
  }
  for (const code of [...WJC_GROUPS_2027.A, ...WJC_GROUPS_2027.B]) {
    const n = (r: Role) => (teams[code] ?? []).filter((p) => p.pos === r).length
    // (A few are short on the page: the app adds the best others up to 2 goalies, 6 defencemen and 12 forwards.)
    if (n('G') < 1 || n('G') + n('D') + n('F') < 15) throw new Error(`${code}: only ${n('G')} goalies, ${n('D')} defencemen and ${n('F')} forwards on the page`)
  }
  return teams
}
const keptFrom = (d: { parse: { wikitext: string; revid: number } }): Kept => ({ fetched: new Date().toISOString(), source: 'Wikipedia', page: PAGE, revision: d.parse.revid, teams: parse(d.parse.wikitext) })
const args = process.argv.slice(2)
let kept: Kept | undefined
let fresh = false
if (args.includes('--page')) { kept = keptFrom(JSON.parse(fs.readFileSync(args[args.indexOf('--page') + 1], 'utf8'))); fresh = true }
else if (!args.includes('--saved')) {
  try {
    const res = await fetch(API, { headers: { 'User-Agent': 'nhl94-franchise-live-rosters' } })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    kept = keptFrom(await res.json()); fresh = true
  } catch (e) { console.log(`Wikipedia couldn't be read (${(e as Error).message}). Using the rosters kept from last time.`) }
}
kept ??= JSON.parse(fs.readFileSync(KEPT, 'utf8')) as Kept

// ------------------------------------------------------------------ everyone in FHM of those ages, rated
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wjc-'))
const all = path.join(tmp, 'all.json')
const run = spawnSync(process.execPath, [...process.execArgv, 'tools/fhm-season.ts', LG, '14', path.join(tmp, 'league')], { stdio: ['ignore', 'ignore', 'inherit'], env: { ...process.env, WJC_ALL_OUT: all } })
if (run.status !== 0) { console.error('tools/fhm-season.ts failed. Nothing was changed.'); process.exit(1) }
const people = JSON.parse(fs.readFileSync(all, 'utf8')) as P[]
fs.rmSync(tmp, { recursive: true, force: true })

const LETTERS: Record<string, string> = { ø: 'o', æ: 'ae', đ: 'd', ł: 'l', ß: 'ss' }
const plain = (s: string) => s.toLowerCase().replace(/[øæđłß]/g, (c) => LETTERS[c]).normalize('NFKD').replace(/[^a-z]/g, '')
const only = (xs: P[]) => (xs.length === 1 ? xs[0] : undefined)
// Letters to change to make one name the other.
function apart(a: string, b: string) {
  let row = [...Array(b.length + 1).keys()]
  for (let i = 1; i <= a.length; i++) { const next = [i]; for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); row = next }
  return row[b.length]
}
// A country's own players first (either nationality), then anyone's; not a goalie for a skater. The whole
// name; one of his first names and of his last names (some lists give more of them); a spelling a
// letter or two apart. Of two with one name, the one at the same position, then the better by ability.
function find(e: Listed, nation: string): P | undefined {
  const name = plain(e.name), first = plain(e.name.split(' ')[0]), last = plain(e.name.split(' ').at(-1)!), parts = e.name.split(' ').map(plain)
  const right = people.filter((p) => (p.role === 'G') === (e.pos === 'G'))
  const own = right.filter((p) => p.bio.nationality === nation || p.bio.nationality2 === nation)
  const best = (xs: P[]) => { const at = xs.filter((p) => p.role === e.pos), c = (at.length ? at : xs).slice().sort((a, b) => b.bio.ability - a.bio.ability || b.bio.potential - a.bio.potential); if (xs.length > 1) twice.push(`${e.name}: ${c.map((p) => `${p.name} ${p.bio.born} ${p.bio.team ?? '-'}`).join(' / ')}`); return c[0] }
  const same = (xs: P[]) => { const m = xs.filter((p) => plain(p.name) === name); return m.length ? best(m) : undefined }
  return same(own)
    ?? only(own.filter((p) => (plain(p.bio.first).startsWith(first) || parts.includes(plain(p.bio.first))) && (name.endsWith(plain(p.bio.last)) || plain(p.bio.last).endsWith(last))))
    ?? only(own.filter((p) => apart(plain(p.name), name) <= 2))
    ?? same(right)
}
const twice: string[] = []

// ------------------------------------------------------------------ write
const inPool = new Set((JSON.parse(fs.readFileSync(path.join(DIR, 'pool.json'), 'utf8')).players as P[]).map((p) => p.bio.fhmId))
interface Entry { id: number; no?: number; role?: Role; pref?: string }
const teams: Record<string, Entry[]> = {}, extra: P[] = [], missing: string[] = [], used = new Set<number>()
for (const [code, list] of Object.entries(kept.teams)) {
  const nation = WJC_COUNTRIES.find((c) => c.code === code)!.fhm
  teams[code] = []
  for (const e of list) {
    const p = find(e, nation)
    if (!p || used.has(p.bio.fhmId)) { missing.push(`${code} ${e.name} (${e.pos})`); continue }
    used.add(p.bio.fhmId)
    // A forward on defence for his country, or the other way round: as his country has him.
    const moved = p.role !== e.pos ? { role: e.pos, pref: e.pos === 'D' ? (p.bio.shoots === 'R' ? 'RD' : 'LD') : 'C' } : {}
    teams[code].push({ id: p.bio.fhmId, ...(e.no ? { no: e.no } : {}), ...moved })
    if (!inPool.has(p.bio.fhmId)) extra.push(p)
  }
}
if (fresh) fs.writeFileSync(KEPT, keptText(kept))
fs.writeFileSync(path.join(DIR, 'rosters.json'), JSON.stringify({ file: 'NHL94 Franchise World Juniors rosters', format: 1, season: SEASON, fetched: kept.fetched, source: kept.source, page: kept.page, revision: kept.revision, teams, players: extra }))
function keptText(k: Kept) {
  return `{"fetched":${JSON.stringify(k.fetched)},"source":${JSON.stringify(k.source)},"page":${JSON.stringify(k.page)},"revision":${k.revision},"teams":{\n${Object.entries(k.teams).map(([c, l]) => `"${c}":[\n${l.map((p) => JSON.stringify(p)).join(',\n')}]`).join(',\n')}}}\n`
}
console.log(`World Juniors rosters of ${new Date(kept.fetched).toLocaleDateString('en-CA')}: ${Object.entries(teams).map(([c, l]) => `${c} ${l.length}`).join(', ')}`)
console.log(`${extra.length} of them weren't in the World Juniors pool. Not found in FHM: ${missing.length ? `\n${missing.join('\n')}` : 'none'}`)
if (twice.length) console.log(`Two players of one name (the first was taken):\n${twice.join('\n')}`)
