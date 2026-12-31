// NHL 94 Franchise, test build: load the files, start (or continue) a season, and run it from the
// hub, playing or simulating games.
import { realNhlPlayoffs, realNhlTies } from './franchise/nhl-playoff-history'
import { startExpansionDraft } from './app/teams-page'
import { defaultSnesLook, fhmBanner } from './app/team-editor'
import { applyLibrary, loadLibrary, logosFromPng, lookFor, withLook } from './app/team-looks'
import { primeDefaults } from './franchise/progression'
import { scoringFor } from './franchise/scoring'
import { pickJerseys, jerseyPanel } from './app/jersey-picker'
import { countryEdit } from './app/country-looks'
import { WJC_COUNTRIES, ALL_COUNTRIES, countryOf, wjcSetupDay } from './franchise/wjc'
import { slotOptions, choiceLabel, plannedEvent, setupDay as intlSetupDay, nationName, gameTied, startYearOf, type Intl, type Slot, type Choice } from './franchise/intl'
import { optionsOf, OT_SHORT, gameOptionsHtml, readGameOptions, type GameOptions } from './app/game-options'
import { matchupSpider, topPlayersHtml } from './app/team-spider'
import { lightAtHome } from './snes-matchup'
import { withTeamEdits, type TeamEdit } from './franchise/team-edits'
import { openRom } from '../../NOSE4Web Source/src/core/rom'
import type { GameConfig } from '../../NOSE4Web Source/src/core/games'
import { mountControls, showControlsIn } from './controls'
import { renderAppSettings, playNowHacks } from './app/app-settings'
import { TeamEditor } from './app/team-editor'
import { decodePng } from './app/player'
import { readLooksFile, type LooksFile, type TeamLook } from './app/team-looks'
import { applyRealLeague, undoRealLeague, realSeasonId, isRealPreset, type RealTeam } from './app/real-league'
import { loadLeague, saveLeague, DEFAULT_LEAGUE, PERIOD_LENGTHS, LINE_CHANGES, GOALIES, CPU_LEVELS, DIFFICULTIES, type LeagueSettings } from './league'
import { withBestLine } from './franchise/position-lines'
import { readLeague as readLeagueFile, type League, type LeagueFile, type LeagueTeam, leagueTeamName } from './league-data'
import { recall, remember, forget } from './store'
import { toFranchiseBase } from './snes-base-patch'
import { PRESETS, fetchPreset, fetchPresetSetup, fetchPresetLooks, presetInUse, setPresetInUse, presetsChecked, presetSeasonLabel } from './app/presets'
import { leagueTeams, STRUCTURE_MARK, type LeagueStructure, type TeamLeagueEntry } from './franchise/structure'
import { makeSchedule, type Schedule, type ScheduledGame } from './franchise/schedule'
import { TIE_STYLES, MODERN_NHL_TIES, otSkaters, withOtSkaters, type SimSettings, type TiedGames } from './franchise/season'
import { Franchise, loadSave, deleteSave, loadSetup, deleteSetup, loadTournament, type FranchiseSave } from './app/franchise'
import { TOURNAMENTS, tournamentOf, tournamentSave } from './app/tournament-mode'
import { alignmentProblems } from './app/setup-pages'
import { seasonHackState, recommendedSeasonHacks } from './snes-hacks'
import { rangeProblems } from './franchise/schedule'
import { collegeProblems } from './franchise/college'
import { scheduleRange } from './franchise/structure'
import { Hub } from './app/hub'
import { mountStartTabs, showStartTab } from './app/start-tabs'
import { PN_INTL, PN_WJC, PN_MENS, PN_JUNIORS, isIntlId, pnIntlOf, pnIntlShort, pnIntlTeam, countrySlot, pnNeutralLogo, featuredMatchup } from './app/play-now-featured'
import { BannerMaker, SnesBannerMaker } from './app/banners'
import { installPlayerHover } from './app/player-hover'
import { playMatchup, leaveGame, toggleMute } from './app/player'
import { boxScoreHtml, boxScoreOf, esc, dateLong } from './app/views'
import type { BoxScore } from './boxscore'
import type { GameResult } from './franchise/season'
import { ask, tell, askText } from './app/ask'
import { setupOf, setupFileBytes, readSetupFile, setupFileName, downloadBytes } from './app/league-setup-file'
import { listSaves, writeSave, readSave, deleteSaved, saveFileText, readSaveFile, download, fileName, type SaveMeta } from './app/saves'
import { PLAYOFF_FORMATS, PLAYOFF_KINDS, DEFAULT_TEAMS, SERIES_FORMATS, byesFor, playoffKind, playoffLabel, startPlayoffs, roundName, totalRounds, mcintyreFits, mcintyreRounds, MCINTYRE_TEAMS, type SeriesFormat } from './franchise/playoffs'
import { fitScreen, setUpScreen } from './app/screen-fit'
import { repairWjcPool } from './app/wjc-pool'

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T

// ---------------------------------------------------------------- files
let romFile: LeagueFile | null = null
let romGame: GameConfig | null = null
let leagueJson: LeagueFile | null = null
let pictureFiles: LeagueFile[] = []
let structureFile: LeagueFile | null = null
let scheduleFile: LeagueFile | null = null
let league: League | null = null
let structure: LeagueStructure | null = null
let schedule: Schedule | null = null
let saved: FranchiseSave | undefined
let franchise: Franchise | null = null
let hub: Hub | null = null

const bytesOf = async (f: File, name = f.name): Promise<LeagueFile> => ({ name, bytes: new Uint8Array(await f.arrayBuffer()) })
const json = (f: LeagueFile) => JSON.parse(new TextDecoder().decode(f.bytes))
const refsOf = (l: League, s: LeagueStructure) => leagueTeams(l.teams as (LeagueTeam & { league?: TeamLeagueEntry })[], s)

// Any ROM loaded becomes the franchise's base ROM (src/snes-base-patch.ts): the original game is
// patched to it, the base is used as it is, and other ROMs are turned away. Says whether the ROM is in
// use, and whether it was patched (so the patched one is what the browser remembers).
async function useRom(file: LeagueFile): Promise<{ ok: boolean; patched: boolean }> {
  try {
    if (!/\.(sfc|smc)$/i.test(file.name)) throw new Error("This isn't an SNES ROM. The app plays NHL 94 for the SNES: choose its .sfc or .smc file.")
    const base = await toFranchiseBase(file.bytes)
    let p: ReturnType<typeof openRom>
    try { p = openRom(base.bytes) } catch { throw new Error("This file isn't NHL 94 for the SNES.") }
    if (p.game.platform !== 'snes' || p.game.edition === 95) throw new Error('This needs NHL 94 for the SNES.')
    romFile = { name: file.name, bytes: base.bytes }; romGame = p.game
    $('rom-status').textContent = `${file.name}: ${p.game.title} (${p.game.productCode})${base.patched ? ', patched to the franchise base ROM' : ''}.`
    if (league && league.platform !== p.game.platform) $('rom-status').textContent += ' The league file is not for the SNES game.'
    return { ok: true, patched: base.patched }
  } catch (e) { $('rom-status').textContent = `${file.name}: ${(e as Error).message}`; return { ok: false, patched: false } }
}

// Reads the league file, structure and schedule together; says what's missing or wrong.
function useLeagueFiles(): boolean {
  league = null; structure = null; schedule = null
  const out: string[] = []
  try {
    if (!leagueJson) throw new Error('Choose the league file.')
    const l = readLeagueFile(leagueJson, pictureFiles)
    const withPics = l.teams.filter((_, i) => l.pictures.has(i)).length
    if (l.platform === 'snes') out.push(`${leagueJson.name}: ${l.teams.length} teams (SNES), ratings 0-6; logos and banners from the ROM.`)
    else {
      out.push(`${leagueJson.name}: ${l.teams.length} teams, ratings ${l.hacks?.wideRatings ? '0-15' : '0-6'}${pictureFiles.length ? `, pictures for ${withPics}` : ', no pictures (banners lettered, plain crests for logos)'}.`)
      const coloured = l.teams.filter((_, i) => l.menuPalettes[i]).length
      out.push(coloured === l.teams.length ? 'Banner colours for every team.'
        : `Banner colours for ${coloured} of ${l.teams.length} teams in the file; the rest use the ROM's colours for their team number.`)
    }
    if (romGame && romGame.platform !== l.platform) throw new Error('This league is not for the SNES game.')
    league = l
    if (!structureFile) throw new Error('Choose the league structure.')
    const s = json(structureFile) as LeagueStructure
    if (s.file !== STRUCTURE_MARK) throw new Error(`${structureFile.name} isn't a league structure file.`)
    const refs = refsOf(l, s)
    if (refs.length < 2) throw new Error('The league file has fewer than two teams with a "league" entry (conference, division).')
    structure = s
    out.push(`${s.name}: ${refs.length} teams in ${s.conferences.map((c) => c.divisions.length).reduce((a, b) => a + b, 0)} divisions.`)
    if (scheduleFile) {
      const sch = json(scheduleFile) as Schedule
      if (sch.file !== 'NHL94 Franchise schedule') throw new Error(`${scheduleFile.name} isn't a schedule file.`)
      const keys = new Set(refs.map((r) => r.key))
      const bad = sch.games.find((g) => !keys.has(g.home) || !keys.has(g.away))
      // A schedule for another league (an older file the page remembers): left out, not an error.
      if (bad) out.push(`${scheduleFile.name} is for another league (it has ${keys.has(bad.home) ? bad.away : bad.home}, which this league file doesn't), so it's left out: the schedule is made when the season begins.`)
      else {
        schedule = sch
        out.push(`${scheduleFile.name}: ${sch.games.length} games, ${dateLong(sch.games[0].date)} to ${dateLong(sch.games.at(-1)!.date)}.`)
      }
    } else out.push('No schedule chosen: one will be made from the structure when the season starts.')
    $('league-status').textContent = out.join(' ')
    return true
  } catch (e) {
    $('league-status').textContent = [...out, (e as Error).message].join(' ')
    return false
  }
}

// The start page once the files are in: continue the season in progress (or the set-up), or set
// up a new one. With no season in progress, loading the files goes straight to the set-up
// (Settings), unless `stay` (Change files).
let draft: FranchiseSave | undefined
async function showBegin(_stay = false) {
  const ready = !!(romFile && league && structure && romGame?.platform === league.platform)
  // First visit (no ROM yet): only the ROM card, until a ROM is chosen (Sean 2026-12-21).
  const first = !romFile
  $('begin').hidden = first
  $('rom-box').classList.toggle('rom-first', first)
  $('rom-note').textContent = first
    ? "Upload any NHL '94 SNES ROM in .sfc or .smc format to get started. Your ROM stays in this browser and is never uploaded. The page remembers it for next time."
    : 'Your NHL 94 ROM stays in this browser and is never uploaded. The page remembers it for next time.'
  $('forget').hidden = first
  if (first) $('saves-box').hidden = true
  showPresets(ready)
  void showTournaments()
  // The open tab again once there's a ROM: Play Now's match-up needs only the ROM, not a season's files.
  if (!first) showStartTab()
  if (!ready) { $('continue-box').hidden = true; return }
  const refs = refsOf(league!, structure!)
  $('saves-box').hidden = false
  void renderSaves()
  saved = await loadSave()
  draft = await loadSetup()
  const canContinue = !!saved && saved.leagueName === league!.name && refs.some((r) => r.key === saved!.userTeam)
  const hasDraft = !!draft && draft.leagueName === league!.name
  $('continue-box').hidden = !canContinue
  $('new-season').textContent = hasDraft ? 'Continue set-up' : 'Start'
  $('new-setup').hidden = !hasDraft
  if (canContinue) {
    // The team's banner (as edited), the date, and its record as the season counts it.
    let html = ''
    try {
      const f = new Franchise(league!, saved!.structure ?? structure!, saved!)
      const me = f.byKey.get(saved!.userTeam)!, row = f.standings().find((r) => r.key === me.key)
      const maker = romGame?.platform === 'snes' ? new SnesBannerMaker(romFile!.bytes, f.league) : new BannerMaker(romFile!.bytes, f.league)
      const url = maker.url(me.index)
      html = `${url ? `<img class="banner continue-banner" src="${url}" alt="${esc(me.name)}" title="${esc(me.name)}">` : `<div class="continue-name">${esc(me.name)}</div>`}
        <div class="continue-date">${dateLong(saved!.currentDate)}</div>
        <div class="continue-record">${row ? `${f.recordText(row)}, ${row.pts} pts` : ''}</div>`
    } catch {
      html = `<div class="continue-name">${esc(refs.find((r) => r.key === saved!.userTeam)!.name)}</div><div class="continue-date">${dateLong(saved!.currentDate)}</div>`
    }
    $('continue-text').innerHTML = html
  }
  // (Loading files no longer goes straight to the set-up: the button below asks for it.)
}

// ---- Start a season: your own files, or a season prepared with the app (a preset).
// A league, then one of its seasons (Sean 2026-11-28). Presets are '<league>-<season>'.
let presetKind: 'files' | 'current' | 'classic' = PRESETS.find((p) => p.id === presetInUse())?.kind ?? 'current'
const presetLeagueOf = (id: string) => id.split('-')[0]
const PRESET_LEAGUES = [...new Set(PRESETS.map((p) => presetLeagueOf(p.id)))]
let presetLeague = presetLeagueOf(presetInUse() ?? 'nhl')
function showPresets(ready: boolean) {
  const pick = $('preset-pick'), sel = $<HTMLSelectElement>('preset-select'), using = presetInUse()
  pick.hidden = presetKind === 'files'
  if (presetKind !== 'files') {
    $('preset-league').innerHTML = PRESET_LEAGUES.map((k) => `<option value="${k}"${k === presetLeague ? ' selected' : ''}>${k.toUpperCase()}</option>`).join('')
    const list = PRESETS.filter((p) => presetLeagueOf(p.id) === presetLeague).sort((a, b) => b.id.localeCompare(a.id))
    sel.innerHTML = `${list.some((p) => p.id === using) ? '' : '<option value="">Choose...</option>'}${list.map((p) => `<option value="${p.id}"${p.id === using ? ' selected' : ''}>${esc(presetSeasonLabel(p.id))}</option>`).join('')}`
  }
  const what = league && structure ? `${league.name}: ${refsOf(league, structure).length} teams.` : ''
  const usingPreset = PRESETS.find((p) => p.id === using && presetLeagueOf(p.id) === presetLeague)
  let note = ''
  if (!romFile) note = 'Choose your NHL 94 ROM under Your ROM below first.'
  else if (presetKind === 'files') note = using ? 'Choose your league files under Your files below.' : ready ? `Your files: ${what}` : 'Choose your league files under Your files below.'
  else if (!usingPreset) note = 'Pick a season.'
  else if (romGame?.platform !== 'snes') note = 'The prepared seasons are for the SNES: choose the SNES ROM below.'
  else note = ready ? what : ''
  $('preset-note').textContent = note
  const usable = ready && (presetKind === 'files' ? !using : !!usingPreset)
  $<HTMLButtonElement>('new-season').disabled = !usable
  $<HTMLButtonElement>('new-setup').disabled = !usable
}
$<HTMLSelectElement>('preset-league').addEventListener('change', (e) => {
  presetLeague = (e.target as HTMLSelectElement).value; presetKind = 'current'
  void showBegin(true)
})
$<HTMLSelectElement>('preset-select').addEventListener('change', async (e) => {
  const p = PRESETS.find((x) => x.id === (e.target as HTMLSelectElement).value)
  if (!p) return
  $('preset-note').textContent = `Loading ${p.label}...`
  try {
    const got = await fetchPreset(p)
    leagueJson = got.league; structureFile = got.structure; scheduleFile = got.schedule
    useLeagueFiles()
    setPresetInUse(p.id); presetKind = p.kind
    await remember('league', got.league); await remember('structure', got.structure); await remember('schedule', got.schedule)
  } catch (err) { $('preset-note').textContent = (err as Error).message; return }
  await showBegin(true)
})

