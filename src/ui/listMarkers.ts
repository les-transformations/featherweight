import { MarkerPlan, planMarkers } from '../lib/listMarker'
import { contoursOf, formatAt, formatIndex, readIndex } from '../lib/listNumbers'
import { SvgRun } from '../lib/svgText'
import { locateRun } from '../lib/textLinks'
import { TextRunSource } from '../lib/types'
import { FontProbe } from './fontkitAdapter'
import { letterShapeOf } from './letterShape'

export type Marker = Omit<MarkerPlan, 'text'> & { text: string }

/** The bullet or number of every list item in a layer. Null when a number can't be read for certain */
export async function markersOf(
  source: TextRunSource,
  runs: readonly SvgRun[],
  probeOf: (run: SvgRun) => Promise<FontProbe | undefined>
): Promise<Marker[] | null> {
  const plans = planMarkers(source.characters, source.segments, runs, locateRun)
  if (plans.every((plan) => plan.text !== null)) return plans as Marker[]

  const contours = source.outline === undefined ? null : contoursOf(source.outline)
  if (contours === null) return null

  const out: Marker[] = []
  let above: number | null = null
  for (const plan of plans) {
    if (plan.text !== null) {
      out.push({ ...plan, text: plan.text })
      continue
    }
    const run = runs[plan.runIndex]
    const probe = await probeOf(run)
    if (probe === undefined) return null
    const format = formatAt(plan.level)
    const next: number | null = plan.continues ? (above ?? 0) + 1 : null
    const index = readIndex(contours, run, format, letterShapeOf(probe), next)
    if (index === null || (next !== null && index !== next)) return null
    above = index
    out.push({ ...plan, text: `${formatIndex(format, index)}.` })
  }
  return out
}
