import { Muted, Text } from '@create-figma-plugin/ui'
import { JSX } from 'preact'

import { t } from '../lib/i18n'
import { FrameItem } from '../lib/types'
import { useThumbUrl } from './FrameList'

export const PAGES_SHOWN = 4

type Props = {
  items: FrameItem[]
  onGo: () => void
}

export function PageStrip({ items, onGo }: Props): JSX.Element | null {
  if (items.length === 0) return null
  const rest = items.length - PAGES_SHOWN

  return (
    <div class="pageStrip">
      <div class="pageStripHead">
        <Text>
          <Muted>{t('start.pagesTitle')}</Muted>
        </Text>
        {items.length < 2 ? null : (
          <button type="button" class="linkButton" onClick={onGo}>
            {t('tab.order')}
          </button>
        )}
      </div>
      <div class="pageStripRow">
        {items.slice(0, PAGES_SHOWN).map((item, index) => (
          <Page key={item.id} item={item} index={index} />
        ))}
        {rest <= 0 ? null : (
          <div class="pageMore">
            <Text>
              <Muted>{t('start.pagesMore', { count: rest })}</Muted>
            </Text>
          </div>
        )}
      </div>
    </div>
  )
}

function Page({ item, index }: { item: FrameItem; index: number }): JSX.Element {
  const url = useThumbUrl(item.thumb)

  return (
    <div class="pageCell" title={item.name}>
      <div class="pageThumb">
        {url === null ? null : <img class="pageThumbImg" src={url} alt="" />}
      </div>
      <div class="pageNo">
        <Text>
          <Muted>{index + 1}</Muted>
        </Text>
      </div>
    </div>
  )
}
