import { describe, expect, it } from 'vitest'

import { fontKey } from '../src/lib/fontInventory'
import { CLIENT_STORAGE_LIMIT, FontUsage, StoredFont } from '../src/lib/types'
import { ScanResult } from '../src/ui/fontFolder'
import { SaveOutcome, SaveRequest } from '../src/ui/fontScanSave'
import {
  beginRetry,
  buildScanDisplay,
  clearScan,
  countOutcomes,
  failScan,
  finishScan,
  getScanState,
  rowOutcomeFor,
  setScanProgress,
  settleRetry,
  startScan,
  subscribeScanState
} from '../src/ui/fontScanState'

const usage = (family: string): FontUsage => ({
  family,
  style: 'Regular',
  weight: 400,
  italic: false,
  nodeCount: 1,
  charCount: 10,
  nodeIds: ['1:1']
})
const stored = (family: string): StoredFont => ({
  family,
  style: 'Regular',
  weight: 400,
  italic: false,
  byteLength: 100,
  numGlyphs: 10,
  codePoints: 10,
  fileName: `${family}.ttf`
})
const request = (family: string, size: number): SaveRequest => ({
  font: stored(family),
  bytes: new Uint8Array(size)
})
const result = (
  reasons: Array<[string, ScanResult['reasons'] extends Map<string, infer R> ? R : never]>
): ScanResult => ({
  found: new Map(),
  reasons: new Map(reasons),
  unreadable: 0,
  brokenFaces: 0,
  unread: 0,
  memoryCapped: false
})
const outcome = (partial: Partial<SaveOutcome>): SaveOutcome => ({
  saved: 0,
  failed: 0,
  alternatives: 0,
  lastError: '',
  savedKeys: [],
  failures: new Map(),
  ...partial
})

const A = usage('A')
const B = usage('B')
const C = usage('C')
const D = usage('D')
const E = usage('E')

describe('buildScanDisplay', () => {
  it('drops saved ones and records per row what was not added or not found', () => {
    const built = buildScanDisplay(
      result([[fontKey(C), 'family-missing']]),
      outcome({
        saved: 1,
        failed: 3,
        savedKeys: [fontKey(A)],
        failures: new Map([
          [
            fontKey(B),
            { fileName: 'b.ttf', error: 'full', storage: true, request: request('B', 100) }
          ],
          [
            fontKey(D),
            { fileName: 'd.ttf', error: 'main died', storage: false, request: request('D', 100) }
          ],
          [fontKey(E), { fileName: 'e.ttf', error: 'bad', storage: false }]
        ])
      }),
      [A, B, C, D, E],
      ['detail line']
    )
    const { outcomes } = built.display
    expect(outcomes.has(fontKey(A))).toBe(false)
    expect(outcomes.get(fontKey(B))).toEqual({
      kind: 'unsaved',
      fileName: 'b.ttf',
      bytes: 100,
      error: 'full',
      storage: true,
      retry: true
    })
    expect(outcomes.get(fontKey(C))).toEqual({ kind: 'not-found', reason: 'family-missing' })
    expect(outcomes.get(fontKey(D))).toMatchObject({ kind: 'unsaved', storage: false, retry: true })
    expect(outcomes.get(fontKey(E))).toMatchObject({ kind: 'unsaved', retry: false })
    expect(outcomes.get(fontKey(E))).not.toHaveProperty('bytes')
    expect([...built.pending.keys()]).toEqual([fontKey(B), fontKey(D)])
    expect(countOutcomes(outcomes)).toEqual({ unsaved: 3, noRoom: 1, notFound: 1, needBytes: 100 })
    expect(built.display.saved).toBe(1)
    expect(built.display.lines).toEqual(['detail line'])
  })

  it('keeps compressed copies up to the limit, and files over 5MB cannot be retried', () => {
    const built = buildScanDisplay(
      result([]),
      outcome({
        failed: 3,
        failures: new Map([
          [
            fontKey(B),
            { fileName: 'b.ttf', error: 'full', storage: true, request: request('B', 100) }
          ],
          [
            fontKey(D),
            { fileName: 'd.ttf', error: 'full', storage: true, request: request('D', 100) }
          ],
          [
            fontKey(E),
            {
              fileName: 'e.ttf',
              error: 'full',
              storage: true,
              request: request('E', CLIENT_STORAGE_LIMIT + 1)
            }
          ]
        ])
      }),
      [B, D, E],
      [],
      150
    )
    expect(built.display.outcomes.get(fontKey(B))).toMatchObject({ retry: true })
    expect(built.display.outcomes.get(fontKey(D))).toMatchObject({ retry: false })
    expect(built.display.outcomes.get(fontKey(E))).toMatchObject({
      retry: false,
      bytes: CLIENT_STORAGE_LIMIT + 1
    })
    expect([...built.pending.keys()]).toEqual([fontKey(B)])
  })
})

describe('rowOutcomeFor: refresh rules', () => {
  const display = buildScanDisplay(
    result([[fontKey(C), 'style-missing']]),
    outcome({
      failures: new Map([
        [fontKey(B), { fileName: 'b.ttf', error: 'full', storage: true, request: request('B', 10) }]
      ])
    }),
    [B, C],
    []
  ).display

  it('gives the row what the scan found', () => {
    expect(rowOutcomeFor(display, B, { kind: 'missing' })).toMatchObject({ kind: 'unsaved' })
    expect(rowOutcomeFor(display, C, { kind: 'missing' })).toEqual({
      kind: 'not-found',
      reason: 'style-missing'
    })
  })

  it('hides the old result once the row has a file', () => {
    expect(rowOutcomeFor(display, B, { kind: 'uploaded', font: stored('B') })).toBeNull()
    expect(rowOutcomeFor(display, B, { kind: 'catalog' })).toBeNull()
  })

  it('null for fonts the scan did not cover, or without a result', () => {
    expect(rowOutcomeFor(display, A, { kind: 'missing' })).toBeNull()
    expect(rowOutcomeFor(null, B, { kind: 'missing' })).toBeNull()
  })
})

