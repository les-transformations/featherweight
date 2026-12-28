import { describe, expect, it } from 'vitest'

import { fontKey } from '../src/lib/fontInventory'
import { FontUsage, StoredFont } from '../src/lib/types'
import { FoundFont, ScanResult } from '../src/ui/fontFolder'
import { SaveDeps, saveFoundFonts, scanDetailLines, scanSummary } from '../src/ui/fontScanSave'

const usage = (family: string, style: string): FontUsage => ({
  family,
  style,
  weight: 400,
  italic: false,
  nodeCount: 1,
  charCount: 10,
  nodeIds: ['1:1']
})

const stored = (family: string, style: string): StoredFont => ({
  family,
  style,
  weight: 400,
  italic: false,
  byteLength: 100,
  numGlyphs: 10,
  codePoints: 10,
  fileName: `${family}-${style}.ttf`
})

function found(fileName: string, alternatives = 0): FoundFont {
  return {
    fileName,
    family: 'X',
    subfamily: 'Regular',
    bytes: new Uint8Array([1, 2, 3]),
    probe: { numGlyphs: 10, characterSet: [1, 2] } as unknown as FoundFont['probe'],
    facts: { tables: ['glyf'], axes: [] },
    tier: 0,
    alternatives,
    missingGlyphs: 0
  }
}

function scan(entries: Array<[FontUsage, FoundFont]>, extra: Partial<ScanResult> = {}): ScanResult {
  return {
    found: new Map(entries.map(([font, match]) => [fontKey(font), match])),
    reasons: new Map(),
    unreadable: 0,
    brokenFaces: 0,
    unread: 0,
    memoryCapped: false,
    ...extra
  }
}

function deps(overrides: Partial<SaveDeps> = {}): SaveDeps & { sent: string[] } {
  const sent: string[] = []
  return {
    sent,
    screen: async (match, font) => ({
      ok: true,
      save: { font: stored(font.family, font.style), bytes: match.bytes }
    }),
    save: async (request) => {
      sent.push(fontKey(request.font))
      return { ok: true }
    },
    upsert: (have, font) => [...have, font],
    ...overrides
  }
}

describe('saveFoundFonts', () => {
  it('counts only saves that answer ok, in the order of the answers', async () => {
    const a = usage('A', 'Regular')
    const b = usage('B', 'Regular')
    const d = deps()
    const outcome = await saveFoundFonts(
      scan([
        [a, found('a.ttf')],
        [b, found('b.ttf', 2)]
      ]),
      [a, b],
      [],
      d
    )
    expect(outcome).toMatchObject({ saved: 2, failed: 0, alternatives: 1, lastError: '' })
    expect(outcome.savedKeys).toEqual([fontKey(a), fontKey(b)])
    expect(outcome.failures.size).toBe(0)
    expect(d.sent).toEqual([fontKey(a), fontKey(b)])
  })

  it('counts a failure from main and keeps the reason', async () => {
    const a = usage('A', 'Regular')
    const d = deps({ save: async () => ({ ok: false, error: 'quota exceeded' }) })
    const outcome = await saveFoundFonts(scan([[a, found('a.ttf')]]), [a], [], d)
    expect(outcome).toMatchObject({
      saved: 0,
      failed: 1,
      alternatives: 0,
      lastError: 'quota exceeded'
    })
    expect(outcome.failures.get(fontKey(a))).toMatchObject({
      fileName: 'a.ttf',
      error: 'quota exceeded',
      storage: false
    })
    expect(outcome.failures.get(fontKey(a))?.request?.bytes).toEqual(new Uint8Array([1, 2, 3]))
  })

  it('no answer (timeout) is not a success', async () => {
    const a = usage('A', 'Regular')
    const d = deps({ save: async () => undefined })
    const outcome = await saveFoundFonts(scan([[a, found('a.ttf')]]), [a], [], d)
    expect(outcome.saved).toBe(0)
    expect(outcome.failed).toBe(1)
    expect(outcome.lastError).toBe('No response was received for the save request.')
    expect(outcome.failures.get(fontKey(a))?.request).toBeDefined()
  })

  it('does not send files that fail the check, and keeps the compressed copy when space is short', async () => {
    const a = usage('A', 'Regular')
    const b = usage('B', 'Regular')
    const d = deps({
      screen: async (match, font) =>
        font.family === 'A'
          ? {
              ok: false,
              message: 'storage full',
              storage: true,
              save: { font: stored(font.family, font.style), bytes: match.bytes }
            }
          : { ok: true, save: { font: stored(font.family, font.style), bytes: match.bytes } }
    })
    const outcome = await saveFoundFonts(
      scan([
        [a, found('a.ttf')],
        [b, found('b.ttf')]
      ]),
      [a, b],
      [],
      d
    )
    expect(outcome).toMatchObject({
      saved: 1,
      failed: 1,
      alternatives: 0,
      lastError: 'storage full'
    })
    expect(outcome.savedKeys).toEqual([fontKey(b)])
    expect(outcome.failures.get(fontKey(a))).toMatchObject({ storage: true })
    expect(outcome.failures.get(fontKey(a))?.request).toBeDefined()
    expect(d.sent).toEqual([fontKey(b)])
  })

  it('skips fonts that were not found', async () => {
    const a = usage('A', 'Regular')
    const d = deps()
    const outcome = await saveFoundFonts(scan([]), [a], [], d)
    expect(outcome.saved).toBe(0)
    expect(d.sent).toEqual([])
  })
})

