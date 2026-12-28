import { Muted, Text } from '@create-figma-plugin/ui'
import { Fragment, JSX } from 'preact'
import { useEffect, useState } from 'preact/hooks'

import { clampTargetMb, MAX_TARGET_MB, MIN_TARGET_MB } from '../lib/fitToSize'
import { t } from '../lib/i18n'
import { applyPreset, IMAGE_MODE_IDS, imageModeOf } from '../lib/presets'
import { Settings } from '../lib/types'
import {
  BalanceGlyph,
  CompressGlyph,
  ImageGlyph,
  ResetGlyph,
  SparkleGlyph,
  TargetGlyph
} from './glyphs'

type Props = {
  settings: Settings
  disabled: boolean
  onChange: (next: Settings) => void
  onOpenImages: () => void
}

const MODE_GLYPHS = {
  sharp: SparkleGlyph,
  balanced: BalanceGlyph,
  small: CompressGlyph,
  fit: TargetGlyph
} as const

const MODE_TAG = {
  sharp: 'presets.tagSharp',
  balanced: 'presets.tagBalanced',
  small: 'presets.tagSmall',
  fit: 'presets.tagFit'
} as const

const MODE_DETAIL = {
  sharp: 'presets.detailSharp',
  balanced: 'presets.detailBalanced',
  small: 'presets.detailSmall',
  fit: 'presets.detailFit'
} as const

export function PresetRow({
  settings,
  disabled,
  onChange
}: {
  settings: Settings
  disabled: boolean
  onChange: (next: Settings) => void
}): JSX.Element {
  const mode = imageModeOf(settings)

  return (
    <div class="presetRow" role="radiogroup">
      {IMAGE_MODE_IDS.map((id) => {
        const Icon = MODE_GLYPHS[id]
        const selected = mode === id
        return (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={selected}
            class={`presetChip${selected ? ' presetChipOn' : ''}`}
            disabled={disabled}
            title={t(MODE_DETAIL[id])}
            onClick={() => {
              if (id === 'fit') {
                onChange({ ...settings, fitToSize: true })
                return
              }
              onChange(applyPreset(settings, id))
            }}
          >
            <Icon size={12} />
            <span class="presetChipName">{t(`presets.${id}` as const)}</span>
          </button>
        )
      })}
      {mode === 'custom' ? (
        <span class="presetChip presetChipOn presetChipState" title={t('presets.customTip')}>
          <ResetGlyph size={12} />
          <span class="presetChipName">{t('presets.custom')}</span>
        </span>
      ) : null}
    </div>
  )
}

export function PresetBar({ settings, disabled, onChange, onOpenImages }: Props): JSX.Element {
  const mode = imageModeOf(settings)

  return (
    <div class="presetBar">
      <div class="presetGrid" role="radiogroup">
        {IMAGE_MODE_IDS.map((id) => {
          const Icon = MODE_GLYPHS[id]
          const selected = mode === id
          return (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={selected}
              class={`presetTile${selected ? ' presetTileOn' : ''}`}
              disabled={disabled}
              title={t(MODE_DETAIL[id])}
              onClick={() => {
                if (id === 'fit') {
                  onChange({ ...settings, fitToSize: true })
                  return
                }
                onChange(applyPreset(settings, id))
              }}
            >
              <Icon size={16} />
              <span class="presetTileName">{t(`presets.${id}` as const)}</span>
              <span class="presetTileTag">{t(MODE_TAG[id])}</span>
            </button>
          )
        })}
      </div>

      <div class="valueRow">
        {mode === 'fit' ? (
          <Fragment>
            <FitField settings={settings} disabled={disabled} onChange={onChange} />
            <span class="valueItem" title={t('chip.autoTip')}>
              <ImageGlyph />
              {t('chip.auto')}
            </span>
          </Fragment>
        ) : (
          <Fragment>
            {mode === 'custom' ? (
              <span class="stateName">
                <Text>{t('presets.custom')}</Text>
              </span>
            ) : null}
            <ValueItem label={t('images.multiplier')} value={`${settings.multiplier}×`} />
            <ValueItem
              label={t('images.quality')}
              value={`${Math.round(settings.quality * 100)}%`}
            />
            {mode === 'custom' ? (
              <button
                type="button"
                class="linkButton"
                disabled={disabled}
                title={t('presets.resetTip')}
                onClick={() => onChange(applyPreset(settings, 'balanced'))}
              >
                {t('presets.reset')}
              </button>
            ) : null}
          </Fragment>
        )}
        <span class="valuePush" />
        <button type="button" class="linkButton" onClick={onOpenImages}>
          {t('tab.images')}
        </button>
      </div>
    </div>
  )
}

function ValueItem({ label, value }: { label: string; value: string }): JSX.Element {
  return (
    <span class="valueItem">
      <span class="valueKey">
        <Text>
          <Muted>{label}</Muted>
        </Text>
      </span>
      <Text>{value}</Text>
    </span>
  )
}

export function stepTarget(value: number, direction: -1 | 1): number {
  if (direction === 1) return clampTargetMb(Math.floor(value) + 1)
  return clampTargetMb(value <= 1 ? MIN_TARGET_MB : Math.ceil(value) - 1)
}

type FitFieldProps = {
  settings: Settings
  disabled: boolean
  onChange: (next: Settings) => void
}

export function FitField({ settings, disabled, onChange }: FitFieldProps): JSX.Element {
  const [draft, setDraft] = useState(String(settings.fitTargetMb))

  useEffect(() => {
    setDraft(String(settings.fitTargetMb))
  }, [settings.fitTargetMb])

  const apply = (next: number): void => {
    setDraft(String(next))
    if (next !== settings.fitTargetMb) onChange({ ...settings, fitTargetMb: next })
  }

  const commit = (): void => {
    const typed = Number(draft.trim())
    if (draft.trim() === '' || !Number.isFinite(typed)) {
      setDraft(String(settings.fitTargetMb))
      return
    }
    apply(clampTargetMb(typed))
  }

  return (
    <span class="fitField" title={t('images.fitHelp')}>
      <Text>
        <Muted>{t('fit.label')}</Muted>
      </Text>
      <span class="stepper">
        <button
          type="button"
          class="stepBtn"
          disabled={disabled || settings.fitTargetMb <= MIN_TARGET_MB}
          onClick={() => apply(stepTarget(settings.fitTargetMb, -1))}
          aria-label="−1 MB"
        >
          −
        </button>
        <input
          class="stepInput"
          type="text"
          inputMode="decimal"
          disabled={disabled}
          value={draft}
          onInput={(event) => setDraft((event.currentTarget as HTMLInputElement).value)}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === 'Enter') (event.currentTarget as HTMLInputElement).blur()
          }}
        />
        <button
          type="button"
          class="stepBtn"
          disabled={disabled || settings.fitTargetMb >= MAX_TARGET_MB}
          onClick={() => apply(stepTarget(settings.fitTargetMb, 1))}
          aria-label="+1 MB"
        >
          +
        </button>
      </span>
      <Text>
        <Muted>{t('fit.under')}</Muted>
      </Text>
    </span>
  )
}
