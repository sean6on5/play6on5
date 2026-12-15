// Team Management > Player Development (Sean 2026-11-25): a development plan for each player on the
// team's roster and in its system (its prospects, where the league has them), for this off-season's
// progression (src/franchise/progression.ts). Only your own team's plans can be picked.
import type { GameConfig } from '../../../NOSE4Web Source/src/core/games'
import { overallRating } from '../../../NOSE4Web Source/src/core/rating'
import type { Franchise } from './franchise'
import { collegePotential, potentialTag, type PlayerBio } from './bio'
import { DEV_PLANS, plansFor, stageOf, suggestPlan, primeDefaults, type PlanKey, type Role } from '../franchise/progression'
import { esc } from './views'

interface Row { name: string; jersey?: number; role: Role; age?: number; ovr: number; bio: PlayerBio; prospect: boolean; attributes: number[] }

type SortKey = 'num' | 'name' | 'pos' | 'age' | 'ovr' | 'pot' | 'stage' | 'plan'
let sortBy: SortKey | null = null
let sortDown = false

// The plans and what each works on, as two 2x2 grids (skaters, goalies).
const PLAN_RATINGS: Record<PlanKey, string[]> = {
  skating: ['Speed', 'Agility'], shooting: ['Shot accuracy', 'Shot power'],
  defense: ['Checking', 'Endurance', 'Defensive awareness'], playmaking: ['Offensive awareness', 'Passing', 'Stick handling'],
  technique: ['Speed', 'Agility'], box: ['Offensive awareness', 'Defensive awareness', 'Puck control'],
  glove: ['Glove right', 'Glove left'], blocker: ['Stick right', 'Stick left'],
}
const planGrid = (title: string, goalie: boolean) => `<div class="plan-grid"><h4>${title}</h4><div class="plan-cells">${DEV_PLANS.filter((p) => p.goalie === goalie).map((p) =>
  `<div class="plan-cell"><b>${esc(p.label)}</b>${PLAN_RATINGS[p.key].map((r) => `<div>${r}</div>`).join('')}</div>`).join('')}</div></div>`

