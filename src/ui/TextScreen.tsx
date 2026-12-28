import { IconChevronRight16, Muted, Text, VerticalSpace } from '@create-figma-plugin/ui'
import { emit } from '@create-figma-plugin/utilities'
import { Fragment, JSX } from 'preact'

import { formatReason, t } from '../lib/i18n'
import { groupReasons } from '../lib/preflight'
import { NodesFocusHandler, TextReject } from '../lib/types'

type Props = {
  rejects: TextReject[]
}

export function TextScreen({ rejects }: Props): JSX.Element {
  if (rejects.length === 0) {
    return (
      <Fragment>
        <VerticalSpace space="small" />
        <Text>
          <Muted>{t('text.none')}</Muted>
        </Text>
      </Fragment>
    )
  }

  const groups = groupReasons(
    rejects.map((reject) => ({ reason: formatReason(reject.reason), id: reject.nodeId }))
  )

  return (
    <Fragment>
      <VerticalSpace space="small" />
      <Text>
        <Muted>{t('text.help')}</Muted>
      </Text>
      <VerticalSpace space="small" />

      <div>
        {groups.map((group) => (
          <button
            key={group.reason}
            type="button"
            class="reasonRow"
            title={t('report.clickHint')}
            onClick={() => emit<NodesFocusHandler>('nodes:focus', group.ids)}
          >
            <span class="reasonWhy">
              <Text>{group.reason}</Text>
            </span>
            <span class="reasonCount">
              <Text>
                <Muted>{t('result.countUnit', { count: group.count })}</Muted>
              </Text>
            </span>
            <span class="reasonGo">
              <IconChevronRight16 />
            </span>
          </button>
        ))}
      </div>
    </Fragment>
  )
}
