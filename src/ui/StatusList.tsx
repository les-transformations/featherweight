import { IconCheck16, IconWarning16, Muted, Text } from '@create-figma-plugin/ui'
import { Fragment, JSX } from 'preact'

import { fontReadiness } from '../lib/fontStatus'
import { formatReason, t } from '../lib/i18n'
import { forecastImages, uniformSize } from '../lib/preflight'
import { StartIssue, startIssues } from '../lib/startStatus'
import { ChevronGlyph } from './glyphs'
import { EditorKind, FontUsage, FrameItem, Preflight, Settings, StoredFont } from '../lib/types'
import { unitWords } from './units'

const REASONS_SHOWN = 2

export type StatusTarget = 'fonts' | 'options' | 'outline'

type Props = {
  items: FrameItem[]
  preflight: Preflight | null
  fonts: FontUsage[]
  storedFonts: StoredFont[]
  settings: Settings
  editor: EditorKind
  onGo: (target: StatusTarget) => void
}

export function StatusList(props: Props): JSX.Element {
  const issues = startIssues(props.settings, props.fonts, props.storedFonts, props.preflight)

  return (
    <Fragment>
      {issues.length === 0 ? null : (
        <Text>
          <Muted>{t('start.sectionStatus')}</Muted>
        </Text>
      )}

      {issues.map((issue, index) => (
        <IssueCard key={index} issue={issue} onGo={props.onGo} />
      ))}

      <div class="statusFine">
        <div class="statusFineIcon">
          <IconCheck16 />
        </div>
        <Text>
          <Muted>{fineLine(props)}</Muted>
        </Text>
      </div>
    </Fragment>
  )
}

function IssueCard({
  issue,
  onGo
}: {
  issue: StartIssue
  onGo: (target: StatusTarget) => void
}): JSX.Element {
  const { head, detail, go, goLabel } = describe(issue)

  const inside = (
    <Fragment>
      <div class="statusCardIcon">
        <IconWarning16 />
      </div>
      <div class="statusCardBody">
        <div class="statusCardHead">{head}</div>
        {detail === null ? null : <div class="statusCardDetail">{detail}</div>}
      </div>

      {go === null ? null : (
        <span class="statusCardGo">
          <ChevronGlyph size={14} />
        </span>
      )}
    </Fragment>
  )

  if (go === null) return <div class="statusCard">{inside}</div>
  return (
    <button
      type="button"
      class="statusCard"
      title={goLabel}
      aria-label={`${head} — ${goLabel}`}
      onClick={() => onGo(go)}
    >
      {inside}
    </button>
  )
}

function describe(issue: StartIssue): {
  head: string
  detail: string | null
  go: StatusTarget | null
  goLabel: string
} {
  switch (issue.kind) {
    case 'textOff':
      return {
        head: t('start.textOffHead'),
        detail: t('start.textOffDetail'),
        go: 'options',
        goLabel: t('tab.options')
      }

    case 'fontsMissing':
      return {
        head: t('start.fontsHead', { missing: issue.fonts, texts: issue.texts }),
        detail: t('start.fontsDetail', { first: issue.first, rest: issue.rest, auto: issue.auto }),
        go: 'fonts',
        goLabel: t('tab.fonts')
      }

    case 'fontFiles':
      return {
        head: t(issue.mismatch ? 'start.fontFilesHead' : 'start.fontFilesUnusableHead', {
          count: issue.count
        }),
        detail: issue.first,
        go: 'fonts',
        goLabel: t('tab.fonts')
      }

    case 'structural': {
      const shown = issue.reasons
        .slice(0, REASONS_SHOWN)
        .map((row) => `${formatReason(row.reason)} ×${row.count}`)
        .join(' · ')
      const more =
        issue.reasons.length > REASONS_SHOWN
          ? t('preflight.moreReasons', { count: issue.reasons.length - REASONS_SHOWN })
          : ''
      return {
        head: t('start.structuralHead', { count: issue.count }),
        detail: shown + more,
        go: 'outline',
        goLabel: t('start.goOutline')
      }
    }
  }
}

function fineLine(props: Props): string {
  const parts: string[] = []
  const words = unitWords(props.editor)

  if (props.items.length > 0) {
    const size = uniformSize(props.items)
    parts.push(
      t('preflight.frames', {
        count: props.items.length,
        size: size === null ? t('preflight.framesMixed') : `${size.width}×${size.height}`,
        ...words
      })
    )
  }

  if (props.preflight !== null) {
    const forecast = forecastImages(props.preflight, props.settings)
    if (forecast.total > 0) {
      parts.push(
        forecast.shrink === 0
          ? t('preflight.imagesAllKept', { total: forecast.total })
          : t('preflight.imagesShrink', { total: forecast.total, shrink: forecast.shrink })
      )
    }
  }

  const readiness = fontReadiness(props.fonts, props.storedFonts)
  const embedded = readiness.total - readiness.missing.length
  if (props.settings.embedText && embedded > 0) {
    parts.push(t('start.fontsIncluded', { count: embedded }))
  }

  return parts.join(' · ')
}
