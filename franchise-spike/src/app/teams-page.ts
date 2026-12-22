// Settings › Teams (set-up only): adding teams to the league, with a roster built from other teams'
// players (or made up) or drafted in an expansion draft. See franchise/expansion.ts.
import { stepOverall } from './team-spider'
import { STATE_NAMES } from '../franchise/college'
import type { Franchise } from './franchise'
import type { GameConfig } from '../../../NOSE4Web Source/src/core/games'
import type { Team, Player } from '../../../NOSE4Web Source/src/core/team'
import { openRom } from '../../../NOSE4Web Source/src/core/rom'
import { buildPositionLines } from '../franchise/position-lines'
import { emptyLineSlots } from '../../../NOSE4Web Source/src/core/lines'
import {
  newTeamFrom, madeUp, madeUpGroup, rolesOf, overallOf, bestProtected, cpuChoice, mostLost, roundOrder, drawOrder,
  type Role, type Counts, type NewLeagueTeam,
} from '../franchise/expansion'
import { ROSTER_MOST, GOALIES_MOST, SKATER_GROUP_MOST, type TeamEdit } from '../franchise/team-edits'
import { defaultSnesLook, paint } from './team-editor'
import { SNES_COLORS } from '../../../NOSE4Web Source/src/core/color'
import { tell } from './ask'
import { HOME_SLOT } from '../matchup-rom'
import { applySetup, loadSetups, planSetup, type SetupPlan } from './league-setups'
import { collegeProblems, fitConference } from '../franchise/college'
import { readLooksFile, withLook, type TeamLook } from './team-looks'
import { SCHOOL_GRADE_KEYS, SCHOOL_GRADE_LABELS, gradeText, type SchoolGradeKey, type SchoolGrades } from '../franchise/grades'
import { overallStep } from './team-spider'
import { GRADE_COLOURS } from './player-card'
import { esc } from './views'
import { rangeProblems } from '../franchise/schedule'
import { scheduleRange } from '../franchise/structure'

export interface TeamsPageHost {
  f: Franchise
  game: GameConfig
  romBytes(): Uint8Array | null
  teamTag(key: string): string
  changed(): void            // saved and drawn again
  editTeam(key: string): void
}

const ROLE_WORD: Record<Role, string> = { F: 'Forwards', D: 'Defence', G: 'Goalies' }
const ROLE_SHORT: Record<Role, string> = { F: 'F', D: 'D', G: 'G' }
const LEVELS = [['1', 'E (weak)'], ['2', 'D'], ['3', 'C (average)'], ['4', 'B'], ['5', 'A (strong)']]
const LETTERS = 'FEDCBAS'

// A new team's look to start with (Sean 2026-12-10): the Expansion Team look (public/looks), unless
// another team's is picked. SNES only (Sean 2026-12-10: a SNES-only project for now).
const DEFAULT_LOOK = ''
const EXPANSION_LOOK_URL = './looks/Expansion_Team.nhl94look.json'
let expansionLook: Promise<TeamLook | null> | null = null
const loadExpansionLook = () => (expansionLook ??= fetch(EXPANSION_LOOK_URL).then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status)))))
  .then((t) => readLooksFile(t).looks[0] ?? null).catch(() => { expansionLook = null; return null }))

// NHL expansion presets (Sean 2026-12-21): looks of teams that moved or folded, each in one era,
// white home jerseys flipped to dark (tools/expansion-presets.mjs). Picking one fills in the team's
// names; adding the team puts the look on it as the Expansion Team look is.
const PRESET_PREFIX = 'preset:'
// A college league has its own (Sean 2026-12-21, tools/ncaa-expansion-presets.ts): schools without a
// team, which fill in the grades, conference, state and roster grades too.
const PRESETS_URL = { nhl: './looks/NHL_Expansion_Presets.nhl94look.json', ncaa: './looks/NCAA_Expansion_Presets.nhl94look.json' }
let presetKind: 'nhl' | 'ncaa' = 'nhl'
let presetLooks: Promise<TeamLook[]> | null = null
let presetsLoaded: TeamLook[] = []
const loadPresets = () => {
  if (presetLooks) return presetLooks
  const kind = presetKind
  const loading: Promise<TeamLook[]> = fetch(PRESETS_URL[kind]).then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status)))))
    .then((t) => { const l = readLooksFile(t).looks; if (kind === presetKind) presetsLoaded = l; return l }).catch(() => { if (presetLooks === loading) presetLooks = null; return [] as TeamLook[] })
  return (presetLooks = loading)
}
const presetOf = (value: string) => (value.startsWith(PRESET_PREFIX) ? presetsLoaded[Number(value.slice(PRESET_PREFIX.length))] : undefined)
// The preset's names last filled in, so picking another preset replaces them but typed ones stay.
let presetFilled: { location: string; name: string; key: string; arena: string } | null = null

// A new school's grades (Create-A-School, Sean 2026-12-10): C to start with.
const GRADE_VALUES = Array.from({ length: 7 }, (_, i) => [8 + 14 * i - 5, 8 + 14 * i, 8 + 14 * i + 5]).flat()
const newGrades = () => Object.fromEntries(SCHOOL_GRADE_KEYS.map((k) => [k, 50])) as Record<SchoolGradeKey, number>

// The form, kept between drawings.
const form = { location: '', name: '', key: '', arena: '', state: '', division: '', look: DEFAULT_LOOK, grades: newGrades(), roster: 'draft' as 'draft' | 'built', whole: '', F: 'madeup', D: 'madeup', G: 'madeup', level: { F: '3', D: '3', G: '3' } as Record<Role, string> }
let poolRole: Role | 'all' = 'all'
let problem = ''
let collegeRosterChosen = false

const ovrCell = (ovr: number) => { const s = Math.round(overallStep(ovr)); return `<span style="color:${GRADE_COLOURS[s]}">${LETTERS[s]}</span> <span class="note">${ovr}</span>` }

