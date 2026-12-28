import {
  IconAdjust16,
  IconImage16,
  IconInfo16,
  IconLink16,
  IconText16
} from '@create-figma-plugin/ui'
import { JSX } from 'preact'

import { t } from '../lib/i18n'
import { TypedDetails } from '../lib/pdfDetails'
import { ImageForecast } from '../lib/preflight'
import { PRESETS } from '../lib/presets'
import { MAX_EDGES, MIN_EDGES, MULTIPLIERS } from '../lib/settingsOptions'
import { Settings } from '../lib/types'
import { PLUGIN_VERSION } from './buildInfo'
import { Button, Field, Footer, Line, LinkButton, Option, Slider } from './parts'
import { Presets } from './Presets'

export type SettingsLine = 'fonts' | 'images' | 'text' | 'details' | 'advanced'

/** What keeps the export from starting */
export type Hold =
  | { kind: 'empty' | 'reading' }
  | { kind: 'fonts'; families: string[] }
  | { kind: 'downloads'; ready: number; total: number }

type Props = {
  hidden: boolean
  settings: Settings
  onChange: (next: Settings) => void
  onReset: () => void
  open: ReadonlySet<SettingsLine>
  onToggle: (line: SettingsLine) => void
  /** Families, by how their text goes into the PDF */
  fontCount: { ready: number; missing: number; outlined: number }
  fonts: JSX.Element
  /** Null while the pages are still being read */
  images: ImageForecast | null
  onSeeImages: () => void
  typed: TypedDetails
  suggested: { name: string; author: string }
  fileName: string
  onType: (next: Partial<TypedDetails>) => void
  hold: Hold | null
  pageCount: number
  onBack: () => void
  onExport: () => void
}

export function SettingsStep(props: Props): JSX.Element {
  const { hidden, settings, open, onToggle, fontCount, images, hold, pageCount } = props
  const line = (id: SettingsLine): { open: boolean; onClick: () => void } => ({
    open: open.has(id),
    onClick: () => onToggle(id)
  })

  return (
    <div class="step" hidden={hidden}>
      <div class="scroll body">
        <Presets settings={settings} onChange={props.onChange} />

        <div class="lines">
          <Line
            icon={<IconText16 />}
            title={t('fonts.title')}
            summary={fontSummary(settings, hold, fontCount)}
            warn={settings.embedText && fontCount.missing > 0}
            {...line('fonts')}
          >
            {settings.embedText ? props.fonts : <p class="note">{t('fonts.unused')}</p>}
          </Line>

          <Line
            icon={<IconImage16 />}
            title={t('images.title')}
            summary={imageSummary(settings, images)}
            {...line('images')}
          >
            <ImagesInside {...props} />
          </Line>

          <Line
            icon={<IconLink16 />}
            title={t('text.title')}
            summary={t(
              settings.embedText ? (settings.keepLinks ? 'text.real' : 'text.noLinks') : 'text.off'
            )}
            warn={!settings.embedText}
            {...line('text')}
          >
            <Option
              ticked={settings.keepLinks}
              disabled={!settings.embedText}
              label={t('text.keepLinks')}
              help={t('text.keepLinksSays')}
              onChange={(keepLinks) => props.onChange({ ...settings, keepLinks })}
            />
            <Option
              ticked={!settings.embedText}
              label={t('text.outlineAll')}
              help={t('text.outlineAllSays')}
              onChange={(outline) => props.onChange({ ...settings, embedText: !outline })}
            />
          </Line>

          <Line
            icon={<IconInfo16 />}
            title={t('details.title')}
            summary={props.fileName}
            {...line('details')}
          >
            <DetailsInside {...props} />
          </Line>

          <Line
            icon={<IconAdjust16 />}
            title={t('advanced.title')}
            summary={t(isAdvancedDefault(settings) ? 'advanced.default' : 'advanced.changed')}
            {...line('advanced')}
          >
            <AdvancedInside {...props} />
          </Line>
        </div>
      </div>

      <Footer>
        <Button kind="quiet" onClick={props.onBack}>
          {t('app.back')}
        </Button>
        <span class={`grow cut end ${hold?.kind === 'fonts' ? 'warn' : 'soft'}`} role="status">
          {hold === null ? null : holdWords(hold)}
        </span>
        <Button kind="primary" disabled={hold !== null} onClick={props.onExport}>
          {t('app.export', { count: pageCount })}
        </Button>
      </Footer>
    </div>
  )
}

function holdWords(hold: Hold): string {
  switch (hold.kind) {
    case 'empty':
      return t('pages.noneTicked')
    case 'reading':
      return t('hold.reading')
    case 'downloads':
      return t('hold.downloads', { ready: hold.ready, total: hold.total })
    case 'fonts':
      return hold.families.length === 1
        ? t('notice.fontMissing', { family: hold.families[0] })
        : t('notice.fontsMissing', { count: hold.families.length })
  }
}

function fontSummary(settings: Settings, hold: Hold | null, fontCount: Props['fontCount']): string {
  if (!settings.embedText) return t('fonts.summaryOff')
  if (hold?.kind === 'reading' || hold?.kind === 'downloads') return holdWords(hold)
  return t('fonts.summary', fontCount) || t('fonts.summaryNone')
}

