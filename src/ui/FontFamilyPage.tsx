import { emit } from '@create-figma-plugin/utilities'
import { JSX } from 'preact'
import { useRef } from 'preact/hooks'

import { catalogEntry } from '../lib/fontCatalog'
import { FamilyStyle, fontFamilies } from '../lib/fontFamilies'
import { formatBytes } from '../lib/fontStore'
import { t } from '../lib/i18n'
import { FontDeleteHandler, FontUsage, StoredFont } from '../lib/types'
import { describeFileProblem } from './fontProblem'
import { Notice } from './fontScreen'
import { uploadFontFile } from './fontUpload'
import { Button } from './parts'

type Props = {
  family: string
  fonts: FontUsage[]
  stored: StoredFont[]
  onNotice: (notice: Notice) => void
}

/** The styles of one font, each with its own file */
export function FontFamilyPage({ family, fonts, stored, onNotice }: Props): JSX.Element {
  const row = fontFamilies(fonts, stored).find((candidate) => candidate.family === family)
  if (row === undefined) return <p class="note">{t('family.gone')}</p>

  return (
    <>
      {row.styles.map((style) => (
        <StyleCard key={style.usage.style} style={style} all={stored} onNotice={onNotice} />
      ))}
    </>
  )
}

function StyleCard({
  style: { usage, availability, problem },
  all,
  onNotice
}: {
  style: FamilyStyle
  all: StoredFont[]
  onNotice: (notice: Notice) => void
}): JSX.Element {
  const input = useRef<HTMLInputElement>(null)
  const lines: string[] = [t('family.usedBy', { count: usage.nodeCount })]
  let status: string

  if (availability.kind === 'catalog') {
    const build = catalogEntry(usage)?.build
    status = t('family.free')
    lines.push(
      t('family.downloaded', {
        version: build === undefined ? '' : t('family.version', { version: build })
      })
    )
  } else if (availability.kind === 'uploaded') {
    const file = availability.font
    const version = file.facts?.version
    status = t('family.saved', { size: formatBytes(file.byteLength) })
    lines.push(`${file.fileName}${version === undefined ? '' : t('family.version', { version })}`)
    const trouble = describeFileProblem(file)
    if (trouble !== null) lines.push(trouble)
  } else {
    status = t('family.missing')
    lines.push(t('family.willOutline'))
  }

  return (
    <div class={`panel${problem ? ' panel-warn' : ''}`}>
      <div>
        <div class="panel-head">
          <span class="strong grow">{usage.style}</span>
          <span class={problem ? 'warn' : 'soft'}>{status}</span>
        </div>
        {lines.map((line) => (
          <p key={line} class="soft">
            {line}
          </p>
        ))}
      </div>
      <div class="panel-row">
        <Button onClick={() => input.current?.click()}>
          {t(
            availability.kind === 'missing'
              ? 'stops.addFile'
              : availability.kind === 'uploaded'
                ? 'family.replaceFile'
                : 'family.ownFile'
          )}
        </Button>
        {availability.kind === 'uploaded' ? (
          <Button
            danger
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
        <input
          ref={input}
          type="file"
          accept=".ttf,.otf,.ttc,.otc"
          hidden
          onChange={(event) => {
            const file = event.currentTarget.files?.[0]
            event.currentTarget.value = ''
            if (file !== undefined) void uploadFontFile(file, usage, all, onNotice)
          }}
        />
      </div>
    </div>
  )
}
