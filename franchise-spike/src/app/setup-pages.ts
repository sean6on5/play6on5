// The new season's set-up pages under Settings (before Begin season):
//   Schedule   how the schedule is made: games per team, the fewest and most games against each
//              kind of opponent, the first and last day; a test schedule to see what comes out.
//   Alignment  conferences and divisions: add, rename and remove them, and move teams between
//              divisions (drag a team, or click it and then click where it goes).
import type { Franchise } from './franchise'
import type { LeagueStructure, OpponentKind } from '../franchise/structure'
import { OPPONENT_KINDS, rangeTotals, scheduleRange } from '../franchise/structure'
import { makeSchedule, checkSchedule, rangeProblems, type Schedule } from '../franchise/schedule'
import { esc, dateLong } from './views'
import { gradeText } from '../franchise/grades'
import { renderCollegeSchedulePage } from './college-schedule-page'

const KIND_LABEL: Record<OpponentKind, string> = {
  division: 'Each division opponent',
  conference: 'Each other team in the conference',
  nonConference: 'Each team in another conference',
}

// ------------------------------------------------------------------ Schedule

export interface ScheduleChoice { file: Schedule | null; useFile: boolean }

export function renderSchedulePage(el: HTMLElement, f: Franchise, choice: ScheduleChoice, onChange: (useFile?: boolean) => void) {
  if (f.collegeRules) { renderCollegeSchedulePage(el, f, choice, onChange); return }
  const s = f.structure.schedule
  const range = scheduleRange(s, f.refs)
  const totals = rangeTotals(f.refs, range)
  const span = (xs: number[]) => (Math.min(...xs) === Math.max(...xs) ? `${xs[0]}` : `${Math.min(...xs)}-${Math.max(...xs)}`)
  const opponents = (k: OpponentKind) => span(totals.map((t) => t.opponents[k]))
  const problems = rangeProblems(f.refs, { ...s, range })
  const fileOk = !!choice.file && choice.file.games.every((g) => f.byKey.has(g.home) && f.byKey.has(g.away))
  const usingFile = choice.useFile && fileOk
  const lo = Math.min(...totals.map((t) => t.lo)), hi = Math.max(...totals.map((t) => t.hi))

  el.innerHTML = `<div class="box">
    <h2>Schedule</h2>
    <p class="note">The schedule is made when you click <b>Begin season</b>, from these settings and the league's alignment. Every team plays as many games at home as away.</p>
    ${choice.file ? `<div class="checks">
      <label class="check"><input type="radio" name="sched-src" value="make" ${usingFile ? '' : 'checked'}> Make the schedule from these settings</label>
      <label class="check"><input type="radio" name="sched-src" value="file" ${usingFile ? 'checked' : ''} ${fileOk ? '' : 'disabled'}> Use the schedule file you loaded (${choice.file.games.length.toLocaleString()} games)${fileOk ? '' : ': it has teams this league doesn\'t'}</label>
    </div>` : ''}
    <fieldset ${usingFile ? 'disabled' : ''} class="sched-rules">
      <div class="grid">
        <label>Games per team <input type="number" id="sr-games" min="2" max="200" value="${s.gamesPerTeam}"></label>
        <label>First day <input type="date" id="sr-first" value="${s.firstDay}"></label>
        <label>Last day <input type="date" id="sr-last" value="${s.lastDay}"></label>
      </div>
      <table class="sched-range"><thead><tr><th>Games against...</th><th>Opponents</th><th>Fewest</th><th>Most</th><th>Each team</th></tr></thead><tbody>
      ${OPPONENT_KINDS.map((k) => `<tr><td>${KIND_LABEL[k]}</td><td>${opponents(k)}</td>
        <td><input type="number" min="0" max="20" data-k="${k}" data-end="0" value="${range[k][0]}"></td>
        <td><input type="number" min="0" max="20" data-k="${k}" data-end="1" value="${range[k][1]}"></td>
        <td class="note">${span(totals.map((t) => t.opponents[k] * range[k][0]))}${range[k][0] !== range[k][1] ? ` to ${span(totals.map((t) => t.opponents[k] * range[k][1]))}` : ''} games</td></tr>`).join('')}
      </tbody></table>
      <p class="${problems.length ? 'error' : 'note'}">${problems.length ? problems.map(esc).join(' ') : `With these limits a team can play ${lo === hi ? lo : `${lo} to ${hi}`} games; each will play ${s.gamesPerTeam}.`}</p>
      ${s.noGames.length ? `<p class="note">No games on ${s.noGames.length} day${s.noGames.length > 1 ? 's' : ''} (holidays and breaks, from the league structure).</p>` : ''}
      <p><button id="sr-test">Make a test schedule</button> <span class="note" id="sr-test-note"></span></p>
    </fieldset>
  </div>`

  el.querySelectorAll<HTMLInputElement>('input[name="sched-src"]').forEach((r) => r.addEventListener('change', () => onChange(r.value === 'file')))
  const save = () => {
    const games = Math.max(2, Math.min(200, Math.round(Number(el.querySelector<HTMLInputElement>('#sr-games')!.value) || s.gamesPerTeam)))
    const next = { ...range }
    el.querySelectorAll<HTMLInputElement>('[data-k]').forEach((inp) => {
      const k = inp.dataset.k as OpponentKind, end = Number(inp.dataset.end)
      const v = Math.max(0, Math.min(20, Math.round(Number(inp.value) || 0)))
      next[k] = end === 0 ? [v, next[k][1]] : [next[k][0], v]
    })
    const first = el.querySelector<HTMLInputElement>('#sr-first')!.value || s.firstDay
    const last = el.querySelector<HTMLInputElement>('#sr-last')!.value || s.lastDay
    f.setScheduleRules({ ...s, gamesPerTeam: games, range: next, firstDay: first, lastDay: last < first ? first : last })
    onChange()
  }
  el.querySelectorAll<HTMLInputElement>('.sched-rules input').forEach((i) => i.addEventListener('change', save))
  el.querySelector('#sr-test')?.addEventListener('click', () => {
    const note = el.querySelector<HTMLElement>('#sr-test-note')!
    try {
      const st: LeagueStructure = { ...f.structure, schedule: { ...s, range } }
      const sch = makeSchedule(f.refs, st, (Math.random() * 2 ** 31) >>> 0)
      const c = checkSchedule(sch, f.refs, st)
      const per = (k: OpponentKind) => span(c.perTeam.map((p) => p.byType[k]))
      note.className = c.problems.length ? 'error' : 'note'
      note.textContent = `${sch.games.length.toLocaleString()} games, ${dateLong(sch.games[0].date)} to ${dateLong(sch.games.at(-1)!.date)}. `
        + `Each team: ${per('division')} division, ${per('conference')} conference and ${per('nonConference')} other-conference games; `
        + `back-to-backs ${span(c.perTeam.map((p) => p.backToBacks))}.${c.problems.length ? ` ${c.problems.slice(0, 3).join(' ')}` : ''} The season's own schedule is made afresh at Begin season.`
    } catch (e) { note.className = 'error'; note.textContent = (e as Error).message }
  })
}

