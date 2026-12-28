import { FontRef, Reason, StoredFont } from './types'

export type MatchFailure = { kind: 'no-file' | 'style-missing'; reason: Reason }

export type MatchResult = { ok: true; font: StoredFont } | ({ ok: false } & MatchFailure)

export function matchFont(ref: FontRef, available: readonly StoredFont[]): MatchResult {
  const exact = available.find((font) => font.family === ref.family && font.style === ref.style)
  if (exact !== undefined) return { ok: true, font: exact }

  const sameFamily = available.filter((font) => font.family === ref.family)
  if (sameFamily.length > 0) {
    const styles = sameFamily.map((font) => font.style).join(', ')
    return {
      ok: false,
      kind: 'style-missing',
      reason: {
        code: 'font.styleMissing',
        params: { family: ref.family, style: ref.style, styles }
      }
    }
  }

  return {
    ok: false,
    kind: 'no-file',
    reason: { code: 'font.noFile', params: { family: ref.family, style: ref.style } }
  }
}

export function unmatchedRefs(
  refs: readonly FontRef[],
  available: readonly StoredFont[]
): FontRef[] {
  const seen = new Set<string>()
  const out: FontRef[] = []

  for (const ref of refs) {
    const key = `${ref.family}\u0000${ref.style}`
    if (seen.has(key)) continue
    seen.add(key)
    if (!matchFont(ref, available).ok) out.push(ref)
  }

  return out
}
