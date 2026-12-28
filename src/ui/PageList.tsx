import { IconClose16, IconWarning16 } from '@create-figma-plugin/ui'
import { emit } from '@create-figma-plugin/utilities'
import { JSX, RefObject } from 'preact'
import { useLayoutEffect, useRef } from 'preact/hooks'

import { formatReason, t } from '../lib/i18n'
import { PageIssues } from '../lib/pageIssues'
import { imageCount, Scans } from '../lib/pageScans'
import { FrameFocusHandler, FrameItem, NodesFocusHandler, PagesRemoveHandler } from '../lib/types'
import { GripIcon } from './icons'
import { Checkbox, IconButton } from './parts'
import { PagesState } from './usePages'
import { usePicture } from './usePicture'
import { Lanes, Reorder, useReorder } from './useReorder'

export type PageView = 'list' | 'grid'
export type Thumbs = ReadonlyMap<string, Uint8Array>

type Props = {
  view: PageView
  pages: PagesState
  scans: Scans
  thumbs: Thumbs
  issues: ReadonlyMap<string, PageIssues>
}

/** Sizes of a row and of a card with the space around it, the same as in styles.css */
const LANES: Record<PageView, Lanes> = {
  list: { columns: 1, stepX: 0, stepY: 54 },
  grid: { columns: 3, stepX: 139, stepY: 161 }
}

export function PageList({ view, pages, scans, thumbs, issues }: Props): JSX.Element {
  const scroller = useScrollAcrossViews(view)
  const reorder = useReorder({
    count: pages.all.length,
    lanes: LANES[view],
    scroller: scroller.element,
    onDrop: (from, to) => pages.move(pages.all[from].id, to),
    onTap: (index) => emit<FrameFocusHandler>('frame:focus', pages.all[index].id)
  })
  const numbers = new Map(pages.ticked.map((page, index) => [page.id, index + 1]))
  const wide = pages.all.some((page) => page.width > page.height)
  const Item = view === 'list' ? Row : Card

  return (
    <div
      ref={scroller.element}
      onScroll={scroller.remember}
      class={`scroll ${view === 'list' ? 'rows' : 'cards'}${wide ? ' rows-wide' : ''}${
        reorder.dragging === null ? '' : ' sorting'
      }`}
    >
      {pages.all.map((page, index) => (
        <Item
          key={page.id}
          page={page}
          index={index}
          number={numbers.get(page.id)}
          meta={metaOf(page, scans)}
          thumb={thumbs.get(page.id)}
          issues={issues.get(page.id)}
          pages={pages}
          reorder={reorder}
        />
      ))}
    </div>
  )
}

/** The other view starts at the pages the user was looking at */
function useScrollAcrossViews(view: PageView): {
  element: RefObject<HTMLDivElement>
  remember: () => void
} {
  const element = useRef<HTMLDivElement>(null)
  const last = useRef({ view, top: 0 })

  useLayoutEffect(() => {
    if (last.current.view === view || element.current === null) return
    const [before, now] = [LANES[last.current.view], LANES[view]]
    const first = Math.round(last.current.top / before.stepY) * before.columns
    element.current.scrollTop = Math.floor(first / now.columns) * now.stepY
    last.current = { view, top: element.current.scrollTop }
  }, [view])

  return {
    element,
    remember: () => {
      last.current.top = element.current?.scrollTop ?? 0
    }
  }
}

function metaOf(page: FrameItem, scans: Scans): string {
  const scan = scans.get(page.id)
  const size = t('page.size', { width: page.width, height: page.height })
  return scan === undefined ? size : `${size} · ${t('page.images', { count: imageCount(scan) })}`
}

type ItemProps = {
  page: FrameItem
  index: number
  /** Its number in the PDF. An unticked page has none */
  number: number | undefined
  meta: string
  thumb: Uint8Array | undefined
  issues: PageIssues | undefined
  pages: PagesState
  reorder: Reorder
}

