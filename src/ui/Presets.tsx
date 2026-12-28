import { JSX } from 'preact'
import { useEffect, useState } from 'preact/hooks'

import { clampTargetMb, MAX_TARGET_MB, MIN_TARGET_MB } from '../lib/fitToSize'
import { t } from '../lib/i18n'
import { applyPreset, IMAGE_MODE_IDS, imageModeOf } from '../lib/presets'
import { Settings } from '../lib/types'
import { BalancedIcon, SharpIcon, SmallestIcon, TargetIcon } from './icons'
import { LinkButton } from './parts'

type Props = {
  settings: Settings
  onChange: (next: Settings) => void
}

const ICONS = {
  sharp: SharpIcon,
  balanced: BalancedIcon,
  small: SmallestIcon,
  fit: TargetIcon
} as const

export function Presets({ settings, onChange }: Props): JSX.Element {
  const mode = imageModeOf(settings)

  return (
    <div class="presets">
      <h2>{t('presets.title')}</h2>
      <div class="preset-row" role="radiogroup" aria-label={t('presets.title')}>
        {IMAGE_MODE_IDS.map((id) => {
          const Icon = ICONS[id]
          return (
            <button
              key={id}
              type="button"
              role="radio"
              class="preset"
              aria-checked={mode === id}
              onClick={() =>
                onChange(
                  id === 'fit' ? { ...settings, fitToSize: true } : applyPreset(settings, id)
                )
              }
            >
              <Icon />
              <span class="strong">{t(`presets.${id}`)}</span>
              <span class="soft">{t(`presets.${id}Tag`)}</span>
            </button>
          )
        })}
      </div>
      {mode === 'fit' ? <TargetSize settings={settings} onChange={onChange} /> : null}
      <p class="note">
        {t(`presets.${mode}Says`, {
          scale: settings.multiplier,
          quality: Math.round(settings.quality * 100)
        })}{' '}
        {mode === 'custom' ? (
          <LinkButton onClick={() => onChange(applyPreset(settings, 'balanced'))}>
            {t('presets.reset')}
          </LinkButton>
        ) : null}
      </p>
    </div>
  )
}

export function stepTarget(value: number, direction: -1 | 1): number {
  if (direction === 1) return clampTargetMb(Math.floor(value) + 1)
  return clampTargetMb(value <= 1 ? MIN_TARGET_MB : Math.ceil(value) - 1)
}

function TargetSize({ settings, onChange }: Props): JSX.Element {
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
    <div class="target">
      <label class="grow" for="target-size">
        {t('target.label')}
      </label>
      <span class="stepper">
        <button
          type="button"
          aria-label={t('target.less')}
          disabled={settings.fitTargetMb <= MIN_TARGET_MB}
          onClick={() => apply(stepTarget(settings.fitTargetMb, -1))}
        >
          −
        </button>
        <input
          id="target-size"
          type="text"
          inputMode="decimal"
          value={draft}
          style={`width: ${Math.max(1, draft.length) + 1}ch`}
          onInput={(event) => setDraft(event.currentTarget.value)}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === 'Enter') event.currentTarget.blur()
          }}
        />
        <span>MB</span>
        <button
          type="button"
          aria-label={t('target.more')}
          disabled={settings.fitTargetMb >= MAX_TARGET_MB}
          onClick={() => apply(stepTarget(settings.fitTargetMb, 1))}
        >
          +
        </button>
      </span>
      <span class="soft">{t('target.orLess')}</span>
    </div>
  )
}
