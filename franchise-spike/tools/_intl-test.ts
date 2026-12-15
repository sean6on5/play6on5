import { HISTORIC, FORMATS, makeIntl, advanceIntl, plannedEvent, slotOptions, eventDays, setupDay, lastDay, seedGroups, defaultCountries, type IntlEvent } from '../src/franchise/intl'
let seed = 7
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 }
function run(e: IntlEvent, verbose = false) {
  const t = makeIntl(e, null, {}, 1)
  while (advanceIntl(t)) {}
  for (let guard = 0; guard < 200; guard++) {
    const g = t.schedule.games.filter((x) => !t.season.results[x.id]).sort((a, b) => a.date.localeCompare(b.date))[0]
    if (!g) break
    let h = Math.floor(rnd() * 5), a = Math.floor(rnd() * 5), ot = false, so = false
    if (h === a && (g.type === 'playoff' || t.tied.style === 'shootout')) { if (rnd() < 0.5) h++; else a++; ot = true; so = g.type !== 'playoff' && rnd() < 0.5 }
    t.season.results[g.id] = { id: g.id, source: 'sim', home: { key: g.home, goals: h }, away: { key: g.away, goals: a }, overtime: ot, shootout: so } as never
    while (advanceIntl(t)) {}
  }
  const days = eventDays(e)
  const bad = t.schedule.games.filter((g) => !days.includes(g.date))
  console.log(`${e.name.padEnd(34)} ${t.status} games=${t.schedule.games.length} medals=${(t.medals ?? []).join(',')} setup=${setupDay(e)} last=${lastDay(e)} ${bad.length ? 'OFF-DAYS ' + bad.map((g) => g.date + ' ' + t.rounds[g.id]).join(';') : ''}`)
  if (verbose) for (const g of t.schedule.games) { const r = t.season.results[g.id]; console.log('  ', g.date, t.rounds[g.id], g.home, r?.home.goals, '-', r?.away.goals, g.away) }
}
for (const e of HISTORIC) run(e, process.argv.includes(e.id))
for (const f of FORMATS.filter((x) => x.customizable)) {
  const n = f.groups.reduce((a, b) => a + b, 0)
  const e = { ...plannedEvent('2031-32', 'mid', 'worldcup')!, format: f.key, groups: seedGroups(defaultCountries(2032, n), f.groups), groupNames: f.groups.map((_, i) => `Group ${'ABCD'[i]}`) }
  run({ ...e, name: f.key })
}
for (const s of ['1987-88', '1991-92', '1975-76', '1983-84', '1980-81', '2026-27', '2027-28', '2029-30', '1931-32', '1957-58']) console.log(s, JSON.stringify(slotOptions(s, 'pre').choices), JSON.stringify(slotOptions(s, 'mid').choices))
console.log(JSON.stringify(plannedEvent('1987-88', 'mid', 'olympics')!.groups), JSON.stringify(plannedEvent('1985-86', 'pre', 'worldcup')))
