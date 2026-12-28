import { useCallback, useEffect, useMemo, useState } from 'preact/hooks'

import { arrangePages, FIRST_ARRANGEMENT, movePage } from '../lib/pageList'
import { FrameItem, SortMode } from '../lib/types'

export type PagesState = {
  /** Every page of the list, in the order the user sees */
  all: FrameItem[]
  /** The ones that go into the PDF */
  ticked: FrameItem[]
  isTicked: (id: string) => boolean
  /** 'manual' after the user moved a page */
  order: SortMode | 'manual'
  reversed: boolean
  sort: (mode: SortMode) => void
  reverse: () => void
  move: (id: string, toIndex: number) => void
  toggle: (id: string) => void
  toggleAll: () => void
}

export function usePages(items: FrameItem[]): PagesState {
  const [arrangement, setArrangement] = useState(FIRST_ARRANGEMENT)
  const [unticked, setUnticked] = useState<ReadonlySet<string>>(new Set())

  // A page that was removed and comes back starts ticked again
  useEffect(() => {
    const ids = new Set(items.map((item) => item.id))
    setUnticked((previous) => {
      const kept = [...previous].filter((id) => ids.has(id))
      return kept.length === previous.size ? previous : new Set(kept)
    })
  }, [items])

  const all = useMemo(() => arrangePages(items, arrangement), [items, arrangement])
  const ticked = useMemo(() => all.filter((item) => !unticked.has(item.id)), [all, unticked])

  const sort = useCallback((mode: SortMode): void => {
    setArrangement((previous) => ({ ...previous, mode, manual: null }))
  }, [])

  const reverse = useCallback((): void => {
    setArrangement((previous) =>
      previous.manual === null
        ? { ...previous, reversed: !previous.reversed }
        : { ...previous, manual: all.map((item) => item.id).reverse() }
    )
  }, [all])

  const move = useCallback(
    (id: string, toIndex: number): void => {
      const manual = movePage(
        all.map((item) => item.id),
        id,
        toIndex
      )
      setArrangement((previous) => ({ ...previous, manual }))
    },
    [all]
  )

  const toggle = useCallback((id: string): void => {
    setUnticked((previous) => {
      const next = new Set(previous)
      if (!next.delete(id)) next.add(id)
      return next
    })
  }, [])

  const toggleAll = useCallback((): void => {
    setUnticked(ticked.length === all.length ? new Set(all.map((item) => item.id)) : new Set())
  }, [all, ticked])

  return {
    all,
    ticked,
    isTicked: (id) => !unticked.has(id),
    order: arrangement.manual === null ? arrangement.mode : 'manual',
    reversed: arrangement.manual === null && arrangement.reversed,
    sort,
    reverse,
    move,
    toggle,
    toggleAll
  }
}
