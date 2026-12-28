import { availabilityOf, FontAvailability, storedFileProblem } from './fontStatus'
import { FontUsage, StoredFont } from './types'

export type FamilyStyle = {
  usage: FontUsage
  availability: FontAvailability
  problem: boolean
}

export type FontFamilyRow = {
  family: string
  styles: FamilyStyle[]
  problems: number
  storedBytes: number
  allCatalog: boolean
}

export function fontFamilies(
  fonts: readonly FontUsage[],
  stored: readonly StoredFont[],
  needed: readonly FontUsage[] = fonts
): FontFamilyRow[] {
  const byFamily = new Map<string, FamilyStyle[]>()

  for (const usage of fonts) {
    const availability = availabilityOf(usage, stored)
    const problem =
      needed.includes(usage) &&
      (availability.kind === 'missing' ||
        (availability.kind === 'uploaded' && storedFileProblem(availability.font) !== null))

    const found = byFamily.get(usage.family)
    if (found === undefined) byFamily.set(usage.family, [{ usage, availability, problem }])
    else found.push({ usage, availability, problem })
  }

  const rows: FontFamilyRow[] = []
  for (const [family, styles] of byFamily) {
    const sorted = [...styles].sort((a, b) => Number(b.problem) - Number(a.problem))
    rows.push({
      family,
      styles: sorted,
      problems: styles.filter((style) => style.problem).length,
      storedBytes: styles.reduce(
        (sum, style) =>
          sum + (style.availability.kind === 'uploaded' ? style.availability.font.byteLength : 0),
        0
      ),
      allCatalog: styles.every((style) => style.availability.kind === 'catalog')
    })
  }

  return rows.sort((a, b) => b.problems - a.problems || a.family.localeCompare(b.family, undefined))
}

export function visibleStyles(
  row: FontFamilyRow,
  limit: number
): { shown: FamilyStyle[]; rest: number } {
  if (row.styles.length <= limit) return { shown: row.styles, rest: 0 }
  const keep = Math.max(limit, row.problems)
  return { shown: row.styles.slice(0, keep), rest: row.styles.length - keep }
}
