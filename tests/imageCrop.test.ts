import { describe, expect, it } from 'vitest'

import { planCrops, pieceKey } from '../src/lib/imageCrop'
import { planImageTargets, scaledSize } from '../src/lib/imageTarget'
import { ImageUsage } from '../src/lib/types'

const SETTINGS = { multiplier: 1.5 as const, maxEdge: 1920 as const, minEdge: 640 as const }
const source = { width: 3000, height: 4000 }
const sizes = { photo: source }

function crop(
  nodeId: string,
  box: number,
  fx: number,
  fy: number,
  tx: number,
  ty: number
): ImageUsage {
  return {
    nodeId,
    imageHash: 'photo',
    name: nodeId,
    width: box,
    height: box,
    scaleMode: 'CROP',
    visible: 1,
    fillIndex: 0,
    crop: { x: fx, y: fy },
    cropTransform: [
      [fx, 0, tx],
      [0, fy, ty]
    ]
  }
}
function fill(nodeId: string, width: number, height: number): ImageUsage {
  return {
    nodeId,
    imageHash: 'photo',
    name: nodeId,
    width,
    height,
    localSize: { width, height },
    scaleMode: 'FILL',
    visible: 1,
    fillIndex: 0,
    paintRotation: 0
  }
}

const A = crop('A', 100, 0.1, 0.075, 0.45, 0.4625)
const B = crop('B', 300, 0.25, 0.1875, 0.375, 0.40625)
const D = crop('D', 200, 0.05, 0.0375, 0.2, 0.70625)
const C = fill('C', 300, 100)
const E = fill('E', 150, 200)

describe('planCrops', () => {
  it('pixel density on both axes is at least the old one after padding and rounding', () => {
    const square = { photo: { width: 4000, height: 4000 } }
    const usages = [
      crop('half', 100, 0.5, 0.5, 0.25, 0.25),
      crop('zoom', 200, 0.05, 0.05, 0.1, 0.1)
    ]
    const plans = planImageTargets(usages, SETTINGS, square)
    const [result] = planCrops(usages, SETTINGS, square, plans)
    const before = scaledSize(4000, 4000, plans[0].targetLongEdge)
    for (const piece of result.pieces) {
      const after = scaledSize(piece.rect.w, piece.rect.h, piece.targetLongEdge)
      expect(after.width * 4000).toBeGreaterThanOrEqual(before.width * piece.rect.w)
      expect(after.height * 4000).toBeGreaterThanOrEqual(before.height * piece.rect.h)
    }
  })

  it('four pieces when every use is cropped, sized max(own target, old pixels)', () => {
    const usages = [A, B, D, C]
    const plans = planImageTargets(usages, SETTINGS, sizes)
    expect(plans[0].targetLongEdge).toBe(1920)
    const [plan] = planCrops(usages, SETTINGS, sizes, plans)
    const byNode = Object.fromEntries(plan.pieces.map((p) => [p.fills[0].nodeId, p]))
    expect(byNode.A.targetLongEdge).toBe(640)
    expect(byNode.B.targetLongEdge).toBe(640)
    expect(byNode.D.targetLongEdge).toBe(640)
    expect(byNode.C.targetLongEdge).toBe(1440)
    expect(byNode.C.rect).toEqual({ x0: 0, y0: 1499, w: 3000, h: 1002 })
    expect(byNode.D.rect).toEqual({ x0: 599, y0: 2824, w: 152, h: 152 })
  })

  it('no plan when any use shows the whole image, because W₀ has to stay', () => {
    const usages = [A, B, D, C, E]
    const plans = planImageTargets(usages, SETTINGS, sizes)
    expect(planCrops(usages, SETTINGS, sizes, plans)).toEqual([])
  })

  it('crops uses rotated inside their box (CROP rotation, FILL 90°), with the rotation in T′', () => {
    const rotated: ImageUsage = {
      ...A,
      nodeId: 'R',
      cropTransform: [
        [0.07, -0.05, 0.4],
        [0.07, 0.05, 0.4]
      ]
    }
    const turned: ImageUsage = { ...C, nodeId: 'T', paintRotation: 90 }
    for (const extra of [rotated, turned]) {
      const usages = [A, extra]
      const [plan] = planCrops(usages, SETTINGS, sizes, planImageTargets(usages, SETTINGS, sizes))
      expect(plan.pieces).toHaveLength(2)
      const piece = plan.pieces.find((p) => p.fills[0].nodeId === extra.nodeId)
      expect(piece).toBeDefined()
      const t = (piece as NonNullable<typeof piece>).fills[0].imageTransform
      expect(t[0][1] !== 0 || t[1][0] !== 0).toBe(true)
    }
  })

  it('no plan with FIT, TILE or a window beyond the original', () => {
    const fit: ImageUsage = { ...C, nodeId: 'F', scaleMode: 'FIT' }
    const outside: ImageUsage = {
      ...A,
      nodeId: 'O',
      cropTransform: [
        [0.5, 0, 0.7],
        [0, 0.5, 0.4]
      ]
    }
    for (const extra of [fit, outside]) {
      const usages = [A, extra]
      expect(planCrops(usages, SETTINGS, sizes, planImageTargets(usages, SETTINGS, sizes))).toEqual(
        []
      )
    }
  })

  it('uses with the same window share one piece, each with its own T′', () => {
    const usages = [A, { ...A, nodeId: 'A2', fillIndex: 2 }]
    const [plan] = planCrops(usages, SETTINGS, sizes, planImageTargets(usages, SETTINGS, sizes))
    expect(plan.pieces).toHaveLength(1)
    expect(plan.pieces[0].fills.map((f) => [f.nodeId, f.fillIndex])).toEqual([
      ['A', 0],
      ['A2', 2]
    ])
  })

  it('skips hashes with an unknown size or left alone (T₀ ≥ original)', () => {
    const usages = [A]
    const plans = planImageTargets(usages, SETTINGS, sizes)
    expect(planCrops(usages, SETTINGS, {}, plans)).toEqual([])
    const tiny = { photo: { width: 600, height: 800 } }
    expect(planCrops(usages, SETTINGS, tiny, planImageTargets(usages, SETTINGS, tiny))).toEqual([])
  })

  it('does not crop a use without fillIndex (old notices)', () => {
    const usages = [{ ...A, fillIndex: undefined }]
    expect(planCrops(usages, SETTINGS, sizes, planImageTargets(usages, SETTINGS, sizes))).toEqual(
      []
    )
  })

  it('pieceKey holds the original, rectangle, target and encoding settings', () => {
    const piece = { rect: { x0: 1, y0: 2, w: 3, h: 4 }, targetLongEdge: 640 }
    expect(pieceKey('h', piece, { quality: 0.8, reencodeOpaquePng: false })).toBe(
      'h|1,2,3,4|640|0.8|0'
    )
  })
})
