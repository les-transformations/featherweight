import { Muted, RangeSlider, Text } from '@create-figma-plugin/ui'
import { Fragment, JSX } from 'preact'

import { t } from '../lib/i18n'
import { Fold } from './Fold'
import { SizeDiagram } from './SizeDiagram'
import { ImageRow } from '../lib/preflight'
import { MAX_EDGES, MIN_EDGES, MULTIPLIERS } from '../lib/settingsOptions'
import { Settings } from '../lib/types'

type Props = {
  settings: Settings
  frameLongEdge: number
  mixedFrames: boolean
  rows: ImageRow[]
  disabled: boolean
  onChange: (next: Settings) => void
  onFocus: (nodeIds: string[]) => void
  onGoOptions: () => void
}

export function SizeBounds({
  settings,
  frameLongEdge,
  mixedFrames,
  rows,
  disabled,
  onChange,
  onFocus,
  onGoOptions
}: Props): JSX.Element {
  const frame = Math.max(1, Math.round(frameLongEdge))

  const maxRungs = MAX_EDGES.filter((edge) => edge >= settings.minEdge)
  const minRungs = MIN_EDGES.filter((edge) => edge <= settings.maxEdge)

  return (
    <Fragment>
      {rows.length === 0 ? null : (
        <div class="repsBox">
          <SizeDiagram rows={rows} onFocus={onFocus} />
        </div>
      )}

      <Fold
        title={t('images.advanced')}
        summary={
          <Muted>
            {t('images.boundSummary', {
              max: settings.maxEdge,
              min: settings.minEdge,
              scale: settings.multiplier
            })}
          </Muted>
        }
      >
        <BoundSlider
          label={t('images.boundLargest')}
          value={settings.maxEdge}
          options={maxRungs.length === 0 ? MAX_EDGES : maxRungs}
          format={(edge) => `${edge}px`}
          disabled={disabled}
          onPick={(maxEdge) => onChange({ ...settings, maxEdge })}
        />
        <BoundSlider
          label={t('images.boundSmallest')}
          value={settings.minEdge}
          options={minRungs.length === 0 ? MIN_EDGES : minRungs}
          format={(edge) => `${edge}px`}
          disabled={disabled}
          onPick={(minEdge) => onChange({ ...settings, minEdge })}
        />
        <BoundSlider
          label={t('images.boundScale')}
          value={settings.multiplier}
          options={MULTIPLIERS}
          format={(m) => `${m}×`}
          disabled={disabled}
          onPick={(multiplier) => onChange({ ...settings, multiplier })}
        />
      </Fold>

      {rows.length === 0 ? null : (
        <Cut
          rows={rows}
          frame={frame}
          mixedFrames={mixedFrames}
          settings={settings}
          onGoOptions={onGoOptions}
        />
      )}
    </Fragment>
  )
}

function BoundSlider<T extends number>({
  label,
  value,
  options,
  format,
  disabled,
  onPick
}: {
  label: string
  value: T
  options: ReadonlyArray<T>
  format: (value: T) => string
  disabled: boolean
  onPick: (value: T) => void
}): JSX.Element {
  const index = Math.max(0, options.indexOf(value))
  const first = options[0]
  const last = options[options.length - 1]

  return (
    <div class="boundRow">
      <div class="boundLabel">
        <Text>
          <Muted>{label}</Muted>
        </Text>
      </div>
      <div class="boundTrack">
        <RangeSlider
          disabled={disabled}
          increment={1}
          maximum={options.length - 1}
          minimum={0}
          onNumericValueInput={(next: number) => {
            const picked = options[Math.round(next)]
            if (picked !== undefined && picked !== value) onPick(picked)
          }}
          value={String(index)}
        />

        <div class="boundScale">
          <span>{format(first)}</span>
          <span>{format(last)}</span>
        </div>
      </div>
      <div class="boundValue">
        <Text>{format(value)}</Text>
      </div>
    </div>
  )
}

function Cut({
  rows,
  frame,
  mixedFrames,
  settings,
  onGoOptions
}: {
  rows: ImageRow[]
  frame: number
  mixedFrames: boolean
  settings: Settings
  onGoOptions: () => void
}): JSX.Element {
  const { multiplier, cropToVisible } = settings
  const sized = rows.filter((row) => row.original !== null)
  let before = 0
  let after = 0
  for (const row of sized) {
    const original = row.original as number
    const source = row.pixels ?? original * original
    const stored = row.storedPixels ?? (row.kept ? source : Math.min(original, row.target) ** 2)
    before += source
    after += stored
  }
  const shrink = sized.filter((row) => !row.kept).length
  const partial = cropToVisible
    ? sized.filter((row) => row.crop !== null).length
    : sized.filter((row) => !row.kept && row.partial).length
  const cropLine =
    partial === 0
      ? t(cropToVisible ? 'images.cropOnNone' : 'images.cropOffNone')
      : t(cropToVisible ? 'images.cropOn' : 'images.cropOff', { count: partial })
  const capped = sized.filter((row) => row.capped).length
  const percent = before === 0 ? 0 : Math.max(0, Math.round((1 - after / before) * 100))

  return (
    <div class="chartLegend">
      <p class="chartCut">
        <Text>
          {sized.length === 0
            ? t('images.cutMeasuring', { total: rows.length })
            : shrink === 0
              ? t('images.cutNone', { total: sized.length })
              : t('images.cutSays', { total: sized.length, shrink, percent })}
        </Text>
      </p>
      <p class="chartWhy">
        <Text>
          <Muted>
            {t('images.zoomSays', { multiplier })}
            {mixedFrames ? ` ${t('images.mixedFrames', { size: frame })}` : ''}
          </Muted>
        </Text>
      </p>

      {sized.length === 0 ? null : (
        <p class="chartWhy">
          <button type="button" class="linkLine" onClick={onGoOptions}>
            <Text>
              <Muted>{cropLine}</Muted> <span class="linkWord">{t('images.cropGo')}</span>
            </Text>
          </button>
        </p>
      )}
      {capped === 0 ? null : (
        <p class="chartWhy chartWarn">
          <Text>{t('images.cappedSays', { count: capped, maxEdge: settings.maxEdge })}</Text>
        </p>
      )}
    </div>
  )
}
