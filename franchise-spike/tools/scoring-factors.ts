// Makes src/franchise/scoring-factors.ts from Sean's season-by-season CSV (2026-11-27):
//   tsx tools/scoring-factors.ts [tools/data/league-scoring-factors.csv]
// Columns: Season,League,Goals,Shots,Save Percentage (per team per game).
import fs from 'node:fs'
const [file = 'tools/data/league-scoring-factors.csv'] = process.argv.slice(2)
const rows = fs.readFileSync(file, 'utf8').replace(/^﻿/, '').split(/\r?\n/).slice(1).filter((l) => l.trim()).map((l) => l.split(',').map((s) => s.trim()))
const out: Record<string, Record<string, [number, number | null, number | null]>> = {}
for (const [season, league, g, s, sv] of rows) {
  (out[league] ??= {})[season] = [Number(g), s ? Number(s) : null, sv ? Number(sv) : null]
}
fs.writeFileSync('src/franchise/scoring-factors.ts', `// Simmed scoring by league and season (Sean's "League Scoring Factors" CSV, 2026-11-27; made by
// tools/scoring-factors.ts): goals, shots and save percentage per team per game. null: not known.
export const SCORING_FACTORS: Record<string, Record<string, [number, number | null, number | null]>> = ${JSON.stringify(out)}
`)
console.log(Object.entries(out).map(([k, v]) => `${k}: ${Object.keys(v).length}`).join(', '))
