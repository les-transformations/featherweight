import {
  IconCheck16,
  IconCheckLarge24,
  IconChevronRight16,
  IconWarning16,
  Muted,
  Text,
  VerticalSpace
} from '@create-figma-plugin/ui'
import { emit } from '@create-figma-plugin/utilities'
import { Fragment, JSX } from 'preact'

import { formatBytes } from '../lib/fontStore'
import { formatReason, t } from '../lib/i18n'
import { groupReasons, unifyMissingGlyphs } from '../lib/preflight'
import { NodesFocusHandler } from '../lib/types'
import { Fold } from './Fold'
import { useThumbUrl } from './FrameList'
import { Section } from './Section'
import { ExportReport } from './useExport'

const OUTLINE_COST_FLOOR = 100_000
const PREVIEW_LINES = 5

type Props = {
  report: ExportReport | null
  firstPage?: Uint8Array
  error: string | null
  onOpenPreview: () => void
}

export function ResultScreen({ report, firstPage, error, onOpenPreview }: Props): JSX.Element {
  const thumbUrl = useThumbUrl(firstPage)
  if (report === null) {
    return (
      <div class="emptyCard">
        <Text>{error === null ? t('result.notYet') : t('result.failed')}</Text>
        <VerticalSpace space="extraSmall" />
        <Text>
          <Muted>{error ?? t('result.notYetHint')}</Muted>
        </Text>
      </div>
    )
  }

  const fit = report.fit
  const missedTarget =
    fit !== null &&
    (fit.outcome === 'unreachable' ||
      fit.outcome === 'missed' ||
      report.byteLength > fit.targetBytes)
  const outlined = report.fallbacks.length
  const embedded = report.textDrawn
  const total = embedded + outlined

  const reasons = groupReasons([
    ...report.skipped.map((skip) => ({
      reason: t('report.skipped', { name: skip.name, reason: formatReason(skip.reason) }),
      id: skip.id
    })),
    ...unifyMissingGlyphs(report.fallbacks).map((item) => ({
      reason: formatReason(item.reason),
      id: item.nodeId
    }))
  ])
  const imageReasons = groupReasons(
    report.imageWarnings.map((item) => ({ reason: formatReason(item.reason), id: item.nodeId }))
  )
  const imagesKept = Math.max(0, report.images.count - report.imagesProcessed)
  const imageShare =
    report.byteLength > 0 ? Math.round((report.images.bytes / report.byteLength) * 100) : 0

  return (
    <Fragment>
      <div class="fileCard">
        <div class="fileCardTop">
          {thumbUrl === null ? (
            <div class={`fileCardIcon${missedTarget ? ' fileCardIconWarn' : ''}`}>
              {missedTarget ? <IconWarning16 /> : <IconCheckLarge24 />}
            </div>
          ) : (
            <div class="fileThumb">
              <img class="fileThumbImg" src={thumbUrl} alt={t('result.firstPage')} />
            </div>
          )}
          <div class="fileCardBody">
            <div class="fileCardName ellipsis">
              <Text>{report.fileName}</Text>
            </div>
            <div class="fileCardMeta">
              <Text>
                <Muted>
                  {t('result.meta', {
                    size: formatBytes(report.byteLength),
                    pages: report.pageCount,
                    seconds: (report.elapsedMs / 1000).toFixed(1)
                  })}
                </Muted>
              </Text>
            </div>
          </div>
        </div>
        {fit === null ? null : (
          <div class={`fileCardFit${missedTarget ? ' fileCardFitWarn' : ''}`}>
            <div class="fitLine">{fitLine(fit, report.byteLength)}</div>

            {fit.profile === undefined ? null : (
              <div class="fitLine fitLineSub">
                {t('report.fitProfile', {
                  scale: fit.profile.multiplier,
                  max: fit.profile.maxEdge,
                  quality: Math.round(fit.profile.quality * 100),
                  png: fit.profile.reencodeOpaquePng ? 'no' : 'yes'
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {total === 0 ? null : (
        <Fold
          title={t('result.sectionText')}
          defaultOpen={outlined > 0}
          summary={
            outlined === 0 ? (
              <Muted>{t('result.textFoldOk', { count: total })}</Muted>
            ) : (
              <span class="foldWarn">{t('result.textFoldWarn', { total, count: outlined })}</span>
            )
          }
        >
          {embedded === 0 ? null : (
            <div class="outcome">
              <div class="outcomeHead">
                <span class="outcomeIcon outcomeOk">
                  <IconCheck16 />
                </span>
                <Text>{t('result.embedded', { count: embedded })}</Text>
              </div>
              {report.substitutions.length === 0 ? null : (
                <div class="outcomeChildren">
                  {report.substitutions.map((item) => (
                    <div key={item.family} class="outcomeNote">
                      <Text>
                        <Muted>
                          {t('report.substituted', {
                            count: item.chars.length,
                            chars: item.chars.map(charName).join(', '),
                            family: item.family
                          })}
                        </Muted>
                      </Text>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {outlined === 0 && reasons.length === 0 ? null : (
            <div class="outcome">
              <div class="outcomeHead">
                <span class="outcomeIcon outcomeWarn">
                  <IconWarning16 />
                </span>
                <Text>{t('result.outlined', { count: outlined })}</Text>
                {report.outlines.vectorBytes >= OUTLINE_COST_FLOOR ? (
                  <span class="outcomeCost">
                    <Text>
                      <Muted>{formatBytes(report.outlines.vectorBytes)}</Muted>
                    </Text>
                  </span>
                ) : null}
              </div>
              <div class="outcomeChildren">
                {reasons.map((item) => (
                  <button
                    key={item.reason}
                    type="button"
                    class="reasonRow"
                    title={t('report.clickHint')}
                    onClick={() => emit<NodesFocusHandler>('nodes:focus', item.ids)}
                  >
                    <span class="reasonWhy">
                      <Text>{item.reason}</Text>
                    </span>
                    <span class="reasonCount">
                      <Text>
                        <Muted>{t('result.countUnit', { count: item.count })}</Muted>
                      </Text>
                    </span>
                    <span class="reasonGo">
                      <IconChevronRight16 />
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {report.textEmbedded && outlined === 0 && report.outlines.fonts > 0 ? (
            <div class="resultLine resultWarn">
              <Text>{t('report.leak')}</Text>
            </div>
          ) : null}
        </Fold>
      )}

      {report.images.count === 0 &&
      report.imagesProcessed === 0 &&
      report.imageWarnings.length === 0 ? null : (
        <Fold
          title={t('result.sectionImages')}
          defaultOpen={imageReasons.length > 0}
          summary={
            imageReasons.length > 0 ? (
              <span class="foldWarn">
                {t('result.imagesWarned', { count: report.imageWarnings.length })}
              </span>
            ) : (
              <Muted>
                {report.images.count === 0
                  ? t('result.imagesNone')
                  : t('result.imagesAside', {
                      count: report.imagesProcessed,
                      total: report.images.count
                    })}
              </Muted>
            )
          }
        >
          {report.images.count === 0 ? null : (
            <Fragment>
              {report.imagesProcessed === 0 ? null : (
                <div class="outcome">
                  <div class="outcomeHead">
                    <span class="outcomeIcon outcomeOk">
                      <IconCheck16 />
                    </span>
                    <Text>{t('result.imagesShrunk', { count: report.imagesProcessed })}</Text>
                  </div>
                  <div class="outcomeChildren">
                    {report.imagesCropped === 0 ? null : (
                      <div class="outcomeNote">
                        <Text>
                          <Muted>
                            {t('result.imagesCropped', { count: report.imagesCropped })}
                          </Muted>
                        </Text>
                      </div>
                    )}
                    {report.imagesRecovered === 0 ? null : (
                      <div class="outcomeNote">
                        <Text>
                          <Muted>
                            {t('result.imagesRecovered', { count: report.imagesRecovered })}
                          </Muted>
                        </Text>
                      </div>
                    )}
                    <div class="outcomeNote">
                      <Text>
                        <Muted>
                          {t('result.imageShare', {
                            size: formatBytes(report.images.bytes),
                            percent: imageShare
                          })}
                        </Muted>
                      </Text>
                    </div>
                  </div>
                </div>
              )}

              {imagesKept === 0 ? null : (
                <div class="outcome">
                  <div class="outcomeHead">
                    <span class="outcomeIcon outcomeOk">
                      <IconCheck16 />
                    </span>
                    <Text>{t('result.imagesKept', { count: imagesKept })}</Text>
                  </div>
                </div>
              )}

              {imageReasons.length === 0 ? null : (
                <div class="outcome">
                  <div class="outcomeHead">
                    <span class="outcomeIcon outcomeWarn">
                      <IconWarning16 />
                    </span>
                    <Text>{t('result.imagesWarned', { count: report.imageWarnings.length })}</Text>
                  </div>
                  <div class="outcomeChildren">
                    {imageReasons.map((item) => (
                      <button
                        key={item.reason}
                        type="button"
                        class="reasonRow"
                        title={t('report.clickHint')}
                        onClick={() => emit<NodesFocusHandler>('nodes:focus', item.ids)}
                      >
                        <span class="reasonWhy">
                          <Text>{item.reason}</Text>
                        </span>
                        <span class="reasonCount">
                          <Text>
                            <Muted>{t('result.countUnit', { count: item.count })}</Muted>
                          </Text>
                        </span>
                        <span class="reasonGo">
                          <IconChevronRight16 />
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </Fragment>
          )}
        </Fold>
      )}

      {report.extractable.length === 0 ? null : (
        <Section
          title={t('result.sectionExtracted')}
          aside={
            <button type="button" class="linkButton" onClick={onOpenPreview}>
              {t('result.seeAll')}
            </button>
          }
        >
          <div class="resultPreview">
            {report.extractable.slice(0, PREVIEW_LINES).map((line, index) => (
              <div key={index} class="ellipsis">
                <Text>{line}</Text>
              </div>
            ))}
            {report.extractable.length <= PREVIEW_LINES ? null : (
              <div class="resultPreviewMore">
                <Text>
                  <Muted>…</Muted>
                </Text>
              </div>
            )}
          </div>
        </Section>
      )}
    </Fragment>
  )
}

function fitLine(fit: NonNullable<ExportReport['fit']>, actualBytes: number): string {
  const target = formatBytes(fit.targetBytes)
  if (fit.outcome === 'missed') {
    return t('report.fitMissed', {
      target,
      count: Math.max(0, (fit.attempts?.length ?? 1) - 1),
      actual: formatBytes(actualBytes)
    })
  }
  if (fit.outcome === 'unreachable') {
    return t('report.fitUnreachable', {
      target,
      floor: formatBytes(Math.max(fit.predictedBytes, actualBytes))
    })
  }
  if (actualBytes > fit.targetBytes) {
    return t('report.fitOver', { target, actual: formatBytes(actualBytes) })
  }
  if (fit.outcome === 'already-small') return t('report.fitAlready', { target })
  return t('report.fitOk', { target })
}

function charName(char: string): string {
  const code = char.codePointAt(0) ?? 0
  if (code === 0x2009) return t('char.thinSpace')
  if (code === 0x202f) return t('char.narrowNbsp')
  if (code === 0x00a0) return t('char.nbsp')
  return char
}
