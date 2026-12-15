// School and team grades (Sean 2026-11-25): letters F, E, D, C, B, A, S with an optional + or -,
// kept as 0-100 numbers (F 8, E 22, D 36, C 50, B 64, A 78, S 92; + or - is 5 either way).
export const GRADE_LETTERS = ['F', 'E', 'D', 'C', 'B', 'A', 'S']
const STEP = 14, BASE = 8, TWEAK = 5

export function gradeValue(text: string): number | undefined {
  const m = text.trim().toUpperCase().match(/^([FEDCBAS])([+-]?)$/)
  if (!m) return undefined
  return BASE + STEP * GRADE_LETTERS.indexOf(m[1]) + (m[2] === '+' ? TWEAK : m[2] === '-' ? -TWEAK : 0)
}

export function gradeText(value: number): string {
  const i = Math.max(0, Math.min(6, Math.round((value - BASE) / STEP)))
  const rest = value - (BASE + STEP * i)
  return GRADE_LETTERS[i] + (rest >= TWEAK - 1 ? '+' : rest <= 1 - TWEAK ? '-' : '')
}
// Which letter (0-6), for its colour.
export const gradeStep = (value: number) => Math.max(0, Math.min(6, Math.round((value - BASE) / STEP)))

// A college team's grades (TeamLeagueEntry.school): set by hand, then Tradition and NHL Potential
// move with results once a save begins.
export interface SchoolGrades {
  nhlPotential: number; tradition: number; facilities: number; academics: number
  // Sean 2026-12-02 (recruiting): C where a file doesn't have them.
  campusLifestyle?: number; arenaAtmosphere?: number; nilOpportunities?: number
  // Admissions (Sean 2026-12-02): the school's 25th-percentile SAT (reading + math); recruits need
  // 200 below it. usOnly: a service academy, US players only.
  sat25?: number; usOnly?: boolean
  // How the computer recruits for it (Sean 2026-12-03; recruiting.ts autoPlan). Balanced where unset.
  recruitingStrategy?: RecruitingStrategy
}
export type RecruitingStrategy = 'Big Game Hunter' | 'Balanced' | 'Experience Focused'
export const RECRUITING_STRATEGIES: RecruitingStrategy[] = ['Big Game Hunter', 'Balanced', 'Experience Focused']
export const SCHOOL_GRADE_KEYS = ['nhlPotential', 'tradition', 'facilities', 'campusLifestyle', 'arenaAtmosphere', 'nilOpportunities', 'academics'] as const
export type SchoolGradeKey = typeof SCHOOL_GRADE_KEYS[number]
export const SCHOOL_GRADE_LABELS: Record<SchoolGradeKey, string> = { nhlPotential: 'NHL Potential', tradition: 'Tradition', facilities: 'Facilities', campusLifestyle: 'Campus Lifestyle', arenaAtmosphere: 'Arena Atmosphere', nilOpportunities: 'NIL Opportunities', academics: 'Academics' }
export const schoolGrade = (g: Partial<SchoolGrades> | undefined, k: SchoolGradeKey) => g?.[k] ?? 50