export function renderTeamsPage(el: HTMLElement, h: TeamsPageHost) {
  const f = h.f, game = h.game
  const fileTeams = f.refs.filter((r) => !f.isNewTeam(r.key)).sort((a, b) => a.name.localeCompare(b.name))
  const divisions = f.structure.conferences.flatMap((c) => c.divisions.map((d) => ({ conference: c.name, division: d })))
  if (!divisions.some((d) => d.division === form.division)) form.division = divisions[0]?.division ?? ''
  const college = f.isCollege
  // The league's own presets: another kind of league opened since has the other list.
  if (presetKind !== (college ? 'ncaa' : 'nhl')) { presetKind = college ? 'ncaa' : 'nhl'; presetLooks = null; presetsLoaded = []; presetFilled = null }
  if (form.look !== DEFAULT_LOOK && !fileTeams.some((r) => r.key === form.look) && !presetOf(form.look)) form.look = DEFAULT_LOOK
  void loadExpansionLook()
  // The presets list comes when loaded (the page is drawn again then).
  if (!presetLooks) void loadPresets().then((l) => { if (l.length) h.changed() })
  // A school's roster is built (made-up players to start with), not drafted, unless asked.
  if (college && !collegeRosterChosen) { form.roster = 'built'; collegeRosterChosen = true }
  const d = f.draft
  const draftTeams = f.newTeams.filter((n) => n.roster === 'draft').length
  const canDraft = true
  if (!canDraft && form.roster === 'draft') form.roster = 'built'
  const teamOpts = (sel: string, first = '') => `${first}${fileTeams.map((r) => `<option value="${r.key}"${r.key === sel ? ' selected' : ''}>${esc(r.name)}</option>`).join('')}`

  const lookNote = `A new ${college ? 'school' : 'team'} starts with the Expansion Team look (colours, logo, centre ice, score logo and banner)${college ? '' : ', the look of an NHL team of the past (its names filled in for you)'}, or another team's uniform and colours with a default logo in them. Change it in the Team editor.`
  // A college league's presets are picked in the Import a pre-built school menu: here, only the one picked.
  const presetOpts = college
    ? (presetOf(form.look) ? `<optgroup label="Pre-built school"><option value="${form.look}" selected>${esc(presetOf(form.look)!.name)}</option></optgroup>` : '')
    : !presetsLoaded.length ? '' : `<optgroup label="NHL teams of the past">${presetsLoaded.map((l, i) => `<option value="${PRESET_PREFIX}${i}"${form.look === PRESET_PREFIX + i ? ' selected' : ''}>${esc(l.name)}</option>`).join('')}</optgroup>`
  const lookOpts = `<option value="${DEFAULT_LOOK}"${form.look === DEFAULT_LOOK ? ' selected' : ''}>Expansion Team (default)</option>${presetOpts}${presetOpts ? `<optgroup label="A team's uniform">${teamOpts(form.look)}</optgroup>` : teamOpts(form.look)}`
  const gradeSelect = (k: SchoolGradeKey) => `<label>${SCHOOL_GRADE_LABELS[k]} <select data-new-grade="${k}">${GRADE_VALUES.map((v) => `<option value="${v}"${gradeText(v) === gradeText(form.grades[k]) ? ' selected' : ''}>${gradeText(v)}</option>`).join('')}</select></label>`

  el.innerHTML = `<div class="box">
    <h2>${college ? 'Create a school' : 'Add a team'}</h2>
    ${college ? `<div class="nt-import"><button class="primary" id="nt-import">Import a pre-built school...</button>
      <span class="note">${presetOf(form.look) ? `<b>${esc(presetOf(form.look)!.name)}</b> is filled in below. Change anything you like, then click Add team.` : 'Its names, look, conference, grades and roster grades are filled in for you. Or make your own below.'}</span>
      <button class="primary" id="nt-setup">Import a conference setup...</button>
      <span class="note">Adds and moves many schools at once.</span></div>` : ''}
    <p class="note">${lookNote} Its roster is ${college ? 'built from made-up players or copies of other teams\' players, or drafted in a portal draft' : 'drafted in an expansion draft (one or two new teams), or built from copies of other teams\' players or made-up players'}.</p>
    ${problem ? `<p class="error">${esc(problem)}</p>` : ''}
    <div class="grid teams-form">
      <label>Location <input id="nt-location" value="${esc(form.location)}" placeholder="Quebec"></label>
      <label>Team name <input id="nt-name" value="${esc(form.name)}" placeholder="Nordiques"></label>
      <label>Short name <input id="nt-key" maxlength="3" value="${esc(form.key)}" placeholder="QUE" title="Three letters: the team's initials in the game, and how the app knows it"></label>
      <label>Arena <input id="nt-arena" value="${esc(form.arena)}" placeholder="Videotron Centre"></label>
      <label>${college ? 'Conference' : 'Division'} <select id="nt-division">${divisions.map((x) => `<option value="${esc(x.division)}"${x.division === form.division ? ' selected' : ''}>${college || x.conference === x.division ? esc(x.division) : `${esc(x.conference)} - ${esc(x.division)}`}</option>`).join('')}</select></label>
      <label>Home state or province <select id="nt-state"><option value="">-</option>${Object.entries(STATE_NAMES).map(([k, v]) => `<option value="${k}"${k === form.state ? ' selected' : ''}>${esc(v)}</option>`).join('')}</select></label>
      <label>Look <select id="nt-look">${lookOpts}</select></label>
    </div>
    ${college ? `<h3>School grades</h3>
    <div class="grid te-school nt-grades">${SCHOOL_GRADE_KEYS.map(gradeSelect).join('')}</div>
    <p class="note">Recruits weigh these. NHL Potential and Tradition are where they start: they move with results. Conference prestige is on the Alignment tab. Change them later in the Team editor.</p>` : ''}
    <h3>Roster</h3>
    <div class="teams-roster">
      <label class="radio"><input type="radio" name="nt-roster" value="draft"${form.roster === 'draft' ? ' checked' : ''}${canDraft ? '' : ' disabled'}> ${college ? 'Portal draft' : 'Expansion draft'}
        <span class="note">- held once set-up is done, before the season begins${draftTeams ? ` (${draftTeams} team${draftTeams > 1 ? 's' : ''} in it so far)` : ''}</span></label>
      <label class="radio"><input type="radio" name="nt-roster" value="built"${form.roster === 'built' ? ' checked' : ''}> Build a roster</label>
      <div class="teams-build"${form.roster === 'built' ? '' : ' hidden'}>
        <label>Whole roster from <select id="nt-whole">${teamOpts(form.whole, '<option value="">- or by group, below -</option>')}</select></label>
        ${(['F', 'D', 'G'] as const).map((r) => `<div class="nt-group"><label>${ROLE_WORD[r]} <select data-group="${r}">${teamOpts(form[r], `<option value="madeup"${form[r] === 'madeup' ? ' selected' : ''}>Made-up players</option>`)}</select></label>
          <label data-grade-for="${r}"${form[r] === 'madeup' ? '' : ' hidden'}>Grade <select data-level="${r}">${LEVELS.map(([v, t]) => `<option value="${v}"${v === form.level[r] ? ' selected' : ''}>${t}</option>`).join('')}</select></label></div>`).join('')}
        <p class="note">Copied players are copies: the team they're copied from keeps them. Made-up players: ${'13 forwards, 8 defencemen and 3 goalies'}, random names, each modelled on a real player of the rating he needs; a group is built in tiers (a 1st line above its grade, a 4th line below; a starter and a backup) so it rates at the grade chosen. A roster holds at most ${ROSTER_MOST} players; past that, the lowest rated are left out.</p>
      </div>
    </div>
    <p><button id="nt-add">Add team</button></p>
  </div>
  ${f.newTeams.length ? `<div class="box"><h2>Added teams</h2>${scheduleNote(f)}
    <table class="teams-added"><tbody>${f.newTeams.map((n) => {
      const key = n.team.league.key, t = f.team(key), roles = rolesOf(t)
      const count = (r: Role) => roles.filter((x) => x === r).length
      const status = n.roster === 'draft' ? `${college ? 'Portal' : 'Expansion'} draft${d?.you === key ? ' (you draft)' : ' (the CPU drafts)'}` : `${t.players.length} players: ${count('F')} F, ${count('D')} D, ${count('G')} G`
      return `<tr><td>${h.teamTag(key)}</td><td>${esc(t.names[0])} ${esc(t.names[2])} <span class="note">${esc(key)}</span></td><td class="note">${esc(f.byKey.get(key)?.division ?? '')}</td><td>${status}</td>
        <td><button class="small" data-edit="${key}">Edit in Team editor</button> <button class="small" data-remove="${key}">Remove</button></td></tr>`
    }).join('')}</tbody></table></div>` : ''}
  ${d ? rulesBox(h) : ''}`

  // The form.
  const val = (id: string) => el.querySelector<HTMLInputElement>(id)!.value
  const keep = () => {
    form.location = val('#nt-location'); form.name = val('#nt-name'); form.key = val('#nt-key').toUpperCase().replace(/[^A-Z]/g, ''); form.arena = val('#nt-arena')
    form.division = val('#nt-division'); form.state = val('#nt-state'); form.look = val('#nt-look'); form.whole = val('#nt-whole')
    el.querySelectorAll<HTMLSelectElement>('[data-level]').forEach((x) => { form.level[x.dataset.level as Role] = x.value })
    el.querySelectorAll<HTMLSelectElement>('[data-group]').forEach((s) => (form[s.dataset.group as Role] = s.value))
    el.querySelectorAll<HTMLSelectElement>('[data-new-grade]').forEach((s) => { form.grades[s.dataset.newGrade as SchoolGradeKey] = Number(s.value) })
  }
  el.querySelectorAll<HTMLInputElement>('.teams-form input, .teams-form select, [data-level], [data-group], [data-new-grade]').forEach((x) => x.addEventListener('change', keep))
  // A group's grade shows only when it's made up.
  el.querySelectorAll<HTMLSelectElement>('[data-group]').forEach((x) => x.addEventListener('change', () => { const g = el.querySelector<HTMLElement>(`[data-grade-for="${x.dataset.group}"]`); if (g) g.hidden = x.value !== 'madeup' }))
  el.querySelector('#nt-location')!.addEventListener('input', () => {
    // The short name from the location, until it's typed.
    const k = el.querySelector<HTMLInputElement>('#nt-key')!
    if (!k.dataset.typed) k.value = val('#nt-location').replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase()
  })
  el.querySelector('#nt-key')!.addEventListener('input', (e) => { (e.target as HTMLElement).dataset.typed = '1' })
  const fill = (look: TeamLook | undefined, all: boolean) => { if (fillForm(f, look, all)) h.changed() }
  el.querySelector('#nt-look')!.addEventListener('change', () => fill(presetOf(form.look), false))
  el.querySelector('#nt-import')?.addEventListener('click', async () => {
    keep()
    const at = await pickSchool(f)
    if (at === null) return
    problem = ''
    form.look = PRESET_PREFIX + at
    fill(presetsLoaded[at], true)
  })
  el.querySelector('#nt-setup')?.addEventListener('click', async () => {
    keep()
    const plan = await pickSetup(f)
    if (!plan) return
    problem = ''
    await importSetup(h, plan)
    h.changed()
  })
  el.querySelectorAll<HTMLInputElement>('[name="nt-roster"]').forEach((r) => r.addEventListener('change', () => { keep(); form.roster = r.value as 'draft' | 'built'; h.changed() }))
  el.querySelector('#nt-whole')!.addEventListener('change', () => {
    keep()
    if (form.whole) form.F = form.D = form.G = form.whole
    h.changed()
  })
  el.querySelector('#nt-add')!.addEventListener('click', async () => {
    keep()
    problem = ''
    const added = f.isCollege ? presetOf(form.look) : undefined
    try { await addTeam(h); clearForm() } catch (e) { problem = (e as Error).message }
    h.changed()
    if (added && !problem) await suggestRivals(h, added)
  })
  el.querySelectorAll<HTMLButtonElement>('[data-edit]').forEach((b) => b.addEventListener('click', () => h.editTeam(b.dataset.edit!)))
  el.querySelectorAll<HTMLButtonElement>('[data-remove]').forEach((b) => b.addEventListener('click', () => {
    try { f.removeTeam(b.dataset.remove!) } catch (e) { problem = (e as Error).message }
    h.changed()
  }))
  if (d) wireRules(el, h)
  void game
}

