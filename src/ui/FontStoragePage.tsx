import {
  Button,
  IconButton,
  IconTrash24,
  Muted,
  Text,
  VerticalSpace
} from '@create-figma-plugin/ui'
import { emit } from '@create-figma-plugin/utilities'
import { Fragment, JSX } from 'preact'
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

type Props = {
  stored: StoredFont[]
  fonts: FontUsage[]
  disabled: boolean
}

export function FontStoragePage({ stored, fonts, disabled }: Props): JSX.Element {
  const [asking, setAsking] = useState(false)
  const inUse = new Set(fonts.map((font) => fontKey(font)))
  const used = usedBytes(stored)
  const share = Math.min(1, used / CLIENT_STORAGE_LIMIT)

  const rows = [...stored].sort((a, b) => {
    const mine = Number(inUse.has(fontKey(a))) - Number(inUse.has(fontKey(b)))
    return mine || b.byteLength - a.byteLength
  })

  return (
    <Fragment>
      <VerticalSpace space="small" />
      <div class="rowBetween">
        <Text>
          <Muted>
            {t('fonts.storageUsage', {
              used: formatBytes(used),
              limit: formatBytes(CLIENT_STORAGE_LIMIT)
            })}
          </Muted>
        </Text>
        {rows.length === 0 || asking ? null : (
          <button type="button" class="linkButton danger" onClick={() => setAsking(true)}>
            {t('storage.clear')}
          </button>
        )}
      </div>
      <div class="storageBar">
        <div
          class={share >= 0.9 ? 'storageBarFill warn' : 'storageBarFill'}
          style={`width: ${share * 100}%`}
        />
      </div>
      {asking ? (
        <div class="storageAsk">
          <div class="storageAskText">
            <Text>{t('storage.clearAsk', { count: rows.length })}</Text>
          </div>
          <div class="storageAskButtons">
            <Button
              danger
              disabled={disabled}
              onClick={() => {
                emit<FontClearHandler>('fonts:clear')
                setAsking(false)
              }}
            >
              {t('storage.clearGo')}
            </Button>
            <Button onClick={() => setAsking(false)} secondary>
              {t('app.cancel')}
            </Button>
          </div>
        </div>
      ) : null}
      {rows.length === 0 ? (
        <Fragment>
          <VerticalSpace space="medium" />
          <Text>
            <Muted>{t('storage.empty')}</Muted>
          </Text>
        </Fragment>
      ) : (
        <div class="storageList">
          <div class="storageListTitle">
            <Text>
              <Muted>{t('storage.listTitle')}</Muted>
            </Text>
          </div>
          {rows.map((font) => {
            const mine = inUse.has(fontKey(font))
            return (
              <div class="storageRow" key={fontKey(font)}>
                <div class="storageRowBody">
                  <div class="ellipsis">
                    <Text>
                      {font.family} {font.style}
                    </Text>
                  </div>
                  <div class="storageRowMeta ellipsis">
                    <Text>
                      <Muted>
                        {font.fileName} · {formatBytes(font.byteLength)}
                      </Muted>
                    </Text>
                  </div>
                </div>

                <span class="storageRowUse">
                  <Text>
                    <Muted>{t(mine ? 'storage.inUse' : 'storage.unused')}</Muted>
                  </Text>
                </span>
                <IconButton
                  aria-label={t('fonts.deleteFor', { font: `${font.family} ${font.style}` })}
                  disabled={disabled}
                  onClick={() =>
                    emit<FontDeleteHandler>('font:delete', {
                      family: font.family,
                      style: font.style
                    })
                  }
                  title={t('fonts.delete')}
                >
                  <IconTrash24 />
                </IconButton>
              </div>
            )
          })}
        </div>
      )}
    </Fragment>
  )
}
