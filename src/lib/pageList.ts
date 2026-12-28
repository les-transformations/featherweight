import { sortItems } from './order'
import { FrameItem, SortMode } from './types'

export type Arrangement = {
  mode: SortMode
  reversed: boolean
  /** The order the user dragged the pages into. It wins over the sorting until they sort again */
  manual: readonly string[] | null
}

export const FIRST_ARRANGEMENT: Arrangement = { mode: 'position', reversed: false, manual: null }

/** Pages added after the user made their own order go to the end */
export function arrangePages(
  items: readonly FrameItem[],
  { mode, reversed, manual }: Arrangement
): FrameItem[] {
  const sorted = sortItems(items, mode, reversed)
  if (manual === null) return sorted
  const place = new Map(manual.map((id, index) => [id, index]))
  const known = sorted.filter((item) => place.has(item.id))
  known.sort((a, b) => (place.get(a.id) ?? 0) - (place.get(b.id) ?? 0))
  return [...known, ...sorted.filter((item) => !place.has(item.id))]
}

export function movePage(ids: readonly string[], id: string, toIndex: number): string[] {
  const from = ids.indexOf(id)
  if (from === -1) return [...ids]
  const next = ids.filter((other) => other !== id)
  next.splice(Math.max(0, Math.min(next.length, toIndex)), 0, id)
  return next
}
