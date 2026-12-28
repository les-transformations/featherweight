import { JSX, RefObject } from 'preact'
import { useCallback, useEffect, useRef, useState } from 'preact/hooks'

/** Places in rows of `columns`, each this far from the next */
export type Lanes = { columns: number; stepX: number; stepY: number }

export type Reorder = {
  dragging: number | null
  /** For the element of one page */
  handlers: (index: number) => {
    onPointerDown: (event: JSX.TargetedPointerEvent<HTMLElement>) => void
    onPointerMove: (event: JSX.TargetedPointerEvent<HTMLElement>) => void
    onPointerUp: () => void
    onPointerCancel: () => void
  }
  style: (index: number) => string | undefined
}

type Drag = { from: number; to: number; dx: number; dy: number }
type Pointer = {
  from: number
  startX: number
  startY: number
  startScroll: number
  x: number
  y: number
}

const MOVED = 4
const EDGE = 48
const SCROLL_STEP = 14

export function placeOf(index: number, { columns, stepX, stepY }: Lanes): { x: number; y: number } {
  return { x: (index % columns) * stepX, y: Math.floor(index / columns) * stepY }
}

/** The place under a page that is dragged this far from where it was */
export function dropIndex(
  from: number,
  dx: number,
  dy: number,
  count: number,
  lanes: Lanes
): number {
  const { x, y } = placeOf(from, lanes)
  const clamp = (value: number, max: number): number => Math.max(0, Math.min(max, value))
  const column =
    lanes.columns === 1 ? 0 : clamp(Math.round((x + dx) / lanes.stepX), lanes.columns - 1)
  const lastRow = Math.floor((count - 1) / lanes.columns)
  const row = clamp(Math.round((y + dy) / lanes.stepY), lastRow)
  return clamp(row * lanes.columns + column, count - 1)
}

/** Where a page moves to make room */
export function shiftedIndex(index: number, from: number, to: number): number {
  if (index > from && index <= to) return index - 1
  if (index < from && index >= to) return index + 1
  return index
}

/** Dragging pages into order, with the list scrolling along at its edges. A click without a drag is a tap */
export function useReorder({
  count,
  lanes,
  scroller,
  onDrop,
  onTap
}: {
  count: number
  lanes: Lanes
  scroller: RefObject<HTMLElement>
  onDrop: (from: number, to: number) => void
  onTap: (index: number) => void
}): Reorder {
  const [drag, setDrag] = useState<Drag | null>(null)
  const pointer = useRef<Pointer | null>(null)
  const latest = useRef<Drag | null>(null)
  const frame = useRef(0)

  const show = useCallback((next: Drag | null): void => {
    latest.current = next
    setDrag(next)
  }, [])

  const stop = useCallback((): void => {
    pointer.current = null
    cancelAnimationFrame(frame.current)
    show(null)
  }, [show])

  useEffect(() => () => cancelAnimationFrame(frame.current), [])

  function follow(): void {
    const at = pointer.current
    if (at === null) return
    const scrolled = (scroller.current?.scrollTop ?? 0) - at.startScroll
    const dx = lanes.columns === 1 ? 0 : at.x - at.startX
    // Kept inside the list. Otherwise the list would grow along and never stop scrolling
    const { y } = placeOf(at.from, lanes)
    const lowest = placeOf(count - 1, lanes).y - y
    const dy = Math.max(-y, Math.min(lowest, at.y - at.startY + scrolled))
    if (latest.current === null && Math.hypot(at.x - at.startX, dy) < MOVED) return
    show({ from: at.from, to: dropIndex(at.from, dx, dy, count, lanes), dx, dy })
  }

  function scrollAtEdge(): void {
    const at = pointer.current
    const list = scroller.current
    if (at === null || list === null) return
    const { top, bottom } = list.getBoundingClientRect()
    const above = Math.min(1, (top + EDGE - at.y) / EDGE)
    const below = Math.min(1, (at.y - (bottom - EDGE)) / EDGE)
    if (latest.current !== null && (above > 0 || below > 0)) {
      const before = list.scrollTop
      list.scrollTop += Math.round(above > 0 ? -above * SCROLL_STEP : below * SCROLL_STEP)
      if (list.scrollTop !== before) follow()
    }
    frame.current = requestAnimationFrame(scrollAtEdge)
  }

  return {
    dragging: drag?.from ?? null,
    handlers: (index) => ({
      onPointerDown: (event) => {
        // The buttons on a page keep their own clicks
        if (event.button !== 0 || (event.target as Element).closest('[data-own]') !== null) return
        event.currentTarget.setPointerCapture(event.pointerId)
        const { clientX: x, clientY: y } = event
        const startScroll = scroller.current?.scrollTop ?? 0
        pointer.current = { from: index, startX: x, startY: y, startScroll, x, y }
        frame.current = requestAnimationFrame(scrollAtEdge)
      },
      onPointerMove: (event) => {
        if (pointer.current === null) return
        pointer.current.x = event.clientX
        pointer.current.y = event.clientY
        follow()
      },
      onPointerUp: () => {
        if (pointer.current === null) return
        const done = latest.current
        stop()
        if (done === null) onTap(index)
        else if (done.to !== done.from) onDrop(done.from, done.to)
      },
      onPointerCancel: stop
    }),
    style: (index) => {
      if (drag === null) return undefined
      if (index === drag.from) return `transform: translate(${drag.dx}px, ${drag.dy}px)`
      const next = shiftedIndex(index, drag.from, drag.to)
      if (next === index) return undefined
      const [here, there] = [placeOf(index, lanes), placeOf(next, lanes)]
      return `transform: translate(${there.x - here.x}px, ${there.y - here.y}px)`
    }
  }
}
