import { isWhole, paintCoverage } from './cropWindow'
import { frameImagePlan, windowOf } from './imageCrop'
import { PixelSize } from './imageDensity'
import { planImageTargets, scaledSize, shouldShrink } from './imageTarget'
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

export type ImageCropRow = {
  target: number
  cut: number
  width: number
  height: number
}

export type ImageRow = {
  imageHash: string
  name: string
  original: number | null
  target: number
  kept: boolean
  capped: boolean
  visible: number
  nodeIds: string[]
  partial: boolean
  used: number | null
  pixels: number | null
  storedPixels: number | null
  crop: ImageCropRow | null
  aspect: number
  shown: number
}

export function imageRoster(preflight: Preflight, settings: Settings): ImageRow[] {
  const sizes: Record<string, PixelSize> = preflight.imageSizes ?? {}

  type Largest = {
    name: string
    shown: number
    target: number
    visible: number
    nodeIds: string[]
    used: number | null
    crop: ImageCropRow | null
  }
  const best = new Map<string, Largest>()

  const wholeOf = new Set<string>()
  const partialOf = new Set<string>()

  for (const frame of preflight.frames) {
    type At = {
      name: string
      edge: number
      visible: number
      nodeId: string
      fillIndex: number | undefined
      window: number | null
    }
    const nameOf = new Map<string, At>()
    for (const usage of frame.images) {
      const edge = Math.max(usage.width, usage.height)
      const size = sizes[usage.imageHash]
      let window: number | null = null
      if (size !== undefined) {
        const paint = windowOf(usage, size)
        if (paint === null || isWhole(paint.bbox)) {
          wholeOf.add(usage.imageHash)
          window =
            paint !== null || usage.scaleMode === 'FIT'
              ? 1
              : usage.cropTransform === undefined
                ? null
                : paintCoverage(usage.cropTransform)
        } else {
          partialOf.add(usage.imageHash)
          const [[a, b], [c, d]] = paint.transform
          window = Math.min(1, Math.abs(a * d - b * c))
        }
      }
      const found = nameOf.get(usage.imageHash)
      if (found === undefined || edge > found.edge) {
        nameOf.set(usage.imageHash, {
          name: usage.name,
          edge,
          visible: usage.visible,
          nodeId: usage.nodeId,
          fillIndex: usage.fillIndex,
          window
        })
      }
    }

    const { plans, crops } = frameImagePlan(frame.images, settings, sizes)
    for (const plan of plans) {
      const at = nameOf.get(plan.imageHash)
      const size = sizes[plan.imageHash]
      const used = at === undefined || at.window === null ? null : at.window * at.visible
      let crop: ImageCropRow | null = null
      if (settings.cropToVisible && at !== undefined && size !== undefined) {
        const piece = crops
          .get(plan.imageHash)
          ?.pieces.find((candidate) =>
            candidate.fills.some(
              (fill) => fill.nodeId === at.nodeId && fill.fillIndex === at.fillIndex
            )
          )
        if (piece !== undefined) {
          const stored = scaledSize(piece.rect.w, piece.rect.h, piece.targetLongEdge)
          crop = {
            target: Math.max(stored.width, stored.height),
            cut: 1 - (piece.rect.w * piece.rect.h) / (size.width * size.height),
            width: stored.width,
            height: stored.height
          }
        }
      }

      const found = best.get(plan.imageHash)
      const nodeIds = [...new Set([...(found?.nodeIds ?? []), ...plan.nodeIds])]
      if (found === undefined) {
        best.set(plan.imageHash, {
          name: at?.name ?? '',
          shown: at?.edge ?? 0,
          target: plan.targetLongEdge,
          visible: at?.visible ?? 1,
          nodeIds,
          used,
          crop
        })
        continue
      }
      found.nodeIds = nodeIds
      found.target = Math.max(found.target, plan.targetLongEdge)
      if ((at?.edge ?? 0) > found.shown) {
        found.name = at?.name ?? found.name
        found.shown = at?.edge ?? found.shown
        found.visible = at?.visible ?? found.visible
        found.used = used
        found.crop = crop
      }
    }
  }

  const rows: ImageRow[] = []
  for (const [imageHash, { name, shown, target, visible, nodeIds, used, crop }] of best) {
    const edge = preflight.imageEdges[imageHash]
    const original = edge === undefined ? null : edge
    const size = sizes[imageHash]
    const aspect =
      size === undefined || size.width <= 0 || size.height <= 0
        ? 1
        : Math.min(size.width, size.height) / Math.max(size.width, size.height)
    const kept = original === null ? false : !shouldShrink(original, target)
    const wanted = Math.max(Math.ceil(shown * settings.multiplier), settings.minEdge)
    const pixels = size === undefined ? null : size.width * size.height
    let storedPixels: number | null = null
    if (size !== undefined) {
      if (kept) storedPixels = pixels
      else if (crop !== null) storedPixels = crop.width * crop.height
      else {
        const stored = scaledSize(size.width, size.height, target)
        storedPixels = stored.width * stored.height
      }
    }
    rows.push({
      imageHash,
      name,
      original,
      target,
      kept,
      capped: settings.maxEdge < wanted,
      visible,
      nodeIds,
      partial: partialOf.has(imageHash) && !wholeOf.has(imageHash),
      used,
      pixels,
      storedPixels,
      crop: kept ? null : crop,
      aspect,
      shown
    })
  }

  return rows.sort((a, b) => {
    if (a.kept !== b.kept) return a.kept ? 1 : -1
    return (b.original ?? 0) - (a.original ?? 0)
  })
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
