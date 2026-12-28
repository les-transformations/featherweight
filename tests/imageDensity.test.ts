import { describe, expect, it } from 'vitest'

import { cropFractions, neededLongEdge, Placement } from '../src/lib/imageDensity'
import { targetFor } from '../src/lib/imageTarget'
import { ImageUsage } from '../src/lib/types'

const square = { width: 800, height: 800 }

describe('cropFractions', () => {
  it('fully visible with an identity matrix', () => {
    expect(
      cropFractions([
        [1, 0, 0],
        [0, 1, 0]
      ])
    ).toEqual({ x: 1, y: 1 })
  })

  it('reads a different scale per axis', () => {
    const got = cropFractions([
      [0.5, 0, 0.25],
      [0, 0.25, 0.1]
    ])
    expect(got.x).toBeCloseTo(0.5, 6)
    expect(got.y).toBeCloseTo(0.25, 6)
  })

  it('with rotation, the column length is the scale', () => {
    const angle = Math.PI / 6
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)]
    const got = cropFractions([
      [0.5 * cos, -0.25 * sin, 0],
      [0.5 * sin, 0.25 * cos, 0]
    ])
    expect(got.x).toBeCloseTo(0.5, 6)
    expect(got.y).toBeCloseTo(0.25, 6)
  })

  it('values above 1 become 1, because no more than the original can show', () => {
    expect(
      cropFractions([
        [2, 0, 0],
        [0, 3, 0]
      ])
    ).toEqual({ x: 1, y: 1 })
  })

  it('0 or NaN become 1, so an unusable value does not move the target', () => {
    expect(
      cropFractions([
        [0, 0, 0],
        [0, Number.NaN, 0]
      ])
    ).toEqual({ x: 1, y: 1 })
  })
})

describe('neededLongEdge: left alone', () => {
  it('does not judge TILE', () => {
    expect(neededLongEdge({ width: 400, height: 400, scaleMode: 'TILE' }, square)).toBeNull()
  })

  it('does not judge an unknown original size', () => {
    expect(neededLongEdge({ width: 400, height: 400, scaleMode: 'FILL' }, null)).toBeNull()
  })

  it('does not judge a size of 0', () => {
    expect(neededLongEdge({ width: 0, height: 400, scaleMode: 'FILL' }, square)).toBeNull()
    expect(
      neededLongEdge({ width: 400, height: 400, scaleMode: 'FILL' }, { width: 0, height: 10 })
    ).toBeNull()
  })
})

describe('neededLongEdge: same as before when the ratio matches', () => {
  it('square original in a square box', () => {
    expect(neededLongEdge({ width: 400, height: 400, scaleMode: 'FILL' }, square)).toBe(400)
  })

  it('16:9 original in a 16:9 box', () => {
    const place: Placement = { width: 1920, height: 1080, scaleMode: 'FILL' }
    expect(neededLongEdge(place, { width: 3840, height: 2160 })).toBe(1920)
  })

  it("the node's long edge for a CROP that is fully visible", () => {
    const place: Placement = { width: 709, height: 474, scaleMode: 'CROP', crop: { x: 1, y: 1 } }
    expect(neededLongEdge(place, { width: 1616, height: 1080 })).toBe(709)
  })
})

describe('neededLongEdge: FILL with a different ratio', () => {
  it('4/3 for a 4:3 original in a square box', () => {
    const place: Placement = { width: 434, height: 434, scaleMode: 'FILL' }
    expect(neededLongEdge(place, { width: 1200, height: 900 })).toBe(579)
  })

  it('landscape original in a portrait box', () => {
    const place: Placement = { width: 972, height: 1106, scaleMode: 'FILL' }
    expect(neededLongEdge(place, { width: 1920, height: 1440 })).toBeCloseTo(1475, -1)
  })

  it('FIT needs less, because it stays inside the box', () => {
    const place: Placement = { width: 434, height: 434, scaleMode: 'FIT' }
    expect(neededLongEdge(place, { width: 1200, height: 900 })).toBe(434)
  })
})

