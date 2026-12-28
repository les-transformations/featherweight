import { describe, expect, it } from 'vitest'

import { Contour } from '../src/lib/listNumbers'
import { sameShape } from '../src/lib/sameShape'

const box = (x: number, y: number, width: number, height: number): Contour => [
  [x, y],
  [x + width, y],
  [x + width, y + height],
  [x, y + height]
]
const word = [box(0, 0, 4, 10), box(10, 0, 4, 10), box(20, 0, 4, 10)]

describe('sameShape', () => {
  it('sees past other contours for the same letter, and past half a point', () => {
    const overlapping = [box(0, 0, 4, 6), box(0, 4, 4, 6), word[1], word[2]]
    expect(sameShape(word, overlapping)).toBe(true)
    const shifted = word.map((contour) => contour.map(([x, y]) => [x + 0.5, y] as const))
    expect(sameShape(word, shifted)).toBe(true)
  })

  it('notices one small mark that is missing, extra or somewhere else', () => {
    const dot = box(11, -4, 1.5, 1.5)
    expect(sameShape([...word, dot], word)).toBe(false)
    expect(sameShape(word, [...word, dot])).toBe(false)
    expect(sameShape([...word, dot], [...word, box(1, -4, 1.5, 1.5)])).toBe(false)
  })

  it('notices a line that is wider', () => {
    expect(sameShape(word, [word[0], word[1], box(22, 0, 4, 10)])).toBe(false)
  })

  it('nothing is only the same as nothing', () => {
    expect(sameShape([], [])).toBe(true)
    expect(sameShape(word, [])).toBe(false)
  })
})
