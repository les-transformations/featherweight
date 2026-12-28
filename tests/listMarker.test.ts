import { describe, expect, it } from 'vitest'

import { locateRun } from '../src/lib/textLinks'
import {
  INDENT_STEP,
  hasRtlListParagraph,
  isRtlParagraph,
  itemNumbers,
  planMarkers,
  markerInkAnchor,
  markerText,
  startsParagraph
} from '../src/lib/listMarker'

describe('counting paragraphs', () => {
  it('a paragraph starts at the first letter and after each line break', () => {
    const s = '\u3131\n\u3134'
    expect(startsParagraph(s, 0)).toBe(true)
    expect(startsParagraph(s, 2)).toBe(true)
    expect(startsParagraph(s, 1)).toBe(false)
  })
})

describe('numbering', () => {
  it('counts from 1 within a level', () => {
    expect(itemNumbers([1, 1, 1])).toEqual([1, 2, 3])
  })

  it('nested levels count on their own and restart after a shallower one', () => {
    expect(itemNumbers([1, 2, 2, 1, 2])).toEqual([1, 1, 2, 2, 1])
  })

  it('a paragraph that is not a list item breaks the count', () => {
    expect(itemNumbers([1, 1, 0, 1])).toEqual([1, 2, 0, 1])
  })
})

describe('marker text', () => {
  it('numbers include the full stop, bullets are a middle dot', () => {
    expect(markerText('ORDERED', 3)).toBe('3.')
    expect(markerText('UNORDERED', 3)).toBe('•')
  })
})

describe('marker position: measured values', () => {
  it('bullets sit in the middle of the gutter: exactly 0.75 from size 5 to 48', () => {
    for (const [size, textX, center] of [
      [5, 7.5, 3.75],
      [7, 10.5, 5.25],
      [12, 18, 9],
      [24, 36, 18],
      [48, 72, 36]
    ]) {
      const a = markerInkAnchor('UNORDERED', textX, size)
      expect(a.edge).toBe('center')
      expect(a.x).toBeCloseTo(center, 6)
    }
  })

  it('the distance from the text is the same at deeper levels', () => {
    expect(markerInkAnchor('UNORDERED', 36, 12).x).toBeCloseTo(27, 6)
    expect(markerInkAnchor('UNORDERED', 54, 12).x).toBeCloseTo(45, 6)
    expect(markerInkAnchor('UNORDERED', 72, 12).x).toBeCloseTo(63, 6)
  })

  it('measuring from the centre works for every font', () => {
    expect(markerInkAnchor('UNORDERED', 18, 12).x).toBe(9)
  })

  it('half the gutter, not a magic number', () => {
    for (const size of [5, 7, 12, 24, 48]) {
      const gutter = INDENT_STEP * size
      expect(markerInkAnchor('UNORDERED', gutter, size).x).toBeCloseTo(gutter / 2, 6)
    }
  })

  it('numbers align right, so more digits do not push the text', () => {
    const a = markerInkAnchor('ORDERED', 18, 12)
    expect(a.edge).toBe('right')
    expect(a.x).toBeCloseTo(13.2, 1)
    expect(markerInkAnchor('ORDERED', 36, 24).x).toBeCloseTo(26.4, 1)
  })

  it('trusts the SVG, because Figma widens the gutter past ten items', () => {
    expect(markerInkAnchor('ORDERED', 26.11, 12).x).toBeCloseTo(21.3, 1)
  })
})

