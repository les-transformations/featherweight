import { describe, expect, it } from 'vitest'

import { startIssues } from '../src/lib/startStatus'
import { DEFAULT_SETTINGS, FontUsage, Preflight, StoredFont, TextReject } from '../src/lib/types'

function usage(family: string, style: string, nodeCount = 1): FontUsage {
  const nodeIds = Array.from({ length: nodeCount }, (_, i) => `${family}-${style}-${i}`)
  return { family, style, weight: 400, italic: false, nodeCount, charCount: 10, nodeIds }
}

function stored(family: string, style: string): StoredFont {
  return {
    family,
    style,
    weight: 400,
    italic: false,
    byteLength: 1000,
    numGlyphs: 10,
    codePoints: 10,
    fileName: `${family}.ttf`
  }
}

function reject(nodeId: string, code: TextReject['reason']['code']): TextReject {
  return { nodeId, name: nodeId, reason: { code, params: {} } }
}

function doc(textRejects: TextReject[] = []): Preflight {
  return { frames: [], imageEdges: {}, textRejects }
}

const CATALOG = usage('Pretendard', 'Regular', 12)
const NEXA = usage('Nexa', 'Heavy', 3)

describe('startIssues', () => {
  it('an empty list without problems', () => {
    expect(startIssues(DEFAULT_SETTINGS, [CATALOG], [], doc())).toEqual([])
  })

  it('claims nothing while still reading (preflight null)', () => {
    expect(startIssues(DEFAULT_SETTINGS, [NEXA], [], null)).toEqual([])
  })

  it('says only that when everything is outlined', () => {
    const settings = { ...DEFAULT_SETTINGS, embedText: false }
    const issues = startIssues(settings, [NEXA], [], doc([reject('a', 'reject.stroked')]))
    expect(issues).toEqual([{ kind: 'textOff' }])
  })

  it('counts fonts not found, with their texts and how many download by themselves', () => {
    const issues = startIssues(DEFAULT_SETTINGS, [CATALOG, NEXA], [], doc())
    expect(issues).toEqual([
      { kind: 'fontsMissing', fonts: 1, texts: 3, first: 'Nexa Heavy', rest: 0, auto: 1 }
    ])
  })

  it('counts files whose weight differs from the slot separately', () => {
    const file: StoredFont = {
      ...stored('Nexa', 'Heavy'),
      weight: 900,
      facts: { tables: ['glyf'], axes: [], weightClass: 400, italic: false }
    }
    const issues = startIssues(DEFAULT_SETTINGS, [NEXA], [file], doc())
    expect(issues.map((issue) => issue.kind)).toEqual(['fontFiles'])
    expect(issues[0]).toMatchObject({ count: 1, first: 'Nexa Heavy', mismatch: true })
  })

  it('outlines caused by fonts are not counted again as structural', () => {
    const issues = startIssues(DEFAULT_SETTINGS, [NEXA], [], doc())
    expect(issues.map((issue) => issue.kind)).toEqual(['fontsMissing'])
  })

  it('outlines caused by strokes or effects get their own card', () => {
    const issues = startIssues(
      DEFAULT_SETTINGS,
      [CATALOG, NEXA],
      [],
      doc([reject('x', 'reject.stroked'), reject('y', 'reject.effects')])
    )
    expect(issues.map((issue) => issue.kind)).toEqual(['fontsMissing', 'structural'])
    const structural = issues.find((issue) => issue.kind === 'structural')
    expect(structural).toMatchObject({ count: 2 })
  })

  it('groups equal reasons, most first', () => {
    const issues = startIssues(
      DEFAULT_SETTINGS,
      [CATALOG],
      [],
      doc([
        reject('a', 'reject.stroked'),
        reject('b', 'reject.effects'),
        reject('c', 'reject.stroked')
      ])
    )
    const structural = issues[0]
    expect(structural.kind).toBe('structural')
    if (structural.kind !== 'structural') return
    expect(structural.reasons.map((row) => [row.reason.code, row.count])).toEqual([
      ['reject.stroked', 2],
      ['reject.effects', 1]
    ])
  })
})