function imageSummary(settings: Settings, images: ImageForecast | null): string {
  if (images === null) return t('hold.reading')
  if (images.total === 0) return t('images.summaryNone')
  if (settings.fitToSize) return t('images.summaryTarget')
  return t(images.shrink === 0 ? 'images.summaryKept' : 'images.summarySmaller', images)
}

const QUALITIES: readonly number[] = [50, 55, 60, 65, 70, 75, 80, 85, 90, 95, 100]

function ImagesInside({ settings, onChange, images, onSeeImages }: Props): JSX.Element {
  const fit = settings.fitToSize
  return (
    <>
      {fit ? <p class="note">{t('images.setByTarget')}</p> : null}
      <Slider
        label={t('images.quality')}
        value={Math.round(settings.quality * 100)}
        choices={QUALITIES}
        show={(value) => `${value}%`}
        disabled={fit}
        onPick={(value) => onChange({ ...settings, quality: value / 100 })}
      />
      <Slider
        label={t('images.scale')}
        value={settings.multiplier}
        choices={MULTIPLIERS}
        show={(value) => `${value}×`}
        disabled={fit}
        onPick={(multiplier) => onChange({ ...settings, multiplier })}
      >
        {t('images.scaleSays', { scale: settings.multiplier })}
      </Slider>
      {images === null || images.total === 0 ? null : (
        <div>
          <LinkButton onClick={onSeeImages}>
            {t('images.seeAll', { count: images.total })}
          </LinkButton>
        </div>
      )}
    </>
  )
}

function DetailsInside({ typed, suggested, onType }: Props): JSX.Element {
  /** An emptied field shows the suggestion again as soon as the user leaves it */
  const own = (
    field: 'fileName' | 'title' | 'author',
    suggestion: string
  ): Pick<Parameters<typeof Field>[0], 'value' | 'placeholder' | 'onInput' | 'onLeave'> => ({
    value: typed[field] ?? suggestion,
    placeholder: suggestion,
    onInput: (value) => onType({ [field]: value }),
    onLeave: () => {
      if (typed[field]?.trim() === '') onType({ [field]: null })
    }
  })

  return (
    <div class="fields">
      <Field label={t('details.fileName')} ending=".pdf" {...own('fileName', suggested.name)} />
      <Field label={t('details.docTitle')} {...own('title', suggested.name)} />
      <Field label={t('details.author')} {...own('author', suggested.author)} />
      <Field
        label={t('details.subject')}
        value={typed.subject}
        placeholder={t('details.optional')}
        onInput={(subject) => onType({ subject })}
      />
      <Field
        label={t('details.keywords')}
        value={typed.keywords}
        placeholder={t('details.keywordsHint')}
        onInput={(keywords) => onType({ keywords })}
      />
    </div>
  )
}

/** The size limits come along with a preset, so those of any preset count as untouched */
function isAdvancedDefault(settings: Settings): boolean {
  return (
    settings.cropToVisible &&
    settings.reencodeOpaquePng &&
    settings.glyphFallback &&
    Object.values(PRESETS).some(
      (preset) => preset.maxEdge === settings.maxEdge && preset.minEdge === settings.minEdge
    )
  )
}

function AdvancedInside({ settings, onChange, onReset }: Props): JSX.Element {
  const fit = settings.fitToSize
  return (
    <>
      <Slider
        label={t('advanced.largest')}
        value={settings.maxEdge}
        choices={MAX_EDGES.filter((edge) => edge >= settings.minEdge)}
        show={(value) => `${value} px`}
        disabled={fit}
        onPick={(maxEdge) => onChange({ ...settings, maxEdge })}
      />
      <Slider
        label={t('advanced.smallest')}
        value={settings.minEdge}
        choices={MIN_EDGES.filter((edge) => edge <= settings.maxEdge)}
        show={(value) => `${value} px`}
        disabled={fit}
        onPick={(minEdge) => onChange({ ...settings, minEdge })}
      >
        {t('advanced.smallestSays')}
      </Slider>
      <Option
        ticked={settings.cropToVisible}
        label={t('advanced.trim')}
        help={t('advanced.trimSays')}
        onChange={(cropToVisible) => onChange({ ...settings, cropToVisible })}
      />
      <Option
        ticked={settings.reencodeOpaquePng}
        disabled={fit}
        label={t('advanced.jpeg')}
        help={t('advanced.jpegSays')}
        onChange={(reencodeOpaquePng) => onChange({ ...settings, reencodeOpaquePng })}
      />
      <Option
        ticked={settings.glyphFallback}
        disabled={!settings.embedText}
        label={t('advanced.fill')}
        help={t('advanced.fillSays')}
        onChange={(glyphFallback) => onChange({ ...settings, glyphFallback })}
      />
      <div class="reset">
        <Button onClick={onReset}>{t('advanced.reset')}</Button>
        <span class="soft">{t('advanced.version', { version: PLUGIN_VERSION })}</span>
      </div>
    </>
  )
}
