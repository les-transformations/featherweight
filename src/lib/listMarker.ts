import { inReadingOrder } from './readingOrder'

export const INDENT_STEP = 1.5
export const BULLET_INK_CENTER = INDENT_STEP / 2
export const NUMBER_INK_RIGHT = 0.4

export type ListKind = 'ORDERED' | 'UNORDERED'

const BULLET = '•'

export function startsParagraph(characters: string, offset: number): boolean {
  if (offset <= 0) return true
  return characters[offset - 1] === '\n'
}

export function markerInkAnchor(
  kind: ListKind,
  textX: number,
  fontSize: number
): { edge: 'center' | 'right'; x: number } {
  return kind === 'ORDERED'
    ? { edge: 'right', x: textX - NUMBER_INK_RIGHT * fontSize }
    : { edge: 'center', x: textX - BULLET_INK_CENTER * fontSize }
}

function isRtlChar(code: number): boolean {
  return (
    (code >= 0x0590 && code <= 0x08ff) ||
    (code >= 0xfb1d && code <= 0xfdff) ||
    (code >= 0xfe70 && code <= 0xfeff) ||
    (code >= 0x10800 && code <= 0x10fff) ||
    (code >= 0x1e800 && code <= 0x1efff)
  )
}

function isLtrChar(code: number): boolean {
  if (code < 0x0041) return false
  if (code >= 0x0041 && code <= 0x02ff) return true
  if (code >= 0x0370 && code <= 0x058f) return true
  if (code >= 0x0900 && code <= 0x1fff) return true
  if (code >= 0x2c00 && code <= 0xd7ff) return true
  if (code >= 0xf900 && code <= 0xfb17) return true
  if (code >= 0xff21 && code <= 0xffdc) return true
  if (code >= 0x20000 && code <= 0x3ffff) return true
  return false
}

export function isRtlParagraph(text: string): boolean {
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 0
    if (isRtlChar(code)) return true
    if (isLtrChar(code)) return false
  }
  return false
}

export function hasRtlListParagraph(
  characters: string,
  segments: ReadonlyArray<{ start: number; end: number; listType: string }>
): boolean {
  let at = 0
  for (const line of characters.split('\n')) {
    const listed = segments.some(
      (segment) => segment.listType !== 'NONE' && at >= segment.start && at < segment.end
    )
    if (listed && isRtlParagraph(line)) return true
    at += line.length + 1
  }
  return false
}

export type MarkerPlan = {
  runIndex: number
  /** Null for a numbered item: its number is read from Figma's outlines */
  text: string | null
  level: number
  /** The item right above is numbered on the same level, so this one must be the next number */
  continues: boolean
  edge: 'center' | 'right'
  x: number
  fontSize: number
}

type MarkerRun = { text: string; x: number; y: number; fontSize: number }

export function planMarkers(
  characters: string,
  segments: ReadonlyArray<{ start: number; end: number; listType: string; indentation: number }>,
  runs: ReadonlyArray<MarkerRun>,
  locate: (
    characters: string,
    cursor: number,
    runText: string
  ) => { start: number; end: number } | null
): MarkerPlan[] {
  const ordered = inReadingOrder(
    runs.map((run, runIndex) => ({ run, runIndex, x: run.x, y: run.y }))
  )

  const heads: Array<{ runIndex: number; at: number; run: MarkerRun }> = []
  let cursor = 0
  for (const { run, runIndex } of ordered) {
    if (run.text === '') continue
    const located = locate(characters, cursor, run.text)
    if (located === null) continue
    cursor = located.end
    if (startsParagraph(characters, located.start)) {
      heads.push({ runIndex, at: located.start, run })
    }
  }

  const segmentAt = (at: number): { listType: string; indentation: number } | undefined =>
    segments.find((segment) => at >= segment.start && at < segment.end)

  const plans: MarkerPlan[] = []
  let above: { index: number; level: number } | null = null
  heads.forEach((head, index) => {
    const segment = segmentAt(head.at)
    if (segment === undefined || segment.listType === 'NONE') return
    const kind: ListKind = segment.listType === 'ORDERED' ? 'ORDERED' : 'UNORDERED'
    const level = Math.max(1, segment.indentation)
    const anchor = markerInkAnchor(kind, head.run.x, head.run.fontSize)
    plans.push({
      runIndex: head.runIndex,
      text: kind === 'ORDERED' ? null : BULLET,
      level,
      continues: above !== null && above.index === index - 1 && above.level === level,
      edge: anchor.edge,
      x: anchor.x,
      fontSize: head.run.fontSize
    })
    above = kind === 'ORDERED' ? { index, level } : null
  })
  return plans
}