describe('neededLongEdge: measured CROP cases', () => {
  it('Background 560×584 from 4096×2731, cropped left and right', () => {
    const place: Placement = {
      width: 560,
      height: 584,
      scaleMode: 'CROP',
      crop: { x: 0.521, y: 0.815 }
    }
    expect(neededLongEdge(place, { width: 4096, height: 2731 })).toBeCloseTo(1075, -1)
  })

  it('image 22 560×584 · 1672×941', () => {
    const place: Placement = {
      width: 560,
      height: 584,
      scaleMode: 'CROP',
      crop: { x: 0.543, y: 1 }
    }
    expect(neededLongEdge(place, { width: 1672, height: 941 })).toBeCloseTo(1038, -1)
  })

  it('IMG_2762 1 604×1080 · 3024×4032', () => {
    const place: Placement = {
      width: 604,
      height: 1080,
      scaleMode: 'CROP',
      crop: { x: 0.564, y: 0.756 }
    }
    expect(neededLongEdge(place, { width: 3024, height: 4032 })).toBeCloseTo(1428, -1)
  })

  it('Background 1920×293 strip from 1920×1080 has enough', () => {
    const place: Placement = {
      width: 1920,
      height: 293,
      scaleMode: 'CROP',
      crop: { x: 0.999, y: 0.271 }
    }
    const got = neededLongEdge(place, { width: 1920, height: 1080 })
    expect(got).not.toBeNull()
    expect(got as number).toBeLessThan(1930)
  })

  it('follows the larger axis, or the other one would blur', () => {
    const place: Placement = {
      width: 100,
      height: 900,
      scaleMode: 'CROP',
      crop: { x: 1, y: 0.25 }
    }
    expect(neededLongEdge(place, { width: 1000, height: 1000 })).toBe(3600)
  })
})

describe('targetFor: density correction', () => {
  const settings = { multiplier: 1 as const, maxEdge: 3840 as const, minEdge: 1024 as const }

  function usage(over: Partial<ImageUsage>): ImageUsage {
    return {
      nodeId: 'n',
      imageHash: 'h',
      name: 'n',
      width: 100,
      height: 100,
      scaleMode: 'FILL',
      visible: 1,
      ...over
    }
  }

  it('the old value when the ratio matches', () => {
    const u = usage({ width: 1500, height: 1500 })
    expect(targetFor(u, settings, { width: 3000, height: 3000 })).toBe(1500)
  })

  it('the old value when the original size is unknown', () => {
    const u = usage({ width: 1500, height: 1500 })
    expect(targetFor(u, settings, null)).toBe(1500)
    expect(targetFor(u, settings)).toBe(1500)
  })

  it('the minimum comes first for small placements', () => {
    const u = usage({ width: 100, height: 100, scaleMode: 'CROP', crop: { x: 0.5, y: 0.5 } })
    expect(targetFor(u, settings, { width: 400, height: 400 })).toBe(1024)
  })

  it('does not raise within the margin: image 7 is only ×1.04', () => {
    const u = usage({ width: 1704, height: 1074, scaleMode: 'CROP', crop: { x: 0.995, y: 0.966 } })
    expect(targetFor(u, settings, { width: 3600, height: 2338 })).toBe(1704)
  })

  it('Background 560×584 rises to about 1000px', () => {
    const u = usage({ width: 560, height: 584, scaleMode: 'CROP', crop: { x: 0.521, y: 0.815 } })
    const got = targetFor(u, settings, { width: 4096, height: 2731 })
    expect(got).toBeGreaterThan(1000)
    expect(got).toBeLessThan(1120)
  })

  it('rises for a different FILL ratio too: 4/3 for 4:3 in a square box', () => {
    const u = usage({ width: 1000, height: 1000 })
    expect(targetFor(u, settings, { width: 1200, height: 900 })).toBe(1333)
  })

  it('stays under the per-image maximum', () => {
    const u = usage({ width: 2000, height: 2000, scaleMode: 'CROP', crop: { x: 0.2, y: 0.2 } })
    expect(
      targetFor(u, { multiplier: 1, maxEdge: 1920, minEdge: 1024 }, { width: 4000, height: 4000 })
    ).toBe(1920)
  })

  it('applies the multiplier', () => {
    const u = usage({ width: 434, height: 434 })
    expect(
      targetFor(u, { multiplier: 2, maxEdge: 3840, minEdge: 1024 }, { width: 1200, height: 900 })
    ).toBe(1158)
  })

  it('leaves TILE alone', () => {
    const u = usage({ width: 1500, height: 1500, scaleMode: 'TILE' })
    expect(targetFor(u, settings, { width: 1200, height: 900 })).toBe(1500)
  })
})
