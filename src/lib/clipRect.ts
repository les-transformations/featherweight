export type Rect = { x: number; y: number; width: number; height: number }

export const EMPTY_CLIP: Rect = { x: 0, y: 0, width: 0, height: 0 }

export function intersect(a: Rect, b: Rect): Rect | null {
  const x = Math.max(a.x, b.x)
  const y = Math.max(a.y, b.y)
  const right = Math.min(a.x + a.width, b.x + b.width)
  const bottom = Math.min(a.y + a.height, b.y + b.height)
  if (right <= x || bottom <= y) return null
  return { x, y, width: right - x, height: bottom - y }
}

export function visibleFraction(node: Rect, clip: Rect | null): number {
  const area = node.width * node.height
  if (area <= 0) return 1
  if (clip === null) return 1
  const seen = intersect(node, clip)
  if (seen === null) return 0
  return Math.min(1, (seen.width * seen.height) / area)
}

export const OVERFLOW_NOTICE = 0.9
