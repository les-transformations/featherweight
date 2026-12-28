import { IconButton, IconNavigateBack24, Muted, Text } from '@create-figma-plugin/ui'
import { JSX } from 'preact'

import { t } from '../lib/i18n'

type Props = {
  title: string
  version?: string
  onBack?: () => void
  action?: { label: string; onClick: () => void; disabled?: boolean }
}

export function ScreenHeader({ title, version, onBack, action }: Props): JSX.Element {
  return (
    <div class="appHeader">
      {onBack === undefined ? null : (
        <div class="headerBack">
          <IconButton onClick={onBack} title={t('screen.back')}>
            <IconNavigateBack24 />
          </IconButton>
        </div>
      )}
      <div class="headerTitle ellipsis">
        <Text>{title}</Text>
      </div>
      {version === undefined ? null : (
        <Text>
          <Muted>v{version}</Muted>
        </Text>
      )}
      {action === undefined ? null : (
        <span
          class={`headerAction${action.disabled === true ? ' headerActionDisabled' : ''}`}
          onClick={action.disabled === true ? undefined : action.onClick}
        >
          <Text>{action.label}</Text>
        </span>
      )}
    </div>
  )
}
