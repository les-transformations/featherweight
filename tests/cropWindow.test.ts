import { describe, expect, it } from 'vitest'

import {
  cropWindow,
  enclosingRect,
  FILL_ANGLE_TOLERANCE,
  fillWindow,
  isWhole,
  paintCoverage,
  PaintWindow,
  pieceTransform
} from '../src/lib/cropWindow'
import { Transform } from '../src/lib/imageTarget'

const source = { width: 3000, height: 4000 }

const viaT = (t: Transform, u: number, v: number) => [
  (t[0][0] * u + t[0][1] * v + t[0][2]) * source.width,
  (t[1][0] * u + t[1][1] * v + t[1][2]) * source.height
]

function expectRoundTrip(paint: PaintWindow) {
  const rect = enclosingRect(paint.bbox, source)
  const prime = pieceTransform(paint, source, rect)
  for (const [u, v] of [
    [0, 0],
    [1, 0],
    [0, 1],
    [1, 1],
    [0.37, 0.91]
  ]) {
    const [ox, oy] = viaT(paint.transform, u, v)
    const px = (prime[0][0] * u + prime[0][1] * v + prime[0][2]) * rect.w + rect.x0
    const py = (prime[1][0] * u + prime[1][1] * v + prime[1][2]) * rect.h + rect.y0
    expect(px).toBeCloseTo(ox, 6)
    expect(py).toBeCloseTo(oy, 6)
    expect(prime[0][0] * u + prime[0][1] * v + prime[0][2]).toBeGreaterThanOrEqual(-1e-9)
    expect(prime[0][0] * u + prime[0][1] * v + prime[0][2]).toBeLessThanOrEqual(1 + 1e-9)
    expect(prime[1][0] * u + prime[1][1] * v + prime[1][2]).toBeGreaterThanOrEqual(-1e-9)
    expect(prime[1][0] * u + prime[1][1] * v + prime[1][2]).toBeLessThanOrEqual(1 + 1e-9)
  }
  return rect
}

const rotated = (fx: number, fy: number, tx: number, ty: number, degrees: number): Transform => {
  const th = (degrees * Math.PI) / 180
  return [
    [fx * Math.cos(th), -fy * Math.sin(th), tx],
    [fx * Math.sin(th), fy * Math.cos(th), ty]
  ]
}

describe('cropWindow', () => {
  it('axis-aligned window: diagonal and translation are the bounding box', () => {
    const paint = cropWindow([
      [0.1, 0, 0.45],
      [0, 0.075, 0.4625]
    ]) as PaintWindow
    expect(paint.rotated).toBe(false)
    expect(paint.bbox.x).toBe(0.45)
    expect(paint.bbox.y).toBe(0.4625)
    expect(paint.bbox.width).toBeCloseTo(0.1, 12)
    expect(paint.bbox.height).toBeCloseTo(0.075, 12)
  })

  it('identity is the whole image', () => {
    const paint = cropWindow([
      [1, 0, 0],
      [0, 1, 0]
    ]) as PaintWindow
    expect(isWhole(paint.bbox)).toBe(true)
  })

  it('a window rotated inside its box counts too: the bounding box is larger and T′ still fits', () => {
    const paint = cropWindow(rotated(0.3, 0.225, 0.4, 0.35, 20)) as PaintWindow
    expect(paint.rotated).toBe(true)
    expect(paint.bbox.width).toBeCloseTo(0.3 * Math.cos(0.349) + 0.225 * Math.sin(0.349), 3)
    expectRoundTrip(paint)
  })

  it('a mirrored window (negative determinant) counts too', () => {
    const paint = cropWindow([
      [-0.25, 0, 0.6],
      [0, 0.1875, 0.4]
    ]) as PaintWindow
    expect(paint.bbox).toMatchObject({ x: 0.35, width: 0.25 })
    expectRoundTrip(paint)
  })

  it('a window beyond the original keeps its framing and takes the old path, also by its rotated corners', () => {
    expect(
      cropWindow([
        [0.5, 0, 0.7],
        [0, 0.5, 0]
      ])
    ).toBeNull()
    expect(
      cropWindow([
        [0.5, 0, 0],
        [0, 0.5, -0.1]
      ])
    ).toBeNull()
    expect(cropWindow(rotated(0.9, 0.9, 0.05, 0.05, 10))).toBeNull()
  })

  it('a window past the edge by float32 crumbs is pulled in, so crops at the edge do not leak', () => {
    const tx = Math.fround(0.001)
    const a = Math.fround(0.999)
    expect(tx + a).toBeGreaterThan(1)
    const paint = cropWindow([
      [a, 0, tx],
      [0, 0.5, 0.25]
    ]) as PaintWindow
    expect(paint).not.toBeNull()
    expect(paint.bbox.x + paint.bbox.width).toBe(1)
  })

  it.each([NaN, Infinity, -Infinity])('rejects a transform that is not finite: %s', (value) => {
    expect(
      cropWindow([
        [value, 0, 0],
        [0, 0.5, 0]
      ])
    ).toBeNull()
    expect(
      cropWindow([
        [0.5, 0, value],
        [0, 0.5, 0]
      ])
    ).toBeNull()
  })

  it('rejects a transform with no area', () => {
    expect(
      cropWindow([
        [0, 0, 0.2],
        [0, 0.5, 0.2]
      ])
    ).toBeNull()
  })
})