// ------------------------------------------------------------------ Alignment

type Where = Record<string, { conference: string; division: string }>
let picked: string | null = null

function prestigeBox(f: Franchise): string {
  const values = Array.from({ length: 7 }, (_, i) => [8 + 14 * i - 5, 8 + 14 * i, 8 + 14 * i + 5]).flat()
  const select = (conf: string) => { const v = f.conferencePrestige(conf)
    return `<select data-prestige="${esc(conf)}"><option value=""${v === undefined ? ' selected' : ''}>-</option>${values.map((x) =>
      `<option value="${x}"${v !== undefined && gradeText(x) === gradeText(v) ? ' selected' : ''}>${gradeText(x)}</option>`).join('')}</select>` }
  const confs = f.structure.conferences.map((c) => c.name).sort((a, b) => a.localeCompare(b))
  return `<div class="box"><h2>Conference prestige</h2>
    <p class="note">How recruits rate each conference. Every team in a conference shares its grade.</p>
    <table class="prestige-table"><thead><tr><th>Conference</th><th>Teams</th><th>Prestige</th></tr></thead><tbody>
    ${confs.map((c) => `<tr><td>${esc(c)}</td><td>${f.refs.filter((r) => r.conference === c).length}</td><td>${select(c)}</td></tr>`).join('')}
    </tbody></table></div>`
}