function Row(props: ItemProps): JSX.Element {
  const { page, index, number, meta, pages, reorder } = props
  return (
    <div
      class={`row${number === undefined ? ' unticked' : ''}${
        reorder.dragging === index ? ' dragged' : ''
      }`}
      style={reorder.style(index)}
      title={t('page.hint')}
      {...reorder.handlers(index)}
    >
      <button
        type="button"
        class="grip"
        aria-label={t('page.move', { name: page.name })}
        onKeyDown={(event) => moveWithKeys(event, 'ArrowUp', 'ArrowDown', props)}
      >
        <GripIcon />
      </button>
      <span data-own>
        <Tick page={page} pages={pages} />
      </span>
      <Picture thumb={props.thumb} />
      <div class="row-text">
        <div class="cut medium">
          {number === undefined ? null : <span class="number">{number}</span>}
          {page.name}
        </div>
        <div class="cut soft">{meta}</div>
      </div>
      <Warning issues={props.issues} />
      <Remove page={page} />
    </div>
  )
}

function Card(props: ItemProps): JSX.Element {
  const { page, index, number, meta, pages, reorder } = props
  return (
    <div
      class={`card${number === undefined ? ' unticked' : ''}${
        reorder.dragging === index ? ' dragged' : ''
      }`}
      style={reorder.style(index)}
      title={t('page.hint')}
      {...reorder.handlers(index)}
    >
      <button
        type="button"
        class="sheet"
        aria-label={t('page.moveCard', { name: page.name })}
        onKeyDown={(event) => moveWithKeys(event, 'ArrowLeft', 'ArrowRight', props)}
      >
        <Picture thumb={props.thumb} />
      </button>
      <span class="card-tick" data-own>
        <Tick page={page} pages={pages} />
      </span>
      <span class="card-corner">
        <Warning issues={props.issues} />
        <Remove page={page} />
      </span>
      <div class="cut medium" title={meta}>
        {number === undefined ? null : <span class="number">{number}</span>}
        {page.name}
      </div>
    </div>
  )
}

function moveWithKeys(
  event: KeyboardEvent,
  back: string,
  on: string,
  { page, index, pages }: ItemProps
): void {
  if (event.key !== back && event.key !== on) return
  event.preventDefault()
  const to = event.key === back ? index - 1 : index + 1
  if (to < 0 || to >= pages.all.length) return
  pages.move(page.id, to)
  // Moving an element takes the focus away from it, and the next key press would go nowhere
  const handle = event.currentTarget as HTMLElement
  requestAnimationFrame(() => handle.focus())
}

function Tick({ page, pages }: { page: FrameItem; pages: PagesState }): JSX.Element {
  return (
    <Checkbox
      ticked={pages.isTicked(page.id)}
      label={t('page.tick', { name: page.name })}
      onChange={() => pages.toggle(page.id)}
    />
  )
}

function Remove({ page }: { page: FrameItem }): JSX.Element {
  return (
    <span class="remove" data-own>
      <IconButton
        label={t('page.remove', { name: page.name })}
        onClick={() => emit<PagesRemoveHandler>('pages:remove', [page.id])}
      >
        <IconClose16 />
      </IconButton>
    </span>
  )
}

export function Picture({ thumb }: { thumb: Uint8Array | undefined }): JSX.Element {
  const url = usePicture(thumb)
  return (
    <span class="picture">{url === null ? null : <img src={url} alt="" draggable={false} />}</span>
  )
}

function Warning({ issues }: { issues: PageIssues | undefined }): JSX.Element | null {
  if (issues === undefined) return null
  const { missing, outlined } = issues
  if (missing.length === 0 && outlined.length === 0) return null

  const reasons = new Set(outlined.map((text) => formatReason(text.reason)))
  const says = [
    ...new Set(missing.map((font) => t('notice.fontMissing', { family: font.family }))),
    ...(outlined.length === 0
      ? []
      : [`${t('notice.outlined', { count: outlined.length })}: ${[...reasons].join(', ')}`])
  ]
  const layers = [
    ...missing.flatMap((font) => font.nodeIds),
    ...outlined.map((text) => text.nodeId)
  ]
  return (
    <span class="page-warning" data-own>
      <IconButton
        label={says.join('\n')}
        onClick={() => emit<NodesFocusHandler>('nodes:focus', [...new Set(layers)])}
      >
        <IconWarning16 />
      </IconButton>
    </span>
  )
}
