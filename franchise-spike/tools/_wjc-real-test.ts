// Checks the real World Juniors rosters through the app's own code: an NHL and an NCAA season's set-up,
// every country's team, and a whole simmed tournament. Usage: tsx tools/_wjc-real-test.ts
import fs from 'node:fs'
import { WjcPage } from '../src/app/wjc-page'
import { countryTeam, advanceWjc } from '../src/franchise/wjc'
import { overallOfPlayer, defaultRoster } from '../src/franchise/wjc'
import { NHL94_SNES as G } from '../../NOSE4Web Source/src/core/games'
globalThis.fetch = (async (u: string) => ({ json: async () => JSON.parse(fs.readFileSync(`public/${u}`, 'utf8')) })) as never
const real = JSON.parse(fs.readFileSync('public/presets/wjc-2026-27/rosters.json', 'utf8'))
for (const id of ['nhl-2026-27', 'ncaa-2026-27']) {
  const league = JSON.parse(fs.readFileSync(`public/presets/${id}/league.json`, 'utf8'))
  const f: any = { isCollege: id.startsWith('ncaa'), refs: league.teams.map((t: any) => ({ key: t.league.key })), team: (k: string) => league.teams.find((t: any) => t.league.key === k), name: (k: string) => k, wjcEnds: 2027, structure: { season: '2026-27' }, save: {}, season: { seed: 5 }, layWjcTeams() {} }
  const page: any = new WjcPage({} as never, () => f, G, { save: async () => {}, refresh() {} } as never)
  page.draft = { groups: { A: ['SWE', 'FIN', 'USA', 'SVK', 'GER'], B: ['CAN', 'CZE', 'SUI', 'RUS', 'NOR'] }, user: 'CAN', roster: null, sort: 'ovr', role: 'F' }
  const html = await page.rosterBuilder('CAN')
  console.log(id, '|', /The default: [^.]*\./.exec(html)![0], '| problem:', page.rosterProblem() || 'none')
  await page.start()
  for (const [code, r] of Object.entries(f.save.wjc.rosters) as [string, any[]][]) {
    const t: any = countryTeam(code, r, league.teams[0], G), want = real.teams[code]
    const ids = new Set(r.map((p) => p.bio.fhmId)), n = (x: string) => r.filter((p) => p.role === x).length
    const nums = new Map(t.players.map((p: any) => [p.bio.fhmId, Number(p.jersey.toString(16))]))
    const avg = (l: any[]) => (l.reduce((s, p) => s + overallOfPlayer(p, G), 0) / l.length).toFixed(1)
    const page2: any[] = await page.eligible(code)
    const bad = t.players.some((p: any) => p.attributes.length !== 14 || p.attributes.some((v: number) => !(v >= 0 && v <= 15))) || t.lines.flat().some((v: number) => Number.isNaN(v))
    console.log(code, `${r.length} (G${n('G')} D${n('D')} F${n('F')})`, want ? `real ${want.filter((e: any) => ids.has(e.id)).length}/${want.length}, numbers as listed ${want.filter((e: any) => e.no && nums.get(e.id) === e.no).length}` : 'no real roster: best available', `ovr ${avg(r)} (best available ${avg(defaultRoster(page2, G))})`, bad ? 'BAD DATA' : '', new Set(nums.values()).size === r.length ? '' : 'DUPLICATE NUMBERS')
  }
}
