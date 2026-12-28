import { describe, expect, it } from 'vitest'

import { mergeFontUsage } from '../src/lib/fontInventory'
import { FontStop } from '../src/lib/fontStops'
import { issuesOf, pageNotices } from '../src/lib/pageIssues'
import { fontsOf, pagesOfFamilies, preflightOf } from '../src/lib/pageScans'
import { FontUsage, FrameItem, PageScan, TextReject } from '../src/lib/types'

function font(family: string, nodeIds: string[], charCount = 10, size = 12): FontUsage {
  return {
    family,
    style: 'Regular',
    weight: 400,
    italic: false,
    nodeCount: nodeIds.length,
    charCount,
    nodeIds,
    codePoints: [65],
    size
  }
}

function reject(nodeId: string, code: TextReject['reason']['code']): TextReject {
  return { nodeId, name: nodeId, reason: { code } }
}

function scan(id: string, fonts: FontUsage[], textRejects: TextReject[] = []): PageScan {
  return { id, longEdge: 842, images: [], textCount: 1, fonts, textRejects }
}

function page(id: string): FrameItem {
  return { id, name: id, width: 1, height: 1, x: 0, y: 0, layerIndex: 0, canvas: 0, version: 1 }
}

const stop = (family: string, fonts: FontUsage[], outlined = false): FontStop => ({
  family,
  fonts,
  why: 'missing',
  outlined
})

describe('the pages that count', () => {
  const nexa = font('Nexa', ['n1'])
  const scans = new Map([
    ['1', scan('1', [font('Inter', ['a'])], [reject('a2', 'reject.stroked')])],
    ['2', scan('2', [nexa, font('Inter', ['b'])])]
  ])

  it('an unticked page brings in no fonts and no problems', () => {
    expect(fontsOf([page('1')], scans).map((usage) => usage.family)).toEqual(['Inter'])
    expect(preflightOf([page('2')], scans, {})?.textRejects).toEqual([])
  })

  it('knows which pages a font is on, by their place in the PDF', () => {
    expect([...pagesOfFamilies([page('2'), page('1')], scans)]).toEqual([
      ['Nexa', [1]],
      ['Inter', [1, 2]]
    ])
  })

  it('says nothing while a page is still being read', () => {
    expect(preflightOf([page('1'), page('new')], scans, {})).toBeNull()
  })
})

describe('mergeFontUsage', () => {
  it('adds up the same font on several pages', () => {
    const [inter] = mergeFontUsage([
      [font('Inter', ['a', 'b'], 100, 10)],
      [font('Inter', ['c'], 10, 40)]
    ])
    expect(inter).toMatchObject({ nodeCount: 3, charCount: 110, size: 10 })
    expect(inter.nodeIds).toEqual(['a', 'b', 'c'])
  })
})

describe('issuesOf', () => {
  it('a font that is missing, but only where its text would be real', () => {
    const nexa = font('Nexa', ['n1'])
    const stops = [stop('Nexa', [nexa])]
    expect(issuesOf(scan('1', [nexa]), stops).missing).toEqual([nexa])
    const rotated = scan('2', [nexa], [reject('n1', 'reject.rotated')])
    expect(issuesOf(rotated, stops)).toEqual({
      missing: [],
      outlined: [reject('n1', 'reject.rotated')]
    })
  })

  it('counts the text of a font the user chose outlines for', () => {
    const nexa = font('Nexa', ['n1', 'n2'])
    const found = issuesOf(scan('1', [nexa]), [stop('Nexa', [nexa], true)])
    expect(found.missing).toEqual([])
    expect(found.outlined.map((text) => text.nodeId)).toEqual(['n1', 'n2'])
  })
})

describe('pageNotices', () => {
  const none = { missing: [], outlined: [] }

  it('is quiet when nothing is wrong', () => {
    expect(pageNotices(true, [none, none])).toEqual([])
  })

  it('names the pages by their place in the PDF, fonts first', () => {
    const outlined = [
      reject('a', 'reject.effects'),
      reject('b', 'reject.stroked'),
      reject('c', 'reject.stroked')
    ]
    expect(pageNotices(true, [none, { missing: [font('Nexa', ['n1'])], outlined }, none])).toEqual([
      { kind: 'fonts', families: ['Nexa'], pages: [2] },
      {
        kind: 'outlined',
        count: 3,
        reasons: [
          { reason: { code: 'reject.stroked' }, count: 2 },
          { reason: { code: 'reject.effects' }, count: 1 }
        ],
        pages: [2]
      }
    ])
  })

  it('says only that when all text is outlined', () => {
    expect(
      pageNotices(false, [{ missing: [], outlined: [reject('a', 'reject.stroked')] }])
    ).toEqual([{ kind: 'textOff' }])
  })
})
