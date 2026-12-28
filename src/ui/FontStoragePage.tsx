import { IconClose16 } from '@create-figma-plugin/ui'
import { emit } from '@create-figma-plugin/utilities'
import { JSX } from 'preact'
import { useState } from 'preact/hooks'

import { fontKey } from '../lib/fontInventory'
import { formatBytes, usedBytes } from '../lib/fontStore'
import { t } from '../lib/i18n'
import {
  CLIENT_STORAGE_LIMIT,
  FontClearHandler,
  FontDeleteHandler,
  FontUsage,
  StoredFont
} from '../lib/types'
import { Button, IconButton, LinkButton } from './parts'

/** The font files that are kept in the plugin, the ones these pages don't use first */
export function FontStoragePage({
  stored,
  fonts
}: {
  stored: StoredFont[]
  fonts: FontUsage[]
}): JSX.Element {
  const [asking, setAsking] = useState(false)
  const inUse = new Set(fonts.map(fontKey))
  const share = Math.min(1, usedBytes(stored) / CLIENT_STORAGE_LIMIT)
  const rows = [...stored].sort(
    (a, b) =>
      Number(inUse.has(fontKey(a))) - Number(inUse.has(fontKey(b))) || b.byteLength - a.byteLength
  )

  if (rows.length === 0) return <p class="note">{t('storage.empty')}</p>
  return (
    <>
      <div>
        <div class="panel-head">
          <span class="grow">
            {t('storage.used', {
              used: formatBytes(usedBytes(stored)),
              limit: formatBytes(CLIENT_STORAGE_LIMIT)
            })}
          </span>
          {asking ? null : (
            <LinkButton danger onClick={() => setAsking(true)}>
              {t('storage.clear')}
            </LinkButton>
          )}
        </div>
        <div class={`progress${share >= 0.9 ? ' progress-full' : ''}`}>
          <div style={`width: ${share * 100}%`} />
        </div>
      </div>
      {asking ? (
        <div class="panel">
          <p>{t('storage.clearAsk', { count: rows.length })}</p>
          <div class="panel-row">
            <Button
              danger
              onClick={() => {
                emit<FontClearHandler>('fonts:clear')
                setAsking(false)
              }}
            >
              {t('storage.clear')}
            </Button>
            <Button onClick={() => setAsking(false)}>{t('app.cancel')}</Button>
          </div>
        </div>
      ) : null}
      <div>
        {rows.map((font) => {
          const name = `${font.family} ${font.style}`
          return (
            <div class="stored" key={fontKey(font)}>
              <div class="stored-text">
                <div class="cut medium">{name}</div>
                <div class="cut soft">
                  {font.fileName} · {formatBytes(font.byteLength)}
                </div>
              </div>
              <span class="soft">
                {t(inUse.has(fontKey(font)) ? 'storage.inUse' : 'storage.unused')}
              </span>
              <IconButton
                label={t('storage.delete', { font: name })}
                onClick={() =>
                  emit<FontDeleteHandler>('font:delete', { family: font.family, style: font.style })
                }
              >
                <IconClose16 />
              </IconButton>
            </div>
          )
        })}
      </div>
    </>
  )
}
