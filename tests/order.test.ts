import { describe, expect, it } from 'vitest'

import {
  compareNatural,
  sortByLayer,
  sortByName,
  sortByPosition,
  sortItems
} from '../src/lib/order'

type Item = {
  id: string
  name: string
  x: number
  y: number
  height: number
  layerIndex: number
}

function item(id: string, name: string, x: number, y: number, height = 1000, layerIndex = 0): Item {
  return { id, name, x, y, height, layerIndex }
}

describe('sortByPosition', () => {
  it('left to right within a row', () => {
    const out = sortByPosition([item('b', 'B', 200, 0), item('a', 'A', 0, 0)])
    expect(out.map((i) => i.id)).toEqual(['a', 'b'])
  })

  it('top to bottom in a column with the same x', () => {
    const out = sortByPosition([
      item('a', 'A', 0, 0),
      item('b', 'B', 0, 300),
      item('c', 'C', 0, 450)
    ])
    expect(out.map((i) => i.id)).toEqual(['a', 'b', 'c'])
  })

  it('the row tolerance is 50% of the frame height', () => {
    const out = sortByPosition([
      item('c', 'C', 0, 600),
      item('b', 'B', 100, 400),
      item('a', 'A', 300, 0)
    ])
    expect(out.map((i) => i.id)).toEqual(['b', 'a', 'c'])
  })

  it('rows come out top to bottom', () => {
    const out = sortByPosition([
      item('r2l', 'x', 0, 2000, 100),
      item('r1r', 'x', 500, 0, 100),
      item('r1l', 'x', 0, 0, 100),
      item('r2r', 'x', 500, 2000, 100)
    ])
    expect(out.map((i) => i.id)).toEqual(['r1l', 'r1r', 'r2l', 'r2r'])
  })

  it('does not change the original array', () => {
    const input = [item('b', 'B', 200, 0), item('a', 'A', 0, 0)]
    sortByPosition(input)
    expect(input.map((i) => i.id)).toEqual(['b', 'a'])
  })
})

describe('sortByName', () => {
  it('natural sort — 01, 02, 10', () => {
    const out = sortByName([
      item('3', '10 Contact', 0, 0),
      item('1', '01 Cover', 0, 0),
      item('2', '02 About', 0, 0)
    ])
    expect(out.map((i) => i.name)).toEqual(['01 Cover', '02 About', '10 Contact'])
  })

  it('alphabetical without numbers', () => {
    const out = sortByName([item('b', 'beta', 0, 0), item('a', 'alpha', 0, 0)])
    expect(out.map((i) => i.name)).toEqual(['alpha', 'beta'])
  })

  it('sorts equal names by id', () => {
    const out = sortByName([item('b', 'same', 0, 0), item('a', 'same', 0, 0)])
    expect(out.map((i) => i.id)).toEqual(['a', 'b'])
  })
})

describe('compareNatural', () => {
  it('ignores case', () => {
    expect(compareNatural('Cover', 'cover')).toBe(0)
  })

  it('the shorter one first when the prefix is equal', () => {
    expect(compareNatural('Project', 'Project-A')).toBeLessThan(0)
  })

  it('compares runs of digits as numbers', () => {
    expect(compareNatural('p2', 'p10')).toBeLessThan(0)
  })
})

describe('sortByLayer', () => {
  it('from the top of the layers panel', () => {
    const out = sortByLayer([
      item('c', 'C', 0, 0, 100, 2),
      item('a', 'A', 0, 0, 100, 0),
      item('b', 'B', 0, 0, 100, 1)
    ])
    expect(out.map((row) => row.id)).toEqual(['a', 'b', 'c'])
  })

  it('canvas position decides ties, such as when no parent is found', () => {
    const out = sortByLayer([item('b', 'B', 0, 300), item('a', 'A', 0, 0)])
    expect(out.map((row) => row.id)).toEqual(['a', 'b'])
  })
})

describe('sortItems', () => {
  const rows = [
    item('b', '02 B', 200, 0, 100, 1),
    item('a', '01 A', 0, 0, 100, 2),
    item('c', '03 C', 400, 0, 100, 0)
  ]

  it('reversing is separate from the sort key', () => {
    expect(sortItems(rows, 'name').map((row) => row.id)).toEqual(['a', 'b', 'c'])
    expect(sortItems(rows, 'name', true).map((row) => row.id)).toEqual(['c', 'b', 'a'])
  })

  it('does not touch the original array', () => {
    sortItems(rows, 'position', true)
    expect(rows.map((row) => row.id)).toEqual(['b', 'a', 'c'])
  })
})
