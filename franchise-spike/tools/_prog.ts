// Runs progression on a league's rosters for a few off-seasons and reports (a check, not the app).
import fs from 'node:fs'
import { overallRating } from '../../NOSE4Web Source/src/core/rating'
import { NHL94_SNES } from '../../NOSE4Web Source/src/core/games'
import { progress, type Role } from '../src/franchise/progression'
import { collegePotential } from '../src/app/bio'
const [id = 'ncaa-2026-27', years = '4'] = process.argv.slice(2)
const lg = JSON.parse(fs.readFileSync(`public/presets/${id}/league.json`, 'utf8'))
const college = id.startsWith('ncaa')
let seed = 1; const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31)
const show: string[] = ['Michael Hage', 'Michael Simpson', 'Rasmus Svartström', 'Émile Guité', 'Sidney Crosby', 'Connor McDavid', 'Macklin Celebrini']
let over = 0, total = 0
for (const t of lg.teams) {
  const g = t.goalieNibbles.filter(Boolean).length
  t.players.forEach((p: any, i: number) => {
    const role: Role = i < g ? 'G' : i < g + t.forwards ? 'F' : 'D'
    const ovr = (a: number[]) => overallRating(a, role === 'G', NHL94_SNES)
    let a = p.attributes.slice(), rises = {}, age = p.bio?.age ?? 22
    const grade = college ? collegePotential(ovr(a), age).grade : p.bio?.potentialGrade
    const plan = undefined   // the suggested plan each year, as CPU teams
    const trail = [`${age}:${ovr(a)}`]
    for (let y = 0; y < Number(years); y++) {
      const r = progress({ attributes: a, role, age, potential: grade, plan, rises, overall: ovr, random: rnd })
      a = r.attributes; rises = r.rises; age++; trail.push(`${age}:${ovr(a)}`)
    }
    total++
    const top = ({ F: 28, E: 37, D: 46, C: 62, B: 80, A: 98, S: 100 } as any)[grade?.[0]] ?? 999
    if (ovr(a) > Math.max(top, ovr(p.attributes))) over++
    if (show.includes(p.name)) console.log(p.name, role, grade, plan, trail.join(' '), JSON.stringify(rises))
  })
}
console.log(`${total} players, ${over} past their potential's cap`)
