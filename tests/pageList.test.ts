import { describe, expect, it } from 'vitest'

import { arrangePages, FIRST_ARRANGEMENT, movePage } from '../src/lib/pageList'
import { FrameItem } from '../src/lib/types'
import { dropIndex, shiftedIndex } from '../src/ui/useReorder'

function page(id: string, x: number, y = 0, canvas = 0): FrameItem {
  return { id, name: id, width: 595, height: 842, x, y, layerIndex: 0, canvas, version: 1 }
}

const ids = (pages: readonly FrameItem[]): string[] => pages.map((item) => item.id)

describe('arrangePages', () => {
  it('starts in the order of the canvas', () => {
    expect(ids(arrangePages([page('b', 700), page('a', 0)], FIRST_ARRANGEMENT))).toEqual(['a', 'b'])
  })

  it('keeps the pages of one Figma page together', () => {
    const items = [page('second', 0, 0, 1), page('first-b', 700), page('first-a', 0)]
    expect(ids(arrangePages(items, FIRST_ARRANGEMENT))).toEqual(['first-a', 'first-b', 'second'])
  })

  it('puts pages that came later at the end of the order the user made', () => {
    const items = [page('a', 0), page('b', 700), page('c', 1400), page('new', 100)]
    const manual = ['c', 'a', 'b']
    expect(ids(arrangePages(items, { ...FIRST_ARRANGEMENT, manual }))).toEqual([
      'c',
      'a',
      'b',
      'new'
    ])
  })
})

describe('movePage', () => {
  it('moves up, down and never past the ends', () => {
    expect(movePage(['a', 'b', 'c'], 'c', 0)).toEqual(['c', 'a', 'b'])
    expect(movePage(['a', 'b', 'c'], 'a', 1)).toEqual(['b', 'a', 'c'])
    expect(movePage(['a', 'b', 'c'], 'a', 9)).toEqual(['b', 'c', 'a'])
  })

  it('leaves the list alone for an unknown page', () => {
    expect(movePage(['a', 'b'], 'x', 0)).toEqual(['a', 'b'])
  })
})

describe('dragging', () => {
  const list = { columns: 1, stepX: 0, stepY: 54 }
  const grid = { columns: 3, stepX: 139, stepY: 161 }

  it('a list only looks up and down', () => {
    expect(dropIndex(0, 500, 0, 9, list)).toBe(0)
    expect(dropIndex(0, 0, 110, 9, list)).toBe(2)
    expect(dropIndex(8, 0, 9999, 9, list)).toBe(8)
    expect(dropIndex(3, 0, -9999, 9, list)).toBe(0)
  })

  it('a grid goes both ways, and an empty place at the end means the last page', () => {
    expect(dropIndex(0, 139, 0, 8, grid)).toBe(1)
    expect(dropIndex(1, 0, 161, 8, grid)).toBe(4)
    expect(dropIndex(0, 278, 322, 8, grid)).toBe(7)
  })

  it('pages in between make room', () => {
    expect([0, 1, 2, 3, 4].map((index) => shiftedIndex(index, 1, 3))).toEqual([0, 1, 1, 2, 4])
    expect([0, 1, 2, 3, 4].map((index) => shiftedIndex(index, 3, 1))).toEqual([0, 2, 3, 3, 4])
  })
})
