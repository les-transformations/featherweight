import { describe, expect, it } from 'vitest'

import { EMPTY_CLIP, intersect, visibleFraction } from '../src/lib/clipRect'

const frame = { x: 0, y: 0, width: 1920, height: 1080 }

describe('intersect', () => {
  it('overlapping rectangles', () => {
    expect(intersect(frame, { x: 960, y: 540, width: 1920, height: 1080 })).toEqual({
      x: 960,
      y: 540,
      width: 960,
      height: 540
    })
  })

  it('touching edges do not count as overlapping', () => {
    expect(intersect(frame, { x: 1920, y: 0, width: 100, height: 100 })).toBeNull()
  })

  it('null when apart', () => {
    expect(intersect(frame, { x: 3000, y: 0, width: 100, height: 100 })).toBeNull()
  })

  it('the inner one when fully inside', () => {
    const inner = { x: 100, y: 100, width: 200, height: 200 }
    expect(intersect(frame, inner)).toEqual(inner)
  })
})

describe('visibleFraction', () => {
  it('1 when fully visible', () => {
    expect(visibleFraction({ x: 10, y: 10, width: 100, height: 100 }, frame)).toBe(1)
  })

  it('nothing is cut without a clip', () => {
    expect(visibleFraction({ x: -5000, y: 0, width: 100, height: 100 }, null)).toBe(1)
  })

  it('an empty clip shows nothing, unlike no clip (null)', () => {
    expect(visibleFraction({ x: -5000, y: 0, width: 100, height: 100 }, EMPTY_CLIP)).toBe(0)
    expect(visibleFraction({ x: 0, y: 0, width: 100, height: 100 }, EMPTY_CLIP)).toBe(0)
  })

  it('0 when fully outside', () => {
    expect(visibleFraction({ x: 4000, y: 0, width: 100, height: 100 }, frame)).toBe(0)
  })

  it('a photo wider than its frame keeps only what the width leaves', () => {
    const wide = { x: -1088, y: 0, width: 4096, height: 1080 }
    expect(visibleFraction(wide, frame)).toBeCloseTo(1920 / 4096, 5)
  })

  it('overflow on both axes gives the area ratio', () => {
    const big = { x: -960, y: -540, width: 3840, height: 2160 }
    expect(visibleFraction(big, frame)).toBeCloseTo((1920 * 1080) / (3840 * 2160), 5)
  })

  it('nothing to measure at zero area, so 1', () => {
    expect(visibleFraction({ x: 0, y: 0, width: 0, height: 100 }, frame)).toBe(1)
  })

  it('a node larger than the clip keeps only the clip area', () => {
    const covering = { x: -100, y: -100, width: 4000, height: 2000 }
    expect(visibleFraction(covering, frame)).toBeCloseTo((1920 * 1080) / (4000 * 2000), 5)
  })
})
