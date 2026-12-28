import { describe, expect, it } from 'vitest'

import { chooseCrop, CROP_RULES, frameImagePlan, planCrops } from '../src/lib/imageCrop'
import { planImageTargets, scaledSize } from '../src/lib/imageTarget'
import { ImageUsage } from '../src/lib/types'

const SETTINGS = { multiplier: 1.5 as const, maxEdge: 1920 as const, minEdge: 640 as const }
const source = { width: 3000, height: 4000 }
const sizes = { photo: source }
const crop = (
  nodeId: string,
  box: number,
  fx: number,
  fy: number,
  tx: number,
  ty: number,
  fillIndex = 0
): ImageUsage => ({
  nodeId,
  imageHash: 'photo',
  name: nodeId,
  width: box,
  height: box,
  scaleMode: 'CROP',
  visible: 1,
  fillIndex,
  crop: { x: fx, y: fy },
  cropTransform: [
    [fx, 0, tx],
    [0, fy, ty]
  ]
})

describe('chooseCrop', () => {
  it('a candidate at the same density must pass the minimum saving', () => {
    const need = CROP_RULES.minSavingSameDensity
    expect(chooseCrop(100_000, 100_000 * (1 - need) + 1, 1).crop).toBe(false)
    expect(chooseCrop(100_000, 100_000 * (1 - need), 1).crop).toBe(true)
  })

  it('a much denser candidate is accepted for a small saving, but not for a tie or a loss', () => {
    const verdict = chooseCrop(100_000, 98_000, CROP_RULES.sharperFrom)
    expect(verdict).toMatchObject({ crop: true, sharper: true })
    expect(verdict.saving).toBeCloseTo(0.02, 10)
    expect(chooseCrop(100_000, 100_000, CROP_RULES.sharperFrom).crop).toBe(false)
    expect(chooseCrop(100_000, 120_000, 10).crop).toBe(false)
  })

  it('does not crop when W₀ is 0, because there is nothing to compare', () => {
    expect(chooseCrop(0, 0, 1).crop).toBe(false)
  })
})

describe('planCrops: density gain and limits', () => {
  it('the gain is the smallest among pieces, and the smaller axis', () => {
    const A = crop('A', 100, 0.1, 0.075, 0.45, 0.4625)
    const C: ImageUsage = {
      nodeId: 'C',
      imageHash: 'photo',
      name: 'C',
      width: 300,
      height: 100,
      scaleMode: 'FILL',
      visible: 1,
      fillIndex: 0,
      paintRotation: 0,
      localSize: { width: 300, height: 100 }
    }
    const [aOnly] = planCrops([A], SETTINGS, sizes, planImageTargets([A], SETTINGS, sizes))
    expect(aOnly.densityGain).toBeGreaterThan(2)
    const [withC] = planCrops([A, C], SETTINGS, sizes, planImageTargets([A, C], SETTINGS, sizes))
    expect(withC.densityGain).toBeGreaterThanOrEqual(1)
    expect(withC.densityGain).toBeLessThan(1.05)
    const expected = withC.pieces
      .map((p) => scaledSize(p.rect.w, p.rect.h, p.targetLongEdge))
      .reduce((sum, s) => sum + s.width * s.height, 0)
    expect(withC.piecePixels).toBe(expected)
    expect(withC.pieces.map((p) => p.targetLongEdge).sort()).toEqual([1440, 640])
  })

  it('old path before encoding when there are too many pieces', () => {
    const many = Array.from({ length: CROP_RULES.maxPiecesPerImage + 1 }, (_, i) =>
      crop(`P${i}`, 100, 0.05, 0.0375, 0.02 * i, 0.02 * i)
    )
    expect(planCrops(many, SETTINGS, sizes, planImageTargets(many, SETTINGS, sizes))).toEqual([])
    const enough = many.slice(0, CROP_RULES.maxPiecesPerImage)
    expect(
      planCrops(enough, SETTINGS, sizes, planImageTargets(enough, SETTINGS, sizes))
    ).toHaveLength(1)
  })

  it('old path before encoding when the pieces have more pixels than W₀', () => {
    const wide = Array.from({ length: 4 }, (_, i) =>
      crop(`W${i}`, 900, 0.9, 0.675, 0.1 * (i % 2), 0.1 * Math.floor(i / 2))
    )
    expect(planCrops(wide, SETTINGS, sizes, planImageTargets(wide, SETTINGS, sizes))).toEqual([])
  })

  it('frameImagePlan returns the plan and the crop plan together', () => {
    const A = crop('A', 100, 0.1, 0.075, 0.45, 0.4625)
    const frame = frameImagePlan([A], SETTINGS, sizes)
    expect(frame.plans).toHaveLength(1)
    expect(frame.crops.get('photo')?.pieces).toHaveLength(1)
  })
})
