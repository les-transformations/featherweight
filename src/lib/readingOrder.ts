// Figma groups SVG runs by style, not by reading order: in "See [our site] for details" the two plain
// pieces come first and the link last. Anything that walks the original characters with a
// forward-only cursor has to visit the runs line by line, left to right.

export function inReadingOrder<T extends { x: number; y: number }>(items: readonly T[]): T[] {
  return [...items].sort((a, b) => a.y - b.y || a.x - b.x)
}