// Fills the form in from a preset. Its names go in the fields left blank or still the last preset's
// (all of them for a school imported from the menu); a school's conference, state and grades too.
function fillForm(f: Franchise, look: TeamLook | undefined, all: boolean): boolean {
  if (!look?.names || look.names.length !== 4) return false
  const was = presetFilled ?? { location: '', name: '', key: '', arena: '' }
  const free = (k: string) => !f.byKey.has(k)
  const key = look.presetKeys?.find(free) ?? (free(look.names[1]) ? look.names[1] : '')
  const next = { location: look.names[0], name: look.names[2], key, arena: look.names[3] }
  for (const k of ['location', 'name', 'key', 'arena'] as const) if (all || !form[k] || form[k] === was[k]) form[k] = next[k]
  presetFilled = next
  const s = look.school
  if (s && f.isCollege) {
    form.state = s.state; form.grades = { ...s.grades }
    // Its conference may be gone (a conference setup): then an independent.
    const place = [s.conference, 'Independents'].find((x) => f.structure.conferences.some((c) => c.divisions.includes(x)))
    if (place) form.division = place
    for (const g of ['F', 'D', 'G'] as const) { form[g] = 'madeup'; form.level[g] = String(s.roster[g]) }
    form.whole = ''
  }
  return true
}