describe('scanDetailLines', () => {
  it('totals per reason, one line each', () => {
    const result = scan([], {
      reasons: new Map([
        [fontKey(usage('A', 'Bold')), 'style-missing'],
        [fontKey(usage('C', 'Regular')), 'family-missing']
      ]),
      unread: 3
    })
    const lines = scanDetailLines(result, {
      saved: 0,
      failed: 0,
      alternatives: 1,
      lastError: '',
      savedKeys: [],
      failures: new Map()
    })
    expect(lines).toHaveLength(4)
    expect(lines[0]).toMatch(/^1 font had multiple matching files/)
    expect(lines[1]).toBe('The required style was not found for 1 font.')
    expect(lines[2]).toBe('1 not in this folder')
    expect(lines[3]).toBe(
      'Scan incomplete: 3 files were not checked because the scan limit was reached.'
    )
    for (const line of lines) expect(line.startsWith(' · ')).toBe(false)
  })
})

describe('scanSummary', () => {
  it('added count first, then the reasons for the rest', () => {
    const result = scan([], {
      reasons: new Map([
        [fontKey(usage('A', 'Bold')), 'style-missing'],
        [fontKey(usage('B', 'Regular')), 'variable-only'],
        [fontKey(usage('C', 'Regular')), 'family-missing']
      ])
    })
    const text = scanSummary(result, {
      saved: 2,
      failed: 1,
      alternatives: 1,
      lastError: 'quota exceeded',
      savedKeys: [],
      failures: new Map()
    })
    expect(text).toContain('Added 2 fonts')
    expect(text).toContain('1 font had multiple matching files')
    expect(text).toContain('Could not save 1 font. Details: quota exceeded')
    expect(text).toContain('The required style was not found for 1 font')
    expect(text).toContain('Only variable files were found for 1 font')
    expect(text).toContain('1 not in this folder')
    expect(text).not.toContain('incomplete')
  })

  it('says "not fully checked" instead of "missing" after unread files, faces or limits', () => {
    const result = scan([], {
      reasons: new Map([[fontKey(usage('C', 'Regular')), 'unchecked']]),
      unreadable: 2,
      brokenFaces: 1,
      unread: 30
    })
    const text = scanSummary(result, {
      saved: 0,
      failed: 0,
      alternatives: 0,
      lastError: '',
      savedKeys: [],
      failures: new Map()
    })
    expect(text).toContain('The scan is incomplete for 1 font.')
    expect(text).toContain(
      'Scan incomplete: Could not read 2 files. Could not read 1 font style in collections. 30 files were not checked because the scan limit was reached.'
    )
    expect(text).not.toContain('not in this folder')
  })
})
