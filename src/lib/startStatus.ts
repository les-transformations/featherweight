import { fontReadiness, uploadedProblems } from './fontStatus'
import { outlinedTexts } from './preflight'
import { FontUsage, Preflight, Reason, Settings, StoredFont } from './types'

export type StartIssue =
  | { kind: 'textOff' }
  | {
      kind: 'fontsMissing'
      fonts: number
      texts: number
      first: string
      rest: number
      auto: number
    }
  | { kind: 'fontFiles'; count: number; first: string; mismatch: boolean }
  | { kind: 'structural'; count: number; reasons: Array<{ reason: Reason; count: number }> }

export function startIssues(
  settings: Settings,
  fonts: readonly FontUsage[],
  stored: readonly StoredFont[],
  preflight: Preflight | null
): StartIssue[] {
  if (!settings.embedText) return [{ kind: 'textOff' }]
  if (preflight === null) return []

  const issues: StartIssue[] = []

  const readiness = fontReadiness(fonts, stored)
  if (readiness.missing.length > 0) {
    const [first] = readiness.missing
    issues.push({
      kind: 'fontsMissing',
      fonts: readiness.missing.length,
      texts: readiness.missingTexts,
      first: `${first.family} ${first.style}`,
      rest: readiness.missing.length - 1,
      auto: readiness.total - readiness.missing.length
    })
  }

  const files = uploadedProblems(fonts, stored)
  if (files.length > 0) {
    const [first] = files
    issues.push({
      kind: 'fontFiles',
      count: files.length,
      first: `${first.font.family} ${first.font.style}`,
      mismatch: first.problem.kind === 'mismatch'
    })
  }

  const structural = outlinedTexts(preflight.textRejects, fonts, stored).filter(
    (reject) => reject.reason.code !== 'reject.missingFont'
  )
  if (structural.length > 0) {
    issues.push({
      kind: 'structural',
      count: structural.length,
      reasons: countReasons(structural.map((reject) => reject.reason))
    })
  }

  return issues
}

function countReasons(all: readonly Reason[]): Array<{ reason: Reason; count: number }> {
  const groups = new Map<string, { reason: Reason; count: number }>()
  for (const reason of all) {
    const key = `${reason.code}:${JSON.stringify(reason.params ?? {})}`
    const found = groups.get(key)
    if (found === undefined) groups.set(key, { reason, count: 1 })
    else found.count += 1
  }
  return [...groups.values()].sort((a, b) => b.count - a.count)
}
