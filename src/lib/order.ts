import { SortMode } from './types'

export type Positioned = {
  id: string
  name: string
  x: number
  y: number
  height: number
  layerIndex: number
  /** Which page of the Figma file it is on */
  canvas?: number
}

export function sortByPosition<T extends Positioned>(items: readonly T[]): T[] {
  const rest = [...items].sort((a, b) => a.y - b.y || a.x - b.x)
  const out: T[] = []

  while (rest.length > 0) {
    const head = rest.shift() as T
    const tolerance = Math.abs(head.height) * 0.5
    const row: T[] = [head]

    for (let i = rest.length - 1; i >= 0; i -= 1) {
      const candidate = rest[i]
      if (Math.abs(candidate.y - head.y) <= tolerance) {
        row.push(candidate)
        rest.splice(i, 1)
      }
    }

    row.sort((a, b) => a.x - b.x || a.y - b.y)
    out.push(...row)
  }

  return out
}

export function sortByName<T extends Positioned>(items: readonly T[]): T[] {
  return [...items].sort((a, b) => compareNatural(a.name, b.name) || a.id.localeCompare(b.id))
}

export function compareNatural(a: string, b: string): number {
  const ta = tokenize(a)
  const tb = tokenize(b)
  const len = Math.min(ta.length, tb.length)

  for (let i = 0; i < len; i += 1) {
    const x = ta[i]
    const y = tb[i]
    if (typeof x === 'number' && typeof y === 'number') {
      if (x !== y) return x - y
    } else {
      const sx = String(x)
      const sy = String(y)
      const cmp = sx.localeCompare(sy, 'en')
      if (cmp !== 0) return cmp
    }
  }

  return ta.length - tb.length
}

function tokenize(value: string): Array<string | number> {
  const parts = value.match(/\d+|\D+/g)
  if (parts === null) return []
  return parts.map((part) => (/^\d+$/.test(part) ? Number(part) : part.toLowerCase()))
}

export function sortByLayer<T extends Positioned>(items: readonly T[]): T[] {
  return [...items].sort((a, b) => a.layerIndex - b.layerIndex || a.y - b.y || a.x - b.x)
}

export function sortItems<T extends Positioned>(
  items: readonly T[],
  mode: SortMode,
  reversed = false
): T[] {
  const sorted =
    mode === 'name'
      ? sortByName(items)
      : mode === 'layer'
        ? byCanvas(items, sortByLayer)
        : byCanvas(items, sortByPosition)
  return reversed ? sorted.reverse() : sorted
}

/** Places on two pages of a Figma file have nothing to do with each other, so each page is sorted by itself */
function byCanvas<T extends Positioned>(
  items: readonly T[],
  sort: (items: readonly T[]) => T[]
): T[] {
  const canvases = [...new Set(items.map((item) => item.canvas ?? 0))].sort((a, b) => a - b)
  return canvases.flatMap((canvas) => sort(items.filter((item) => (item.canvas ?? 0) === canvas)))
}
