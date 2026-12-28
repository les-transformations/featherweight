import { Muted, Text, VerticalSpace } from '@create-figma-plugin/ui'
import { Fragment, JSX } from 'preact'

import { t } from '../lib/i18n'
import { FontStop } from '../lib/fontStops'
import { EditorKind, FontUsage, FrameItem, Preflight, Settings } from '../lib/types'
import { PageStrip } from './PageStrip'
import { PresetBar } from './PresetBar'
import { StatusList } from './StatusList'
import { unitWords } from './units'
import { FrameOrder } from './useFrameOrder'

export type StartTarget = 'frames' | 'fonts' | 'options' | 'outline' | 'images'

type Props = {
  items: FrameItem[]
  order: FrameOrder
  preflight: Preflight | null
  needed: FontUsage[]
  stops: FontStop[]
  settings: Settings
  editor: EditorKind
  disabled: boolean
  onChangeSettings: (next: Settings) => void
  onOpen: (target: StartTarget) => void
}

export function MainScreen({
  items,
  order,
  preflight,
  needed,
  stops,
  settings,
  editor,
  disabled,
  onChangeSettings,
  onOpen
}: Props): JSX.Element {
  return (
    <Fragment>
      <VerticalSpace space="medium" />
      <PresetBar
        settings={settings}
        disabled={disabled}
        onChange={onChangeSettings}
        onOpenImages={() => onOpen('images')}
      />
      <VerticalSpace space="large" />

      {items.length === 0 ? (
        <Fragment>
          <div class="emptyCard">
            {editor === 'slides' ? (
              <Text>{t('frames.emptySlides')}</Text>
            ) : (
              <Fragment>
                <Text>{t('frames.empty')}</Text>
                <VerticalSpace space="extraSmall" />
                <Text>
                  <Muted>{t('frames.emptyHint')}</Muted>
                </Text>
              </Fragment>
            )}
          </div>

          <VerticalSpace space="small" />
          <Text>
            <Muted>{t('app.promise', unitWords(editor))}</Muted>
          </Text>
        </Fragment>
      ) : (
        <Fragment>
          <StatusList
            items={order.visible}
            preflight={preflight}
            needed={needed}
            stops={stops}
            settings={settings}
            editor={editor}
            onGo={onOpen}
          />
          <PageStrip items={order.visible} onGo={() => onOpen('frames')} />
        </Fragment>
      )}
    </Fragment>
  )
}
