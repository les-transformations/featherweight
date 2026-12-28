import { PixelSize } from './imageDensity'
import { Transform } from './imageTarget'
import { CropRect } from './types'

export type Window = { x: number; y: number; width: number; height: number }

export type PaintWindow = { transform: Transform; bbox: Window; rotated: boolean }

export const WINDOW_PAD = 1

const WHOLE_FRACTION = 0.999

const EDGE_TOLERANCE = 2e-3

const clamp01 = (value: number): number => Math.min(1, Math.max(0, value))

export function paintWindow(transform: Transform): PaintWindow | null {
  const [[a, b, tx], [c, d, ty]] = transform
  if (![a, b, tx, c, d, ty].every(Number.isFinite)) return null
  if (Math.abs(a * d - b * c) < 1e-9) return null
  const corners = [
    [tx, ty],
    [tx + a, ty + c],
    [tx + b, ty + d],
    [tx + a + b, ty + c + d]
  ]
  for (const [x, y] of corners) {
    if (x < -EDGE_TOLERANCE || x > 1 + EDGE_TOLERANCE) return null
    if (y < -EDGE_TOLERANCE || y > 1 + EDGE_TOLERANCE) return null
  }
  const xs = corners.map(([x]) => clamp01(x))
  const ys = corners.map(([, y]) => clamp01(y))
  const x = Math.min(...xs)
  const y = Math.min(...ys)
  return {
    transform,
    bbox: { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y },
    rotated: b !== 0 || c !== 0
  }
}

export function cropWindow(transform: Transform): PaintWindow | null {
  return paintWindow(transform)
}

const FILL_ROTATIONS: Record<number, Transform> = {
  0: [
    [1, 0, 0],
    [0, 1, 0]
  ],
  90: [
    [0, 1, 0],
    [-1, 0, 1]
  ],
  180: [
    [-1, 0, 1],
    [0, -1, 1]
  ],
  270: [
    [0, -1, 1],
    [1, 0, 0]
  ]
}

function compose(then: Transform, first: Transform): Transform {
  const [[p, q, r], [s, t, u]] = then
  const [[a, b, tx], [c, d, ty]] = first
  return [
    [p * a + q * c, p * b + q * d, p * tx + q * ty + r],
    [s * a + t * c, s * b + t * d, s * tx + t * ty + u]
  ]
}

export const FILL_ANGLE_TOLERANCE = 1e-3

export function fillWindow(
  box: { width: number; height: number },
  source: PixelSize,
  rotation = 0
): PaintWindow | null {
  if (!Number.isFinite(rotation)) return null
  const normalized = ((rotation % 360) + 360) % 360
  const nearest = Math.round(normalized / 90) * 90
  if (Math.abs(normalized - nearest) > FILL_ANGLE_TOLERANCE) return null
  const turn = nearest % 360
  const rotate = FILL_ROTATIONS[turn]
  if (rotate === undefined) return null
  const sideways = turn === 90 || turn === 270
  const rw = sideways ? source.height : source.width
  const rh = sideways ? source.width : source.height
  const scale = Math.max(box.width / rw, box.height / rh)
  const width = box.width / scale / rw
  const height = box.height / scale / rh
  const cover: Transform = [
    [width, 0, (1 - width) / 2],
    [0, height, (1 - height) / 2]
  ]
  return paintWindow(compose(rotate, cover))
}

export function paintCoverage(transform: Transform): number | null {
  const [[a, b, tx], [c, d, ty]] = transform
  if (![a, b, tx, c, d, ty].every(Number.isFinite)) return null
  if (Math.abs(a * d - b * c) < 1e-9) return null
  let polygon: Array<[number, number]> = [
    [tx, ty],
    [tx + a, ty + c],
    [tx + a + b, ty + c + d],
    [tx + b, ty + d]
  ]
  const edges: Array<(p: [number, number]) => number> = [
    ([x]) => x,
    ([x]) => 1 - x,
    ([, y]) => y,
    ([, y]) => 1 - y
  ]
  for (const inside of edges) {
    const clipped: Array<[number, number]> = []
    for (let i = 0; i < polygon.length; i += 1) {
      const current = polygon[i]
      const previous = polygon[(i + polygon.length - 1) % polygon.length]
      const cIn = inside(current) >= 0
      const pIn = inside(previous) >= 0
      if (cIn !== pIn) {
        const t = inside(previous) / (inside(previous) - inside(current))
        clipped.push([
          previous[0] + (current[0] - previous[0]) * t,
          previous[1] + (current[1] - previous[1]) * t
        ])
      }
      if (cIn) clipped.push(current)
    }
    polygon = clipped
    if (polygon.length === 0) return 0
  }
  let area = 0
  for (let i = 0; i < polygon.length; i += 1) {
    const [x0, y0] = polygon[i]
    const [x1, y1] = polygon[(i + 1) % polygon.length]
    area += x0 * y1 - x1 * y0
  }
  return clamp01(Math.abs(area) / 2)
}

export function isWhole(window: Window): boolean {
  return window.width >= WHOLE_FRACTION && window.height >= WHOLE_FRACTION
}

const SNAP = 1e-6

export function enclosingRect(window: Window, source: PixelSize): CropRect {
  const x0 = Math.max(0, Math.floor(window.x * source.width + SNAP) - WINDOW_PAD)
  const y0 = Math.max(0, Math.floor(window.y * source.height + SNAP) - WINDOW_PAD)
  const x1 = Math.min(
    source.width,
    Math.ceil((window.x + window.width) * source.width - SNAP) + WINDOW_PAD
  )
  const y1 = Math.min(
    source.height,
    Math.ceil((window.y + window.height) * source.height - SNAP) + WINDOW_PAD
  )
  return { x0, y0, w: Math.max(1, x1 - x0), h: Math.max(1, y1 - y0) }
}

export function pieceTransform(paint: PaintWindow, source: PixelSize, rect: CropRect): Transform {
  const [[a, b, tx], [c, d, ty]] = paint.transform
  return [
    [
      (a * source.width) / rect.w,
      (b * source.width) / rect.w,
      (tx * source.width - rect.x0) / rect.w
    ],
    [
      (c * source.height) / rect.h,
      (d * source.height) / rect.h,
      (ty * source.height - rect.y0) / rect.h
    ]
  ]
}