function clearForm() {
  form.location = form.name = form.key = form.arena = ''; form.whole = ''; form.grades = newGrades(); presetFilled = null
  if (presetOf(form.look)) form.look = DEFAULT_LOOK
}

const placeName = (l: TeamLook) => (l.names?.[0] ?? '').toLowerCase()
const placesInLeague = (f: Franchise) => new Set(f.refs.map((r) => (f.team(r.key).names[0] ?? '').toLowerCase()))

// A pre-built school was added: its primary and secondary rivals are suggested (Sean 2026-12-21), if
// they're pre-built for the same conference and aren't in the league. The ones picked are added as
// they come, with the roster choice (built or drafted) of the school before, and then their own
// rivals are suggested. A school turned down isn't suggested again in the same go.
async function suggestRivals(h: TeamsPageHost, first: TeamLook) {
  const f = h.f, asked = new Set<TeamLook>()
  let from = [first]
  while (from.length) {
    const here = placesInLeague(f)
    const rivals = [...new Set(from.flatMap((l) => (l.school?.rivals ?? []).flatMap((name) =>
      presetsLoaded.filter((p) => p.names?.[0] === name && p.school?.conference === l.school!.conference))))]
      .filter((p) => !asked.has(p) && !here.has(placeName(p)))
    if (!rivals.length) return
    rivals.forEach((p) => asked.add(p))
    const picked = await pickRivals(from, rivals)
    if (!picked.length) return
    for (const look of picked) {
      form.look = PRESET_PREFIX + presetsLoaded.indexOf(look)
      fillForm(f, look, true)
      try { await addTeam(h); clearForm() } catch (e) { problem = `${look.name}: ${(e as Error).message}`; h.changed(); return }   // left in the form to put right
    }
    h.changed()
    from = picked
  }
}

function pickRivals(from: TeamLook[], rivals: TeamLook[]): Promise<TeamLook[]> {
  const one = rivals.length === 1, whose = from.map((l) => l.names![0]).join(' and ')
  const dlg = document.createElement('dialog'); dlg.className = 'school-dialog rivals'
  dlg.innerHTML = `<h3>Add ${one ? 'a rival' : 'rivals'} of ${esc(whose)} too?</h3>
    <div class="sd-grid">${rivals.map((l, i) => `<label class="sd-school"><input type="checkbox" data-rival="${i}" checked><canvas class="px"></canvas>
      <span><b>${esc(l.names![0])}</b><span>${esc(l.names![2])}</span><span class="note">${esc(l.school!.conference)}</span></span></label>`).join('')}</div>
    <p><button class="primary" data-yes>Add ${one ? 'it' : 'them'}</button> <button data-no>No thanks</button></p>`
  const boxes = [...dlg.querySelectorAll<HTMLInputElement>('[data-rival]')], yes = dlg.querySelector<HTMLButtonElement>('[data-yes]')!
  boxes.forEach((b, i) => {
    const logo = rivals[i].logo
    if (logo) paint(b.parentElement!.querySelector('canvas')!, logo.picture, logo.palette, 1, true, SNES_COLORS)
    b.addEventListener('change', () => { const n = boxes.filter((x) => x.checked).length; yes.disabled = !n; yes.textContent = n > 1 ? 'Add them' : 'Add it' })
  })
  document.body.appendChild(dlg)
  return new Promise((resolve) => {
    let picked: TeamLook[] = []
    dlg.addEventListener('close', () => { dlg.remove(); resolve(picked) })
    dlg.querySelector('[data-no]')!.addEventListener('click', () => dlg.close())
    yes.addEventListener('click', () => { picked = rivals.filter((_, i) => boxes[i].checked); dlg.close() })
    dlg.showModal(); yes.focus()
  })
}

// The menu of pre-built schools (Sean 2026-12-21): each with its logo, with a search box. Those already in the league can't be picked. Resolves with the school's place in the presets, or null.
async function pickSchool(f: Franchise): Promise<number | null> {
  const schools = await loadPresets()
  if (!schools.length) { await tell("The pre-built schools couldn't be loaded. Refresh the page and try again."); return null }
  const inLeague = placesInLeague(f), place = placeName
  const dlg = document.createElement('dialog'); dlg.className = 'school-dialog'
  dlg.innerHTML = `<h3>Import a pre-built school</h3>
    <div class="sd-find"><input type="search" data-find placeholder="Search by school, nickname or state" aria-label="Search the schools"><button data-cancel>Cancel</button></div>
    <div class="sd-grid">${schools.map((l, i) => ({ l, i })).sort((a, b) => place(a.l).localeCompare(place(b.l))).map(({ l, i }) => { const here = inLeague.has(place(l)); return `<button class="sd-school" data-school="${i}"${here ? ' disabled title="Already in the league"' : ''}>
      <canvas class="px"></canvas><span><b>${esc(l.names?.[0] ?? l.name)}</b><span>${esc(l.names?.[2] ?? '')}</span>${here ? '<span class="note">In the league</span>' : ''}</span></button>` }).join('')}</div>
    <p class="note" data-none hidden>No school matches.</p>`
  dlg.querySelectorAll<HTMLElement>('[data-school]').forEach((b) => { const logo = schools[Number(b.dataset.school)].logo; if (logo) paint(b.querySelector('canvas')!, logo.picture, logo.palette, 1, true, SNES_COLORS) })
  const find = dlg.querySelector<HTMLInputElement>('[data-find]')!
  const filter = () => {
    const words = find.value.trim().toLowerCase().split(/\s+/).filter(Boolean)
    let shown = 0
    dlg.querySelectorAll<HTMLElement>('[data-school]').forEach((b) => {
      const l = schools[Number(b.dataset.school)], text = `${l.name} ${(l.presetKeys ?? []).join(' ')} ${STATE_NAMES[l.school?.state ?? ''] ?? ''}`.toLowerCase()
      const show = words.every((w) => text.includes(w))
      b.hidden = !show; if (show) shown++
    })
    dlg.querySelector<HTMLElement>('[data-none]')!.hidden = shown > 0
  }
  find.addEventListener('input', filter)
  document.body.appendChild(dlg)
  return new Promise((resolve) => {
    let picked: number | null = null
    dlg.addEventListener('close', () => { dlg.remove(); resolve(picked) })
    dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close() })
    dlg.querySelector('[data-cancel]')!.addEventListener('click', () => dlg.close())
    dlg.querySelectorAll<HTMLElement>('[data-school]').forEach((b) => b.addEventListener('click', () => { picked = Number(b.dataset.school); dlg.close() }))
    dlg.showModal()
  })
}

