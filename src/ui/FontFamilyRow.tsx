import { IconChevronRight16, IconWarning16, Muted, Text } from '@create-figma-plugin/ui'
import { JSX } from 'preact'

import { FontFamilyRow as Row, visibleStyles } from '../lib/fontFamilies'
import { formatBytes } from '../lib/fontStore'
import { t } from '../lib/i18n'

const BADGES_SHOWN = 5

export function FontFamilyRow({ row, onOpen }: { row: Row; onOpen: () => void }): JSX.Element {
  const { shown, rest } = visibleStyles(row, BADGES_SHOWN)

  return (
    <button type="button" class={`famRow${row.problems > 0 ? ' famRowWarn' : ''}`} onClick={onOpen}>
      <div class="famBody">
        <div class="famHead">
          <span class="famName ellipsis">
            <Text>{row.family}</Text>
          </span>
          <span class={`famMeta${row.problems > 0 ? ' famMetaWarn' : ''}`}>
            <Text>{summary(row)}</Text>
          </span>
        </div>
        <div class="famBadges">
          {shown.map((style) => (
            <span key={style.usage.style} class={`famBadge${style.problem ? ' famBadgeWarn' : ''}`}>
              {style.problem ? <IconWarning16 /> : null}
              {style.usage.style}
            </span>
          ))}
          {rest === 0 ? null : (
            <span class="famBadgeRest">
              <Text>
                <Muted>{t('fonts.stylesMore', { count: rest })}</Muted>
              </Text>
            </span>
          )}
        </div>
      </div>
      <span class="famChevron">
        <IconChevronRight16 />
      </span>
    </button>
  )
}

function summary(row: Row): string {
  if (row.problems > 0) return t('fonts.familyMissing', { count: row.problems })
  if (row.allCatalog) return t('fonts.familyCatalog')
  if (row.storedBytes > 0) return t('fonts.familyStored', { size: formatBytes(row.storedBytes) })
  if (row.styles.some((style) => style.availability.kind === 'missing')) return t('stops.outlined')
  return t('fonts.familyMixed')
}
