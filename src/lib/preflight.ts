import { planImageTargets, shouldShrink } from './imageTarget'
import { FontUsage, FrameItem, Preflight, Reason, Settings, TextReject } from './types'

export type ImageForecast = {
  total: number
  shrink: number
  tiny: number
  unsized: number
}

export function forecastImages(preflight: Preflight, settings: Settings): ImageForecast {
  const all = new Set<string>()
  const shrink = new Set<string>()

  for (const frame of preflight.frames) {
    for (const usage of frame.images) all.add(usage.imageHash)

    for (const plan of planImageTargets(frame.images, settings, preflight.imageSizes)) {
      const edge = preflight.imageEdges[plan.imageHash]
      if (edge === undefined) continue
      if (shouldShrink(edge, plan.targetLongEdge)) shrink.add(plan.imageHash)
    }
  }

  let tiny = 0
  let unsized = 0
  for (const hash of all) {
    const edge = preflight.imageEdges[hash]
    if (edge === undefined) unsized += 1
    else if (edge <= settings.minEdge) tiny += 1
  }

  return { total: all.size, shrink: shrink.size, tiny, unsized }
}

/** Every text that ends up as a drawing: by what it is, or because the user chose outlines for its font */
export function outlinedTexts(
  structural: readonly TextReject[],
  chosen: readonly FontUsage[]
): TextReject[] {
  const byNode = new Map<string, TextReject>()
  for (const reject of structural) byNode.set(reject.nodeId, reject)

  for (const font of chosen) {
    for (const nodeId of font.nodeIds) {
      if (byNode.has(nodeId)) continue
      byNode.set(nodeId, {
        nodeId,
        name: '',
        reason: { code: 'reject.outlineChosen', params: { family: font.family, style: font.style } }
      })
    }
  }

  return [...byNode.values()]
}

export function uniformSize(items: readonly FrameItem[]): { width: number; height: number } | null {
  const [first] = items
  if (first === undefined) return null
  const same = items.every((item) => item.width === first.width && item.height === first.height)
  return same ? { width: first.width, height: first.height } : null
}

export function unifyMissingGlyphs<T extends { reason: Reason }>(items: readonly T[]): T[] {
  const chars = new Set<string>()
  let exact = true
  let summed = 0
  for (const item of items) {
    if (item.reason.code !== 'font.missingGlyphs') continue
    const sample = String(item.reason.params?.sample ?? '')
    const count = Number(item.reason.params?.count ?? 0)
    for (const char of sample) chars.add(char)
    if (count > [...sample].length) exact = false
    summed += count
  }
  if (chars.size === 0) return [...items]

  const merged: Reason = {
    code: 'font.missingGlyphs',
    params: { count: exact ? chars.size : summed, sample: [...chars].slice(0, 6).join('') }
  }
  return items.map((item) =>
    item.reason.code === 'font.missingGlyphs' ? { ...item, reason: merged } : item
  )
}

export function groupReasons(
  all: readonly { reason: string; id: string }[]
): Array<{ reason: string; count: number; ids: string[] }> {
  const groups = new Map<string, string[]>()
  for (const { reason, id } of all) {
    const ids = groups.get(reason)
    if (ids === undefined) groups.set(reason, [id])
    else ids.push(id)
  }
  return [...groups.entries()]
    .map(([reason, ids]) => ({ reason, count: ids.length, ids }))
    .sort((a, b) => b.count - a.count)
}