// The menu of conference setups (Sean 2026-12-21, league-setups.ts), each with what it would change
// in the league as it is now.
async function pickSetup(f: Franchise): Promise<SetupPlan | null> {
  const [setups, schools] = await Promise.all([loadSetups(), loadPresets()])
  if (!setups.length || !schools.length) { await tell("The conference setups couldn't be loaded. Refresh the page and try again."); return null }
  const plans = setups.map((s) => planSetup(f, s, schools.map((l) => l.names?.[0] ?? '')))
  const count = (n: number) => `${n} school${n === 1 ? '' : 's'}`
  const body = (p: SetupPlan) => {
    const lines = [
      p.add.length ? `Adds ${count(p.add.length)}` : '', p.move.length ? `Moves ${count(p.move.length)}` : '',
      p.created.length ? `New: ${p.created.join(', ')}` : '', p.emptied.length ? `Removed (no schools left): ${p.emptied.join(', ')}` : '',
      ...Object.entries(p.setup.conferences).map(([c, x]) => `${c}: ${[x.prestige ? `prestige ${x.prestige}` : '', x.playoffs ? `${x.playoffs === c ? 'its own' : x.playoffs} playoff format${x.teams === 'all' ? ' with every team in it' : x.teams ? ` for the top ${x.teams} teams` : ''}` : ''].filter(Boolean).join(', ')}`),
      p.missing.length ? `Not found, left out: ${p.missing.join(', ')}` : '',
    ].filter(Boolean)
    const to = [...new Set([...p.add, ...p.move].map((x) => x.to))].sort()
    return `${lines.map((l) => `<p>${esc(l)}</p>`).join('')}<details><summary>Show the schools</summary>${to.map((c) =>
      `<p><b>${esc(c)}</b><br>${[...p.add.filter((x) => x.to === c).map((x) => `${x.school} (new)`), ...p.move.filter((x) => x.to === c).map((x) => x.school)].sort().map(esc).join(', ')}</p>`).join('')}</details>`
  }
  const dlg = document.createElement('dialog'); dlg.className = 'school-dialog setups'
  dlg.innerHTML = `<h3>Import a conference setup</h3>
    <p class="note">Added schools come with their own look, grades and a made-up roster. Schools a setup doesn't list stay where they are.</p>
    ${plans.map((p, i) => { const any = p.add.length + p.move.length > 0
      return `<div class="setup-card"><div><b>${esc(p.setup.name)}</b>${any ? body(p) : '<p class="note">The league already has this setup.</p>'}</div><button data-setup="${i}"${any ? '' : ' disabled'}>Import</button></div>` }).join('')}
    <p><button data-cancel>Cancel</button></p>`
  document.body.appendChild(dlg)
  return new Promise((resolve) => {
    let picked: SetupPlan | null = null
    dlg.addEventListener('close', () => { dlg.remove(); resolve(picked) })
    dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close() })
    dlg.querySelector('[data-cancel]')!.addEventListener('click', () => dlg.close())
    dlg.querySelectorAll<HTMLElement>('[data-setup]').forEach((b) => b.addEventListener('click', () => { picked = plans[Number(b.dataset.setup)]; dlg.close() }))
    dlg.showModal()
  })
}

// The setup's schools go through the form, as if added by hand; what was typed in it is put back.
async function importSetup(h: TeamsPageHost, plan: SetupPlan) {
  const f = h.f, typed = structuredClone(form), filled = presetFilled
  try {
    await applySetup(f, plan, async (school, division) => {
      const at = presetsLoaded.findIndex((l) => l.names?.[0] === school)
      form.look = PRESET_PREFIX + at; form.roster = 'built'
      fillForm(f, presetsLoaded[at], true)
      form.division = division
      try { await addTeam(h) } catch (e) { throw new Error(`${school}: ${(e as Error).message}`) }
    })
  } catch (e) { problem = `${plan.setup.name} wasn't imported. ${(e as Error).message}` }
  Object.assign(form, typed); presetFilled = filled
}

// With more teams, the schedule's limits (games against each kind of opponent) may no longer fit.
function scheduleNote(f: Franchise): string {
  if (f.save.useScheduleFile) return '<p class="note">The season uses the loaded schedule file, which has no games for added teams: make a schedule instead (Schedule page).</p>'
  if (f.collegeRules) {
    const wrong = collegeProblems(f.collegeRules, f.refs, f.structure.schedule)
    return wrong.length ? `<p class="error">${esc(wrong[0])} Change it on the Schedule page.</p>` : ''
  }
  const s = f.structure.schedule
  const problems = rangeProblems(f.refs, { ...s, range: s.range ?? scheduleRange(s, f.refs) })
  return problems.length ? `<p class="error">With ${f.refs.length} teams, the schedule's limits don't fit: ${esc(problems[0])} Change them on the Schedule page.</p>` : ''
}

// ------------------------------------------------------------------ adding
export const linesFor = (h: TeamsPageHost) => (t: NewLeagueTeam) => {
  const all = t.lines.map((_, i) => i)
  return buildPositionLines({ ...t, freeBytes: 0 } as Team, h.game, all, emptyLineSlots(h.f.league.teams as Team[])).lines
}

