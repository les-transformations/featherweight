// Figma groups SVG runs by style, not by reading order: in "See [our site] for details" the two plain
// pieces come first and the link last. Anything that walks the original characters with a
// forward-only cursor has to visit the runs line by line, left to right.

type Box = { left: number; top: number; right: number; bottom: number }

/** Things next to each other left to right, below each other top to bottom, anything else row by row */
export function arrange<T extends { box: Box }>(
  items: readonly T[],
  direction: 'across' | 'down' | 'free'
): T[] {
  const byLeft = (a: T, b: T): number => a.box.left - b.box.left || a.box.top - b.box.top
  const byTop = (a: T, b: T): number => a.box.top - b.box.top || a.box.left - b.box.left
  if (direction === 'across') return [...items].sort(byLeft)
  const sorted = [...items].sort(byTop)
  if (direction === 'down') return sorted

  const rows: T[][] = []
  for (const item of sorted) {
    const row = rows[rows.length - 1]
    const middle = (item.box.top + item.box.bottom) / 2
    if (row !== undefined && middle < row[0].box.bottom) row.push(item)
    else rows.push([item])
  }
  return rows.flatMap((row) => row.sort(byLeft))
}

export function inReadingOrder<T extends { x: number; y: number }>(items: readonly T[]): T[] {
  return [...items].sort((a, b) => a.y - b.y || a.x - b.x)
}
