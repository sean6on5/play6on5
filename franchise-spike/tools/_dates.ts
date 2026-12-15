import fs from 'node:fs'
const { Franchise } = await import('../src/app/franchise')
const { readLeague } = await import('../src/league-data')
const bad: string[] = []
for (const d of fs.readdirSync('public/presets').filter((x) => /^(nhl|ncaa)-/.test(x))) {
  try {
    const league = readLeague({ name: 'league.json', bytes: fs.readFileSync(`public/presets/${d}/league.json`) } as any), structure = JSON.parse(fs.readFileSync(`public/presets/${d}/league_structure.json`, 'utf8'))
    const f = Franchise.setup(league, structure, league.teams[0].league.key)
    const file = JSON.parse(fs.readFileSync(`public/presets/${d}/schedule.json`, 'utf8'))
    const useFile = process.env.FILE === '1'
    if (!process.env.ONLY || d.includes(process.env.ONLY)) {
      f.begin(league.teams[0].league.key, useFile ? file : undefined)
      const t = new Date(`${f.today}T12:00:00Z`)
      if (isNaN(t.getTime())) bad.push(`${d} today=${f.today} games=${f.schedule.games.length} first=${structure.schedule.firstDay} last=${structure.schedule.lastDay}`)
    }
  } catch (e) { bad.push(`${d} error ${(e as Error).message}`) }
}
console.log(bad.length ? bad.join('\n') : 'all good')