async function addTeam(h: TeamsPageHost) {
  const f = h.f
  const location = form.location.trim(), name = form.name.trim(), key = form.key
  if (!location || !name) throw new Error('Give the team a location and a name.')
  if (!/^[A-Z]{2,3}$/.test(key)) throw new Error('The short name is two or three letters.')
  if (f.byKey.has(key)) throw new Error(`${f.name(key)} already has the short name ${key}.`)
  const div = f.structure.conferences.flatMap((c) => c.divisions.map((x) => ({ conference: c.name, division: x }))).find((x) => x.division === form.division)
  if (!div) throw new Error('Pick a division.')
  const rom = h.romBytes()
  const names = [location, key, name, form.arena.trim() || `${location} Arena`]
  const own = f.isCollege ? presetOf(form.look)?.school : undefined   // a preset school's
  const school: SchoolGrades | undefined = f.isCollege ? { ...form.grades, ...(own?.usOnly ? { usOnly: true } : {}) } : undefined
  // Its rivals in the league, by their locations. (Its rivals added later are joined to it then.)
  const rivals = own ? f.refs.filter((r) => own.rivals.includes(f.team(r.key).names[0])).map((r) => r.key) : []
  const entry = (slot: number) => ({ key, conference: div.conference, division: div.division, rival: rivals[0] ?? null, ...(rivals.length ? { rivals } : {}), look: slot, borrowed: true, ...(form.state ? { state: form.state } : {}), ...(school ? { school } : {}) })
  const placeOf = (r: { index: number }) => { const t = f.league.teams[r.index] as NewLeagueTeam; return { t, slot: t.league?.look ?? r.index } }
  let team: NewLeagueTeam, edit: TeamEdit | null = null
  const preset = presetOf(form.look)
  if (form.look === DEFAULT_LOOK || preset) {
    // The Expansion Team look (or a preset's), fitted to place 0 (Anaheim's in the base ROM): the
    // home team plays every game there (matchup-rom HOME_SLOT), and its centre ice takes the look's
    // 48x48 picture, in its home uniform's colours.
    const look = preset ?? await loadExpansionLook()
    if (!look || look.palette?.length !== 32) throw new Error(`The ${preset ? `${preset.name} look` : 'Expansion Team look'} couldn't be loaded. Pick a team's look instead.`)
    const files = f.refs.filter((r) => !f.isNewTeam(r.key))
    const from = files.find((r) => placeOf(r).slot === HOME_SLOT) ?? files[0]
    if (!from) throw new Error('There is no team to start it from.')
    if (rom) {
      try { edit = withLook(rom, openRom(rom), HOME_SLOT, {}, { ...look, bannerText: preset?.school ? look.bannerText : undefined }, false, look.palette).edit }   // the banner says the team's place (a school's, its own short name)
      catch { /* the place's own */ }
    }
    team = newTeamFrom({ ...placeOf(from).t, palette: look.palette.slice() }, names, entry(HOME_SLOT))
  } else {
    const lookRef = f.byKey.get(form.look)
    if (!lookRef) throw new Error('Pick a team whose uniform it starts with.')
    const { t: lookTeam, slot } = placeOf(lookRef)
    team = newTeamFrom(lookTeam, names, entry(slot))
    // Its own look: the default logo in its colours, and a banner to match.
    if (rom) { try { edit = defaultSnesLook(rom, openRom(rom), slot, team.palette, location) } catch { /* the borrowed place's */ } }
  }
  // Preset schools added before it that have it as a rival.
  if (f.isCollege) for (const n of f.newTeams) {
    const s = presetsLoaded.find((l) => l.names?.[0] === n.team.names[0] && l.names?.[2] === n.team.names[2])?.school
    const e = n.team.league
    if (s?.rivals.includes(location) && !e.rivals?.includes(key) && (e.rivals?.length ?? 0) < 3) { e.rivals = [...(e.rivals ?? []), key]; e.rival ??= key }
  }
  const size = f.refs.filter((r) => r.conference === div.conference).length
  f.addTeam(team, form.roster, edit)
  // Its conference's games, with one more to play.
  const rules = f.collegeRules
  if (rules) f.setCollegeRules({ ...rules, conferences: rules.conferences.map((c) => (c.name === div.conference ? fitConference(c, size, size + 1) : c)) })
  if (form.roster === 'draft') return
  f.setNewTeamRoster(key, builtRoster(h), linesFor(h))
}

// Each group copied from a team (the players as they are now) or made up; at most 26 in all.
function builtRoster(h: TeamsPageHost) {
  const f = h.f, game = { overallIsEstimate: false, platform: h.game.platform }
  const taken = new Set(f.league.teams.flatMap((t) => t.players.map((p) => p.name)))
  const made: Counts = { F: 13, D: 8, G: 3 }
  let players = (['G', 'F', 'D'] as const).flatMap((role) => {
    const from = form[role]
    if (from === 'madeup') {
      // Modelled on the league's real players of the group (madeUpGroup).
      const templates = f.refs.flatMap((r) => { const t = f.team(r.key), roles = rolesOf(t); return t.players.filter((_, k) => roles[k] === role) as Player[] })
      return madeUpGroup(role, Number(form.level[role]), templates, game, stepOverall, taken).map((player) => ({ player, role }))
    }
    const t = f.league.teams[f.byKey.get(from)!.index], roles = rolesOf(t)
    return t.players.filter((_, k) => roles[k] === role).map((p) => ({ player: { ...p } as Player, role }))
  })
  // Within the game's limits: the lowest rated left out.
  const most: Counts = { F: SKATER_GROUP_MOST, D: SKATER_GROUP_MOST, G: GOALIES_MOST }
  const ranked = players.map((p, i) => ({ ...p, i, ovr: overallOf(p.player, p.role, game) }))
  const keep = new Set<number>()
  const per: Counts = { F: 0, D: 0, G: 0 }
  // Goalies first (two at least), then the best skaters, keeping some of each.
  for (const p of ranked.filter((x) => x.role === 'G').sort((a, b) => b.ovr - a.ovr)) if (per.G < most.G) { keep.add(p.i); per.G++ }
  const skaters = ranked.filter((x) => x.role !== 'G').sort((a, b) => b.ovr - a.ovr)
  for (const p of skaters) if (keep.size < ROSTER_MOST && per[p.role] < most[p.role]) { keep.add(p.i); per[p.role]++ }
  players = ranked.filter((p) => keep.has(p.i)).map(({ player, role }) => ({ player, role }))
  if (per.G < 2 || per.F < 9 || per.D < 6) throw new Error(`That roster would have ${per.F} forwards, ${per.D} defencemen and ${per.G} goalies; a team needs at least 9, 6 and 2.`)
  return players
}

