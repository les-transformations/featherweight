import { JSX } from 'preact'

import { t } from '../lib/i18n'
import { ImageRow } from '../lib/preflight'

const STAGE = 80
const CAPTION = 37
const SHOWN = 4

type Props = {
  rows: ImageRow[]
  onFocus: (nodeIds: string[]) => void
}

export function SizeDiagram({ rows, onFocus }: Props): JSX.Element | null {
  if (rows.length === 0) return null

  const sized = rows.filter((row) => row.original !== null)
  if (sized.length === 0) {
    return (
      <div class="repsWait" style={`height: ${STAGE + CAPTION}px`}>
        {t('images.listUnsized')}
      </div>
    )
  }

  const finalOf = (row: ImageRow): number => {
    const original = row.original as number
    if (row.kept) return original
    return row.crop === null ? Math.min(original, row.target) : row.crop.target
  }

  const groups = new Map<number, { row: ImageRow; count: number }>()
  for (const row of sized) {
    const key = row.original as number
    const found = groups.get(key)
    if (found === undefined) groups.set(key, { row, count: 1 })
    else {
      found.count += 1
      if (row.imageHash < found.row.imageHash) found.row = row
    }
  }
  const bySize = [...groups.values()].sort(
    (a, b) =>
      (b.row.original as number) - (a.row.original as number) ||
      (a.row.imageHash < b.row.imageHash ? -1 : 1)
  )

  const at = (ratio: number): number =>
    Math.min(bySize.length - 1, Math.floor(bySize.length * ratio))
  const picks: Array<{ row: ImageRow; count: number }> = []
  for (const index of [0, at(1 / 4), at(2 / 4), at(3 / 4)]) {
    const group = bySize[index]
    if (group !== undefined && !picks.includes(group) && picks.length < SHOWN) picks.push(group)
  }
  for (const group of bySize) {
    if (!picks.includes(group) && picks.length < SHOWN) picks.push(group)
  }
  if (picks.length === 0) return null

  const top = Math.max(...picks.map((g) => g.row.original as number))
  const unit = STAGE / Math.max(1, top)

  return (
    <div class="reps">
      {picks.map(({ row, count }) => {
        const original = row.original as number
        const final = finalOf(row)
        const next =
          row.crop === null
            ? { width: final, height: final * row.aspect }
            : { width: row.crop.width, height: row.crop.height }
        return (
          <button
            key={row.imageHash}
            type="button"
            class="rep"
            title={t('images.listFind')}
            onClick={() => onFocus(row.nodeIds)}
          >
            <span class="repStage" style={`height: ${STAGE}px`}>
              <span
                class="repBox repNow"
                style={`width: ${original * unit}px; height: ${original * row.aspect * unit}px`}
              />
              <span
                class={`repBox repNext${row.kept ? ' repKept' : ''}`}
                style={`width: ${next.width * unit}px; height: ${next.height * unit}px`}
              />
            </span>

            <span class="repName">{count > 1 ? `${row.name} ×${count}` : row.name}</span>
            <span class={`repNum${row.kept ? ' repNumKept' : ''}`}>
              {row.kept
                ? t('images.repKept', { original })
                : t('images.repCut', { original, target: final })}
            </span>
          </button>
        )
      })}
    </div>
  )
}
