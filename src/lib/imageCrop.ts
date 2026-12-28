import {
  cropWindow,
  enclosingRect,
  fillWindow,
  isWhole,
  PaintWindow,
  pieceTransform
} from './cropWindow'
import { PixelSize } from './imageDensity'
import { ImagePlan, planImageTargets, scaledSize, Transform } from './imageTarget'
import { CropRect, ImageUsage, Settings } from './types'

export const CROP_RULES = {
  minSavingSameDensity: 0.05,
  sharperFrom: 1.5,
  minSavingSharper: 0.01,
  maxPiecesPerImage: 12,
  maxPiecePixelRatio: 1
} as const

export type CropVerdict = {
  crop: boolean
  saving: number
  sharper: boolean
}

export function chooseCrop(
  wholeBytes: number,
  pieceBytes: number,
  densityGain: number
): CropVerdict {
  const saving = wholeBytes <= 0 ? 0 : 1 - pieceBytes / wholeBytes
  const sharper = densityGain >= CROP_RULES.sharperFrom
  const need = sharper ? CROP_RULES.minSavingSharper : CROP_RULES.minSavingSameDensity
  return { crop: saving >= need, saving, sharper }
}

export type PieceFill = { nodeId: string; fillIndex: number; imageTransform: Transform }

export type PiecePlan = {
  rect: CropRect
  targetLongEdge: number
  fills: PieceFill[]
}

export type CropPlan = {
  imageHash: string
  pieces: PiecePlan[]
  densityGain: number
  piecePixels: number
}

export type FrameImagePlan = { plans: ImagePlan[]; crops: Map<string, CropPlan> }

export function frameImagePlan(
  usages: readonly ImageUsage[],
  settings: Pick<Settings, 'multiplier' | 'maxEdge' | 'minEdge'>,
  sizes: Record<string, PixelSize>
): FrameImagePlan {
  const plans = planImageTargets(usages, settings, sizes)
  const crops = new Map(
    planCrops(usages, settings, sizes, plans).map((plan) => [plan.imageHash, plan])
  )
  return { plans, crops }
}

export function windowOf(usage: ImageUsage, source: PixelSize): PaintWindow | null {
  if (usage.scaleMode === 'CROP') {
    return usage.cropTransform === undefined ? null : cropWindow(usage.cropTransform)
  }
  if (usage.scaleMode === 'FILL') {
    const box = usage.localSize
    if (box === undefined) return null
    if (
      !Number.isFinite(box.width) ||
      !Number.isFinite(box.height) ||
      box.width <= 0 ||
      box.height <= 0
    )
      return null
    return fillWindow(box, source, usage.paintRotation ?? 0)
  }
  return null
}

const clamp = (value: number, low: number, high: number): number =>
  Math.min(high, Math.max(low, value))

function pieceTarget(
  rect: CropRect,
  source: PixelSize,
  whole: PixelSize,
  own: number,
  maxEdge: number
): number | null {
  const long = Math.max(rect.w, rect.h)
  let low = Math.min(long, own)
  let high = Math.min(long, maxEdge)
  const enough = (target: number): boolean => {
    const size = scaledSize(rect.w, rect.h, target)
    return (
      (size.width + 0.5) * source.width >= whole.width * rect.w &&
      (size.height + 0.5) * source.height >= whole.height * rect.h
    )
  }
  if (!enough(high)) return null
  while (low < high) {
    const mid = Math.floor((low + high) / 2)
    if (enough(mid)) high = mid
    else low = mid + 1
  }
  return Math.max(own, low)
}

export function planCrops(
  usages: readonly ImageUsage[],
  settings: Pick<Settings, 'multiplier' | 'maxEdge' | 'minEdge'>,
  sizes: Record<string, PixelSize>,
  plans: readonly ImagePlan[]
): CropPlan[] {
  const out: CropPlan[] = []

  for (const plan of plans) {
    const source = sizes[plan.imageHash]
    if (source === undefined) continue
    const long = Math.max(source.width, source.height)
    const T0 = plan.targetLongEdge
    if (T0 >= long) continue
    const whole = scaledSize(source.width, source.height, T0)

    const mine = usages.filter((usage) => usage.imageHash === plan.imageHash)
    const pieces = new Map<string, PiecePlan>()
    let possible = mine.length > 0

    for (const usage of mine) {
      if (usage.fillIndex === undefined) {
        possible = false
        break
      }
      const window = windowOf(usage, source)
      if (window === null || isWhole(window.bbox)) {
        possible = false
        break
      }

      const own = clamp(
        Math.ceil(Math.max(usage.width, usage.height) * settings.multiplier),
        settings.minEdge,
        settings.maxEdge
      )
      const rect = enclosingRect(window.bbox, source)
      const targetLongEdge = pieceTarget(rect, source, whole, own, settings.maxEdge)
      if (targetLongEdge === null) {
        possible = false
        break
      }
      const key = `${rect.x0},${rect.y0},${rect.w},${rect.h}|${targetLongEdge}`
      const piece = pieces.get(key) ?? { rect, targetLongEdge, fills: [] }
      piece.fills.push({
        nodeId: usage.nodeId,
        fillIndex: usage.fillIndex,
        imageTransform: pieceTransform(window, source, rect)
      })
      pieces.set(key, piece)
    }

    if (!possible || pieces.size === 0) continue
    if (pieces.size > CROP_RULES.maxPiecesPerImage) continue
    let densityGain = Infinity
    let piecePixels = 0
    for (const piece of pieces.values()) {
      const size = scaledSize(piece.rect.w, piece.rect.h, piece.targetLongEdge)
      piecePixels += size.width * size.height
      const gainX = (size.width * source.width) / (whole.width * piece.rect.w)
      const gainY = (size.height * source.height) / (whole.height * piece.rect.h)
      densityGain = Math.min(densityGain, gainX, gainY)
    }
    if (piecePixels > whole.width * whole.height * CROP_RULES.maxPiecePixelRatio) continue
    out.push({ imageHash: plan.imageHash, pieces: [...pieces.values()], densityGain, piecePixels })
  }

  return out
}

export function pieceKey(
  imageHash: string,
  piece: Pick<PiecePlan, 'rect' | 'targetLongEdge'>,
  settings: Pick<Settings, 'quality' | 'reencodeOpaquePng'>
): string {
  const { rect } = piece
  return `${imageHash}|${rect.x0},${rect.y0},${rect.w},${rect.h}|${piece.targetLongEdge}|${settings.quality}|${settings.reencodeOpaquePng ? 1 : 0}`
}