// ------------------------------------------------------------------ the expansion draft's rules (set-up)
function rulesBox(h: TeamsPageHost): string {
  const f = h.f, d = f.draft!, game = { overallIsEstimate: false, platform: h.game.platform }
  const userKey = f.save.userTeam, userIsNew = d.order.includes(userKey)
  const name = (k: string) => esc(f.name(k))
  const num = (id: string, v: number, most = 15) => `<input class="num" type="number" min="0" max="${most}" id="${id}" value="${v}">`
  // College: the Portal draft (Sean 2026-12-10).
  const word = f.isCollege ? 'portal' : 'expansion'
  let html = `<div class="box"><h2>${f.isCollege ? 'Portal' : 'Expansion'} draft</h2>
    <p class="note">Held once set-up is done: <b>Start the ${word} draft</b> at the bottom, then the season begins when it's over. Every other team protects some players; the new teams take turns picking from the rest. The CPU protects a team's best players and takes the best player left at a position it still needs. A team left with fewer than 2 goalies, 9 forwards or 6 defencemen calls up a made-up player in that position.</p>
    <div class="draft-rules">
      <div><b>Each team protects</b> ${num('dr-pF', d.protect.F)} forwards ${num('dr-pD', d.protect.D)} defencemen ${num('dr-pG', d.protect.G, 4)} goalies</div>
      <div><b>Each new team drafts</b> ${num('dr-tF', d.target.F)} forwards ${num('dr-tD', d.target.D)} defencemen ${num('dr-tG', d.target.G, 4)} goalies</div>
      <div><b>A team can lose</b> ${num('dr-lost', mostLost(d), 30)} players in the whole draft</div>
      <div><b>A new team can take</b> ${num('dr-each', d.mostFromEach ?? 1, 30)} players from any one team</div>
      <div><b>Draft order</b> <select id="dr-order"><option value="standard"${d.serpentine ? '' : ' selected'}>The same every round</option><option value="serpentine"${d.serpentine ? ' selected' : ''}>Serpentine (turned round each round)</option></select>
        ${d.order.length > 1 ? `<button class="small" id="dr-swap">Swap the order</button> <button class="small" id="dr-draw">${d.order.length === 2 ? 'Flip a coin' : 'Hold a lottery'}</button>` : ''}
        ${d.drawn && d.order.length > 1 ? `<span class="drawn">${esc(d.drawn)}</span>` : ''}
        <span class="note">${d.order.length > 1 ? `Round 1: ${d.order.map((k) => esc(f.name(k))).join(', ')}; round 2: ${roundOrder(d, 1).map((k) => esc(f.name(k))).join(', ')}` : ''}</span></div>
    </div>
    ${supplyNote(f)}
    <div class="draft-whos">${d.order.map((k, i) => `<label class="draft-who">${d.order.length > 1 ? `<span class="note">Pick ${i + 1}</span>` : ''}${h.teamTag(k)} drafted by <select data-who="${k}"><option value="cpu"${d.you === k ? '' : ' selected'}>the CPU</option><option value="you"${d.you === k ? ' selected' : ''}>you (your team)</option></select></label>`).join('')}
</div>`
  // The person's own protected list, when their team is one that loses players.
  if (!userIsNew && f.byKey.has(userKey)) {
    const t = f.league.teams[f.byKey.get(userKey)!.index], roles = rolesOf(t)
    const mine = new Set(d.yours ?? bestProtected(t, d.protect, game))
    const count = (r: Role) => t.players.filter((p, k) => roles[k] === r && mine.has(p.name)).length
    html += `<h3>${name(userKey)}: your protected players</h3>
      <p class="note">${(['F', 'D', 'G'] as const).map((r) => `${ROLE_WORD[r]} ${count(r)} of ${d.protect[r]}`).join(' - ')}${d.yours ? '' : ' - the CPU\'s choice; change it if you like'}</p>
      <div class="protect-list">${(['G', 'F', 'D'] as const).map((r) => `<div><b>${ROLE_WORD[r]}</b>${t.players.map((p, k) => ({ p, k })).filter(({ k }) => roles[k] === r)
        .sort((a, b) => overallOf(b.p, r, game) - overallOf(a.p, r, game)).map(({ p }) =>
        `<label class="protect"><input type="checkbox" data-protect="${esc(p.name)}" data-role="${r}"${mine.has(p.name) ? ' checked' : ''}> ${esc(p.name)} ${ovrCell(overallOf(p, r, game))}</label>`).join('')}</div>`).join('')}</div>`
  }
  return html + '</div>'
}

