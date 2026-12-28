import { neededLongEdge, PixelSize } from './imageDensity'
import { ImageUsage, Settings } from './types'

export type { ImageUsage } from './types'

export type ImagePlan = {
  imageHash: string
  targetLongEdge: number
  nodeIds: string[]
}

export function settleDelayMs(replacedCount: number): number {
  if (replacedCount === 0) return 0
  return Math.min(4000, 400 + replacedCount * 300)
}

export type Transform = readonly [
  readonly [number, number, number],
  readonly [number, number, number]
]

export function transformScale(transform: Transform): { x: number; y: number } {
  const [[a, b], [c, d]] = transform
  return { x: Math.hypot(a, c), y: Math.hypot(b, d) }
}

export function displayedLongEdge(usage: ImageUsage): number {
  return Math.max(usage.width, usage.height)
}

export function isProcessable(usage: ImageUsage): boolean {
  return usage.scaleMode !== 'TILE' && displayedLongEdge(usage) > 0
}

export function shouldShrink(originalLongEdge: number, targetLongEdge: number): boolean {
  return originalLongEdge > targetLongEdge
}

export const KEEP_BYTES_FLOOR = 100_000

export const DENSITY_MARGIN = 1.1

export function targetFor(
  usage: ImageUsage,
  settings: Pick<Settings, 'multiplier' | 'maxEdge' | 'minEdge'>,
  source?: PixelSize | null
): number {
  const shown = Math.ceil(displayedLongEdge(usage) * settings.multiplier)
  let wanted = shown

  const needed = neededLongEdge(
    {
      width: usage.width,
      height: usage.height,
      scaleMode: usage.scaleMode,
      crop: usage.crop
    },
    source ?? null
  )
  if (needed !== null) {
    const dense = Math.ceil(needed * settings.multiplier)
    if (dense > shown * DENSITY_MARGIN) wanted = dense
  }

  return Math.min(settings.maxEdge, Math.max(wanted, settings.minEdge))
}

export function planImageTargets(
  usages: readonly ImageUsage[],
  settings: Pick<Settings, 'multiplier' | 'maxEdge' | 'minEdge'>,
  sizes?: Record<string, PixelSize>
): ImagePlan[] {
  const byHash = new Map<string, ImagePlan>()

  for (const usage of usages) {
    if (!isProcessable(usage)) continue

    const target = targetFor(usage, settings, sizes?.[usage.imageHash])
    const found = byHash.get(usage.imageHash)

    if (found === undefined) {
      byHash.set(usage.imageHash, {
        imageHash: usage.imageHash,
        targetLongEdge: target,
        nodeIds: [usage.nodeId]
      })
      continue
    }

    found.targetLongEdge = Math.max(found.targetLongEdge, target)
    if (!found.nodeIds.includes(usage.nodeId)) found.nodeIds.push(usage.nodeId)
  }

  return [...byHash.values()]
}

export function scaledSize(
  width: number,
  height: number,
  targetLongEdge: number
): { width: number; height: number } {
  const longEdge = Math.max(width, height)
  if (longEdge <= targetLongEdge) return { width, height }

  const scale = targetLongEdge / longEdge
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale))
  }
}

export function keepsOriginal(originalBytes: number, processedBytes: number): boolean {
  return processedBytes >= originalBytes
}
