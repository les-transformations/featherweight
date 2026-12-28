import {
  IconCheck16,
  IconImage16,
  IconText16,
  IconWarning16,
  IconVisible16
} from '@create-figma-plugin/ui'
import { emit } from '@create-figma-plugin/utilities'
import { Fragment, JSX } from 'preact'

import { formatBytes } from '../lib/fontStore'
import { formatReason, t } from '../lib/i18n'
import { groupReasons, unifyMissingGlyphs } from '../lib/preflight'
import { CloseHandler, ExportProblem, FrameItem, NodesFocusHandler, Progress } from '../lib/types'
import { Picture, Thumbs } from './PageList'
import { Button, Footer, Line, ReasonRow } from './parts'
import { ExportReport } from './useExport'

export type DoneLine = 'text' | 'images'

export function Working({
  progress,
  pages,
  thumbs,
  onCancel
}: {
  progress: Progress | null
  /** The pages of this export, in their order */
  pages: readonly FrameItem[]
  thumbs: Thumbs
  onCancel: () => void
}): JSX.Element {
  const number = progress?.page
  const page = pages[(number ?? 1) - 1]
  const share = progress === null || progress.total === 0 ? 0 : progress.current / progress.total
  const label = progress?.label ?? t('progress.prepare')

  return (
    <div class="step">
      <div class="scroll middle working">
        <Picture thumb={thumbs.get(page?.id ?? '')} />
        <div class="middle-text">
          <h1>
            {number === undefined
              ? label
              : t('progress.pageOf', { page: number, pages: pages.length })}
          </h1>
          <p class="cut">{number === undefined ? '\u00a0' : (page?.name ?? '\u00a0')}</p>
        </div>
        <div
          class="progress"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(share * 100)}
        >
          <div style={`width: ${share * 100}%`} />
        </div>
        <p class="soft">{number === undefined ? '\u00a0' : label}</p>
      </div>
      <Footer>
        <span class="grow cut soft">{t('progress.keepOpen')}</span>
        <Button onClick={onCancel}>{t('app.cancel')}</Button>
      </Footer>
    </div>
  )
}

export function Stopped({
  problem,
  onBack,
  onRetry
}: {
  problem: ExportProblem
  onBack: () => void
  onRetry: () => void
}): JSX.Element {
  return (
    <div class="step">
      <div class="scroll middle">
        <span class="stopped-sign">
          <IconWarning16 />
        </span>
        <div class="middle-text">
          <h1>{t('stopped.title')}</h1>
          <p>{problem.message}</p>
          {problem.detail === undefined ? null : <p class="stopped-detail">{problem.detail}</p>}
        </div>
      </div>
      <Footer>
        <Button kind="quiet" onClick={onBack}>
          {t('app.backToSettings')}
        </Button>
        <span class="grow" />
        <Button kind="primary" onClick={onRetry}>
          {t('app.retry')}
        </Button>
      </Footer>
    </div>
  )
}

export function Done({
  report,
  firstPage,
  open,
  onToggle,
  onRead,
  onBack,
  onAgain
}: {
  report: ExportReport
  firstPage: Uint8Array | undefined
  open: ReadonlySet<DoneLine>
  onToggle: (line: DoneLine) => void
  onRead: () => void
  onBack: () => void
  onAgain: () => void
}): JSX.Element {
  const texts = report.textDrawn + report.fallbacks.length
  const line = (id: DoneLine): { open: boolean; onClick: () => void } => ({
    open: open.has(id),
    onClick: () => onToggle(id)
  })

  return (
    <div class="step">
      <div class="scroll body done">
        <div class="file">
          <Picture thumb={firstPage} />
          <h1>
            <span class="good">
              <IconCheck16 />
            </span>
            <span class="cut" title={report.fileName}>
              {report.fileName}
            </span>
          </h1>
          <p class="soft">
            {t('done.saved', {
              size: formatBytes(report.byteLength),
              pages: report.pageCount,
              seconds: Math.max(1, Math.round(report.elapsedMs / 1000))
            })}
          </p>
          <TargetResult report={report} />
        </div>

        <div class="lines">
          {texts === 0 ? null : (
            <Line
              icon={<IconText16 />}
              title={t('done.text')}
              summary={t('done.textCount', {
                real: report.textDrawn,
                outlined: report.fallbacks.length
              })}
              warn={report.fallbacks.length > 0}
              {...line('text')}
            >
              <TextResult report={report} />
            </Line>
          )}
          {report.images.count === 0 && report.imageWarnings.length === 0 ? null : (
            <Line
              icon={<IconImage16 />}
              title={t('images.title')}
              summary={
                report.imageWarnings.length > 0
                  ? t('done.imagesTrouble', { count: report.imageWarnings.length })
                  : t('done.imagesCount', {
                      count: report.imagesProcessed,
                      total: report.images.count
                    })
              }
              warn={report.imageWarnings.length > 0}
              {...line('images')}
            >
              <ImagesResult report={report} />
            </Line>
          )}
          {report.extractable.length === 0 ? null : (
            <Line icon={<IconVisible16 />} title={t('done.read')} onClick={onRead} />
          )}
        </div>
      </div>
      <Footer>
        <Button kind="quiet" onClick={onBack}>
          {t('app.backToSettings')}
        </Button>
        <span class="grow" />
        <Button onClick={onAgain}>{t('app.exportAgain')}</Button>
        <Button kind="primary" onClick={() => emit<CloseHandler>('close')}>
          {t('app.done')}
        </Button>
      </Footer>
    </div>
  )
}