// ---- Tournaments (Sean 2026-12-21, v1.1; tournament-mode.ts): one tournament on its own, played as a
// save of its season's prepared league with no club games. Kept apart from the franchise's save.
let tourSaved: FranchiseSave | undefined
async function showTournaments() {
  const sel = $<HTMLSelectElement>('tour-select')
  if (!sel.options.length) {
    const opts = (g: 'now' | 'past') => TOURNAMENTS.filter((t) => t.group === g).map((t) => `<option value="${t.id}">${esc(t.label)}</option>`).join('')
    sel.innerHTML = `<optgroup label="2026-27 rosters">${opts('now')}</optgroup><optgroup label="From hockey history (real rosters)">${opts('past')}</optgroup>`
  }
  tourSaved = await loadTournament()
  const snes = !!romFile && romGame?.platform === 'snes'
  $('tour-continue').hidden = !tourSaved || !snes
  if (tourSaved?.tournament) {
    const t = tourSaved.tournament, ev = tourSaved.intl?.events[0], w = tourSaved.wjc
    const status = t.kind === 'wjc' ? (w?.status === 'done' ? 'over' : w ? 'under way' : 'being set up') : (ev?.status === 'done' ? 'over' : ev ? 'under way' : 'being set up')
    $('tour-continue-text').textContent = `${t.name}: ${status}, ${dateLong(tourSaved.currentDate)}.`
  }
  $<HTMLButtonElement>('tour-start').disabled = !snes
  $('tour-note').textContent = snes ? '' : 'Choose your NHL 94 ROM under Your ROM below first.'
}
// The prepared season a tournament is played in.
async function tournamentLeague(presetId: string): Promise<{ league: League; structure: LeagueStructure }> {
  const p = PRESETS.find((x) => x.id === presetId)
  if (!p) throw new Error(`The ${presetId.slice(4)} season isn't in this app.`)
  const got = await fetchPreset(p)
  return { league: readLeagueFile(got.league), structure: json(got.structure) as LeagueStructure }
}
async function openTournament(save: FranchiseSave) {
  const { league: lg, structure: st } = await tournamentLeague(save.tournament!.preset)
  openHub(new Franchise(lg, st, save))
}
$('tour-start').addEventListener('click', async () => {
  const c = tournamentOf($<HTMLSelectElement>('tour-select').value)
  if (!c || !romFile) return
  if (tourSaved?.tournament && !await ask(`Start the ${c.label}? The tournament in progress (${tourSaved.tournament.name}) is replaced.`, 'Start it')) return
  $('tour-note').textContent = `Loading the ${c.preset.slice(4)} season...`
  try {
    const { league: lg, structure: st } = await tournamentLeague(c.preset)
    // Any team: the season has no club games.
    const first = refsOf(lg, st)[0].key
    const none: Schedule = { file: 'NHL94 Franchise schedule', format: 1, league: st.name, season: st.season, seed: 0, teams: {}, games: [], notes: [] } as unknown as Schedule
    const f = Franchise.start(lg, st, none, first)
    f.save.tournament = tournamentSave(c)
    f.save.leagueSettings = { ...settings, ...primeDefaults(false) }
    try { f.save.hacks = recommendedSeasonHacks(romFile.bytes) } catch { /* the ROM's own */ }
    // The season's default looks: club colours for the players' photos.
    try { const looks = await fetchPresetLooks(c.preset); if (looks?.looks.length) applyLibrary(f, romFile.bytes, openRom(romFile.bytes), looks) } catch (e) { console.warn('tournament looks', e) }
    f.save.worldJuniors = c.kind === 'wjc'
    f.save.currentDate = c.kind === 'wjc' ? wjcSetupDay(f.wjcEnds) : intlSetupDay(c.event!)
    await f.persist()
    tourSaved = f.save
    $('tour-note').textContent = ''
    openHub(f)
  } catch (e) { $('tour-note').textContent = (e as Error).message }
})
$('tour-continue-btn').addEventListener('click', async () => {
  if (!tourSaved) return
  try { await openTournament(tourSaved) } catch (e) { $('tour-note').textContent = (e as Error).message }
})

// Opens the set-up (the draft if there is one), on the Settings tab.
async function openSetup() {
  try {
    draft ??= await loadSetup()
    let f: Franchise
    if (draft && draft.leagueName === league!.name) f = new Franchise(league!, structure!, draft)
    else {
      const refs = refsOf(league!, structure!)
      const first = saved?.userTeam && refs.some((r) => r.key === saved!.userTeam) ? saved.userTeam : refs.slice().sort((a, b) => a.name.localeCompare(b.name))[0].key
      // A prepared season with a default set-up (NCAA 2026-27: Sean's) starts from it: its teams'
      // looks, rules and playoffs; the game options as last used in this browser; your team.
      const preset = PRESETS.find((p) => p.id === presetInUse())
      const given = preset ? await fetchPresetSetup(preset).catch((e) => { console.warn('preset set-up', e); return null }) : null
      if (given && given.leagueName === league!.name) {
        const { periodLength, penalties, offsides, lineChanges, goalies, difficulty, cpuLevel, fighting } = settings
        given.leagueSettings = { ...settings, mcintyre: false, clarkson: false, ...primeDefaults(league!.extra?.league === 'NCAA' || !!(given.structure ?? structure!).schedule?.college), ...(given.leagueSettings ?? {}), periodLength, penalties, offsides, lineChanges, goalies, difficulty, cpuLevel, fighting }
        // Simmed scoring: the scoring factors' for the season (Sean 2026-11-27).
        { const st = given.structure ?? structure!, era = scoringFor(st.season, league!.extra?.league === 'NCAA' || !!st.schedule?.college ? 'NCAA' : 'NHL'); if (era) given.leagueSettings.era = era }
        given.userTeam = first; given.setup = true; given.startedAt = new Date().toISOString()
        f = new Franchise(league!, given.structure ?? structure!, given)
        // ...then the season's default looks over its teams (Sean's Team Looks, built in by Update Season
        // Looks), as Play Now does (Sean 2026-12-12: NCAA included).
        if (romGame?.platform === 'snes') {
          try {
            const seasonLooks = await fetchPresetLooks(preset!.id)
            if (seasonLooks?.looks.length) applyLibrary(f, romFile!.bytes, openRom(romFile!.bytes), seasonLooks)
          } catch (e) { console.warn('default looks', e) }
        }
        await f.persist()
        draft = f.save
        openHub(f)
        hub!.settingsPage = 'league'
        hub!.show('settings')
        return
      }
      f = Franchise.setup(league!, structure!, first)
      // A prepared NHL season: the save follows the real league between seasons (real-league.ts).
      { const p = presetInUse(); if (isRealPreset(p)) f.save.real = { preset: p!, follow: true } }
      // A season from Franchise Hockey Manager plays its own schedule (the real one) when it came with it.
      f.save.useScheduleFile = !!(league!.extra && schedule)
      // The World Juniors (Sean 2026-11-30): on for a season with a World Juniors pool.
      f.save.worldJuniors = WJC_SEASONS.includes(f.structure.season)
      // The season's League Settings: the game options as last used in this browser; the playoffs
      // as this league has them (not another save's): college, a national tournament of 16, single
      // games, every round at a neutral site; otherwise the first format the alignment fits, best
      // of 7. The league's own season scoring for simmed games, where its structure file has it.
      const fits = (fmt: LeagueSettings['playoffFormat'], teams?: number) => { try { return !startPlayoffs(f.standings(), f.structure, fmt, false, [], teams).error } catch { return false } }
      const pick = ([['nhl', 16], ['conference8', 8], ['division4', 4], ['league16', 16], ['league16', 8], ['league16', 4]] as const).find(([fmt, n]) => fits(fmt, n)) ?? ['nhl', 16]
      // A real NHL season: that season's own format (Sean 2026-12-04; nhl-playoff-history.ts).
      const real = !f.isCollege && league!.extra?.league === 'NHL' ? realNhlPlayoffs(f.structure.season) : null
      // ...and that season's own tied games: overtime, shootout, ties and the loser point (Sean 2026-12-09).
      { const ties = !f.isCollege && league!.extra?.league === 'NHL' ? realNhlTies(f.structure.season) : null; if (ties) f.save.tiedGames = ties }
      const playoffs: Partial<LeagueSettings> = f.isCollege
        ? { playoffFormat: 'league16', playoffTeams: Math.min(16, f.refs.length), reseed: false, roundFormats: Array(6).fill('single'), playoffSites: Array(6).fill('') }
        : real && fits(real.format, real.teams)
          ? { playoffFormat: real.format, playoffTeams: real.teams, reseed: real.reseed, roundFormats: [...real.rounds, ...Array(6).fill('bo7')].slice(0, 6), playoffSites: [] }
          : { playoffFormat: pick[0], playoffTeams: pick[1], reseed: false, roundFormats: Array(6).fill('bo7'), playoffSites: [] }
      // Player progression's prime ages: the league kind's own (primeDefaults).
      f.save.leagueSettings = { ...settings, mcintyre: false, clarkson: false, ...playoffs, ...primeDefaults(f.isCollege), ...(structure!.era ? { era: { ...structure!.era } } : {}) }
      // Simmed scoring: the scoring factors' for the season (Sean 2026-11-27: the CSV is the source of truth).
      { const era = scoringFor(structure!.season, f.isCollege ? 'NCAA' : 'NHL'); if (era) f.save.leagueSettings.era = era }
      // The hacks start as the recommended ones (Settings › Hacks), whatever the ROM has.
      if (romGame?.platform === 'snes') { try { f.save.hacks = recommendedSeasonHacks(romFile!.bytes) } catch { /* the ROM's own */ } }
      // Teams the league file puts in another team's place (college teams, teams long gone) get a
      // look of their own: the default logo in their colours and a banner to match.
      if (romGame?.platform === 'snes') {
        try {
          const rom = romFile!.bytes, project = openRom(rom)
          for (const t of league!.teams) {
            const e = (t as { league?: TeamLeagueEntry }).league
            if (!e?.borrowed || f.save.teamEdits?.[e.key]) continue
            f.save.teamEdits ??= {}
            f.save.teamEdits[e.key] = defaultSnesLook(rom, project, e.look ?? 0, t.palette, t.names[0])
          }
          // Logos that came with the league file (FHM seasons: the era's logo, Sean 2026-11-23) become
          // the team's menu and centre ice logos.
          for (const t of league!.teams) {
            const tf = t as { league?: TeamLeagueEntry & { logo?: string; logoFile?: string }; eraColours?: boolean; fhm?: { colours?: string[] } }
            const e = tf.league
            // Teams in FHM's colours (old franchises, colleges, era colours): banners in them too.
            if (e && (e.borrowed || tf.eraColours) && tf.fhm?.colours) {
              const banner = fhmBanner(project, e.look ?? 0, tf.fhm.colours)
              if (banner) { f.save.teamEdits ??= {}; f.save.teamEdits[e.key] = { ...(f.save.teamEdits[e.key] ?? {}), bannerColours: banner } }
            }
            if (!e?.logo) continue
            try {
              const made = await logosFromPng(rom, project, e.look ?? 0, e.logo, t.palette.slice(0, 16))
              f.save.teamEdits ??= {}
              f.save.teamEdits[e.key] = { ...(f.save.teamEdits[e.key] ?? {}), ...made }
            } catch (err) { console.warn(`logo for ${e.key} (${e.logoFile})`, err) }
          }
          f.setTeamEdit(f.user.key, f.teamEdit(f.user.key))   // the league laid again with them
          // The season's default looks (Sean's Team Looks, 2026-11-29), then the looks library (Team
          // editor), if one is loaded: each team's look for this season.
          const used = presetInUse(), seasonLooks = used ? await fetchPresetLooks(used) : null
          if (seasonLooks?.looks.length) applyLibrary(f, rom, project, seasonLooks)
          const lib = await loadLibrary()
          if (lib) applyLibrary(f, rom, project, lib)
        } catch (e) { console.warn('default looks', e) }
      }
      await f.persist()
    }
    draft = f.save
    openHub(f)
    hub!.settingsPage = 'league'
    hub!.show('settings')
  } catch (e) { $('start-status').textContent = (e as Error).message }
}

const fileInput = (id: string, use: (f: LeagueFile) => Promise<void> | void) =>
  $(id).addEventListener('change', async (ev) => {
    const f = (ev.target as HTMLInputElement).files?.[0]; if (!f) return
    await use(await bytesOf(f)); await showBegin()
  })
