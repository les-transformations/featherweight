import { IconChevronDown16, IconPlus16, IconWarning16 } from '@create-figma-plugin/ui'
import { emit } from '@create-figma-plugin/utilities'
import { Fragment, JSX } from 'preact'
import { useState } from 'preact/hooks'

import { formatReason, t } from '../lib/i18n'
import { PageIssues, PageNotice } from '../lib/pageIssues'
import { Scans } from '../lib/pageScans'
import { uniformSize } from '../lib/preflight'
import { Available, EditorKind, FrameItem, PagesAddHandler, SortMode } from '../lib/types'
import { GridIcon, ListIcon, PagesPicture } from './icons'
import { PageList, PageView, Thumbs } from './PageList'
import { Button, Checkbox, Footer } from './parts'
import { PagesState } from './usePages'

type Props = {
  hidden: boolean
  pages: PagesState
  available: Available | null
  editor: EditorKind
  scans: Scans
  thumbs: Thumbs
  issues: ReadonlyMap<string, PageIssues>
  notices: PageNotice[]
  onNotice: (kind: PageNotice['kind']) => void
  onNext: () => void
}

export function PagesStep(props: Props): JSX.Element {
  const { hidden, pages, available, editor, notices } = props
  const [view, setView] = useState<PageView>('list')

  return (
    <div class="step" hidden={hidden}>
      {pages.all.length === 0 ? (
        <Empty available={available} editor={editor} />
      ) : (
        <Fragment>
          <div class="bring-in">
            <ImportAll available={available} editor={editor} />
            <AddSelected available={available} editor={editor} />
          </div>
          <div class={`list-head list-head-${view}`}>
            <Checkbox
              ticked={
                pages.ticked.length === pages.all.length ? true : pages.ticked.length > 0 && 'some'
              }
              label={t('pages.tickAll')}
              onChange={pages.toggleAll}
            />
            <span class="grow medium">
              {t('pages.count', { ticked: pages.ticked.length, all: pages.all.length })}
            </span>
            <SortMenu pages={pages} />
            <div class="view" role="radiogroup" aria-label={t('view.label')}>
              <ViewButton view="list" current={view} onPick={setView} />
              <ViewButton view="grid" current={view} onPick={setView} />
            </div>
          </div>
          <PageList
            view={view}
            pages={pages}
            scans={props.scans}
            thumbs={props.thumbs}
            issues={props.issues}
          />
          {notices.map((notice) => (
            <Notice key={notice.kind} notice={notice} onAct={() => props.onNotice(notice.kind)} />
          ))}
        </Fragment>
      )}

      <Footer>
        <span class="grow cut soft">{sizeLine(pages)}</span>
        <Button kind="primary" disabled={pages.ticked.length === 0} onClick={props.onNext}>
          {t('app.next')}
        </Button>
      </Footer>
    </div>
  )
}

function sizeLine({ all, ticked }: PagesState): string {
  if (all.length === 0) return t('pages.none')
  if (ticked.length === 0) return t('pages.noneTicked')
  return `${t('pages.many', { count: ticked.length })}, ${sizeOf(ticked)}`
}

function sizeOf(pages: readonly FrameItem[]): string {
  const size = uniformSize(pages)
  if (size === null) return t('pages.mixedSizes')
  const words = t('page.size', size)
  return pages.length === 1 ? words : t('pages.sameSize', { size: words })
}

function Empty({ available, editor }: Pick<Props, 'available' | 'editor'>): JSX.Element {
  return (
    <div class="scroll middle">
      <PagesPicture />
      <div class="middle-text">
        <h1>{t('pages.emptyTitle')}</h1>
        <p>{t(editor === 'slides' ? 'pages.emptySlides' : 'pages.emptyFrames')}</p>
      </div>
      <div class="middle-actions">
        <ImportAll available={available} editor={editor} first />
        <AddSelected available={available} editor={editor} long />
      </div>
    </div>
  )
}

function unitOf(editor: EditorKind): string {
  return t(editor === 'slides' ? 'unit.slide' : 'unit.frame')
}

function ImportAll({
  available,
  editor,
  first
}: Pick<Props, 'available' | 'editor'> & { first?: boolean }): JSX.Element {
  const { total, fresh } = available?.all ?? { total: 0, fresh: 0 }
  const params = { count: total, unit: unitOf(editor) }
  const label =
    total === 0 ? 'pages.importNone' : fresh === 0 ? 'pages.importedAll' : 'pages.importAll'
  return (
    <Button
      kind={first ? 'primary' : 'secondary'}
      icon={<IconPlus16 />}
      wide
      disabled={fresh === 0}
      onClick={() => emit<PagesAddHandler>('pages:add', 'all')}
    >
      {t(label, params)}
    </Button>
  )
}

