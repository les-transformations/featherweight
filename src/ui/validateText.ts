import { styleForRun } from '../lib/runStyle'
import { codePointsOf, parseSvgText, ParseXml, SvgRun } from '../lib/svgText'
import { inkWidthOf, widthMismatch } from '../lib/textMetrics'
import { underlineBand, underlinesPlaceable } from '../lib/underline'
import { Reason, StoredFont, TextRunSource } from '../lib/types'
import { checkCoverage, missingCodePoints, probeFont } from './fontSource'
import { markersOf } from './listMarkers'

export type ValidationOutcome = {
  eligible: string[]
  rejected: Array<{ nodeId: string; reason: Reason }>
}

const domParse = (svg: string): Document => new DOMParser().parseFromString(svg, 'image/svg+xml')

async function findDifferingFonts(
  sources: readonly TextRunSource[],
  parseXml: ParseXml
): Promise<Map<string, { family: string; style: string; percent: number }>> {
  const differing = new Map<string, { family: string; style: string; percent: number }>()
  const checked = new Set<string>()

  for (const source of sources) {
    if (source.inkWidth === undefined) continue
    const runs = parseSvgText(source.svg, parseXml)
    if (runs.length !== 1) continue
    const run = runs[0]
    const style = styleForRun(source, run.fontWeight, run.italic, run.fontFamily)
    const key = `${style.family} ${style.style}`
    if (checked.has(key)) continue

    const probe = await probeFont({ family: style.family, style: style.style })
    if (probe === undefined) continue
    if (missingCodePoints(probe, codePointsOf([run])).length > 0) continue

    const layout = probe.layout(run.text, { ...style.features })
    const ours = inkWidthOf(
      layout,
      probe.unitsPerEm,
      run.fontSize,
      run.letterSpacing,
      run.gaps ?? []
    )
    if (ours === null) continue
    checked.add(key)
    const percent = widthMismatch(source.inkWidth, ours)
    if (percent !== null) differing.set(key, { family: style.family, style: style.style, percent })
  }

  return differing
}

/** Every underline of the layer can be put back: its letters are found and the fonts say where it goes */
async function canUnderline(
  source: TextRunSource,
  runs: readonly SvgRun[],
  fonts: ReadonlyArray<{ family: string; style: string }>
): Promise<boolean> {
  if (!source.segments.some((segment) => segment.textDecoration === 'UNDERLINE')) return true
  if (!underlinesPlaceable(source.characters, source.segments, runs)) return false
  for (const { family, style } of fonts) {
    const probe = await probeFont({ family, style })
    if (probe === undefined || underlineBand(probe, family) === null) return false
  }
  return true
}

async function canNumber(source: TextRunSource, runs: readonly SvgRun[]): Promise<boolean> {
  const markers = await markersOf(source, runs, (run) => {
    const style = styleForRun(source, run.fontWeight, run.italic, run.fontFamily)
    return probeFont({ family: style.family, style: style.style })
  })
  return markers !== null
}

export async function validateSources(
  sources: readonly TextRunSource[],
  available: readonly StoredFont[],
  options: { glyphFallback: boolean } = { glyphFallback: true },
  parseXml: ParseXml = domParse
): Promise<ValidationOutcome> {
  const outcome: ValidationOutcome = { eligible: [], rejected: [] }
  const differing = await findDifferingFonts(sources, parseXml)

  for (const source of sources) {
    const runs = parseSvgText(source.svg, parseXml)
    if (runs.length === 0) {
      outcome.rejected.push({ nodeId: source.nodeId, reason: { code: 'reject.svgEmpty' } })
      continue
    }

    const families = new Map<string, { family: string; style: string; codePoints: number[] }>()
    for (const run of runs) {
      const style = styleForRun(source, run.fontWeight, run.italic, run.fontFamily)
      const key = `${style.family} ${style.style}`
      const found = families.get(key)
      const points = codePointsOf([run])
      if (found === undefined) {
        families.set(key, { ...style, codePoints: points })
      } else {
        found.codePoints.push(...points)
      }
    }

    let reason: Reason | null = null
    for (const [key, entry] of families) {
      const differs = differing.get(key)
      if (differs !== undefined) {
        reason = {
          code: 'font.metricsDiffer',
          params: { family: differs.family, style: differs.style, percent: differs.percent }
        }
        break
      }
      const result = await checkCoverage(
        { family: entry.family, style: entry.style },
        [...new Set(entry.codePoints)],
        available,
        options
      )
      if (!result.ok) {
        reason = result.reason
        break
      }
    }

    if (reason === null && !(await canUnderline(source, runs, [...families.values()]))) {
      reason = { code: 'reject.decorated' }
    }
    if (reason === null && !(await canNumber(source, runs))) {
      reason = { code: 'reject.listNumber' }
    }

    if (reason === null) outcome.eligible.push(source.nodeId)
    else outcome.rejected.push({ nodeId: source.nodeId, reason })
  }

  return outcome
}