fileInput('rom-file', async (f) => { if ((await useRom(f)).ok) await remember('rom', romFile!) })
fileInput('league-file', async (f) => { leagueJson = f; setPresetInUse(null); presetKind = 'files'; useLeagueFiles(); await remember('league', f) })
fileInput('structure-file', async (f) => { structureFile = f; setPresetInUse(null); presetKind = 'files'; useLeagueFiles(); await remember('structure', f) })
fileInput('schedule-file', async (f) => { scheduleFile = f; setPresetInUse(null); presetKind = 'files'; useLeagueFiles(); await remember('schedule', f) })
$('pictures-folder').addEventListener('change', async (ev) => {
  const list = [...((ev.target as HTMLInputElement).files ?? [])].filter((f) => /\.png$/i.test(f.name))
  pictureFiles = await Promise.all(list.map((f) => bytesOf(f, (f.webkitRelativePath || f.name).split('/').slice(1).join('/') || f.name)))
  useLeagueFiles(); await remember('pictures', pictureFiles); await showBegin()
})
$('forget').addEventListener('click', async () => {
  await forget(); setPresetInUse(null); presetKind = 'files'
  romFile = leagueJson = structureFile = scheduleFile = null; pictureFiles = []; league = null; structure = null; schedule = null
  $('rom-status').textContent = ''; $('league-status').textContent = ''
  await showBegin()
})

void recall().then(async (r) => {
  await presetsChecked
  if (r.rom && (await useRom(r.rom)).patched) await remember('rom', romFile!)   // a ROM remembered before patching came in
  leagueJson = r.league ?? null; structureFile = r.structure ?? null; scheduleFile = r.schedule ?? null; pictureFiles = r.pictures ?? []
  // A prepared season in use: its files as they are now (an update reaches seasons already set up
  // and played); the copy kept in the browser if they can't be had.
  const preset = PRESETS.find((p) => p.id === presetInUse())
  if (preset) {
    try {
      const got = await fetchPreset(preset)
      leagueJson = got.league; structureFile = got.structure; scheduleFile = got.schedule
      await remember('league', got.league); await remember('structure', got.structure); await remember('schedule', got.schedule)
    } catch (e) { console.warn('preset', e) }
  }
  if (leagueJson || structureFile) useLeagueFiles()
  await showBegin()
})

// ---------------------------------------------------------------- League Settings and Controls
let settings: LeagueSettings = loadLeague()
// A change to League Settings: the season's (kept in its save), and this browser's for the next
// season set up.
function setSettings(next: LeagueSettings) {
  settings = next
  saveLeague(next)
  if (franchise) { franchise.save.leagueSettings = next; void franchise.persist() }
}
const fill = (id: string, labels: string[]) => { $<HTMLSelectElement>(id).innerHTML = labels.map((l, i) => `<option value="${i}">${l}</option>`).join('') }
fill('ls-period', PERIOD_LENGTHS); fill('ls-goalies', GOALIES)
// Line changes: On or Auto. Off (one line plays all game) isn't offered in a season.
$<HTMLSelectElement>('ls-lines').innerHTML = [0, 2].map((i) => `<option value="${i}">${LINE_CHANGES[i]}</option>`).join('')
if (settings.lineChanges === 1) { settings = { ...settings, lineChanges: 0 }; saveLeague(settings) }
$<HTMLSelectElement>('ls-playoffs').innerHTML = PLAYOFF_KINDS.map((p) => `<option value="${p.key}">${p.label}</option>`).join('')
$<HTMLSelectElement>('ls-tie-style').innerHTML = TIE_STYLES.map((t) => `<option value="${t.key}">${t.label}</option>`).join('')
$<HTMLSelectElement>('ls-cpu-level').innerHTML = CPU_LEVELS.map((d) => `<option value="${d.key}">${d.label}</option>`).join('')
$<HTMLSelectElement>('ls-difficulty').innerHTML = DIFFICULTIES.map((d) => `<option value="${d.key}">${d.label}</option>`).join('')
function difficultyNote(key: LeagueSettings['difficulty']): string {
  const d = DIFFICULTIES.find((x) => x.key === key)!
  const by = (n: number | 'max') => (n === 'max' ? 'maxed out' : `${n > 0 ? '+' : '-'}${Math.abs(n)}`)
  const what = d.user === 0 && d.cpu === 0 ? 'Ratings handicap: none.' : `Your skaters ${by(d.user)}, the CPU's ${by(d.cpu)}`
    + ' on speed, agility, offensive and defensive awareness, shot power, checking, stick handling, shot accuracy and pass accuracy (within the league\'s rating scale).'
  return `Difficulty: at Original, the game's own computer player runs the CPU's team. From Easy up, a bot plays it through a controller as a person would, reacting faster at each level. ${what} Both count only in games you play against the CPU, never in watched or simmed games, and goalies' ratings never change.${hotColdNote()}`
}
// The SNES game's hot and cold bug (on unless Settings › Hacks has the fix): a cold roll sends a
// rating to the maximum in play, for both teams, whatever the difficulty.
function hotColdNote(): string {
  const rom = romFile?.bytes
  if (romGame?.platform !== 'snes' || !rom) return ''
  try {
    if (seasonHackState(rom, franchise?.save.hacks).choices.hotColdFix) return ''
  } catch { return '' }
  return " Note: this ROM keeps the original game's hot and cold bug, so before each game about half of every player's ratings (yours and the CPU's) are rolled cold and play at the maximum, 100, whatever the difficulty. Edit Lines shows them as 100. The Hot and cold bug fix under Settings > Hacks removes it."
}
function showSettings() {
  $<HTMLSelectElement>('ls-period').value = String(settings.periodLength)
  $<HTMLSelectElement>('ls-lines').value = String(settings.lineChanges)
  $<HTMLSelectElement>('ls-goalies').value = String(settings.goalies)
  $<HTMLSelectElement>('ls-cpu-level').value = settings.cpuLevel ?? 'original'
  $<HTMLSelectElement>('ls-difficulty').value = settings.difficulty
  const kind = playoffKind(settings.playoffFormat, settings.playoffTeams)
  $<HTMLSelectElement>('ls-playoffs').value = kind.format
  $<HTMLInputElement>('ls-playoff-teams').value = String(kind.teams)
  // The playoffs are fixed once the postseason starts (college: the conference tournaments).
  const locked = !franchise || !!franchise.playoffs || !!franchise.save.confTournaments
  $<HTMLSelectElement>('ls-playoffs').disabled = locked
  $<HTMLInputElement>('ls-playoff-teams').disabled = locked || kind.format === 'nhl'
  const byes = kind.format === 'nhl' ? 0 : byesFor(kind.teams)
  $('ls-playoff-per').textContent = `${PLAYOFF_KINDS.find((p) => p.key === kind.format)?.per || '(always 16)'}${byes ? ` - the top ${byes} get${byes === 1 ? 's' : ''} a bye` : ''}`
  $<HTMLInputElement>('ls-era-goals').value = settings.era.goals.toFixed(2)
  $<HTMLInputElement>('ls-era-shots').value = settings.era.shots.toFixed(1)
  $<HTMLInputElement>('ls-era-sv').value = settings.era.savePct.toFixed(3)
  $('ls-scoring-note').innerHTML = `Simmed games score like a real season, based on <a href="https://www.hockey-reference.com/leagues/stats.html" target="_blank" rel="noopener">Hockey-Reference's league averages</a> for the season's <b>G</b>, <b>SA</b> and <b>SV%</b>. Games you play or watch are always NHL 94.`
  const reseedable = PLAYOFF_FORMATS.find((p) => p.key === settings.playoffFormat)?.reseedable ?? false
  const mc = !!settings.mcintyre && mcintyreFits(kind.format, kind.teams)
  $<HTMLInputElement>('ls-reseed').checked = settings.reseed && reseedable && !mc
  $<HTMLInputElement>('ls-reseed').disabled = !reseedable || locked || mc
  $<HTMLInputElement>('ls-mcintyre').checked = mc
  $<HTMLInputElement>('ls-mcintyre').disabled = locked || kind.format === 'nhl'
  $('ls-mcintyre-note').hidden = !mc
  // The Clarkson rule: college only (it needs conference tournaments, and byes to give).
  $('ls-clarkson-row').hidden = !franchise?.isCollege
  $<HTMLInputElement>('ls-clarkson').checked = !!settings.clarkson && !mc
  $<HTMLInputElement>('ls-clarkson').disabled = locked || mc
  $('ls-clarkson-note').hidden = !franchise?.isCollege || !settings.clarkson || mc
  const started = franchise?.playoffs
  $('ls-playoffs-note').textContent = started
    ? `This season's ${franchise?.isCollege ? 'national tournament' : 'playoffs'} started with ${playoffLabel(started.format, started.teams).toLowerCase()}${started.mcintyre ? ', a McIntyre final eight' : started.reseed ? ', re-seeded each round' : ''}.`
    : franchise?.save.confTournaments ? 'The conference tournaments have started, so the national tournament is set.'
    : `Used when the regular season ends: ${playoffLabel(kind.format, kind.teams).toLowerCase()}${mc ? ', a McIntyre final eight' : ''}.${franchise?.isCollege ? " In a college season this is the national tournament; its field is the conferences' auto-bids and then the best records (Settings > Schedule > Conference tournaments)." : ''} Playoff games go to sudden-death overtime until somebody scores; in a two-game aggregate series the first game has no overtime and the second has it only if the two games are level.`
  // A choice for each round: as many rounds as this league's playoffs would have, named as they are.
  const started2 = franchise?.playoffs
  let names = ['Round 1', 'Round 2', 'Round 3', 'Round 4']
  try {
    const p = started2 ?? (franchise ? startPlayoffs(franchise.standings(), franchise.structure, kind.format, false, [], kind.teams, mc) : null)
    if (p && !p.error) { const n = totalRounds(p); names = Array.from({ length: n }, (_, i) => roundName(p, i + 1)) }
  } catch { /* the generic names */ }
  // Each round: how its series are decided, and whether it's at a neutral site (and which arena).
  const rounds = $('ls-rounds'), sites = settings.playoffSites ?? []
  rounds.innerHTML = names.map((name, i) => {
    const site = sites[i]
    return `<div class="ls-round"><label>${name} <select data-round="${i}"${locked ? ' disabled' : ''}>${SERIES_FORMATS.map((f) =>
      `<option value="${f.key}" ${(settings.roundFormats[i] ?? 'bo7') === f.key ? 'selected' : ''}>${f.label}</option>`).join('')}</select></label>
      <div class="ls-site"><label class="check"><input type="checkbox" data-neutral="${i}"${typeof site === 'string' ? ' checked' : ''}${locked ? ' disabled' : ''}> Neutral site</label>
      ${typeof site === 'string' ? `<input type="text" data-arena="${i}" value="${esc(site)}" placeholder="Arena"${locked ? ' disabled' : ''}>` : ''}</div></div>`
  }).join('')
  const setSites = (i: number, v: string | null) => { const next = (settings.playoffSites ?? []).slice(); while (next.length <= i) next.push(null); next[i] = v; setSettings({ ...settings, playoffSites: next }); showSettings() }
  rounds.querySelectorAll<HTMLSelectElement>('select').forEach((sel) => sel.addEventListener('change', () => {
    const next = settings.roundFormats.slice(); next[Number(sel.dataset.round)] = sel.value as SeriesFormat
    setSettings({ ...settings, roundFormats: next }); showSettings()
  }))
  rounds.querySelectorAll<HTMLInputElement>('[data-neutral]').forEach((x) => x.addEventListener('change', () => setSites(Number(x.dataset.neutral), x.checked ? '' : null)))
  rounds.querySelectorAll<HTMLInputElement>('[data-arena]').forEach((x) => x.addEventListener('change', () => setSites(Number(x.dataset.arena), x.value.trim())))
  showTiedGames()
  $('ls-difficulty-note').textContent = difficultyNote(settings.difficulty)
  $<HTMLInputElement>('ls-penalties').checked = settings.penalties
  $<HTMLInputElement>('ls-offsides').checked = settings.offsides
  $<HTMLInputElement>('ls-offsides').disabled = !settings.penalties
  $<HTMLSelectElement>('ls-fighting').value = settings.fighting ?? 'on'
  const prime = primeDefaults(!!hub?.f?.isCollege)
  $<HTMLInputElement>('ls-prime-start').value = String(settings.primeStart ?? prime.primeStart)
  // International breaks (Sean 2026-11-30): the World Juniors, for a season that has them; locked once set up.
  const intl = !!franchise && (WJC_SEASONS.includes(franchise.structure.season) || franchise.save.wjcPool?.season === franchise.structure.season)
  $('ls-wjc-row').hidden = !intl
  // The NHL's international tournaments (Sean 2026-12-15): this season's, before it and in February.
  const nhlIntl = !!franchise?.intlOn
  $('ls-nhl-intl').hidden = !nhlIntl
  $('ls-intl').hidden = !intl && !nhlIntl
  if (franchise && nhlIntl) {
    const f = franchise, season = f.structure.season, notes: string[] = []
    for (const slot of ['pre', 'mid'] as const) {
      const o = slotOptions(season, slot), y = slot === 'pre' ? startYearOf(season) : startYearOf(season) + 1
      const sel = $<HTMLSelectElement>(`ls-intl-${slot}`), set = f.intlEvent(slot)
      sel.innerHTML = o.choices.map((c) => `<option value="${c}">${esc(choiceLabel(c, o, slot, y))}</option>`).join('')
      sel.value = f.intlChoice(slot)
      sel.disabled = o.choices.length < 2 || !f.intlChoiceOpen(slot)
      if (set) notes.push(`${set.name}: ${set.status === 'skipped' ? 'skipped' : set.status === 'done' ? 'played' : 'under way'}.`)
      else { const e = plannedEvent(season, slot, f.intlChoice(slot)); if (e) notes.push(`${e.name}: set up on ${dateLong(intlSetupDay(e))}${e.slot === 'mid' ? `; the NHL stops from ${dateLong(e.breakFrom)}` : ''}.`) }
    }
    $('ls-intl-note').textContent = `${notes.join(' ')} Real tournaments happen by themselves in the years they were held; in a historic season you can add an Olympics with NHL players (in a winter Olympic year) or an NHL tournament in September (in other years). From 2027-28, the NHL's plan: a World Cup of Hockey every four years from 2028 and the Olympics from 2030. An added or future tournament's countries and format are picked when it's set up.`
  }
  $<HTMLInputElement>('ls-wjc').checked = !!franchise?.save.worldJuniors
  $<HTMLInputElement>('ls-wjc').disabled = !!franchise?.save.wjc
  $<HTMLInputElement>('ls-prime-end').value = String(settings.primeEnd ?? prime.primeEnd)
}
// League › Tied games: the season's (set while it's set up, fixed once it begins).
function showTiedGames() {
  const t = franchise?.tiedGames ?? MODERN_NHL_TIES, open = !!franchise?.settingUp
  $<HTMLSelectElement>('ls-tie-style').value = t.style
  $<HTMLSelectElement>('ls-ot-skaters').value = String(otSkaters(t))
  $<HTMLInputElement>('ls-loser-point').checked = t.loserPoint
  $<HTMLSelectElement>('ls-tie-style').disabled = !open
  $<HTMLSelectElement>('ls-ot-skaters').disabled = !open || t.style === 'shootoutOnly' || t.style === 'noOT'
  $<HTMLInputElement>('ls-loser-point').disabled = !open
  const ot = `${romGame?.platform === 'snes' ? '5:00' : '10:00'}${otSkaters(t) < 5 ? ` ${otSkaters(t)}-on-${otSkaters(t)}` : ''}`
  const what = {
    tie: `A regular-season game tied after regulation plays one ${ot} overtime, sudden death, and stays a tie if nobody scores.`,
    untilGoal: `A regular-season game tied after regulation plays ${ot} overtimes until somebody scores: no ties.`,
    shootout: `A regular-season game tied after regulation plays one ${ot} overtime, sudden death, then a shootout: five shooters a side, then one each until a team is ahead. The winner gets a goal more on the scoreboard (a 2-2 game won in the shootout ends 3-2).`,
    shootoutOnly: 'A regular-season game tied after regulation goes straight to a shootout. The winner gets a goal more on the scoreboard.',
    noOT: 'A regular-season game tied after regulation ends a tie: no overtime.',
  }[t.style]
  const pts = `A win is 2 points${t.style === 'tie' || t.style === 'noOT' ? ', a tie 1' : ''}${t.loserPoint ? ', a loss in overtime or a shootout 1 (shown as OTL)' : ''}.`
  const shoot = (t.style === 'shootout' || t.style === 'shootoutOnly') && romGame?.platform === 'snes' ? ' In games you play or watch, the shootout is the game\'s own: you shoot and keep goal for your team.' : ''
  $('ls-tied-note').textContent = `${what} ${pts}${shoot} Playoff games play overtime until somebody scores.${open ? '' : ' Set when the season began.'}`
}
function readTiedGames() {
  if (!franchise?.settingUp) return
  const style = $<HTMLSelectElement>('ls-tie-style').value as TiedGames['style']
  franchise.save.tiedGames = withOtSkaters({ style, threeOnThree: false, loserPoint: $<HTMLInputElement>('ls-loser-point').checked }, Number($<HTMLSelectElement>('ls-ot-skaters').value))
  void franchise.persist(); showTiedGames()
}
for (const id of ['ls-tie-style', 'ls-ot-skaters', 'ls-loser-point']) $(id).addEventListener('change', readTiedGames)

