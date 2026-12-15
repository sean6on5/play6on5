// A season's SNES hacks: NOSE4Web's hacks (sneshacks.ts), as the base ROM has them, with the
// changes made on Settings › Hacks laid over them. Every game's ROM is built with them.
import type { RomProject } from '../../NOSE4Web Source/src/core/rom'
import {
  applySnesHacks, detectSnesHacks, withSnesHackChoice,
  SNES_AMOUNTS, SNES_AMOUNT_OFF, RECOMMENDED_SNES_HIT_ENERGY, RECOMMENDED_SNES_HOLD_ENERGY, RECOMMENDED_SNES_INJURY_BONUS,
  type SnesAmount, type SnesHack, type SnesHackChoices, type SnesHackState,
} from '../../NOSE4Web Source/src/core/sneshacks'
import { SNES_FIGHT_BONUS_DEFAULT } from '../../NOSE4Web Source/src/core/snesfight'

// The hacks this project recommends (Sean's list, 2026-11-21; the hot and cold bug fix in place of
// showing the bug's boosted ratings, 2026-11-22): the franchise base ROM has them all.
export const RECOMMENDED_SNES_HACKS: SnesHack[] = [
  'ppPkFix', 'defenceControl', 'skipEaIntro', 'skipPucksIntro', 'penaltyShotFixes', 'extraAttackerFix', 'comebackFix',
  'awarenessFix', 'secondAssist', 'stickShots', 'forwardsAndDefence', 'hotColdFix', 'manualPullGoalie', 'regainAssist',
  'goaliePoke', 'creaseIcing', 'oneTimerFix', 'shotFix', 'lockedChangeFix', 'lockedDefenceFix', 'giveaways',
  'giveawayPages', 'blockedShots', 'blockedShotsShown', 'organResume',
]

// Hacks the app sets itself for every game, whatever the season's choice: the intros skipped (the
// boot expects Game Setup at power-on), and overtime until a goal in playoff games only.
export const APP_SNES_HACKS: Partial<Record<SnesHack, string>> = {
  skipEaIntro: 'Always on: the app needs the game to start on Game Setup.',
  skipPucksIntro: 'Always on: the app needs the game to start on Game Setup.',
  seasonOvertime: 'Set by the app for each game: on in playoff games (and regular-season games when League > Tied games is overtime until somebody scores).',
  threeOnThree: 'Set by League > Tied games: 3 on 3 overtime in regular-season games.',
}
// Hacks a season can't use: the app plays an aggregate series' shootout itself, and a game-ending
// shootout with the computer on both teams freezes on the 2 MB builds (NOSE4Web's note).
export const BLOCKED_SNES_HACKS: Partial<Record<SnesHack, string>> = {
  seasonShootout: "Not in a season: with the computer playing both teams (games you watch) the game's shootout freezes on these builds.",
  thirtySecondPeriods: 'Not in a season: period lengths are League Settings.',
  fourthPeriodOvertime: 'Not in a season: period lengths are League Settings.',
}

// The amount an amount hack gets when turned on here: NOSE4Web's recommended, or the original game's.
export const SNES_AMOUNT_ON: Record<SnesAmount, number> = {
  ...SNES_AMOUNT_OFF,
  hitEnergy: RECOMMENDED_SNES_HIT_ENERGY, holdEnergy: RECOMMENDED_SNES_HOLD_ENERGY, injuryBonus: RECOMMENDED_SNES_INJURY_BONUS,
  fighting: SNES_FIGHT_BONUS_DEFAULT, penaltyTime: 60, fightTime: 300, referees: 2,
}
export const isSnesAmount = (hack: SnesHack): hack is SnesAmount => (SNES_AMOUNTS as SnesHack[]).includes(hack)

// The season's changes to the base ROM's hacks (only what differs).
export interface SeasonHacks {
  choices: Partial<SnesHackChoices>
  amounts: Partial<Record<SnesAmount, number>>
}
export const NO_SEASON_HACKS: SeasonHacks = { choices: {}, amounts: {} }

// The hacks as a season plays them: the base ROM's, with the season's changes.
export function seasonHackState(base: Uint8Array, hacks: SeasonHacks = NO_SEASON_HACKS): SnesHackState & { amounts: Record<SnesAmount, number> } {
  const s = detectSnesHacks(base)
  return {
    ...s,
    choices: { ...s.choices, ...hacks.choices },
    amounts: { ...(s.amounts ?? SNES_AMOUNT_OFF), ...hacks.amounts } as Record<SnesAmount, number>,
  }
}

// The season's changes after setting one hack on or off (and the hacks that go with it), kept to
// what differs from the base ROM.
export function withSeasonHack(base: Uint8Array, hacks: SeasonHacks, hack: SnesHack, on: boolean, amount?: number): SeasonHacks {
  const now = seasonHackState(base, hacks), was = detectSnesHacks(base)
  const choices = withSnesHackChoice(now.choices, hack, on)
  const amounts = { ...now.amounts }
  if (isSnesAmount(hack)) amounts[hack] = on ? amount ?? (now.choices[hack] ? now.amounts[hack] : SNES_AMOUNT_ON[hack]) : SNES_AMOUNT_OFF[hack]
  return trim(was, choices, amounts)
}

// The recommended hacks: ours on, everything else as the base ROM has it.
export function recommendedSeasonHacks(base: Uint8Array): SeasonHacks {
  let h: SeasonHacks = NO_SEASON_HACKS
  for (const hack of RECOMMENDED_SNES_HACKS) {
    const s = seasonHackState(base, h)
    if (!s.choices[hack] && !s.unknown.includes(hack) && !s.notOffered?.[hack]) h = withSeasonHack(base, h, hack, true)
  }
  return h
}

function trim(was: SnesHackState, choices: SnesHackChoices, amounts: Record<SnesAmount, number>): SeasonHacks {
  const out: SeasonHacks = { choices: {}, amounts: {} }
  for (const [k, v] of Object.entries(choices) as [SnesHack, boolean][]) if (was.choices[k] !== v) out.choices[k] = v
  const had = (was.amounts ?? SNES_AMOUNT_OFF) as Record<SnesAmount, number>
  for (const k of SNES_AMOUNTS) if (amounts[k] !== had[k] && (choices[k] || was.choices[k])) out.amounts[k] = amounts[k]
  return out
}

// A game's ROM with the season's changes in (before the app's own: see APP_SNES_HACKS).
export function withSeasonHacks(p: RomProject, hacks: SeasonHacks = NO_SEASON_HACKS): RomProject {
  const choices: Partial<SnesHackChoices> = { ...hacks.choices }
  for (const k of Object.keys(APP_SNES_HACKS) as SnesHack[]) delete choices[k]
  // The hacks a season can't use go off, even where the base ROM has them.
  const has = detectSnesHacks(p.bytes)
  // Ones this ROM can't take (its own code in their place) are left out, so the rest still go in.
  const cant = (k: string) => has.unknown.includes(k as SnesHack) || !!has.notOffered?.[k as SnesHack]
  for (const k of Object.keys(choices) as SnesHack[]) if (cant(k)) delete choices[k]
  for (const k of Object.keys(BLOCKED_SNES_HACKS) as SnesHack[]) {
    if (has.choices[k] && !has.unknown.includes(k)) choices[k] = false; else delete choices[k]
  }
  const amounts = Object.fromEntries(Object.entries(hacks.amounts).filter(([k]) => !(k in BLOCKED_SNES_HACKS) && !(k in APP_SNES_HACKS) && !cant(k)))
  if (!Object.keys(choices).length && !Object.keys(amounts).length) return p
  return applySnesHacks(p, choices, false, amounts)
}