export function renderAlignmentPage(el: HTMLElement, f: Franchise, teamTag: (key: string) => string, onChange: () => void) {
  const confs = f.structure.conferences.map((c) => ({ name: c.name, divisions: c.divisions.slice() }))
  const where: Where = Object.fromEntries(f.refs.map((r) => [r.key, { conference: r.conference, division: r.division }]))
  const confOf = (div: string) => confs.find((c) => c.divisions.includes(div))!.name
  const teamsIn = (div: string) => f.refs.filter((r) => where[r.key].division === div).sort((a, b) => a.name.localeCompare(b.name))
  const commit = () => { f.setAlignment(confs, where); picked = null; onChange() }
  const allDivs = () => confs.flatMap((c) => c.divisions)
  const fresh = (base: string, taken: string[]) => { let n = 1; while (taken.includes(`${base} ${n}`)) n++; return `${base} ${n}` }

  el.innerHTML = `<div class="box">
    <h2>Alignment</h2>
    <p class="note">Drag a team to another division, or onto a team to swap the two. Or click a team, then click a division or another team. Names can be changed in place. A division can be removed once it's empty, a conference once it has no divisions.</p>
    <div class="align-confs">
    ${confs.map((c, ci) => `<div class="align-conf">
      <div class="align-head"><input class="align-name" data-conf="${ci}" value="${esc(c.name)}" aria-label="Conference name">
        ${c.divisions.length ? '' : `<button class="small" data-del-conf="${ci}">Remove</button>`}</div>
      ${c.divisions.map((d) => `<div class="align-div" data-div="${esc(d)}">
        <div class="align-head"><input class="align-name" data-div-name="${esc(d)}" value="${esc(d)}" aria-label="Division name">
          <span class="note">${teamsIn(d).length}</span>${teamsIn(d).length ? '' : ` <button class="small" data-del-div="${esc(d)}">Remove</button>`}</div>
        <div class="align-teams">${teamsIn(d).map((r) => `<div class="align-team${picked === r.key ? ' picked' : ''}" draggable="true" data-key="${r.key}" title="${esc(r.name)}">${teamTag(r.key)}<span>${esc(f.team(r.key).names[2] || r.name)}</span></div>`).join('') || '<p class="note">No teams</p>'}</div>
      </div>`).join('')}
      <button class="small" data-add-div="${ci}">Add a division</button>
    </div>`).join('')}
    </div>
    <p><button id="align-add-conf">Add a conference</button></p>
  </div>${f.isCollege ? prestigeBox(f) : ''}`
  // Conference prestige (college, Sean 2026-11-25): one grade per conference, shared by its teams.
  el.querySelectorAll<HTMLSelectElement>('[data-prestige]').forEach((sel) => sel.addEventListener('change', () => {
    f.setConferencePrestige(sel.dataset.prestige!, sel.value === '' ? null : Number(sel.value)); onChange()
  }))

  const move = (key: string, toDiv: string) => { where[key] = { conference: confOf(toDiv), division: toDiv }; commit() }
  const swap = (a: string, b: string) => { const x = where[a]; where[a] = where[b]; where[b] = x; commit() }
  el.querySelectorAll<HTMLElement>('.align-team').forEach((t) => {
    t.addEventListener('dragstart', (e) => { e.dataTransfer!.setData('text/plain', t.dataset.key!); t.classList.add('dragging') })
    t.addEventListener('dragend', () => t.classList.remove('dragging'))
    t.addEventListener('dragover', (e) => e.preventDefault())
    t.addEventListener('drop', (e) => {
      e.preventDefault(); e.stopPropagation()
      const from = e.dataTransfer!.getData('text/plain')
      if (from && from !== t.dataset.key) swap(from, t.dataset.key!)
    })
    t.addEventListener('click', (e) => {
      e.stopPropagation()
      const k = t.dataset.key!
      if (picked && picked !== k) return swap(picked, k)
      picked = picked === k ? null : k
      el.querySelectorAll('.align-team').forEach((x) => x.classList.toggle('picked', (x as HTMLElement).dataset.key === picked))
    })
  })
  el.querySelectorAll<HTMLElement>('.align-div').forEach((d) => {
    d.addEventListener('dragover', (e) => { e.preventDefault(); d.classList.add('over') })
    d.addEventListener('dragleave', () => d.classList.remove('over'))
    d.addEventListener('drop', (e) => { e.preventDefault(); const k = e.dataTransfer!.getData('text/plain'); if (k) move(k, d.dataset.div!) })
    d.addEventListener('click', (e) => {
      if ((e.target as HTMLElement).closest('input, button')) return
      if (picked) move(picked, d.dataset.div!)
    })
  })
  // Renaming: unique names; the teams follow their division or conference.
  el.querySelectorAll<HTMLInputElement>('[data-conf]').forEach((inp) => inp.addEventListener('change', () => {
    const c = confs[Number(inp.dataset.conf)], name = inp.value.trim()
    if (!name || confs.some((x) => x !== c && x.name === name)) { inp.value = c.name; return }
    for (const w of Object.values(where)) if (w.conference === c.name) w.conference = name
    c.name = name; commit()
  }))
  el.querySelectorAll<HTMLInputElement>('[data-div-name]').forEach((inp) => inp.addEventListener('change', () => {
    const old = inp.dataset.divName!, name = inp.value.trim()
    if (!name || (name !== old && allDivs().includes(name))) { inp.value = old; return }
    for (const c of confs) c.divisions = c.divisions.map((d) => (d === old ? name : d))
    for (const w of Object.values(where)) if (w.division === old) w.division = name
    commit()
  }))
  el.querySelectorAll<HTMLButtonElement>('[data-add-div]').forEach((b) => b.addEventListener('click', () => {
    confs[Number(b.dataset.addDiv)].divisions.push(fresh('Division', allDivs())); commit()
  }))
  el.querySelectorAll<HTMLButtonElement>('[data-del-div]').forEach((b) => b.addEventListener('click', () => {
    for (const c of confs) c.divisions = c.divisions.filter((d) => d !== b.dataset.delDiv); commit()
  }))
  el.querySelectorAll<HTMLButtonElement>('[data-del-conf]').forEach((b) => b.addEventListener('click', () => {
    confs.splice(Number(b.dataset.delConf), 1); commit()
  }))
  el.querySelector('#align-add-conf')!.addEventListener('click', () => {
    confs.push({ name: fresh('Conference', confs.map((c) => c.name)), divisions: [] }); commit()
  })
}

// What stops the alignment from making a season: empty divisions and conferences.
export function alignmentProblems(f: Franchise): string[] {
  const out: string[] = []
  for (const c of f.structure.conferences) {
    if (!c.divisions.length) out.push(`The ${c.name} has no divisions: add one or remove it.`)
    for (const d of c.divisions) if (!f.refs.some((r) => r.division === d)) out.push(`The ${d} division has no teams: move some in or remove it.`)
  }
  return out
}
