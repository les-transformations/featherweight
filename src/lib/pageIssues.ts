import { fontKey } from './fontInventory'
import { FontStop, neededFonts } from './fontStops'
import { outlinedTexts } from './preflight'
import { FontUsage, PageScan, Reason, TextReject } from './types'

export type PageIssues = {
  /** Text that goes into the PDF as a drawing */
  outlined: TextReject[]
  /** Fonts that keep the export from starting */
  missing: FontUsage[]
}

export type PageNotice =
  | { kind: 'textOff' }
  | { kind: 'fonts'; families: string[]; pages: number[] }
  | { kind: 'outlined'; count: number; reasons: ReasonCount[]; pages: number[] }

export type ReasonCount = { reason: Reason; count: number }

export function issuesOf(scan: PageScan, stops: readonly FontStop[]): PageIssues {
  const keys = (outlined: boolean): Set<string> =>
    new Set(
      stops
        .filter((stop) => stop.outlined === outlined)
        .flatMap((stop) => stop.fonts)
        .map(fontKey)
    )
  const chosen = keys(true)
  const open = keys(false)
  return {
    outlined: outlinedTexts(
      scan.textRejects,
      scan.fonts.filter((font) => chosen.has(fontKey(font)))
    ),
    missing: neededFonts(scan.fonts, scan.textRejects).filter((font) => open.has(fontKey(font)))
  }
}

/** What to look at before going on. `issues` has one entry per page, in the order of the PDF */
export function pageNotices(embedText: boolean, issues: readonly PageIssues[]): PageNotice[] {
  if (!embedText) return [{ kind: 'textOff' }]

  const pagesWith = (has: (page: PageIssues) => boolean): number[] =>
    issues.flatMap((page, index) => (has(page) ? [index + 1] : []))
  const notices: PageNotice[] = []

  const missing = issues.flatMap((page) => page.missing)
  if (missing.length > 0) {
    notices.push({
      kind: 'fonts',
      families: [...new Set(missing.map((font) => font.family))].sort((a, b) => a.localeCompare(b)),
      pages: pagesWith((page) => page.missing.length > 0)
    })
  }

  const outlined = issues.flatMap((page) => page.outlined)
  if (outlined.length > 0) {
    notices.push({
      kind: 'outlined',
      count: outlined.length,
      reasons: countReasons(outlined.map((text) => text.reason)),
      pages: pagesWith((page) => page.outlined.length > 0)
    })
  }
  return notices
}

export function countReasons(all: readonly Reason[]): ReasonCount[] {
  const groups = new Map<string, ReasonCount>()
  for (const reason of all) {
    const key = `${reason.code}:${JSON.stringify(reason.params ?? {})}`
    const found = groups.get(key)
    if (found === undefined) groups.set(key, { reason, count: 1 })
    else found.count += 1
  }
  return [...groups.values()].sort((a, b) => b.count - a.count)
}
