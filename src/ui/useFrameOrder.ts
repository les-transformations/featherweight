import { useCallback, useEffect, useMemo, useState } from 'preact/hooks'

import { sortItems } from '../lib/order'
import { FrameItem, SortMode } from '../lib/types'

export type FrameOrder = {
  sortMode: SortMode
  reversed: boolean
  ordered: FrameItem[]
  visible: FrameItem[]
  excluded: FrameItem[]
  reordered: boolean
  sort: (mode: SortMode) => void
  flip: () => void
  resetManual: () => void
  move: (id: string, direction: -1 | 1) => void
  reorder: (id: string, toIndex: number) => void
  exclude: (id: string) => void
  restore: (id: string) => void
  restoreAll: () => void
}

export function useFrameOrder(items: FrameItem[], selectionSerial: number): FrameOrder {
  const [sortMode, setSortMode] = useState<SortMode>('position')
  const [reversed, setReversed] = useState(false)
  const [excludedIds, setExcludedIds] = useState<string[]>([])
  const [manualOrder, setManualOrder] = useState<string[]>([])

  useEffect(() => {
    setManualOrder([])
    setExcludedIds([])
  }, [selectionSerial])

  const ordered = useMemo(() => {
    const sorted = sortItems(items, sortMode, reversed)
    if (manualOrder.length === 0) return sorted

    const byId = new Map(sorted.map((item) => [item.id, item]))
    const picked = manualOrder
      .map((id) => byId.get(id))
      .filter((item): item is FrameItem => item !== undefined)
    const rest = sorted.filter((item) => !manualOrder.includes(item.id))
    return [...picked, ...rest]
  }, [items, sortMode, reversed, manualOrder])

  const visible = useMemo(
    () => ordered.filter((item) => !excludedIds.includes(item.id)),
    [ordered, excludedIds]
  )
  const excluded = useMemo(
    () => ordered.filter((item) => excludedIds.includes(item.id)),
    [ordered, excludedIds]
  )

  const move = useCallback(
    (id: string, direction: -1 | 1): void => {
      const ids = visible.map((item) => item.id)
      const from = ids.indexOf(id)
      const to = from + direction
      if (from === -1 || to < 0 || to >= ids.length) return
      ;[ids[from], ids[to]] = [ids[to], ids[from]]
      setManualOrder([...ids, ...excludedIds])
    },
    [visible, excludedIds]
  )

  const reorder = useCallback(
    (id: string, toIndex: number): void => {
      const ids = visible.map((item) => item.id)
      const from = ids.indexOf(id)
      if (from === -1 || toIndex === from) return
      ids.splice(from, 1)
      ids.splice(toIndex, 0, id)
      setManualOrder([...ids, ...excludedIds])
    },
    [visible, excludedIds]
  )

  const sort = useCallback((mode: SortMode): void => {
    setSortMode(mode)
    setManualOrder([])
  }, [])

  const exclude = useCallback((id: string): void => {
    setExcludedIds((previous) => [...previous, id])
  }, [])

  const restore = useCallback((id: string): void => {
    setExcludedIds((previous) => previous.filter((other) => other !== id))
  }, [])

  const restoreAll = useCallback((): void => {
    setExcludedIds([])
  }, [])

  const flip = useCallback((): void => {
    setReversed((previous) => !previous)
  }, [])

  const resetManual = useCallback((): void => {
    setManualOrder([])
  }, [])

  return {
    sortMode,
    reversed,
    ordered,
    visible,
    excluded,
    reordered: manualOrder.length > 0,
    sort,
    flip,
    resetManual,
    move,
    reorder,
    exclude,
    restore,
    restoreAll
  }
}
