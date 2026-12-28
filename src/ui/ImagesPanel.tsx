import { Checkbox, Muted, RangeSlider, Text, VerticalSpace } from '@create-figma-plugin/ui'
import { emit } from '@create-figma-plugin/utilities'
import { Fragment, JSX } from 'preact'

import { OVERFLOW_NOTICE } from '../lib/clipRect'
import { t } from '../lib/i18n'
import { imageRoster } from '../lib/preflight'
import { NodesFocusHandler, Preflight, Settings } from '../lib/types'
import { Says } from './panelParts'
import { FitField, PresetRow } from './PresetBar'
import { SizeBounds } from './SizeBounds'
import { Section } from './Section'

const ROWS_SHOWN = 6

type Props = {
  settings: Settings
  preflight: Preflight | null
  disabled: boolean
  onChange: (next: Settings) => void
  onGoOptions: () => void
}

function percentOf(fraction: number): number {
  return Math.min(100, Math.max(1, Math.round(fraction * 100)))
}

function focusNodes(nodeIds: string[]): void {
  if (nodeIds.length > 0) emit<NodesFocusHandler>('nodes:focus', nodeIds)
}

export function ImagesPanel({
  settings,
  preflight,
  disabled,
  onChange,
  onGoOptions
}: Props): JSX.Element {
  const fit = settings.fitToSize
  const rows = preflight === null ? [] : imageRoster(preflight, settings)
  const clipped = rows.filter((row) => !row.kept && row.visible < OVERFLOW_NOTICE)
  const shrink = rows.filter((row) => !row.kept).length
  const frames = preflight?.frames ?? []
  const biggest = frames.reduce<(typeof frames)[number] | null>(
    (best, frame) => (best === null || frame.longEdge > best.longEdge ? frame : best),
    null
  )
  const frameLongEdge = biggest?.longEdge ?? 0
  const mixedFrames = new Set(frames.map((frame) => Math.round(frame.longEdge))).size > 1

  return (
    <Fragment>
      <PresetRow settings={settings} disabled={disabled} onChange={onChange} />

      {fit ? (
        <Fragment>
          <div class="fitRow">
            <FitField settings={settings} disabled={disabled} onChange={onChange} />
          </div>
          <Says text={t('images.fitLocked')} />
        </Fragment>
      ) : null}

      <Section title={t('images.sectionResolution')}>
        <SizeBounds
          settings={settings}
          frameLongEdge={frameLongEdge}
          mixedFrames={mixedFrames}
          rows={rows}
          disabled={disabled || fit}
          onChange={onChange}
          onFocus={focusNodes}
          onGoOptions={onGoOptions}
        />
      </Section>

      <Section title={t('images.sectionQuality')}>
        <div class="sliderRow">
          <div class="sliderTrack">
            <RangeSlider
              disabled={disabled || fit}
              increment={0.05}
              maximum={1}
              minimum={0.5}
              onNumericValueInput={(value: number) => onChange({ ...settings, quality: value })}
              value={String(settings.quality)}
            />
          </div>
          <div class="sliderValue">
            <Text>{Math.round(settings.quality * 100)}%</Text>
          </div>
        </div>
        <Says text={t('images.qualitySays', { quality: settings.quality })} />
        <VerticalSpace space="small" />
        <Checkbox
          disabled={disabled || fit}
          onValueChange={(value: boolean) => onChange({ ...settings, reencodeOpaquePng: value })}
          value={settings.reencodeOpaquePng}
        >
          <Text>{t('images.reencode')}</Text>
        </Checkbox>
        <Says text={t('images.reencodeSays')} />
      </Section>

      <Section
        title={t('images.sectionList')}
        aside={
          rows.length === 0 ? undefined : (
            <Muted>{t('images.listCount', { total: rows.length, shrink })}</Muted>
          )
        }
      >
        {rows.length === 0 ? (
          <Text>
            <Muted>{t('images.listNone')}</Muted>
          </Text>
        ) : (
          <Fragment>
            <div class="imageList">
              <div class="imageHead" aria-hidden="true">
                <span class="imageName" />
                <span class="imageUsed">
                  <Text align="right">
                    <Muted>{t('images.headUsed')}</Muted>
                  </Text>
                </span>
                <span class="imageFrom">
                  <Text align="right">
                    <Muted>{t('images.headFrom')}</Muted>
                  </Text>
                </span>
                <span class="imageTo">
                  <Text align="right">
                    <Muted>{t('images.headTo')}</Muted>
                  </Text>
                </span>
                <span class="imageCut">
                  <Text align="right">
                    <Muted>{t('images.headCut')}</Muted>
                  </Text>
                </span>
              </div>
              {rows.slice(0, ROWS_SHOWN).map((row) => {
                const whole =
                  !row.kept && row.crop === null && row.used !== null && row.used < OVERFLOW_NOTICE
                return (
                  <button
                    key={row.imageHash}
                    type="button"
                    class="imageRow"
                    title={t('images.listFind')}
                    onClick={() => focusNodes(row.nodeIds)}
                  >
                    <span class="imageName ellipsis">
                      <Text>{row.name}</Text>
                    </span>
                    <span class="imageUsed">
                      <Text align="right" numeric>
                        {row.used === null ? '' : `${percentOf(row.used)}%`}
                      </Text>
                    </span>
                    <span class="imageFrom">
                      <Text align="right" numeric>
                        <Muted>
                          {row.original === null ? t('images.listUnsized') : `${row.original}px`}
                        </Muted>
                      </Text>
                    </span>

                    <span class={`imageTo${row.kept ? ' imageKept' : ''}`}>
                      <Text align="right" numeric>
                        {row.kept ? (
                          <Muted>{t('images.listKept')}</Muted>
                        ) : (
                          `${row.crop === null ? row.target : row.crop.target}px`
                        )}
                      </Text>
                    </span>
                    <span class={`imageCut${whole ? ' imageWhole' : ''}`}>
                      <Text align="right" numeric>
                        {row.crop !== null
                          ? t('images.listCut', { percent: percentOf(row.crop.cut) })
                          : whole
                            ? t('images.listWhole')
                            : ''}
                      </Text>
                    </span>
                  </button>
                )
              })}
            </div>
            {rows.length <= ROWS_SHOWN ? null : (
              <Says text={t('images.listMore', { count: rows.length - ROWS_SHOWN })} />
            )}
            {clipped.length === 0 ? null : (
              <Says
                text={t('images.clippedSays', {
                  count: clipped.length,
                  percent: Math.round(Math.min(...clipped.map((row) => row.visible)) * 100)
                })}
              />
            )}
          </Fragment>
        )}
      </Section>
    </Fragment>
  )
}
