import { JSX } from 'preact'

import { MessageKey, t } from '../lib/i18n'

export type TabId = 'start' | 'order' | 'fonts' | 'images' | 'options' | 'result'

export const TAB_IDS: readonly TabId[] = ['start', 'order', 'fonts', 'images', 'options', 'result']

const LABELS: Record<TabId, MessageKey> = {
  start: 'tab.start',
  order: 'tab.order',
  fonts: 'tab.fonts',
  images: 'tab.images',
  options: 'tab.options',
  result: 'tab.result'
}

type Props = {
  active: TabId
  problems: readonly TabId[]
  disabled: readonly TabId[]
  onSelect: (tab: TabId) => void
}

export function TabBar({ active, problems, disabled, onSelect }: Props): JSX.Element {
  return (
    <div class="tabBar" role="tablist">
      {TAB_IDS.map((id) => {
        const label = t(LABELS[id])
        const warn = problems.includes(id)
        const off = disabled.includes(id)
        const classes = [
          'tabItem',
          id === active ? 'tabItemOn' : '',
          warn ? 'tabItemWarn' : ''
        ].filter((name) => name !== '')

        return (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={id === active}
            aria-label={warn ? t('tab.needsAttention', { label }) : undefined}
            class={classes.join(' ')}
            disabled={off}
            onClick={() => onSelect(id)}
          >
            <span class="tabLabel">
              {label}
              {warn ? <i class="tabDot" /> : null}
            </span>
          </button>
        )
      })}
    </div>
  )
}
