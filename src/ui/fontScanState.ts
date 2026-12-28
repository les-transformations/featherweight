import { useEffect, useState } from 'preact/hooks'

import { fontKey } from '../lib/fontInventory'
import { FontAvailability } from '../lib/fontStatus'
import { CLIENT_STORAGE_LIMIT, FontUsage } from '../lib/types'
import { ScanReason, ScanResult } from './fontFolder'
import { SaveOutcome, SaveRequest } from './fontScanSave'

export type RowOutcome =
  | {
      kind: 'unsaved'
      fileName: string
      bytes?: number
      error: string
      storage: boolean
      retry: boolean
    }
  | { kind: 'not-found'; reason: ScanReason }

export type ScanDisplay = {
  saved: number
  alternatives: number
  lines: string[]
  outcomes: Map<string, RowOutcome>
}

export type ScanState = {
  progress: { done: number; total: number } | null
  display: ScanDisplay | null
  pending: Map<string, SaveRequest>
  retrying: ReadonlySet<string>
  generation: number
}

export const PENDING_BYTES_CAP = 32 * 1024 * 1024

export function buildScanDisplay(
  result: ScanResult,
  outcome: SaveOutcome,
  missing: readonly FontUsage[],
  lines: string[],
  cap = PENDING_BYTES_CAP
): { display: ScanDisplay; pending: Map<string, SaveRequest> } {
  const outcomes = new Map<string, RowOutcome>()
  const pending = new Map<string, SaveRequest>()
  let retained = 0
  for (const font of missing) {
    const key = fontKey(font)
    if (outcome.savedKeys.includes(key)) continue
    const failure = outcome.failures.get(key)
    if (failure !== undefined) {
      const request = failure.request
      let retry = false
      if (
        request !== undefined &&
        request.bytes.length <= CLIENT_STORAGE_LIMIT &&
        retained + request.bytes.length <= cap
      ) {
        pending.set(key, request)
        retained += request.bytes.length
        retry = true
      }
      outcomes.set(key, {
        kind: 'unsaved',
        fileName: failure.fileName,
        ...(request === undefined ? {} : { bytes: request.bytes.length }),
        error: failure.error,
        storage: failure.storage,
        retry
      })
      continue
    }
    const reason = result.reasons.get(key)
    if (reason !== undefined) outcomes.set(key, { kind: 'not-found', reason })
  }
  return {
    display: { saved: outcome.saved, alternatives: outcome.alternatives, lines, outcomes },
    pending
  }
}

export type OutcomeCounts = {
  unsaved: number
  noRoom: number
  notFound: number
  needBytes: number
}

export function countOutcomes(outcomes: ReadonlyMap<string, RowOutcome>): OutcomeCounts {
  const counts: OutcomeCounts = { unsaved: 0, noRoom: 0, notFound: 0, needBytes: 0 }
  for (const outcome of outcomes.values()) {
    if (outcome.kind === 'not-found') {
      counts.notFound += 1
      continue
    }
    counts.unsaved += 1
    if (outcome.storage) {
      counts.noRoom += 1
      counts.needBytes += outcome.bytes ?? 0
    }
  }
  return counts
}

export function rowOutcomeFor(
  display: ScanDisplay | null,
  font: FontUsage,
  state: FontAvailability
): RowOutcome | null {
  if (display === null || state.kind !== 'missing') return null
  return display.outcomes.get(fontKey(font)) ?? null
}

type Listener = () => void

const empty = (): ScanState => ({
  progress: null,
  display: null,
  pending: new Map(),
  retrying: new Set(),
  generation: 0
})
let state: ScanState = empty()
const listeners = new Set<Listener>()

function set(next: ScanState): void {
  state = next
  for (const listener of listeners) listener()
}

export function getScanState(): ScanState {
  return state
}

export function subscribeScanState(listener: Listener): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function startScan(): void {
  set({
    progress: { done: 0, total: 0 },
    display: null,
    pending: new Map(),
    retrying: new Set(),
    generation: state.generation + 1
  })
}

export function setScanProgress(done: number, total: number): void {
  set({ ...state, progress: { done, total } })
}

export function finishScan(display: ScanDisplay, pending: Map<string, SaveRequest>): void {
  set({ ...state, progress: null, display, pending })
}

export function abortScan(): void {
  set({ ...state, progress: null })
}

export function clearScan(): void {
  set({ ...empty(), generation: state.generation + 1 })
}

export function beginRetry(key: string): number | null {
  if (!state.pending.has(key) || state.retrying.has(key)) return null
  const retrying = new Set(state.retrying)
  retrying.add(key)
  set({ ...state, retrying })
  return state.generation
}

export function settleRetry(key: string, outcome: RowOutcome | null, generation?: number): void {
  if (generation !== undefined && generation !== state.generation) return
  if (!state.retrying.has(key) && generation !== undefined) return
  const retrying = new Set(state.retrying)
  retrying.delete(key)
  if (state.display === null) {
    set({ ...state, retrying })
    return
  }
  const outcomes = new Map(state.display.outcomes)
  const pending = new Map(state.pending)
  let saved = state.display.saved
  if (outcome === null) {
    outcomes.delete(key)
    pending.delete(key)
    saved += 1
  } else {
    outcomes.set(key, outcome)
    if (outcome.kind !== 'unsaved' || !outcome.retry) pending.delete(key)
  }
  set({ ...state, display: { ...state.display, saved, outcomes }, pending, retrying })
}

export function failScan(message: string): void {
  set({
    ...state,
    progress: null,
    display: {
      saved: 0,
      alternatives: 0,
      lines: [message],
      outcomes: state.display?.outcomes ?? new Map()
    }
  })
}

export function useFontScanState(): ScanState {
  const [snapshot, setSnapshot] = useState(state)
  useEffect(() => {
    setSnapshot(state)
    return subscribeScanState(() => setSnapshot(state))
  }, [])
  return snapshot
}
