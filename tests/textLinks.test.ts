import { describe, expect, it } from 'vitest'

import { linkSpansForRun } from '../src/lib/textLinks'
import { TextSegment } from '../src/lib/types'

function segment(start: number, end: number, url: string | null): TextSegment {
  return {
    start,
    end,
    fontName: { family: 'Inter', style: 'Regular' },
    fontSize: 12,
    fills: [{ r: 0, g: 0, b: 0, a: 1 }],
    letterSpacing: { unit: 'PERCENT', value: 0 },
    textDecoration: 'NONE',
    textCase: 'ORIGINAL',
    features: {},
    hyperlink: url === null ? null : { type: 'URL', value: url },
    listType: 'NONE',
    indentation: 0
  }
}

describe('linkSpansForRun', () => {
  const characters = 'See our site for details'

  it('finds the run in the original text and returns only its links', () => {
    const segments = [segment(0, 8, null), segment(8, 12, 'https://x.io'), segment(12, 24, null)]
    const { spans, next } = linkSpansForRun(characters, 0, 'See our site', segments)
    expect(spans).toEqual([{ start: 8, end: 12, url: 'https://x.io' }])
    expect(next).toBe(12)
  })

  it('searches after the cursor, so repeated words match in order', () => {
    const text = 'go go'
    const segments = [segment(0, 2, null), segment(3, 5, 'https://y.io')]
    const first = linkSpansForRun(text, 0, 'go', segments)
    const second = linkSpansForRun(text, first.next, 'go', segments)
    expect(first.spans).toEqual([])
    expect(second.spans).toEqual([{ start: 0, end: 2, url: 'https://y.io' }])
  })

  it('marks links to other layers, which carry an id instead of an address', () => {
    const linked = { ...segment(8, 12, null), hyperlink: { type: 'NODE' as const, value: '4:62' } }
    const segments = [segment(0, 8, null), linked, segment(12, 24, null)]
    expect(linkSpansForRun(characters, 0, 'See our site', segments).spans).toEqual([
      { start: 8, end: 12, url: '4:62', node: true }
    ])
  })

  it('joins segments with the same URL split by weight', () => {
    const segments = [segment(0, 4, 'https://z.io'), segment(4, 8, 'https://z.io')]
    expect(linkSpansForRun(characters, 0, 'See our ', segments).spans).toEqual([
      { start: 0, end: 8, url: 'https://z.io' }
    ])
  })

  it('adds no link and keeps the cursor when the text is not found, such as after a case change', () => {
    const segments = [segment(0, 24, 'https://x.io')]
    expect(linkSpansForRun(characters, 0, 'SEE OUR', segments)).toEqual({ spans: [], next: 0 })
  })

  it('finds a run without joiners in text that has them, with positions that skip them', () => {
    const text = '\uacbd\u2060\ub825\u2060\uc758 \ub9c1\u2060\ud06c'
    const segments = [segment(0, 6, null), segment(6, 9, 'https://w.io')]
    const { spans, next } = linkSpansForRun(text, 0, '\uacbd\ub825\uc758 \ub9c1\ud06c', segments)
    expect(spans).toEqual([{ start: 4, end: 6, url: 'https://w.io' }])
    expect(next).toBe(9)
  })

  it('ignores empty URLs and segments without a link', () => {
    const segments = [segment(0, 24, '')]
    expect(linkSpansForRun(characters, 0, 'See', segments).spans).toEqual([])
  })
})
