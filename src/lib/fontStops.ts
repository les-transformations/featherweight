import { fontKey } from './fontInventory'
import { isGoogleFamily } from './googleFonts'
import { availabilityOf, storedFileProblem } from './fontStatus'
import { FontUsage, StoredFont, TextReject } from './types'

/**
 * A font the export can't put into the PDF. Its text would turn into outlines without anyone noticing, so the
 * export waits until there is a file for it, or until the user chooses outlines for it.
 */
export type FontStop = {
  family: string
  fonts: FontUsage[]
  /**
   * Not a free Google font, a Google font in a style that has no file of its own (some variable fonts), an added
   * file that can't be used, or a download that failed
   */
  why: 'missing' | 'style' | 'unusable' | 'failed'
  outlined: boolean
}

const ORDER: ReadonlyArray<FontStop['why']> = ['missing', 'style', 'unusable', 'failed']

/** Leaves out the fonts whose text stays a drawing whatever happens, such as rotated text */
export function neededFonts(
  fonts: readonly FontUsage[],
  rejects: readonly TextReject[]
): FontUsage[] {
  const drawings = new Set(rejects.map((reject) => reject.nodeId))
  return fonts.filter((font) => font.nodeIds.some((id) => !drawings.has(id)))
}

function trouble(
  font: FontUsage,
  stored: readonly StoredFont[],
  failed: ReadonlySet<string>
): FontStop['why'] | null {
  const availability = availabilityOf(font, stored)
  if (availability.kind === 'missing') return isGoogleFamily(font.family) ? 'style' : 'missing'
  if (availability.kind === 'uploaded') {
    return storedFileProblem(availability.font) === null ? null : 'unusable'
  }
  return failed.has(fontKey(font)) ? 'failed' : null
}

/** One entry per family. `failed` has the downloads that did not work, `outlined` the families the user let go */
export function fontStops(
  needed: readonly FontUsage[],
  stored: readonly StoredFont[],
  failed: ReadonlySet<string>,
  outlined: ReadonlySet<string>
): FontStop[] {
  const byFamily = new Map<string, FontStop>()
  for (const font of needed) {
    const why = trouble(font, stored, failed)
    if (why === null) continue
    const found = byFamily.get(font.family)
    if (found === undefined) {
      const { family } = font
      byFamily.set(family, { family, fonts: [font], why, outlined: outlined.has(family) })
      continue
    }
    found.fonts.push(font)
    if (ORDER.indexOf(why) < ORDER.indexOf(found.why)) found.why = why
  }
  return [...byFamily.values()].sort((a, b) => a.family.localeCompare(b.family))
}
