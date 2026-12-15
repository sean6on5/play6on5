// Saved games: named copies of a season (or a season being set up) kept in this browser, and save
// files to download and load again (on this computer or another).
// The season in progress is still saved as it's played (Continue); a saved game is a copy of it at
// that moment, to go back to or keep beside others.
import { saveValue, loadValue, deleteValue } from '../store'
import type { FranchiseSave } from './franchise'

export interface SaveMeta {
  id: string
  name: string
  savedAt: string           // ISO time
  leagueName: string
  team: string              // the person's team: key and name
  teamName: string
  date: string              // the season's date (or '' while setting up)
  season: string            // e.g. 2025-26
  record: string            // e.g. 12-8-2, 26 pts
  setup: boolean            // a season being set up (not begun)
}

const INDEX = 'save-slots'
const slotKey = (id: string) => `save-slot:${id}`

export async function listSaves(): Promise<SaveMeta[]> {
  return ((await loadValue<SaveMeta[]>(INDEX)) ?? []).slice().sort((a, b) => b.savedAt.localeCompare(a.savedAt))
}
export async function writeSave(meta: Omit<SaveMeta, 'id' | 'savedAt'> & { id?: string }, save: FranchiseSave): Promise<SaveMeta> {
  const list = (await loadValue<SaveMeta[]>(INDEX)) ?? []
  const id = meta.id ?? list.find((m) => m.name === meta.name && m.leagueName === meta.leagueName)?.id ?? `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
  const full: SaveMeta = { ...meta, id, savedAt: new Date().toISOString() }
  await saveValue(slotKey(id), structuredClone(save))
  await saveValue(INDEX, [...list.filter((m) => m.id !== id), full])
  return full
}
export async function readSave(id: string): Promise<FranchiseSave | undefined> {
  return loadValue<FranchiseSave>(slotKey(id))
}
export async function deleteSaved(id: string): Promise<void> {
  await deleteValue(slotKey(id))
  await saveValue(INDEX, ((await loadValue<SaveMeta[]>(INDEX)) ?? []).filter((m) => m.id !== id))
}

// ------------------------------------------------------------------ save files
// JSON, with the binary parts (edited pictures and photos) kept: a typed array becomes
// {"$bytes": base64, "$type": name}, and a Map {"$map": entries}.
const FILE = 'NHL94 Franchise saved game'

function toBase64(bytes: Uint8Array): string {
  let s = ''
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(s)
}
function fromBase64(text: string): Uint8Array {
  const s = atob(text), out = new Uint8Array(s.length)
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i)
  return out
}
const TYPED: Record<string, new (b: ArrayBuffer) => ArrayBufferView> = {
  Uint8Array, Uint8ClampedArray, Uint16Array, Int16Array, Uint32Array, Int32Array, Float32Array, Float64Array,
}

// JSON with typed arrays and Maps kept (as above), for any file this app writes.
export function encodeJson(value: unknown, space?: number): string {
  return JSON.stringify(value, function (_k, v) {
    if (ArrayBuffer.isView(v)) {
      const view = v as ArrayBufferView
      return { $type: view.constructor.name, $bytes: toBase64(new Uint8Array(view.buffer, view.byteOffset, view.byteLength)) }
    }
    if (v instanceof Map) return { $map: [...v.entries()] }
    return v
  }, space)
}
export function decodeJson<T>(text: string): T {
  return JSON.parse(text, (_k, v) => {
    if (v && typeof v === 'object' && typeof v.$bytes === 'string') {
      const bytes = fromBase64(v.$bytes)
      const Type = TYPED[v.$type] ?? Uint8Array
      return Type === Uint8Array ? bytes : new Type(bytes.buffer as ArrayBuffer)
    }
    if (v && typeof v === 'object' && Array.isArray(v.$map)) return new Map(v.$map)
    return v
  }) as T
}

export function saveFileText(meta: SaveMeta, save: FranchiseSave): string {
  return JSON.stringify({ file: FILE, version: 1, meta, save }, function (_k, v) {
    if (ArrayBuffer.isView(v)) {
      const view = v as ArrayBufferView
      return { $type: view.constructor.name, $bytes: toBase64(new Uint8Array(view.buffer, view.byteOffset, view.byteLength)) }
    }
    if (v instanceof Map) return { $map: [...v.entries()] }
    return v
  })
}

export function readSaveFile(text: string): { meta: SaveMeta; save: FranchiseSave } {
  let data: { file?: string; meta?: SaveMeta; save?: FranchiseSave }
  try {
    data = JSON.parse(text, (_k, v) => {
      if (v && typeof v === 'object' && typeof v.$bytes === 'string') {
        const bytes = fromBase64(v.$bytes)
        const Type = TYPED[v.$type] ?? Uint8Array
        return Type === Uint8Array ? bytes : new Type(bytes.buffer as ArrayBuffer)
      }
      if (v && typeof v === 'object' && Array.isArray(v.$map)) return new Map(v.$map)
      return v
    })
  } catch { throw new Error('That file is not a saved game (it is not JSON).') }
  // A season downloaded before saved games (Settings › Season, the plain season file).
  if (data && (data as { file?: string }).file === 'NHL94 Franchise save') {
    const save = data as unknown as FranchiseSave
    return { save, meta: { id: '', name: 'Loaded season', savedAt: '', leagueName: save.leagueName, team: save.userTeam, teamName: save.userTeam, date: save.currentDate, season: '', record: '', setup: !!save.setup } }
  }
  if (data?.file !== FILE || !data.save || !data.meta) throw new Error('That file is not a saved game from this app.')
  return { meta: data.meta, save: data.save }
}

export function download(name: string, text: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }))
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 2000)
}
export const fileName = (m: SaveMeta) => `${m.name.replace(/[^A-Za-z0-9 _-]+/g, '').trim().replace(/\s+/g, '_') || 'saved_game'}.nhl94save.json`
