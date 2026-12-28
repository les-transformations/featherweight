import { t } from '../lib/i18n'
import { EditorKind } from '../lib/types'

export type UnitWords = { unit: string; units: string; Unit: string }

export function unitWords(editor: EditorKind): UnitWords {
  const unit = t(editor === 'slides' ? 'unit.slide' : 'unit.frame')
  const units = t(editor === 'slides' ? 'unit.slides' : 'unit.frames')
  return { unit, units, Unit: unit.charAt(0).toUpperCase() + unit.slice(1) }
}