describe('planMarkers: one per paragraph, not per line', () => {
  const seg = (start: number, end: number, listType: string, indentation = 1) => ({
    start,
    end,
    listType,
    indentation
  })

  it('none on wrapped lines', () => {
    const characters = '\uac00\ub098\ub2e4\ub77c\ub9c8\ubc14\n\uc0ac\uc544\uc790'
    const runs = [
      { text: '\uac00\ub098\ub2e4', x: 18, y: 10, fontSize: 12 },
      { text: '\ub77c\ub9c8\ubc14', x: 18, y: 20, fontSize: 12 },
      { text: '\uc0ac\uc544\uc790', x: 18, y: 30, fontSize: 12 }
    ]
    const plans = planMarkers(characters, [seg(0, 10, 'UNORDERED')], runs, locateRun)
    expect(plans.map((p) => p.runIndex)).toEqual([0, 2])
    expect(plans.every((p) => p.text === '•')).toBe(true)
  })

  it('numbers follow the paragraphs', () => {
    const characters = '\ud558\ub098\n\ub458\n\uc14b'
    const runs = [
      { text: '\ud558\ub098', x: 18, y: 40, fontSize: 12 },
      { text: '\ub458', x: 18, y: 50, fontSize: 12 },
      { text: '\uc14b', x: 18, y: 60, fontSize: 12 }
    ]
    const plans = planMarkers(characters, [seg(0, 8, 'ORDERED')], runs, locateRun)
    expect(plans.map((p) => p.text)).toEqual(['1.', '2.', '3.'])
    expect(plans.every((p) => p.edge === 'right')).toBe(true)
  })

  it('nested levels count on their own', () => {
    const characters = '\ud558\ub098\n\uc548\ud558\ub098\n\ub458'
    const runs = [
      { text: '\ud558\ub098', x: 18, y: 70, fontSize: 12 },
      { text: '\uc548\ud558\ub098', x: 36, y: 80, fontSize: 12 },
      { text: '\ub458', x: 18, y: 90, fontSize: 12 }
    ]
    const segments = [seg(0, 3, 'ORDERED', 1), seg(3, 7, 'ORDERED', 2), seg(7, 9, 'ORDERED', 1)]
    const plans = planMarkers(characters, segments, runs, locateRun)
    expect(plans.map((p) => p.text)).toEqual(['1.', '1.', '2.'])
  })

  it('skips paragraphs that are not list items', () => {
    const characters = '\uc81c\ubaa9\n\ud56d\ubaa9'
    const runs = [
      { text: '\uc81c\ubaa9', x: 0, y: 100, fontSize: 12 },
      { text: '\ud56d\ubaa9', x: 18, y: 110, fontSize: 12 }
    ]
    const segments = [seg(0, 3, 'NONE', 0), seg(3, 5, 'UNORDERED', 1)]
    const plans = planMarkers(characters, segments, runs, locateRun)
    expect(plans.map((p) => p.runIndex)).toEqual([1])
  })

  it('finds paragraphs even when mixed styles reverse the runs', () => {
    const characters = 'Alpha bravo 1\nAlpha bravo 2'
    const runs = [
      { text: 'bravo 1', x: 40, y: 10, fontSize: 12 },
      { text: 'Alpha bravo 2', x: 18, y: 24, fontSize: 12 },
      { text: 'Alpha ', x: 18, y: 10, fontSize: 20 }
    ]
    const plans = planMarkers(characters, [seg(0, 30, 'UNORDERED')], runs, locateRun)
    expect(plans.map((p) => p.runIndex).sort()).toEqual([1, 2])
    expect(plans.find((p) => p.runIndex === 2)?.x).toBe(18 - 0.75 * 20)
  })

  it('marker x is measured from the start of its line', () => {
    const plans = planMarkers(
      '\ud56d\ubaa9',
      [seg(0, 2, 'UNORDERED')],
      [{ text: '\ud56d\ubaa9', x: 18, y: 120, fontSize: 12 }],
      locateRun
    )
    expect(plans[0].edge).toBe('center')
    expect(plans[0].x).toBe(9)
  })
})

describe('right-to-left text', () => {
  it('the first strong character sets the direction (UAX #9)', () => {
    expect(isRtlParagraph('مرحبا بالعالم')).toBe(true)
    expect(isRtlParagraph('שלום עולם')).toBe(true)
    expect(isRtlParagraph('Alpha bravo')).toBe(false)
    expect(isRtlParagraph('\uac00\ub098\ub2e4 ABC')).toBe(false)
    expect(isRtlParagraph('中文 あいう')).toBe(false)
  })

  it('skips digits, punctuation and spaces, which are weak', () => {
    expect(isRtlParagraph('  123 — مرحبا')).toBe(true)
    expect(isRtlParagraph('  123 — Alpha')).toBe(false)
  })

  it('an Arabic word in a left-to-right paragraph does not make it RTL', () => {
    expect(isRtlParagraph('\ubcf4\uace0\uc11c مرحبا \uacb0\uacfc')).toBe(false)
  })

  it('steps back only when a list paragraph is RTL', () => {
    const seg = [{ start: 0, end: 40, listType: 'UNORDERED' }]
    expect(hasRtlListParagraph('\uac00\ub098\ub2e4\nمرحبا', seg)).toBe(true)
    expect(
      hasRtlListParagraph('\uac00\ub098\ub2e4\n\ubcf4\uace0\uc11c مرحبا \uacb0\uacfc', seg)
    ).toBe(false)
    expect(
      hasRtlListParagraph('مرحبا\n\uac00\ub098\ub2e4', [
        { start: 6, end: 40, listType: 'UNORDERED' }
      ])
    ).toBe(false)
  })
})
