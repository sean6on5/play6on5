// The game's options on the pre-game screen (Sean 2026-11-27), in every mode: period length,
// overtime, penalties, offsides, fighting, line changes, goalies, difficulty and
// the ratings handicap. They start from the
// league's (Franchise Mode) or the last remembered (Play Now) and count for this game only, unless
// "Remember these settings" is ticked. Franchise Mode's overtime is the league's rule: shown, locked.
// Line changes can be off in Play Now only (Sean 2026-12-31): the best five play all game.
import { CPU_LEVELS, DIFFICULTIES, type LeagueSettings } from '../league'
import { TIE_STYLES, OT_SKATERS, otSkaters, withOtSkaters, type TiedGames } from '../franchise/season'
import { esc } from './views'

// Short names for the overtime styles (TIE_STYLES' are long for a drop-down here).
export const OT_SHORT: Record<TiedGames['style'], string> = { shootout: 'OT, then a shootout', tie: 'OT, then a tie', untilGoal: 'OT until a goal', shootoutOnly: 'Shootout, no OT', noOT: 'No OT, a tie' }

export type GameOptions = Pick<LeagueSettings, 'periodLength' | 'penalties' | 'offsides' | 'fighting' | 'lineChanges' | 'goalies' | 'difficulty' | 'cpuLevel'> & { tied: TiedGames }
export interface GameOptionsPick { options: GameOptions; remember: boolean }

const sel = (k: string, value: string, opts: [string, string][], disabled = false) =>
  `<select data-go-opt="${k}"${disabled ? ' disabled' : ''}>${opts.map(([v, l]) => `<option value="${v}"${v === value ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>`

// `overtimeLocked`: the overtime this game is played with, as words, when it can't be changed.
// `linesOff`: line changes can be turned off (Play Now).
export function gameOptionsHtml(o: GameOptions, overtimeLocked: string | null, linesOff = false): string {
  const ot = overtimeLocked != null
    ? `<label>Overtime <span class="go-locked">${esc(overtimeLocked)}</span></label>`
    : `<label>Overtime ${sel('tied', o.tied.style, TIE_STYLES.map((t) => [t.key, OT_SHORT[t.key]]))}</label>
       <label>Overtime skaters ${sel('otSkaters', String(otSkaters(o.tied)), OT_SKATERS)}</label>`
  return `<div class="go-box"><h3>Game options</h3><div class="go-grid">
    <label>Period length ${sel('periodLength', String(o.periodLength), [['0', '5 minutes'], ['1', '10 minutes'], ['2', '20 minutes']])}</label>
    ${ot}
    <label>Difficulty ${sel('cpuLevel', o.cpuLevel ?? 'original', CPU_LEVELS.map((d) => [d.key, d.label]))}</label>
    <label>Ratings handicap ${sel('difficulty', o.difficulty, DIFFICULTIES.map((d) => [d.key, d.label]))}</label>
    <label>Line changes ${sel('lineChanges', String(o.lineChanges), [['0', 'On'], ['2', 'Auto'], ...(linesOff ? [['1', 'Off (best line only)'] as [string, string]] : [])])}</label>
    <label>Goalies ${sel('goalies', String(o.goalies), [['0', 'Manual'], ['1', 'Auto']])}</label>
    <label>Fighting ${sel('fighting', o.fighting ?? 'on', [['on', 'On'], ['whistle', 'After the whistle'], ['off', 'Off']])}</label>
    <div class="go-checks"><label class="check"><input type="checkbox" data-go-opt="penalties"${o.penalties ? ' checked' : ''}> Penalties</label>
    <label class="check"><input type="checkbox" data-go-opt="offsides"${o.offsides ? ' checked' : ''}> Offsides</label></div>
  </div><label class="check go-remember"><input type="checkbox" data-go-opt="remember"> Remember these settings</label></div>`
}

export function readGameOptions(host: HTMLElement, start: GameOptions): GameOptionsPick {
  const v = (k: string) => host.querySelector<HTMLSelectElement>(`[data-go-opt="${k}"]`)?.value
  const c = (k: string) => host.querySelector<HTMLInputElement>(`[data-go-opt="${k}"]`)?.checked
  const style = v('tied') as TiedGames['style'] | undefined
  return {
    options: {
      periodLength: Number(v('periodLength')) as GameOptions['periodLength'],
      cpuLevel: v('cpuLevel') as GameOptions['cpuLevel'],
      difficulty: v('difficulty') as GameOptions['difficulty'],
      lineChanges: Number(v('lineChanges')) as GameOptions['lineChanges'],
      goalies: Number(v('goalies')) as GameOptions['goalies'],
      fighting: v('fighting') as GameOptions['fighting'],
      penalties: !!c('penalties'), offsides: !!c('offsides'),
      tied: style ? withOtSkaters({ ...start.tied, style }, Number(v('otSkaters') ?? 5)) : start.tied,
    },
    remember: !!c('remember'),
  }
}

export const optionsOf = (s: LeagueSettings, tied: TiedGames): GameOptions =>
  ({ periodLength: s.periodLength, penalties: s.penalties, offsides: s.offsides, fighting: s.fighting, lineChanges: s.lineChanges, goalies: s.goalies, difficulty: s.difficulty, cpuLevel: s.cpuLevel ?? 'original', tied })
