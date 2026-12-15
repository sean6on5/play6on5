// League set-up files (Sean 2026-11-24): a league as set up — its rules, uniforms and logos,
// alignment, schedule rules, hacks and settings — with the league files it's built on, in one file
// to share. Importing it on the start page loads those league files and opens the set-up.
// Never the ROM: everyone uses their own.
//
// The file (`*.nhl94league`): gzipped JSON (encodeJson, so pictures stay typed arrays),
//   { file: 'NHL94 Franchise league set-up', version: 1, name, made, platform, leagueName,
//     files: { league, structure, schedule?, pictures? },   // each { name, bytes }
//     setup }                                                // a FranchiseSave with setup: true
import { Franchise, type FranchiseSave } from './franchise'
import { encodeJson, decodeJson } from './saves'
import type { League, LeagueFile } from '../league-data'
import type { LeagueStructure } from '../franchise/structure'

export const SETUP_FILE_MARK = 'NHL94 Franchise league set-up'
export interface LeagueSetupFile {
  file: typeof SETUP_FILE_MARK
  version: 1
  name: string
  made: string
  platform: string
  leagueName: string
  files: { league: LeagueFile; structure: LeagueFile; schedule?: LeagueFile; pictures?: LeagueFile[] }
  setup: FranchiseSave
}

// What a set-up is made of: everything but the season played (schedule, results, date, playoffs).
const SETUP_PARTS: (keyof FranchiseSave)[] = [
  'userTeam', 'structure', 'alignment', 'useScheduleFile', 'teamEdits', 'scoreLogos', 'hacks', 'tiedGames',
  'leagueSettings', 'lines', 'goalieOrder', 'newTeams', 'departed', 'expansion', 'conferencePrestige',
]

// The set-up of a season: a set-up as it is; a season begun, its rules on a fresh set-up (so it
// starts again from the first day).
export function setupOf(f: Franchise, league: League, structure: LeagueStructure): FranchiseSave {
  const copy = <T>(v: T): T => (v === undefined ? v : structuredClone(v))
  if (f.save.setup) return copy(f.save)
  const fresh = Franchise.setup(league, copy(f.save.structure ?? structure), f.save.userTeam).save
  const out = fresh as unknown as Record<string, unknown>, from = f.save as unknown as Record<string, unknown>
  for (const k of SETUP_PARTS) if (from[k] !== undefined) out[k] = copy(from[k])
  // The playoffs the season started with stay its settings; nothing else of the season carries over.
  return fresh
}

const gzip = async (text: string) => {
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}
const gunzip = async (bytes: Uint8Array) => {
  const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream('gzip'))
  return new Response(stream).text()
}

export async function setupFileBytes(file: Omit<LeagueSetupFile, 'file' | 'version' | 'made'>): Promise<Uint8Array> {
  const full: LeagueSetupFile = { file: SETUP_FILE_MARK, version: 1, made: new Date().toISOString(), ...file }
  return gzip(encodeJson(full))
}

export async function readSetupFile(bytes: Uint8Array): Promise<LeagueSetupFile> {
  // Gzipped (as exported), or the JSON itself (unzipped by hand).
  const text = bytes[0] === 0x1f && bytes[1] === 0x8b ? await gunzip(bytes) : new TextDecoder().decode(bytes)
  let f: LeagueSetupFile
  try { f = decodeJson<LeagueSetupFile>(text) } catch { throw new Error("This isn't a league set-up file.") }
  if (f?.file !== SETUP_FILE_MARK) throw new Error("This isn't a league set-up file.")
  if (f.version !== 1) throw new Error('This league set-up file is from a newer version of the app.')
  if (!f.files?.league?.bytes || !f.files?.structure?.bytes || !f.setup) throw new Error('This league set-up file is missing its league files.')
  return f
}

// A set-up alone (a preset's default: `{file, version, name, leagueName, setup}`, no league files).
export async function readSetupOnly(bytes: Uint8Array): Promise<FranchiseSave> {
  const text = bytes[0] === 0x1f && bytes[1] === 0x8b ? await gunzip(bytes) : new TextDecoder().decode(bytes)
  const f = decodeJson<Partial<LeagueSetupFile>>(text)
  if (f?.file !== SETUP_FILE_MARK || !f.setup) throw new Error("This isn't a league set-up.")
  return f.setup
}

export const setupFileName = (name: string) => `${name.replace(/[^A-Za-z0-9 _-]+/g, '').trim().replace(/\s+/g, '_') || 'league'}.nhl94league`

export function downloadBytes(name: string, bytes: Uint8Array) {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/octet-stream' }))
  const a = document.createElement('a')
  a.href = url; a.download = name
  document.body.append(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10000)
}