describe('fillWindow', () => {
  it('a portrait photo in a landscape strip shows only the middle band', () => {
    const paint = fillWindow({ width: 300, height: 100 }, source) as PaintWindow
    expect(paint.bbox.width).toBe(1)
    expect(paint.bbox.height).toBeCloseTo(0.25, 10)
    expect(paint.bbox.y).toBeCloseTo(0.375, 10)
    expect(paint.rotated).toBe(false)
    expect(isWhole(paint.bbox)).toBe(false)
  })

  it('the whole image when the ratio matches', () => {
    expect(isWhole((fillWindow({ width: 150, height: 200 }, source) as PaintWindow).bbox)).toBe(
      true
    )
  })

  it.each([90, 180, 270, -90, 450])(
    'fill rotation %s°: centred on the rotated image, then mapped back to the original',
    (turn) => {
      const paint = fillWindow({ width: 300, height: 100 }, source, turn) as PaintWindow
      expect(paint).not.toBeNull()
      const sideways = ((turn % 360) + 360) % 360 === 90 || ((turn % 360) + 360) % 360 === 270
      if (sideways) {
        expect(paint.rotated).toBe(true)
        expect(paint.bbox.width).toBeCloseTo(4 / 9, 10)
        expect(paint.bbox.height).toBe(1)
      } else {
        expect(paint.bbox.width).toBe(1)
        expect(paint.bbox.height).toBeCloseTo(0.25, 10)
      }
      expectRoundTrip(paint)
    }
  )

  it('FILL has no rotation outside 90° steps: null', () => {
    expect(fillWindow({ width: 300, height: 100 }, source, 45)).toBeNull()
  })
})

describe('enclosingRect + pieceTransform', () => {
  it('whole-pixel rectangle around the window plus 1px, inside the original', () => {
    expect(enclosingRect({ x: 0.45, y: 0.4625, width: 0.1, height: 0.075 }, source)).toEqual({
      x0: 1349,
      y0: 1849,
      w: 302,
      h: 302
    })
    expect(enclosingRect({ x: 0, y: 0.375, width: 1, height: 0.25 }, source)).toEqual({
      x0: 0,
      y0: 1499,
      w: 3000,
      h: 1002
    })
  })

  it.each([
    [
      [
        [0.1, 0, 0.45],
        [0, 0.075, 0.4625]
      ],
      '\uac00\uc6b4\ub370 10%'
    ],
    [
      [
        [0.05, 0, 0.2],
        [0, 0.0375, 0.70625]
      ],
      '\uce58\uc6b0\uce5c 5%'
    ],
    [
      [
        [0.2504, 0, 0.3701],
        [0, 0.18777, 0.40611]
      ],
      '\uc11c\ube0c\ud53d\uc140 \ucc3d'
    ]
  ])('a piece pixel through T′ equals the original pixel through T: %s', (t) => {
    expectRoundTrip(cropWindow(t as unknown as Transform) as PaintWindow)
  })
})

