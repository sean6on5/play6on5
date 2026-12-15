// Remembers the ROM, the league file and its pictures in this browser (IndexedDB), so
// they don't have to be picked again on every visit. Nothing leaves the computer.
import type { LeagueFile } from './league-data'

export interface Remembered {
  rom?: LeagueFile
  league?: LeagueFile
  pictures?: LeagueFile[]
  structure?: LeagueFile
  schedule?: LeagueFile
}

const DB = 'nhl94-franchise', STORE = 'files'

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1)
    req.onupgradeneeded = () => req.result.createObjectStore(STORE)
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

async function tx<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open()
  return new Promise((resolve, reject) => {
    const req = run(db.transaction(STORE, mode).objectStore(STORE))
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

export async function remember(key: keyof Remembered, value: Remembered[keyof Remembered]): Promise<void> {
  try { await tx('readwrite', (s) => s.put(value, key)) } catch { /* private browsing etc.: just don't remember */ }
}

export async function recall(): Promise<Remembered> {
  try {
    const keys = ['rom', 'league', 'pictures', 'structure', 'schedule'] as const
    const values = await Promise.all(keys.map((k) => tx('readonly', (s) => s.get(k))))
    return Object.fromEntries(keys.map((k, i) => [k, values[i]])) as Remembered
  } catch { return {} }
}

// Any other value (the season in progress).
export async function saveValue(key: string, value: unknown): Promise<void> {
  try { await tx('readwrite', (s) => s.put(value, key)) } catch { /* ignore */ }
}
export async function loadValue<T>(key: string): Promise<T | undefined> {
  try { return (await tx('readonly', (s) => s.get(key))) as T | undefined } catch { return undefined }
}
export async function deleteValue(key: string): Promise<void> {
  try { await tx('readwrite', (s) => s.delete(key)) } catch { /* ignore */ }
}

// The files only; a season in progress is kept.
export async function forget(): Promise<void> {
  try { await Promise.all(['rom', 'league', 'pictures', 'structure', 'schedule'].map((k) => tx('readwrite', (s) => s.delete(k)))) } catch { /* ignore */ }
}