const num = (id: string, fallback: number, lo: number, hi: number) => {
  const v = Number($<HTMLInputElement>(id).value)
  return Number.isFinite(v) && v > 0 ? Math.min(hi, Math.max(lo, v)) : fallback
}
function readSettings(e?: Event) {
  // Ticking McIntyre sets 8 teams (each league, conference or division); any other number, or another
  // format, unticks it. Its extra round is added to or taken from the rounds' settings.
  const was = !!settings.mcintyre && mcintyreFits(settings.playoffFormat, settings.playoffTeams)
  if ((e?.target as HTMLElement | null)?.id === 'ls-mcintyre' && $<HTMLInputElement>('ls-mcintyre').checked) $<HTMLInputElement>('ls-playoff-teams').value = String(MCINTYRE_TEAMS)
  settings = {
    periodLength: Number($<HTMLSelectElement>('ls-period').value) as LeagueSettings['periodLength'],
    lineChanges: Number($<HTMLSelectElement>('ls-lines').value) as LeagueSettings['lineChanges'],
    goalies: Number($<HTMLSelectElement>('ls-goalies').value) as LeagueSettings['goalies'],
    penalties: $<HTMLInputElement>('ls-penalties').checked,
    offsides: $<HTMLInputElement>('ls-offsides').checked,
    fighting: $<HTMLSelectElement>('ls-fighting').value as LeagueSettings['fighting'],
    ...(() => {
      const d = primeDefaults(!!hub?.f?.isCollege), start = Math.round(num('ls-prime-start', settings.primeStart ?? d.primeStart, 16, 40))
      return { primeStart: start, primeEnd: Math.max(start, Math.round(num('ls-prime-end', settings.primeEnd ?? d.primeEnd, 16, 45))) }
    })(),
    cpuLevel: $<HTMLSelectElement>('ls-cpu-level').value as LeagueSettings['cpuLevel'],
    difficulty: $<HTMLSelectElement>('ls-difficulty').value as LeagueSettings['difficulty'],
    playoffFormat: $<HTMLSelectElement>('ls-playoffs').value as LeagueSettings['playoffFormat'],
    // A new format starts at its own number of teams.
    playoffTeams: $<HTMLSelectElement>('ls-playoffs').value !== playoffKind(settings.playoffFormat).format
      ? DEFAULT_TEAMS[$<HTMLSelectElement>('ls-playoffs').value as LeagueSettings['playoffFormat']]
      : Math.max(2, Math.min(64, Math.round(Number($<HTMLInputElement>('ls-playoff-teams').value) || DEFAULT_TEAMS[settings.playoffFormat]))),
    // (Both boxes show unticked while McIntyre is on: their own settings are kept.)
    reseed: $<HTMLInputElement>('ls-reseed').disabled ? settings.reseed : $<HTMLInputElement>('ls-reseed').checked,
    mcintyre: $<HTMLInputElement>('ls-mcintyre').checked,
    clarkson: $<HTMLInputElement>('ls-clarkson').disabled ? settings.clarkson : $<HTMLInputElement>('ls-clarkson').checked,
    roundFormats: settings.roundFormats,
    playoffSites: settings.playoffSites,
    era: {
      goals: num('ls-era-goals', settings.era.goals, 0.5, 9),
      shots: num('ls-era-shots', settings.era.shots, 10, 60),
      savePct: num('ls-era-sv', settings.era.savePct, 0.8, 0.97),
    },
  }
  settings.mcintyre = !!settings.mcintyre && mcintyreFits(settings.playoffFormat, settings.playoffTeams)
  if (settings.mcintyre !== was) {
    settings.roundFormats = mcintyreRounds(settings.roundFormats, settings.mcintyre)
    settings.playoffSites = mcintyreRounds(settings.playoffSites ?? [], settings.mcintyre)
  }
  setSettings(settings); showSettings()
}
for (const slot of ['pre', 'mid'] as Slot[]) $(`ls-intl-${slot}`).addEventListener('change', () => {
  if (!franchise?.intlChoiceOpen(slot)) return
  franchise.setIntlChoice(slot, $<HTMLSelectElement>(`ls-intl-${slot}`).value as Choice)
  void franchise.persist(); showSettings(); hub?.show()
})
$('ls-wjc').addEventListener('change', () => { if (franchise && !franchise.save.wjc) { franchise.save.worldJuniors = $<HTMLInputElement>('ls-wjc').checked; void franchise.persist(); hub?.show() } })
for (const id of ['ls-period', 'ls-lines', 'ls-goalies', 'ls-cpu-level', 'ls-difficulty', 'ls-playoffs', 'ls-playoff-teams', 'ls-reseed', 'ls-mcintyre', 'ls-clarkson', 'ls-era-goals', 'ls-era-shots', 'ls-era-sv', 'ls-penalties', 'ls-offsides', 'ls-fighting', 'ls-prime-start', 'ls-prime-end']) $(id).addEventListener('change', readSettings)
// Reset: the game options and simmed scoring to the defaults; the season's playoffs stay.
$('ls-reset').addEventListener('click', () => {
  const { playoffFormat, playoffTeams, reseed, mcintyre, clarkson, roundFormats, playoffSites } = settings
  // Simmed scoring back to the season's scoring factors (else NHL 94's 1993-94).
  const f = hub?.f, era = f ? scoringFor(f.structure.season, f.isCollege ? 'NCAA' : 'NHL') : undefined
  setSettings({ ...DEFAULT_LEAGUE, playoffFormat, playoffTeams, reseed, mcintyre, clarkson, roundFormats, playoffSites, ...(era ? { era } : {}) }); showSettings()
})
showSettings()
mountControls($('controls'))

const periodSeconds = () => [300, 600, 1200][settings.periodLength]
const simSettings = (): SimSettings => ({ wideRatings: !!league?.hacks?.wideRatings, periodSeconds: periodSeconds(), penalties: settings.penalties, era: settings.era,
  overtimeSeconds: romGame?.platform === 'snes' ? 300 : undefined })   // the SNES's regular-season overtime: 5 minutes

// ---------------------------------------------------------------- screens
const SCREENS = ['start', 'hub', 'game', 'final', 'looks']
function screen(which: 'start' | 'hub' | 'game' | 'final') {
  if (which !== 'game' && document.fullscreenElement) void document.exitFullscreen()
  for (const id of SCREENS) $(id).hidden = id !== which
  showControlsIn($('controls'))   // back from the start page's Settings, if it had them
  if (which === 'hub' || which === 'start') playNow = false
  window.scrollTo(0, 0)
  if (which === 'game') requestAnimationFrame(fitScreen)
}

function openHub(f: Franchise) {
  void renderSaves()
  franchise = f
  // The season's own League Settings (a season saved before they were kept with it takes the
  // browser's).
  settings = f.save.leagueSettings ??= { ...settings }
  showSettings()
  f.updatePlayoffs()
  // The World Juniors: on by default for a season with a pool (a season saved before it existed too).
  if (!f.settingUp) f.save.worldJuniors ??= WJC_SEASONS.includes(f.structure.season)
  // A save that rolled over before World Juniors pools were carried on: this season's, made now.
  void repairWjcPool(f, romGame!).then((ok) => { if (ok && franchise === f) { void f.persist(); showSettings(); hub?.show() } })
  f.layWjcTeams(romGame!)
  // The NHL's international tournaments: the season ready for those planned, their countries as teams.
  if (f.prepareIntl()) void f.persist()
  f.layIntlTeams(romGame!)
  if (!hub) {
    hub = new Hub(f, romGame!, {
      play: (g) => void runGame(g, 'played'),
      watch: (g) => void runGame(g, 'watched'),
      playWjc: (g) => void runWjcGame(g, 'played'),
      watchWjc: (g) => void runWjcGame(g, 'watched'),
      playIntl: (t, g) => void runIntlGame(t, g, 'played'),
      watchIntl: (t, g) => void runIntlGame(t, g, 'watched'),
      simSettings,
      regulationSeconds: () => 3 * periodSeconds(),
      romBytes: () => romFile?.bytes ?? null,
      scheduleChoice: () => ({ file: franchise?.save.nextSeason ? null : schedule, useFile: !franchise?.save.nextSeason && !!franchise?.save.useScheduleFile }),
      setScheduleChoice: (useFile) => { if (franchise) franchise.save.useScheduleFile = useFile },
      begin: (team) => void beginSeason(team),
      backToSetup: () => void backToSetup(),
      settingsChanged: () => showSettings(),
      followRealLeague: (on) => followRealLeague(on),
      realLeague: () => (franchise ? realLeagueChanges(franchise) : Promise.resolve()),
    })
  } else hub.f = f
  screen('hub')
  hub.show(f.settingUp ? 'settings' : 'today')
  if (f.save.nextSeason) void realLeagueChanges(f)
}

// ---- The real league between seasons (Sean 2026-12-15, real-league.ts): next season's prepared files
// laid over the set-up after the off-season, once a season. A save from before it began takes the
// prepared season in use, if it's this save's league.
function realOf(f: Franchise) {
  if (f.isCollege || f.fileLeague.extra?.league !== 'NHL') return null
  if (!f.save.real) { const p = presetInUse(); if (isRealPreset(p) && league?.name === f.save.leagueName) f.save.real = { preset: p!, follow: true } }
  return f.save.real ?? null
}
let realBusy = false
async function realLeagueChanges(f: Franchise, again = false) {
  const real = realOf(f)
  if (!real || !f.save.nextSeason || realBusy) return
  const season = f.structure.season
  if (!again && (real.season === season || !real.follow)) return
  const id = realSeasonId(season)
  if (!id) { real.season = season; real.changes = []; await f.persist(); return }
  if (f.draft?.started) return
  realBusy = true
  try {
    const p = PRESETS.find((x) => x.id === id)!, files = await fetchPreset(p)
    const next = { id, league: readLeagueFile(files.league), structure: json(files.structure) as LeagueStructure }
    const looks = await fetchPresetLooks(id), year = Number(season.slice(0, 4))
    const rom = romGame?.platform === 'snes' ? romFile?.bytes ?? null : null, project = rom ? openRom(rom) : null
    // The season's default look for the team, else one from its colours and logo; its names come after.
    const LOOK_PARTS = ['palette', 'bannerText', 'bannerColours', 'songs', 'crest', 'snesLogo', 'snesCentreIce', 'snesCentreIceColours', 'snesCentreIceJersey', 'snesScoreLogo', 'pictures', 'alternates', 'homeHalf'] as const
    const lookOf = async (t: RealTeam, slot: number, edit: TeamEdit): Promise<TeamEdit> => {
      if (!rom || !project) return { ...edit }
      try {
        const look = looks ? lookFor(looks.looks, t as never, year) : undefined
        if (look) return withLook(rom, project, slot, edit, look, true, t.palette).edit
        const plain: TeamEdit = { ...edit }
        for (const k of LOOK_PARTS) delete plain[k]
        return { ...plain, palette: t.palette.slice(), ...await pnDefaultEdit(rom, project, { ...t, league: { ...t.league!, look: slot, borrowed: true } } as LeagueTeam) }
      } catch (e) { console.warn('real league look', e); return { ...edit } }
    }
    f.save.real!.follow = true
    await applyRealLeague(f, next, lookOf)
    if (f.save.leagueSettings) setSettings(f.save.leagueSettings)
    await f.persist()
  } catch (e) { console.warn('real league', e); await tell(`The real league's changes for ${season} couldn't be made: ${(e as Error).message}`) }
  finally { realBusy = false }
  if (franchise === f) { showSettings(); hub?.show() }
}
async function followRealLeague(on: boolean) {
  const f = franchise
  if (!f?.save.real) return
  if (on) { await realLeagueChanges(f, true); return }
  try { undoRealLeague(f) } catch (e) { await tell((e as Error).message); hub?.show(); return }
  if (f.save.leagueSettings) setSettings(f.save.leagueSettings)
  await f.persist()
  showSettings(); hub?.show()
}