describe('paintCoverage: share of the window that overlaps the original', () => {
  it('a window inside the original is its own area, and a rotated one matches |det|', () => {
    expect(
      paintCoverage([
        [0.1, 0, 0.45],
        [0, 0.075, 0.4625]
      ])
    ).toBeCloseTo(0.0075, 9)
    const s = Math.SQRT1_2 * 0.2
    expect(
      paintCoverage([
        [s, -s, 0.5],
        [s, s, 0.3]
      ])
    ).toBeCloseTo(0.04, 9)
  })

  it('a window beyond the original (image smaller than its box) counts only the overlap, even though cropping is refused', () => {
    expect(
      cropWindow([
        [2, 0, -0.5],
        [0, 2, -0.5]
      ])
    ).toBeNull()
    expect(
      paintCoverage([
        [2, 0, -0.5],
        [0, 2, -0.5]
      ])
    ).toBe(1)
    expect(
      paintCoverage([
        [1, 0, 0.5],
        [0, 1, 0.5]
      ])
    ).toBeCloseTo(0.25, 9)
    expect(
      paintCoverage([
        [1, 0, 1.5],
        [0, 1, 0]
      ])
    ).toBe(0)
  })

  it('null for a transform that cannot be computed', () => {
    expect(
      paintCoverage([
        [0, 0, 0],
        [0, 0, 0]
      ])
    ).toBeNull()
    expect(
      paintCoverage([
        [NaN, 0, 0],
        [0, 1, 0]
      ])
    ).toBeNull()
  })
})

describe('edge tolerance: accepts the small overflow the crop tool leaves', () => {
  it('accepts measured overflow (5.6e-5, 3.4e-4) up to 2e-3 and rejects more', () => {
    for (const over of [5.6e-5, 3.4e-4, 1e-3]) {
      const window = cropWindow([
        [0.54, 0, 0.3],
        [0, 1, -over]
      ])
      expect(window).not.toBeNull()
      expect(window?.bbox.y).toBe(0)
      expect(window?.bbox.height).toBeCloseTo(1 - over, 6)
    }
    expect(
      cropWindow([
        [0.54, 0, 0.3],
        [0, 1, -5e-3]
      ])
    ).toBeNull()
    expect(
      cropWindow([
        [0.5, 0, 0.51],
        [0, 0.5, 0.3]
      ])
    ).toBeNull()
  })
})

describe('FILL angle: multiples of 90° only, never rounded', () => {
  it('90.4°, −0.4° and 45° take the old path (null), crumbs (89.9999°), 360° and −270° are accepted', () => {
    const box = { width: 300, height: 100 }
    expect(fillWindow(box, source, 90.4)).toBeNull()
    expect(fillWindow(box, source, -0.4)).toBeNull()
    expect(fillWindow(box, source, 45)).toBeNull()
    expect(fillWindow(box, source, 90 + FILL_ANGLE_TOLERANCE * 2)).toBeNull()
    const exact = fillWindow(box, source, 90) as PaintWindow
    const nearly = fillWindow(box, source, 90 - FILL_ANGLE_TOLERANCE / 2) as PaintWindow
    expect(nearly).not.toBeNull()
    expect(nearly.transform).toEqual(exact.transform)
    expect((fillWindow(box, source, 360) as PaintWindow).transform).toEqual(
      (fillWindow(box, source, 0) as PaintWindow).transform
    )
    expect((fillWindow(box, source, -270) as PaintWindow).transform).toEqual(exact.transform)
    expect(fillWindow(box, source, Number.NaN)).toBeNull()
  })
})