export function renderDevelopmentPage(el: HTMLElement, f: Franchise, game: GameConfig, key: string, onChange: () => void) {
  const mine = key === f.user.key
  const s = f.save.leagueSettings, d = primeDefaults(f.isCollege), start = s?.primeStart ?? d.primeStart, end = s?.primeEnd ?? d.primeEnd
  const ref = f.byKey.get(key)!
  const t = f.league.teams[ref.index] as unknown as { players: { name: string; jersey: number; attributes: number[]; bio?: PlayerBio; pref?: string }[]; goalieNibbles: number[]; forwards: number }
  const g = t.goalieNibbles.filter(Boolean).length
  const pot = (b: PlayerBio, ovr: number) => { if (!f.isCollege) return b; const c = collegePotential(ovr, b.age); return { ...b, potentialGrade: c.grade, potential: c.value } }
  const rows: Row[] = t.players.map((p, i) => {
    const role: Role = i < g ? 'G' : i < g + t.forwards ? 'F' : 'D'
    const ovr = overallRating(p.attributes, role === 'G', game), bio = p.bio ?? ({} as PlayerBio)
    return { name: p.name, jersey: p.jersey, role, age: bio.age, ovr, bio: pot(bio, ovr), prospect: false, attributes: p.attributes }
  })
  // Its prospects (NHL-style leagues).
  const extra = !f.isCollege ? f.extra : undefined
  for (const p of extra?.prospects[key] ?? []) {
    if (rows.some((r) => r.name === p.name)) continue
    const ovr = overallRating(p.attributes, p.role === 'G', game)
    rows.push({ name: p.name, role: p.role, age: p.bio?.age, ovr, bio: p.bio ?? ({} as PlayerBio), prospect: true, attributes: p.attributes })
  }
  const order: Record<Role, number> = { G: 0, F: 1, D: 2 }
  const plans = f.save.devPlans?.[key] ?? {}
  rows.sort((a, b) => Number(a.prospect) - Number(b.prospect) || order[a.role] - order[b.role] || b.ovr - a.ovr)
  // Column sorting as on the Players page (Sean 2026-11-26): a heading sorts by its column, again
  // the other way, a third time back to the list's order. Ovr and Pot start highest first.
  const base = new Map(rows.map((r, i) => [r, i]))
  const POS = ['G', 'C', 'LW', 'RW', 'F', 'LD', 'RD', 'D']
  const stageRank = (age?: number) => (age === undefined ? 9 : ['developing', 'prime', 'declining'].indexOf(stageOf(age, start, end)))
  const value = (r: Row, k: SortKey): number | string => {
    switch (k) {
      case 'num': return r.jersey ?? 999
      case 'name': return r.name.split(' ').slice(-1)[0].toLowerCase() + ' ' + r.name.toLowerCase()
      case 'pos': { const i = POS.indexOf(r.role === 'G' ? 'G' : r.bio.position ?? r.role); return i < 0 ? 99 : i }
      case 'age': return r.age ?? 999
      case 'ovr': return r.ovr
      case 'pot': return r.bio.potential ?? 0
      case 'stage': return stageRank(r.age) * 100 + (r.age ?? 0)
      case 'plan': return plansFor(r.role).find((o) => o.key === (plans[r.name] ?? suggestPlan(r.attributes, r.role)))?.label ?? ''
    }
  }
  if (sortBy) {
    const k = sortBy, dir = (k === 'ovr' || k === 'pot' ? -1 : 1) * (sortDown ? -1 : 1)
    rows.sort((a, b) => { const x = value(a, k), y = value(b, k); return (x < y ? -1 : x > y ? 1 : 0) * dir || base.get(a)! - base.get(b)! })
  }
  const head = (k: SortKey, label: string) => `<th class="sortable${sortBy === k ? ' sorted' : ''}" data-sort="${k}">${label}${sortBy === k ? (sortDown ? ' -' : ' +') : ''}</th>`
  const stageText = (age?: number) => {
    if (age === undefined) return '<span class="note">-</span>'
    const st = stageOf(age, start, end)
    return st === 'developing' ? `Developing <span class="note">(${start - age} yr${start - age === 1 ? '' : 's'} to prime)</span>` : st === 'prime' ? 'In his prime' : 'Declining'
  }
  // Every player has a plan: the one picked, else the suggested one (which CPU teams always use).
  const select = (r: Row) => {
    const opts = plansFor(r.role), suggested = suggestPlan(r.attributes, r.role), now = plans[r.name] ?? suggested
    const label = (k: PlanKey) => `${opts.find((o) => o.key === k)!.label}${k === suggested ? ' (suggested)' : ''}`
    if (!mine) return esc(label(now))
    return `<select data-plan="${esc(r.name)}">${opts.map((o) => `<option value="${o.key}"${now === o.key ? ' selected' : ''}>${esc(label(o.key))}</option>`).join('')}</select>`
  }
  const row = (r: Row) => `<tr><td class="note">${r.jersey !== undefined ? `#${r.jersey.toString(16)}` : ''}</td><td><b>${esc(r.name)}</b>${r.prospect ? ' <span class="note">prospect</span>' : ''}</td>
    <td>${r.role === 'G' ? 'G' : esc(r.bio.position ?? r.role)}</td><td>${r.age ?? '-'}</td><td>${r.ovr}</td><td>${potentialTag(r.bio)}</td><td>${stageText(r.age)}</td><td>${select(r)}</td></tr>`
  el.innerHTML = `<div class="box"><h3>Player Development</h3>
    <p class="note">Each off-season, players who haven't reached their prime yet will improve. Your player development staff has a suggested plan for each player, but you can set a new focus based on the goals for your team. Some seasons, players may improve faster than others, and some they may not improve at all. Older players will begin to regress, but your training plans can help delay these effects.</p>
    <div class="pool-table"><table><thead><tr>${head('num', '#')}${head('name', 'Player')}${head('pos', 'Pos')}${head('age', 'Age')}${head('ovr', 'Ovr')}${head('pot', 'Pot')}${head('stage', 'Stage')}${head('plan', 'Plan')}</tr></thead>
    <tbody>${rows.map(row).join('')}</tbody></table></div></div>
    <div class="box"><h3>Plans</h3><div class="plan-grids">${planGrid('Skaters', false)}${planGrid('Goalies', true)}</div></div>`
  el.querySelectorAll<HTMLElement>('th[data-sort]').forEach((h) => h.addEventListener('click', () => {
    const k = h.dataset.sort as SortKey
    if (sortBy !== k) { sortBy = k; sortDown = false } else if (!sortDown) sortDown = true; else sortBy = null
    renderDevelopmentPage(el, f, game, key, onChange)
  }))
  el.querySelectorAll<HTMLSelectElement>('[data-plan]').forEach((sel) => sel.addEventListener('change', () => {
    const all = { ...(f.save.devPlans ?? {}) }, team = { ...(all[key] ?? {}) }
    team[sel.dataset.plan!] = sel.value as PlanKey
    all[key] = team; f.save.devPlans = all
    onChange()
  }))
}
