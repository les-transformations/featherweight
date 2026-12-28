import { describe, expect, it } from 'vitest'

import { FontStop } from '../src/lib/fontStops'
import { startIssues } from '../src/lib/startStatus'
import { DEFAULT_SETTINGS, FontUsage, Preflight, TextReject } from '../src/lib/types'

function usage(family: string, style: string): FontUsage {
  return {
    family,
    style,
    weight: 400,
    italic: false,
    nodeCount: 1,
    charCount: 10,
    nodeIds: [`${family}-${style}`]
  }
}

function stop(family: string, styles: string[], outlined = false): FontStop {
  return { family, fonts: styles.map((style) => usage(family, style)), why: 'missing', outlined }
}

function reject(nodeId: string, code: TextReject['reason']['code']): TextReject {
  return { nodeId, name: nodeId, reason: { code, params: {} } }
}

function doc(textRejects: TextReject[] = []): Preflight {
  return { frames: [], imageEdges: {}, textRejects }
}

const NEXA = stop('Nexa', ['Heavy', 'Bold'])

describe('startIssues', () => {
  it('an empty list without problems', () => {
    expect(startIssues(DEFAULT_SETTINGS, [], doc())).toEqual([])
  })

  it('claims nothing while still reading (preflight null)', () => {
    expect(startIssues(DEFAULT_SETTINGS, [NEXA], null)).toEqual([])
  })

  it('says only that when everything is outlined', () => {
    const settings = { ...DEFAULT_SETTINGS, embedText: false }
    const issues = startIssues(settings, [NEXA], doc([reject('a', 'reject.stroked')]))
    expect(issues).toEqual([{ kind: 'textOff' }])
  })

  it('keeps the fonts that stop the export apart from the ones the user let go', () => {
    const issues = startIssues(DEFAULT_SETTINGS, [NEXA, stop('Gilroy', ['Bold'], true)], doc())
    expect(issues).toEqual([
      { kind: 'fontsStop', fonts: 2, first: 'Nexa Heavy', rest: 1 },
      { kind: 'fontsOutlined', fonts: 1, first: 'Gilroy Bold', rest: 0 }
    ])
  })

  it('groups equal reasons for text that stays a drawing, most first', () => {
    const issues = startIssues(
      DEFAULT_SETTINGS,
      [],
      doc([
        reject('a', 'reject.effects'),
        reject('b', 'reject.stroked'),
        reject('c', 'reject.stroked')
      ])
    )
    expect(issues).toHaveLength(1)
    expect(issues[0]).toMatchObject({
      kind: 'structural',
      count: 3,
      reasons: [
        { reason: { code: 'reject.stroked' }, count: 2 },
        { reason: { code: 'reject.effects' }, count: 1 }
      ]
    })
  })
})