function Reasons({
  items
}: {
  items: ReadonlyArray<{ reason: string; id: string }>
}): JSX.Element | null {
  if (items.length === 0) return null
  return (
    <div class="reasons">
      {groupReasons(items).map((group) => (
        <ReasonRow
          key={group.reason}
          reason={group.reason}
          count={group.count}
          onClick={() => emit<NodesFocusHandler>('nodes:focus', group.ids)}
        />
      ))}
    </div>
  )
}

function TextResult({ report }: { report: ExportReport }): JSX.Element {
  const { textDrawn, fallbacks, substitutions, outlines, textEmbedded } = report
  return (
    <>
      <p class="note">
        {textDrawn === 0 ? null : t('done.textReal', { count: textDrawn })}{' '}
        {fallbacks.length === 0 ? null : t('done.textOutlined', { count: fallbacks.length })}
      </p>
      <Reasons
        items={unifyMissingGlyphs(fallbacks).map((item) => ({
          reason: formatReason(item.reason),
          id: item.nodeId
        }))}
      />
      {substitutions.map((item) => (
        <p key={item.family} class="note">
          {t('done.substituted', {
            count: item.chars.length,
            chars: item.chars.map(charName).join(', '),
            family: item.family
          })}
        </p>
      ))}
      {textEmbedded && fallbacks.length === 0 && outlines.fonts > 0 ? (
        <p class="note warn">{t('done.leak')}</p>
      ) : null}
    </>
  )
}

function ImagesResult({ report }: { report: ExportReport }): JSX.Element {
  const kept = Math.max(0, report.images.count - report.imagesProcessed)
  const share =
    report.byteLength === 0 ? 0 : Math.round((report.images.bytes / report.byteLength) * 100)
  const says = [
    ...(report.imagesCropped === 0 ? [] : [t('done.trimmed', { count: report.imagesCropped })]),
    ...(report.imagesRecovered === 0
      ? []
      : [t('done.untrimmed', { count: report.imagesRecovered })]),
    ...(kept === 0 ? [] : [t('done.imagesKept', { count: kept })]),
    t('done.imageShare', { size: formatBytes(report.images.bytes), percent: share })
  ]
  return (
    <>
      <p class="note">{says.join(' ')}</p>
      <Reasons
        items={report.imageWarnings.map((item) => ({
          reason: formatReason(item.reason),
          id: item.nodeId
        }))}
      />
    </>
  )
}

function TargetResult({ report }: { report: ExportReport }): JSX.Element | null {
  const { fit, byteLength } = report
  if (fit === null) return null
  const missed =
    fit.outcome === 'unreachable' || fit.outcome === 'missed' || byteLength > fit.targetBytes
  const target = formatBytes(fit.targetBytes)
  return (
    <Fragment>
      <p class={missed ? 'warn' : 'good'}>
        {fit.outcome === 'unreachable'
          ? t('done.targetUnreachable', {
              target,
              floor: formatBytes(Math.max(fit.predictedBytes, byteLength))
            })
          : missed
            ? t('done.targetMissed', { target })
            : t('done.targetMet', { target })}
      </p>
      {fit.profile === undefined ? null : (
        <p class="soft">
          {t('done.targetSettings', {
            scale: fit.profile.multiplier,
            max: fit.profile.maxEdge,
            quality: Math.round(fit.profile.quality * 100)
          })}
        </p>
      )}
    </Fragment>
  )
}

function charName(char: string): string {
  const code = char.codePointAt(0) ?? 0
  if (code === 0x2009) return t('char.thinSpace')
  if (code === 0x202f) return t('char.narrowNbsp')
  if (code === 0x00a0) return t('char.nbsp')
  return char
}
