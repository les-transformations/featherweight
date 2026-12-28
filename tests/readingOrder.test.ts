import { describe, expect, it } from 'vitest'

import { arrange } from '../src/lib/readingOrder'

const item = (name: string, left: number, top: number, width: number, height: number) => ({
  name,
  box: { left, top, right: left + width, bottom: top + height }
})
const names = (items: ReturnType<typeof item>[]): string =>
  arrange(items, 'free')
    .map(({ name }) => name)
    .join(' ')

describe('text boxes placed by hand', () => {
  it('finishes the left column before the right one when their paragraphs do not line up', () => {
    const page = [
      item('right-2', 200, 190, 150, 90),
      item('title', 20, 20, 330, 30),
      item('left-1', 20, 70, 150, 100),
      item('right-1', 200, 70, 150, 110),
      item('left-2', 20, 175, 150, 60),
      item('left-3', 20, 240, 150, 40),
      item('footer', 20, 300, 330, 12)
    ]
    expect(names(page)).toBe('title left-1 left-2 left-3 right-1 right-2 footer')
  })

  it('reads a table row by row', () => {
    const cells = [0, 1, 2].flatMap((row) =>
      [0, 1, 2].map((column) => item(`${row}${column}`, column * 120, row * 20, 60, 14))
    )
    expect(names(cells.reverse())).toBe('00 01 02 10 11 12 20 21 22')
  })

  it('a table with a cell of several lines still reads row by row', () => {
    const cells = [
      item('a1', 0, 0, 60, 14),
      item('a2', 120, 0, 60, 44),
      item('b1', 0, 50, 60, 14),
      item('b2', 120, 50, 60, 14)
    ]
    expect(names(cells)).toBe('a1 a2 b1 b2')
  })

  it('lines that touch are still separate lines', () => {
    expect(names([item('second', 0, 12, 90, 14), item('first', 0, 0, 90, 14)])).toBe('first second')
  })

  it('things on top of each other go row by row', () => {
    const card = [
      item('text', 10, 60, 180, 40),
      item('badge', 150, 5, 60, 20),
      item('heading', 10, 0, 160, 65)
    ]
    expect(names(card)).toBe('heading badge text')
  })
})
