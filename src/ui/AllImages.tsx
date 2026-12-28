import { emit } from '@create-figma-plugin/utilities'
import { JSX } from 'preact'

import { t } from '../lib/i18n'
import { ImageRow, imageRoster } from '../lib/preflight'
import { NodesFocusHandler, Preflight, Settings } from '../lib/types'

/** Every image of the pages: its size now, and the size it gets */
export function AllImages({
  preflight,
  settings
}: {
  preflight: Preflight
  settings: Settings
}): JSX.Element {
  const rows = imageRoster(preflight, settings)
  const sized = rows.filter((row) => row.original !== null)
  const shrink = sized.filter((row) => !row.kept).length
  const capped = sized.filter((row) => row.capped).length

  return (
    <>
      <p class="note">
        {settings.fitToSize
          ? t('images.setByTarget')
          : t(shrink === 0 ? 'images.allKept' : 'images.allSmaller', {
              total: rows.length,
              shrink,
              percent: fewerPixels(sized)
            })}
      </p>
      {capped === 0 || settings.fitToSize ? null : (
        <p class="note warn">{t('images.capped', { count: capped, max: settings.maxEdge })}</p>
      )}
      <table class="images">
        <thead>
          <tr>
            <th>{t('images.headName')}</th>
            <th>{t('images.headNow')}</th>
            <th>{t('images.headAfter')}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.imageHash}>
              <td>
                <button
                  type="button"
                  class="cut"
                  title={t('reason.show')}
                  onClick={() => emit<NodesFocusHandler>('nodes:focus', row.nodeIds)}
                >
                  {row.name}
                </button>
              </td>
              <td class="soft">{row.original === null ? '…' : `${row.original} px`}</td>
              <td class={row.kept ? 'soft' : undefined}>{after(row)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  )
}

function after(row: ImageRow): string {
  if (row.original === null) return '…'
  if (row.kept) return t('images.same')
  if (row.crop === null) return `${row.target} px`
  return `${row.crop.target} px, ${t('images.trimmed')}`
}

function fewerPixels(rows: readonly ImageRow[]): number {
  let before = 0
  let after = 0
  for (const row of rows) {
    const original = row.original ?? 0
    const source = row.pixels ?? original * original
    before += source
    after += row.storedPixels ?? (row.kept ? source : Math.min(original, row.target) ** 2)
  }
  return before === 0 ? 0 : Math.max(0, Math.round((1 - after / before) * 100))
}
