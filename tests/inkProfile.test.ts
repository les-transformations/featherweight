import { describe, expect, it } from 'vitest'

import { inkDifference } from '../src/lib/inkProfile'
import { Contour } from '../src/lib/listNumbers'

const box = (x: number, y: number, width: number, height: number): Contour => [
  [x, y],
  [x + width, y],
  [x + width, y + height],
  [x, y + height]
]
const turned = (contour: Contour): Contour => [...contour].reverse()

describe('inkDifference', () => {
  it('0 for the same letters, also a little to the side', () => {
    expect(inkDifference([box(0, 0, 10, 20)], [box(0, 0, 10, 20)])).toBe(0)
    expect(inkDifference([box(0, 0, 10, 20)], [box(0.4, 0, 10, 20)])).toBeCloseTo(0)
  })

  it('grows with the weight of the letters', () => {
    expect(inkDifference([box(0, 0, 10, 20)], [box(0, 0, 11, 20)])).toBeCloseTo(1 / 21)
    expect(inkDifference([box(0, 0, 10, 10)], [box(0, 10, 10, 10)])).toBeCloseTo(1)
  })

  it('counts overlapping parts once and leaves holes open', () => {
    const joined = [box(0, 0, 10, 10), box(5, 0, 10, 10)]
    expect(inkDifference([box(0, 0, 15, 10)], joined)).toBeCloseTo(0)
    const ring = [box(0, 0, 10, 10), turned(box(2, 0, 6, 10))]
    expect(inkDifference([box(0, 0, 4, 10)], ring)).toBeCloseTo(0)
  })

  it('null without ink', () => {
    expect(inkDifference([], [])).toBeNull()
  })
})