describe('scan state store: kept until closed or the next scan', () => {
  const built = (): ReturnType<typeof buildScanDisplay> =>
    buildScanDisplay(
      result([[fontKey(C), 'family-missing']]),
      outcome({
        saved: 1,
        savedKeys: [fontKey(A)],
        failures: new Map([
          [
            fontKey(B),
            { fileName: 'b.ttf', error: 'full', storage: true, request: request('B', 10) }
          ]
        ])
      }),
      [A, B, C],
      []
    )

  it('a new scan drops the old result and copies, and reports progress', () => {
    const first = built()
    finishScan(first.display, first.pending)
    expect(getScanState().display).toBe(first.display)
    startScan()
    expect(getScanState()).toMatchObject({ progress: { done: 0, total: 0 }, display: null })
    expect(getScanState().pending.size).toBe(0)
    setScanProgress(3, 9)
    expect(getScanState().progress).toEqual({ done: 3, total: 9 })
    clearScan()
  })

  it('a successful retry clears the row result and copy and raises the count', () => {
    const first = built()
    finishScan(first.display, first.pending)
    settleRetry(fontKey(B), null)
    const state = getScanState()
    expect(state.display?.saved).toBe(2)
    expect(state.display?.outcomes.has(fontKey(B))).toBe(false)
    expect(state.pending.has(fontKey(B))).toBe(false)
    expect(state.display?.outcomes.get(fontKey(C))).toEqual({
      kind: 'not-found',
      reason: 'family-missing'
    })
    clearScan()
  })

  it('a failed retry updates the row result and drops the copy when it cannot be retried', () => {
    const first = built()
    finishScan(first.display, first.pending)
    settleRetry(fontKey(B), {
      kind: 'unsaved',
      fileName: 'b.ttf',
      bytes: 10,
      error: 'still full',
      storage: true,
      retry: true
    })
    expect(getScanState().display?.outcomes.get(fontKey(B))).toMatchObject({ error: 'still full' })
    expect(getScanState().pending.has(fontKey(B))).toBe(true)
    settleRetry(fontKey(B), {
      kind: 'unsaved',
      fileName: 'b.ttf',
      error: 'gone',
      storage: false,
      retry: false
    })
    expect(getScanState().pending.has(fontKey(B))).toBe(false)
    clearScan()
    expect(getScanState().display).toBeNull()
  })

  it('subscribers hear every change', () => {
    let calls = 0
    const off = subscribeScanState(() => {
      calls += 1
    })
    startScan()
    clearScan()
    off()
    startScan()
    clearScan()
    expect(calls).toBe(2)
  })
})

describe('retry: double runs and late answers', () => {
  const seed = (): void => {
    const built = buildScanDisplay(
      result([]),
      outcome({
        failures: new Map([
          [
            fontKey(B),
            { fileName: 'b.ttf', error: 'full', storage: true, request: request('B', 10) }
          ]
        ])
      }),
      [B],
      []
    )
    finishScan(built.display, built.pending)
  }

  it('does not start again while running, so one success is never counted twice', () => {
    startScan()
    seed()
    const key = fontKey(B)
    const first = beginRetry(key)
    expect(first).not.toBeNull()
    expect(beginRetry(key)).toBeNull()
    expect(getScanState().retrying.has(key)).toBe(true)
    settleRetry(key, null, first ?? 0)
    expect(getScanState().display?.saved).toBe(1)
    expect(getScanState().retrying.has(key)).toBe(false)
    settleRetry(key, null, first ?? 0)
    expect(getScanState().display?.saved).toBe(1)
    clearScan()
  })

  it('does not start with nothing to add', () => {
    startScan()
    seed()
    expect(beginRetry(fontKey(C))).toBeNull()
    clearScan()
  })

  it('drops the late answer of an earlier retry when a new scan starts', () => {
    startScan()
    seed()
    const key = fontKey(B)
    const stale = beginRetry(key)
    expect(stale).not.toBeNull()
    startScan()
    const built = buildScanDisplay(
      result([]),
      outcome({
        failures: new Map([
          [key, { fileName: 'b2.ttf', error: 'full', storage: true, request: request('B', 20) }]
        ])
      }),
      [B],
      []
    )
    finishScan(built.display, built.pending)
    settleRetry(key, null, stale ?? 0)
    expect(getScanState().pending.has(key)).toBe(true)
    expect(getScanState().display?.saved).toBe(0)
    clearScan()
  })

  it('drops an answer that arrives after the result was closed', () => {
    startScan()
    seed()
    const key = fontKey(B)
    const generation = beginRetry(key)
    clearScan()
    settleRetry(key, null, generation ?? 0)
    expect(getScanState().display).toBeNull()
  })
})

describe('failScan', () => {
  it('keeps the reason when the whole scan fails', () => {
    startScan()
    failScan('The folder scan stopped: boom')
    const state = getScanState()
    expect(state.progress).toBeNull()
    expect(state.display?.lines).toEqual(['The folder scan stopped: boom'])
    expect(state.display?.saved).toBe(0)
    clearScan()
  })
})
