import { describe, expect, it } from 'vitest'

import {
  settleDelayMs,
  transformScale,
  ImageUsage,
  isProcessable,
  keepsOriginal,
  shouldShrink,
  planImageTargets,
  scaledSize,
  targetFor
} from '../src/lib/imageTarget'

const SETTINGS = { multiplier: 1.5, maxEdge: 1920, minEdge: 1024 } as const

function usage(
  nodeId: string,
  imageHash: string,
  width: number,
  height: number,
  scaleMode: ImageUsage['scaleMode'] = 'FILL'
): ImageUsage {
  return { nodeId, imageHash, name: nodeId, width, height, scaleMode, visible: 1 }
}

describe('targetFor', () => {
  it('multiplier times the shown size', () => {
    expect(targetFor(usage('n', 'h', 1000, 700), SETTINGS)).toBe(1500)
  })

  it('uses the long edge', () => {
    expect(targetFor(usage('n', 'h', 700, 1000), SETTINGS)).toBe(1500)
  })

  it('never above maxEdge', () => {
    expect(targetFor(usage('n', 'h', 4000, 4000), SETTINGS)).toBe(1920)
  })

  it('rounds up, above the minimum', () => {
    expect(targetFor(usage('n', 'h', 1001, 10), SETTINGS)).toBe(1502)
  })

  it('the shown size at multiplier 1 when above the minimum', () => {
    expect(
      targetFor(usage('n', 'h', 1400, 400), { multiplier: 1, maxEdge: 3840, minEdge: 1024 })
    ).toBe(1400)
  })

  it('never below the minimum, so logos do not blur', () => {
    expect(targetFor(usage('n', 'h', 93, 31), SETTINGS)).toBe(SETTINGS.minEdge)
    expect(
      targetFor(usage('n', 'h', 600, 400), { multiplier: 1, maxEdge: 3840, minEdge: 1024 })
    ).toBe(1024)
  })
})

describe('isProcessable', () => {
  it('leaves TILE alone', () => {
    expect(isProcessable(usage('n', 'h', 600, 400, 'TILE'))).toBe(false)
    expect(isProcessable(usage('n', 'h', 600, 400, 'CROP'))).toBe(true)
    expect(isProcessable(usage('n', 'h', 600, 400, 'FIT'))).toBe(true)
  })

  it('skips a size of 0', () => {
    expect(isProcessable(usage('n', 'h', 0, 0))).toBe(false)
  })
})

describe('planImageTargets', () => {
  it('groups by hash', () => {
    const plans = planImageTargets(
      [usage('n1', 'hashA', 600, 400), usage('n2', 'hashB', 300, 200)],
      SETTINGS
    )
    expect(plans).toHaveLength(2)
  })

  it('several nodes with one hash follow the largest', () => {
    const plans = planImageTargets(
      [usage('small', 'hashA', 200, 100), usage('big', 'hashA', 1000, 500)],
      SETTINGS
    )
    expect(plans).toHaveLength(1)
    expect(plans[0].targetLongEdge).toBe(1500)
    expect(plans[0].nodeIds.sort()).toEqual(['big', 'small'])
  })

  it('one nodeId even when a node uses an image twice', () => {
    const plans = planImageTargets(
      [usage('n1', 'hashA', 100, 100), usage('n1', 'hashA', 100, 100)],
      SETTINGS
    )
    expect(plans[0].nodeIds).toEqual(['n1'])
  })

  it('no plan with TILE only', () => {
    expect(planImageTargets([usage('n', 'h', 600, 400, 'TILE')], SETTINGS)).toEqual([])
  })

  it('still merged by max after the limit', () => {
    const plans = planImageTargets(
      [usage('a', 'h', 5000, 5000), usage('b', 'h', 100, 100)],
      SETTINGS
    )
    expect(plans[0].targetLongEdge).toBe(1920)
  })
})

describe('shouldShrink', () => {
  it('shrinks an original larger than its target', () => {
    expect(shouldShrink(3000, 900)).toBe(true)
  })

  it('leaves an original at or under its target, never enlarging', () => {
    expect(shouldShrink(900, 900)).toBe(false)
    expect(shouldShrink(500, 900)).toBe(false)
  })
})

describe('scaledSize', () => {
  it('keeps the ratio', () => {
    expect(scaledSize(3000, 2000, 900)).toEqual({ width: 900, height: 600 })
  })

  it('uses the long edge for tall images too', () => {
    expect(scaledSize(2000, 3000, 900)).toEqual({ width: 600, height: 900 })
  })

  it('unchanged when smaller than the target', () => {
    expect(scaledSize(400, 300, 900)).toEqual({ width: 400, height: 300 })
  })

  it('at least 1px for a very flat image', () => {
    expect(scaledSize(10000, 3, 100).height).toBe(1)
  })
})

describe('keepsOriginal', () => {
  it('uses the original when the result is larger', () => {
    expect(keepsOriginal(1000, 1200)).toBe(true)
    expect(keepsOriginal(1000, 1000)).toBe(true)
    expect(keepsOriginal(1000, 800)).toBe(false)
  })
})

describe('transformScale', () => {
  it('scale 1 without a transform', () => {
    expect(
      transformScale([
        [1, 0, 0],
        [0, 1, 0]
      ])
    ).toEqual({ x: 1, y: 1 })
  })

  it('picks up the scale of an enlarged parent', () => {
    const scale = transformScale([
      [3.6, 0, 100],
      [0, 3.6, 200]
    ])
    expect(scale.x).toBeCloseTo(3.6, 6)
    expect(370 * scale.x).toBeCloseTo(1332, 6)
  })

  it('picks up a reduction too', () => {
    expect(
      transformScale([
        [0.5, 0, 0],
        [0, 0.25, 0]
      ])
    ).toEqual({ x: 0.5, y: 0.25 })
  })

  it('extracts only the scale when rotated', () => {
    const scale = transformScale([
      [0, -2, 0],
      [2, 0, 0]
    ])
    expect(scale.x).toBeCloseTo(2, 6)
    expect(scale.y).toBeCloseTo(2, 6)
  })

  it('reads different x and y scales', () => {
    const scale = transformScale([
      [2, 0, 0],
      [0, 3, 0]
    ])
    expect(scale).toEqual({ x: 2, y: 3 })
  })
})

describe('settleDelayMs', () => {
  it('does not wait without replacements', () => {
    expect(settleDelayMs(0)).toBe(0)
  })

  it('grows with the number of images', () => {
    expect(settleDelayMs(1)).toBe(700)
    expect(settleDelayMs(7)).toBe(2500)
  })

  it('has a limit, however many images there are', () => {
    expect(settleDelayMs(100)).toBe(4000)
  })
})

describe('shouldShrink: each image against its own target', () => {
  it('touches it when larger than its target', () => {
    expect(shouldShrink(1920, 640)).toBe(true)
  })

  it('leaves it at or under its target', () => {
    expect(shouldShrink(600, 640)).toBe(false)
    expect(shouldShrink(640, 640)).toBe(false)
  })

  it('anything under a target raised to the minimum stays', () => {
    expect(shouldShrink(1000, 1024)).toBe(false)
    expect(shouldShrink(1600, 1024)).toBe(true)
  })

  it('a large picture in a small place no longer slips through', () => {
    const target = 640
    expect(shouldShrink(1920, target)).toBe(true)
  })

  it('touches it when its place is small, whatever the frame size', () => {
    expect(shouldShrink(3000, 1200)).toBe(true)
  })
})