function AddSelected({
  available,
  editor,
  long
}: Pick<Props, 'available' | 'editor'> & { long?: boolean }): JSX.Element {
  const { fresh } = available?.selection ?? { fresh: 0 }
  const params = { count: fresh, unit: unitOf(editor) }
  return (
    <Button
      icon={<IconPlus16 />}
      wide
      disabled={fresh === 0}
      onClick={() => emit<PagesAddHandler>('pages:add', 'selection')}
    >
      {t(long ? 'pages.addSelectedLong' : 'pages.addSelected', params)}
    </Button>
  )
}

const SORTS: readonly SortMode[] = ['position', 'name', 'layer']

function SortMenu({ pages }: { pages: PagesState }): JSX.Element {
  const [open, setOpen] = useState(false)
  const pick = (act: () => void): void => {
    act()
    setOpen(false)
  }

  return (
    <div class="sort" onKeyDown={(event) => event.key === 'Escape' && setOpen(false)}>
      <button
        type="button"
        class="sort-button"
        aria-haspopup="menu"
        aria-expanded={open}
        title={t('sort.label')}
        onClick={() => setOpen(!open)}
      >
        {t(`sort.${pages.order}`)}
        <IconChevronDown16 />
      </button>
      {open ? (
        <Fragment>
          <div class="behind-menu" onClick={() => setOpen(false)} />
          <div class="menu" role="menu">
            {SORTS.map((mode) => (
              <button
                key={mode}
                type="button"
                role="menuitemradio"
                aria-checked={pages.order === mode}
                onClick={() => pick(() => pages.sort(mode))}
              >
                {t(`sort.${mode}`)}
              </button>
            ))}
            <hr />
            <button
              type="button"
              role="menuitemcheckbox"
              aria-checked={pages.reversed}
              onClick={() => pick(pages.reverse)}
            >
              {t('sort.reverse')}
            </button>
          </div>
        </Fragment>
      ) : null}
    </div>
  )
}

function ViewButton({
  view,
  current,
  onPick
}: {
  view: PageView
  current: PageView
  onPick: (view: PageView) => void
}): JSX.Element {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={view === current}
      aria-label={t(`view.${view}`)}
      title={t(`view.${view}`)}
      onClick={() => onPick(view)}
    >
      {view === 'list' ? <ListIcon /> : <GridIcon />}
    </button>
  )
}

const REASONS_SHOWN = 2

function Notice({ notice, onAct }: { notice: PageNotice; onAct: () => void }): JSX.Element {
  const { head, detail, act } = wordsOf(notice)
  return (
    <div class="notice">
      <IconWarning16 />
      <div class="notice-text">
        <div class="strong cut">{head}</div>
        <div class="cut" title={detail}>
          {detail}
        </div>
      </div>
      <button type="button" class="notice-act medium" onClick={onAct}>
        {act}
      </button>
    </div>
  )
}

function wordsOf(notice: PageNotice): { head: string; detail: string; act: string } {
  switch (notice.kind) {
    case 'textOff':
      return { head: t('notice.textOff'), detail: t('notice.textOffWhy'), act: t('notice.change') }

    case 'fonts': {
      const [family] = notice.families
      const one = notice.families.length === 1
      const where = t('pages.numbers', pageNumbers(notice.pages))
      return {
        head: one
          ? t('notice.fontMissing', { family })
          : t('notice.fontsMissing', { count: notice.families.length }),
        detail: one ? where : `${notice.families.join(', ')} · ${where}`,
        act: t('notice.fix')
      }
    }

    case 'outlined': {
      const shown = notice.reasons
        .slice(0, REASONS_SHOWN)
        .map(({ reason, count }) => `${formatReason(reason)} ×${count}`)
      const rest = notice.reasons.length - REASONS_SHOWN
      if (rest > 0) shown.push(t('notice.moreReasons', { count: rest }))
      return {
        head: t('notice.outlined', { count: notice.count }),
        detail: [t('pages.numbers', pageNumbers(notice.pages)), ...shown].join(' · '),
        act: t('notice.show')
      }
    }
  }
}

const NUMBERS_SHOWN = 4

export function pageNumbers(pages: readonly number[]): {
  count: number
  list: string
  rest: number
} {
  return {
    count: pages.length,
    list: pages.slice(0, NUMBERS_SHOWN).join(', '),
    rest: Math.max(0, pages.length - NUMBERS_SHOWN)
  }
}
