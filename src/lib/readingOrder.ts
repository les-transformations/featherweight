// Figma groups SVG runs by style, not by reading order: in "See [our site] for details" the two plain
// pieces come first and the link last. Anything that walks the original characters with a
// forward-only cursor has to visit the runs line by line, left to right.

type Box = { left: number; top: number; right: number; bottom: number }

/** Things next to each other left to right, below each other top to bottom, anything else by the gaps between them */
export function arrange<T extends { box: Box }>(
  items: readonly T[],
  direction: 'across' | 'down' | 'free'
): T[] {
  const byLeft = (a: T, b: T): number => a.box.left - b.box.left || a.box.top - b.box.top
  const byTop = (a: T, b: T): number => a.box.top - b.box.top || a.box.left - b.box.left
  if (direction === 'across') return [...items].sort(byLeft)
  if (direction === 'down') return [...items].sort(byTop)

  const freely = (own: readonly T[]): T[] => {
    if (own.length < 2) return [...own]
    for (const [from, to] of [
      ['top', 'bottom'],
      ['left', 'right']
    ] as const) {
      const parts = apart(own, from, to)
      if (parts.length > 1) return parts.flatMap(freely)
    }
    // Everything overlaps: a row is whatever reaches down to the middle of the next thing
    const rows: T[][] = []
    for (const item of [...own].sort(byTop)) {
      const row = rows[rows.length - 1]
      const middle = (item.box.top + item.box.bottom) / 2
      if (row !== undefined && middle < row[0].box.bottom) row.push(item)
      else rows.push([item])
    }
    return rows.flatMap((row) => row.sort(byLeft))
  }
  return freely(items)
}

/** Boxes of lines set close together may overlap a little, in points and as a share of the smaller one */
const OVERLAP = 2
const OVERLAP_SHARE = 0.2

/**
 * Splits things where a clear gap runs all the way across. Looked for between rows first and between
 * columns next, so a table reads row by row and columns of running text read one after the other.
 */
function apart<T extends { box: Box }>(
  items: readonly T[],
  from: 'top' | 'left',
  to: 'bottom' | 'right'
): T[][] {
  const out: Array<{ items: T[]; end: number; size: number }> = []
  for (const item of [...items].sort((a, b) => a.box[from] - b.box[from])) {
    const size = item.box[to] - item.box[from]
    const last = out[out.length - 1]
    if (
      last !== undefined &&
      item.box[from] < last.end - Math.min(OVERLAP, OVERLAP_SHARE * Math.min(size, last.size))
    ) {
      last.items.push(item)
      last.end = Math.max(last.end, item.box[to])
      last.size = Math.max(last.size, size)
    } else {
      out.push({ items: [item], end: Math.max(last?.end ?? -Infinity, item.box[to]), size })
    }
  }
  return out.map((part) => part.items)
}

export function inReadingOrder<T extends { x: number; y: number }>(items: readonly T[]): T[] {
  return [...items].sort((a, b) => a.y - b.y || a.x - b.x)
}
