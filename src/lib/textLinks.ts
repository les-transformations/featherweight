import { isIgnorable } from './ignorable'
import { TextSegment } from './types'

/** `url` is the id of a layer when `node` is set */
export type LinkSpan = { start: number; end: number; url: string; node?: true }

export function locateRun(
  characters: string,
  cursor: number,
  runText: string
): { start: number; end: number } | null {
  for (let start = cursor; start < characters.length; start += 1) {
    let i = start
    let j = 0
    while (j < runText.length) {
      if (i >= characters.length) return null
      const code = characters.codePointAt(i) ?? 0
      if (isIgnorable(code)) {
        i += 1
        continue
      }
      if (characters[i] !== runText[j]) break
      i += 1
      j += 1
    }
    if (j === runText.length) return { start, end: i }
  }
  return null
}

export function linkSpansForRun(
  characters: string,
  cursor: number,
  runText: string,
  segments: readonly TextSegment[]
): { spans: LinkSpan[]; next: number } {
  if (runText === '') return { spans: [], next: cursor }
  const located = locateRun(characters, cursor, runText)
  if (located === null) return { spans: [], next: cursor }
  const { start: at, end: runEnd } = located

  const toRun = (index: number): number => {
    let count = 0
    for (let i = at; i < index; i += 1) if (!isIgnorable(characters.codePointAt(i) ?? 0)) count += 1
    return count
  }

  const spans: LinkSpan[] = []
  for (const segment of segments) {
    const url = segment.hyperlink?.value ?? ''
    if (url === '') continue
    const node = segment.hyperlink?.type === 'NODE'
    const start = toRun(Math.max(segment.start, at))
    const end = toRun(Math.min(segment.end, runEnd))
    if (end <= start) continue
    const last = spans[spans.length - 1]
    if (last !== undefined && last.url === url && last.end === start) last.end = end
    else spans.push({ start, end, url, ...(node ? { node } : {}) })
  }
  return { spans, next: runEnd }
}
