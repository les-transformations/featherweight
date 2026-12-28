import { FontStop } from './fontStops'
import { FontUsage, Preflight, Reason, Settings } from './types'

export type StartIssue =
  | { kind: 'textOff' }
  | { kind: 'fontsStop' | 'fontsOutlined'; fonts: number; first: string; rest: number }
  | { kind: 'structural'; count: number; reasons: Array<{ reason: Reason; count: number }> }

export function startIssues(
  settings: Settings,
  stops: readonly FontStop[],
  preflight: Preflight | null
): StartIssue[] {
  if (!settings.embedText) return [{ kind: 'textOff' }]
  if (preflight === null) return []

  const issues: StartIssue[] = []
  for (const outlined of [false, true]) {
    const fonts = stops.filter((stop) => stop.outlined === outlined).flatMap((stop) => stop.fonts)
    if (fonts.length > 0) {
      issues.push({ kind: outlined ? 'fontsOutlined' : 'fontsStop', ...countFonts(fonts) })
    }
  }

  if (preflight.textRejects.length > 0) {
    issues.push({
      kind: 'structural',
      count: preflight.textRejects.length,
      reasons: countReasons(preflight.textRejects.map((reject) => reject.reason))
    })
  }

  return issues
}

function countFonts(fonts: readonly FontUsage[]): { fonts: number; first: string; rest: number } {
  const [first] = fonts
  return { fonts: fonts.length, first: `${first.family} ${first.style}`, rest: fonts.length - 1 }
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
