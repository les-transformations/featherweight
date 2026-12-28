import { chooseCrop, frameImagePlan } from './imageCrop'
import { PixelSize } from './imageDensity'
import { KEEP_BYTES_FLOOR, keepsOriginal, shouldShrink } from './imageTarget'
import { CropRect, ImageProbeItem, ImageUsage, Settings } from './types'

export type SeenImage = { longEdge: number; bytes: number }

export function probeItemsFrom(
  usages: readonly ImageUsage[],
  settings: Pick<Settings, 'multiplier' | 'maxEdge' | 'minEdge'>,
  sizes: Record<string, PixelSize>,
  seen: ReadonlyMap<string, SeenImage>,
  cropToVisible = true
): ImageProbeItem[] {
  const { plans, crops } = frameImagePlan(usages, settings, sizes)
  if (!cropToVisible) crops.clear()
  const items: ImageProbeItem[] = []
  for (const plan of plans) {
    const info = seen.get(plan.imageHash)
    if (info === undefined) continue
    const crop = crops.get(plan.imageHash)
    const item: ImageProbeItem = {
      imageHash: plan.imageHash,
      targetLongEdge: plan.targetLongEdge,
      skip: !shouldShrink(info.longEdge, plan.targetLongEdge),
      originalBytes: info.bytes
    }
    if (crop !== undefined) {
      item.pieces = crop.pieces.map((piece) => ({
        targetLongEdge: piece.targetLongEdge,
        crop: piece.rect
      }))
      item.densityGain = crop.densityGain
    }
    items.push(item)
  }
  return items
}

export type Encoded = { bytes: number; mime: string; sized?: number }

export type EncodedLookup = {
  whole: (imageHash: string, targetLongEdge: number) => Encoded | null
  piece: (imageHash: string, crop: CropRect, targetLongEdge: number) => Encoded | null
  original: (imageHash: string) => number | null
}

export type ProbeTally = {
  totalBytes: number
  failed: number
  cropped: number
  recovered: number
}

export function tallyProbe(items: readonly ImageProbeItem[], lookup: EncodedLookup): ProbeTally {
  const tally: ProbeTally = { totalBytes: 0, failed: 0, cropped: 0, recovered: 0 }

  for (const item of items) {
    if (item.originalBytes <= KEEP_BYTES_FLOOR) {
      tally.totalBytes += item.originalBytes
      continue
    }
    if (item.skip) {
      tally.totalBytes += lookup.original(item.imageHash) ?? item.originalBytes
      continue
    }
    const whole = lookup.whole(item.imageHash, item.targetLongEdge)
    if (whole === null) {
      tally.totalBytes += item.originalBytes
      tally.failed += 1
      continue
    }
    if (keepsOriginal(item.originalBytes, whole.bytes)) {
      tally.totalBytes += lookup.original(item.imageHash) ?? item.originalBytes
      continue
    }

    let chosen: Encoded[] = [whole]
    if (item.pieces !== undefined && item.pieces.length > 0) {
      const encoded = item.pieces.map((piece) =>
        lookup.piece(item.imageHash, piece.crop, piece.targetLongEdge)
      )
      if (encoded.some((piece) => piece === null)) {
        tally.recovered += 1
      } else {
        const pieces = encoded as Encoded[]
        const sum = pieces.reduce((total, piece) => total + piece.bytes, 0)
        if (chooseCrop(whole.bytes, sum, item.densityGain ?? 1).crop) {
          chosen = pieces
          tally.cropped += 1
        }
      }
    }
    for (const piece of chosen) {
      tally.totalBytes += piece.sized ?? piece.bytes
    }
  }

  return tally
}
