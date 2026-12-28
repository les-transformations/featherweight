import {
  IconButton,
  IconClose24,
  IconDragHandle16,
  Muted,
  Text,
  VerticalSpace
} from '@create-figma-plugin/ui'
import { Fragment, JSX } from 'preact'
import { useEffect, useMemo, useRef, useState } from 'preact/hooks'

import { t } from '../lib/i18n'
import { FrameItem } from '../lib/types'

type Props = {
  items: FrameItem[]
  disabled: boolean
  onMove: (id: string, direction: -1 | 1) => void
  onReorder: (id: string, toIndex: number) => void
  onFocus: (id: string) => void
  onExclude: (id: string) => void
}

export const ROW_HEIGHT = 44
const DRAG_THRESHOLD = 4

type DragState = {
  id: string
  fromIndex: number
  toIndex: number
  startY: number
  dy: number
}

export function FrameList({
  items,
  disabled,
  onMove,
  onReorder,
  onFocus,
  onExclude
}: Props): JSX.Element {
  const [drag, setDrag] = useState<DragState | null>(null)
  const dragRef = useRef<DragState | null>(null)
  dragRef.current = drag

  if (items.length === 0) {
    return (
      <div class="emptyState">
        <Text align="center">
          <Muted>{t('frames.empty')}</Muted>
        </Text>
        <VerticalSpace space="extraSmall" />
        <Text align="center">
          <Muted>{t('frames.emptyHint')}</Muted>
        </Text>
      </div>
    )
  }

  function handlePointerDown(event: PointerEvent, id: string, index: number): void {
    if (disabled) return
    ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
    setDrag({ id, fromIndex: index, toIndex: index, startY: event.clientY, dy: 0 })
  }

  function handlePointerMove(event: PointerEvent): void {
    const current = dragRef.current
    if (current === null) return
    const dy = event.clientY - current.startY
    const offset = Math.round(dy / ROW_HEIGHT)
    const toIndex = Math.max(0, Math.min(items.length - 1, current.fromIndex + offset))
    setDrag({ ...current, dy, toIndex })
  }

  function handlePointerUp(): void {
    const current = dragRef.current
    if (current === null) return
    setDrag(null)
    if (Math.abs(current.dy) < DRAG_THRESHOLD) {
      onFocus(current.id)
      return
    }
    if (current.toIndex !== current.fromIndex) onReorder(current.id, current.toIndex)
  }

  function shiftFor(index: number): number {
    if (drag === null || index === drag.fromIndex) return 0
    if (drag.toIndex > drag.fromIndex && index > drag.fromIndex && index <= drag.toIndex) {
      return -ROW_HEIGHT
    }
    if (drag.toIndex < drag.fromIndex && index < drag.fromIndex && index >= drag.toIndex) {
      return ROW_HEIGHT
    }
    return 0
  }

  return (
    <Fragment>
      {items.map((item, index) => (
        <FrameRow
          key={item.id}
          item={item}
          index={index}
          first={index === 0}
          last={index === items.length - 1}
          disabled={disabled}
          dragging={drag?.id === item.id}
          shiftY={drag?.id === item.id ? drag.dy : shiftFor(index)}
          onPointerDown={(event) => handlePointerDown(event, item.id, index)}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onMove={onMove}
          onExclude={onExclude}
        />
      ))}
    </Fragment>
  )
}

function FrameRow({
  item,
  index,
  first,
  last,
  disabled,
  dragging,
  shiftY,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  onMove,
  onExclude
}: {
  item: FrameItem
  index: number
  first: boolean
  last: boolean
  disabled: boolean
  dragging: boolean
  shiftY: number
  onPointerDown: (event: PointerEvent) => void
  onPointerMove: (event: PointerEvent) => void
  onPointerUp: () => void
  onMove: (id: string, direction: -1 | 1) => void
  onExclude: (id: string) => void
}): JSX.Element {
  const url = useThumbUrl(item.thumb)

  return (
    <div
      class={`frameRow${dragging ? ' frameRowDragging' : ''}`}
      style={shiftY === 0 ? undefined : `transform: translateY(${shiftY}px)`}
    >
      <div
        class="frameMain"
        title={t('frames.focus')}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
      >
        <button
          type="button"
          class="frameGrip"
          aria-label={t('frames.moveFor', { name: item.name })}
          title={t('frames.move')}
          disabled={disabled}
          onKeyDown={(event) => {
            if (event.key === 'ArrowUp' && !first) {
              event.preventDefault()
              onMove(item.id, -1)
            }
            if (event.key === 'ArrowDown' && !last) {
              event.preventDefault()
              onMove(item.id, 1)
            }
          }}
        >
          <IconDragHandle16 />
        </button>
        <div class="frameIndex">
          <Text>
            <Muted>{index + 1}</Muted>
          </Text>
        </div>
        {url === null ? (
          <div class="frameThumbEmpty" />
        ) : (
          <img class="frameThumb" src={url} alt="" />
        )}
        <div class="frameMeta">
          <div class="ellipsis">
            <Text>{item.name}</Text>
          </div>
          <div class="frameMetaLine ellipsis">
            <Text>
              <Muted>
                {t('frames.meta', {
                  width: item.width,
                  height: item.height,
                  images: item.imageCount,
                  texts: item.textCount
                })}
              </Muted>
            </Text>
          </div>
        </div>
      </div>
      <div class="frameActions">
        <IconButton
          aria-label={t('frames.excludeFor', { name: item.name })}
          disabled={disabled}
          onClick={() => onExclude(item.id)}
          title={t('frames.exclude')}
        >
          <IconClose24 />
        </IconButton>
      </div>
    </div>
  )
}

export function useThumbUrl(thumb: Uint8Array | undefined): string | null {
  const blob = useMemo(
    () => (thumb === undefined ? null : new Blob([thumb as BlobPart], { type: 'image/png' })),
    [thumb]
  )
  const [url, setUrl] = useState<string | null>(null)

  useEffect(() => {
    if (blob === null) {
      setUrl(null)
      return
    }
    const next = URL.createObjectURL(blob)
    setUrl(next)
    return () => {
      URL.revokeObjectURL(next)
    }
  }, [blob])

  return url
}
