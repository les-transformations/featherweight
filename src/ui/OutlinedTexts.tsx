import { emit } from '@create-figma-plugin/utilities'
import { JSX } from 'preact'

import { formatReason, t } from '../lib/i18n'
import { PageIssues } from '../lib/pageIssues'
import { NodesFocusHandler } from '../lib/types'
import { pageNumbers } from './PagesStep'
import { ReasonRow } from './parts'

/** Every text that will be a drawing, by reason. `issues` has one entry per page, in the order of the PDF */
export function OutlinedTexts({ issues }: { issues: readonly PageIssues[] }): JSX.Element {
  const groups = new Map<string, { layers: string[]; pages: Set<number> }>()
  issues.forEach((page, index) => {
    for (const text of page.outlined) {
      const reason = formatReason(text.reason)
      const found = groups.get(reason) ?? { layers: [], pages: new Set<number>() }
      found.layers.push(text.nodeId)
      found.pages.add(index + 1)
      groups.set(reason, found)
    }
  })
  const rows = [...groups].sort(([, a], [, b]) => b.layers.length - a.layers.length)

  if (rows.length === 0) return <p class="note">{t('outlined.none')}</p>
  return (
    <>
      <p class="note">{t('outlined.help')}</p>
      <div class="reasons">
        {rows.map(([reason, { layers, pages }]) => (
          <ReasonRow
            key={reason}
            reason={reason}
            detail={t('pages.numbers', pageNumbers([...pages]))}
            count={layers.length}
            onClick={() => emit<NodesFocusHandler>('nodes:focus', layers)}
          />
        ))}
      </div>
    </>
  )
}
