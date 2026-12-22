import { normalizeLoadedDocument, type OpenApiDocument } from './openapi'

export const STORAGE_KEY = 'akyuu:draft'

export interface StorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

export type LoadDraftResult =
  | { status: 'empty' }
  | { status: 'loaded'; doc: OpenApiDocument }
  | { status: 'corrupt'; raw: string; error: string }
  | { status: 'unavailable'; error: string }

export type SaveDraftResult = { ok: true } | { ok: false; error: string }

export function getBrowserStorage(): StorageLike | undefined {
  if (typeof window === 'undefined') return undefined
  try {
    return window.localStorage
  } catch {
    return undefined
  }
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}

export function loadDraftFromStorage(storage: StorageLike | undefined = getBrowserStorage()): LoadDraftResult {
  if (!storage) {
    return { status: 'unavailable', error: 'Browser localStorage is not available.' }
  }

  let raw: string | null
  try {
    raw = storage.getItem(STORAGE_KEY)
  } catch (err) {
    return { status: 'unavailable', error: errorMessage(err) }
  }

  if (raw === null || raw.trim() === '') {
    return { status: 'empty' }
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch (err) {
    return { status: 'corrupt', raw, error: errorMessage(err) }
  }

  const normalized = normalizeLoadedDocument(parsed)
  if (!normalized.ok) {
    return { status: 'corrupt', raw, error: normalized.reason }
  }

  return { status: 'loaded', doc: normalized.doc }
}

export function saveDraftToStorage(
  doc: OpenApiDocument,
  storage: StorageLike | undefined = getBrowserStorage(),
): SaveDraftResult {
  if (!storage) {
    return { ok: false, error: 'Browser localStorage is not available.' }
  }
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(doc))
    return { ok: true }
  } catch (err) {
    return { ok: false, error: errorMessage(err) }
  }
}

export function clearDraftStorage(
  storage: StorageLike | undefined = getBrowserStorage(),
): SaveDraftResult {
  if (!storage) {
    return { ok: false, error: 'Browser localStorage is not available.' }
  }
  try {
    storage.removeItem(STORAGE_KEY)
    return { ok: true }
  } catch (err) {
    return { ok: false, error: errorMessage(err) }
  }
}
