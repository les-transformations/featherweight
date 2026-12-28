import { Button, Muted, Text, VerticalSpace } from '@create-figma-plugin/ui'
import { emit } from '@create-figma-plugin/utilities'
import { Fragment, JSX } from 'preact'
import { useRef } from 'preact/hooks'

import { catalogEntry } from '../lib/fontCatalog'
import { FamilyStyle, fontFamilies } from '../lib/fontFamilies'
import { formatBytes } from '../lib/fontStore'
import { t } from '../lib/i18n'
import { FontDeleteHandler, FontUsage, StoredFont } from '../lib/types'
import { Notice } from './fontScreen'
import { describeFileProblem } from './fontProblem'
import { uploadFontFile } from './fontUpload'

type Props = {
  family: string
  fonts: FontUsage[]
  stored: StoredFont[]
  disabled: boolean
  onNotice: (notice: Notice) => void
}

export function FontFamilyPage({
  family,
  fonts,
  stored,
  disabled,
  onNotice
}: Props): JSX.Element | null {
  const row = fontFamilies(fonts, stored).find((candidate) => candidate.family === family)
  if (row === undefined) return null

  return (
    <Fragment>
      <VerticalSpace space="small" />
      <Text>
        <Muted>{t('family.header', { count: row.styles.length })}</Muted>
      </Text>
      {row.styles.map((style) => (
        <StyleCard
          key={style.usage.style}
          style={style}
          all={stored}
          disabled={disabled}
          onNotice={onNotice}
        />
      ))}
    </Fragment>
  )
}

function StyleCard({
  style,
  all,
  disabled,
  onNotice
}: {
  style: FamilyStyle
  all: StoredFont[]
  disabled: boolean
  onNotice: (notice: Notice) => void
}): JSX.Element {
  const { usage, availability, problem } = style
  const input = useRef<HTMLInputElement>(null)

  async function pick(event: Event): Promise<void> {
    const target = event.currentTarget as HTMLInputElement
    const file = target.files?.[0]
    target.value = ''
    if (file === undefined) return
    await uploadFontFile(file, usage, all, onNotice)
  }

  const lines: string[] = [t('family.usedBy', { count: usage.nodeCount })]
  let status: string

  if (availability.kind === 'catalog') {
    const entry = catalogEntry(usage)
    status = t('fonts.detailCatalog')
    lines.push(
      `${usage.family}${entry?.build === undefined ? '' : t('fonts.detailBuild', { build: entry.build })}`
    )
    lines.push(t('family.catalogSource'))
  } else if (availability.kind === 'uploaded') {
    const file = availability.font
    status = t('fonts.detailUploaded', { size: formatBytes(file.byteLength) })
    lines.push(
      `${file.fileName}${
        file.facts?.version === undefined
          ? ''
          : t('fonts.detailVersion', { version: file.facts.version })
      }`
    )
    const trouble = describeFileProblem(file)
    if (trouble !== null) lines.push(trouble)
  } else {
    status = t('fonts.rowNoFile')
    lines.push(t('family.willOutline'))
  }

  return (
    <div class={`styleCard${problem ? ' styleCardWarn' : ''}`}>
      <div class="styleHead">
        <span class="styleName">
          <Text>{usage.style}</Text>
        </span>
        <span class={`styleStatus${problem ? ' styleStatusWarn' : ''}`}>
          <Text>{status}</Text>
        </span>
      </div>

      {lines.map((line, index) => (
        <div key={index} class="styleLine">
          <Text>
            <Muted>{line}</Muted>
          </Text>
        </div>
      ))}

      <div class="styleActions">
        <input
          ref={input}
          type="file"
          accept=".ttf,.otf,.ttc,.otc"
          class="hiddenFile"
          disabled={disabled}
          onChange={(event) => {
            void pick(event)
          }}
        />
        <Button
          disabled={disabled}
          secondary={availability.kind !== 'missing'}
          onClick={() => input.current?.click()}
        >
          {availability.kind === 'missing'
            ? t('family.pickFile')
            : availability.kind === 'uploaded'
              ? t('family.replaceFile')
              : t('family.ownFile')}
        </Button>
        {availability.kind === 'uploaded' ? (
          <Button
            danger
            disabled={disabled}
            secondary
            onClick={() =>
              emit<FontDeleteHandler>('font:delete', {
                family: availability.font.family,
                style: availability.font.style
              })
            }
          >
            {t('family.deleteStored')}
          </Button>
        ) : null}
      </div>
    </div>
  )
}