// What the league can give the new teams, by position, against what they want.
function supplyNote(f: Franchise): string {
  const s = f.draftSupply()
  const cell = (r: Role) => `${ROLE_WORD[r]} <b class="${s.available[r] < s.least[r] ? 'bad' : s.available[r] < s.wanted[r] ? 'warn' : 'good'}">${s.available[r]}</b> <span class="note">of ${s.wanted[r]}</span>`
  return `<div class="draft-supply"><b>Left unprotected for the new teams</b> ${(['F', 'D', 'G'] as const).map(cell).join(' - ')}
    ${s.short.length ? `<p class="error">The draft can't start: ${esc(s.short.join('; '))}. Protect fewer players, let teams lose more, or add fewer teams.</p>`
      : s.fewer.length ? `<p class="note">The new teams will end up short of their targets: ${esc(s.fewer.join(', '))}. They'll still have the 9 forwards, 6 defencemen and 2 goalies a team needs.</p>`
      : `<p class="note">Enough for every new team's target. A team the draft leaves with fewer than 9 forwards, 6 defencemen or 2 goalies calls up a made-up player, so no team drops below them.</p>`}</div>`
}

function wireRules(el: HTMLElement, h: TeamsPageHost) {
  const f = h.f, d = f.draft!
  const num = (id: string, most = 15) => Math.max(0, Math.min(most, Number(el.querySelector<HTMLInputElement>(id)!.value) || 0))
  el.querySelectorAll<HTMLInputElement>('.draft-rules input').forEach((x) => x.addEventListener('change', () => {
    const protect = { F: num('#dr-pF'), D: num('#dr-pD'), G: num('#dr-pG', 4) }
    if (protect.F !== d.protect.F || protect.D !== d.protect.D || protect.G !== d.protect.G) delete d.yours
    d.protect = protect
    d.target = { F: num('#dr-tF'), D: num('#dr-tD'), G: Math.min(GOALIES_MOST, num('#dr-tG', 4)) }
    if (d.target.F + d.target.D + d.target.G > ROSTER_MOST) { problem = `A roster holds at most ${ROSTER_MOST} players.`; d.target.F = Math.max(0, ROSTER_MOST - d.target.D - d.target.G) } else problem = ''
    d.mostLost = Math.max(1, num('#dr-lost', 30))
    d.mostFromEach = Math.max(1, Math.min(d.mostLost, num('#dr-each', 30)))
    h.changed()
  }))
  el.querySelector<HTMLSelectElement>('#dr-order')!.addEventListener('change', (e) => { d.serpentine = (e.target as HTMLSelectElement).value === 'serpentine'; h.changed() })
  el.querySelector('#dr-swap')?.addEventListener('click', () => { d.order = d.order.slice().reverse(); delete d.drawn; h.changed() })
  el.querySelector('#dr-draw')?.addEventListener('click', () => { drawOrder(d, (k) => f.name(k)); h.changed() })
  el.querySelectorAll<HTMLSelectElement>('[data-who]').forEach((s) => s.addEventListener('change', () => {
    const k = s.dataset.who!
    if (s.value === 'you') { d.you = k; f.save.userTeam = k; delete d.yours } else if (d.you === k) d.you = null
    h.changed()
  }))
  el.querySelectorAll<HTMLInputElement>('[data-protect]').forEach((c) => c.addEventListener('change', () => {
    const t = f.league.teams[f.byKey.get(f.save.userTeam)!.index], roles = rolesOf(t)
    const game = { overallIsEstimate: false, platform: h.game.platform }
    const mine = new Set(d.yours ?? bestProtected(t, d.protect, game))
    const role = c.dataset.role as Role
    if (c.checked) {
      const has = t.players.filter((p, k) => roles[k] === role && mine.has(p.name)).length
      if (has >= d.protect[role]) { c.checked = false; problem = `You can protect ${d.protect[role]} ${ROLE_WORD[role].toLowerCase()}; uncheck one first.`; h.changed(); return }
      mine.add(c.dataset.protect!)
    } else mine.delete(c.dataset.protect!)
    problem = ''
    d.yours = [...mine]
    h.changed()
  }))
}

// ------------------------------------------------------------------ the expansion draft (its own phase)
// The draft started: the CPU's picks made up to the person's first.
export function startExpansionDraft(f: Franchise, game: GameConfig, teamTag: (k: string) => string) {
  f.startDraft(); f.draftCpu()
  for (const k of f.draft!.order) f.setNewTeamLines(k, linesFor({ f, game, teamTag } as TeamsPageHost))
}

export function renderDraftPage(el: HTMLElement, h: TeamsPageHost) {
  const f = h.f, d = f.draft!
  const clock = f.onTheClock()
  const n = d.order.length
  const round = Math.floor(d.picks.length / n) + 1
  let html = `<div class="box"><h2>${esc(f.structure.season)} ${f.isCollege ? 'portal' : 'expansion'} draft</h2>
    <p class="note">${d.order.map((k) => `${h.teamTag(k)} ${f.team(k).players.length} players`).join(' - ')}
      - a team can lose ${mostLost(d)} in all, ${d.mostFromEach ?? 1} to each new team - ${d.serpentine ? 'serpentine order' : 'the same order every round'}</p>
    ${problem ? `<p class="error">${esc(problem)}</p>` : ''}`
  if (clock && clock === d.you) {
    const need = f.draftNeeds(clock)
    const pool = f.draftPool(clock).filter((p) => poolRole === 'all' || p.role === poolRole)
    html += `<h3>Round ${round}: your pick for ${h.teamTag(clock)}</h3>
      <p class="note">Still to draft: ${(['F', 'D', 'G'] as const).map((r) => `${need[r]} ${ROLE_WORD[r].toLowerCase()}`).join(', ')}.</p>
      <p class="toggle">${(['all', 'F', 'D', 'G'] as const).map((r) => `<button data-pool="${r}" class="${poolRole === r ? 'on' : ''}">${r === 'all' ? 'All' : ROLE_WORD[r]}</button>`).join('')}
        <button class="small" id="dr-auto">Let the CPU pick for me</button></p>
      <div class="draft-pool"><table><thead><tr><th>Player</th><th>Pos</th><th>Overall</th><th>From</th><th></th></tr></thead><tbody>
      ${pool.slice(0, 150).map((p) => `<tr><td data-player="${esc(p.from)}|${esc(p.name)}">${esc(p.name)}</td><td>${ROLE_SHORT[p.role]}</td><td>${ovrCell(p.overall)}</td><td>${h.teamTag(p.from)}</td>
        <td><button class="small" data-pick="${esc(p.from)}|${esc(p.name)}"${need[p.role] > 0 ? '' : ' disabled title="Your roster has its ' + ROLE_WORD[p.role].toLowerCase() + '"'}>Draft</button></td></tr>`).join('')}
      </tbody></table></div>`
  } else if (!clock) {
    html += `<p><b>The draft is done.</b> Check the new teams in the Team editor once the season begins, or <b>Begin season</b> below.</p>`
  }
  html += `<h3>Picks</h3>${d.picks.length ? `<div class="draft-picks"><table><thead><tr><th>#</th><th>Team</th><th>Player</th><th>Pos</th><th>Overall</th><th>From</th></tr></thead><tbody>
    ${d.picks.map((p, i) => `<tr><td>${i + 1}</td><td>${h.teamTag(p.to)}</td><td data-player="${esc(p.to)}|${esc(p.name)}">${esc(p.name)}</td><td>${ROLE_SHORT[p.role]}</td><td>${ovrCell(p.overall)}</td><td>${h.teamTag(p.from)}${p.callUp ? ` <span class="note">calls up ${esc(p.callUp)}</span>` : ''}</td></tr>`).reverse().join('')}
    </tbody></table></div>` : '<p class="note">None yet.</p>'}</div>`
  el.innerHTML = html

  const after = () => {
    for (const k of d.order) f.setNewTeamLines(k, linesFor(h))
    h.changed()
  }
  el.querySelector('#dr-auto')?.addEventListener('click', () => {
    // One pick made as the CPU would make it, then on to the next.
    const to = f.onTheClock()
    const pick = to ? cpuChoice(f.draftPool(to), f.draftNeeds(to)) : null
    if (to && pick) { f.draftPick(to, pick.from, pick.name); f.draftCpu() }
    after()
  })
  el.querySelectorAll<HTMLButtonElement>('[data-pool]').forEach((b) => b.addEventListener('click', () => { poolRole = b.dataset.pool as Role | 'all'; h.changed() }))
  el.querySelectorAll<HTMLButtonElement>('[data-pick]').forEach((b) => b.addEventListener('click', () => {
    const [from, name] = b.dataset.pick!.split('|')
    problem = ''
    try { f.draftPick(f.onTheClock()!, from, name); f.draftCpu() } catch (e) { problem = (e as Error).message }
    after()
  }))
}