$('continue').addEventListener('click', () => {
  try { openHub(new Franchise(league!, structure!, saved!)) } catch (e) { $('start-status').textContent = (e as Error).message }
})
$('new-season').addEventListener('click', () => void openSetup())
// Create new: the stored set-up discarded, and a fresh one (Sean 2026-12-10).
$('new-setup').addEventListener('click', async () => {
  if (!await ask('Start a new set-up? The set-up that is waiting (its teams, rules, schedule and alignment) is discarded.', 'Create new')) return
  await deleteSetup(); draft = undefined
  await openSetup()
})

// Begin season: checks the set-up, makes the schedule and starts the season.
async function beginSeason(userTeam: string) {
  const f = franchise
  if (!f?.settingUp) return
  const problems = [...alignmentProblems(f)]
  const useFile = !!(f.save.useScheduleFile && schedule)
  if (!useFile && f.collegeRules) problems.push(...collegeProblems(f.collegeRules, f.refs, f.structure.schedule))
  else if (!useFile) problems.push(...rangeProblems(f.refs, { ...f.structure.schedule, range: f.structure.schedule.range ?? scheduleRange(f.structure.schedule, f.refs) }))
  try {
    const po = startPlayoffs(f.standings(), f.structure, f.playoffRules.format, false, [], f.playoffRules.teams)
    if (po.error) problems.push(`Playoffs: ${po.error}`)
  } catch (e) { problems.push(`Playoffs (${playoffLabel(settings.playoffFormat, settings.playoffTeams)}): ${(e as Error).message} Change the alignment, or the playoffs under League.`) }
  // Every team with a roster the game can play (the expansion draft's teams once it's done).
  const drafting = !!f.draft && !f.draft.started
  for (const r of f.refs) {
    if (drafting && f.draft!.order.includes(r.key)) continue
    const t = f.team(r.key), g = t.goalieNibbles.filter(Boolean).length
    const sk = t.players.length - g
    if (g < 2 || t.forwards < 9 || t.defense < 6 || sk < 15) problems.push(`${r.name} has ${t.forwards} forwards, ${t.defense} defencemen and ${g} goalies; a team needs at least 9, 6 and 2.`)
  }
  if (problems.length) { await tell(`${drafting ? `The ${f.isCollege ? 'portal' : 'expansion'} draft can't start yet.` : "The season can't begin yet."} ${problems.join(' ')}`); return }
  // Set-up done, with an expansion draft to hold: the draft first, then Begin season.
  if (drafting) {
    const supply = f.draftSupply()
    if (supply.short.length) { await tell(`The ${f.isCollege ? 'portal' : 'expansion'} draft can't start: ${supply.short.join('; ')}. Change the draft's rules (Settings > ${f.isCollege ? 'Create-A-School' : 'Expansion'}).`); return }
    f.save.userTeam = userTeam
    startExpansionDraft(f, romGame!, (k) => k)
    await f.persist()
    hub?.show('settings'); window.scrollTo(0, 0)
    return
  }
  if (f.draft && !f.draftDone) { await tell(`Finish the ${f.isCollege ? 'portal' : 'expansion'} draft first.`); return }
  const between = !!f.save.nextSeason
  if (saved && !between && !await ask('Begin this season? The season in progress will be replaced.', 'Begin the new season')) return
  $('begin-season').textContent = 'Making the schedule...'
  await new Promise((r) => setTimeout(r, 30))
  try {
    f.begin(userTeam, useFile ? schedule! : undefined)
    await f.persist()
    if (!between) { await deleteSetup(); draft = undefined }
    saved = f.save
    openHub(f)
  } catch (e) { await tell((e as Error).message) } finally { $('begin-season').textContent = 'Begin season' }
}
// The expansion draft: back to set-up, every pick undone.
async function backToSetup() {
  const f = franchise
  if (!f?.draft?.started) return
  if (f.draft.picks.length && !await ask('Go back to set-up? The draft so far is undone: every player goes back to his team.', 'Back to set-up')) return
  f.resetDraft()
  await f.persist()
  hub?.show('settings'); window.scrollTo(0, 0)
}
$('discard-setup').addEventListener('click', async () => {
  if (!await ask('Discard this set-up? Its rules stay; its team, schedule and alignment changes go.', 'Discard it')) return
  await deleteSetup(); draft = undefined; franchise = null
  screen('start'); await showBegin(true)
})

// ---------------------------------------------------------------- saved games
// Copies of the season (or the set-up) kept in this browser under a name, and save files.
function metaFor(f: Franchise, name: string): Omit<SaveMeta, 'id' | 'savedAt'> {
  const me = f.user
  let record = ''
  if (!f.settingUp) { const row = f.standings().find((r) => r.key === me.key); if (row) record = `${f.recordText(row)}, ${row.pts} pts` }
  return { name, leagueName: f.save.leagueName, team: me.key, teamName: f.name(me.key), date: f.settingUp ? '' : f.today, season: f.structure.season, record, setup: f.settingUp }
}
const defaultSaveName = (f: Franchise) => f.settingUp ? `${f.name(f.user.key)}, ${f.structure.season} set-up` : `${f.name(f.user.key)}, ${dateLong(f.today)}`
const savedWhen = (iso: string) => { const d = new Date(iso); return isNaN(+d) ? '' : `${d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}, ${d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}` }

async function saveGame() {
  const f = franchise
  if (!f) return
  const name = await askText('Save a copy of this season as:', defaultSaveName(f), 'Save')
  if (!name) return
  if ((await listSaves()).some((m) => m.name === name && m.leagueName === f.save.leagueName) && !await ask(`There's a saved game called "${name}". Replace it?`, 'Replace it')) return
  await f.persist()
  await writeSave(metaFor(f, name), f.save)
  await renderSaves()
  await tell(`Saved as "${name}". Load it again from the start page or Settings > Season.`)
}

// A saved game loaded: it becomes the season in progress (or the set-up).
async function loadSaved(save: FranchiseSave, label: string) {
  if (!league || !structure) { await tell('Load the league files first (Your files).'); return }
  if (save.leagueName !== league.name) { await tell(`"${label}" is a season of the league "${save.leagueName}", and the league file loaded is "${league.name}". Load that league's files first.`); return }
  const newSetup = !!save.setup && !save.nextSeason, inProgress = newSetup ? draft : saved
  if (inProgress && !await ask(`Load "${label}"? It takes the place of the ${newSetup ? 'set-up' : 'season'} in progress; save that first if you want to keep it.`, 'Load it')) return
  try {
    const f = new Franchise(league, structure, structuredClone(save))
    await f.persist()
    if (f.newSaveSetup) draft = f.save; else saved = f.save
    openHub(f)
    if (f.settingUp) { hub!.settingsPage = 'league'; hub!.show('settings') }
  } catch (e) { await tell(`That saved game can't be loaded: ${(e as Error).message}`) }
}

// The saved games, on the start page and in Settings › Season.
async function renderSaves() {
  const all = await listSaves()
  const name = league?.name
  const row = (m: SaveMeta) => {
    const other = !!name && m.leagueName !== name
    return `<div class="save-row${other ? ' other' : ''}">
      <div class="save-info"><b>${esc(m.name)}</b>
        <span class="note">${esc(m.teamName)} - ${m.setup ? `setting up ${esc(m.season)}` : `${esc(m.season)} - ${dateLong(m.date)}`}${m.record ? ` - ${esc(m.record)}` : ''}</span>
        <span class="note">Saved ${savedWhen(m.savedAt)}${other ? ` - a season of "${esc(m.leagueName)}"` : ''}</span></div>
      <div class="save-buttons"><button class="small primary" data-load="${m.id}"${other ? ' disabled' : ''}>Load</button><button class="small" data-download="${m.id}">Download</button><button class="small" data-delete="${m.id}">Delete</button></div></div>`
  }
  const html = all.length ? all.map(row).join('') : '<p class="note">No saved games yet. <b>Save game</b> (beside Settings) keeps a copy of the season to come back to.</p>'
  for (const el of [$('saves-list'), $('hub-saves')]) {
    el.innerHTML = html
    el.querySelectorAll<HTMLButtonElement>('[data-load]').forEach((b) => b.addEventListener('click', async () => {
      const m = all.find((x) => x.id === b.dataset.load)!, save = await readSave(m.id)
      if (save) await loadSaved(save, m.name); else await tell('That saved game is missing.')
    }))
    el.querySelectorAll<HTMLButtonElement>('[data-download]').forEach((b) => b.addEventListener('click', async () => {
      const m = all.find((x) => x.id === b.dataset.download)!, save = await readSave(m.id)
      if (save) download(fileName(m), saveFileText(m, save))
    }))
    el.querySelectorAll<HTMLButtonElement>('[data-delete]').forEach((b) => b.addEventListener('click', async () => {
      const m = all.find((x) => x.id === b.dataset.delete)!
      if (!await ask(`Delete the saved game "${m.name}"?`, 'Delete it')) return
      await deleteSaved(m.id); await renderSaves()
    }))
  }
}
$('save-game').addEventListener('click', () => void saveGame())
$('save-game-2').addEventListener('click', () => void saveGame())
$('save-file').addEventListener('change', async (e) => {
  const input = e.target as HTMLInputElement, file = input.files?.[0]
  input.value = ''
  if (!file) return
  try {
    const { meta, save } = readSaveFile(await file.text())
    // Kept among the saved games too, then loaded.
    const names = new Set((await listSaves()).map((m) => m.name))
    let name = meta.name || file.name.replace(/\.nhl94save\.json$|\.json$/, '')
    if (names.has(name)) { let n = 2; while (names.has(`${name} (${n})`)) n++; name = `${name} (${n})` }
    const kept = await writeSave({ ...meta, name, id: undefined }, save)
    await renderSaves()
    await loadSaved(save, kept.name)
  } catch (err) { await tell((err as Error).message) }
})

// Settings › Season
// Export league set-up: the league as set up, with its league files (never the ROM).
$('export-setup').addEventListener('click', async () => {
  const f = franchise
  if (!f || !league || !structure || !leagueJson || !structureFile) return
  const name = await askText('Name this league set-up (someone importing it sees this name):', f.save.leagueSettings && f.structure.name ? `${f.structure.name} ${f.structure.season ?? ''}`.trim() : league.name, 'Export it')
  if (!name) return
  await f.persist()
  const bytes = await setupFileBytes({
    name, platform: league.platform, leagueName: league.name,
    files: { league: leagueJson, structure: structureFile, ...(scheduleFile ? { schedule: scheduleFile } : {}), ...(pictureFiles.length ? { pictures: pictureFiles } : {}) },
    setup: setupOf(f, league, structure),
  })
  downloadBytes(setupFileName(name), bytes)
})

// Import a league set-up (start page): its league files become Your files, and its set-up opens.
$('import-setup').addEventListener('click', () => $<HTMLInputElement>('import-setup-file').click())
$('import-setup-file').addEventListener('change', async (ev) => {
  const input = ev.target as HTMLInputElement, file = input.files?.[0]
  input.value = ''
  if (!file) return
  if (!romFile || !romGame) { await tell('Choose your NHL 94 ROM under Your ROM first: a league set-up never includes the ROM.'); return }
  let s
  try { s = await readSetupFile(new Uint8Array(await file.arrayBuffer())) } catch (e) { await tell(`${file.name}: ${(e as Error).message}`); return }
  if (s.platform !== romGame.platform) { await tell(`"${s.name}" is not a league for the SNES game.`); return }
  const existing = await loadSetup()
  if (existing && !await ask(`Import "${s.name}"? It takes the place of the set-up in progress${existing.leagueName !== s.leagueName ? ` (of ${existing.leagueName})` : ''}, and its league files become Your files. A season in progress is kept.`, 'Import it')) return
  leagueJson = s.files.league; structureFile = s.files.structure; scheduleFile = s.files.schedule ?? null; pictureFiles = s.files.pictures ?? []
  if (!useLeagueFiles()) { await tell(`"${s.name}": its league files didn't load. ${$('league-status').textContent}`); return }
  setPresetInUse(null); presetKind = 'files'
  await remember('league', s.files.league); await remember('structure', s.files.structure)
  await remember('schedule', s.files.schedule as LeagueFile); await remember('pictures', pictureFiles)
  // The set-up, as this league's: your team stays the exporter's until you pick yours.
  const refs = refsOf(league!, structure!)
  const setup = { ...s.setup, setup: true, leagueName: league!.name }
  if (!refs.some((r) => r.key === setup.userTeam)) setup.userTeam = refs[0].key
  await new Franchise(league!, setup.structure ?? structure!, setup).persist()
  draft = setup
  await showBegin(true)
  await openSetup()
  await tell(`Imported "${s.name}". Pick your team at the bottom, look over the settings, then Begin season.`)
})

$('export-season').addEventListener('click', async () => {
  if (!franchise) return
  await franchise.persist()
  const meta: SaveMeta = { ...metaFor(franchise, defaultSaveName(franchise)), id: 'current', savedAt: new Date().toISOString() }
  download(fileName(meta), saveFileText(meta, franchise.save))
})
$('change-files').addEventListener('click', async () => { screen('start'); await showBegin(true) })
// Back to the start menu from a season (or a set-up): it's kept as it is, to continue later.
$('to-start').addEventListener('click', async () => {
  if (franchise?.tournament) { await franchise.persist(); tourSaved = franchise.save }
  else if (franchise) { await franchise.persist(); if (franchise.newSaveSetup) draft = franchise.save; else saved = franchise.save }
  screen('start'); await showBegin(true)
})
$('end-season').addEventListener('click', async () => {
  if (!await ask('Delete this season for good and start over?', 'Delete it')) return
  await deleteSave(); saved = undefined; franchise = null
  await showBegin(); screen('start')
})

// ---------------------------------------------------------------- playing and watching
let currentGame: { game: ScheduledGame; source: 'played' | 'watched' } | null = null

// The game page's header: the visitors' banner at the home team's.
const matchupHtml = (g: ScheduledGame) => `${hub!.teamTag(g.away)}<span class="at">at</span>${hub!.teamTag(g.home)}`

// ---- Play Now (Sean 2026-11-27): a one-off game between any two teams of one league, each from any
// of its prepared seasons. The teams get their season's default looks (as a new season gives them);
// nothing is saved.
let playNow = false
const pnLeagues = (): Record<string, typeof PRESETS> => ({
  NHL: PRESETS.filter((p) => p.id.startsWith('nhl-')).sort((a, b) => b.id.localeCompare(a.id)),
  NCAA: PRESETS.filter((p) => p.id.startsWith('ncaa-')).sort((a, b) => b.id.localeCompare(a.id)),
})
const pnCache = new Map<string, Promise<League>>()
const pnLeague = (id: string) => {
  let got = pnCache.get(id)
  if (!got) { got = (async () => { const p = PRESETS.find((x) => x.id === id)!; const files = await fetchPreset(p); return readLeagueFile(files.league) })(); pnCache.set(id, got) }
  return got
}
const seasonOf = (id: string) => id.replace(/^[a-z]+-/, '').replace(/-live$/, '')
// How a side's season reads in titles: 1987-88, or a tournament's year (International).
const pnSeasonLabel = (id: string) => (isIntlId(id) ? pnIntlShort(id) : seasonOf(id))
async function pnDefaultEdit(rom: Uint8Array, project: ReturnType<typeof openRom>, t: LeagueTeam) {
  const tf = t as LeagueTeam & { league?: TeamLeagueEntry & { logo?: string }; eraColours?: boolean; fhm?: { colours?: string[] } }, e = tf.league
  let edit: TeamEdit = {}
  if (e?.borrowed) edit = defaultSnesLook(rom, project, e.look ?? 0, t.palette, t.names[0])
  if (e && (e.borrowed || tf.eraColours) && tf.fhm?.colours) { const banner = fhmBanner(project, e.look ?? 0, tf.fhm.colours); if (banner) edit = { ...edit, bannerColours: banner } }
  if (e?.logo) { try { edit = { ...edit, ...await logosFromPng(rom, project, e.look ?? 0, e.logo, t.palette.slice(0, 16)) } } catch (err) { console.warn('logo', err) } }
  return edit
}
// Men's Int'l's "seasons" are tournaments, World Juniors' 2026-27 (Sean 2026-12-21; play-now-featured.ts).
function pnFillSeasons(fill = true) {
  const lg = $<HTMLSelectElement>('pn-league').value
  const seasons = lg === PN_MENS || lg === PN_JUNIORS ? (lg === PN_MENS ? PN_INTL : PN_WJC).map((x) => ({ id: x.id, label: x.label })) : (pnLeagues()[lg] ?? []).map((p) => ({ id: p.id, label: presetSeasonLabel(p.id) }))
  document.querySelectorAll<HTMLElement>('[data-pn]').forEach((side) => {
    const sel = side.querySelector<HTMLSelectElement>('[data-pn-season]')!
    sel.innerHTML = seasons.map((p) => `<option value="${p.id}">${esc(p.label)}</option>`).join('')
    if (fill) void pnFillTeams(side)
  })
}
async function pnFillTeams(side: HTMLElement) {
  const id = side.querySelector<HTMLSelectElement>('[data-pn-season]')!.value, sel = side.querySelector<HTMLSelectElement>('[data-pn-team]')!
  sel.innerHTML = '<option>Loading...</option>'
  try {
    const x = isIntlId(id) ? pnIntlOf(id)! : null
    const opts = (x ? x.countries.map((c, i) => ({ i, name: nationName(c, x.year) })) : (await pnLeague(id)).teams.map((t, i) => ({ i, name: `${t.names[0]} ${t.names[2]}`.trim() }))).sort((a, b) => a.name.localeCompare(b.name))
    const keep = sel.dataset.want
    sel.innerHTML = opts.map((o) => `<option value="${o.i}"${o.name === keep ? ' selected' : ''}>${esc(o.name)}</option>`).join('')
    if (!opts.some((o) => o.name === keep) && side.dataset.pn === 'home' && opts.length > 1) sel.selectedIndex = 1
    void pnPanels()
  } catch (e) { sel.innerHTML = ''; $('pn-status').textContent = (e as Error).message }
}
// The two picked teams as a league of their own (away 0, home 1), each with its season's default look.
const pnEdits = new Map<string, Promise<TeamEdit>>()
const pnLookFiles = new Map<string, ReturnType<typeof fetchPresetLooks>>()
const pnLooks = (id: string) => { let g = pnLookFiles.get(id); if (!g) { g = fetchPresetLooks(id); pnLookFiles.set(id, g) } return g }
const pnSetups = new Map<string, ReturnType<typeof fetchPresetSetup>>()
const pnSetup = (p: (typeof PRESETS)[number]) => { let g = pnSetups.get(p.id); if (!g) { g = fetchPresetSetup(p).catch(() => null); pnSetups.set(p.id, g) } return g }
function pnPick(k: 'away' | 'home') { const side = document.querySelector<HTMLElement>(`[data-pn="${k}"]`)!; return { id: side.querySelector<HTMLSelectElement>('[data-pn-season]')!.value, i: Number(side.querySelector<HTMLSelectElement>('[data-pn-team]')!.value) } }
async function pnMatchup() {
  const rom = romFile!.bytes, project = openRom(rom)
  const a = pnPick('away'), h = pnPick('home')
  // A season with a default set-up (NCAA 2026-27: Sean's) uses its looks, as a new season does.
  const edit = (id: string, i: number, t: LeagueTeam) => {
    const k = `${id}:${i}`; let e = pnEdits.get(k)
    if (!e) {
      e = (async () => {
        const key = (t as { league?: TeamLeagueEntry }).league?.key, p = PRESETS.find((x) => x.id === id)
        const given = key && p?.setup ? await pnSetup(p) : null
        const made = given?.teamEdits?.[key!] ?? await pnDefaultEdit(rom, project, t)
        // The season's default look (Sean's Team Looks), where it has one for the team.
        const look = lookFor((await pnLooks(id))?.looks ?? [], t as never, Number(seasonOf(id).slice(0, 4)))
        return look ? withLook(rom, project, (t as { league?: TeamLeagueEntry }).league?.look ?? 0, made, look, true, t.palette).edit : made
      })()
      pnEdits.set(k, e)
    }
    return e
  }
  // A country (International) gets its look in its own ROM slot, as tournaments place them.
  const n = project.teams.length, slots = [a, h].map((p) => (isIntlId(p.id) ? countrySlot(pnIntlOf(p.id)!.countries[p.i], n) : -1))
  if (slots[0] >= 0 && slots[0] === slots[1]) slots[1] = (slots[1] + 1) % n
  const side = async (p: { id: string; i: number }, slot: number) => {
    if (isIntlId(p.id)) { const c = await pnIntlTeam(p.id, p.i, slot, { load: pnLeague, rom, project, game: romGame! }); return { t: c.team, edit: c.edit, base: c.base, menu: undefined as number[] | undefined } }
    const lg = await pnLeague(p.id), t = lg.teams[p.i]
    return { t, edit: await edit(p.id, p.i, t), base: lg, menu: lg.menuPalettes[p.i] }
  }
  const [A, H] = await Promise.all([side(a, slots[0]), side(h, slots[1])])
  const ta = A.t, th = H.t
  const two: League = { ...H.base, name: 'Play Now', teams: [ta, th], pictures: new Map(), photos: new Map(),
    menuPalettes: Object.fromEntries([[0, A.menu], [1, H.menu]].filter(([, v]) => v)) as Record<number, number[]> }
  const edits = new Map([[0, A.edit], [1, H.edit]])
  // Score box logos are off (Sean 2026-11-27): letters, unless a team's look has its logo turned on.
  // Play Now's hacks: the start page's Settings › Play Now hacks (the recommended ones until changed).
  const league = { ...withTeamEdits(two, edits, false), snesHacks: playNowHacks(rom) }
  const maker = new SnesBannerMaker(rom, league)
  const tag = (i: number) => { const u = maker.url(i); return u ? `<img class="banner" src="${u}" alt="">` : esc(leagueTeamName(league.teams[i])) }
  return { a, h, ta, th, league, tag, light: isIntlId(h.id) ? true : lightAtHome(seasonOf(h.id), h.id.startsWith('ncaa-')) }
}
// Each side's banner, jersey (with < and >) and spider, as the pre-game picker shows them.
let pnJersey: { away: () => number; home: () => number } | null = null
let pnDrawn = 0
async function pnPanels() {
  if (!romFile || romGame?.platform !== 'snes') return
  const n = ++pnDrawn
  try {
    const m = await pnMatchup()
    if (n !== pnDrawn) return
    const panel = (k: 'away' | 'home', i: number, start: number) => jerseyPanel(romFile!.bytes, document.querySelector<HTMLElement>(`[data-pn="${k}"] [data-pn-banner]`)!,
      { tag: m.tag(i), palette: m.league.teams[i].palette, alternates: m.league.snesAlternates?.[i], homeHalf: m.league.snesHomeHalf?.[i], top: topPlayersHtml(m.league.teams[i] as never, romGame!) }, m.light, start, k === 'home')
    pnJersey = { away: panel('away', 0, 1), home: panel('home', 1, 0) }
    $('pn-spider').innerHTML = matchupSpider(m.league.teams[0] as never, m.league.teams[1] as never, romGame!, leagueTeamName(m.ta), leagueTeamName(m.th))
  } catch { /* the team lists say what went wrong */ }
}
// Play Now's game options: as last remembered, else this browser's League Settings with today's
// NHL overtime.
const PN_OPTIONS = 'franchise-playnow-options'
const pnStartOptions = (): GameOptions => {
  try { const k = localStorage.getItem(PN_OPTIONS); if (k) return { ...optionsOf(settings, MODERN_NHL_TIES), ...JSON.parse(k) } } catch { /* none kept */ }
  return optionsOf(settings, MODERN_NHL_TIES)
}
function pnShowOptions() { $('pn-options').innerHTML = gameOptionsHtml(pnStartOptions(), null, true) }
// Play Now is the start page's Play Now tab (Sean 2026-12-21): it opens on a featured match-up, ready
// to go (play-now-featured.ts), which Another match-up replaces; any two teams can still be picked.
let pnFeatured = false
async function pnShowFeatured() {
  pnFeatured = true
  $('pn-featured').textContent = ''
  try {
    await presetsChecked
    const fe = await featuredMatchup(pnLeague, (id) => PRESETS.some((p) => p.id === id))
    $<HTMLSelectElement>('pn-league').value = fe.league
    pnFillSeasons(false)
    await Promise.all((['away', 'home'] as const).map((k) => {
      const side = document.querySelector<HTMLElement>(`[data-pn="${k}"]`)!
      side.querySelector<HTMLSelectElement>('[data-pn-season]')!.value = fe[k].id
      side.querySelector<HTMLSelectElement>('[data-pn-team]')!.dataset.want = fe[k].name
      return pnFillTeams(side)
    }))
    $('pn-featured').textContent = fe.label
    $('pn-featured').parentElement!.hidden = !fe.label
  } catch (e) { pnFeatured = false; $('pn-featured').textContent = ''; $('pn-status').textContent = (e as Error).message }
}
function pnReady() {
  const sel = $<HTMLSelectElement>('pn-league')
  if (!$('pn-options').innerHTML) pnShowOptions()
  if (!sel.options.length) sel.innerHTML = [...Object.entries(pnLeagues()).filter(([, v]) => v.length).map(([k]) => k), PN_MENS, PN_JUNIORS].map((k) => `<option value="${esc(k)}">${esc(k)}</option>`).join('')
  if (!romFile || romGame?.platform !== 'snes') { $('pn-status').textContent = 'Play Now needs the SNES NHL 94 ROM: choose it under Your ROM below.'; return false }
  if ($('pn-status').textContent?.startsWith('Play Now needs')) $('pn-status').textContent = ''
  if (!pnFeatured) void pnShowFeatured()
  return true
}
function openPlayNow() {
  screen('start')
  showStartTab('playnow')
  if (pnReady()) playNow = true
  window.scrollTo(0, 0)
}
document.addEventListener('start-tab', (ev) => { if ((ev as CustomEvent<string>).detail === 'playnow' && !$('begin').hidden) pnReady() })
$('pn-shuffle').addEventListener('click', () => { if (pnReady()) void pnShowFeatured() })
// The match-up line goes as soon as the user picks a league, season or team of their own (Sean 2026-12-21).
const pnClearFeatured = () => { $('pn-featured').textContent = ''; $('pn-featured').parentElement!.hidden = true }
$('pn-league').addEventListener('change', () => { pnClearFeatured(); pnFillSeasons() })
document.querySelectorAll<HTMLElement>('[data-pn]').forEach((side) => {
  side.querySelector('[data-pn-season]')!.addEventListener('change', () => { pnClearFeatured(); const t = side.querySelector<HTMLSelectElement>('[data-pn-team]')!; t.dataset.want = t.selectedOptions[0]?.textContent ?? ''; void pnFillTeams(side) })
  side.querySelector('[data-pn-team]')!.addEventListener('change', () => { pnClearFeatured(); void pnPanels() })
})
document.querySelectorAll<HTMLButtonElement>('[data-pn-go]').forEach((b) => b.addEventListener('click', () => { if (pnReady()) { playNow = true; void runPlayNow(Number(b.dataset.pnGo)) } }))

// A Play Now game's result, for its box score (nothing is kept): each side's names by roster index,
// as the game's memory has them (away is the league's team 0, home team 1).
function pnResult(box: BoxScore, league: League, source: 'played' | 'watched', shootout: boolean): GameResult {
  const t = (i: number) => league.teams[i] as unknown as { players: { name: string }[]; goalieNibbles: number[] }
  const goalies = (i: number) => { const n = t(i).goalieNibbles; for (let k = 3; k >= 0; k--) if (n[k]) return k + 1; return 0 }
  const overtime = !shootout && box.goals.some((x) => x.period >= 3)
  return {
    id: 0, source, home: { key: 'home', goals: box.home.goals }, away: { key: 'away', goals: box.away.goals }, overtime, ...(shootout ? { shootout } : {}),
    rosters: { home: t(1).players.map((p) => p.name), away: t(0).players.map((p) => p.name), homeGoalies: goalies(1), awayGoalies: goalies(0) },
    box,
  }
}
async function runPlayNow(players: number) {
  const rom = romFile!.bytes
  const picked = readGameOptions($('pn-options'), pnStartOptions())
  if (picked.remember) { try { localStorage.setItem(PN_OPTIONS, JSON.stringify(picked.options)) } catch { /* not kept */ } }
  const { tied, ...chosen } = picked.options, game: LeagueSettings = { ...settings, ...chosen }
  $('pn-status').textContent = 'Getting the teams ready...'
  try {
    const { a, h, ta, th, league: picks, tag, light } = await pnMatchup()
    // No line changes: each team's best five play all game (Sean 2026-12-31).
    const league: League = game.lineChanges === 1 ? { ...picks, teams: picks.teams.map((t) => withBestLine(t as never, romGame!) as LeagueTeam) } : picks
    const jerseys: [number, number] = [pnJersey?.home() ?? 0, pnJersey?.away() ?? 1]
    $('pn-status').textContent = ''
    screen('game')
    $('game-status').textContent = ''
    const title = `${pnSeasonLabel(a.id)} ${leagueTeamName(ta)} at ${pnSeasonLabel(h.id)} ${leagueTeamName(th)}`
    const neutralLogo = pnNeutralLogo(a.id, h.id)
    const base = { league, home: 1, away: 0, neutral: !!neutralLogo, neutralLogo, homeKey: th.names[1] || 'HOME', awayKey: ta.names[1] || 'AWAY', players, titleHtml: `${tag(0)}<span class="at">at</span>${tag(1)}`, lightAtHome: light, jerseys }
    const status = (s: string) => { $('game-status').textContent = s }
    // Tied after regulation: as the chosen overtime says.
    const box = await playMatchup(rom, { ...base, title, date: 'Play Now', playoff: tied.style === 'untilGoal',
      threeOnThree: otSkaters(tied) === 3, fourOnFour: otSkaters(tied) === 4, endAtRegulation: tied.style === 'shootoutOnly' || tied.style === 'noOT' ? () => true : undefined }, game, status)
    if (!box) { openPlayNow(); return }
    let so = ''
    if ((tied.style === 'shootout' || tied.style === 'shootoutOnly') && box.home.goals === box.away.goals) {
      status('Still tied: a shootout decides it.')
      const s2 = await playMatchup(rom, { ...base, title: `Shootout - ${title}`, date: 'Shootout - Play Now', shootout: true }, game, status)
      const homeWins = s2 && s2.home.goals !== s2.away.goals ? s2.home.goals > s2.away.goals : Math.random() < 0.5
      ;(homeWins ? box.home : box.away).goals++
      so = ' (shootout)'
    }
    $('final-body').innerHTML = `<div class="box"><h2>Final${so}</h2><p class="pn-final">${tag(0)} <b>${box.away.goals}</b> - <b>${box.home.goals}</b> ${tag(1)}</p><p class="note">Play Now games aren't saved.</p></div>`
      + boxScoreOf(pnResult(box, league, players ? 'played' : 'watched', !!so), { away: `${pnSeasonLabel(a.id)} ${leagueTeamName(ta)}`, home: `${pnSeasonLabel(h.id)} ${leagueTeamName(th)}`, when: 'Play Now' })
    screen('final')
  } catch (e) { console.error(e); $('pn-status').textContent = (e as Error).message; openPlayNow() }
}

// ---------------------------------------------------------------- Settings (start page)
// Sean 2026-12-15: controls, display, Play Now's hacks and Team Looks, without a season (app-settings.ts).
const appSettingsHost = {
  rom: () => (romFile && romGame ? { bytes: romFile.bytes, platform: romGame.platform } : null),
  leagues: pnLeagues,
  openLooks: (id: string, files: LooksFile[]) => openLooks(id, files),
}
// Settings is the start page's Settings tab (Sean 2026-12-21): drawn each time the tab opens (after
// screen('start'), which takes the controls back to the hub).
function openAppSettings() {
  screen('start')
  showStartTab('settings')
}
document.addEventListener('start-tab', (ev) => { if ((ev as CustomEvent<string>).detail === 'settings') renderAppSettings($('as-page'), appSettingsHost) })
mountStartTabs()

// Team Looks: a prepared season's teams with the looks a new season gives them (the set-up's own,
// the default look for teams in another's place, the league file's logos, then the season's Team
// Looks), in the Team editor, kept nowhere: a look is kept by exporting it.
let looksEditor: TeamEditor | null = null
let looksChanged = false
async function openLooks(id: string, files: LooksFile[]) {
  if (id === INTERNATIONAL) return openInternational(files)
  const rom = romFile!.bytes, project = openRom(rom), p = PRESETS.find((x) => x.id === id)
  if (!p) throw new Error('That season is not here.')
  const files0 = await fetchPreset(p)
  const lg = readLeagueFile(files0.league)
  const given = p.setup ? await pnSetup(p) : null
  const st = given?.structure ?? json(files0.structure) as LeagueStructure
  const first = refsOf(lg, st).sort((a, b) => a.name.localeCompare(b.name))[0]?.key
  if (!first) throw new Error(`${presetSeasonLabel(id)} has no teams.`)
  const f = Franchise.setup(lg, st, first)
  const edits: Record<string, TeamEdit> = {}
  for (const t of lg.teams) {
    const key = (t as { league?: TeamLeagueEntry }).league?.key
    if (!key) continue
    const e = given?.teamEdits?.[key] ?? await pnDefaultEdit(rom, project, t)
    if (Object.keys(e).length) edits[key] = e
  }
  f.save.teamEdits = edits
  f.setTeamEdit(first, f.teamEdit(first))   // the league laid again with them
  const seasonLooks = await pnLooks(id)
  if (seasonLooks?.looks.length) applyLibrary(f, rom, project, seasonLooks)
  // Look files: each look on the team it's for in this season; one look for no team here goes on
  // the first team; looks for no team here at all (countries) open as International teams.
  let key = first
  const notes: string[] = [], looks = files.flatMap((x) => x.looks), year = Number(seasonOf(id).slice(0, 4))
  const put = (k: string, look: TeamLook) => {
    const r = f.byKey.get(k)!, team = f.league.teams[r.index] as LeagueTeam & { league?: TeamLeagueEntry }
    const made = withLook(rom, project, team.league?.look ?? r.index, f.teamEdit(k), look, true, team.palette)
    f.setTeamEdit(k, made.edit)
    return { r, made }
  }
  if (looks.length) {
    const matched = f.refs.map((r) => ({ r, look: lookFor(looks, f.league.teams[r.index] as never, year) })).filter((m) => m.look)
    if (!matched.length) {
      if (looks.every((l) => l.team && !f.byKey.has(l.team))) return openInternational(files)
      if (looks.length > 1) throw new Error(`None of these ${looks.length} looks is for a ${presetSeasonLabel(id)} team. Open the Team editor and use Import a look to put one on any team.`)
      const { r, made } = put(first, looks[0])
      notes.push(`${looks[0].name} is on ${r.name} (no ${presetSeasonLabel(id)} team matched it: pick another team and use Import a look to move it).${made.notes.length ? ` ${made.notes.join(' ')}` : ''}`)
    } else {
      for (const m of matched) { const { made } = put(m.r.key, m.look!); if (made.notes.length) notes.push(`${m.r.name}: ${made.notes.join(' ')}`) }
      key = matched[0].r.key
      notes.unshift(matched.length === 1 ? `${matched[0].look!.name} is on ${matched[0].r.name}.` : `${matched.length} looks opened, each on its team.`)
    }
  }
  showLooksEditor(f, key, `Team Looks: ${p.label.startsWith('NHL ') || p.label.startsWith('NCAA ') ? p.label : `${p.label} ${presetSeasonLabel(id)}`}`, notes.join(' '))
}
// International (Sean 2026-12-15): countries as teams on an NHL season's ROM places, one per look
// opened (Team Looks\International), or the World Juniors' countries in their flag looks.
const INTERNATIONAL = 'international'
const INTERNATIONAL_LOOKS = 'looks/international.nhl94look.json'
async function openInternational(files: LooksFile[]) {
  const rom = romFile!.bytes, project = openRom(rom)
  const p = PRESETS.find((x) => x.id === 'nhl-2026-27') ?? PRESETS.find((x) => x.id.startsWith('nhl-'))!
  const files0 = await fetchPreset(p)
  const base = readLeagueFile(files0.league), st = json(files0.structure) as LeagueStructure
  const conference = st.conferences[0].name, division = st.conferences[0].divisions[0]
  // No files: the built-in country looks (public/looks/international.nhl94look.json, every country in
  // Team Looks\\International), else the World Juniors' countries in their flag looks.
  let builtIn = false, looks = files.flatMap((x) => x.looks)
  if (!looks.length) {
    try { const res = await fetch(INTERNATIONAL_LOOKS, { cache: 'no-cache' }); if (res.ok) { looks = readLooksFile(await res.text()).looks; builtIn = looks.length > 0 } } catch (e) { console.warn('international looks', e) }
  }
  const seen = new Set<string>()
  const countries = looks.length
    ? looks.map((l, i) => ({ code: (l.team || l.names?.[1] || `T${i + 1}`).toUpperCase(), names: l.names?.length === 4 ? l.names : [l.name, (l.team ?? '').toUpperCase(), '', ''], look: l as TeamLook | null }))
    : WJC_COUNTRIES.map((c) => ({ code: c.code, names: [c.name, c.code, '', 'World Juniors'], look: null }))
  const list = countries.filter((c) => !seen.has(c.code) && seen.add(c.code)).slice(0, base.teams.length)
  const teams = list.map((c, i) => {
    const t = base.teams[i] as LeagueTeam & { league?: TeamLeagueEntry }
    return { ...t, names: c.names.slice(), league: { ...t.league!, key: c.code, conference, division, rival: null, rivals: undefined, borrowed: false } }
  })
  const lg: League = { ...base, name: 'International', teams, pictures: new Map(), photos: new Map(),
    menuPalettes: Object.fromEntries(list.map((_, i) => [i, base.menuPalettes[i]]).filter(([, v]) => v)) as Record<number, number[]> }
  const byName = [...list].sort((a, b) => a.names[0].localeCompare(b.names[0]))
  const f = Franchise.setup(lg, { ...st, name: 'International' }, byName[0].code)
  const notes: string[] = [], grouped = new Map<string, string[]>()   // the same note once, with every country it's for
  for (const [i, c] of list.entries()) {
    const t = teams[i], slot = t.league.look ?? i
    if (c.look) {
      const made = withLook(rom, project, slot, {}, c.look, true, t.palette)
      f.setTeamEdit(c.code, made.edit)
      for (const n of made.notes) grouped.set(n, [...(grouped.get(n) ?? []), c.names[0]])
    } else {
      try { f.setTeamEdit(c.code, await countryEdit(rom, project, slot, c.code, t.palette)) } catch (e) { console.warn('flag look', c.code, e) }
    }
  }
  for (const [n, who] of grouped) notes.push(`${who.join(', ')}: ${n}`)
  if (countries.length > list.length) notes.push(`Only ${list.length} teams fit at once; the rest were left out.`)
  notes.unshift(builtIn ? `All ${list.length} countries in their default looks. To edit your own versions, open your Team Looks\\International folder (Back to Settings, Open a folder of looks).`
    : looks.length ? `${list.length} countr${list.length === 1 ? 'y' : 'ies'} from your look files.` : 'The World Juniors countries in their flag looks. Open your International folder to edit your own looks.')
  showLooksEditor(f, byName[0].code, 'Team Looks: International', notes.join(' '))
}
function showLooksEditor(f: Franchise, key: string, title: string, note: string) {
  looksChanged = false
  looksEditor = new TeamEditor($('looks-editor'), () => f, romGame!, () => romFile?.bytes ?? null, decodePng, () => { looksChanged = true }, true)
  looksEditor.key = key
  $('looks-title').textContent = title
  $('looks-note').textContent = note
  for (const sid of SCREENS) $(sid).hidden = sid !== 'looks'
  looksEditor.render()
  window.scrollTo(0, 0)
}
$('looks-back').addEventListener('click', async () => {
  if (looksChanged && !await ask('Leave the Team editor? Changes you haven\'t exported are lost.', 'Leave')) return
  looksEditor = null; $('looks-editor').innerHTML = ''
  openAppSettings()
})

// A World Juniors game (Sean 2026-11-30): the two countries on two ROM places, in their flag looks,
// at a neutral site (the IIHF's logo at centre ice); a tie after overtime goes to a shootout.
const WJC_SEASONS = ['2026-27']
async function runWjcGame(g: ScheduledGame, source: 'played' | 'watched') {
  const f = franchise!, w = f.save.wjc!, rom = romFile?.bytes
  if (!rom || romGame?.platform !== 'snes') { await tell('The World Juniors are played on the SNES ROM.'); return }
  const project = openRom(rom)
  f.simBefore(g.date, simSettings())
  let players = source === 'watched' ? 0 : g.home === w.user ? 1 : 2
  // Two different places in the ROM for the two countries.
  const at = (code: string) => WJC_COUNTRIES.findIndex((c) => c.code === code) % project.teams.length
  const slots = [at(g.away), at(g.home)]
  if (slots[1] === slots[0]) slots[1] = (slots[1] + 1) % project.teams.length
  const tmpl = f.league.teams[0]
  const [ea, eh] = await Promise.all([g.away, g.home].map((code, i) => countryEdit(rom, project, slots[i], code, tmpl.palette, w.ends - 1)))
  const side = (code: string, i: number) => { const t = f.wjcTeams.get(code)! as LeagueTeam & { league: TeamLeagueEntry }; return { ...t, league: { ...t.league, look: slots[i] } } }
  const ta = side(g.away, 0), th = side(g.home, 1)
  const two: League = { ...f.leagueForRom(), name: 'World Juniors', teams: [ta, th], pictures: new Map(), photos: new Map(), menuPalettes: {} }
  const league = { ...withTeamEdits(two, new Map([[0, ea], [1, eh]]), false), snesHacks: f.save.hacks }
  const maker = new SnesBannerMaker(rom, league)
  const tag = (i: number) => { const u = maker.url(i); return u ? `<img class="banner" src="${u}" alt="">` : esc(countryOf(i ? g.home : g.away).name) }
  const round = w.rounds[g.id]
  const half = (i: number) => ({ tag: tag(i), palette: league.teams[i].palette, alternates: undefined, homeHalf: league.snesHomeHalf?.[i], top: topPlayersHtml(league.teams[i] as never, romGame!) })
  const picked = await pickJerseys(rom, {
    away: half(0), home: half(1), date: dateLong(g.date), place: 'World Juniors', note: round, lightAtHome: true, action: source === 'played' ? 'Play' : 'Watch', pickSide: source === 'watched',
    options: optionsOf(settings, { style: 'shootout', threeOnThree: true, loserPoint: true }), overtimeLocked: 'OT, then a shootout, 3 on 3',
    spider: matchupSpider(league.teams[0] as never, league.teams[1] as never, romGame!, countryOf(g.away).name, countryOf(g.home).name),
  })
  if (!picked) return
  // Watch's Play as away / Play as home: a person takes that team, and the game counts as played.
  if (picked.players !== undefined) { players = picked.players; source = players ? 'played' : 'watched' }
  const { tied: _t, ...chosen } = picked.game.options
  const game = { ...settings, ...chosen }
  if (picked.game.remember) { setSettings(game); showSettings() }
  screen('game')
  $('game-status').textContent = ''
  const status = (s: string) => { $('game-status').textContent = s }
  const title = `World Juniors - ${countryOf(g.away).name} v ${countryOf(g.home).name}`
  const base = { league, home: 1, away: 0, homeKey: g.home, awayKey: g.away, players, titleHtml: `${tag(0)}<span class="at">v</span>${tag(1)}`, lightAtHome: true, jerseys: picked.jerseys, neutral: true, neutralLogo: 'iihf' as const }
  const box = await playMatchup(rom, { ...base, title, date: `${round} - ${dateLong(g.date)}`, playoff: false, threeOnThree: true }, game, status)
  if (!box) { screen('hub'); hub!.show(); return }
  if (box.home.goals === box.away.goals) {
    status('Still tied: a shootout decides it.')
    const s2 = await playMatchup(rom, { ...base, title: `Shootout - ${title}`, date: `Shootout - ${round}`, shootout: true }, game, status)
    const homeWins = s2 && s2.home.goals !== s2.away.goals ? s2.home.goals > s2.away.goals : Math.random() < 0.5
    ;(homeWins ? box.home : box.away).goals++
  }
  f.wjcRecord(g.id, box, source, 3 * [300, 600, 1200][game.periodLength])
  await f.persist()
  const r = w.season.results[g.id]
  $('final-body').innerHTML = `<div class="box"><h2>Final${r.shootout ? ' (shootout)' : r.overtime ? ' (overtime)' : ''}</h2><p class="pn-final">${tag(0)} <b>${box.away.goals}</b> - <b>${box.home.goals}</b> ${tag(1)}</p><p class="note">${esc(round)}</p></div>`
    + boxScoreHtml(f, r, { game: g, name: (k) => countryOf(k).name })
  screen('final')
}

// An international tournament's game (Sean 2026-12-15): as the World Juniors', the two countries on
// two ROM places in their looks at a neutral site (the Olympics' rings at centre ice, else the 6on5
// logo); group games as the tournament has them (a tie, or overtime and a shootout), the knockout to a goal.
async function runIntlGame(t: Intl, g: ScheduledGame, source: 'played' | 'watched') {
  const f = franchise!, rom = romFile?.bytes
  if (!rom || romGame?.platform !== 'snes') { await tell(`The ${t.short} is played on the SNES ROM.`); return }
  const project = openRom(rom)
  f.simBefore(g.date, simSettings())
  let players = source === 'watched' ? 0 : g.home === t.user ? 1 : 2
  const at = (code: string) => ALL_COUNTRIES.findIndex((c) => c.code === code) % project.teams.length
  const slots = [at(g.away), at(g.home)]
  if (slots[1] === slots[0]) slots[1] = (slots[1] + 1) % project.teams.length
  const tmpl = f.league.teams[0]
  const [ea, eh] = await Promise.all([g.away, g.home].map((code, i) => countryEdit(rom, project, slots[i], code, tmpl.palette, t.slot === 'mid' ? t.year - 1 : t.year)))
  const teams = f.intlTeams.get(t.id)!
  const side = (code: string, i: number) => { const x = teams.get(code)! as LeagueTeam & { league: TeamLeagueEntry }; return { ...x, league: { ...x.league, look: slots[i] } } }
  const two: League = { ...f.leagueForRom(), name: t.name, teams: [side(g.away, 0), side(g.home, 1)], pictures: new Map(), photos: new Map(), menuPalettes: {} }
  const lg = { ...withTeamEdits(two, new Map([[0, ea], [1, eh]]), false), snesHacks: f.save.hacks }
  const maker = new SnesBannerMaker(rom, lg)
  const name = (code: string) => nationName(code, t.year)
  const tag = (i: number) => { const u = maker.url(i); return u ? `<img class="banner" src="${u}" alt="">` : esc(name(i ? g.home : g.away)) }
  const round = g.event ?? t.rounds[g.id]
  const tied = gameTied(t, g), ko = g.type === 'playoff'
  const half = (i: number) => ({ tag: tag(i), palette: lg.teams[i].palette, alternates: undefined, homeHalf: lg.snesHomeHalf?.[i], top: topPlayersHtml(lg.teams[i] as never, romGame!) })
  const picked = await pickJerseys(rom, {
    away: half(0), home: half(1), date: dateLong(g.date), place: g.site ? `at ${g.site}` : t.name, note: round, lightAtHome: true, action: source === 'played' ? 'Play' : 'Watch', pickSide: source === 'watched',
    options: optionsOf(settings, tied), overtimeLocked: ko ? 'Until somebody scores' : overtimeWords({ ...g, type: 'nonConference' }, tied),
    spider: matchupSpider(lg.teams[0] as never, lg.teams[1] as never, romGame!, name(g.away), name(g.home)),
  })
  if (!picked) return
  // Watch's Play as away / Play as home: a person takes that team, and the game counts as played.
  if (picked.players !== undefined) { players = picked.players; source = players ? 'played' : 'watched' }
  const { tied: _t, ...chosen } = picked.game.options
  const game = { ...settings, ...chosen }
  if (picked.game.remember) { setSettings(game); showSettings() }
  screen('game')
  $('game-status').textContent = ''
  const status = (s: string) => { $('game-status').textContent = s }
  const title = `${t.name} - ${name(g.away)} at ${name(g.home)}`
  const base = { league: lg, home: 1, away: 0, homeKey: g.home, awayKey: g.away, players, titleHtml: `${tag(0)}<span class="at">at</span>${tag(1)}`, lightAtHome: true, jerseys: picked.jerseys, neutral: true, neutralLogo: (t.kind === 'olympics' ? 'olympics' : 'generic') as 'olympics' | 'generic' }
  const box = await playMatchup(rom, {
    ...base, title, date: `${round} - ${dateLong(g.date)}`,
    playoff: ko || tied.style === 'untilGoal', threeOnThree: !ko && otSkaters(tied) === 3, fourOnFour: !ko && otSkaters(tied) === 4,
    endAtRegulation: !ko && (tied.style === 'shootoutOnly' || tied.style === 'noOT') ? () => true : undefined,
  }, game, status)
  if (!box) { screen('hub'); hub!.show(); return }
  if (!ko && (tied.style === 'shootout' || tied.style === 'shootoutOnly') && box.home.goals === box.away.goals) {
    status('Still tied: a shootout decides it.')
    const s2 = await playMatchup(rom, { ...base, title: `Shootout - ${title}`, date: `Shootout - ${round}`, shootout: true }, game, status)
    const homeWins = s2 && s2.home.goals !== s2.away.goals ? s2.home.goals > s2.away.goals : Math.random() < 0.5
    ;(homeWins ? box.home : box.away).goals++
  }
  f.intlRecord(t, g.id, box, source, 3 * [300, 600, 1200][game.periodLength])
  await f.persist()
  const r = t.season.results[g.id]
  $('final-body').innerHTML = `<div class="box"><h2>Final${r.shootout ? ' (shootout)' : r.overtime ? ' (overtime)' : ''}</h2><p class="pn-final">${tag(0)} <b>${box.away.goals}</b> - <b>${box.home.goals}</b> ${tag(1)}</p><p class="note">${esc(round)}</p></div>`
    + boxScoreHtml(f, r, { game: g, name })
  screen('final')
}

// The overtime a franchise game is played with, in words (the pre-game screen shows it locked).
function overtimeWords(g: ScheduledGame, tied: TiedGames): string {
  if (g.type === 'playoff') {
    const ot = g.rule?.ot ?? 'sudden'
    return ot === 'sudden' ? 'Until somebody scores (playoffs)' : ot === 'none' ? 'None: the first game of a two-game series' : 'None; a shootout if the series is level'
  }
  return `${OT_SHORT[tied.style]}${otSkaters(tied) < 5 ? `, ${otSkaters(tied)} on ${otSkaters(tied)}` : ''}`
}

async function runGame(g: ScheduledGame, source: 'played' | 'watched') {
  const f = franchise!
  currentGame = { game: g, source }
  let players = source === 'played' ? (g.home === f.user.key ? 1 : 2) : 0
  const snes = romGame?.platform === 'snes'
  // The jerseys (SNES, Sean 2026-11-27): picked before the game, home and away to start.
  let jerseys: [number, number] | undefined
  // The game's options (Sean 2026-11-27): the league's, changeable for this game; the overtime is
  // the league's rule, shown but locked.
  let game = settings
  if (snes) {
    const lg = f.leagueForRom(), side = (key: string) => {
      const i = f.byKey.get(key)!.index
      return { tag: hub!.teamTag(key), palette: lg.teams[i].palette, alternates: lg.snesAlternates?.[i], homeHalf: lg.snesHomeHalf?.[i], top: topPlayersHtml(f.team(key) as never, romGame!) }
    }
    const picked = await pickJerseys(romFile!.bytes, {
      away: side(g.away), home: side(g.home), spider: matchupSpider(f.team(g.away) as never, f.team(g.home) as never, romGame!, g.away, g.home), date: dateLong(g.date), lightAtHome: f.lightAtHome,
      place: g.site ? `at ${g.site}` : `at ${f.league.teams[f.byKey.get(g.home)!.index].names[3] || f.name(g.home)}`,
      note: hub!.seriesNote(g), action: source === 'played' ? 'Play' : 'Watch', pickSide: source === 'watched',
      options: optionsOf(settings, f.tiedGames), overtimeLocked: overtimeWords(g, f.tiedGames),
    })
    if (!picked) { currentGame = null; return }
    // Watch's Play as away / Play as home: a person takes that team, and the game counts as played.
    if (picked.players !== undefined) { players = picked.players; source = players ? 'played' : 'watched'; currentGame = { game: g, source } }
    jerseys = picked.jerseys
    const { tied: _t, ...chosen } = picked.game.options
    game = { ...settings, ...chosen }
    if (picked.game.remember) { setSettings(game); showSettings() }
  }
  screen('game')
  $('game-status').textContent = ''
  try {
    // A regular-season game tied after regulation goes as the season's Tied games say.
    const tied = f.tiedGames, regular = g.type !== 'playoff'
    const box = await playMatchup(romFile!.bytes, {
      league: f.leagueForRom(), home: f.byKey.get(g.home)!.index, away: f.byKey.get(g.away)!.index,
      homeKey: g.home, awayKey: g.away, players, title: `${f.name(g.away)} at ${f.name(g.home)}`, titleHtml: matchupHtml(g), date: dateLong(g.date),
      // Playoffs: overtime until a goal, except an aggregate series' first game (no overtime: it
      // ends at regulation) and its second (no overtime; a shootout if the two games are level).
      // The regular season: overtime until a goal too where the season says so.
      playoff: (g.type === 'playoff' && (g.rule?.ot ?? 'sudden') === 'sudden') || (regular && tied.style === 'untilGoal'),
      threeOnThree: regular && otSkaters(tied) === 3, fourOnFour: regular && otSkaters(tied) === 4,
      neutral: !!g.site,
      // The NCAA's logo at the national tournament's games (Sean 2026-11-25).
      neutralLogo: f.isCollege && g.type === 'playoff' && f.seriesOf(g.id) && !f.seriesOf(g.id)!.conf ? 'ncaa'
        // Any game at TD Garden (the Beanpot, Hockey East's last rounds): the Bruins' logo (Sean 2026-12-02).
        : /td garden/i.test(g.site ?? '') ? 'beanpot' : undefined,
      lightAtHome: f.lightAtHome, jerseys,
      aggregateLead: g.rule?.ot === 'aggregate' && !snes ? g.rule.homeLead ?? 0 : undefined,
      endAtRegulation: g.rule?.ot === 'none' || (snes && g.rule?.ot === 'aggregate') || (regular && (tied.style === 'shootoutOnly' || tied.style === 'noOT')) ? () => true : undefined,
    }, game, (s) => { $('game-status').textContent = s })
    if (!box) { screen('hub'); hub!.show(); return }
    // A shootout, played in the game's own Shootout mode by the same players (on the SNES): an
    // aggregate series' second game level over the two games, or a regular-season game still tied
    // where the season has shootouts. Its winner's score is one more, as NHL 94's is. Leaving the
    // shootout decides it on a coin toss (the game itself still counts).
    const aggregateLevel = g.rule?.ot === 'aggregate' && box.home.goals + (g.rule.homeLead ?? 0) === box.away.goals
    const seasonShootout = regular && (tied.style === 'shootout' || tied.style === 'shootoutOnly') && box.home.goals === box.away.goals
    if ((snes && aggregateLevel) || seasonShootout) {
      $('game-status').textContent = aggregateLevel ? 'Level over the two games: a shootout decides it.' : 'Still tied: a shootout decides it.'
      const so = snes ? await playMatchup(romFile!.bytes, {
        league: f.leagueForRom(), home: f.byKey.get(g.home)!.index, away: f.byKey.get(g.away)!.index,
        homeKey: g.home, awayKey: g.away, players, title: `Shootout - ${f.name(g.away)} at ${f.name(g.home)}`, titleHtml: matchupHtml(g), date: `Shootout - ${dateLong(g.date)}`, shootout: true, lightAtHome: f.lightAtHome, jerseys,
      }, game, (s) => { $('game-status').textContent = s }) : null
      const homeWins = so && so.home.goals !== so.away.goals ? so.home.goals > so.away.goals : Math.random() < 0.5
      ;(homeWins ? box.home : box.away).goals++
      $('game-status').textContent = so
        ? `${f.name(homeWins ? g.home : g.away)} win the shootout ${Math.max(so.home.goals, so.away.goals)}-${Math.min(so.home.goals, so.away.goals)}.`
        : `${snes ? 'Shootout left' : 'Shootout'}: ${f.name(homeWins ? g.home : g.away)} win it on a coin toss.`
    }
    f.record(g.id, box, source, 3 * [300, 600, 1200][game.periodLength])
    await f.persist()
    $('final-body').innerHTML = boxScoreHtml(f, f.result(g.id)!)
    screen('final')
  } catch (e) {
    console.error(e)
    alert('The game could not start: ' + (e as Error).message)
    screen('hub'); hub!.show()
  } finally { currentGame = null }
}

$('quit').addEventListener('click', async () => {
  if (currentGame && !await ask('Leave this game? It won\'t count, and it stays on the schedule.', 'Leave the game')) return
  leaveGame()
})
$('mute').addEventListener('click', () => { $('mute').textContent = toggleMute() ? 'Sound off' : 'Sound on' })
$('final-back').addEventListener('click', () => { if (playNow) { openPlayNow(); return } screen('hub'); hub!.show('today') })

setUpScreen()
installPlayerHover(() => franchise, () => romGame, () => romFile?.bytes ?? null)
