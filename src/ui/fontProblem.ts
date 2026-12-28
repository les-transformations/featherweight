import { weightName } from '../lib/fontInventory'
import { StoredFileProblem, storedFileProblem } from '../lib/fontStatus'
import { t } from '../lib/i18n'
import { StoredFont } from '../lib/types'

export function describeFileProblem(font: StoredFont): string | null {
  const problem = storedFileProblem(font)
  return problem === null ? null : problemText(problem, font.style)
}

export function problemText(problem: StoredFileProblem, slotStyle: string): string {
  if (problem.kind === 'variable') {
    return problem.defaultWeight === undefined
      ? t('fonts.fileVariable', { slotStyle })
      : t('fonts.fileVariableAs', { slotStyle, fileStyle: weightName(problem.defaultWeight) })
  }
  if (problem.kind === 'unusable') {
    return problem.reason.code === 'fontFile.restricted' ||
      problem.reason.code === 'fontFile.bitmapOnly'
      ? t('fonts.fileRestricted', { slotStyle })
      : t('fonts.fileUnusable', { slotStyle })
  }
  return t('fonts.fileMismatch', {
    slotStyle,
    fileStyle: weightName(problem.fileWeight, problem.fileItalic)
  })
}
